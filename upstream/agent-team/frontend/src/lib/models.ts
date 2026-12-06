/** 模型与供应商数据层：设置接口的 provider 列表 + 本地品牌 logo。 */

export interface ModelRow {
  id: string;
  label: string;
  context_window?: number;
  vision?: boolean;
  recommended?: boolean;
  available?: boolean;
  note?: string;
  custom?: boolean;
}

export interface ProviderRow {
  id: string;
  label: string;
  base_url: string;
  key_url: string;
  docs_url?: string;
  key_env?: string;
  tags?: string[];
  requires_manual_base_url?: boolean;
  has_key?: boolean;
  note: string;
  models: ModelRow[];
}

export interface AiState {
  provider: string;
  model: string;
  base_url: string;
  has_key: boolean;
  key_masked: string;
  env_override: string;
}

/** 供应商 logo：全部是抓下来存进 public/logos 的官网图标，不依赖运行时外网。 */const LOGOS: Record<string, string> = {
  anthropic: '/logos/anthropic.png',
  deepseek: '/logos/deepseek.png',
  google: '/logos/google.png',
  internai: '/logos/internai.png',
  minimax: '/logos/minimax.png',
  moonshot: '/logos/moonshot.png',
  openai: '/logos/openai.png',
  openrouter: '/logos/openrouter.png',
  qwen: '/logos/qwen.png',
  sensenova: '/logos/sensenova.png',
  'sensenova-enterprise': '/logos/sensenova.png',
  siliconflow: '/logos/siliconflow.png',
  stepfun: '/logos/stepfun.png',
  xai: '/logos/xai.png',
  yi: '/logos/yi.png',
  zhipu: '/logos/zhipu.png',
};

export function logoFor(providerId: string): string | null {
  return LOGOS[providerId] || null;
}

/** 供应商短名：下拉里一行放不下「商汤日日新 SenseNova（新平台·公测免费）」。 */
export function shortProviderName(label: string, id: string): string {
  const head = label.split(/[（(]/)[0].trim();
  return head || id;
}

/** 模型显示名：label 里的括号是说明文字，标题位只放名字。 */
export function modelDisplayName(m: ModelRow): string {
  const head = (m.label || '').split(/[（(]/)[0].trim();
  return head || m.id;
}

export function ctxLabel(n?: number): string {
  if (!n) return '';
  if (n >= 1_000_000) return `${Math.round(n / 1_000_000)}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(n);
}

export function findModel(providers: ProviderRow[], providerId: string, modelId: string): ModelRow | null {
  const p = providers.find((x) => x.id === providerId);
  if (!p) return null;
  return p.models.find((m) => m.id === modelId) || null;
}

/** 配置里 model 留空 = 用供应商的推荐模型。界面上得显示真正会用的那个。 */
export function effectiveModelId(provider: ProviderRow | null | undefined, modelId: string): string {
  if (modelId) return modelId;
  if (!provider) return '';
  const rec = provider.models.find((m) => m.recommended && m.available !== false);
  const usable = provider.models.find((m) => m.available !== false);
  return (rec || usable || provider.models[0])?.id || '';
}

/** 聚合平台线上清单里的一行。字段都是供应商给的，拿不到就空着。 */
export interface LiveModel {
  id: string;
  owned_by: string;
  context_window: number;
}

export interface LiveModelsResult {
  ok: boolean;
  models: LiveModel[];
  cached?: boolean;
  base_url?: string;
  error?: string;
}

/** 用已存的 Key 去问供应商「你有哪些模型」。聚合平台动辄几百个。 */
export async function fetchLiveModels(providerId: string, refresh = false): Promise<LiveModelsResult> {
  try {
    const r = await fetch(
      `/api/ai/models?provider=${encodeURIComponent(providerId)}${refresh ? '&refresh=1' : ''}`,
    );
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.ok === false) {
      return { ok: false, models: [], error: String(d.detail || d.error || '拉模型清单失败') };
    }
    return {
      ok: true,
      models: (d.models || []) as LiveModel[],
      cached: !!d.cached,
      base_url: String(d.base_url || ''),
    };
  } catch {
    return { ok: false, models: [], error: '拉模型清单的请求没发出去。' };
  }
}

/** 线上模型的厂商分组：OpenRouter 这类 id 形如 `vendor/model`；没有斜杠就按 owned_by。 */
export function vendorOf(m: LiveModel): string {
  const slash = m.id.indexOf('/');
  if (slash > 0) return m.id.slice(0, slash);
  return m.owned_by || '其他';
}
