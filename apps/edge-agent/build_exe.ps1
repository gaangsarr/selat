$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
Set-Location $PSScriptRoot

$runningProc = Get-Process -Name "SelatEdgeAgent" -ErrorAction SilentlyContinue
if ($runningProc) {
    Write-Host "=== Menutup SelatEdgeAgent.exe yang sedang berjalan di System Tray sebelum build ulang ==="
    $runningProc | Stop-Process -Force
    Start-Sleep -Seconds 2
}

Write-Host "=== [1/3] Menyiapkan ikon aplikasi Windows (.ico) ==="
.\.venv\Scripts\python.exe tray_app.py --generate-ico selat_agent\ui\selat_icon.ico

Write-Host "=== [2/3] Membangun paket mandiri SelatEdgeAgent.exe (PyInstaller) ==="
.\.venv\Scripts\pyinstaller.exe --noconfirm --clean --workpath build_exe --distpath dist SelatEdgeAgent.spec

Write-Host "=== [3/3] Membuat arsip siap sebar ke laptop lain (.zip) ==="
.\.venv\Scripts\python.exe -c "import shutil; shutil.make_archive('dist/SelatEdgeAgent-Windows-x64', 'zip', 'dist', 'SelatEdgeAgent')"

$zipPath = Join-Path $PSScriptRoot "dist\SelatEdgeAgent-Windows-x64.zip"
$zipMb = [math]::Round((Get-Item $zipPath).Length / 1MB, 1)

Write-Host ""
Write-Host "SELESAI!"
Write-Host "Aplikasi mandiri : $PSScriptRoot\dist\SelatEdgeAgent\SelatEdgeAgent.exe"
Write-Host "Paket siap kirim : $zipPath ($zipMb MB)"
