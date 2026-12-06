# Agent Team macOS 部署教程

适用：macOS 12 以上，Apple Silicon（M1 / M2 / M3 / M4）优先。
当前状态：**调优阶段**。功能可用，但性能可能低于 Windows 版，兼容性也可能出问题。

## 1. 包内内容

macOS 源码包包含：

- `启动.py`、`wda/`：应用源码。
- `启动.command`：双击启动入口。
- `装环境.py`：创建 `.venv` 并安装依赖。
- `requirements.txt`：macOS 依赖清单。
- `脚本/构建Mac版.py`：在 macOS 上构建 `.app`。
- `脚本/Mac自检.py`：启动前自检。
- `文档/macOS-M系列优化.md`：M 系列优化与基准说明。
- `配置/配置示例.yaml`：配置模板，不含真实 Key。
- `技能/`、`桥接/`、`素材/`：运行资源。

不包含 `.venv`、`数据/`、真实 `配置/配置.yaml`、API Key。

## 2. 准备

1. macOS 12 以上。
2. Apple Silicon 推荐；Intel 可运行，但不在优先调优范围。
3. 原生 arm64 Python 3.10 以上（建议 3.12）。
4. 构建 `.app` 需要 Xcode Command Line Tools：
   ```bash
   xcode-select --install
   ```

先确认不是 Rosetta：

```bash
uname -m
python3 -c "import platform; print(platform.machine())"
sysctl -in sysctl.proc_translated
```

期望：`arm64`、`arm64`、`0`。

## 3. 解压与权限

把源码包解压到用户目录，例如：

```text
~/Applications/AgentTeam-Mac
```

如果 `启动.command` 双击提示没有权限：

```bash
chmod +x 启动.command
```

从网络下载的包可能带 quarantine：

```bash
xattr -dr com.apple.quarantine AgentTeam-Mac
```

## 4. 安装依赖

```bash
cd ~/Applications/AgentTeam-Mac
python3 装环境.py
```

脚本会创建 `.venv` 并安装依赖。失败时保留最后 30 行 pip 输出，不要只说「装不上」。

## 5. 自检

```bash
./.venv/bin/python 脚本/Mac自检.py
```

期望全部 `[OK]`，最后一行 `== 结论：通过 ==`。

重点看：

- Apple Silicon 原生运行
- pywebview Cocoa 后端
- PyObjC AppKit / Quartz
- 数据目录可写

## 6. 源码运行

```bash
./.venv/bin/python 启动.py
```

或双击 `启动.command`。

首次启动：

- 出现原生窗口和菜单栏图标。
- 关窗是隐藏，不是退出。
- 菜单栏「打开 Agent Team」恢复窗口。
- 菜单栏「退出 Agent Team」退出进程。

如果窗口失败，程序会退回浏览器模式，打开 `http://127.0.0.1:18848/`。

## 7. 配置模型

```bash
test -f 配置/配置.yaml || cp 配置/配置示例.yaml 配置/配置.yaml
```

编辑 `配置/配置.yaml`，填 `ai.provider`、`ai.api_key`、`ai.model`。
也可以启动后在「设置」里填。

macOS 默认数据目录：

```text
~/Library/Application Support/AgentTeam
```

不会写进项目目录。

## 8. 权限

系统设置 → 隐私与安全性：

- **辅助功能**：允许 Terminal 或 AgentTeam，用于键鼠操作。
- **屏幕录制**：允许同一个程序，用于截图。
- 修改权限后完全退出程序再开。

没有权限时，截图会黑图或空图，点击会失败。

## 9. 构建 .app

必须在 macOS 上执行，PyInstaller 不能从 Windows 交叉编译：

```bash
./.venv/bin/python 脚本/构建Mac版.py
open dist/AgentTeam.app
```

默认按构建机架构打包：

- Apple Silicon → `arm64`
- Intel → `x86_64`

需要兼容 Intel 时：

```bash
WDA_MAC_TARGET_ARCH=universal2 ./.venv/bin/python 脚本/构建Mac版.py
```

检查产物：

```bash
file dist/AgentTeam.app/Contents/MacOS/AgentTeam
```

期望 `arm64` 或 `universal2`，不应只有 `x86_64`。

需要给官网提供 `.dmg` 时：

```bash
./.venv/bin/python 脚本/打包MacDMG.py
```

产物：`dist/AgentTeam-0.7.3-macOS-arm64.dmg`，脚本会打印 SHA-256。把文件名和哈希填进官网下载卡片与 `release.json`。

首次打开被 Gatekeeper 拦截时，右键 → 打开。不要直接关掉安全设置。

## 10. 登录自启

```bash
./.venv/bin/python -c "from wda import autostart; print(autostart.set_enabled(True))"
```

检查：

```bash
plutil -lint ~/Library/LaunchAgents/com.agentteam.desktop.plist
launchctl print gui/$(id -u)/com.agentteam.desktop
```

关闭：

```bash
./.venv/bin/python -c "from wda import autostart; print(autostart.set_enabled(False))"
```

## 11. 验证清单

```bash
./.venv/bin/python 脚本/Mac自检.py
./.venv/bin/python 脚本/内核加固自测.py
./.venv/bin/python 脚本/企业后端并发自测.py
```

人工验证：

- 窗口出现、菜单栏图标出现。
- 关窗隐藏、菜单恢复、菜单退出。
- 设置里能保存模型。
- 截图能生成 PNG。
- 点击位置不偏（Retina 重点）。
- 打开 Safari / Terminal / 文件路径。
- 自启可开可关。

## 12. 常见问题

**Python 是 x86_64**
用 Rosetta 了。装原生 arm64 Python，删 `.venv` 重建。

**窗口打不开**
看 `~/Library/Application Support/AgentTeam/日志/窗口.log`。
确认 `pywebview`、`AppKit`、`Quartz` 已安装。

**截图黑图**
屏幕录制权限没给，或改权限后没重启程序。

**点击偏移**
Retina 下截图是 2x 像素，点击坐标是点。需要按截图宽 / 逻辑宽换算。

**Office 导出慢**
macOS 不走 Windows COM，走 LibreOffice。确认 LibreOffice 是 arm64 原生版本。

**微信不自动**
macOS 版不接 wxauto；只用官方通道和控制台。

## 13. 官网下载项

官网页面需要新增 macOS 下载卡片，建议文案：

- 标题：Agent Team for macOS
- 标记：Apple Silicon · 调优阶段
- 说明：支持 macOS 12+，M1–M4 原生优先；性能可能低于 Windows 版，兼容性问题请反馈。
- 文件：`AgentTeam-0.7.3-macOS-arm64.zip`（或 `.dmg`）
- 校验：SHA-256 必须显示
- 部署教程：链接到本文

官网负责部署的人需要同步更新：

1. 下载卡片。
2. `release.json` 的 `assets.macos`。
3. SHA-256。
4. 部署教程链接。
5. 调优阶段说明。

不要写「和 Windows 版性能一致」或「完全兼容」。当前没有这个证据。
