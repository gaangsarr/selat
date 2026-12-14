"""Pure-ONNX CPU Occupancy Count & Detection Benchmark (Edge Agent Parity).

Evaluates baseline and fine-tuned ONNX models locally on CPU without PyTorch/Ultralytics:
  - Box-level Precision, Recall, F1 @ IoU=0.50 + Small-Head Recall (<24px @ 640)
  - Count-level MAE, RMSE, Exact%, Within-+-1%, Hard-Negative Empty-Room FP
  - Fast cached grid sweep over (conf x iou) to find minimum-MAE operating point
  - CPU latency (median & p95 ms) with Edge Agent thread config (intra=2, inter=1)
  - Top-20 worst error-case visual gallery (GT/TP/FP/FN overlay) + Markdown/CSV report
"""

from __future__ import annotations

import argparse
import csv
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np

LAB_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = LAB_ROOT.parents[1]
if str(LAB_ROOT) not in sys.path:
    sys.path.insert(0, str(LAB_ROOT))

from multicam.onnx_runner import LabOnnxDetector, box_iou, decode_yolo_onnx, letterbox_bgr
from scripts.audit_dataset import IMAGE_EXTS


@dataclass
class ImageEvalSample:
    image_path: Path
    orig_w: int
    orig_h: int
    gt_boxes: list[tuple[float, float, float, float]]
    small_gt_mask: list[bool]


def load_eval_samples(dataset_dir: Path, split: str) -> list[ImageEvalSample]:
    img_dir = dataset_dir / "images" / split
    lbl_dir = dataset_dir / "labels" / split
    if not img_dir.is_dir():
        # Fallback: direct split/images structure (e.g. Roboflow style)
        alt_img = dataset_dir / split / "images"
        alt_lbl = dataset_dir / split / "labels"
        if alt_img.is_dir():
            img_dir, lbl_dir = alt_img, alt_lbl
        else:
            raise FileNotFoundError(
                f"Folder split '{split}' tidak ditemukan di {dataset_dir} (dicari images/{split} atau {split}/images)."
            )

    samples: list[ImageEvalSample] = []
    for img_p in sorted(p for p in img_dir.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTS):
        im = cv2.imread(str(img_p))
        if im is None:
            continue
        ih, iw = im.shape[:2]
        lbl_p = lbl_dir / f"{img_p.stem}.txt"
        gt_boxes: list[tuple[float, float, float, float]] = []
        small_mask: list[bool] = []
        if lbl_p.is_file():
            for ln in lbl_p.read_text(encoding="utf-8", errors="replace").splitlines():
                toks = ln.strip().split()
                if len(toks) < 5:
                    continue
                try:
                    cx, cy, bw, bh = map(float, toks[1:5])
                except ValueError:
                    continue
                x1 = max(0.0, (cx - 0.5 * bw) * iw)
                y1 = max(0.0, (cy - 0.5 * bh) * ih)
                x2 = min(float(iw), (cx + 0.5 * bw) * iw)
                y2 = min(float(ih), (cy + 0.5 * bh) * ih)
                if (x2 - x1) >= 1.0 and (y2 - y1) >= 1.0:
                    gt_boxes.append((x1, y1, x2, y2))
                    small_mask.append(min(bw, bh) * 640.0 < 24.0)
        samples.append(
            ImageEvalSample(
                image_path=img_p,
                orig_w=iw,
                orig_h=ih,
                gt_boxes=gt_boxes,
                small_gt_mask=small_mask,
            )
        )
    return samples


def match_predictions_to_gt(
    pred_xyxy: np.ndarray,
    pred_scores: np.ndarray,
    gt_boxes: list[tuple[float, float, float, float]],
    iou_match: float = 0.50,
) -> tuple[set[int], set[int]]:
    """Greedy IoU matching sorted by prediction score. Returns (matched_pred_idx, matched_gt_idx)."""
    matched_preds: set[int] = set()
    matched_gts: set[int] = set()
    if len(pred_xyxy) == 0 or not gt_boxes:
        return matched_preds, matched_gts

    order = np.argsort(-pred_scores)
    for p_idx in order:
        p_box = (
            float(pred_xyxy[p_idx, 0]),
            float(pred_xyxy[p_idx, 1]),
            float(pred_xyxy[p_idx, 2]),
            float(pred_xyxy[p_idx, 3]),
        )
        best_gt = -1
        best_iou = iou_match
        for g_idx, g_box in enumerate(gt_boxes):
            if g_idx in matched_gts:
                continue
            ov = box_iou(p_box, g_box)
            if ov >= best_iou:
                best_iou = ov
                best_gt = g_idx
        if best_gt >= 0:
            matched_preds.add(int(p_idx))
            matched_gts.add(best_gt)
    return matched_preds, matched_gts


def compute_metrics_from_cached(
    samples: list[ImageEvalSample],
    cached_raws: list[tuple[np.ndarray, float, int, int]],
    *,
    conf: float,
    iou: float,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    abs_err: list[int] = []
    sq_err: list[int] = []
    exact = 0
    within1 = 0
    hn_fps: list[int] = []
    total_tp = 0
    total_fp = 0
    total_fn = 0
    small_gt_total = 0
    small_gt_hit = 0
    per_image_errors: list[dict[str, Any]] = []

    for sample, (raw, gain, px, py) in zip(samples, cached_raws):
        p_xyxy, p_conf, _ = decode_yolo_onnx(
            raw,
            orig_w=sample.orig_w,
            orig_h=sample.orig_h,
            gain=gain,
            pad_x=px,
            pad_y=py,
            conf_thres=conf,
            iou_thres=iou,
            target_classes=[0],
        )
        gt_count = len(sample.gt_boxes)
        pred_count = len(p_xyxy)
        diff = abs(pred_count - gt_count)
        abs_err.append(diff)
        sq_err.append(diff * diff)
        if diff == 0:
            exact += 1
        if diff <= 1:
            within1 += 1
        if gt_count == 0:
            hn_fps.append(pred_count)

        m_pred, m_gt = match_predictions_to_gt(p_xyxy, p_conf, sample.gt_boxes, iou_match=0.50)
        tp = len(m_pred)
        fp = pred_count - tp
        fn = gt_count - len(m_gt)
        total_tp += tp
        total_fp += fp
        total_fn += fn

        for g_idx, is_small in enumerate(sample.small_gt_mask):
            if is_small:
                small_gt_total += 1
                if g_idx in m_gt:
                    small_gt_hit += 1

        per_image_errors.append(
            {
                "sample": sample,
                "pred_xyxy": p_xyxy,
                "pred_conf": p_conf,
                "matched_pred": m_pred,
                "matched_gt": m_gt,
                "abs_err": diff,
                "fp": fp,
                "fn": fn,
            }
        )

    n = max(1, len(samples))
    prec = total_tp / (total_tp + total_fp) if (total_tp + total_fp) > 0 else 0.0
    rec = total_tp / (total_tp + total_fn) if (total_tp + total_fn) > 0 else 0.0
    f1 = (2.0 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
    small_rec = (small_gt_hit / small_gt_total) if small_gt_total > 0 else None

    summary = {
        "conf": round(conf, 2),
        "iou": round(iou, 2),
        "images": len(samples),
        "precision_50": round(prec, 4),
        "recall_50": round(rec, 4),
        "f1_50": round(f1, 4),
        "small_head_recall": round(small_rec, 4) if small_rec is not None else None,
        "mae": round(float(np.mean(abs_err)), 3) if abs_err else 0.0,
        "rmse": round(float(np.sqrt(np.mean(sq_err))), 3) if sq_err else 0.0,
        "exact_pct": round(100.0 * exact / n, 1),
        "within1_pct": round(100.0 * within1 / n, 1),
        "hard_neg_count": len(hn_fps),
        "hard_neg_fp_avg": round(float(np.mean(hn_fps)), 3) if hn_fps else None,
        "hard_neg_zero_fp_pct": (
            round(100.0 * sum(1 for x in hn_fps if x == 0) / len(hn_fps), 1)
            if hn_fps
            else None
        ),
    }
    return summary, per_image_errors


def save_error_gallery(
    model_label: str,
    per_image_errors: list[dict[str, Any]],
    out_dir: Path,
    limit: int = 20,
) -> int:
    target_dir = out_dir / model_label
    target_dir.mkdir(parents=True, exist_ok=True)
    ranked = sorted(
        per_image_errors,
        key=lambda r: (r["abs_err"], r["fp"] + r["fn"]),
        reverse=True,
    )
    saved = 0
    for rank, item in enumerate(ranked[:limit], start=1):
        if item["abs_err"] == 0 and item["fp"] == 0 and item["fn"] == 0:
            continue
        sample: ImageEvalSample = item["sample"]
        im = cv2.imread(str(sample.image_path))
        if im is None:
            continue

        # Draw GT boxes: Green = matched (TP), Yellow = missed (FN)
        for g_idx, (gx1, gy1, gx2, gy2) in enumerate(sample.gt_boxes):
            color = (0, 210, 80) if g_idx in item["matched_gt"] else (0, 215, 255)
            cv2.rectangle(im, (int(gx1), int(gy1)), (int(gx2), int(gy2)), color, 2)

        # Draw FP predictions in Red
        p_xyxy = item["pred_xyxy"]
        p_conf = item["pred_conf"]
        for p_idx in range(len(p_xyxy)):
            if p_idx in item["matched_pred"]:
                continue
            x1, y1, x2, y2 = p_xyxy[p_idx]
            cv2.rectangle(im, (int(x1), int(y1)), (int(x2), int(y2)), (30, 30, 240), 2)
            cv2.putText(
                im,
                f"FP {p_conf[p_idx]:.2f}",
                (int(x1), max(14, int(y1) - 4)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.45,
                (30, 30, 240),
                1,
                cv2.LINE_AA,
            )

        hud = (
            f"{model_label} | {sample.image_path.name} | "
            f"GT:{len(sample.gt_boxes)} Pred:{len(p_xyxy)} Err:{item['abs_err']} "
            f"(FP:{item['fp']} FN:{item['fn']}) | Hijau=TP Kuning=FN Merah=FP"
        )
        cv2.rectangle(im, (0, 0), (im.shape[1], 30), (20, 20, 20), -1)
        cv2.putText(im, hud, (8, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.50, (255, 255, 255), 1, cv2.LINE_AA)
        cv2.imwrite(str(target_dir / f"{rank:02d}_err{item['abs_err']}_{sample.image_path.stem}.jpg"), im)
        saved += 1
    return saved


def evaluate_model(
    label: str,
    onnx_path: Path,
    samples: list[ImageEvalSample],
    *,
    default_conf: float,
    default_iou: float,
    do_sweep: bool,
    gallery_dir: Path | None,
    gallery_limit: int,
) -> dict[str, Any]:
    det = LabOnnxDetector(onnx_path, conf_head=default_conf, iou_thres=default_iou)
    cached_raws: list[tuple[np.ndarray, float, int, int]] = []
    times_ms: list[float] = []

    for sample in samples:
        im = cv2.imread(str(sample.image_path))
        if im is None:
            cached_raws.append((np.zeros((1, 5, 0), dtype=np.float32), 1.0, 0, 0))
            continue
        t0 = time.perf_counter()
        blob, gain, px, py = letterbox_bgr(im, imgsz=det.imgsz)
        raw = det._head_session.run(None, {det._head_input_name: blob})[0]
        times_ms.append((time.perf_counter() - t0) * 1000.0)
        cached_raws.append((raw, gain, px, py))

    det.close()

    base_metrics, base_errors = compute_metrics_from_cached(
        samples, cached_raws, conf=default_conf, iou=default_iou
    )
    best_metrics = base_metrics
    best_errors = base_errors

    if do_sweep:
        for conf_c in (0.15, 0.20, 0.25, 0.30, 0.35, 0.40, 0.45):
            for iou_c in (0.40, 0.45, 0.50, 0.55, 0.60):
                m, errs = compute_metrics_from_cached(samples, cached_raws, conf=conf_c, iou=iou_c)
                if (m["mae"], m["rmse"], -m["f1_50"]) < (
                    best_metrics["mae"],
                    best_metrics["rmse"],
                    -best_metrics["f1_50"],
                ):
                    best_metrics = m
                    best_errors = errs

    saved_gallery = 0
    if gallery_dir is not None and gallery_limit > 0:
        saved_gallery = save_error_gallery(label, best_errors, gallery_dir, limit=gallery_limit)

    return {
        "model": label,
        "onnx_file": onnx_path.name,
        "imgsz": det.imgsz,
        "size_mb": round(onnx_path.stat().st_size / 1e6, 2),
        "cpu_median_ms": round(float(np.median(times_ms)), 1) if times_ms else 0.0,
        "cpu_p95_ms": round(float(np.percentile(times_ms, 95)), 1) if times_ms else 0.0,
        "default_mae": base_metrics["mae"],
        "best_conf": best_metrics["conf"],
        "best_iou": best_metrics["iou"],
        "mae": best_metrics["mae"],
        "rmse": best_metrics["rmse"],
        "exact_pct": best_metrics["exact_pct"],
        "within1_pct": best_metrics["within1_pct"],
        "precision_50": best_metrics["precision_50"],
        "recall_50": best_metrics["recall_50"],
        "f1_50": best_metrics["f1_50"],
        "small_head_recall": best_metrics["small_head_recall"],
        "hard_neg_fp_avg": best_metrics["hard_neg_fp_avg"],
        "hard_neg_zero_fp_pct": best_metrics["hard_neg_zero_fp_pct"],
        "gallery_saved": saved_gallery,
    }


def write_reports(rows: list[dict[str, Any]], report_dir: Path) -> None:
    report_dir.mkdir(parents=True, exist_ok=True)
    csv_path = report_dir / "benchmark_summary.csv"
    md_path = report_dir / "benchmark_summary.md"

    fieldnames = list(rows[0].keys())
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    cols = [
        ("model", "Model"),
        ("imgsz", "Imgsz"),
        ("size_mb", "MB"),
        ("cpu_median_ms", "CPU Med (ms)"),
        ("cpu_p95_ms", "CPU P95 (ms)"),
        ("best_conf", "Conf"),
        ("best_iou", "IoU"),
        ("mae", "MAE"),
        ("rmse", "RMSE"),
        ("within1_pct", "Within +-1 (%)"),
        ("precision_50", "P@50"),
        ("recall_50", "R@50"),
        ("f1_50", "F1@50"),
        ("small_head_recall", "Small-Head R"),
        ("hard_neg_fp_avg", "HardNeg FP"),
    ]
    header = "| " + " | ".join(title for _, title in cols) + " |"
    sep = "| " + " | ".join("---" for _ in cols) + " |"
    lines = [
        "# SELAT Local Pure-ONNX CPU Benchmark Summary",
        "",
        "Konfigurasi CPU: `CPUExecutionProvider`, `intra_op_num_threads=2`, `inter_op_num_threads=1` (identik `apps/edge-agent`).",
        "",
        header,
        sep,
    ]
    for r in rows:
        vals = ["-" if r.get(k) is None else str(r.get(k)) for k, _ in cols]
        lines.append("| " + " | ".join(vals) + " |")
    md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"\nLaporan tersimpan:\n  - {md_path}\n  - {csv_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Benchmark Pure-ONNX CPU untuk evaluasi model head SELAT.")
    parser.add_argument("--dataset", type=Path, required=True, help="Folder dataset YOLO (berisi images/val & labels/val).")
    parser.add_argument("--split", type=str, default="val", help="Nama split evaluasi (val atau test).")
    parser.add_argument(
        "--models",
        type=str,
        nargs="*",
        default=[f"B0_baseline={REPO_ROOT / 'apps' / 'edge-agent' / 'models' / 'yolo26n-head.onnx'}"],
        help="Daftar model format Label=path/to/model.onnx",
    )
    parser.add_argument(
        "--extra-models-dir",
        type=Path,
        default=LAB_ROOT / "models",
        help="Folder tambahan berisi model .onnx hasil Colab yang otomatis ikut dievaluasi.",
    )
    parser.add_argument("--conf", type=float, default=0.25)
    parser.add_argument("--iou", type=float, default=0.50)
    parser.add_argument("--sweep", action="store_true", help="Jalankan grid sweep (conf x iou) untuk mencari MAE terendah.")
    parser.add_argument("--report-dir", type=Path, default=LAB_ROOT / "reports")
    parser.add_argument("--gallery-limit", type=int, default=20)
    args = parser.parse_args()

    model_specs: list[tuple[str, Path]] = []
    seen_paths: set[Path] = set()
    for spec in args.models:
        if "=" in spec:
            lbl, p_str = spec.split("=", 1)
            p = Path(p_str)
        else:
            p = Path(spec)
            lbl = p.stem
        if p.is_file() and p.resolve() not in seen_paths:
            model_specs.append((lbl.strip(), p))
            seen_paths.add(p.resolve())

    if args.extra_models_dir and args.extra_models_dir.is_dir():
        for p in sorted(args.extra_models_dir.glob("*.onnx")):
            if p.resolve() not in seen_paths:
                model_specs.append((p.stem, p))
                seen_paths.add(p.resolve())

    if not model_specs:
        raise RuntimeError("Tidak ada file model .onnx yang valid untuk dievaluasi.")

    samples = load_eval_samples(args.dataset, args.split)
    if not samples:
        raise RuntimeError(f"Tidak ada gambar ditemukan pada split '{args.split}' di {args.dataset}")

    print(f"Memuat {len(samples)} gambar evaluasi dari {args.dataset} (split={args.split})...")
    rows: list[dict[str, Any]] = []
    for label, onnx_path in model_specs:
        print(f"  -> Mengevaluasi {label} ({onnx_path.name})...")
        row = evaluate_model(
            label,
            onnx_path,
            samples,
            default_conf=args.conf,
            default_iou=args.iou,
            do_sweep=args.sweep,
            gallery_dir=args.report_dir / "error_gallery",
            gallery_limit=args.gallery_limit,
        )
        rows.append(row)
        print(
            f"     MAE={row['mae']} | RMSE={row['rmse']} | Within+-1={row['within1_pct']}% | "
            f"F1@50={row['f1_50']} | SmallR={row['small_head_recall']} | "
            f"HardNegFP={row['hard_neg_fp_avg']} | CPU={row['cpu_median_ms']}ms"
        )

    write_reports(rows, args.report_dir)


if __name__ == "__main__":
    main()
