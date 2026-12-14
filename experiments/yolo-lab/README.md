# SELAT YOLO Lab (`experiments/yolo-lab`)

Lingkungan eksperimen terisolasi pada branch `fine-tuning` untuk:
1. **Audit, auto-labeling, dan pengemasan dataset lokal** (termasuk foto Google baru & *hard negatives*).
2. **Fine-tuning & Evaluasi Ultralytics di Google Colab (GPU T4 16GB gratis)** tanpa mengunduh PyTorch CUDA di laptop.
3. **Benchmark CPU ONNX lokal** (`MAE`, `RMSE`, `Within-+-1`, `Hard-Negative FP`, sweep `conf x iou`, latency CPU, dan *error gallery*) dengan konfigurasi thread identik `apps/edge-agent`.
4. **Sandbox 2 Kamera 1 Ruangan** berbasis **2D Planar Homography (BEV) + Pure-NumPy Hungarian Matching + Polygon ROI** yang mendukung **2 kamera live** sekaligus **simulasi 2 video/foto**.

> **Isolasi Aman:** Folder produksi (`apps/web`, `apps/api`, `apps/edge-agent`, `supabase`) tidak dimodifikasi. Semua skrip lokal memakai `apps/edge-agent/.venv/Scripts/python.exe` secara *read-only* (0 install paket baru di laptop).

---

## Panduan Lengkap Langkah demi Langkah (Lokal + Google Colab)

### Tahap 1: Audit & Rapikan Dataset Lokal (Di Laptop)

1. **Audit isi folder dataset kamu:**
   ```powershell
   apps\edge-agent\.venv\Scripts\python experiments\yolo-lab\scripts\audit_dataset.py --source "C:\Users\Gangsar\Downloads\dataset baru"
   ```
   Skrip ini akan mendeteksi gambar berlabel YOLO, foto mentah tanpa label `.txt`, *hard negatives*, label rusak, dan proporsi kepala kecil (`< 24 px`).

2. **(Opsional, jika ada foto Google baru yang belum punya `.txt`) Jalankan Auto-Label + Review Cepat:**
   ```powershell
   apps\edge-agent\.venv\Scripts\python experiments\yolo-lab\scripts\autolabel_raw.py --input "C:\Users\Gangsar\Downloads\dataset baru" --output "experiments\yolo-lab\datasets\reviewed_google" --interactive
   ```
   Kontrol jendela review OpenCV:
   - **Drag klik kiri:** gambar kotak kepala baru (penting untuk orang membelakangi kamera / rambut saja & orang menunduk di balik monitor).
   - **Klik kanan pada kotak:** hapus *false positive* (kursi/tas/poster).
   - **`Space` / `Enter`:** simpan label dan lanjut ke foto berikutnya.
   - **`E`:** hapus semua kotak (tandai foto sebagai *hard negative* ruangan/kursi kosong).
   - **`S`:** lewati foto, **`Q`:** simpan progres dan keluar.

3. **Kemas Dataset Lokal Menjadi 1 ZIP Siap Unggah ke Google Drive:**
   ```powershell
   apps\edge-agent\.venv\Scripts\python experiments\yolo-lab\scripts\prepare_dataset.py --sources "C:\Users\Gangsar\Downloads\dataset baru" --output-dir "experiments\yolo-lab\datasets\selat_local_v2" --zip-out "experiments\yolo-lab\datasets\selat_local_v2.zip"
   ```
   *(Tambahkan path lain setelah `--sources` jika ada folder `reviewed_google` atau folder hard-negative ruangan kosong.)*

---

### Tahap 2: Fine-Tuning & Evaluasi Ultralytics di Google Colab (GPU T4 16GB)

1. **Siapkan Folder di Google Drive kamu:**
   - Buat folder bernama `SELAT_YOLO_LAB` di root Google Drive (`MyDrive/SELAT_YOLO_LAB/`).
   - Unggah 2 file berikut ke `MyDrive/SELAT_YOLO_LAB/`:
     - `selat_local_v2.zip` (hasil Tahap 1).
     - `yolo26n-head.onnx` (salin dari `apps/edge-agent/models/yolo26n-head.onnx` agar Colab bisa langsung menghitung baseline `B0` di dataset yang sama).
2. **Buka Notebook Colab:**
   - Buka [Google Colab](https://colab.research.google.com/), pilih **File -> Upload notebook**, lalu unggah file `experiments/yolo-lab/colab/SELAT_YOLO26_FineTune_Eval.ipynb`.
3. **Wajib Aktifkan GPU T4:**
   - Klik menu **Runtime -> Change runtime type -> Hardware accelerator: T4 GPU -> Save**.
4. **Atur Konfigurasi di Sel 2 (`CONFIG`) sesuai kebutuhan:**
   - `USE_CROWDHUMAN_SUBSET = True` (otomatis mengunduh subset **CrowdHuman** dari Hugging Face dan mengonversi anotasi `hbox` kepala saja ke kelas `0: head`).
   - `USE_COCO_HARD_NEGATIVES = True` (otomatis mengunduh `COCO val2017` dan menyaring ~350 gambar indoor berisi `chair/backpack/laptop/tv` dengan `0 person` sebagai *hard negatives* anti false-positive).
   - `USE_HOLLYWOOD_HEADS = False` (ubah `True` jika ingin tambahan subset kepala indoor/belakang kepala dari INRIA WILLOW).
   - `ROBOFLOW_EXPORT_SNIPPET` (opsional: jika ingin tambah dataset Roboflow seperti `cctv-ruang-class` atau `classroom-head`, isi API key/workspace/project/version di sel opsional Roboflow).
   - `RUN_EXPERIMENTS = ["e1_yolo26n_640", "e2_yolo26n_960", "e3_yolo26s_640"]` (bisa jalankan satu dulu misalnya `["e1_yolo26n_640"]` untuk uji cepat ~15-25 menit, lalu lanjut `e2` dan `e3`).
5. **Jalankan Sel Berurutan (`Runtime -> Run all`):**
   - Colab akan:
     1. Mount Google Drive dan merakit dataset gabungan (`selat_merged_v2`).
     2. Menghitung baseline `B0` (`yolo26n-head.onnx`) pada split `val`/`test`.
     3. Melatih kandidat `E1`, `E2`, `E3` dengan resep augmentasi khusus anti-oklusi, anti-belakang-kepala, dan anti-FP.
     4. Menjalankan `model.val()` resmi Ultralytics (`mAP@50`, `mAP@50-95`, `Precision`, `Recall`, `F1`, `PR_curve`, `F1_curve`, `confusion_matrix_normalized`) + evaluasi *count-level* (`MAE`, `RMSE`, `Within-+-1`, `Hard-Negative FP`).
     5. Mengekspor `best.onnx` (`opset=12`, `simplify=True`) dan memverifikasi kompatibilitas tensor dengan `apps/edge-agent`.
     6. Menyimpan arsip hasil kecil **`selat_colab_results.zip`** langsung ke `MyDrive/SELAT_YOLO_LAB/results/` (tidak hilang meski runtime Colab terputus).
6. **Unduh Hasil ke Laptop:**
   - Unduh `selat_colab_results.zip` dari Google Drive lalu ekstrak `.onnx` ke `experiments/yolo-lab/models/` (misal `e1_yolo26n_640.onnx`, `e2_yolo26n_960.onnx`, `e3_yolo26s_640.onnx`).

---

### Tahap 3: Benchmark CPU ONNX Lokal (Parity Edge Agent)

Bandingkan baseline `B0` vs semua model `.onnx` baru langsung di CPU laptop dengan konfigurasi thread identik Edge Agent:

```powershell
apps\edge-agent\.venv\Scripts\python experiments\yolo-lab\scripts\eval_onnx_cpu.py --dataset "experiments\yolo-lab\datasets\selat_local_v2" --split val --models "B0=apps/edge-agent/models/yolo26n-head.onnx" --extra-models-dir "experiments\yolo-lab\models" --sweep
```

Output yang dihasilkan:
- `experiments/yolo-lab/reports/benchmark_summary.md` & `.csv` (tabel `mAP`-free CPU `MAE`, `RMSE`, `Exact%`, `Within-+-1%`, `Hard-Neg FP`, `Small-Head Recall`, `Median/P95 ms`, dan rekomendasi `conf`/`iou` terbaik).
- `experiments/yolo-lab/reports/error_gallery/` (20 gambar dengan error hitung terbesar lengkap overlay GT hijau, TP biru, FP merah, FN kuning).

---

### Tahap 4: Uji Sandbox 2 Kamera 1 Ruangan (2D Homography BEV + Hungarian + ROI)

Jalankan server sandbox lokal (port `8766`, tidak bentrok dengan port produksi `3000`/`8000`/`8765`):

```powershell
apps\edge-agent\.venv\Scripts\python experiments\yolo-lab\multicam\demo_server.py
```

Lalu buka `http://127.0.0.1:8766` di browser:
1. Pilih model `.onnx` (baseline `B0` atau model baru hasil Colab) dan atur `conf`, `iou`, serta `Merge Radius (meter)`.
2. Pilih sumber **Mode Live** (2 kamera: webcam laptop + USB/HP/RTSP) atau **Mode Simulasi** (2 file video/foto).
3. Klik **Kalibrasi 4 Titik**: klik 4 titik acuan yang sama (`1 -> 2 -> 3 -> 4`) di Kamera A dan Kamera B pada **bidang tinggi meja/sandaran kursi (~0.8 - 1.0 m)**, bukan di lantai, agar bebas paralaks tinggi kepala.
4. (Opsional) Gambar **Polygon ROI** di Kamera A / Kamera B untuk membuang area koridor luar.
5. Klik **Mulai Live Fusi** untuk memantau tampilan 3-panel: Kamera A, Kamera B, dan **Denah 2D BEV** lengkap dengan garis penyatuan pasangan Hungarian dan angka `Total Fused`.

---

## Automated Tests

```powershell
apps\edge-agent\.venv\Scripts\python -m unittest discover -s experiments/yolo-lab/tests -v
```
