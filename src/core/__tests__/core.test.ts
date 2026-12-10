import { describe, expect, it } from 'vitest';
import { AlarmEngine, classifyThermalBand } from '../alarms';
import { ServerMessageSchema, type NodeConfig, type TelemetryNode } from '../contract';
import { ChannelRingBuffer } from '../ringBuffer';
import { buildPtBrCsv } from '../../lib/csv';
import {
  convertAccelerationUnit,
  formatDateTimePtBR,
  formatNumberPtBR,
  formatTemp,
  GRAVITY_MS2,
} from '../../lib/format';

function makeNodeConfig(slot = 1): NodeConfig {
  return {
    nodeId: `esp32-000${slot}`,
    slot,
    region: Math.ceil(slot / 2),
    position: slot % 2 === 1 ? 'top' : 'bot',
    label: `Região 0${Math.ceil(slot / 2)} — Motor ${slot % 2 === 1 ? 'TOP' : 'BOT'}`,
    usbPath: `/dev/reflow/slot${slot}`,
    slotMismatch: false,
    thresholds: {
      tempLowInfoC: 40,
      tempHiC: 75,
      tempHihiC: 80,
      tempHysteresisC: 1,
      alarmDelayMs: 3000,
      vibHi: null,
      vibHihi: null,
      vibEnabled: false,
    },
  };
}

function makeTelemetryNode(
  tempC: number | null,
  status: TelemetryNode['status'] = 'online',
  quality: TelemetryNode['temperature']['quality'] = 'good',
): TelemetryNode {
  return {
    nodeId: 'esp32-0001',
    slot: 1,
    status,
    seq: 42,
    lastSeenTs: 100_000,
    fw: '1.0.3',
    sampleRateHz: 5,
    temperature: { value: tempC, unit: 'C', quality },
    vibration: {
      capabilities: ['scalar', 'triaxial'],
      quantity: 'acceleration',
      unit: 'g',
      rms: 0.5,
      peak: 0.8,
      axes: { x: 0.2, y: 0.3, z: 0.4 },
      quality: 'good',
    },
  };
}

describe('ChannelRingBuffer', () => {
  it('sobrescreve amostras antigas ao exceder capacidade e mantém ordem cronológica', () => {
    const buf = new ChannelRingBuffer(4);
    for (let i = 1; i <= 6; i++) {
      buf.push({
        ts: i * 1000,
        temp: 50 + i,
        vibRms: 0.5,
        vibPeak: 0.8,
        vibX: 0.1,
        vibY: 0.2,
        vibZ: 0.3,
      });
    }
    expect(buf.length).toBe(4);
    const series = buf.extractWindow();
    expect(Array.from(series.tsSec)).toEqual([3, 4, 5, 6]);
    expect(Array.from(series.temp)).toEqual([53, 54, 55, 56]);
  });

  it('calcula estatísticas e taxa °C/min corretamente', () => {
    const buf = new ChannelRingBuffer(100);
    // Rampa linear de +6 °C/min (0.1 °C por segundo durante 60 s)
    for (let s = 0; s <= 60; s++) {
      buf.push({
        ts: s * 1000,
        temp: 50 + s * 0.1,
        vibRms: 0.4,
        vibPeak: 0.6,
        vibX: 0.1,
        vibY: 0.2,
        vibZ: 0.3,
      });
    }
    const stats = buf.computeTempStats(60_000, 60_000);
    expect(stats.min).toBeCloseTo(50, 2);
    expect(stats.max).toBeCloseTo(56, 2);
    expect(stats.avg).toBeCloseTo(53, 2);
    expect(stats.ratePerMin).toBeCloseTo(6.0, 1);
  });
});

describe('Regras térmicas e AlarmEngine (ISA-18.2)', () => {
  it('classifica faixas térmicas com regra única 40–75–80 °C', () => {
    const th = { tempLowInfoC: 40, tempHiC: 75, tempHihiC: 80 };
    expect(classifyThermalBand(39.9, th)).toBe('below');
    expect(classifyThermalBand(40.0, th)).toBe('nominal');
    expect(classifyThermalBand(74.9, th)).toBe('nominal');
    expect(classifyThermalBand(75.0, th)).toBe('hi');
    expect(classifyThermalBand(80.0, th)).toBe('hi');
    expect(classifyThermalBand(80.1, th)).toBe('hihi');
    expect(classifyThermalBand(null, th)).toBe('invalid');
  });

  it('respeita atraso de ativação (3 s), histerese (1 °C) e ciclo ISA-18.2 completo', () => {
    const engine = new AlarmEngine();
    const cfg = makeNodeConfig(1);

    // t=0: > 80°C inicia contagem do atraso, ainda não dispara
    expect(engine.evaluateNode(makeTelemetryNode(81.2), cfg, 0)).toHaveLength(0);
    expect(engine.evaluateNode(makeTelemetryNode(81.5), cfg, 2500)).toHaveLength(0);

    // t=3000: ultrapassa atraso -> active_unacked
    const fired = engine.evaluateNode(makeTelemetryNode(82.4), cfg, 3000);
    expect(fired).toHaveLength(1);
    expect(fired[0].code).toBe('TEMP_HIHI');
    expect(fired[0].state).toBe('active_unacked');
    expect(fired[0].peakValue).toBe(82.4);

    // t=4000: cai para 79.4 °C (dentro da histerese de 1°C -> não limpa!)
    const stillActive = engine.evaluateNode(makeTelemetryNode(79.4), cfg, 4000);
    expect(stillActive.find((a) => a.code === 'TEMP_HIHI')).toBeUndefined();
    expect(engine.getActiveAlarms().find((a) => a.code === 'TEMP_HIHI')?.state).toBe('active_unacked');

    // t=5000: cai abaixo de 79.0 °C sem ter sido reconhecido -> cleared_unacked
    const clearedUnacked = engine.evaluateNode(makeTelemetryNode(72.0), cfg, 5000);
    expect(clearedUnacked.find((a) => a.code === 'TEMP_HIHI')?.state).toBe('cleared_unacked');

    // Reconhecimento finaliza para normal e move para histórico
    const acked = engine.acknowledge(fired[0].id, 'Operador (PC)', 6000);
    expect(acked[0].state).toBe('normal');
    expect(acked[0].ackedBy).toBe('Operador (PC)');
    expect(engine.getActiveAlarms().find((a) => a.code === 'TEMP_HIHI')).toBeUndefined();
  });

  it('dispara NODE_OFFLINE imediatamente ao desconectar USB', () => {
    const engine = new AlarmEngine();
    const cfg = makeNodeConfig(1);
    const ev = engine.evaluateNode(makeTelemetryNode(null, 'offline', 'bad'), cfg, 1000);
    expect(ev.some((a) => a.code === 'NODE_OFFLINE' && a.state === 'active_unacked')).toBe(true);
  });
});

describe('Contrato v1 (Zod)', () => {
  it('aceita mensagem telemetry válida e rejeita versão/estrutura inválida', () => {
    const valid = ServerMessageSchema.safeParse({
      v: 1,
      type: 'telemetry',
      ts: 1765311000125,
      data: {
        clock: { synced: true },
        hub: { connected: 1, expected: 6 },
        nodes: [makeTelemetryNode(62.4)],
      },
    });
    expect(valid.success).toBe(true);

    const invalid = ServerMessageSchema.safeParse({
      v: 2,
      type: 'telemetry',
      ts: 1765311000125,
      data: {},
    });
    expect(invalid.success).toBe(false);
  });
});

describe('Formatação pt-BR, unidades e CSV Excel', () => {
  it('formata números com vírgula decimal e converte g <-> m/s²', () => {
    expect(formatNumberPtBR(62.45, 1)).toBe('62,5');
    expect(formatTemp(75)).toBe('75,0 °C');
    expect(convertAccelerationUnit(1, 'g', 'm/s2')).toBeCloseTo(GRAVITY_MS2, 5);
    expect(convertAccelerationUnit(GRAVITY_MS2, 'm/s2', 'g')).toBeCloseTo(1, 5);
    expect(formatDateTimePtBR(new Date(2026, 11, 9, 19, 30, 5).getTime())).toBe(
      '09/12/2026 19:30:05',
    );
  });

  it('gera CSV com UTF-8 BOM, separador ponto-e-vírgula, vírgula decimal e metadados', () => {
    const csv = buildPtBrCsv(
      [
        {
          ts: 1765311000000,
          slot: 1,
          nodeId: 'esp32-0001',
          label: 'Zona 01',
          status: 'online',
          temperatureC: 62.4,
          tempQuality: 'good',
          vibRms: 0.452,
          vibPeak: 0.71,
          vibUnit: 'g',
          vibX: 0.2,
          vibY: 0.3,
          vibZ: 0.25,
        },
      ],
      {
        sessionName: 'Ensaio Térmico #1',
        exportedAt: 1765311005000,
        clockSynced: false,
        thresholdsSummary: 'HI=75,0°C; HIHI=80,0°C',
      },
    );
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('# Relogio_Pi_sincronizado;NAO');
    expect(csv).toContain('temperatura_C;qualidade_temp;vib_rms_g');
    expect(csv).toContain(';62,4;good;0,452;0,710;');
  });
});
