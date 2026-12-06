# 接入知乎 CLI

AgentTeam 的知乎能力走知乎开放平台官方命令行工具 `zhihu-cli`。本文说明怎么装、怎么配凭证、能做什么、边界在哪。

## 为什么装在核心模块而不是技能里

`wda/skills.py` 在加载技能时会对 `skill.py` 做静态审计，其中 `subprocess` 属于硬拦项（"调用外部进程"），命中就拒绝执行。所以：

- **CLI 调用**放在 [wda/zhihu_cli.py](../wda/zhihu_cli.py)
- **技能**（`技能/知乎/SKILL.md`）只做提示词，说明用法与边界

技能是提示词技能时不会触发审计，`issues` 为空，能正常加载。

## 安装

官方 Skill 包地址：

```
https://developer-cdn.zhihu.com/zhihu-cli/releases/stable/skill/zhihu-cli-skill.zip
```

解压到 `整合/工具/zhihu-cli/`（该目录已在 `.gitignore` 里，不入库）。

安装二进制（Windows）：

```powershell
$env:ZHIHU_CLI_HOME = "<项目>/整合/工具/zhihu-cli-home"
cd <项目>/整合/工具/zhihu-cli
powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1
```

macOS / Linux：

```bash
export ZHIHU_CLI_HOME="<项目>/整合/工具/zhihu-cli-home"
cd <项目>/整合/工具/zhihu-cli
bash scripts/setup.sh
```

setup 会从官方 HTTPS manifest 下载当前平台的二进制，并校验：

- 下载源必须是 HTTPS
- 文件 SHA-256 与 manifest 一致
- 归档结构合法
- 二进制自报版本与 manifest 一致

成功后输出 JSON，其中 `binary_path` 是可执行文件的绝对路径。本项目默认到下面这个位置找它，不需要额外配置：

```
工具/zhihu-cli-home/current/zhihu-cli(.exe)
```

也可以用环境变量 `ZHIHU_CLI_HOME` 指到别处。

## 配置凭证

去 <https://developer.zhihu.com/profile> 申请 Access Secret。两种放法，任选其一：

**环境变量**（启动 AgentTeam 的终端）

```powershell
$env:ZHIHU_ACCESS_SECRET = "<your-access-secret>"
```

**系统凭据库**（推荐，避免留在 shell 历史里）

```powershell
"<your-access-secret>" | <binary> auth set --secret-stdin
```

检查：

```
<binary> auth status           # 只查本地，不联网、不消耗额度
<binary> auth status --verify  # 联网验证
```

CLI 的读取顺序是：`ZHIHU_ACCESS_SECRET` 环境变量 → 系统凭据库 → 返回 `AUTH_REQUIRED`。

## 能用什么

对话里说这三条命令，内核直接执行（不经过模型的工具调用）：

| 命令 | 作用 |
|---|---|
| `知乎搜索：关键词` | 搜知乎站内问题、回答、文章 |
| `知乎热榜` | 当前知乎热榜 |
| `知乎直答：问题` | 知乎直答，默认 `zhida-fast-1p5` |

CLI 本身还提供全网搜索、自己的创作/关注/收藏、知识库等能力，当前没有接到对话命令里；需要时可以直接用二进制执行。

## 回退

`知乎搜索` 在 CLI 不可用时会回退到原来的 HTTP 实现（[wda/zhihu_search.py](../wda/zhihu_search.py)），两者都读 `ZHIHU_ACCESS_SECRET`。换实现不该让用户从"有结果"变成"一句话都答不上"。

## 边界

- **摘要不等于原文**：搜索返回的是检索摘要，做事实核查要打开链接读原文。
- **热榜不等于事实**：只说明"现在大家在关注什么"。
- **直答消耗额度**：默认不自动触发，只在显式说「知乎直答：」时调用。
- **只能读当前凭证所属账号**：CLI 不接受别人的 user ID，也不接受 OAuth Token 代替。
- **不碰 Secret**：`wda/zhihu_cli.py` 不打印、不落盘、不把 Secret 拼进命令行参数。

## 排错

| 现象 | 原因与处理 |
|---|---|
| `还没装 zhihu-cli` | 二进制不在预期位置，按上面重新 setup，或用 `ZHIHU_CLI_HOME` 指定 |
| `AUTH_REQUIRED` | 没配 Access Secret，按上面配置后重试 |
| `知乎请求超时` | 网络慢或额度排队；直答默认 200 秒上限 |
| 退出码 3 | CLI 的通用失败码，具体看返回 JSON 里的 `error.code` |
