# SELAT Edge Agent (`apps/edge-agent`)

Engine lokal Windows berbasis **pure `onnxruntime` CPU + `opencv-python`** (tanpa PyTorch/Ultralytics) dengan jaminan **0 byte gambar keluar dari perangkat**.

## Model ONNX (`apps/edge-agent/models/`)
- `yolo26n-head.onnx` (`9.85 MB`, `[1, 5, 8400]`, kelas `0=head`, `conf=0.25`) — **aktif secara bawaan (`HYBRID_MODE = False`)** untuk kamera CCTV sudut tinggi.
- `yolo26n-coco.onnx` (`9.93 MB`, `[1, 84, 8400]`, kelas `0=person` & `56=chair`) — aktif saat **`HYBRID_MODE = True`** (untuk demo *webcam close-up* / sudut *eye-level*) menggunakan algoritma *Hybrid Dual-Cue Fusion + Chair-Aware Suppression*.

## Cara Uji Cepat dengan Webcam Laptop (Tahap 2)

Dari folder utama repo (`c:\Users\Gangsar\selat`), jalankan di terminal IDE:

```powershell
# Mode Hybrid aktif dari awal (cocok untuk uji di depan webcam laptop)
npm run test:webcam

# Atau Mode Head-Only bawaan CCTV (1 model yolo26n-head.onnx)
npm run test:webcam:head
```

### Tombol Pintas di Jendela Preview Webcam
- **`H`** : *Toggle* `HYBRID_MODE` (`ON` <-> `OFF`) secara *real-time*.
- **`S`** : Kirim angka hasil deteksi saat ini ke ruang **Study Area Gedung Baru (Fasilkom UI)** (otomatis memperbarui `http://localhost:3000` dan `http://localhost:3000/admin` lewat Supabase Realtime).
- **`A`** : *Toggle* pengiriman otomatis setiap `5 detik`.
- **`Q` / `ESC`** : Tutup kamera dan bersihkan *buffer* frame dari RAM.
