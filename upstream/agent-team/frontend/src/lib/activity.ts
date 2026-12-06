/** 执行详情：把一轮里的工具调用归到「子智能体 / 后台进程 / 产出 / 网页查询 / 来源」。 */

import type { ReplyMeta, StepEvent } from './types';

export interface ActivityItem {
  id: string;
  tool: string;
  text: string;
  ok?: boolean;
  status?: string;
  ms?: number;
  employeeId?: string;
  taskId?: string;
  board?: string;
  running?: boolean;
}

export interface SessionEventRow {
  seq: number;
  at: number;
  kind: string;
  text: string;
  source: string;
  ref: string;
  call_id?: string;
  name: string;
  ok?: boolean | null;
  ms?: number | null;
  status: string;
  employee_id: string;
  task_id: string;
  board: string;
}

export interface ActivitySections {
  subagents: ActivityItem[];
  processes: ActivityItem[];
  outputs: ActivityItem[];
  web: ActivityItem[];
  sources: string[];
  total: number;
}

const SUBAGENT_TOOLS = new Set(['subagent.run', 'domain.dispatch', 'domain.rework', 'domain.audit', 'research.multi']);
const WEB_TOOLS = new Set(['research.search_papers', 'research.fetch_page', 'knowledge.search']);
const PROCESS_TOOLS = new Set(['cmd.run', 'app.open', 'app.close']);
const OUTPUT_TOOLS = new Set([
  'fs.write', 'fs.mkdir', 'fs.move', 'fs.overwrite', 'fs.patch',
  'excel.write_cells', 'excel.pivot', 'excel.chart',
  'ppt.export_pdf', 'image.generate', 'image.edit', 'chart.from_data', 'chart.in_office', 'mail.draft',
]);

/** 工具名 → 人话。认不出来的原样显示，不编。 */
const TOOL_LABEL: Record<string, string> = {
  'subagent.run': '派子任务',
  'domain.dispatch': '按板块派活',
  'domain.rework': '单板块返工',
  'domain.audit': '批次复审',
  'research.multi': '多路调研',
  'research.search_papers': '检索论文',
  'research.fetch_page': '读取网页',
  'knowledge.search': '查知识库',
  'cmd.run': '执行命令',
  'app.open': '打开程序',
  'app.close': '结束进程',
  'fs.read': '读文件',
  'fs.list': '列目录',
  'fs.find': '找文件',
  'fs.write': '写文件',
  'fs.mkdir': '建目录',
  'fs.move': '移动文件',
  'fs.delete': '删文件',
  'screen.capture': '截图',
  'gui.click': '点击',
  'gui.type': '输入文字',
  'gui.key': '按键',
  'gui.windows': '看窗口',
  'excel.inspect': '看表格结构',
  'excel.preview': '预览数据',
  'excel.write_cells': '写单元格',
  'excel.pivot': '做透视表',
  'excel.chart': '画图',
  'ppt.export_pdf': 'PPT 转 PDF',
  'mail.inbox': '列邮件',
  'mail.read': '读邮件',
  'mail.draft': '起草邮件',
  'mail.send': '发邮件',
  'image.generate': '生成图片',
  'image.edit': '改图片',
  'chart.from_data': '给数据画图',
  'data.csv_summary': '汇总 CSV',
};

export function toolLabel(tool: string): string {
  return TOOL_LABEL[tool] || tool || '工具调用';
}

function stepToItem(s: StepEvent): ActivityItem {
  return {
    id: s.id || '',
    tool: s.name || s.label || '',
    text: (s.text || s.detail || '').slice(0, 300),
    ok: s.ok,
    status: s.status,
    ms: s.ms,
    employeeId: s.employee_id,
    taskId: s.task_id,
    board: s.board,
    // 实时 steps 里 tool_end 会回填到 tool_start 那条上（kind 仍是 tool_start），
    // 所以「还在跑」只能看有没有结果字段，不能只看 kind。
    running: s.kind === 'tool_start' && s.ok === undefined && !s.status,
  };
}

/** 实时一轮：steps 里 tool_start / tool_end 同一个 id 只留一条（以 end 为准，带耗时和结果）。 */
export function itemsFromSteps(steps: StepEvent[], meta?: ReplyMeta | null): ActivityItem[] {
  const byId = new Map<string, ActivityItem>();
  const order: string[] = [];
  const calls = meta?.execution?.calls || [];
  const callById = new Map(calls.map((c) => [String(c.call_id || ''), c]));

  for (const s of steps || []) {
    if (s.kind !== 'tool_start' && s.kind !== 'tool_end') continue;
    const item = stepToItem(s);
    const key = item.id || `n-${order.length}`;
    const call = callById.get(item.id);
    if (call) {
      item.tool = item.tool || call.tool || '';
      item.employeeId = item.employeeId || call.employee_id;
      item.taskId = item.taskId || call.task_id;
      item.board = item.board || call.board;
      if (item.ms == null && typeof call.duration_ms === 'number') item.ms = call.duration_ms;
      if (!item.status && call.status) item.status = call.status;
    }
    if (!byId.has(key)) order.push(key);
    byId.set(key, { ...(byId.get(key) || item), ...item });
  }

  // 回执里有、steps 里没有的（比如异步子任务的调用）也补上，不然面板会漏。
  for (const c of calls) {
    const key = String(c.call_id || '');
    if (!key || byId.has(key)) continue;
    order.push(key);
    byId.set(key, {
      id: key,
      tool: c.tool || '',
      text: '',
      status: c.status,
      ms: typeof c.duration_ms === 'number' ? c.duration_ms : undefined,
      employeeId: c.employee_id,
      taskId: c.task_id,
      board: c.board,
      running: c.status === 'running',
    });
  }

  return order.map((k) => byId.get(k) as ActivityItem);
}

/** 历史会话：事件流里 tool_call / tool_result 成对，按 seq 合并。 */
export function itemsFromEvents(events: SessionEventRow[]): ActivityItem[] {
  const byId = new Map<string, ActivityItem>();
  const order: string[] = [];
  let anon = 0;
  for (const ev of events || []) {
    if (ev.kind !== 'tool_call' && ev.kind !== 'tool_result') continue;
    const key = ev.call_id || ev.ref || `e-${ev.seq || ++anon}`;
    const prev = byId.get(key);
    if (!prev) order.push(key);
    byId.set(key, {
      id: key,
      tool: ev.name || prev?.tool || '',
      text: (ev.text || prev?.text || '').slice(0, 300),
      ok: ev.ok ?? prev?.ok,
      status: ev.status || prev?.status,
      ms: typeof ev.ms === 'number' ? ev.ms : prev?.ms,
      employeeId: ev.employee_id || prev?.employeeId,
      taskId: ev.task_id || prev?.taskId,
      board: ev.board || prev?.board,
      running: ev.kind === 'tool_call' && !prev,
    });
  }
  return order.map((k) => byId.get(k) as ActivityItem);
}

const URL_RE = /https?:\/\/[^\s"'<>)\]，。；、]+/g;

export function extractUrls(texts: string[], cap = 12): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of texts) {
    for (const m of (t || '').match(URL_RE) || []) {
      const url = m.replace(/[.,;:)）]+$/, '');
      if (seen.has(url)) continue;
      seen.add(url);
      out.push(url);
      if (out.length >= cap) return out;
    }
  }
  return out;
}

export function classify(items: ActivityItem[], extraTexts: string[] = []): ActivitySections {
  const subagents: ActivityItem[] = [];
  const processes: ActivityItem[] = [];
  const outputs: ActivityItem[] = [];
  const web: ActivityItem[] = [];
  for (const it of items) {
    if (SUBAGENT_TOOLS.has(it.tool) || (it.employeeId && it.tool !== 'cmd.run')) subagents.push(it);
    else if (WEB_TOOLS.has(it.tool)) web.push(it);
    else if (PROCESS_TOOLS.has(it.tool)) processes.push(it);
    else if (OUTPUT_TOOLS.has(it.tool)) outputs.push(it);
  }
  const sources = extractUrls([...items.map((i) => i.text), ...extraTexts]);
  return { subagents, processes, outputs, web, sources, total: items.length };
}
