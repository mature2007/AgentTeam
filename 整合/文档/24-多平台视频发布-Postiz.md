# 多平台视频发布：Postiz 接入

## 结论

AgentTeam 的内容出海流程使用 [Postiz](https://github.com/gitroomhq/postiz-app) 作为统一发布后端。Postiz 有公开 API，也可自行部署；其官方 [postiz-agent](https://github.com/gitroomhq/postiz-agent) 也验证了“先上传媒体、再创建多平台帖子”的 Agent 接入方式。AgentTeam 不复制它的源码，只通过 HTTP API 调用已连接的社交账号。

选择它的原因：

- 官方 Public API 同时提供[媒体上传](https://docs.postiz.com/public-api/uploads/upload-file)、[账号发现](https://docs.postiz.com/public-api/integrations/list)和[创建帖子](https://docs.postiz.com/public-api/posts/create)。
- 同一套 API 覆盖 YouTube、TikTok、Instagram、X，平台 OAuth 和上传协议变化由 Postiz 适配。
- AgentTeam 仍掌握发布前审核、成片摘要和人工确认；Postiz 只在确认后收到媒体。
- 同一成片发往多个平台时，本进程会复用上传结果，不重复传四遍。

旧实现把 `video_path` 作为 JSON 字符串直接发给各平台。平台服务器无法读取本机路径，因此那不是有效的视频上传。现在的链路是：

```text
本地 MP4 → Postiz /upload → Postiz 媒体 URL
        → 各平台专属帖子参数 → Postiz /posts → 平台发布任务
```

## 1. 准备 Postiz

可使用 Postiz 云端，也可按其[自托管文档](https://docs.postiz.com/installation/docker-compose)部署。然后在 Postiz 中连接需要的 YouTube、TikTok、Instagram、X 账号，并创建 API Key。

TikTok 的直接发布需要相应应用权限。如果暂时只有 Upload API 权限，可把 `tiktok_posting_method` 改为 `UPLOAD`；视频会进入 TikTok 收件箱，仍需在 TikTok 内完成发布。

## 2. 配置环境变量

密钥不能写进 `配置.yaml` 或仓库。启动 AgentTeam 前设置：

```powershell
$env:POSTIZ_API_KEY = "你的 API Key"
# 自托管时才设置；云端保持默认即可
$env:POSTIZ_API_URL = "https://api.postiz.com"
```

Linux / macOS：

```bash
export POSTIZ_API_KEY='你的 API Key'
export POSTIZ_API_URL='https://api.postiz.com'
```

AgentTeam 会自动读取已连接账号。同一平台只有一个账号时不需要配置 ID；有多个账号时必须明确选择，避免发错账号：

```text
POSTIZ_YOUTUBE_INTEGRATION_ID
POSTIZ_TIKTOK_INTEGRATION_ID
POSTIZ_INSTAGRAM_INTEGRATION_ID
POSTIZ_X_INTEGRATION_ID
```

Integration ID 可从 Postiz 的 `GET /public/v1/integrations` 返回中取得。部署示例文件 `部署/.env.example` 已包含全部变量。

非敏感选项在 `配置/配置.yaml` 的 `postiz` 段设置：

```yaml
postiz:
  enabled: true
  base_url: https://api.postiz.com
  api_key_env: POSTIZ_API_KEY
  youtube_visibility: public
  tiktok_posting_method: DIRECT_POST
  tiktok_privacy_level: PUBLIC_TO_EVERYONE
  timeout_sec: 300
```

`platforms` 段的各平台 OAuth 环境变量保留作配置兼容；当前统一发布链路以 `postiz` 段为准。

## 3. 使用

在主对话输入：

```text
出海
这里放需要改编并发布的原稿。
```

流程会依次完成源稿审核、本土化、图文/短视频改编和成片制作。成片进入“待确认”后会显示确认提示；只有确认闸门放行，才会调用 Postiz。

短视频会投递到 YouTube、TikTok、Instagram 和 X。图文只投递到 Instagram 和 X。单个平台失败不会回滚已成功的平台，结果会分别记录在内容条目的 `deliveries` 中。

由 AgentTeam 生成的媒体会自动向支持该字段的平台携带 AI 内容披露标记。YouTube 可见性、TikTok 发布方式和隐私级别均可配置。

## 4. 失败语义

- 缺少 `POSTIZ_API_KEY`：不发网络请求，状态为“失败”。
- 未连接平台账号：该平台失败，错误会说明需要先连接账号。
- 同平台存在多个账号：拒绝猜测，要求设置对应 Integration ID。
- 文件不存在、为空或格式不支持：上传前失败。
- Postiz 返回错误或无 `postId`：不会标记为“已发出”。
- 发布接口不自动重试，避免网络边界状态不明时重复发帖。

Postiz 返回 `postId` 表示发布任务已被接受，最终平台处理仍可能是异步的。内容出海记录会保留此编号，供后续指标拉取和故障核对。

## 5. 离线验证

测试使用 `httpx.MockTransport` 模拟 Postiz，不需要真实账号，也不会把测试内容发到外网：

```bash
python -m pytest -q tests/test_postiz_publishing.py
python 脚本/内容出自测.py
```
