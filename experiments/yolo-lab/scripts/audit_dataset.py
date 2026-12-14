"""Audit YOLO / raw image dataset structure, label hygiene, small heads, and duplicates.

Usage:
  apps\\edge-agent\\.venv\\Scripts\\python experiments\\yolo-lab\\scripts\\audit_dataset.py --source "C:\\Users\\Gangsar\\Downloads\\dataset baru"
"""

from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path
from typing import Any

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


def find_label_for_image(img_path: Path, root: Path) -> Path | None:
    """Resolve matching YOLO .txt label in sibling folder, labels/ mirror, or same folder."""
    same_dir = img_path.with_suffix(".txt")
    if same_dir.is_file():
        return same_dir

    parts = list(img_path.parts)
    for idx in range(len(parts) - 1, -1, -1):
        if parts[idx].lower() == "images":
            candidate = Path(*parts[:idx], "labels", *parts[idx + 1 :]).with_suffix(".txt")
            if candidate.is_file():
                return candidate

    parent_labels = img_path.parent.parent / "labels" / f"{img_path.stem}.txt"
    if parent_labels.is_file():
        return parent_labels

    root_labels = root / "labels" / f"{img_path.stem}.txt"
    if root_labels.is_file():
        return root_labels
    return None


def file_md5(path: Path) -> str:
    h = hashlib.md5()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def audit_directory(source_dir: Path) -> dict[str, Any]:
    if not source_dir.exists():
        raise FileNotFoundError(f"Folder dataset tidak ditemukan: {source_dir}")

    all_images = sorted(
        p for p in source_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTS
    )
    yaml_files = sorted(
        p for p in source_dir.rglob("*") if p.is_file() and p.suffix.lower() in {".yaml", ".yml"}
    )
    xml_files = sorted(
        p for p in source_dir.rglob("*") if p.is_file() and p.suffix.lower() == ".xml"
    )

    labeled_with_boxes = 0
    hard_negative_empty_txt = 0
    unlabeled_images: list[str] = []
    class_counts: Counter[int] = Counter()
    invalid_label_lines: list[str] = []
    total_boxes = 0
    small_boxes_640 = 0  # min(w, h) * 640 < 24 px
    tiny_boxes_640 = 0   # min(w, h) * 640 < 14 px
    boxes_per_image: list[int] = []
    split_buckets: Counter[str] = Counter()
    hash_seen: dict[str, str] = {}
    duplicates: list[tuple[str, str]] = []

    for img in all_images:
        rel = str(img.relative_to(source_dir))
        lower_parts = [pt.lower() for pt in img.relative_to(source_dir).parts]
        if "train" in lower_parts:
            split_buckets["train"] += 1
        elif "val" in lower_parts or "valid" in lower_parts:
            split_buckets["val"] += 1
        elif "test" in lower_parts:
            split_buckets["test"] += 1
        else:
            split_buckets["unsplit"] += 1

        digest = file_md5(img)
        if digest in hash_seen:
            duplicates.append((rel, hash_seen[digest]))
        else:
            hash_seen[digest] = rel

        lbl = find_label_for_image(img, source_dir)
        if lbl is None:
            unlabeled_images.append(rel)
            continue

        raw_lines = [
            ln.strip()
            for ln in lbl.read_text(encoding="utf-8", errors="replace").splitlines()
            if ln.strip()
        ]
        if not raw_lines:
            hard_negative_empty_txt += 1
            boxes_per_image.append(0)
            continue

        valid_in_img = 0
        for lineno, line in enumerate(raw_lines, start=1):
            toks = line.split()
            if len(toks) < 5:
                invalid_label_lines.append(f"{lbl.name}:{lineno} (kurang dari 5 kolom)")
                continue
            try:
                cls_id = int(float(toks[0]))
                cx, cy, bw, bh = map(float, toks[1:5])
            except ValueError:
                invalid_label_lines.append(f"{lbl.name}:{lineno} (bukan angka)")
                continue

            if not (0.0 <= cx <= 1.0 and 0.0 <= cy <= 1.0 and 0.0 < bw <= 1.0 and 0.0 < bh <= 1.0):
                invalid_label_lines.append(
                    f"{lbl.name}:{lineno} (koordinat luar batas: {cx:.3f},{cy:.3f},{bw:.3f},{bh:.3f})"
                )
                continue

            class_counts[cls_id] += 1
            valid_in_img += 1
            total_boxes += 1
            min_side_640 = min(bw, bh) * 640.0
            if min_side_640 < 24.0:
                small_boxes_640 += 1
            if min_side_640 < 14.0:
                tiny_boxes_640 += 1

        if valid_in_img > 0:
            labeled_with_boxes += 1
        else:
            hard_negative_empty_txt += 1
        boxes_per_image.append(valid_in_img)

    total_labeled = labeled_with_boxes + hard_negative_empty_txt
    hard_neg_pct = (100.0 * hard_negative_empty_txt / total_labeled) if total_labeled else 0.0
    small_pct = (100.0 * small_boxes_640 / total_boxes) if total_boxes else 0.0
    tiny_pct = (100.0 * tiny_boxes_640 / total_boxes) if total_boxes else 0.0
    avg_boxes = (sum(boxes_per_image) / len(boxes_per_image)) if boxes_per_image else 0.0

    top_entries = sorted(p.name + ("/" if p.is_dir() else "") for p in source_dir.iterdir())

    return {
        "source_dir": str(source_dir),
        "top_level_entries": top_entries[:30],
        "yaml_files": [str(p.relative_to(source_dir)) for p in yaml_files],
        "pascal_voc_xml_count": len(xml_files),
        "total_images": len(all_images),
        "split_buckets": dict(split_buckets),
        "labeled_with_boxes": labeled_with_boxes,
        "hard_negative_empty_txt": hard_negative_empty_txt,
        "hard_negative_pct": round(hard_neg_pct, 2),
        "unlabeled_images_count": len(unlabeled_images),
        "unlabeled_sample": unlabeled_images[:15],
        "total_boxes": total_boxes,
        "avg_boxes_per_labeled_image": round(avg_boxes, 2),
        "max_boxes_in_single_image": max(boxes_per_image) if boxes_per_image else 0,
        "class_distribution": {str(k): v for k, v in sorted(class_counts.items())},
        "small_heads_lt_24px_at_640": small_boxes_640,
        "small_heads_pct": round(small_pct, 2),
        "tiny_heads_lt_14px_at_640": tiny_boxes_640,
        "tiny_heads_pct": round(tiny_pct, 2),
        "exact_duplicate_images": len(duplicates),
        "invalid_label_lines_count": len(invalid_label_lines),
        "invalid_label_sample": invalid_label_lines[:15],
    }


def print_summary(report: dict[str, Any]) -> None:
    print("=" * 68)
    print(f"AUDIT DATASET: {report['source_dir']}")
    print("=" * 68)
    print(f"Isi folder atas        : {', '.join(report['top_level_entries']) or '-'}")
    print(f"File YAML ditemukan    : {report['yaml_files'] or 'Tidak ada'}")
    print(f"File XML Pascal VOC    : {report['pascal_voc_xml_count']}")
    print(f"Total gambar           : {report['total_images']}")
    print(f"Sebaran split          : {report['split_buckets']}")
    print(f"Berlabel (>=1 box)     : {report['labeled_with_boxes']}")
    print(
        f"Hard negative (.txt 0) : {report['hard_negative_empty_txt']} "
        f"({report['hard_negative_pct']:.1f}% dari gambar berlabel)"
    )
    print(f"Belum berlabel (mentah): {report['unlabeled_images_count']}")
    print(f"Total bounding box     : {report['total_boxes']} (rata-rata {report['avg_boxes_per_labeled_image']}/gambar, maks {report['max_boxes_in_single_image']})")
    print(f"Distribusi class ID    : {report['class_distribution']}")
    print(
        f"Kepala kecil (<24px@640): {report['small_heads_lt_24px_at_640']} ({report['small_heads_pct']:.1f}%) | "
        f"Sangat kecil (<14px): {report['tiny_heads_lt_14px_at_640']} ({report['tiny_heads_pct']:.1f}%)"
    )
    print(f"Duplikat persis (MD5)  : {report['exact_duplicate_images']}")
    print(f"Baris label bermasalah : {report['invalid_label_lines_count']}")

    print("\nRekomendasi otomatis:")
    if report["unlabeled_images_count"] > 0:
        print(
            f"  [!] Ada {report['unlabeled_images_count']} foto mentah tanpa label .txt -> "
            "jalankan autolabel_raw.py sebelum prepare_dataset.py."
        )
    if report["pascal_voc_xml_count"] > 0 and report["labeled_with_boxes"] == 0:
        print("  [!] Dataset masih berformat Pascal VOC (.xml) -> prepare_dataset.py akan otomatis mengonversinya ke YOLO .txt.")
    if report["hard_negative_pct"] < 5.0:
        print("  [!] Proporsi hard negative < 5% -> aktifkan USE_COCO_HARD_NEGATIVES=True di Colab dan tambahkan foto ruangan/kursi kosong.")
    if report["small_heads_pct"] >= 20.0:
        print("  [i] Proporsi kepala kecil tinggi (>=20%) -> eksperimen E2 (imgsz=960) sangat direkomendasikan.")
    if len(report["class_distribution"]) > 1 or any(k != "0" for k in report["class_distribution"]):
        print("  [!] Ada class ID selain 0 -> prepare_dataset.py akan menormalkan semua label menjadi kelas tunggal 0 (head).")
    if report["exact_duplicate_images"] > 0:
        print("  [!] Ada gambar duplikat -> prepare_dataset.py akan menduplikasi-filter (dedup MD5) agar tidak bocor ke val/test.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Audit kualitas dan struktur dataset head detection.")
    parser.add_argument("--source", type=Path, required=True, help="Path folder dataset yang akan diaudit.")
    parser.add_argument("--json-out", type=Path, default=None, help="Simpan hasil audit ke file JSON.")
    args = parser.parse_args()

    report = audit_directory(args.source)
    print_summary(report)
    if args.json_out:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"\nLaporan JSON disimpan ke: {args.json_out}")


if __name__ == "__main__":
    main()
