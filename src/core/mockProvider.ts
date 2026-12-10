import { AlarmEngine } from './alarms';
import {
  CONTRACT_VERSION,
  type ClientCommand,
  type ClockState,
  type NodeConfig,
  type RecordingSession,
  type ServerMessage,
  type SystemConfig,
  type TelemetryNode,
  type VibrationCapability,
} from './contract';
import type { ConnectionStatus, TelemetryProvider } from './telemetryProvider';

export interface MockFaultState {
  /** Override térmico em °C por slot (1..6) ou null para comportamento normal */
  tempOverride: Record<number, number | null>;
  /** Forçar status desconectado USB por slot */
  offlineSlots: Record<number, boolean>;
  /** Forçar estado stale (dado congelado) por slot */
  staleSlots: Record<number, boolean>;
  /** Forçar sensor de temperatura ausente/falho */
  sensorFaultSlots: Record<number, boolean>;
  /** Simular perda de pacotes (%) */
  packetLossPct: number;
  /** Modo de capacidade de vibração simulado */
  vibMode: 'scalar' | 'triaxial' | 'spectrum';
  /** Simular queda geral da conexão com a Pi */
  piDisconnected: boolean;
}

const DEFAULT_NODES_META: { region: 1 | 2 | 3; position: 'top' | 'bot'; label: string }[] = [
  { region: 1, position: 'top', label: 'Região 01 — Motor TOP' },
  { region: 1, position: 'bot', label: 'Região 01 — Motor BOT' },
  { region: 2, position: 'top', label: 'Região 02 — Motor TOP' },
  { region: 2, position: 'bot', label: 'Região 02 — Motor BOT' },
  { region: 3, position: 'top', label: 'Região 03 — Motor TOP' },
  { region: 3, position: 'bot', label: 'Região 03 — Motor BOT' },
];

const BASE_TEMPS = [58.4, 56.2, 65.8, 63.1, 61.5, 59.0];
const BASE_VIBS = [0.42, 0.46, 0.58, 0.62, 0.49, 0.51];
const CHIP_IDS = [
  'esp32-a1b2c3d40001',
  'esp32-a1b2c3d40002',
  'esp32-a1b2c3d40003',
  'esp32-a1b2c3d40004',
  'esp32-a1b2c3d40005',
  'esp32-a1b2c3d40006',
];

function createDefaultConfig(): SystemConfig {
  const nodes: NodeConfig[] = Array.from({ length: 6 }, (_, i) => {
    const slot = i + 1;
    const meta = DEFAULT_NODES_META[i];
    return {
      nodeId: CHIP_IDS[i],
      slot,
      region: meta.region,
      position: meta.position,
      label: meta.label,
      usbPath: `/dev/reflow/slot${slot}`,
      expectedChipId: CHIP_IDS[i],
      slotMismatch: false,
      thresholds: {
        tempLowInfoC: 40.0,
        tempHiC: 75.0,
        tempHihiC: 80.0,
        tempHysteresisC: 1.0,
        alarmDelayMs: 10000,
        vibHi: null,
        vibHihi: null,
        vibEnabled: false,
      },
    };
  });

  return {
    staleTimeoutMs: 15000,
    displayAccelUnit: 'g',
    retentionDays: 30,
    nodes,
    auditLog: [
      {
        id: 'aud-init',
        ts: Date.now() - 120_000,
        actor: 'Sistema',
        source: 'system',
        summary: 'Configuração padrão carregada (leitura 5 s, faixa 40–80 °C, vibração sem limites).',
      },
    ],
  };
}

/**
 * Simulador realista dos 6 ESP32 ligados ao Hub USB da Raspberry Pi 4B.
 * Emite exatamente o Contrato v1 (snapshot, telemetry 5 Hz, waveform sob demanda, alarmes ISA-18.2).
 */
export class MockTelemetryProvider implements TelemetryProvider {
  readonly kind = 'mock' as const;

  private msgListeners = new Set<(msg: ServerMessage) => void>();
  private statusListeners = new Set<(status: ConnectionStatus) => void>();

  private timer: ReturnType<typeof setInterval> | null = null;
  private waveTimer: ReturnType<typeof setInterval> | null = null;
  private subscribedWaveNodeId: string | null = null;

  private config: SystemConfig = createDefaultConfig();
  private clock: ClockState = {
    synced: false, // simula Pi sem RTC no boot!
    lastSyncedAt: null,
    source: 'unsynced',
  };
  private alarmEngine = new AlarmEngine();
  private sessions: RecordingSession[] = [];
  private seqs = [1000, 1000, 1000, 1000, 1000, 1000];
  private lastSeen = [Date.now(), Date.now(), Date.now(), Date.now(), Date.now(), Date.now()];
  private currentTemps = [...BASE_TEMPS];
  private tickCount = 0;

  readonly faults: MockFaultState = {
    tempOverride: {},
    offlineSlots: {},
    staleSlots: {},
    sensorFaultSlots: {},
    packetLossPct: 0,
    vibMode: 'spectrum',
    piDisconnected: false,
  };

  connect(): void {
    this.emitStatus('connected');
    const now = Date.now();
    this.lastSeen = [now, now, now, now, now, now];

    // Pré-popula 5 minutos (60 amostras de 5 s) para os gráficos já abrirem com histórico real
    const STEP_MS = 5000;
    const PREFILL_POINTS = 60;
    const startTs = now - PREFILL_POINTS * STEP_MS;
    const initialNodes = this.buildNodes(startTs);

    this.emit({
      v: CONTRACT_VERSION,
      type: 'snapshot',
      ts: startTs,
      data: {
        clock: this.clock,
        hub: {
          connected: initialNodes.filter((n) => n.status !== 'offline').length,
          expected: 6,
        },
        config: structuredClone(this.config),
        nodes: initialNodes,
        alarms: this.alarmEngine.getAlarms(),
        sessions: structuredClone(this.sessions),
      },
    });

    for (let k = 1; k <= PREFILL_POINTS; k++) {
      const ts = startTs + k * STEP_MS;
      const nodes = this.buildNodes(ts);
      this.emit({
        v: CONTRACT_VERSION,
        type: 'telemetry',
        ts,
        data: {
          clock: this.clock,
          hub: {
            connected: nodes.filter((n) => n.status !== 'offline').length,
            expected: 6,
          },
          nodes,
        },
      });
    }

    if (this.timer) clearInterval(this.timer);
    // Leitura a cada 5 segundos (0,2 Hz)
    this.timer = setInterval(() => this.step(), STEP_MS);
  }

  disconnect(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.waveTimer) {
      clearInterval(this.waveTimer);
      this.waveTimer = null;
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

  setFault(patch: Partial<MockFaultState>): void {
    Object.assign(this.faults, patch);
    if (patch.piDisconnected !== undefined) {
      this.emitStatus(patch.piDisconnected ? 'reconnecting' : 'connected');
      if (!patch.piDisconnected) {
        // Envia snapshot de ressincronização ao reconectar
        const now = Date.now();
        const nodes = this.buildNodes(now);
        this.emit({
          v: CONTRACT_VERSION,
          type: 'snapshot',
          ts: now,
          data: {
            clock: this.clock,
            hub: { connected: nodes.filter((n) => n.status !== 'offline').length, expected: 6 },
            config: structuredClone(this.config),
            nodes,
            alarms: this.alarmEngine.getAlarms(),
            sessions: structuredClone(this.sessions),
          },
        });
      }
    }
  }

  toggleSlotOffline(slot: number): void {
    this.faults.offlineSlots[slot] = !this.faults.offlineSlots[slot];
    if (this.faults.offlineSlots[slot]) {
      this.faults.staleSlots[slot] = false;
    }
  }

  toggleSlotStale(slot: number): void {
    this.faults.staleSlots[slot] = !this.faults.staleSlots[slot];
    if (!this.faults.staleSlots[slot]) {
      this.lastSeen[slot - 1] = Date.now();
    }
  }

  toggleSensorFault(slot: number): void {
    this.faults.sensorFaultSlots[slot] = !this.faults.sensorFaultSlots[slot];
  }

  setSlotTempOverride(slot: number, tempC: number | null): void {
    this.faults.tempOverride[slot] = tempC;
  }

  async sendCommand(cmd: ClientCommand): Promise<{ ok: boolean; error?: string }> {
    const now = Date.now();
    if (this.faults.piDisconnected) {
      return { ok: false, error: 'Sem comunicação com a Raspberry Pi' };
    }

    switch (cmd.data.action) {
      case 'alarm.ack': {
        const actorTag = `${cmd.data.actor} (${cmd.data.source === 'kiosk' ? 'Display 7"' : 'PC'})`;
        const updated = this.alarmEngine.acknowledge(cmd.data.alarmId, actorTag, now);
        for (const alarm of updated) {
          this.emit({
            v: CONTRACT_VERSION,
            type: 'alarm',
            ts: now,
            data: { alarm },
          });
        }
        return { ok: true };
      }

      case 'config.set': {
        const nextCfg = structuredClone(cmd.data.config);
        nextCfg.auditLog = [
          {
            id: `aud-${now}`,
            ts: now,
            actor: cmd.data.actor,
            source: 'pc' as const,
            summary: 'Parâmetros do sistema / canais atualizados.',
          },
          ...this.config.auditLog,
        ].slice(0, 100);
        this.config = nextCfg;
        this.emit({
          v: CONTRACT_VERSION,
          type: 'config',
          ts: now,
          data: structuredClone(this.config),
        });
        return { ok: true };
      }

      case 'clock.set': {
        this.clock = {
          synced: true,
          lastSyncedAt: cmd.data.epochMs,
          source: 'pc',
        };
        this.config.auditLog = [
          {
            id: `aud-${now}`,
            ts: now,
            actor: cmd.data.actor,
            source: 'pc' as const,
            summary: 'Relógio da Raspberry Pi sincronizado com o PC.',
          },
          ...this.config.auditLog,
        ].slice(0, 100);
        this.emit({
          v: CONTRACT_VERSION,
          type: 'config',
          ts: now,
          data: structuredClone(this.config),
        });
        return { ok: true };
      }

      case 'session.start': {
        for (const s of this.sessions) {
          if (s.active) {
            s.active = false;
            s.endedAt = now;
          }
        }
        const sess: RecordingSession = {
          id: `ses-${now}`,
          name: cmd.data.name,
          startedAt: now,
          endedAt: null,
          clockSynced: this.clock.synced,
          sampleCount: 0,
          active: true,
        };
        this.sessions.unshift(sess);
        this.emitSnapshot(now);
        return { ok: true };
      }

      case 'session.stop': {
        for (const s of this.sessions) {
          if (s.active) {
            s.active = false;
            s.endedAt = now;
          }
        }
        this.emitSnapshot(now);
        return { ok: true };
      }

      case 'subscribe': {
        this.subscribedWaveNodeId = cmd.data.nodeId;
        if (this.waveTimer) {
          clearInterval(this.waveTimer);
          this.waveTimer = null;
        }
        if (this.subscribedWaveNodeId) {
          this.emitWaveform(this.subscribedWaveNodeId, now);
          this.waveTimer = setInterval(() => {
            if (this.subscribedWaveNodeId && !this.faults.piDisconnected) {
              this.emitWaveform(this.subscribedWaveNodeId, Date.now());
            }
          }, 500);
        }
        return { ok: true };
      }

      case 'node.identify': {
        return { ok: true };
      }
    }
  }

  private emitSnapshot(now: number): void {
    const nodes = this.buildNodes(now);
    this.emit({
      v: CONTRACT_VERSION,
      type: 'snapshot',
      ts: now,
      data: {
        clock: this.clock,
        hub: { connected: nodes.filter((n) => n.status !== 'offline').length, expected: 6 },
        config: structuredClone(this.config),
        nodes,
        alarms: this.alarmEngine.getAlarms(),
        sessions: structuredClone(this.sessions),
      },
    });
  }

  private step(): void {
    if (this.faults.piDisconnected) return;
    this.tickCount += 1;
    const now = Date.now();
    const nodes = this.buildNodes(now);

    for (const s of this.sessions) {
      if (s.active) s.sampleCount += 1;
    }

    this.emit({
      v: CONTRACT_VERSION,
      type: 'telemetry',
      ts: now,
      data: {
        clock: this.clock,
        hub: {
          connected: nodes.filter((n) => n.status !== 'offline').length,
          expected: 6,
        },
        nodes,
      },
    });

    // Avalia motor de alarmes ISA-18.2
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const cfg = this.config.nodes[i];
      if (!cfg) continue;
      const changed = this.alarmEngine.evaluateNode(node, cfg, now);
      for (const alarm of changed) {
        this.emit({
          v: CONTRACT_VERSION,
          type: 'alarm',
          ts: now,
          data: { alarm },
        });
      }
    }
  }

  private buildNodes(now: number): TelemetryNode[] {
    const tSec = now / 1000;
    const capabilities: VibrationCapability[] =
      this.faults.vibMode === 'scalar'
        ? ['scalar']
        : this.faults.vibMode === 'triaxial'
          ? ['scalar', 'triaxial']
          : ['scalar', 'triaxial', 'spectrum'];

    return this.config.nodes.map((cfg, idx) => {
      const slot = cfg.slot;
      const isOffline = Boolean(this.faults.offlineSlots[slot]);
      const isStale = Boolean(this.faults.staleSlots[slot]);
      const isSensorFault = Boolean(this.faults.sensorFaultSlots[slot]);

      if (isOffline) {
        return {
          nodeId: cfg.nodeId,
          slot,
          status: 'offline',
          seq: this.seqs[idx],
          lastSeenTs: this.lastSeen[idx],
          fw: '1.0.3',
          sampleRateHz: 0,
          temperature: { value: null, unit: 'C', quality: 'bad' },
        };
      }

      if (!isStale) {
        // Simula perda de pacote eventual avançando seq mais de 1
        const dropped =
          this.faults.packetLossPct > 0 && Math.random() * 100 < this.faults.packetLossPct
            ? 2
            : 1;
        this.seqs[idx] += dropped;
        this.lastSeen[idx] = now;

        const target =
          this.faults.tempOverride[slot] !== undefined && this.faults.tempOverride[slot] !== null
            ? (this.faults.tempOverride[slot] as number)
            : BASE_TEMPS[idx] +
              Math.sin(tSec * 0.08 + idx * 1.1) * 3.8 +
              Math.sin(tSec * 0.35 + idx) * 0.6;

        // Dinâmica térmica suave (inércia)
        this.currentTemps[idx] += (target - this.currentTemps[idx]) * 0.25 + (Math.random() - 0.5) * 0.12;
      }

      const status = isStale ? 'stale' : 'online';
      const tempVal = isSensorFault ? null : Number(this.currentTemps[idx].toFixed(2));

      const baseVib = BASE_VIBS[idx] + Math.abs(Math.sin(tSec * 0.7 + idx)) * 0.18;
      const x = Number((baseVib * 0.62 + Math.random() * 0.08).toFixed(3));
      const y = Number((baseVib * 0.78 + Math.random() * 0.09).toFixed(3));
      const z = Number((baseVib * 0.45 + Math.random() * 0.06).toFixed(3));
      const rms = Number(Math.sqrt(x * x + y * y + z * z).toFixed(3));
      const peak = Number((rms * (1.42 + Math.random() * 0.18)).toFixed(3));

      return {
        nodeId: cfg.nodeId,
        slot,
        status,
        seq: this.seqs[idx],
        lastSeenTs: this.lastSeen[idx],
        fw: '1.0.3',
        sampleRateHz: isStale ? 0 : 0.2,
        temperature: {
          value: tempVal,
          unit: 'C',
          quality: isSensorFault ? 'bad' : 'good',
        },
        vibration: {
          capabilities,
          quantity: 'acceleration',
          unit: 'g',
          rms,
          peak,
          axes: capabilities.includes('triaxial') ? { x, y, z } : undefined,
          quality: 'good',
        },
      };
    });
  }

  private emitWaveform(nodeId: string, now: number): void {
    const idx = this.config.nodes.findIndex((n) => n.nodeId === nodeId);
    if (idx < 0) return;
    const slot = this.config.nodes[idx].slot;
    if (this.faults.offlineSlots[slot]) return;

    const sampleRateHz = 1600;
    const n = 256;
    const f1 = 58 + idx * 4.5; // frequência fundamental simulada (~60 Hz)
    const f2 = f1 * 2;
    const phase = (now / 1000) * 2 * Math.PI;
    const amp = BASE_VIBS[idx] * 0.85;

    const samples: number[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / sampleRateHz;
      samples[i] = Number(
        (
          amp * Math.sin(2 * Math.PI * f1 * t + phase) +
          amp * 0.35 * Math.sin(2 * Math.PI * f2 * t + phase * 1.3) +
          (Math.random() - 0.5) * 0.12
        ).toFixed(4),
      );
    }

    let fftFreqHz: number[] | undefined;
    let fftMagnitude: number[] | undefined;
    if (this.faults.vibMode === 'spectrum') {
      const bins = 64;
      fftFreqHz = new Array(bins);
      fftMagnitude = new Array(bins);
      for (let k = 0; k < bins; k++) {
        const freq = k * 6.25; // 0..400 Hz
        fftFreqHz[k] = freq;
        const d1 = Math.exp(-Math.pow((freq - f1) / 5.5, 2)) * amp * 1.15;
        const d2 = Math.exp(-Math.pow((freq - f2) / 6.5, 2)) * amp * 0.42;
        const floor = 0.015 + Math.random() * 0.015;
        fftMagnitude[k] = Number((d1 + d2 + floor).toFixed(4));
      }
    }

    this.emit({
      v: CONTRACT_VERSION,
      type: 'waveform',
      ts: now,
      data: {
        nodeId,
        slot,
        sampleRateHz,
        unit: 'g',
        samples,
        fftFreqHz,
        fftMagnitude,
      },
    });
  }

  private emit(msg: ServerMessage): void {
    for (const l of this.msgListeners) l(msg);
  }

  private emitStatus(status: ConnectionStatus): void {
    for (const l of this.statusListeners) l(status);
  }
}
