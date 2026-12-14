"""Auto-label raw images using existing ONNX baseline + optional OpenCV interactive review.

Helps quickly annotate new Google/campus images (especially back-of-head, seated occluded,
and empty-room hard negatives) without uploading private campus images anywhere.
"""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

import cv2

LAB_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = LAB_ROOT.parents[1]
if str(LAB_ROOT) not in sys.path:
    sys.path.insert(0, str(LAB_ROOT))

from multicam.onnx_runner import LabOnnxDetector
from scripts.audit_dataset import IMAGE_EXTS, find_label_for_image


def boxes_to_yolo_lines(boxes_xyxy: list[tuple[float, float, float, float]], w: int, h: int) -> list[str]:
    lines: list[str] = []
    for x1, y1, x2, y2 in boxes_xyxy:
        x1c = max(0.0, min(float(w), x1))
        y1c = max(0.0, min(float(h), y1))
        x2c = max(0.0, min(float(w), x2))
        y2c = max(0.0, min(float(h), y2))
        bw = x2c - x1c
        bh = y2c - y1c
        if bw < 2.0 or bh < 2.0:
            continue
        cx = (x1c + 0.5 * bw) / float(w)
        cy = (y1c + 0.5 * bh) / float(h)
        lines.append(f"0 {cx:.6f} {cy:.6f} {bw / float(w):.6f} {bh / float(h):.6f}")
    return lines


def interactive_review_image(
    img_bgr,
    initial_boxes: list[tuple[float, float, float, float]],
    title: str,
) -> tuple[str, list[tuple[float, float, float, float]]]:
    """OpenCV review window: drag left to add head box, right-click to delete box."""
    h, w = img_bgr.shape[:2]
    max_disp = 1150.0
    scale = min(1.0, max_disp / max(w, h))
    boxes = list(initial_boxes)
    state = {"drawing": False, "start": (0, 0), "cur": (0, 0)}

    win = "SELAT Auto-Label Review"
    cv2.namedWindow(win, cv2.WINDOW_AUTOSIZE)

    def on_mouse(event: int, x: int, y: int, flags: int, param) -> None:
        ox, oy = x / scale, y / scale
        if event == cv2.EVENT_LBUTTONDOWN:
            state["drawing"] = True
            state["start"] = (ox, oy)
            state["cur"] = (ox, oy)
        elif event == cv2.EVENT_MOUSEMOVE and state["drawing"]:
            state["cur"] = (ox, oy)
        elif event == cv2.EVENT_LBUTTONUP and state["drawing"]:
            state["drawing"] = False
            sx, sy = state["start"]
            x1, x2 = sorted([sx, ox])
            y1, y2 = sorted([sy, oy])
            if (x2 - x1) >= 4.0 and (y2 - y1) >= 4.0:
                boxes.append((x1, y1, x2, y2))
        elif event == cv2.EVENT_RBUTTONDOWN:
            # Remove smallest box containing click
            hits = [
                (idx, (b[2] - b[0]) * (b[3] - b[1]))
                for idx, b in enumerate(boxes)
                if b[0] <= ox <= b[2] and b[1] <= oy <= b[3]
            ]
            if hits:
                hits.sort(key=lambda item: item[1])
                boxes.pop(hits[0][0])

    cv2.setMouseCallback(win, on_mouse)

    while True:
        canvas = img_bgr.copy()
        for bx1, by1, bx2, by2 in boxes:
            cv2.rectangle(
                canvas,
                (int(round(bx1)), int(round(by1))),
                (int(round(bx2)), int(round(by2))),
                (0, 220, 80),
                2,
            )
        if state["drawing"]:
            sx, sy = state["start"]
            cx, cy = state["cur"]
            cv2.rectangle(
                canvas,
                (int(round(sx)), int(round(sy))),
                (int(round(cx)), int(round(cy))),
                (0, 200, 255),
                2,
            )

        disp = (
            cv2.resize(canvas, (int(round(w * scale)), int(round(h * scale))))
            if scale < 1.0
            else canvas
        )
        hud = f"{title} | Boxes: {len(boxes)} | [Drag L] Tambah  [R-Click] Hapus  [Space] Simpan  [E] Kosong(HardNeg)  [S] Lewati  [Q] Keluar"
        cv2.rectangle(disp, (0, 0), (disp.shape[1], 32), (25, 25, 25), -1)
        cv2.putText(disp, hud, (10, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.52, (245, 245, 245), 1, cv2.LINE_AA)
        cv2.imshow(win, disp)

        key = cv2.waitKey(20) & 0xFF
        if key in (ord(" "), 13):  # Space / Enter
            return "save", boxes
        if key in (ord("e"), ord("E")):
            boxes.clear()
            return "save", []
        if key in (ord("s"), ord("S")):
            return "skip", boxes
        if key in (ord("q"), ord("Q"), 27):
            return "quit", boxes


def main() -> None:
    parser = argparse.ArgumentParser(description="Auto-label foto mentah dengan baseline ONNX + review interaktif opsional.")
    parser.add_argument("--input", type=Path, required=True, help="Folder foto mentah (hanya gambar tanpa .txt yang diproses kecuali --include-labeled).")
    parser.add_argument("--output", type=Path, required=True, help="Folder output berisi images/, labels/, dan previews/.")
    parser.add_argument(
        "--model",
        type=Path,
        default=REPO_ROOT / "apps" / "edge-agent" / "models" / "yolo26n-head.onnx",
        help="Model ONNX head (read-only).",
    )
    parser.add_argument("--conf", type=float, default=0.22, help="Threshold confidence awal untuk draft label.")
    parser.add_argument("--interactive", action="store_true", help="Buka jendela OpenCV untuk review & koreksi manual tiap gambar.")
    parser.add_argument("--include-labeled", action="store_true", help="Proses juga gambar yang sudah memiliki .txt.")
    args = parser.parse_args()

    out_imgs = args.output / "images"
    out_lbls = args.output / "labels"
    out_prev = args.output / "previews"
    out_imgs.mkdir(parents=True, exist_ok=True)
    out_lbls.mkdir(parents=True, exist_ok=True)
    out_prev.mkdir(parents=True, exist_ok=True)

    detector = LabOnnxDetector(args.model, conf_head=args.conf, iou_thres=0.50)

    candidates = sorted(
        p for p in args.input.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTS
    )
    targets = [
        p for p in candidates
        if args.include_labeled or find_label_for_image(p, args.input) is None
    ]

    print(f"Ditemukan {len(targets)} gambar target dari {len(candidates)} total gambar.")
    saved = 0
    skipped = 0

    for idx, img_path in enumerate(targets, start=1):
        img = cv2.imread(str(img_path))
        if img is None:
            print(f"  [Lewati] Gagal membaca gambar: {img_path.name}")
            skipped += 1
            continue

        h, w = img.shape[:2]
        res = detector.infer(img, conf_head=args.conf)
        draft_boxes = [(b[0], b[1], b[2], b[3]) for b in res.head_boxes]

        if args.interactive:
            action, final_boxes = interactive_review_image(
                img, draft_boxes, title=f"[{idx}/{len(targets)}] {img_path.name}"
            )
            if action == "quit":
                print("Review dihentikan pengguna. Progres sebelumnya tetap tersimpan.")
                break
            if action == "skip":
                skipped += 1
                continue
        else:
            final_boxes = draft_boxes

        safe_stem = f"{img_path.stem}_{idx:04d}"
        dst_img = out_imgs / f"{safe_stem}{img_path.suffix.lower()}"
        dst_lbl = out_lbls / f"{safe_stem}.txt"
        shutil.copy2(img_path, dst_img)
        lines = boxes_to_yolo_lines(final_boxes, w=w, h=h)
        dst_lbl.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")

        prev = img.copy()
        for bx1, by1, bx2, by2 in final_boxes:
            cv2.rectangle(prev, (int(bx1), int(by1)), (int(bx2), int(by2)), (0, 220, 80), 2)
        cv2.imwrite(str(out_prev / f"{safe_stem}.jpg"), prev)
        saved += 1

    if args.interactive:
        cv2.destroyAllWindows()
    detector.close()
    print(f"Selesai. Tersimpan: {saved} gambar | Dilewati: {skipped} gambar -> {args.output}")


if __name__ == "__main__":
    main()
