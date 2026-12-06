"""把已构建的 AgentTeam.app 打成 .dmg。只能在 macOS 上运行。

用法：
    ./.venv/bin/python 脚本/构建Mac版.py
    ./.venv/bin/python 脚本/打包MacDMG.py
"""

from __future__ import annotations

import argparse
import hashlib
import platform
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / "dist" / "AgentTeam.app"
DIST = ROOT / "dist"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> int:
    if sys.platform != "darwin":
        print("这个脚本只能在 macOS 上运行。")
        return 2
    if not APP.is_dir():
        print(f"找不到 {APP}，先运行：./.venv/bin/python 脚本/构建Mac版.py")
        return 2
    if not shutil.which("hdiutil"):
        print("找不到 hdiutil（系统自带；确认不是被裁剪的系统）。")
        return 2
    parser = argparse.ArgumentParser()
    parser.add_argument("--version", default="0.7.3")
    args = parser.parse_args()
    arch = "arm64" if platform.machine() == "arm64" else "x86_64"
    target = DIST / f"AgentTeam-{args.version}-macOS-{arch}.dmg"
    if target.exists():
        target.unlink()
    subprocess.run([
        "hdiutil", "create", "-volname", "Agent Team",
        "-srcfolder", str(APP), "-ov", "-format", "UDZO", str(target),
    ], check=True)
    print(f"完成：{target}")
    print(f"体积：{target.stat().st_size / 1024 / 1024:.1f} MB")
    print(f"SHA-256：{sha256(target)}")
    print("把文件名和 SHA-256 填进官网下载卡片与 release.json。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
