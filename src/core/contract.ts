import { z } from 'zod';

/**
 * Contrato de Dados v1 — Raspberry Pi 4B <-> Front-End (WebSocket / REST)
 * Fonte única da verdade para validação em tempo de execução e tipagem TS.
 */

export const CONTRACT_VERSION = 1 as const;

export const NodeStatusSchema = z.enum(['online', 'stale', 'offline', 'unknown']);
export type NodeStatus = z.infer<typeof NodeStatusSchema>;

export const SignalQualitySchema = z.enum(['good', 'uncertain', 'bad']);
export type SignalQuality = z.infer<typeof SignalQualitySchema>;

export const VibrationCapabilitySchema = z.enum(['scalar', 'triaxial', 'spectrum']);
export type VibrationCapability = z.infer<typeof VibrationCapabilitySchema>;

export const VibrationQuantitySchema = z.enum(['acceleration', 'velocity']);
export type VibrationQuantity = z.infer<typeof VibrationQuantitySchema>;

export const VibrationUnitSchema = z.enum(['g', 'm/s2', 'mm/s']);
export type VibrationUnit = z.infer<typeof VibrationUnitSchema>;

export const AlarmSeveritySchema = z.enum(['hi', 'hihi', 'comm', 'fault']);
export type AlarmSeverity = z.infer<typeof AlarmSeveritySchema>;

/** Estados ISA-18.2 */
export const AlarmStateSchema = z.enum([
  'active_unacked',
  'active_acked',
  'cleared_unacked',
  'normal',
]);
export type AlarmState = z.infer<typeof AlarmStateSchema>;

export const TemperatureReadingSchema = z.object({
  value: z.number().nullable(),
  unit: z.literal('C'),
  quality: SignalQualitySchema,
});
export type TemperatureReading = z.infer<typeof TemperatureReadingSchema>;

export const VibrationAxesSchema = z.object({
  x: z.number().nullable(),
  y: z.number().nullable(),
  z: z.number().nullable(),
});
export type VibrationAxes = z.infer<typeof VibrationAxesSchema>;

export const VibrationReadingSchema = z.object({
  capabilities: z.array(VibrationCapabilitySchema),
  quantity: VibrationQuantitySchema,
  unit: VibrationUnitSchema,
  rms: z.number().nullable(),
  peak: z.number().nullable().optional(),
  axes: VibrationAxesSchema.optional(),
  quality: SignalQualitySchema.optional().default('good'),
});
export type VibrationReading = z.infer<typeof VibrationReadingSchema>;

export const TelemetryNodeSchema = z.object({
  nodeId: z.string().min(1),
  slot: z.number().int().min(1).max(6),
  status: NodeStatusSchema,
  seq: z.number().int().nonnegative(),
  lastSeenTs: z.number().nonnegative(),
  fw: z.string().optional(),
  sampleRateHz: z.number().nonnegative().optional(),
  temperature: TemperatureReadingSchema,
  vibration: VibrationReadingSchema.optional(),
});
export type TelemetryNode = z.infer<typeof TelemetryNodeSchema>;

export const NodeThresholdsSchema = z.object({
  tempLowInfoC: z.number().default(40.0),
  tempHiC: z.number().default(75.0),
  tempHihiC: z.number().default(80.0),
  tempHysteresisC: z.number().min(0).default(1.0),
  alarmDelayMs: z.number().int().min(0).default(10000),
  vibHi: z.number().nullable().default(null),
  vibHihi: z.number().nullable().default(null),
  vibEnabled: z.boolean().default(false),
});
export type NodeThresholds = z.infer<typeof NodeThresholdsSchema>;

export const MotorPositionSchema = z.enum(['top', 'bot']);
export type MotorPosition = z.infer<typeof MotorPositionSchema>;

export const NodeConfigSchema = z.object({
  nodeId: z.string().min(1),
  slot: z.number().int().min(1).max(6),
  region: z.number().int().min(1).max(3).default(1),
  position: MotorPositionSchema.default('top'),
  label: z.string().min(1).max(40),
  usbPath: z.string(),
  expectedChipId: z.string().optional(),
  slotMismatch: z.boolean().optional().default(false),
  thresholds: NodeThresholdsSchema,
});
export type NodeConfig = z.infer<typeof NodeConfigSchema>;

export const ConfigAuditEntrySchema = z.object({
  id: z.string(),
  ts: z.number(),
  actor: z.string(),
  source: z.enum(['pc', 'kiosk', 'system']),
  summary: z.string(),
});
export type ConfigAuditEntry = z.infer<typeof ConfigAuditEntrySchema>;

export const SystemConfigSchema = z.object({
  staleTimeoutMs: z.number().int().min(1000).default(15000),
  displayAccelUnit: z.enum(['g', 'm/s2']).default('g'),
  retentionDays: z.number().int().min(1).default(30),
  nodes: z.array(NodeConfigSchema),
  auditLog: z.array(ConfigAuditEntrySchema).default([]),
});
export type SystemConfig = z.infer<typeof SystemConfigSchema>;

export const AlarmRecordSchema = z.object({
  id: z.string(),
  nodeId: z.string(),
  slot: z.number().int().min(1).max(6),
  channelLabel: z.string(),
  code: z.enum(['TEMP_HI', 'TEMP_HIHI', 'VIB_HI', 'VIB_HIHI', 'NODE_STALE', 'NODE_OFFLINE', 'SENSOR_FAULT', 'SLOT_MISMATCH']),
  severity: AlarmSeveritySchema,
  state: AlarmStateSchema,
  message: z.string(),
  startedAt: z.number(),
  ackedAt: z.number().nullable(),
  ackedBy: z.string().nullable(),
  clearedAt: z.number().nullable(),
  peakValue: z.number().nullable(),
  unit: z.string().nullable(),
});
export type AlarmRecord = z.infer<typeof AlarmRecordSchema>;

export const RecordingSessionSchema = z.object({
  id: z.string(),
  name: z.string(),
  startedAt: z.number(),
  endedAt: z.number().nullable(),
  clockSynced: z.boolean(),
  sampleCount: z.number().int().nonnegative(),
  active: z.boolean(),
});
export type RecordingSession = z.infer<typeof RecordingSessionSchema>;

export const ClockStateSchema = z.object({
  synced: z.boolean(),
  lastSyncedAt: z.number().nullable().optional(),
  source: z.enum(['rtc', 'pc', 'unsynced']).optional().default('unsynced'),
});
export type ClockState = z.infer<typeof ClockStateSchema>;

export const HubStatusSchema = z.object({
  connected: z.number().int().min(0).max(6),
  expected: z.number().int().min(1).max(6),
});
export type HubStatus = z.infer<typeof HubStatusSchema>;

/* ---------- Mensagens Pi -> Front ---------- */

export const SnapshotDataSchema = z.object({
  clock: ClockStateSchema,
  hub: HubStatusSchema,
  config: SystemConfigSchema,
  nodes: z.array(TelemetryNodeSchema),
  alarms: z.array(AlarmRecordSchema),
  sessions: z.array(RecordingSessionSchema).default([]),
});
export type SnapshotData = z.infer<typeof SnapshotDataSchema>;

export const TelemetryDataSchema = z.object({
  clock: ClockStateSchema,
  hub: HubStatusSchema,
  nodes: z.array(TelemetryNodeSchema),
});
export type TelemetryData = z.infer<typeof TelemetryDataSchema>;

export const WaveformDataSchema = z.object({
  nodeId: z.string(),
  slot: z.number().int().min(1).max(6),
  sampleRateHz: z.number().positive(),
  unit: VibrationUnitSchema,
  /** Amostras recentes do eixo principal ou vetorial */
  samples: z.array(z.number()),
  /** Espectro FFT opcional (calculado na Pi) */
  fftFreqHz: z.array(z.number()).optional(),
  fftMagnitude: z.array(z.number()).optional(),
});
export type WaveformData = z.infer<typeof WaveformDataSchema>;

export const AlarmEventDataSchema = z.object({
  alarm: AlarmRecordSchema,
});

export const NodeEventDataSchema = z.object({
  event: z.enum(['connected', 'disconnected', 'restarted', 'slot_mismatch']),
  nodeId: z.string(),
  slot: z.number().int().min(1).max(6),
  detail: z.string().optional(),
});

export const CmdResponseDataSchema = z.object({
  requestId: z.string(),
  ok: z.boolean(),
  error: z.string().optional(),
});

export const ServerMessageSchema = z.discriminatedUnion('type', [
  z.object({ v: z.literal(1), type: z.literal('snapshot'), ts: z.number(), data: SnapshotDataSchema }),
  z.object({ v: z.literal(1), type: z.literal('telemetry'), ts: z.number(), data: TelemetryDataSchema }),
  z.object({ v: z.literal(1), type: z.literal('waveform'), ts: z.number(), data: WaveformDataSchema }),
  z.object({ v: z.literal(1), type: z.literal('alarm'), ts: z.number(), data: AlarmEventDataSchema }),
  z.object({ v: z.literal(1), type: z.literal('node'), ts: z.number(), data: NodeEventDataSchema }),
  z.object({ v: z.literal(1), type: z.literal('config'), ts: z.number(), data: SystemConfigSchema }),
  z.object({ v: z.literal(1), type: z.literal('cmd_res'), ts: z.number(), data: CmdResponseDataSchema }),
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;

/* ---------- Comandos Front -> Pi ---------- */

export const ClientCommandSchema = z.object({
  v: z.literal(1),
  type: z.literal('cmd'),
  ts: z.number(),
  requestId: z.string(),
  data: z.discriminatedUnion('action', [
    z.object({
      action: z.literal('alarm.ack'),
      alarmId: z.string().optional(), // omitido = reconhecer todos
      actor: z.string(),
      source: z.enum(['pc', 'kiosk']),
    }),
    z.object({
      action: z.literal('config.set'),
      config: SystemConfigSchema,
      actor: z.string(),
    }),
    z.object({
      action: z.literal('clock.set'),
      epochMs: z.number(),
      actor: z.string(),
    }),
    z.object({
      action: z.literal('session.start'),
      name: z.string().min(1).max(80),
    }),
    z.object({
      action: z.literal('session.stop'),
    }),
    z.object({
      action: z.literal('subscribe'),
      nodeId: z.string().nullable(), // null = cancelar assinatura waveform
    }),
    z.object({
      action: z.literal('node.identify'),
      nodeId: z.string(),
    }),
  ]),
});
export type ClientCommand = z.infer<typeof ClientCommandSchema>;
