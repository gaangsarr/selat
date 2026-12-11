# SELAT Edge Agent (`apps/edge-agent`)

Aplikasi Windows mandiri (`127.0.0.1:8765` + *System Tray*) berbasis **pure `onnxruntime` CPU + `opencv-python`** (tanpa PyTorch/Ultralytics) dengan jaminan **0 byte gambar keluar dari perangkat**.

## Fitur Utama
1. **1 Kunci API Fakultas, Multi-Kamera & Multi-Ruang di 1 PC:** Cukup tempel 1 `Faculty API Key` (`selat_fk_...`) untuk mengenali fakultas (misal **Fasilkom UI**), lalu pasangkan beberapa kamera sekaligus ke berbagai ruangan dengan **1 model ONNX bersama di RAM**.
2. **Pilih Ruang Eksisting atau *Quick Create* Ruang Baru:** Bisa langsung memilih ruang berstatus `Belum terhubung CCTV` / `Terputus` atau membuat ruang baru langsung dari jendela Edge Agent.
3. **Universal Camera Support (Semua Jenis Kamera):**
   - **Lokal & Virtual Windows:** Kamera bawaan laptop, **OBS Virtual Camera**, Webcam USB eksternal, Capture Card, DroidCam/Iriun (lengkap dengan nama asli perangkat *Windows DirectShow* + *fallback* `CAP_MSMF`).
   - **Semua Jenis CCTV Wi-Fi / LAN / NVR:** Pemindai otomatis jaringan (*ONVIF WS-Discovery* + *port scan* `554`, `2020`, `8554`, `8080`, `81`) serta *preset* URL **TP-Link Tapo C200C**, **Hikvision**, **Dahua/Imou**, **Ezviz/Bardi**, **IP Webcam HP**, **ESP32-CAM**, maupun URL RTSP/HTTP bebas.
4. **Toggle `HYBRID_MODE` & *Live Preview* Kotak Deteksi:**
   - `HYBRID_MODE = False` (*default*): hanya menjalankan `yolo26n-head.onnx` untuk CCTV sudut tinggi.
   - `HYBRID_MODE = True`: menjalankan *Hybrid Dual-Cue Fusion + Chair-Aware Suppression* (`yolo26n-head.onnx` + `yolo26n-coco.onnx`) untuk kamera jarak dekat / webcam / OBS.
   - Tombol **Tampilkan Preview Deteksi Live** merender kotak deteksi secara *in-memory* lokal (`127.0.0.1`) untuk kebutuhan demo panggung & kalibrasi sudut kamera tanpa menulis file gambar ke disk.

## Perintah Penting (Dari Root Repo `c:\Users\Gangsar\selat`)

```powershell
# Menjalankan aplikasi UI Edge Agent + System Tray langsung dari source
npm run dev:edge

# Membangun paket mandiri SelatEdgeAgent.exe + arsip .zip untuk laptop lain
npm run build:edge

# Menjalankan suite automated test Edge Agent
npm run test:edge

# Uji cepat CLI OpenCV langsung (opsional)
npm run test:webcam
npm run test:webcam:usb
npm run list:cameras
```

## Cara Menjalankan di Laptop Lain (Tanpa Install Python / Git / `.env`)
1. Jalankan `npm run build:edge` di laptop pengembangan ini.
2. Ambil file **`apps/edge-agent/dist/SelatEdgeAgent-Windows-x64.zip`**, kirim ke laptop kedua (via Flashdisk / Google Drive), lalu *Extract All*.
3. Klik ganda **`SelatEdgeAgent.exe`**:
   - Aplikasi otomatis terhubung ke **SELAT Cloud (`selat` Supabase Singapore)**.
   - Tempel `Faculty API Key` yang dibuat dari halaman `/admin` -> *Ruang & kunci API*.
   - Pilih ruangan (atau klik **+ Buat Ruang Baru**), pilih kamera yang terhubung di laptop tersebut, klik **Uji Kamera & Kirim Tes 1-Klik**, lalu klik **Simpan & Jalankan di System Tray**.
