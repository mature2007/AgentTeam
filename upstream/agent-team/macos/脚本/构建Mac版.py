"""把 macOS 源码打成 .app。必须在 macOS 上运行。

用法：
    ./.venv/bin/python 脚本/构建Mac版.py
    open dist/AgentTeam.app

为什么不能在这台 Windows 上打：
PyInstaller 不做交叉编译。macOS 的 .app 需要 macOS 上的 Python、
PyObjC、WebKit 和 codesign，Windows 上生成不出能运行的包。
"""

from __future__ import annotations

import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
BUILD = ROOT / "build" / "macos"
APP = DIST / "AgentTeam.app"
PYTHON = ROOT / ".venv" / "bin" / "python"


def run(argv: list[str]) -> None:
    print("+", " ".join(argv))
    subprocess.run(argv, cwd=ROOT, check=True)


def make_icns() -> Path | None:
    source = ROOT / "素材" / "AgentTeam-Mac.png"
    if not source.is_file() or not shutil.which("sips") or not shutil.which("iconutil"):
        return None
    iconset = BUILD / "AgentTeam.iconset"
    if iconset.exists():
        shutil.rmtree(iconset)
    iconset.mkdir(parents=True)
    for size in (16, 32, 64, 128, 256, 512, 1024):
        target = iconset / f"icon_{size}x{size}.png"
        run(["sips", "-z", str(size), str(size), str(source), "--out", str(target)])
    icns = BUILD / "AgentTeam.icns"
    run(["iconutil", "-c", "icns", str(iconset), "-o", str(icns)])
    return icns


def main() -> int:
    if sys.platform != "darwin":
        print("这个脚本只能在 macOS 上运行。Windows 版请用 脚本/构建软件.py。")
        return 2
    if not PYTHON.is_file():
        print("找不到 .venv/bin/python，先运行：python3 装环境.py")
        return 2
    if BUILD.exists():
        shutil.rmtree(BUILD)
    DIST.mkdir(parents=True, exist_ok=True)

    # Apple Silicon 原生优先：默认只打当前机器架构，避免 .app 里混进
    # x86_64 扩展后在 M 系列上走 Rosetta；确实要兼容 Intel 时手动设
    # WDA_MAC_TARGET_ARCH=universal2。
    machine = platform.machine()
    target_arch = os.environ.get("WDA_MAC_TARGET_ARCH", "").strip()
    if not target_arch:
        target_arch = "arm64" if machine == "arm64" else "x86_64"
    os.environ.setdefault("MACOSX_DEPLOYMENT_TARGET", "12.0")

    icon = make_icns()
    data: list[str] = []
    for source, target in (
        (ROOT / "wda" / "web", "wda/web"),
        (ROOT / "wda" / "data", "wda/data"),
        (ROOT / "素材", "素材"),
        (ROOT / "技能", "技能"),
        (ROOT / "桥接", "桥接"),
        (ROOT / "使用说明.md", "."),
        (ROOT / "README.md", "."),
        (ROOT / "LICENSE", "."),
        (ROOT / "requirements.txt", "."),
    ):
        if source.exists():
            data.extend(["--add-data", f"{source}{os.pathsep}{target}"])

    # 只打包配置模板，绝不把用户运行后生成的 配置.yaml（含 API Key）带进 .app。
    for name in ("配置示例.yaml", "配置示例-server.yaml", "插件.yaml", "人格.md"):
        source = ROOT / "配置" / name
        if source.exists():
            data.extend(["--add-data", f"{source}{os.pathsep}配置"])

    argv = [
        str(PYTHON), "-m", "PyInstaller", "--noconfirm", "--clean", "--windowed",
        "--name", "AgentTeam", "--osx-bundle-identifier", "com.agentteam.desktop",
        "--target-arch", target_arch,
        "--paths", str(ROOT), "--collect-submodules", "wda",
        "--collect-all", "webview",
        "--hidden-import", "webview.platforms.cocoa",
        "--hidden-import", "AppKit", "--hidden-import", "Quartz",
        "--exclude-module", "win32api", "--exclude-module", "win32gui",
        "--exclude-module", "win32com", "--exclude-module", "uiautomation",
        "--exclude-module", "wxauto", "--exclude-module", "itchat",
        "--distpath", str(DIST), "--workpath", str(BUILD), "--specpath", str(BUILD),
        *data,
    ]
    if icon:
        argv += ["--icon", str(icon)]
    argv.append(str(ROOT / "启动.py"))
    run(argv)

    if APP.is_dir() and shutil.which("codesign"):
        # 本地 ad-hoc 签名，避免首次打开被系统直接拒绝。
        result = subprocess.run(
            ["codesign", "--deep", "--force", "--sign", "-", str(APP)],
            capture_output=True, text=True,
        )
        if result.returncode:
            print("签名失败（仍可右键打开）：", result.stderr.strip()[:300])
    print(f"\n完成：{APP}")
    print(f"架构：{target_arch}（构建机：{machine}）")
    print(f"运行：open {APP}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
