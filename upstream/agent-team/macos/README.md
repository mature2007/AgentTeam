# Agent Team · macOS 版

> 源码公开，但**禁止商用、禁止参赛**。完整条款见 [LICENSE](LICENSE)。

多智能体协作的数字员工工作台：一个自然语言输入框，主管拆解目标、派单、调用工具、审阅并汇报。

这是 macOS 源码版，不是 Windows 安装包。界面、主对话、工作流、连接器和办公文件处理与 Windows 版共用同一套代码；桌面窗口改用 Cocoa/WebKit，菜单栏图标替代 Windows 托盘。

给接手的 Agent 执行的真机验收清单见 [Agent交接清单.md](Agent交接清单.md)。

> **当前状态：macOS 调优阶段。** 功能可用，但性能可能低于 Windows 版，兼容性也可能出问题。
> Apple Silicon（M1–M4）原生优先；Intel 可通过 Rosetta 运行，但不保证性能。
> 部署见 [部署/macOS-部署.md](部署/macOS-部署.md)，M 系列优化见 [文档/macOS-M系列优化.md](文档/macOS-M系列优化.md)。

## 运行

要求：macOS 12 以上，Python 3.10 以上（建议 3.12）。

```bash
cd AgentTeam-Mac
python3 装环境.py
./.venv/bin/python 启动.py
```

也可以双击 `启动.command`。第一次启动会自动建 `.venv` 并安装依赖。
如果从压缩包解出来双击提示没有权限，先在终端执行一次 `chmod +x 启动.command`。

启动后默认打开原生窗口；窗口关闭后收进菜单栏，点菜单栏图标可以重新打开。没有 pywebview 时会退回系统浏览器，地址是 <http://127.0.0.1:8848>。

首次运行前复制配置模板：

```bash
cp 配置/配置示例.yaml 配置/配置.yaml
```

再编辑 `配置/配置.yaml` 的 `ai.provider` 与 `ai.api_key`。macOS 默认把运行数据放在 `~/Library/Application Support/AgentTeam`，不会写进项目目录。

## macOS 权限

桌面操控需要用户手动授权，系统不会替程序打开：

- 系统设置 → 隐私与安全性 → **辅助功能**：允许 Terminal / AgentTeam 控制键盘鼠标。
- 系统设置 → 隐私与安全性 → **屏幕录制**：允许截图与看屏。

没有授权时，聊天、办公文件、网页界面仍然可用；鼠标键盘与截图会明确报错，不会静默失败。

## 和 Windows 版的差异

| 能力 | macOS 版 |
|---|---|
| 原生窗口 | pywebview + Cocoa/WebKit |
| 托盘 | 菜单栏图标；关窗隐藏，菜单里退出 |
| 开机自启 | LaunchAgent（`~/Library/LaunchAgents/com.agentteam.desktop.plist`） |
| 打开软件 / 文件 / 网址 | `/usr/bin/open`，应用从 `/Applications` 解析 |
| 窗口列表 / 切前台 | Quartz + NSRunningApplication |
| 控件树按名字点击 | 暂不支持；用截图 + 坐标点击 |
| 鼠标键盘 | pyautogui，需要辅助功能权限 |
| 截图 | mss / Pillow，需要屏幕录制权限 |
| Excel / PPT | openpyxl / python-pptx；导出 PDF 走 LibreOffice |
| 微信 wxauto 通道 | 不支持（Windows 专用） |
| Windows 安装包自动更新 | 不支持；macOS 版从源码运行或自行打 .app |

## 打 .app

在 macOS 上执行：

```bash
./.venv/bin/python 脚本/构建Mac版.py
open dist/AgentTeam.app
```

脚本会用 PyInstaller 生成 `dist/AgentTeam.app`，并用 ad-hoc 签名方便本机打开。第一次打开如果被 Gatekeeper 拦住，右键 → 打开。

需要官网下载用的 `.dmg`：

```bash
./.venv/bin/python 脚本/打包MacDMG.py
```

产物在 `dist/AgentTeam-0.7.3-macOS-arm64.dmg`，脚本会打印 SHA-256。

## 目录

| 目录 | 内容 |
|---|---|
| `wda/` | 服务主体：适配器、主管与岗位、模式、工具、工作流、连接器 |
| `wda/platform_compat.py` | macOS 与 Windows 的路径 / 打开方式差异 |
| `技能/`、`开放技能/` | 本地技能说明与脚本 |
| `脚本/构建Mac版.py` | macOS .app 构建脚本 |
| `脚本/打包MacDMG.py` | 把 .app 打成官网下载用的 .dmg |
| `部署/macOS-部署.md` | macOS 部署教程 |
| `文档/macOS-M系列优化.md` | M 系列芯片优化与基准 |
| `官网/` | 官网 macOS 下载卡片、预览与更新说明 |
| `文档/` | 架构、模型接入、MCP、插件、界面与安全审查记录 |

## 许可

源码公开，**不是**开源许可，也**不接受**把这些代码用进商业项目或拿去比赛。详见 [LICENSE](LICENSE)：

- 允许：读代码、克隆、在自己设备上运行，用于个人学习、研究、教学和非商业评估；可自用修改。
- 禁止：**任何商业用途**（含公司内部生产、对外服务、收费产品、投标演示）；**任何竞赛与评比**（学科竞赛、命题赛、黑客松、作品征集、评奖申报、课程评比，个人或团队一律不行）；再分发修改版；去除署名。
- 商用或其他用途需事先取得书面授权。

## 说明

运行需要自己的模型 API Key。这个目录不含真实凭据、聊天数据或本机配置。
