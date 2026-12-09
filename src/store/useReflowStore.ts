import { create } from 'zustand';
import {
  CONTRACT_VERSION,
  type AlarmRecord,
  type ClientCommand,
  type ClockState,
  type HubStatus,
  type RecordingSession,
  type ServerMessage,
  type SystemConfig,
  type TelemetryNode,
  type WaveformData,
} from '@/core/contract';
import { MockTelemetryProvider } from '@/core/mockProvider';
import { globalBufferPool } from '@/core/ringBuffer';
import type { ConnectionStatus, ProviderKind, TelemetryProvider } from '@/core/telemetryProvider';
import { WebSocketTelemetryProvider } from '@/core/wsProvider';

export interface NodeDiagnostics {
  lastSeq: number | null;
  receivedFrames: number;
  droppedFrames: number;
  lossPct: number;
  connectedSinceTs: number | null;
}

export interface ReflowState {
  providerKind: ProviderKind;
  wsUrl: string;
  connectionStatus: ConnectionStatus;
  lastMessageTs: number | null;
  invalidPacketCount: number;
  lastInvalidReason: string | null;

  clock: ClockState;
  hub: HubStatus;
  config: SystemConfig | null;
  nodes: TelemetryNode[];
  alarms: AlarmRecord[];
  sessions: RecordingSession[];
  waveform: WaveformData | null;
  diagnostics: Record<number, NodeDiagnostics>;

  /** Contador monotônico incrementado a cada tick de telemetria para sincronizar uPlot via rAF */
  telemetryTick: number;

  /** Preferências visuais locais de cada tela (única coisa que vai para localStorage) */
  theme: 'light' | 'dark';
  setTheme: (theme: 'light' | 'dark') => void;

  /** Ações do sistema */
  init: () => void;
  switchProvider: (kind: ProviderKind, wsUrl?: string) => void;
  ackAlarm: (alarmId: string | undefined, source: 'pc' | 'kiosk', actor?: string) => Promise<void>;
  updateConfig: (config: SystemConfig, actor?: string) => Promise<boolean>;
  syncClockWithPc: (actor?: string) => Promise<boolean>;
  startSession: (name: string) => Promise<boolean>;
  stopSession: () => Promise<boolean>;
  subscribeWaveform: (nodeId: string | null) => Promise<void>;
  identifyNode: (nodeId: string) => Promise<boolean>;
}

export const mockProviderInstance = new MockTelemetryProvider();
const wsProviderInstance = new WebSocketTelemetryProvider();

let activeProvider: TelemetryProvider | null = null;
let unsubMsg: (() => void) | null = null;
let unsubStatus: (() => void) | null = null;
let unsubInvalid: (() => void) | null = null;
let reqSeq = 1;

function makeReqId(): string {
  return `req-${Date.now()}-${reqSeq++}`;
}

function createInitialDiagnostics(): Record<number, NodeDiagnostics> {
  const map: Record<number, NodeDiagnostics> = {};
  for (let s = 1; s <= 6; s++) {
    map[s] = {
      lastSeq: null,
      receivedFrames: 0,
      droppedFrames: 0,
      lossPct: 0,
      connectedSinceTs: null,
    };
  }
  return map;
}

function getInitialTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  const stored = window.localStorage.getItem('reflow_ui_theme');
  if (stored === 'light' || stored === 'dark') return stored;
  return window.location.pathname.startsWith('/display') ? 'dark' : 'light';
}

export const useReflowStore = create<ReflowState>((set, get) => {
  const handleMessage = (msg: ServerMessage) => {
    if (msg.type === 'snapshot') {
      const now = msg.ts;
      const diag = createInitialDiagnostics();
      for (const n of msg.data.nodes) {
        diag[n.slot] = {
          lastSeq: n.seq,
          receivedFrames: 1,
          droppedFrames: 0,
          lossPct: 0,
          connectedSinceTs: n.status === 'online' ? now : null,
        };
        pushNodeToBuffer(n, now);
      }
      set((s) => ({
        lastMessageTs: now,
        clock: msg.data.clock,
        hub: msg.data.hub,
        config: msg.data.config,
        nodes: msg.data.nodes,
        alarms: msg.data.alarms,
        sessions: msg.data.sessions,
        diagnostics: diag,
        telemetryTick: s.telemetryTick + 1,
      }));
      return;
    }

    if (msg.type === 'telemetry') {
      const now = msg.ts;
      const prevDiag = get().diagnostics;
      const nextDiag: Record<number, NodeDiagnostics> = { ...prevDiag };

      for (const n of msg.data.nodes) {
        pushNodeToBuffer(n, now);

        const d = prevDiag[n.slot] ?? {
          lastSeq: null,
          receivedFrames: 0,
          droppedFrames: 0,
          lossPct: 0,
          connectedSinceTs: null,
        };

        let dropped = d.droppedFrames;
        let received = d.receivedFrames;
        let since = d.connectedSinceTs;

        if (n.status === 'online') {
          received += 1;
          if (since === null) since = now;
          if (d.lastSeq !== null && n.seq > d.lastSeq) {
            const gap = n.seq - d.lastSeq - 1;
            if (gap > 0 && gap < 1000) dropped += gap;
          }
        } else if (n.status === 'offline') {
          since = null;
        }

        const total = received + dropped;
        nextDiag[n.slot] = {
          lastSeq: n.seq,
          receivedFrames: received,
          droppedFrames: dropped,
          lossPct: total > 0 ? Number(((dropped / total) * 100).toFixed(2)) : 0,
          connectedSinceTs: since,
        };
      }

      set((s) => ({
        lastMessageTs: now,
        clock: msg.data.clock,
        hub: msg.data.hub,
        nodes: msg.data.nodes,
        diagnostics: nextDiag,
        telemetryTick: s.telemetryTick + 1,
      }));
      return;
    }

    if (msg.type === 'alarm') {
      const incoming = msg.data.alarm;
      set((s) => {
        const idx = s.alarms.findIndex((a) => a.id === incoming.id);
        const next = idx >= 0
          ? s.alarms.map((a, i) => (i === idx ? incoming : a))
          : [incoming, ...s.alarms];
        return {
          lastMessageTs: msg.ts,
          alarms: next.slice(0, 500),
        };
      });
      return;
    }

    if (msg.type === 'config') {
      set({
        lastMessageTs: msg.ts,
        config: msg.data,
      });
      return;
    }

    if (msg.type === 'waveform') {
      set({
        lastMessageTs: msg.ts,
        waveform: msg.data,
      });
    }
  };

  const attachProvider = (provider: TelemetryProvider) => {
    unsubMsg?.();
    unsubStatus?.();
    unsubInvalid?.();
    activeProvider?.disconnect();

    activeProvider = provider;
    unsubMsg = provider.onMessage(handleMessage);
    unsubStatus = provider.onStatus((status) => set({ connectionStatus: status }));
    unsubInvalid = provider.onInvalidPacket
      ? provider.onInvalidPacket((reason) =>
          set((s) => ({
            invalidPacketCount: s.invalidPacketCount + 1,
            lastInvalidReason: reason,
          })),
        )
      : null;

    provider.connect();
  };

  const send = async (data: ClientCommand['data']) => {
    if (!activeProvider) return { ok: false, error: 'Provider não inicializado' };
    return activeProvider.sendCommand({
      v: CONTRACT_VERSION,
      type: 'cmd',
      ts: Date.now(),
      requestId: makeReqId(),
      data,
    });
  };

  return {
    providerKind: 'mock',
    wsUrl: wsProviderInstance.getUrl(),
    connectionStatus: 'disconnected',
    lastMessageTs: null,
    invalidPacketCount: 0,
    lastInvalidReason: null,

    clock: { synced: false, lastSyncedAt: null, source: 'unsynced' },
    hub: { connected: 0, expected: 6 },
    config: null,
    nodes: [],
    alarms: [],
    sessions: [],
    waveform: null,
    diagnostics: createInitialDiagnostics(),
    telemetryTick: 0,

    theme: getInitialTheme(),
    setTheme: (theme) => {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('reflow_ui_theme', theme);
        document.documentElement.setAttribute('data-theme', theme);
      }
      set({ theme });
    },

    init: () => {
      if (activeProvider) return;
      if (typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-theme', get().theme);
      }
      attachProvider(mockProviderInstance);
    },

    switchProvider: (kind, wsUrl) => {
      globalBufferPool.clearAll();
      if (kind === 'websocket') {
        if (wsUrl) wsProviderInstance.setUrl(wsUrl);
        set({ providerKind: 'websocket', wsUrl: wsProviderInstance.getUrl() });
        attachProvider(wsProviderInstance);
      } else {
        set({ providerKind: 'mock' });
        attachProvider(mockProviderInstance);
      }
    },

    ackAlarm: async (alarmId, source, actor = 'Operador') => {
      await send({ action: 'alarm.ack', alarmId, source, actor });
    },

    updateConfig: async (config, actor = 'Engenharia') => {
      const res = await send({ action: 'config.set', config, actor });
      return res.ok;
    },

    syncClockWithPc: async (actor = 'Operador') => {
      const res = await send({ action: 'clock.set', epochMs: Date.now(), actor });
      return res.ok;
    },

    startSession: async (name) => {
      const res = await send({ action: 'session.start', name });
      return res.ok;
    },

    stopSession: async () => {
      const res = await send({ action: 'session.stop' });
      return res.ok;
    },

    subscribeWaveform: async (nodeId) => {
      if (!nodeId) set({ waveform: null });
      await send({ action: 'subscribe', nodeId });
    },

    identifyNode: async (nodeId) => {
      const res = await send({ action: 'node.identify', nodeId });
      return res.ok;
    },
  };
});

function pushNodeToBuffer(n: TelemetryNode, ts: number): void {
  const buf = globalBufferPool.get(n.slot);
  const validOnline = n.status === 'online';
  const temp = validOnline && n.temperature.quality !== 'bad' && n.temperature.value !== null
    ? n.temperature.value
    : Number.NaN;
  const vibRms = validOnline && n.vibration?.rms !== null && n.vibration?.rms !== undefined
    ? n.vibration.rms
    : Number.NaN;
  const vibPeak = validOnline && n.vibration?.peak !== null && n.vibration?.peak !== undefined
    ? n.vibration.peak
    : Number.NaN;
  const vibX = validOnline && n.vibration?.axes?.x !== null && n.vibration?.axes?.x !== undefined
    ? n.vibration.axes.x
    : Number.NaN;
  const vibY = validOnline && n.vibration?.axes?.y !== null && n.vibration?.axes?.y !== undefined
    ? n.vibration.axes.y
    : Number.NaN;
  const vibZ = validOnline && n.vibration?.axes?.z !== null && n.vibration?.axes?.z !== undefined
    ? n.vibration.axes.z
    : Number.NaN;

  buf.push({ ts, temp, vibRms, vibPeak, vibX, vibY, vibZ });
}
