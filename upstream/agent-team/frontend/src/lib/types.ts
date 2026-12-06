/** 与旧后端 local_ws.py 对齐的协议类型 */

export interface ServerMsg {
  type: 'welcome' | 'ack' | 'progress' | 'operation' | 'reply' | 'error';
  text?: string;
  files?: { name: string; url: string }[];
  meta?: ReplyMeta;
  ts?: number;
  reply_to?: string;
  session?: string;
  id?: string;
  kind?: string;
  ok?: boolean;
  summary?: string;
  ms?: number;
  status?: string;
  name?: string;
  label?: string;
  detail?: string;
  employee_id?: string;
  task_id?: string;
  board?: string;
  round?: number;
}

export interface ReplyMeta {
  steps?: StepEvent[];
  coding_confirmation?: {
    action?: string;
    confirmation_id?: string;
    description?: string;
    command?: string;
  };
  pending_confirmation?: {
    action?: string;
    description?: string;
    command?: string;
    mode?: string;
  };
  /** 本轮执行回执：每次工具调用的工具名、耗时、状态、执行它的员工/板块。 */
  execution?: {
    turn_id?: string;
    elapsed_ms?: number;
    counts?: Record<string, number>;
    calls?: {
      call_no?: number;
      call_id?: string;
      tool?: string;
      task_id?: string;
      employee_id?: string;
      board?: string;
      duration_ms?: number | null;
      status?: string;
    }[];
    write_failed?: boolean;
  };
  ask?: unknown;
  workflow_run?: { outcome?: string; passed?: boolean; recorded?: boolean };
  receipt?: unknown;
  [key: string]: unknown;
}

export interface StepEvent {
  kind: string;
  id?: string;
  text?: string;
  ok?: boolean;
  summary?: string;
  ms?: number;
  status?: string;
  name?: string;
  label?: string;
  detail?: string;
  employee_id?: string;
  task_id?: string;
  board?: string;
  round?: number;
}

export interface OutboundFrame {
  id: string;
  text: string;
  session_id: string;
  meta: Record<string, unknown>;
  /** 已上传到收件箱的文件名；后端按名登记，模型可直接读。 */
  files?: string[];
}

export interface TurnItem {
  id: string;
  userText: string;
  replyText: string;
  steps: StepEvent[];
  ackText: string;
  meta: ReplyMeta | null;
  files: { name: string; url: string }[];
  status: 'pending' | 'done' | 'error';
  ts: number;
}
