export interface SanctumSyncEvent {
  type: string;
  source?: string;
  _uid?: string;
  ts?: number;
  title?: string;
  songTitle?: string;
  subtitle?: string;
  section?: string;
  lyric?: string;
  key?: string;
  bpm?: number;
  status?: 'LIVE' | 'STANDBY';
  recording?: boolean;
  scene?: string;
  ftb?: boolean;
  dsk?: boolean;
  timecode?: string;
  label?: string;
  [k: string]: unknown;
}

export type SyncConnState = 'LINKED' | 'LOCAL';

type Listener = (ev: SanctumSyncEvent) => void;
type StatusListener = (st: SyncConnState) => void;

const SYNC_WS_URL = 'ws://localhost:8788';
const CHANNEL_NAME = 'sanctum-sync';

class SanctumSyncClient {
  private bc: BroadcastChannel | null = null;
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private statusListeners = new Set<StatusListener>();
  private seen = new Set<string>();
  private reconnectTimer: number | null = null;
  private state: SyncConnState = 'LOCAL';
  private started = false;

  start() {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;

    try {
      this.bc = new BroadcastChannel(CHANNEL_NAME);
      this.bc.onmessage = (ev) => this.handleIncoming(ev.data);
    } catch {}

    this.connectWs();
  }

  private setState(next: SyncConnState) {
    if (this.state === next) return;
    this.state = next;
    this.statusListeners.forEach((fn) => fn(next));
  }

  private connectWs() {
    if (typeof WebSocket === 'undefined') return;
    try {
      const ws = new WebSocket(SYNC_WS_URL);
      ws.onopen = () => {
        this.ws = ws;
        this.setState('LINKED');
        this.broadcast({ type: 'SYNC_HELLO', source: 'sanctum-stream' });
      };
      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data));
          this.handleIncoming(parsed);
        } catch {}
      };
      ws.onclose = () => {
        if (this.ws === ws) this.ws = null;
        this.setState('LOCAL');
        this.scheduleReconnect();
      };
      ws.onerror = () => {
        try { ws.close(); } catch {}
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.started) this.connectWs();
    }, 3000);
  }

  private handleIncoming(raw: unknown) {
    if (!raw || typeof raw !== 'object') return;
    const ev = raw as SanctumSyncEvent;
    if (ev.source === 'sanctum-stream') return;
    if (ev._uid) {
      if (this.seen.has(ev._uid)) return;
      this.seen.add(ev._uid);
      if (this.seen.size > 120) {
        const first = this.seen.values().next().value;
        if (first) this.seen.delete(first);
      }
    }
    this.listeners.forEach((fn) => fn(ev));
  }

  broadcast(payload: SanctumSyncEvent) {
    const packet: SanctumSyncEvent = {
      ...payload,
      source: 'sanctum-stream',
      ts: Date.now(),
      _uid: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    };
    try { this.bc?.postMessage(packet); } catch {}
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try { this.ws.send(JSON.stringify(packet)); } catch {}
    }
  }

  subscribe(fn: Listener) {
    this.start();
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  subscribeStatus(fn: StatusListener) {
    this.start();
    this.statusListeners.add(fn);
    fn(this.state);
    return () => { this.statusListeners.delete(fn); };
  }
}

export const sanctumSync = new SanctumSyncClient();