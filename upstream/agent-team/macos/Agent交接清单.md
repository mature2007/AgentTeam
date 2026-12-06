# Agent Team macOS 适配交接清单

> 这份文档是给接手的 Agent 读的执行单，不是宣传材料。
>
> 基线：Windows 源码提交 `e98da35`。macOS 源码目录：`D:\AgentTeam-Mac`。
> 当前生成环境是 Windows 11，**没有在真实 Mac 上运行过**。
> 所以现在的准确状态是：**源码移植完成，真机验收未完成**。
> 接手 Agent 不得把下面任何一项标成 PASS，除非它自己跑过命令并贴出输出。
> 部署步骤见 `部署/macOS-部署.md`，M 系列优化见 `文档/macOS-M系列优化.md`。

## 0. 事实边界

已经完成的部分：

- 复制出独立 macOS 源码树，没有覆盖 Windows 版。
- 增加 `wda/platform_compat.py`，集中处理 macOS 的打开方式、应用路径和数据目录。
- `wda/desktop.py` 增加 Cocoa 窗口、菜单栏图标、关窗隐藏、菜单退出。
- `wda/autostart.py` 增加 LaunchAgent 登录自启。
- `wda/modes/system/desktop_ops.py` 增加 macOS 的打开软件、关闭应用、窗口/浏览器解析。
- `wda/modes/system/gui_ops.py` 增加 Quartz 窗口列表、NSRunningApplication 切前台、pyautogui 键鼠。
- 去掉 `pywin32`、`uiautomation`、`wxauto` 等 Windows 依赖；`requirements.txt` 改为 macOS 清单。
- 增加 `启动.command`、`脚本/构建Mac版.py`、`脚本/Mac自检.py`、macOS 版 README 与使用说明。
- 已做静态验证：全部 Python 编译通过；配置自测通过；内核加固自测 26/26 通过；macOS 打开逻辑与 LaunchAgent plist 用模拟环境验证通过。

没有完成、也不能在这台 Windows 上完成的部分：

- 没有启动过 Cocoa/WebKit 窗口。
- 没有运行过 `NSStatusItem` 菜单栏图标。
- 没有运行过 Quartz 窗口枚举和 `NSRunningApplication` 激活。
- 没有运行过 `launchctl bootstrap`。
- 没有构建过 `.app`，也没有跑过 codesign / Gatekeeper。
- 没有验证过 macOS 辅助功能、屏幕录制权限。
- 没有验证过 Retina 下截图坐标与点击坐标是否一致。
- 没有验证过 pywebview 默认 Cocoa 菜单是否仍为英文。

## 1. 接手纪律

1. 不要修改 `D:\AgentTeam-0.7.3-r6-Source-Handover\AgentTeam`。那是 Windows 源树。
2. 不要覆盖用户已有的 `配置/配置.yaml`；它可能含真实 API Key。
3. 不要执行 `rm -rf`、不要清空用户目录、不要删除 `~/Library/Application Support/AgentTeam`。
4. 每项验收都要记录：命令、实际输出、日志路径、PASS/FAIL。
5. 没有真实输出就写 UNVERIFIED，不要写「应该可以」。
6. 测试用假 Key、临时文件，不要用用户的真实模型额度。
7. 改完代码必须重跑第 7 节回归；回归不过不能交付。

## 2. 环境与依赖

- [ ] **M01 系统版本**
  - 命令：`sw_vers && uname -m && python3 --version`
  - 期望：macOS 12 以上；Python 3.10 以上；记录 Intel 还是 Apple Silicon。

- [ ] **M02 建环境**
  - 命令：`cd AgentTeam-Mac && python3 装环境.py`
  - 期望：生成 `.venv/bin/python`，依赖安装成功。
  - 失败时记录：最后 30 行 pip 输出；不要只说「装不上」。

- [ ] **M03 自检**
  - 命令：`./.venv/bin/python 脚本/Mac自检.py`
  - 期望：全部 `[OK]`，最后一行 `== 结论：通过 ==`。
  - 失败时记录：哪一项是 `[!!]`、异常类型、模块名。

- [ ] **M04 窗口依赖**
  - 命令：`./.venv/bin/python -c "import webview, AppKit, Quartz, pyautogui; print('OK')"`
  - 期望：打印 `OK`。
  - 说明：`AppKit` / `Quartz` 缺失通常是 PyObjC 没装全。

- [ ] **M05 配置**
  - 命令：`test -f 配置/配置.yaml || cp 配置/配置示例.yaml 配置/配置.yaml`
  - 期望：只创建模板；不要写入真实 Key。
  - 检查：`grep -n 'api_key' 配置/配置.yaml` 应为空值或占位值。

- [ ] **M06 中文路径**
  - 把项目复制到含中文和空格的路径，例如 `~/Desktop/Agent Team 测试/AgentTeam-Mac`，重跑 M02/M03。
  - 期望：不因路径空格或中文崩溃。

## 3. 首次启动与窗口

- [ ] **M10 源码启动**
  - 命令：`./.venv/bin/python 启动.py`
  - 期望：出现原生窗口；菜单栏出现 Agent Team 图标；控制台无 Traceback。
  - 如果失败：记录窗口日志 `~/Library/Application Support/AgentTeam/日志/窗口.log` 和启动日志。

- [ ] **M11 关窗隐藏**
  - 操作：点窗口左上角红色关闭按钮。
  - 期望：窗口消失，但进程仍在；菜单栏图标仍在。
  - 命令：`pgrep -fl 'AgentTeam|启动.py'`
  - 再点菜单栏「打开 Agent Team」，期望窗口恢复。
  - 点菜单栏「退出 Agent Team」，期望进程退出。

- [ ] **M12 菜单栏图标**
  - 检查：图标是否为模板图、是否随明暗模式变色、是否有「打开 / 退出」两个菜单项。
  - 失败时记录：`NSStatusItem` 是否被提前释放、`before_show` 是否真的触发。

- [ ] **M13 数据目录**
  - 命令：`ls -la "$HOME/Library/Application Support/AgentTeam"`
  - 期望：日志、工作区、回传区等目录生成。
  - 检查：项目目录下没有新建 `数据/`（源码版应使用用户库目录）。

- [ ] **M14 浏览器兜底**
  - 临时让 pywebview 不可用（改名或 `pip uninstall` 后）再启动。
  - 期望：`启动.py` 不崩，打开系统浏览器 `http://127.0.0.1:8848/`。
  - 测试后恢复依赖。

- [ ] **M15 单实例**
  - 连续启动两次 `启动.py`。
  - 期望：第二个进程不打开第二个窗口；文件锁生效。
  - 目前限制：第二个进程不会自动把第一个窗口带到前台，只提示已在运行。若要求更好，补 macOS 的 `osascript`/NSRunningApplication 激活。

## 4. 权限与桌面操控

- [ ] **M20 辅助功能权限**
  - 系统设置 → 隐私与安全性 → 辅助功能：勾选 Terminal 或 AgentTeam。
  - 命令：`./.venv/bin/python -c "import pyautogui; print(pyautogui.position())"`
  - 期望：返回当前鼠标坐标，不报权限错误。

- [ ] **M21 屏幕录制权限**
  - 系统设置 → 隐私与安全性 → 屏幕录制：勾选同一个程序。
  - 命令：调用界面「截个屏」或 `mss` 截一张图。
  - 期望：生成 PNG；不是黑图或空图。
  - 修改权限后要完全退出程序再开。

- [ ] **M22 窗口操作**
  - 通过界面或工具调用 `gui.windows`。
  - 期望：列出 Safari、Finder、Terminal 等可见窗口。
  - 调用 `gui.focus` 切到 Safari。
  - 期望：Safari 到前台。
  - 调用 `gui.controls` / `gui.click`。
  - 期望：明确返回「macOS 版暂不支持控件树」，不是假装成功。

- [ ] **M23 Retina 坐标**
  - 截图后读取像素尺寸：`sips -g pixelWidth -g pixelHeight 截图.png`
  - 对比 `pyautogui.size()` 返回的逻辑尺寸。
  - 在已知位置点一次 `gui.click_at`。
  - 期望：点击位置与截图位置一致。
  - 风险：Retina 下截图可能是 2x 像素，而点击坐标是点；不一致时要做 `scale = 截图宽 / 逻辑宽` 的换算。这是 macOS 版最高风险项之一。

- [ ] **M24 中文输入**
  - 调用 `gui.type("你好")`。
  - 期望：如果 pyautogui 不支持非 ASCII，必须明确报错或改走其他路径。
  - 当前代码没有为 macOS 实现中文输入兜底；不要声称支持。

- [ ] **M25 快捷键**
  - 调用 `gui.key("ctrl+v")`，期望映射为 `command+v`。
  - 在 TextEdit 里验证粘贴。
  - 检查 `cmd` / `command` / `option` 写法是否都能用。

## 5. 打开软件与文件

- [ ] **M30 打开网址**
  - 调用 `open_app("https://example.com")`。
  - 期望：默认浏览器打开。

- [ ] **M31 打开应用**
  - 依次测试：`Safari`、`Terminal`、`Notes`、`Finder`、`WeChat`（若装了）。
  - 期望：应用启动；`Finder` 能打开窗口。
  - 失败时记录：`app_candidates` 是否找到 `.app`，路径是 `/Applications` 还是 `/System/Applications/Utilities`。

- [ ] **M32 打开路径**
  - 测试含中文和空格的文件：`open_app("/Users/.../测试 文件.txt")`。
  - 期望：用默认程序打开，不报 `No such file`。

- [ ] **M33 关闭应用**
  - 测试 `close_app("Safari")`，期望关闭。
  - 测试 `close_app("Finder")`，期望明确拒绝。
  - 不要测试系统关键进程。

- [ ] **M34 Windows 别名**
  - 测试 `记事本`、`cmd`、`画图`。
  - 期望：明确说找不到，并提示用 `.app` 全路径；不能弹出 macOS 系统错误框。
  - 如果产品需要，补映射：`记事本 → TextEdit`、`cmd → Terminal`、`画图 → Preview`。

## 6. 办公文件与自启打包

- [ ] **M40 Excel**
  - 用 openpyxl 建一个含中文表头的小 xlsx，读结构、汇总、另存。
  - 期望：中文不乱码，文件能打开。

- [ ] **M41 PPT**
  - 用 python-pptx 建 3 页含中文的 PPT，读结构、改文字、保存。
  - 期望：PowerPoint / Keynote 能打开。

- [ ] **M42 导出 PDF**
  - 安装 LibreOffice 后测试导出 xlsx / pptx 为 PDF。
  - 期望：走 `/Applications/LibreOffice.app/Contents/MacOS/soffice`。
  - 没有 LibreOffice 时：应明确提示「没找到 LibreOffice」，不能只报 COM 失败。

- [ ] **M43 Office COM 缺失**
  - 确认 macOS 上不会因为 `import win32com` 崩溃。
  - 期望：捕获 ImportError 后继续走 LibreOffice 或明确失败。

- [ ] **M44 大文件与编码**
  - 用一个 1 万行左右的 csv/xlsx 测读取和汇总。
  - 期望：UTF-8 中文正常；没有 Windows GBK 假设。

- [ ] **M50 登录自启**
  - 命令：`./.venv/bin/python -c "from wda import autostart; print(autostart.set_enabled(True))"`
  - 期望：返回 `ok: True`；生成 `~/Library/LaunchAgents/com.agentteam.desktop.plist`。
  - 命令：`plutil -lint ~/Library/LaunchAgents/com.agentteam.desktop.plist`
  - 命令：`launchctl print gui/$(id -u)/com.agentteam.desktop`
  - 再调用 `set_enabled(False)`，期望 plist 删除、launchctl 中消失。
  - 注意：源码运行和 `.app` 运行的可执行路径不同；`.app` 里 `sys.executable` 应是 app 内可执行文件。

- [ ] **M51 构建 .app**
  - 命令：`./.venv/bin/python 脚本/构建Mac版.py`
  - 期望：`dist/AgentTeam.app` 生成；ad-hoc 签名成功或给出明确签名失败原因。
  - 命令：`open dist/AgentTeam.app`
  - 首次被 Gatekeeper 拦截时：右键 → 打开；记录系统提示原文。

- [ ] **M52 .app 内容**
  - 检查 `.app` 内没有真实 `配置/配置.yaml`。
  - 检查 `.app` 内包含 `wda/web`、`技能`、`桥接`、图标。
  - 检查 `Info.plist` 的 `CFBundleDisplayName`、`CFBundleIdentifier`、`CFBundleShortVersionString`。

## 7. 汉化清单

当前界面大部分已经是中文。对 `wda/web/index.html` 做文本节点扫描，纯英文可见文本只剩 7 个：

```text
Agent Team
Ctrl K
Token Plan
me
Enter
Shift
×
```

其中 `Agent Team` 是产品名，`Token Plan` 是套餐名，`me` 是内部标识，`×` 是符号。真正需要处理的是 Mac 快捷键提示。

- [ ] **M60 快捷键文案**
  - `Ctrl+K` / `Ctrl K` / `title="新建任务（Ctrl+K）"` 改为 Mac 的 `⌘K`。
  - 文件：`wda/web/index.html` 第 6111、6115、6139 行附近。
  - 期望：Mac 上不再显示 Windows 的 Ctrl。

- [ ] **M61 发送键提示**
  - `Enter 发送 · Shift + Enter 换行` 改为 `↩ 发送 · ⇧↩ 换行` 或明确写 `Return` / `Shift+Return`。
  - 涉及 `wda/web/index.html` 第 6249、6299、14333、14550 行附近。
  - 期望：与 Mac 键盘一致，不要保留 Windows 习惯。

- [ ] **M62 pywebview 默认菜单**
  - 启动后检查屏幕顶部菜单：About / Quit / Edit / Window 是否英文。
  - 如果英文：在 `webview.start()` 前用 `webview.menu` 设置中文菜单，或直接用 Cocoa `NSMenu` 替换。
  - 期望：应用菜单、编辑菜单、窗口菜单均为中文；至少 About / Quit 是中文。
  - 记录：实际菜单项文字清单。

- [ ] **M63 应用名与 Dock**
  - 源码运行看菜单栏和 Dock 是否显示 `Agent Team`，不是 `Python`。
  - `.app` 运行看 Dock 名称、About 面板名称、活动监视器名称。
  - 当前已在 `wda/desktop.py` 调用 `NSProcessInfo.setProcessName_("Agent Team")`，但未真机验证。

- [ ] **M64 Info.plist 本地化**
  - 在构建脚本或 `Info.plist` 中补：
    - `CFBundleDisplayName = Agent Team`
    - `CFBundleName = Agent Team`
    - `CFBundleDevelopmentRegion = zh_CN`
    - `CFBundleLocalizations = [zh_CN, en]`
    - `NSHumanReadableCopyright`
  - 期望：Finder、About、Dock 都显示中文/正确名称。

- [ ] **M65 Python 错误文案**
  - 扫描 `wda/` 里用户可见的英文异常，例如 `launchctl`、`codesign`、`sips`、`open`、PyObjC 抛出的英文。
  - 期望：对外显示中文 + 下一步；原始英文只进日志。
  - 不要翻译内部 key、协议字段、模型名。

- [ ] **M66 Windows 残留**
  - 命令：`grep -RInE 'Windows|C:\\\\|\\.exe|Program Files|LOCALAPPDATA' README.md 使用说明.md wda/web/index.html`
  - 期望：只保留「Windows 版不支持 / 差异说明」的上下文，不出现让 Mac 用户照做的 Windows 命令。
  - 特别检查：安装依赖提示、启动提示、微信提示。

- [ ] **M67 编码与字体**
  - 命令：`file -I` 检查所有 md/py/html 为 UTF-8。
  - 期望：无 GBK、无乱码。
  - 检查长中文段落在窗口窄宽度下不溢出。

- [ ] **M68 术语统一**
  - 统一「模型供应商 / 推理档位 / 连接器 / 工作流 / 数字员工」等词。
  - 英文 `Low / High / Max` 是否保留，由产品决定；不要一半中文一半英文。

## 8. 回归

- [ ] **M70** `./.venv/bin/python 脚本/Mac自检.py`
- [ ] **M71** `./.venv/bin/python 脚本/配置自测.py`
- [ ] **M72** `./.venv/bin/python 脚本/内核加固自测.py`
- [ ] **M73 服务冒烟**
  - `./.venv/bin/python 启动.py --server`
  - `curl -s http://127.0.0.1:8848/api/status`
  - 期望：返回本机状态 JSON；不依赖真实模型 Key。
- [ ] **M74 界面回归**
  - 现有 `脚本/界面无头验收.py` 使用 Edge 路径，macOS 上大概率不能直接跑。
  - 接手 Agent 应复制一份 `脚本/Mac界面验收.py`，用 Playwright Chromium 或系统 Safari 驱动，覆盖：主对话、模型切换、工作流、连接器、设置、窄窗口。
  - 期望：至少覆盖桌面 1410×805 和窄窗 510×645 两个尺寸。

## 9. 已知风险，不要当成已解决

1. **Cocoa 菜单栏未真机运行**：`NSStatusItem` 的生命周期、`before_show` 触发时机、菜单 target 释放都可能出问题。
2. **Retina 坐标**：截图像素坐标与点击逻辑坐标可能差 2 倍，`gui.click_at` 可能点偏。
3. **pywebview 默认菜单**：Cocoa 会生成英文 About/Quit/Edit/Window，当前没有替换。
4. **权限**：辅助功能、屏幕录制权限必须用户手动开；没开时截图/键鼠会失败。
5. **launchctl**：不同 macOS 版本对 `bootstrap/bootout` 行为略有差异，必须真机跑。
6. **PyInstaller**：PyObjC/WebKit 的 hooks 可能漏模块；`.app` 需要真机构建后逐项打开。
7. **`open -a` 应用名**：`Microsoft Word`、`Visual Studio Code` 等名称可能随安装语言变化。
8. **微信**：wxauto 是 Windows 专用；macOS 版只保留官方通道和控制台。
9. **中文输入**：pyautogui 对非 ASCII 支持有限，当前没有实现中文输入兜底。
10. **单实例**：第二个进程只提示已在运行，不会把第一个窗口激活。

## 10. 交付格式

接手 Agent 完成后，按下面格式回报，不要写长篇感想：

```text
M01 PASS  sw_vers=... / python=...
M02 PASS  .venv/bin/python 存在
...
M23 FAIL  截图 2x，点击偏移 2 倍；已加 scale 换算，复测通过
M62 FAIL  About/Quit 仍英文；未改，留待产品决定
```

每个 FAIL 必须附：

- 复现命令
- 实际输出
- 日志路径
- 是否已修
- 修复后复测结果

最后给一句总结：`PASS xx / FAIL xx / UNVERIFIED xx`。不要把 UNVERIFIED 混进 PASS。
