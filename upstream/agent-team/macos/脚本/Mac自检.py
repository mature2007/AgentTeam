"""macOS 版启动前自检。在 Mac 上运行：

    ./.venv/bin/python 脚本/Mac自检.py
"""

from __future__ import annotations

import importlib
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

checks: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    checks.append((name, bool(ok), detail))


check("运行在 macOS", sys.platform == "darwin", sys.platform)
check("Python 3.10+", sys.version_info >= (3, 10), sys.version.split()[0])

for module, label in (
    ("yaml", "PyYAML"),
    ("pydantic", "pydantic"),
    ("httpx", "httpx"),
    ("websockets", "websockets"),
    ("uvicorn", "uvicorn"),
    ("psutil", "psutil"),
    ("openpyxl", "openpyxl"),
    ("pptx", "python-pptx"),
    ("docx", "python-docx"),
    ("PIL", "Pillow"),
    ("mss", "mss"),
    ("pyautogui", "pyautogui"),
    ("webview", "pywebview"),
    ("AppKit", "PyObjC AppKit"),
    ("Quartz", "PyObjC Quartz"),
):
    try:
        importlib.import_module(module)
        check(label, True)
    except Exception as exc:  # noqa: BLE001
        check(label, False, f"{type(exc).__name__}: {exc}")

try:
    import webview.platforms.cocoa  # noqa: F401

    check("pywebview Cocoa 后端", True)
except Exception as exc:  # noqa: BLE001
    check("pywebview Cocoa 后端", False, str(exc))

check("生产页面存在", (ROOT / "wda" / "web" / "index.html").is_file())
check("配置模板存在", (ROOT / "配置" / "配置示例.yaml").is_file())
check("菜单栏图标存在", (ROOT / "素材" / "AgentTeam-Mac.png").is_file())

try:
    from wda.config import DATA_DIR

    check("数据目录可写", DATA_DIR.is_dir(), str(DATA_DIR))
except Exception as exc:  # noqa: BLE001
    check("数据目录可写", False, str(exc))

try:
    from wda.platform_compat import macos_hardware

    hw = macos_hardware()
    check("Apple Silicon 原生运行", bool(hw.get("apple_silicon")) and not hw.get("rosetta"),
          f"{hw.get('machine')} / 性能核 {hw.get('performance_cores')} / 能效核 {hw.get('efficiency_cores')}")
    check("性能核数量可读", int(hw.get("performance_cores") or 0) > 0, str(hw))
except Exception as exc:  # noqa: BLE001
    check("Apple Silicon 信息可读", False, str(exc))

passed = sum(1 for _, ok, _ in checks if ok)
for name, ok, detail in checks:
    print(("[OK] " if ok else "[!!] ") + name + (f"  {detail}" if detail else ""))
print(f"\n{passed}/{len(checks)} 项通过")
print("== 结论：通过 ==" if passed == len(checks) else "== 结论：未通过 ==")
raise SystemExit(0 if passed == len(checks) else 1)
