import { ServerMessageSchema, type ClientCommand, type ServerMessage } from './contract';
import type { ConnectionStatus, TelemetryProvider } from './telemetryProvider';

interface PendingCmd {
  resolve: (res: { ok: boolean; error?: string }) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Conector WebSocket real para o back-end da Raspberry Pi 4B.
 * - Reconexão automática com backoff exponencial (0,5 s -> 10 s)
 * - Validação estrita com Zod (mensagens inválidas são descartadas e reportadas)
 * - Rastreamento de requestId para respostas de comandos
 */
export class WebSocketTelemetryProvider implements TelemetryProvider {
  readonly kind = 'websocket' as const;

  private ws: WebSocket | null = null;
  private url: string;
  private shouldReconnect = false;
  private retryDelayMs = 500;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  private msgListeners = new Set<(msg: ServerMessage) => void>();
  private statusListeners = new Set<(status: ConnectionStatus) => void>();
  private invalidListeners = new Set<(reason: string) => void>();
  private pendingCmds = new Map<string, PendingCmd>();

  constructor(url?: string) {
    if (url) {
      this.url = url;
    } else if (typeof window !== 'undefined') {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      this.url = `${proto}//${window.location.host}/ws`;
    } else {
      this.url = 'ws://192.168.50.1/ws';
    }
  }

  setUrl(url: string): void {
    this.url = url;
  }

  getUrl(): string {
    return this.url;
  }

  connect(): void {
    this.shouldReconnect = true;
    this.retryDelayMs = 500;
    this.openSocket();
  }

  disconnect(): void {
    this.shouldReconnect = false;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    for (const [id, pend] of this.pendingCmds.entries()) {
      clearTimeout(pend.timer);
      pend.resolve({ ok: false, error: 'Conexão encerrada' });
      this.pendingCmds.delete(id);
    }
    this.emitStatus('disconnected');
  }

  onMessage(listener: (msg: ServerMessage) => void): () => void {
    this.msgListeners.add(listener);
    return () => this.msgListeners.delete(listener);
  }

  onStatus(listener: (status: ConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  onInvalidPacket(listener: (reason: string) => void): () => void {
    this.invalidListeners.add(listener);
    return () => this.invalidListeners.delete(listener);
  }

  sendCommand(cmd: ClientCommand): Promise<{ ok: boolean; error?: string }> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.resolve({ ok: false, error: 'WebSocket desconectado da Raspberry Pi' });
    }

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pendingCmds.delete(cmd.requestId);
        resolve({ ok: false, error: 'Tempo esgotado aguardando resposta da Pi' });
      }, 4000);

      this.pendingCmds.set(cmd.requestId, { resolve, timer });
      this.ws?.send(JSON.stringify(cmd));
    });
  }

  private openSocket(): void {
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onclose = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.close();
    }

    try {
      const socket = new WebSocket(this.url);
      this.ws = socket;

      socket.onopen = () => {
        this.retryDelayMs = 500;
        this.emitStatus('connected');
      };

      socket.onmessage = (ev) => {
        let raw: unknown;
        try {
          raw = JSON.parse(String(ev.data));
        } catch {
          this.emitInvalid('JSON malformado recebido do WebSocket');
          return;
        }

        const parsed = ServerMessageSchema.safeParse(raw);
        if (!parsed.success) {
          this.emitInvalid(parsed.error.issues[0]?.message ?? 'Schema inválido');
          return;
        }

        const msg = parsed.data;
        if (msg.type === 'cmd_res') {
          const pend = this.pendingCmds.get(msg.data.requestId);
          if (pend) {
            clearTimeout(pend.timer);
            this.pendingCmds.delete(msg.data.requestId);
            pend.resolve({ ok: msg.data.ok, error: msg.data.error });
          }
          return;
        }

        for (const l of this.msgListeners) l(msg);
      };

      socket.onerror = () => {
        // onclose cuidará da reconexão
      };

      socket.onclose = () => {
        this.ws = null;
        if (!this.shouldReconnect) {
          this.emitStatus('disconnected');
          return;
        }
        this.emitStatus('reconnecting');
        const wait = this.retryDelayMs;
        this.retryDelayMs = Math.min(10_000, Math.round(this.retryDelayMs * 1.8));
        this.retryTimer = setTimeout(() => this.openSocket(), wait);
      };
    } catch {
      this.emitStatus('reconnecting');
      const wait = this.retryDelayMs;
      this.retryDelayMs = Math.min(10_000, Math.round(this.retryDelayMs * 1.8));
      this.retryTimer = setTimeout(() => this.openSocket(), wait);
    }
  }

  private emitStatus(status: ConnectionStatus): void {
    for (const l of this.statusListeners) l(status);
  }

  private emitInvalid(reason: string): void {
    for (const l of this.invalidListeners) l(reason);
  }
}
