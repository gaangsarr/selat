# -*- mode: python ; coding: utf-8 -*-
from PyInstaller.utils.hooks import collect_dynamic_libs

ort_binaries = collect_dynamic_libs("onnxruntime")

a = Analysis(
    ["tray_app.py"],
    pathex=["."],
    binaries=ort_binaries,
    datas=[
        ("models/yolo26n-head.onnx", "models"),
        ("models/yolo26n-coco.onnx", "models"),
        ("selat_agent/ui/index.html", "selat_agent/ui"),
        ("selat_agent/ui/fonts", "selat_agent/ui/fonts"),
        ("selat_agent/ui/brand", "selat_agent/ui/brand"),
    ],
    hiddenimports=[
        "pystray._win32",
        "PIL._tkinter_finder",
        "uvicorn.logging",
        "uvicorn.loops",
        "uvicorn.loops.auto",
        "uvicorn.protocols",
        "uvicorn.protocols.http",
        "uvicorn.protocols.http.auto",
        "uvicorn.protocols.websockets",
        "uvicorn.protocols.websockets.auto",
        "uvicorn.lifespan",
        "uvicorn.lifespan.on",
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        "tkinter",
        "matplotlib",
        "scipy",
        "torch",
        "torchvision",
        "ultralytics",
        "IPython",
        "pytest",
        "setuptools",
        "pkg_resources",
        "wheel",
        "pip",
        "unittest",
        "pydoc",
        "doctest",
    ],
    noarchive=False,
    optimize=1,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="SelatEdgeAgent",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon="selat_agent/ui/selat_icon.ico",
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="SelatEdgeAgent",
)
