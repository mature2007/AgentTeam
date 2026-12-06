# macOS M 系列芯片优化

适用：macOS 12 以上，Apple Silicon（M1 / M2 / M3 / M4）优先。
当前状态：**调优阶段**。功能可用，但性能可能低于 Windows 版，兼容性也可能出问题。

## 1. 先确认是不是原生 arm64

```bash
uname -m
python3 -c "import platform; print(platform.machine())"
sysctl -in sysctl.proc_translated
```

期望：

- `uname -m` = `arm64`
- Python 的 `platform.machine()` = `arm64`
- `sysctl.proc_translated` = `0`

如果 Python 输出 `x86_64`，或 `sysctl.proc_translated` = `1`，说明当前跑在 Rosetta 下。Rosetta 能启动，但会多一层翻译，M 系列优势基本消失，还容易出现原生扩展混用问题。

处理：

1. 安装原生 arm64 Python（python.org 的 macOS arm64 安装包，或 `brew install python@3.12`）。
2. 删掉旧的 `.venv`，用原生 Python 重建：
   ```bash
   rm -rf .venv
   python3 装环境.py
   ```
3. 再跑 `脚本/Mac自检.py`，确认「Apple Silicon 原生运行」为 OK。

## 2. 运行时线程调优

代码位置：`wda/platform_compat.py`

- `macos_hardware()` 读取：
  - `hw.perflevel0.physicalcpu`：性能核数量
  - `hw.perflevel1.physicalcpu`：能效核数量
  - `hw.ncpu`：逻辑核总数
  - `sysctl.proc_translated`：是否 Rosetta
- `apply_macos_runtime_tuning()` 在导入 NumPy / OpenBLAS / 图像库之前设置：
  - `OMP_NUM_THREADS`
  - `OPENBLAS_NUM_THREADS`
  - `VECLIB_MAXIMUM_THREADS`
  - `NUMEXPR_NUM_THREADS`
  - `WDA_MAC_ARM64`

值取**性能核数量**，不是逻辑核全开。M 系列是大小核，全开会让短任务被调度到能效核，反而变慢，还会和 WebKit / Office 抢线程。用户自己设过的环境变量不会被覆盖（`setdefault`）。

调用位置：

- `启动.py`：在 `sys.path` 就绪后、重依赖导入前调用。
- `wda/window.py`：窗口独立进程启动时再调用一次。

## 3. 构建 .app 时的架构

`脚本/构建Mac版.py` 默认按构建机架构打：

- Apple Silicon 构建机 → `--target-arch arm64`
- Intel 构建机 → `--target-arch x86_64`
- 需要兼容 Intel 时手动指定：
  ```bash
  WDA_MAC_TARGET_ARCH=universal2 ./.venv/bin/python 脚本/构建Mac版.py
  ```

默认 `MACOSX_DEPLOYMENT_TARGET=12.0`。

检查产物：

```bash
file dist/AgentTeam.app/Contents/MacOS/AgentTeam
lipo -info dist/AgentTeam.app/Contents/MacOS/AgentTeam
```

期望看到 `arm64`（或 `universal2` 同时含 arm64/x86_64），不应只有 `x86_64`。

## 4. Go 加速器

`脚本/构建加速器.py` 在 macOS 上显式设置：

```text
GOOS=darwin
GOARCH=arm64   # Apple Silicon
```

构建后检查：

```bash
file core/bin/atcore
```

期望 `Mach-O 64-bit executable arm64`。如果还是 x86_64，说明用了 Rosetta 下的 Go 或旧产物，删掉 `core/bin/atcore` 重新构建。

## 5. 办公与外部依赖

- LibreOffice 必须是原生 arm64 版本；x86_64 版本会走 Rosetta，导出 PDF 明显变慢。
- Office for Mac 原生支持 Apple Silicon；但 macOS 版不走 Windows COM，当前走 LibreOffice / python 库降级路径。
- 微信自动化仍不可用；macOS 版只保留官方通道和控制台。
- 控件树按名字点击不支持；macOS 上降级为「截图 + 坐标点击」，这是性能与兼容性差异的主要来源。

## 6. 性能预期

当前是调优阶段，不能承诺和 Windows 版同速。已知差异：

| 项目 | macOS 现状 | 影响 |
|---|---|---|
| 控件树点击 | 不支持，降级截图+坐标 | 慢，且依赖辅助功能/屏幕录制权限 |
| Office COM | 不支持，走 LibreOffice | 首次导出 PDF 慢 |
| 微信 PC 自动化 | 不支持 | 只能用官方通道/控制台 |
| 窗口枚举 | Quartz | 通常可用，但多显示器/全屏下要实测 |
| Retina 坐标 | 需按截图缩放比换算 | 未换算会点偏 |
| 原生架构 | arm64 优先 | Rosetta 下明显变慢 |

## 7. 基准测试

在 Mac 上执行，记录数值再对比：

```bash
# 芯片与核心
sysctl -n machdep.cpu.brand_string
sysctl -n hw.perflevel0.physicalcpu
sysctl -n hw.perflevel1.physicalcpu
sysctl -n hw.ncpu

# 解释器架构
file .venv/bin/python
python -c "import platform; print(platform.machine())"

# 自检
./.venv/bin/python 脚本/Mac自检.py

# 内核
./.venv/bin/python 脚本/内核加固自测.py

# 企业账本并发
./.venv/bin/python 脚本/企业后端并发自测.py

# 冷启动到窗口出现（人工计时，重复 3 次取中位数）
time ./.venv/bin/python 启动.py
```

建议记录：

- 冷启动时间
- 首条消息响应时间
- 截图耗时
- 一次 Excel 读取 + 汇总耗时
- 一次 PPT 导出 PDF 耗时
- 空闲内存 / 峰值内存

## 8. 验收标准

- `脚本/Mac自检.py` 全 OK，包含「Apple Silicon 原生运行」。
- `file .venv/bin/python` 与 `file dist/AgentTeam.app/Contents/MacOS/AgentTeam` 都是 arm64。
- 辅助功能、屏幕录制权限开启后，截图与点击可用。
- Retina 下点击坐标不偏。
- 菜单栏图标、关窗隐藏、退出正常。
- LaunchAgent 自启可开可关。
- 上述基准数据有记录，且和 Windows 版对比时明确标注「macOS 调优阶段」。
