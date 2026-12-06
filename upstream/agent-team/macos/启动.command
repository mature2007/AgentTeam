#!/bin/zsh
# Agent Team · macOS 双击启动入口
# 有 .venv 就用它；没有则交给系统 python3，启动.py 会自己准备环境。
cd "$(dirname "$0")" || exit 1
if [ -x ".venv/bin/python" ]; then
  exec ".venv/bin/python" "启动.py" "$@"
fi
exec python3 "启动.py" "$@"
