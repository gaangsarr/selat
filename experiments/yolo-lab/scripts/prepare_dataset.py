"""Prepare clean single-class (0: head) YOLO dataset + portable Colab ZIP archive.

Supports:
  - Existing YOLO split folders (train/valid/test)
  - Flat YOLO images + labels folders
  - Pascal VOC XML annotations (e.g. SCUT-HEAD raw XML)
  - Hard-negative folders (empty .txt labels or --hard-neg-dir)
  - Exact MD5 deduplication to prevent train/val/test data leakage
"""

from __future__ import annotations

import argparse
import hashlib
import random
import shutil
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path

import cv2

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


@dataclass
class SampleRecord:
    image_path: Path
    md5: str
    yolo_lines: list[str]
    source_tag: str
    preferred_split: str | None  # train | val | test | None
    is_hard_negative: bool


def file_md5(path: Path) -> str:
    h = hashlib.md5()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def parse_yolo_txt_to_single_class(lbl_path: Path) -> list[str]:
    clean: list[str] = []
    for raw in lbl_path.read_text(encoding="utf-8", errors="replace").splitlines():
        toks = raw.strip().split()
        if len(toks) < 5:
            continue
        try:
            cx, cy, bw, bh = map(float, toks[1:5])
        except ValueError:
            continue
        if not (0.0 <= cx <= 1.0 and 0.0 <= cy <= 1.0 and 0.0 < bw <= 1.0 and 0.0 < bh <= 1.0):
            continue
        clean.append(f"0 {cx:.6f} {cy:.6f} {bw:.6f} {bh:.6f}")
    return clean


def parse_pascal_voc_xml(xml_path: Path, img_w: int, img_h: int) -> list[str]:
    root = ET.parse(xml_path).getroot()
    size_el = root.find("size")
    if size_el is not None:
        w_el = size_el.find("width")
        h_el = size_el.find("height")
        if w_el is not None and h_el is not None and w_el.text and h_el.text:
            img_w = max(1, int(float(w_el.text)))
            img_h = max(1, int(float(h_el.text)))

    clean: list[str] = []
    for obj in root.findall("object"):
        bnd = obj.find("bndbox")
        if bnd is None:
            continue
        try:
            xmin = float(bnd.findtext("xmin", "0"))
            ymin = float(bnd.findtext("ymin", "0"))
            xmax = float(bnd.findtext("xmax", "0"))
            ymax = float(bnd.findtext("ymax", "0"))
        except ValueError:
            continue
        xmin = max(0.0, min(float(img_w), xmin))
        ymin = max(0.0, min(float(img_h), ymin))
        xmax = max(0.0, min(float(img_w), xmax))
        ymax = max(0.0, min(float(img_h), ymax))
        bw = xmax - xmin
        bh = ymax - ymin
        if bw < 2.0 or bh < 2.0:
            continue
        cx = (xmin + 0.5 * bw) / float(img_w)
        cy = (ymin + 0.5 * bh) / float(img_h)
        clean.append(f"0 {cx:.6f} {cy:.6f} {bw / float(img_w):.6f} {bh / float(img_h):.6f}")
    return clean


def resolve_annotation(img_path: Path, root: Path) -> tuple[str | None, Path | None]:
    # 1. YOLO txt checks
    candidates = [img_path.with_suffix(".txt")]
    parts = list(img_path.parts)
    for idx in range(len(parts) - 1, -1, -1):
        if parts[idx].lower() == "images":
            candidates.append(Path(*parts[:idx], "labels", *parts[idx + 1 :]).with_suffix(".txt"))
        if parts[idx].lower() == "jpegimages":
            candidates.append(Path(*parts[:idx], "Annotations", *parts[idx + 1 :]).with_suffix(".xml"))
    candidates.append(img_path.parent.parent / "labels" / f"{img_path.stem}.txt")
    candidates.append(root / "labels" / f"{img_path.stem}.txt")
    candidates.append(img_path.with_suffix(".xml"))
    candidates.append(img_path.parent.parent / "Annotations" / f"{img_path.stem}.xml")

    for c in candidates:
        if c.is_file():
            return ("xml" if c.suffix.lower() == ".xml" else "yolo"), c
    return None, None


def detect_preferred_split(img_path: Path, root: Path) -> str | None:
    lower_parts = [p.lower() for p in img_path.relative_to(root).parts]
    if "train" in lower_parts:
        return "train"
    if "val" in lower_parts or "valid" in lower_parts:
        return "val"
    if "test" in lower_parts:
        return "test"
    return None


def collect_samples(
    sources: list[Path],
    hard_neg_dirs: list[Path],
    *,
    preserve_splits: bool = True,
) -> tuple[list[SampleRecord], int, int]:
    records: list[SampleRecord] = []
    seen_md5: set[str] = set()
    skipped_unlabeled = 0
    skipped_dups = 0

    for src_idx, src in enumerate(sources):
        if not src.exists():
            raise FileNotFoundError(f"Sumber dataset tidak ditemukan: {src}")
        tag = f"src{src_idx}_{src.name.replace(' ', '_')}"
        for img_path in sorted(p for p in src.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTS):
            if "previews" in [pt.lower() for pt in img_path.relative_to(src).parts]:
                continue
            kind, ann_path = resolve_annotation(img_path, src)
            if ann_path is None:
                skipped_unlabeled += 1
                continue
            digest = file_md5(img_path)
            if digest in seen_md5:
                skipped_dups += 1
                continue
            seen_md5.add(digest)

            if kind == "xml":
                im = cv2.imread(str(img_path))
                if im is None:
                    continue
                ih, iw = im.shape[:2]
                lines = parse_pascal_voc_xml(ann_path, iw, ih)
            else:
                lines = parse_yolo_txt_to_single_class(ann_path)

            pref = detect_preferred_split(img_path, src) if preserve_splits else None
            records.append(
                SampleRecord(
                    image_path=img_path,
                    md5=digest,
                    yolo_lines=lines,
                    source_tag=tag,
                    preferred_split=pref,
                    is_hard_negative=(len(lines) == 0),
                )
            )

    for hn_idx, hn_dir in enumerate(hard_neg_dirs):
        if not hn_dir.exists():
            raise FileNotFoundError(f"Folder hard-negative tidak ditemukan: {hn_dir}")
        tag = f"hardneg{hn_idx}_{hn_dir.name.replace(' ', '_')}"
        for img_path in sorted(p for p in hn_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTS):
            digest = file_md5(img_path)
            if digest in seen_md5:
                skipped_dups += 1
                continue
            seen_md5.add(digest)
            records.append(
                SampleRecord(
                    image_path=img_path,
                    md5=digest,
                    yolo_lines=[],
                    source_tag=tag,
                    preferred_split=None,
                    is_hard_negative=True,
                )
            )

    return records, skipped_unlabeled, skipped_dups


def assign_splits(
    records: list[SampleRecord],
    *,
    val_ratio: float = 0.15,
    test_ratio: float = 0.10,
    seed: int = 42,
) -> dict[str, list[SampleRecord]]:
    rng = random.Random(seed)
    splits: dict[str, list[SampleRecord]] = {"train": [], "val": [], "test": []}
    unassigned_pos: list[SampleRecord] = []
    unassigned_neg: list[SampleRecord] = []

    for rec in records:
        if rec.preferred_split in splits:
            splits[rec.preferred_split].append(rec)
        elif rec.is_hard_negative:
            unassigned_neg.append(rec)
        else:
            unassigned_pos.append(rec)

    for bucket in (unassigned_pos, unassigned_neg):
        rng.shuffle(bucket)
        n = len(bucket)
        if n == 0:
            continue
        n_test = int(round(n * test_ratio)) if n >= 10 else 0
        n_val = max(1, int(round(n * val_ratio))) if n >= 4 else 0
        if n_val + n_test >= n:
            n_test = 0
            n_val = max(0, n - 1)
        splits["test"].extend(bucket[:n_test])
        splits["val"].extend(bucket[n_test : n_test + n_val])
        splits["train"].extend(bucket[n_test + n_val :])

    return splits


def write_dataset(
    splits: dict[str, list[SampleRecord]],
    output_dir: Path,
    zip_out: Path | None = None,
) -> None:
    if output_dir.exists():
        shutil.rmtree(output_dir)

    for split_name in ("train", "val", "test"):
        (output_dir / "images" / split_name).mkdir(parents=True, exist_ok=True)
        (output_dir / "labels" / split_name).mkdir(parents=True, exist_ok=True)

        for idx, rec in enumerate(splits[split_name], start=1):
            stem = f"{rec.source_tag}_{idx:05d}_{rec.md5[:6]}"
            ext = rec.image_path.suffix.lower()
            shutil.copy2(rec.image_path, output_dir / "images" / split_name / f"{stem}{ext}")
            lbl_text = "\n".join(rec.yolo_lines) + ("\n" if rec.yolo_lines else "")
            (output_dir / "labels" / split_name / f"{stem}.txt").write_text(
                lbl_text, encoding="utf-8"
            )

    yaml_content = (
        "# Portable SELAT Head Detection Dataset v2 (single class 0: head)\n"
        "path: .\n"
        "train: images/train\n"
        "val: images/val\n"
        "test: images/test\n\n"
        "names:\n"
        "  0: head\n"
    )
    (output_dir / "data.yaml").write_text(yaml_content, encoding="utf-8")

    if zip_out is not None:
        zip_out.parent.mkdir(parents=True, exist_ok=True)
        base_name = str(zip_out.with_suffix(""))
        archive_path = shutil.make_archive(base_name, "zip", root_dir=str(output_dir))
        print(f"ZIP siap Colab berhasil dibuat: {archive_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Kemas dataset head detection menjadi format YOLO bersih + ZIP Colab.")
    parser.add_argument("--sources", type=Path, nargs="+", required=True, help="Satu atau lebih folder dataset berlabel.")
    parser.add_argument("--hard-neg-dirs", type=Path, nargs="*", default=[], help="Folder gambar ruangan/kursi kosong tanpa orang.")
    parser.add_argument("--output-dir", type=Path, required=True, help="Folder output dataset YOLO.")
    parser.add_argument("--zip-out", type=Path, default=None, help="Path file .zip output siap unggah ke Colab.")
    parser.add_argument("--val-ratio", type=float, default=0.15)
    parser.add_argument("--test-ratio", type=float, default=0.10)
    parser.add_argument("--resplit-all", action="store_true", help="Abaikan split lama dan bagi ulang seluruh data secara stratified.")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    records, skipped_unlabeled, skipped_dups = collect_samples(
        args.sources,
        args.hard_neg_dirs,
        preserve_splits=not args.resplit_all,
    )
    if not records:
        raise RuntimeError(
            f"Tidak ada gambar berlabel yang ditemukan! (Gambar mentah tanpa .txt dilewati: {skipped_unlabeled}). "
            "Jalankan autolabel_raw.py terlebih dahulu jika foto belum berlabel."
        )

    splits = assign_splits(records, val_ratio=args.val_ratio, test_ratio=args.test_ratio, seed=args.seed)
    write_dataset(splits, args.output_dir, zip_out=args.zip_out)

    print("\nRingkasan Dataset Hasil Kemas:")
    for s in ("train", "val", "test"):
        n_all = len(splits[s])
        n_hn = sum(1 for r in splits[s] if r.is_hard_negative)
        n_box = sum(len(r.yolo_lines) for r in splits[s])
        print(f"  {s:5s}: {n_all:5d} gambar | {n_box:6d} kepala | {n_hn:4d} hard-negatives")
    print(f"  Duplikat dibuang : {skipped_dups}")
    print(f"  Mentah dilewati  : {skipped_unlabeled}")


if __name__ == "__main__":
    main()
