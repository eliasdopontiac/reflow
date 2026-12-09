import type {
  AlarmRecord,
  AlarmSeverity,
  NodeConfig,
  TelemetryNode,
} from './contract';

/**
 * Regras de faixa térmica (única fonte para gráficos, cards e alarmes):
 * < 40,0 °C         -> below (informativo, não é alarme)
 * 40,0 – 75,0 °C    -> nominal
 * 75,0 – 80,0 °C    -> hi (pré-alarme)
 * > 80,0 °C         -> hihi (alarme crítico)
 */
export type ThermalBand = 'below' | 'nominal' | 'hi' | 'hihi' | 'invalid';

export function classifyThermalBand(
  tempC: number | null | undefined,
  thresholds: { tempLowInfoC: number; tempHiC: number; tempHihiC: number },
): ThermalBand {
  if (tempC === null || tempC === undefined || Number.isNaN(tempC)) return 'invalid';
  if (tempC > thresholds.tempHihiC) return 'hihi';
  if (tempC >= thresholds.tempHiC) return 'hi';
  if (tempC < thresholds.tempLowInfoC) return 'below';
  return 'nominal';
}

interface PendingCondition {
  sinceTs: number;
}

/**
 * Motor de alarmes ISA-18.2 (usado pelo simulador e testes unitários;
 * em produção, o back-end da Raspberry Pi é a fonte oficial dos alarmes).
 *
 * Estados:
 *   normal -> active_unacked -> active_acked -> normal
 *                            \-> cleared_unacked -> normal
 *
 * Inclui histerese e atraso de ativação (debounce) contra oscilação no limite.
 */
export class AlarmEngine {
  private activeMap = new Map<string, AlarmRecord>();
  private history: AlarmRecord[] = [];
  private pending = new Map<string, PendingCondition>();
  private idCounter = 1;

  getAlarms(): AlarmRecord[] {
    return [...this.activeMap.values(), ...this.history].sort(
      (a, b) => b.startedAt - a.startedAt,
    );
  }

  getActiveAlarms(): AlarmRecord[] {
    return [...this.activeMap.values()].sort((a, b) => {
      const rank = (s: AlarmSeverity) =>
        s === 'hihi' ? 0 : s === 'comm' ? 1 : s === 'fault' ? 2 : 3;
      const diff = rank(a.severity) - rank(b.severity);
      return diff !== 0 ? diff : b.startedAt - a.startedAt;
    });
  }

  evaluateNode(node: TelemetryNode, cfg: NodeConfig, nowTs: number): AlarmRecord[] {
    const changed: AlarmRecord[] = [];
    const th = cfg.thresholds;

    // 1. Offline / Stale
    this.evalBinary(
      `${node.nodeId}:NODE_OFFLINE`,
      node.status === 'offline',
      node.status !== 'offline',
      0, // queda USB é imediata
      nowTs,
      () => ({
        nodeId: node.nodeId,
        slot: cfg.slot,
        channelLabel: cfg.label,
        code: 'NODE_OFFLINE',
        severity: 'comm',
        message: `${cfg.label}: desconectado do Hub USB`,
        value: null,
        unit: null,
      }),
      changed,
    );

    this.evalBinary(
      `${node.nodeId}:NODE_STALE`,
      node.status === 'stale',
      node.status !== 'stale',
      0,
      nowTs,
      () => ({
        nodeId: node.nodeId,
        slot: cfg.slot,
        channelLabel: cfg.label,
        code: 'NODE_STALE',
        severity: 'comm',
        message: `${cfg.label}: sem atualização recente (dado parado)`,
        value: null,
        unit: null,
      }),
      changed,
    );

    // 2. Falha de sensor (qualidade ruim com nó online)
    const sensorBad = node.status === 'online' && node.temperature.quality === 'bad';
    this.evalBinary(
      `${node.nodeId}:SENSOR_FAULT`,
      sensorBad,
      !sensorBad,
      1000,
      nowTs,
      () => ({
        nodeId: node.nodeId,
        slot: cfg.slot,
        channelLabel: cfg.label,
        code: 'SENSOR_FAULT',
        severity: 'fault',
        message: `${cfg.label}: sensor de temperatura ausente ou com falha`,
        value: null,
        unit: null,
      }),
      changed,
    );

    // 3. Temperatura HI e HIHI com histerese e atraso
    const t = node.status === 'online' && node.temperature.quality !== 'bad' ? node.temperature.value : null;
    if (t !== null) {
      // HIHI: ativa > tempHihiC por alarmDelayMs; limpa < (tempHihiC - hyst)
      this.evalBinary(
        `${node.nodeId}:TEMP_HIHI`,
        t > th.tempHihiC,
        t < th.tempHihiC - th.tempHysteresisC,
        th.alarmDelayMs,
        nowTs,
        () => ({
          nodeId: node.nodeId,
          slot: cfg.slot,
          channelLabel: cfg.label,
          code: 'TEMP_HIHI',
          severity: 'hihi',
          message: `${cfg.label}: sobretemperatura crítica (> ${th.tempHihiC.toFixed(1).replace('.', ',')} °C)`,
          value: t,
          unit: '°C',
        }),
        changed,
        t,
      );

      // HI: ativa >= tempHiC (e não HIHI) por alarmDelayMs; limpa < (tempHiC - hyst)
      this.evalBinary(
        `${node.nodeId}:TEMP_HI`,
        t >= th.tempHiC && t <= th.tempHihiC,
        t < th.tempHiC - th.tempHysteresisC || t > th.tempHihiC,
        th.alarmDelayMs,
        nowTs,
        () => ({
          nodeId: node.nodeId,
          slot: cfg.slot,
          channelLabel: cfg.label,
          code: 'TEMP_HI',
          severity: 'hi',
          message: `${cfg.label}: pré-alarme térmico (≥ ${th.tempHiC.toFixed(1).replace('.', ',')} °C)`,
          value: t,
          unit: '°C',
        }),
        changed,
        t,
      );
    }

    // 4. Vibração (somente se habilitada nas configurações)
    if (
      th.vibEnabled &&
      node.status === 'online' &&
      node.vibration &&
      node.vibration.rms !== null
    ) {
      const v = node.vibration.rms;
      if (th.vibHihi !== null) {
        this.evalBinary(
          `${node.nodeId}:VIB_HIHI`,
          v > th.vibHihi,
          v < th.vibHihi * 0.92,
          th.alarmDelayMs,
          nowTs,
          () => ({
            nodeId: node.nodeId,
            slot: cfg.slot,
            channelLabel: cfg.label,
            code: 'VIB_HIHI',
            severity: 'hihi',
            message: `${cfg.label}: vibração crítica`,
            value: v,
            unit: node.vibration?.unit === 'm/s2' ? 'm/s²' : (node.vibration?.unit ?? 'g'),
          }),
          changed,
          v,
        );
      }
      if (th.vibHi !== null) {
        this.evalBinary(
          `${node.nodeId}:VIB_HI`,
          v >= th.vibHi && (th.vibHihi === null || v <= th.vibHihi),
          v < th.vibHi * 0.92 || (th.vibHihi !== null && v > th.vibHihi),
          th.alarmDelayMs,
          nowTs,
          () => ({
            nodeId: node.nodeId,
            slot: cfg.slot,
            channelLabel: cfg.label,
            code: 'VIB_HI',
            severity: 'hi',
            message: `${cfg.label}: pré-alarme de vibração`,
            value: v,
            unit: node.vibration?.unit === 'm/s2' ? 'm/s²' : (node.vibration?.unit ?? 'g'),
          }),
          changed,
          v,
        );
      }
    }

    return changed;
  }

  acknowledge(alarmId: string | undefined, actor: string, nowTs: number): AlarmRecord[] {
    const updated: AlarmRecord[] = [];
    for (const [key, alarm] of this.activeMap.entries()) {
      if (alarmId && alarm.id !== alarmId) continue;

      if (alarm.state === 'active_unacked') {
        const next: AlarmRecord = {
          ...alarm,
          state: 'active_acked',
          ackedAt: nowTs,
          ackedBy: actor,
        };
        this.activeMap.set(key, next);
        updated.push(next);
      } else if (alarm.state === 'cleared_unacked') {
        const next: AlarmRecord = {
          ...alarm,
          state: 'normal',
          ackedAt: nowTs,
          ackedBy: actor,
        };
        this.activeMap.delete(key);
        this.history.unshift(next);
        if (this.history.length > 500) this.history.pop();
        updated.push(next);
      }
    }
    return updated;
  }

  private evalBinary(
    key: string,
    shouldActivate: boolean,
    shouldClear: boolean,
    delayMs: number,
    nowTs: number,
    factory: () => {
      nodeId: string;
      slot: number;
      channelLabel: string;
      code: AlarmRecord['code'];
      severity: AlarmSeverity;
      message: string;
      value: number | null;
      unit: string | null;
    },
    changed: AlarmRecord[],
    currentValue?: number,
  ): void {
    const existing = this.activeMap.get(key);

    if (existing && (existing.state === 'active_unacked' || existing.state === 'active_acked')) {
      // Atualiza valor de pico enquanto ativo
      if (currentValue !== undefined && (existing.peakValue === null || currentValue > existing.peakValue)) {
        existing.peakValue = currentValue;
      }

      if (shouldClear) {
        this.pending.delete(key);
        if (existing.state === 'active_acked') {
          const cleared: AlarmRecord = {
            ...existing,
            state: 'normal',
            clearedAt: nowTs,
          };
          this.activeMap.delete(key);
          this.history.unshift(cleared);
          if (this.history.length > 500) this.history.pop();
          changed.push(cleared);
        } else {
          // active_unacked -> cleared_unacked (ISA-18.2 exige reconhecimento)
          const clearedUnacked: AlarmRecord = {
            ...existing,
            state: 'cleared_unacked',
            clearedAt: nowTs,
          };
          this.activeMap.set(key, clearedUnacked);
          changed.push(clearedUnacked);
        }
      }
      return;
    }

    if (shouldActivate) {
      const pend = this.pending.get(key);
      if (!pend) {
        if (delayMs <= 0) {
          this.activate(key, factory(), nowTs, changed);
        } else {
          this.pending.set(key, { sinceTs: nowTs });
        }
      } else if (nowTs - pend.sinceTs >= delayMs) {
        this.pending.delete(key);
        this.activate(key, factory(), nowTs, changed);
      }
    } else {
      this.pending.delete(key);
    }
  }

  private activate(
    key: string,
    meta: {
      nodeId: string;
      slot: number;
      channelLabel: string;
      code: AlarmRecord['code'];
      severity: AlarmSeverity;
      message: string;
      value: number | null;
      unit: string | null;
    },
    nowTs: number,
    changed: AlarmRecord[],
  ): void {
    const record: AlarmRecord = {
      id: `alm-${this.idCounter++}`,
      nodeId: meta.nodeId,
      slot: meta.slot,
      channelLabel: meta.channelLabel,
      code: meta.code,
      severity: meta.severity,
      state: 'active_unacked',
      message: meta.message,
      startedAt: nowTs,
      ackedAt: null,
      ackedBy: null,
      clearedAt: null,
      peakValue: meta.value,
      unit: meta.unit,
    };
    this.activeMap.set(key, record);
    changed.push(record);
  }
}
