import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  CheckCheck,
  TrendingUp,
  Thermometer,
  Usb,
} from 'lucide-react';
import { classifyThermalBand } from '@/core/alarms';
import { globalBufferPool } from '@/core/ringBuffer';
import { Sparkline } from '@/components/charts/Sparkline';
import { AlarmStateBadge, NodeStatusBadge, ThermalBandBadge } from '@/components/ui/StatusBadge';
import { cn } from '@/lib/cn';
import {
  convertAccelerationUnit,
  formatNumberPtBR,
  formatRateCPerMin,
  formatTemp,
  formatTimePtBR,
  formatVibration,
} from '@/lib/format';
import { useReflowStore } from '@/store/useReflowStore';

const CARD_WINDOW_MS = 5 * 60_000; // 5 minutos = 60 leituras de 5 s

function getConditionColor(
  status: string,
  band: string,
  hasCriticalAlarm: boolean,
  hasWarnAlarm: boolean,
): string {
  if (hasCriticalAlarm || status === 'offline' || band === 'hihi' || band === 'invalid') {
    return 'var(--color-alarm)';
  }
  if (hasWarnAlarm || status === 'stale' || band === 'hi') {
    return 'var(--color-warn)';
  }
  if (band === 'below') {
    return 'var(--color-info)';
  }
  // Operação nominal (ISA-101): neutro técnico discreto, sem cor diferente por card
  return 'var(--color-text-muted)';
}

export function OverviewPage() {
  const nodes = useReflowStore((s) => s.nodes);
  const config = useReflowStore((s) => s.config);
  const alarms = useReflowStore((s) => s.alarms);
  const hub = useReflowStore((s) => s.hub);
  const connectionStatus = useReflowStore((s) => s.connectionStatus);
  const telemetryTick = useReflowStore((s) => s.telemetryTick);
  const lastMessageTs = useReflowStore((s) => s.lastMessageTs);
  const ackAlarm = useReflowStore((s) => s.ackAlarm);

  const accelUnit = config?.displayAccelUnit ?? 'g';
  const piDown = connectionStatus !== 'connected';

  const activeAlarms = useMemo(
    () => alarms.filter((a) => a.state !== 'normal'),
    [alarms],
  );

  // KPIs globais de engenharia
  const kpis = useMemo(() => {
    const validTemps: number[] = [];
    const validVibs: number[] = [];
    let maxTempSlot: number | null = null;
    let maxTempVal = -Infinity;

    for (const n of nodes) {
      if (n.status === 'online' && n.temperature.quality !== 'bad' && n.temperature.value !== null) {
        validTemps.push(n.temperature.value);
        if (n.temperature.value > maxTempVal) {
          maxTempVal = n.temperature.value;
          maxTempSlot = n.slot;
        }
      }
      if (n.status === 'online' && n.vibration?.rms !== null && n.vibration?.rms !== undefined) {
        let v = n.vibration.rms;
        if (n.vibration.quantity === 'acceleration' && (n.vibration.unit === 'g' || n.vibration.unit === 'm/s2')) {
          v = convertAccelerationUnit(v, n.vibration.unit, accelUnit);
        }
        validVibs.push(v);
      }
    }

    const avgTemp =
      validTemps.length > 0 ? validTemps.reduce((a, b) => a + b, 0) / validTemps.length : null;
    const minTemp = validTemps.length > 0 ? Math.min(...validTemps) : null;
    const maxTemp = validTemps.length > 0 ? Math.max(...validTemps) : null;
    const deltaT = minTemp !== null && maxTemp !== null ? maxTemp - minTemp : null;
    const maxVib = validVibs.length > 0 ? Math.max(...validVibs) : null;

    return { avgTemp, maxTemp, maxTempSlot, deltaT, maxVib };
  }, [nodes, accelUnit]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Visão Geral</h1>
          <p className="text-sm mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
            3 regiões × par Motor TOP / BOT (6 ESP32 · leitura 5 s) · Faixa nominal 40,0 – 80,0 °C
          </p>
        </div>
        <Link
          to="/telemetria"
          className="inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-semibold"
          style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-accent-on)' }}
        >
          Abrir Telemetria Avançada
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* KPIs Globais (Bento 4 colunas) */}
      <section className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4', piDown && 'opacity-55')}>
        <div className="surface-card p-5">
          <div className="flex items-center justify-between text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
            <span>Temperatura Máxima</span>
            <Thermometer className="h-4 w-4" style={{ color: 'var(--color-accent)' }} />
          </div>
          <div className="font-telemetry text-3xl font-bold mt-2">
            {formatTemp(kpis.maxTemp)}
          </div>
          <div className="mt-1.5 flex items-center justify-between text-xs" style={{ color: 'var(--color-text-muted)' }}>
            <span>Média: {formatTemp(kpis.avgTemp)}</span>
            {kpis.maxTempSlot && <span className="font-telemetry font-semibold">CH{kpis.maxTempSlot}</span>}
          </div>
        </div>

        <div className="surface-card p-5">
          <div className="flex items-center justify-between text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
            <span>Dispersão Térmica (ΔT)</span>
            <TrendingUp className="h-4 w-4" style={{ color: 'var(--color-accent)' }} />
          </div>
          <div className="font-telemetry text-3xl font-bold mt-2">
            {kpis.deltaT !== null ? `${formatNumberPtBR(kpis.deltaT, 1)} °C` : '—'}
          </div>
          <div className="mt-1.5 text-xs" style={{ color: 'var(--color-text-muted)' }}>
            Diferença máx − mín entre os 6 canais
          </div>
        </div>

        <div className="surface-card p-5">
          <div className="flex items-center justify-between text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
            <span>Vibração Máxima (RMS)</span>
            <Activity className="h-4 w-4" style={{ color: 'var(--color-accent)' }} />
          </div>
          <div className="font-telemetry text-3xl font-bold mt-2">
            {formatVibration(kpis.maxVib, accelUnit, 2)}
          </div>
          <div className="mt-1.5 text-xs" style={{ color: 'var(--color-text-muted)' }}>
            Limites de vibração configuráveis
          </div>
        </div>

        <div className="surface-card p-5">
          <div className="flex items-center justify-between text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
            <span>Saúde do Hub USB</span>
            <Usb className="h-4 w-4" style={{ color: hub.connected < hub.expected ? 'var(--color-alarm)' : 'var(--color-ok)' }} />
          </div>
          <div className="font-telemetry text-3xl font-bold mt-2">
            {hub.connected} / {hub.expected}
          </div>
          <div className="mt-1.5 text-xs" style={{ color: 'var(--color-text-muted)' }}>
            {activeAlarms.length === 0
              ? 'Nenhum alarme ativo'
              : `${activeAlarms.length} alarme(s) requerem atenção`}
          </div>
        </div>
      </section>

      {/* 3 Colunas de Região (Região 01, 02, 03) — cada uma com par Motor TOP (cima) e Motor BOT (baixo) */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        {[1, 2, 3].map((regionNum) => {
          const regionCfgs = (config?.nodes ?? []).filter((c) => c.region === regionNum);
          const topCfg = regionCfgs.find((c) => c.position === 'top') ?? regionCfgs[0];
          const botCfg = regionCfgs.find((c) => c.position === 'bot') ?? regionCfgs[1];
          const pair = [topCfg, botCfg].filter((c): c is NonNullable<typeof c> => Boolean(c));

          const topNode = topCfg ? nodes.find((n) => n.slot === topCfg.slot) : undefined;
          const botNode = botCfg ? nodes.find((n) => n.slot === botCfg.slot) : undefined;
          const topT =
            topNode?.status === 'online' && topNode.temperature.quality !== 'bad'
              ? topNode.temperature.value
              : null;
          const botT =
            botNode?.status === 'online' && botNode.temperature.quality !== 'bad'
              ? botNode.temperature.value
              : null;
          const deltaRegion = topT !== null && botT !== null ? Math.abs(topT - botT) : null;

          return (
            <div
              key={regionNum}
              className="flex flex-col gap-3 rounded-[24px] border p-3.5"
              style={{
                backgroundColor: 'var(--color-surface-2)',
                borderColor: 'var(--color-border)',
              }}
            >
              {/* Cabeçalho da Região */}
              <div className="flex items-center justify-between px-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold tracking-tight">Região 0{regionNum}</span>
                  <span
                    className="rounded-lg px-2 py-0.5 text-[11px] font-medium"
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      color: 'var(--color-text-muted)',
                    }}
                  >
                    TOP + BOT
                  </span>
                </div>
                <span className="font-telemetry text-xs font-semibold" style={{ color: 'var(--color-text-muted)' }}>
                  ΔT {deltaRegion !== null ? `${formatNumberPtBR(deltaRegion, 1)} °C` : '—'}
                </span>
              </div>

              {/* Cards Motor TOP e Motor BOT */}
              {pair.map((cfg) => {
                const node = nodes.find((n) => n.slot === cfg.slot);
                const status = node?.status ?? 'offline';
                const quality = node?.temperature.quality ?? 'bad';
                const tempVal = node?.temperature.value ?? null;
                const band =
                  status === 'online' && quality !== 'bad'
                    ? classifyThermalBand(tempVal, cfg.thresholds)
                    : 'invalid';

                void telemetryTick;
                const series = globalBufferPool
                  .get(cfg.slot)
                  .extractWindow(CARD_WINDOW_MS, lastMessageTs ?? undefined);
                const stats = globalBufferPool
                  .get(cfg.slot)
                  .computeTempStats(CARD_WINDOW_MS, lastMessageTs ?? undefined);

                const slotAlarms = activeAlarms.filter((a) => a.slot === cfg.slot);
                const hasUnacked = slotAlarms.some(
                  (a) => a.state === 'active_unacked' || a.state === 'cleared_unacked',
                );
                const isCritical = slotAlarms.some(
                  (a) => a.severity === 'hihi' || a.severity === 'comm' || a.severity === 'fault',
                );
                const isWarn = !isCritical && slotAlarms.some((a) => a.severity === 'hi');
                const dimmed = piDown || status !== 'online';
                const conditionColor = getConditionColor(status, band, isCritical, isWarn);

                const vib = node?.vibration;
                let vibVal: number | null = vib?.rms ?? null;
                let vibUnit: 'g' | 'm/s2' | 'mm/s' = vib?.unit ?? 'g';
                if (
                  vib &&
                  vibVal !== null &&
                  vib.quantity === 'acceleration' &&
                  (vib.unit === 'g' || vib.unit === 'm/s2')
                ) {
                  vibVal = convertAccelerationUnit(vibVal, vib.unit, accelUnit);
                  vibUnit = accelUnit;
                }

                return (
                  <div
                    key={cfg.slot}
                    className={cn(
                      'surface-card flex flex-col justify-between p-4 transition-colors',
                      hasUnacked && isCritical && 'alarm-blink-critical',
                      hasUnacked && isWarn && 'alarm-blink-warn',
                    )}
                    style={{
                      backgroundColor: isCritical
                        ? 'var(--color-alarm-bg)'
                        : isWarn
                          ? 'var(--color-warn-bg)'
                          : 'var(--color-surface)',
                      borderColor: isCritical
                        ? 'var(--color-alarm)'
                        : isWarn
                          ? 'var(--color-warn)'
                          : 'var(--color-border)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="font-telemetry rounded-md px-2 py-0.5 text-[11px] font-bold uppercase"
                            style={{
                              backgroundColor: 'var(--color-surface-2)',
                              color: 'var(--color-text)',
                            }}
                          >
                            Motor {cfg.position.toUpperCase()}
                          </span>
                          <span
                            className="font-telemetry text-[11px]"
                            style={{ color: 'var(--color-text-muted)' }}
                          >
                            CH{cfg.slot} · {cfg.usbPath}
                          </span>
                        </div>
                      </div>
                      <NodeStatusBadge status={status} quality={quality} compact />
                    </div>

                    <div
                      className={cn(
                        'mt-3 flex items-baseline justify-between gap-2',
                        dimmed && 'opacity-45',
                      )}
                    >
                      <div>
                        <div className="font-telemetry text-3xl font-bold tracking-tight">
                          {formatTemp(tempVal)}
                        </div>
                        <div
                          className="font-telemetry text-[11px] mt-0.5"
                          style={{ color: 'var(--color-text-muted)' }}
                        >
                          {formatRateCPerMin(stats.ratePerMin)} · Mín {formatNumberPtBR(stats.min, 1)} / Máx{' '}
                          {formatNumberPtBR(stats.max, 1)}
                        </div>
                      </div>
                      <ThermalBandBadge band={band} />
                    </div>

                    <div className={cn('mt-3', dimmed && 'opacity-45')}>
                      <Sparkline
                        values={series.temp}
                        color={conditionColor}
                        bandLow={cfg.thresholds.tempLowInfoC}
                        hiLimit={cfg.thresholds.tempHiC}
                        hihiLimit={cfg.thresholds.tempHihiC}
                        windowLabel="5 min · 5 s"
                      />
                    </div>

                    <div
                      className={cn(
                        'mt-2.5 flex items-center justify-between border-t pt-2.5 text-xs',
                        dimmed && 'opacity-45',
                      )}
                      style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Activity className="h-3.5 w-3.5" />
                        Vibração RMS
                      </span>
                      <span
                        className="font-telemetry font-semibold"
                        style={{ color: 'var(--color-text)' }}
                      >
                        {vib ? formatVibration(vibVal, vibUnit, 2) : 'Indisponível'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </section>

      {/* Linha inferior: Comparativo Hachurado (inspiração v62) + Alarmes Ativos */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Gráfico comparativo hachurado dos 6 canais */}
        <div className="surface-card p-5 xl:col-span-7">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold">Perfil Térmico Comparativo (6 Canais)</h3>
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Referência rápida em relação aos limites HI (75 °C) e HIHI (80 °C)
              </p>
            </div>
            <span className="font-telemetry text-xs" style={{ color: 'var(--color-text-muted)' }}>
              Escala 0 – 100 °C
            </span>
          </div>

          <div className="space-y-3">
            {(config?.nodes ?? []).map((cfg) => {
              const node = nodes.find((n) => n.slot === cfg.slot);
              const status = node?.status ?? 'offline';
              const val = status === 'online' && node?.temperature.quality !== 'bad' ? node?.temperature.value ?? null : null;
              const band = val !== null ? classifyThermalBand(val, cfg.thresholds) : 'invalid';
              const pct = val !== null ? Math.max(0, Math.min(100, val)) : 0;
              const barColor =
                band === 'hihi' || status === 'offline'
                  ? 'var(--color-alarm)'
                  : band === 'hi' || status === 'stale'
                    ? 'var(--color-warn)'
                    : band === 'below'
                      ? 'var(--color-info)'
                      : 'var(--color-text-muted)';

              return (
                <div key={cfg.slot} className="grid grid-cols-[120px_1fr_68px] items-center gap-3 text-xs">
                  <span className="truncate font-medium">
                    CH{cfg.slot} · {cfg.label}
                  </span>
                  <div
                    className="relative h-5 w-full overflow-hidden rounded-lg"
                    style={{ backgroundColor: 'var(--color-surface-2)' }}
                  >
                    <svg className="h-full w-full" preserveAspectRatio="none">
                      <defs>
                        <pattern
                          id={`hatch-${cfg.slot}`}
                          width="8"
                          height="8"
                          patternTransform="rotate(45 0 0)"
                          patternUnits="userSpaceOnUse"
                        >
                          <rect width="8" height="8" fill={barColor} fillOpacity="0.22" />
                          <line x1="0" y1="0" x2="0" y2="8" stroke={barColor} strokeWidth="2.5" strokeOpacity="0.65" />
                        </pattern>
                      </defs>
                      <rect
                        x="0"
                        y="0"
                        width={`${pct}%`}
                        height="100%"
                        fill={`url(#hatch-${cfg.slot})`}
                        rx="6"
                      />
                    </svg>
                    {/* Marcadores HI e HIHI */}
                    <div
                      className="absolute top-0 bottom-0 w-px"
                      style={{ left: `${cfg.thresholds.tempHiC}%`, backgroundColor: 'var(--color-warn)' }}
                    />
                    <div
                      className="absolute top-0 bottom-0 w-0.5"
                      style={{ left: `${cfg.thresholds.tempHihiC}%`, backgroundColor: 'var(--color-alarm)' }}
                    />
                  </div>
                  <span className="font-telemetry text-right font-semibold">{formatTemp(val)}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Painel de Alarmes Ativos */}
        <div className="surface-card flex flex-col p-5 xl:col-span-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <AlertOctagon
                className="h-4 w-4"
                style={{ color: activeAlarms.length > 0 ? 'var(--color-alarm)' : 'var(--color-text-muted)' }}
              />
              <h3 className="text-sm font-bold">Alarmes Ativos ({activeAlarms.length})</h3>
            </div>
            {activeAlarms.some((a) => a.state === 'active_unacked' || a.state === 'cleared_unacked') && (
              <button
                type="button"
                onClick={() => void ackAlarm(undefined, 'pc', 'Operador')}
                className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-semibold text-white"
                style={{ backgroundColor: 'var(--color-alarm)' }}
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Reconhecer todos
              </button>
            )}
          </div>

          {activeAlarms.length === 0 ? (
            <div
              className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed p-6 text-center text-xs"
              style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
            >
              Nenhum alarme ativo no momento. Operação nominal.
            </div>
          ) : (
            <div className="space-y-2 overflow-y-auto max-h-64">
              {activeAlarms.slice(0, 6).map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border p-3"
                  style={{
                    backgroundColor: 'var(--color-surface-2)',
                    borderColor: 'var(--color-border)',
                  }}
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold">{a.message}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <AlarmStateBadge state={a.state} />
                      <span className="font-telemetry text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                        {formatTimePtBR(a.startedAt)}
                      </span>
                    </div>
                  </div>
                  {(a.state === 'active_unacked' || a.state === 'cleared_unacked') && (
                    <button
                      type="button"
                      onClick={() => void ackAlarm(a.id, 'pc', 'Operador')}
                      className="shrink-0 rounded-xl px-2.5 py-1.5 text-xs font-semibold"
                      style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-accent-on)' }}
                    >
                      Reconhecer
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <Link
            to="/alarmes"
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold"
            style={{ color: 'var(--color-accent)' }}
          >
            Ver histórico completo de alarmes
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>
    </div>
  );
}
