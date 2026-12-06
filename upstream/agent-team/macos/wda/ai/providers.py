"""AI 供应商注册表 —— 「原生支持」的核心。

为什么需要它
------------
用户不应该去翻文档抄 base_url 和模型名。这里把 DeepSeek 和商汤日日新
（SenseNova）的官方端点、可用模型、默认参数、申请入口全部内置成预设：
用户只需要提供 ``api_key``，其余自动带出。

同时注册表是**可扩展**的：新增一家供应商 = 在 ``PRESETS`` 里加一条，
不需要改客户端、不需要改 Agent、不需要改前端。

信息核验时间：2026-10-08
-----------------------
- DeepSeek：``deepseek-chat`` / ``deepseek-reasoner`` 两个旧别名已于
  2026-07-24 退役，继续使用会直接报错。当前主力模型是 ``deepseek-flash``
  （即 DeepSeek-V4.1-Flash，2026-09-10 转 GA，原生多模态）。
- 商汤：新平台 ``token.sensenova.cn/v1`` 公测期免费；企业版走
  ``api.sensenova.cn/compatible-mode/v2``。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

# ------------------------------------------------------------------ 数据结构


@dataclass(frozen=True, slots=True)
class ModelSpec:
    id: str
    label: str
    #: 是否推荐作为默认模型
    recommended: bool = False
    #: 是否还能正常调用（False = 已退役/会报错）
    available: bool = True
    #: 是否支持图片输入
    vision: bool = False
    #: 是否可作对话模型（图像生成专用模型为 False）
    chat_capable: bool = True
    #: 上下文窗口（token）。用于算「当前对话占了多少」并触发自动压缩。
    #:
    #: >> 别为了「保险」往小里填 <<
    #: 算小了**有真实代价**：会白白触发压缩、白丢历史，用户还会以为
    #: 这个模型只支持这么点窗口（界面上就是这么显示的）。
    #: 本项目就踩过：deepseek-flash 官方 1M，清单里写的 128K。
    #: 所以按官方文档填真实值，填错了再改；判断不了就别瞎猜。
    context_window: int = 128_000
    #: 单次输出上限（token）。0 = 不知道，按 max_tokens 配置走。
    #: 界面会显示，也用来在用户填了离谱的 max_tokens 时提醒一句。
    max_output: int = 0
    note: str = ""


@dataclass(frozen=True, slots=True)
class ProviderPreset:
    id: str
    label: str
    #: OpenAI 兼容端点。原生供应商必须内置，用户无需填写。
    base_url: str
    key_env: str
    key_url: str
    models: tuple[ModelSpec, ...]
    docs_url: str = ""
    note: str = ""
    #: 供应商层面的默认采样参数（各家默认值不同，这里对齐官方推荐）
    default_temperature: float = 0.7
    default_top_p: float = 1.0
    #: 该端点最大输出 token（用于 clamp 用户配置）
    max_output_tokens: int = 8192
    #: 需要用户手填 base_url（仅 custom 类）
    requires_manual_base_url: bool = False
    tags: tuple[str, ...] = field(default_factory=tuple)
    #: 是否支持 OpenAI 兼容的原生 function calling（tools 参数 + tool_calls 返回）。
    #: False = 只能用提示词里写 JSON 的土办法。
    supports_tools: bool = True

    # -------------------------------------------------------------- 便捷方法

    def default_model(self) -> str:
        for m in self.models:
            if m.recommended and m.available and m.chat_capable:
                return m.id
        for m in self.models:
            if m.available and m.chat_capable:
                return m.id
        return self.models[0].id if self.models else ""

    def model_ids(self) -> list[str]:
        return [m.id for m in self.models]

    def find(self, model_id: str) -> ModelSpec | None:
        for m in self.models:
            if m.id == model_id:
                return m
        return None


@dataclass(slots=True)
class ResolvedEndpoint:
    """最终用于发请求的端点信息。"""

    provider_id: str
    provider_label: str
    base_url: str
    model: str
    api_key: str
    temperature: float
    top_p: float
    #: 推理强度（low / medium / high）；空 = 不传该参数
    reasoning_effort: str = ""
    #: 是否用了内置原生预设（True = 用户没填地址，全靠注册表）
    is_native: bool = True
    warnings: list[str] = field(default_factory=list)

    @property
    def chat_url(self) -> str:
        return self.base_url.rstrip("/") + "/chat/completions"

    @property
    def ready(self) -> bool:
        return bool(self.api_key and self.base_url and self.model)


# ------------------------------------------------------------------ 内置预设

_DEEPSEEK = ProviderPreset(
    id="deepseek",
    label="DeepSeek 官方",
    base_url="https://api.deepseek.com/v1",
    key_env="DEEPSEEK_API_KEY",
    key_url="https://platform.deepseek.com/api_keys",
    docs_url="https://api-docs.deepseek.com/zh-cn",
    note=(
        "deepseek-chat / deepseek-reasoner 两个旧别名已于 2026-07-24 退役，"
        "继续使用会直接报错。当前主力为 deepseek-flash（V4.1-Flash）。"
        "错峰时段（非周一至周五 09:00-12:00 / 14:00-18:00 北京时间）价格减半。"
    ),
    default_temperature=0.7,
    max_output_tokens=8192,
    tags=("国产", "性价比", "原生多模态"),
    models=(
        ModelSpec(
            id="deepseek-flash",
            label="V4.1-Flash（推荐·快·便宜·原生图片理解）",
            recommended=True,
            vision=True,
            # 官方文档（2026-10-17 核）：上下文 1M，输出最大 384K。
            # 之前这里写 128_000 是错的 —— 算小了会**白白触发压缩**、
            # 白丢历史，还让用户以为这个模型只支持 128K。
            context_window=1_000_000,
            max_output=384_000,
            note="2026-09-10 转 GA。552B MoE，Agent 基准超过 V4-Pro。上下文 1M。",
        ),
        ModelSpec(
            id="deepseek-v4-pro",
            label="V4-Pro（复杂推理，官方计划逐步下线）",
            context_window=1_000_000,
            max_output=384_000,
            note="2026-09-14 起请求被路由到 V4.1-Flash，按 V4.1 计费。",
        ),
        ModelSpec(
            id="deepseek-v4-flash",
            label="V4-Flash（已退役，临时路由到 V4.1）",
            available=False,
            note="保留兼容，实际由 V4.1-Flash 服务。",
        ),
        ModelSpec(
            id="deepseek-v4-flash-vision-exp",
            label="V4-Flash-Vision-Exp（已退役）",
            available=False,
            vision=True,
            note="能力已并入 V4.1-Flash，勿再使用。",
        ),
        ModelSpec(
            id="deepseek-chat",
            label="deepseek-chat（已于 2026-07-24 退役，会报错）",
            available=False,
            note="仅列出用于提醒迁移，不要选。",
        ),
        ModelSpec(
            id="deepseek-reasoner",
            label="deepseek-reasoner（已于 2026-07-24 退役，会报错）",
            available=False,
            note="仅列出用于提醒迁移，不要选。",
        ),
    ),
)

_SENSENOVA = ProviderPreset(
    id="sensenova",
    label="商汤日日新 SenseNova（新平台·公测免费）",
    base_url="https://token.sensenova.cn/v1",
    key_env="SENSENOVA_API_KEY",
    key_url="https://platform.sensenova.cn/console/keys",
    docs_url="https://platform.sensenova.cn/",
    note=(
        "公测期免费：每个模型 1500 次请求 / 5 小时，单账号最多 20 个 Key。"
        "OpenAI 兼容，支持流式、函数调用、JSON 模式与图片输入。"
        "注意：sensenova-u1-fast / u1.5-lite 是图像生成专用接口，"
        "不能配置为对话模型。"
    ),
    default_temperature=0.6,
    default_top_p=0.95,
    max_output_tokens=32768,
    tags=("国产", "免费公测", "多模态"),
    models=(
        ModelSpec(
            id="sensenova-6.8-flash-lite",
            label="SenseNova 6.8 Flash Lite（推荐·轻量多模态 Agent）",
            recommended=True,
            vision=True,
            context_window=256_000,
            note="适配数据分析与复杂信息呈现场景。",
        ),
        ModelSpec(
            id="sensenova-6.7-flash-lite",
            label="SenseNova 6.7 Flash Lite",
            vision=True,
            context_window=128_000,
        ),
        ModelSpec(
            id="kimi-k3",
            label="Kimi K3（聚合托管·1M 上下文·原生多模态 Agent）",
            vision=True,
            context_window=1_000_000,
            note="该端点同时聚合了第三方模型，可一并选用。",
        ),
        ModelSpec(
            id="glm-5.2",
            label="GLM-5.2（聚合托管·长程 Coding）",
            context_window=200_000,
        ),
        ModelSpec(
            id="deepseek-v4-pro",
            label="DeepSeek V4 Pro（聚合托管）",
        ),
        ModelSpec(
            id="sensenova-u1-fast",
            label="SenseNova U1 Fast（图像生成专用·不可作对话模型）",
            available=False,
            chat_capable=False,
            note="走 /v1/images/generations，不要配置为对话模型。",
        ),
        ModelSpec(
            id="sensenova-u1.5-lite",
            label="SenseNova U1.5 Lite（图像生成/编辑专用·不可作对话模型）",
            available=False,
            chat_capable=False,
            note="走 /v1/images/generations 与 /v1/images/edits。",
        ),
    ),
)

_SENSENOVA_ENT = ProviderPreset(
    id="sensenova-enterprise",
    label="商汤日日新 企业版 ModelStudio",
    base_url="https://api.sensenova.cn/compatible-mode/v2",
    key_env="SENSETIME_API_KEY",
    key_url="https://platform.sensenova.cn/console/keys",
    docs_url="https://www.sensecore.cn/help/docs/model-as-a-service/nova/overview/compatible-mode",
    note="企业/ModelStudio 合约账号走的旧兼容端点，与免费新平台不通用 Key。",
    default_temperature=0.6,
    default_top_p=0.7,
    max_output_tokens=32768,
    tags=("国产", "企业版"),
    models=(
        ModelSpec(
            id="SenseNova-V6-5-Pro",
            label="SenseNova-V6-5-Pro（多模态·旗舰）",
            recommended=True,
            vision=True,
            context_window=128_000,
        ),
        ModelSpec(id="SenseNova-V6-Pro", label="SenseNova-V6-Pro（多模态）", vision=True),
        ModelSpec(id="SenseChat-5", label="SenseChat-5（128K 通用）", context_window=128_000),
        ModelSpec(id="SenseChat-Turbo", label="SenseChat-Turbo（快速问答）", context_window=32_000),
        ModelSpec(id="SenseChat", label="SenseChat（V4 基础版，4K）", context_window=4_000),
        ModelSpec(id="SenseChat-5-Cantonese", label="SenseChat-5-Cantonese（粤语）"),
    ),
)

_MOONSHOT = ProviderPreset(
    id="moonshot",
    label="Moonshot 月之暗面 Kimi",
    base_url="https://api.moonshot.cn/v1",
    key_env="MOONSHOT_API_KEY",
    key_url="https://platform.moonshot.cn/console/api-keys",
    docs_url="https://platform.moonshot.cn/docs",
    note="OpenAI 兼容。Kimi K2 系列适合长上下文与 Agent 任务；新模型名以官网为准。",
    tags=("国内", "长上下文"),
    max_output_tokens=8192,
    models=(
        ModelSpec(id="kimi-k2.5", label="Kimi K2.5（推荐·原生多模态 Agent）", recommended=True),
        ModelSpec(id="kimi-k2-turbo-preview", label="Kimi K2 Turbo（高速）"),
        ModelSpec(id="kimi-latest", label="Kimi Latest（跟随最新，支持图片）", vision=True),
        ModelSpec(id="moonshot-v1-128k", label="Moonshot v1 128K", context_window=128_000),
        ModelSpec(id="moonshot-v1-32k", label="Moonshot v1 32K", context_window=32_000),
    ),
)

_ZHIPU = ProviderPreset(
    id="zhipu",
    label="智谱 AI · GLM",
    base_url="https://open.bigmodel.cn/api/paas/v4",
    key_env="ZHIPUAI_API_KEY",
    key_url="https://open.bigmodel.cn/usercenter/apikeys",
    docs_url="https://open.bigmodel.cn/dev/api",
    note="OpenAI 兼容。glm-4-flash 有免费档，适合先跑通。",
    tags=("国内",),
    models=(
        ModelSpec(id="glm-4.6", label="GLM-4.6（推荐·长程 Coding）", recommended=True),
        ModelSpec(id="glm-4-plus", label="GLM-4-Plus（旗舰）"),
        ModelSpec(id="glm-4-flash", label="GLM-4-Flash（免费档）"),
        ModelSpec(id="glm-4v-plus", label="GLM-4V-Plus（视觉）", vision=True),
    ),
)

_QWEN = ProviderPreset(
    id="qwen",
    label="阿里通义千问（DashScope 兼容模式）",
    base_url="https://dashscope.aliyuncs.com/compatible-mode/v1",
    key_env="DASHSCOPE_API_KEY",
    key_url="https://bailian.console.aliyun.com/",
    docs_url="https://help.aliyun.com/zh/model-studio/",
    note="OpenAI 兼容模式端点。模型名以阿里云百炼控制台为准。",
    tags=("国内",),
    models=(
        ModelSpec(id="qwen-max", label="Qwen-Max（推荐·旗舰）", recommended=True),
        ModelSpec(id="qwen-plus", label="Qwen-Plus（均衡）"),
        ModelSpec(id="qwen-turbo", label="Qwen-Turbo（快）"),
        ModelSpec(id="qwen3-max", label="Qwen3-Max"),
        ModelSpec(id="qwen-vl-max", label="Qwen-VL-Max（视觉）", vision=True),
    ),
)

_MINIMAX = ProviderPreset(
    id="minimax",
    label="MiniMax 稀宇科技",
    base_url="https://api.minimax.chat/v1",
    key_env="MINIMAX_API_KEY",
    key_url="https://platform.minimaxi.com/user-center/basic-information/interface-key",
    docs_url="https://platform.minimaxi.com/document",
    note="OpenAI 兼容。模型名以官网为准。",
    tags=("国内",),
    models=(
        ModelSpec(id="MiniMax-M2", label="MiniMax-M2（推荐·Agent/代码）", recommended=True),
        ModelSpec(id="MiniMax-Text-01", label="MiniMax-Text-01（长上下文）"),
        ModelSpec(id="abab6.5s-chat", label="abab6.5s-chat（经典）"),
    ),
)

_STEPFUN = ProviderPreset(
    id="stepfun",
    label="阶跃星辰 StepFun",
    base_url="https://api.stepfun.com/v1",
    key_env="STEPFUN_API_KEY",
    key_url="https://platform.stepfun.com/interface-key",
    docs_url="https://platform.stepfun.com/docs",
    note="OpenAI 兼容。",
    tags=("国内",),
    models=(
        ModelSpec(id="step-2-16k", label="Step-2 16K（推荐）", recommended=True),
        ModelSpec(id="step-2-mini", label="Step-2 Mini（轻量）"),
        ModelSpec(id="step-1o-vision", label="Step-1o Vision（视觉）", vision=True),
    ),
)

_YI = ProviderPreset(
    id="yi",
    label="零一万物 Yi",
    base_url="https://api.lingyiwanwu.com/v1",
    key_env="LINGYIWANWU_API_KEY",
    key_url="https://platform.lingyiwanwu.com/apikeys",
    docs_url="https://platform.lingyiwanwu.com/docs",
    note="OpenAI 兼容。",
    tags=("国内",),
    models=(
        ModelSpec(id="yi-lightning", label="Yi-Lightning（推荐·快）", recommended=True),
        ModelSpec(id="yi-large", label="Yi-Large"),
        ModelSpec(id="yi-vision", label="Yi-Vision（视觉）", vision=True),
    ),
)

_SILICONFLOW = ProviderPreset(
    id="siliconflow",
    label="硅基流动 SiliconFlow（聚合）",
    base_url="https://api.siliconflow.cn/v1",
    key_env="SILICONFLOW_API_KEY",
    key_url="https://cloud.siliconflow.cn/account/ak",
    docs_url="https://docs.siliconflow.cn/",
    note="聚合多家开源模型：一个 Key 用 DeepSeek / Qwen / GLM / Kimi 等。",
    tags=("国内", "聚合"),
    models=(
        ModelSpec(id="deepseek-ai/DeepSeek-V3.2", label="DeepSeek V3.2（托管·推荐）", recommended=True),
        ModelSpec(id="Qwen/Qwen3-235B-A22B-Instruct", label="Qwen3 235B（托管）"),
        ModelSpec(id="zai-org/GLM-4.6", label="GLM-4.6（托管）"),
        ModelSpec(id="moonshotai/Kimi-K2-Instruct", label="Kimi K2（托管）"),
    ),
)

_XAI = ProviderPreset(
    id="xai",
    label="xAI · Grok",
    base_url="https://api.x.ai/v1",
    key_env="XAI_API_KEY",
    key_url="https://console.x.ai/",
    docs_url="https://docs.x.ai/",
    note="OpenAI 兼容；需要可访问的相应网络环境。",
    tags=("海外",),
    models=(
        ModelSpec(id="grok-4", label="Grok 4（推荐）", recommended=True),
        ModelSpec(id="grok-4-fast", label="Grok 4 Fast"),
        ModelSpec(id="grok-3", label="Grok 3"),
    ),
)

_OPENAI = ProviderPreset(
    id="openai",
    label="OpenAI",
    base_url="https://api.openai.com/v1",
    key_env="OPENAI_API_KEY",
    key_url="https://platform.openai.com/api-keys",
    docs_url="https://platform.openai.com/docs",
    note="需要可访问的相应网络环境；模型名以官网为准。",
    tags=("海外",),
    models=(
        ModelSpec(id="gpt-5.2", label="GPT-5.2（推荐）", recommended=True),
        ModelSpec(id="gpt-5.1", label="GPT-5.1"),
        ModelSpec(id="gpt-5-mini", label="GPT-5 Mini（快）"),
    ),
)

_ANTHROPIC = ProviderPreset(
    id="anthropic",
    label="Anthropic · Claude",
    base_url="https://api.anthropic.com/v1",
    key_env="ANTHROPIC_API_KEY",
    key_url="https://console.anthropic.com/settings/keys",
    docs_url="https://docs.anthropic.com/",
    note="使用 Anthropic 官方 Messages API。",
    tags=("海外",),
    models=(
        ModelSpec(id="claude-sonnet-5-5", label="Claude Sonnet 5.5（推荐）", recommended=True),
        ModelSpec(id="claude-sonnet-4-5", label="Claude Sonnet 4.5"),
        ModelSpec(id="claude-opus-4-5", label="Claude Opus 4.5（旗舰）"),
        ModelSpec(id="claude-haiku-4-5", label="Claude Haiku 4.5（快）"),
    ),
)

_GOOGLE = ProviderPreset(
    id="google",
    label="Google Gemini（OpenAI 兼容端点）",
    base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
    key_env="GEMINI_API_KEY",
    key_url="https://aistudio.google.com/apikey",
    docs_url="https://ai.google.dev/gemini-api/docs/openai",
    note="官方 OpenAI 兼容端点；需要可访问的相应网络环境。",
    tags=("海外",),
    models=(
        ModelSpec(id="gemini-2.5-pro", label="Gemini 2.5 Pro（推荐）", recommended=True),
        ModelSpec(id="gemini-2.5-flash", label="Gemini 2.5 Flash（快）"),
        ModelSpec(id="gemini-2.0-flash", label="Gemini 2.0 Flash"),
    ),
)

_OPENROUTER = ProviderPreset(
    id="openrouter",
    label="OpenRouter（聚合）",
    base_url="https://openrouter.ai/api/v1",
    key_env="OPENROUTER_API_KEY",
    key_url="https://openrouter.ai/settings/keys",
    docs_url="https://openrouter.ai/docs",
    note="聚合数百模型；模型名用 provider/model 形式（如 deepseek/deepseek-chat-v3.1）。",
    tags=("海外", "聚合"),
    models=(
        ModelSpec(id="deepseek/deepseek-chat-v3.1", label="DeepSeek V3.1（托管·推荐）", recommended=True),
        ModelSpec(id="anthropic/claude-sonnet-4.5", label="Claude Sonnet 4.5（托管）"),
        ModelSpec(id="qwen/qwen3-235b-a22b", label="Qwen3 235B（托管）"),
    ),
)

_INTERNAI = ProviderPreset(
    id="internai",
    label="上海人工智能实验室 · 书生端砚",
    base_url="https://discovery-api.intern-ai.org.cn/v1",
    key_env="INTERNAI_API_KEY",
    key_url="https://discovery.intern-ai.org.cn/token-plan/home",
    docs_url="https://discovery.intern-ai.org.cn/token-plan/home",
    note=(
        "OpenAI 兼容。Key 与模型 ID 以书生·端砚控制台为准；"
        "Sage-A1.5 原生支持工具调用与 reasoning_content。"
    ),
    default_temperature=0.8,
    default_top_p=0.95,
    max_output_tokens=32768,
    tags=("国产", "科研", "智能体", "多模态"),
    models=(
        ModelSpec(
            id="Sage-A1.5",
            label="Sage-A1.5（推荐·长程科研 Agent）",
            recommended=True,
            vision=True,
            context_window=262_144,
            max_output=32_768,
            note="35B MoE；模型 ID 若与控制台不一致，以控制台复制值为准。",
        ),
    ),
)

_CUSTOM = ProviderPreset(
    id="custom",
    label="自定义（任意 OpenAI 兼容端点）",
    base_url="",
    key_env="AI_API_KEY",
    key_url="",
    note="手填 base_url。要求端点实现 POST {base_url}/chat/completions。",
    requires_manual_base_url=True,
    tags=("通用",),
    max_output_tokens=8192,
    models=(
        ModelSpec(id="", label="（请在配置里填写模型名）", recommended=True, note="custom 供应商必须手填 model。"),
    ),
)

#: 新增供应商只需往这里加一条
PRESETS: dict[str, ProviderPreset] = {
    p.id: p
    for p in (
        _DEEPSEEK, _SENSENOVA, _SENSENOVA_ENT,
        _MOONSHOT, _ZHIPU, _QWEN, _MINIMAX, _STEPFUN, _YI,
        _SILICONFLOW, _INTERNAI, _XAI, _OPENAI, _ANTHROPIC, _GOOGLE, _OPENROUTER,
        _CUSTOM,
    )
}

#: 语音喊得出来的别名 -> 正式 provider id
ALIASES: dict[str, str] = {
    "ds": "deepseek",
    "deepseek-ai": "deepseek",
    "深度求索": "deepseek",
    "商汤": "sensenova",
    "日日新": "sensenova",
    "sensenova-cn": "sensenova",
    "sense": "sensenova",
    "商汤企业版": "sensenova-enterprise",
    "sensenova-ent": "sensenova-enterprise",
    "sensecore": "sensenova-enterprise",
    "书生": "internai",
    "端砚": "internai",
    "上海人工智能实验室": "internai",
    "sage": "internai",
    "intern-ai": "internai",
    "openai-compatible": "custom",
    "other": "custom",
}


# ------------------------------------------------------------------ 解析


def normalize_provider_id(name: str) -> str:
    key = (name or "").strip().lower()
    if key in PRESETS:
        return key
    return ALIASES.get(key, "custom")


def get_preset(provider_id: str) -> ProviderPreset:
    return PRESETS[normalize_provider_id(provider_id)]


def resolve_endpoint(cfg_ai) -> ResolvedEndpoint:  # noqa: ANN001 - 避免循环导入
    """把用户配置解析成可直接请求的端点。

    - provider 走内置预设 -> base_url / 默认模型自动带出（原生支持）
    - provider=custom -> 要求用户显式提供 base_url 与 model
    - 选了已退役模型 -> 自动纠正到推荐模型，并记录 warning
    """
    pid = normalize_provider_id(cfg_ai.provider)
    preset = PRESETS[pid]
    warnings: list[str] = []

    # --- base_url
    if cfg_ai.base_url.strip():
        base_url = cfg_ai.base_url.strip()
        is_native = pid != "custom" and base_url.rstrip("/") == preset.base_url.rstrip("/")
    elif preset.base_url:
        base_url = preset.base_url
        is_native = True
    else:
        base_url = ""
        is_native = False
        warnings.append(f"供应商 {preset.label} 需要手动填写 base_url。")

    # --- model
    model = (cfg_ai.model or "").strip()
    if not model:
        model = preset.default_model()
        if model:
            warnings.append(f"未指定模型，使用 {preset.label} 的默认推荐：「{model}」。")
    else:
        spec = preset.find(model)
        if spec is None and pid != "custom":
            warnings.append(
                f"模型「{model}」不在 {preset.label} 的内置清单里，将按原样请求；"
                f"若报错可从 {preset.model_ids()[:6]} 中选一个。"
            )
        elif spec is not None and not spec.available:
            better = preset.default_model()
            warnings.append(f"模型「{model}」已退役或不可用（{spec.note or '无说明'}），已自动切换为「{better}」。")
            model = better
        elif spec is not None and not spec.chat_capable:
            better = preset.default_model()
            warnings.append(f"模型「{model}」不能作为对话模型使用，已自动切换为「{better}」。")
            model = better

    # --- 采样参数：以供应商默认值为准，用户显式改过才覆盖
    temperature = cfg_ai.temperature
    top_p = cfg_ai.top_p

    return ResolvedEndpoint(
        provider_id=pid,
        provider_label=preset.label,
        base_url=base_url,
        model=model,
        api_key=(cfg_ai.api_key or "").strip(),
        temperature=temperature,
        top_p=top_p,
        is_native=is_native,
        warnings=warnings,
        reasoning_effort=(getattr(cfg_ai, "reasoning_effort", "") or "").strip(),
    )


def describe_all() -> str:
    """终端可读的供应商/模型清单，供 `python -m wda.ai.providers` 与帮助命令使用。"""
    lines: list[str] = []
    for preset in PRESETS.values():
        lines.append(f"\n■ {preset.label}  [{preset.id}]")
        lines.append(f"  端点 : {preset.base_url or '（需手填）'}")
        lines.append(f"  Key  : {preset.key_url or '（见供应商文档）'}  环境变量 {preset.key_env}")
        if preset.note:
            lines.append(f"  说明 : {preset.note}")
        lines.append("  模型 :")
        for m in preset.models:
            marks = []
            if m.recommended:
                marks.append("默认")
            if not m.available:
                marks.append("不可用")
            if m.vision:
                marks.append("支持图片")
            tag = f"  ({', '.join(marks)})" if marks else ""
            lines.append(f"    - {m.id:<32} {m.label}{tag}")
            if m.note:
                lines.append(f"        · {m.note}")
    return "\n".join(lines)


if __name__ == "__main__":  # pragma: no cover - 手动查看用
    print("AI 供应商内置清单" + "=" * 48)
    print(describe_all())
