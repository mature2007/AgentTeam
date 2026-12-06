import type { OutboundFrame, ServerMsg } from './types';

export type LinkState = 'connecting' | 'online' | 'offline';

export class AgentSocket {
  private ws: WebSocket | null = null;
  private retry = 0;
  private retryTimer: number | null = null;
  private msgListeners = new Set<(m: ServerMsg) => void>();
  private linkListeners = new Set<(s: LinkState) => void>();
  private _state: LinkState = 'connecting';
  readonly uid: string;

  constructor() {
    let uid = '';
    try {
      uid = localStorage.getItem('wda_uid') || '';
      if (!uid) {
        uid = 'local-' + Math.random().toString(36).slice(2, 8);
        localStorage.setItem('wda_uid', uid);
      }
    } catch {
      uid = 'local-temp';
    }
    this.uid = uid;
  }

  get state() {
    return this._state;
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws?uid=${encodeURIComponent(this.uid)}`);
    this.ws = ws;
    this.setLink('connecting');

    ws.onopen = () => {
      this.retry = 0;
      this.setLink('online');
    };
    ws.onmessage = (ev) => {
      let m: ServerMsg;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (m.type === 'welcome') return;
      for (const fn of this.msgListeners) fn(m);
    };
    ws.onclose = () => {
      this.ws = null;
      this.setLink('offline');
      const delay = Math.min(1000 * Math.pow(1.6, this.retry++), 8000);
      if (this.retryTimer) window.clearTimeout(this.retryTimer);
      this.retryTimer = window.setTimeout(() => this.connect(), delay);
    };
    ws.onerror = () => {
      // onclose 会紧跟着触发，这里不重复处理
    };
  }

  send(frame: OutboundFrame): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(frame));
      return true;
    } catch {
      return false;
    }
  }

  onMessage(fn: (m: ServerMsg) => void) {
    this.msgListeners.add(fn);
    return () => {
      this.msgListeners.delete(fn);
    };
  }

  onLink(fn: (s: LinkState) => void) {
    this.linkListeners.add(fn);
    fn(this._state);
    return () => {
      this.linkListeners.delete(fn);
    };
  }

  private setLink(s: LinkState) {
    this._state = s;
    for (const fn of this.linkListeners) fn(s);
  }
}

let shared: AgentSocket | null = null;
export function getAgentSocket(): AgentSocket {
  if (!shared) shared = new AgentSocket();
  return shared;
}
