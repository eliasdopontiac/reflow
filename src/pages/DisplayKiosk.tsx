import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  CheckCheck,
  Clock,
  Moon,
  Sun,
  Thermometer,
  Usb,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type uPlot from 'uplot';
import { classifyThermalBand } from '@/core/alarms';
import { globalBufferPool } from '@/core/ringBuffer';
import { UPlotChart } from '@/components/charts/UPlotChart';
import { ConnectionBanner } from '@/components/ui/ConnectionBanner';
import { NodeStatusBadge, ThermalBandBadge } from '@/components/ui/StatusBadge';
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

const KIOSK_CARD_PEAK_WINDOW_MS = 5 * 60_000; // pico de 5 min no Bullet Chart
const KIOSK_DRAWER_WINDOW_MS = 10 * 60_000; // 10 min = 120 leituras de 5 s na gaveta

interface DisplayKioskProps {
  /** Quando embutido no DisplayPreview, não altera o tema global do documento */
  embeddedTheme?: 'light' | 'dark';
}

export function DisplayKiosk({ embeddedTheme }: DisplayKioskProps) {
  const nodes = useReflowStore((s) => s.nodes);
  const config = useReflowStore((s) => s.config);
  const alarms = useReflowStore((s) => s.alarms);
  const clock = useReflowStore((s) => s.clock);
  const hub = useReflowStore((s) => s.hub);
  const connectionStatus = useReflowStore((s) => s.connectionStatus);
  const lastMessageTs = useReflowStore((s) => s.lastMessageTs);
  const telemetryTick = useReflowStore((s) => s.telemetryTick);
  const storeTheme = useReflowStore((s) => s.theme);
  const setStoreTheme = useReflowStore((s) => s.setTheme);
  const ackAlarm = useReflowStore((s) => s.ackAlarm);

  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [showAlarmModal, setShowAlarmModal] = useState(false);

  const theme = embeddedTheme ?? storeTheme;
  const accelUnit = config?.displayAccelUnit ?? 'g';
  const piDown = connectionStatus !== 'connected';

  const activeAlarms = useMemo(
    () => alarms.filter((a) => a.state !== 'normal'),
    [alarms],
  );
  const unackedAlarms = useMemo(
    () => activeAlarms.filter((a) => a.state === 'active_unacked' || a.state === 'cleared_unacked'),
    [activeAlarms],
  );

  // Alarme mais severo por slot para estilizar cada card (ISA-18.2)
  const slotAlarmMap = useMemo(() => {
    const map = new Map<
      number,
      { severity: 'hihi' | 'comm' | 'fault' | 'hi'; unacked: boolean; count: number }
    >();
    const rank = (s: string) => (s === 'hihi' ? 0 : s === 'comm' ? 1 : s === 'fault' ? 2 : 3);
    for (const a of activeAlarms) {
      const cur = map.get(a.slot);
      const isUnacked = a.state === 'active_unacked' || a.state === 'cleared_unacked';
      if (!cur) {
        map.set(a.slot, { severity: a.severity, unacked: isUnacked, count: 1 });
      } else {
        const betterSev = rank(a.severity) < rank(cur.severity) ? a.severity : cur.severity;
        map.set(a.slot, {
          severity: betterSev,
          unacked: cur.unacked || isUnacked,
          count: cur.count + 1,
        });
      }
    }
    return map;
  }, [activeAlarms]);

  const selectedNode = selectedSlot !== null ? nodes.find((n) => n.slot === selectedSlot) : undefined;
  const selectedCfg = selectedSlot !== null ? config?.nodes.find((c) => c.slot === selectedSlot) : undefined;

  const selectedSeries = useMemo(() => {
    if (selectedSlot === null) return null;
    // Depende de telemetryTick para atualizar no ritmo do stream
    void telemetryTick;
    return globalBufferPool.get(selectedSlot).extractWindow(KIOSK_DRAWER_WINDOW_MS, lastMessageTs ?? undefined);
  }, [selectedSlot, telemetryTick, lastMessageTs]);

  const selectedStats = useMemo(() => {
    if (selectedSlot === null) return null;
    void telemetryTick;
    return globalBufferPool.get(selectedSlot).computeTempStats(KIOSK_DRAWER_WINDOW_MS, lastMessageTs ?? undefined);
  }, [selectedSlot, telemetryTick, lastMessageTs]);

  const uplotData: uPlot.AlignedData = useMemo(() => {
    if (!selectedSeries || selectedSeries.tsSec.length === 0) {
      return [[], []];
    }
    return [selectedSeries.tsSec, selectedSeries.temp];
  }, [selectedSeries]);

  const selectedSlotAlarms = useMemo(
    () => (selectedSlot ? activeAlarms.filter((a) => a.slot === selectedSlot) : []),
    [activeAlarms, selectedSlot],
  );

  return (
    <div
      data-theme={theme}
      className="relative flex h-full w-full flex-col overflow-hidden select-none"
      style={{ backgroundColor: 'var(--color-bg)', color: 'var(--color-text)' }}
    >
      {/* Barra superior compacta (~44 px) */}
      <header
        className="flex h-11 shrink-0 items-center justify-between gap-2 border-b px-3"
        style={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold"
            style={{ backgroundColor: 'var(--color-blue-700)', color: '#ffffff' }}
          >
            R
          </div>
          <span className="truncate text-sm font-semibold tracking-tight">Reflow IHM</span>

          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium font-telemetry"
            style={{
              backgroundColor:
                hub.connected < hub.expected ? 'var(--color-alarm-bg)' : 'var(--color-surface-2)',
              color:
                hub.connected < hub.expected ? 'var(--color-alarm)' : 'var(--color-text-muted)',
            }}
          >
            <Usb className="h-3.5 w-3.5" />
            USB {hub.connected}/{hub.expected}
          </span>

          <span
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
            style={{
              backgroundColor: piDown ? 'var(--color-alarm-bg)' : 'var(--color-surface-2)',
              color: piDown ? 'var(--color-alarm)' : 'var(--color-ok)',
            }}
          >
            {piDown ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
            <span>{piDown ? 'Pi Offline' : 'Pi OK'}</span>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!clock.synced && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
              style={{ backgroundColor: 'var(--color-warn-bg)', color: 'var(--color-warn)' }}
            >
              <Clock className="h-3 w-3" />
              Relógio não sinc.
            </span>
          )}

          <span className="font-telemetry text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
            {formatTimePtBR(lastMessageTs)}
          </span>

          {!embeddedTheme && (
            <button
              type="button"
              onClick={() => setStoreTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label="Alternar tema"
              className="flex h-8 w-8 items-center justify-center rounded-xl border active:scale-95"
              style={{
                backgroundColor: 'var(--color-surface-2)',
                borderColor: 'var(--color-border)',
                color: 'var(--color-text)',
              }}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          )}
        </div>
      </header>

      <ConnectionBanner compact />

      {/* Grid Principal: 3 Colunas (Regiões 1, 2, 3) × 2 Linhas (Motor TOP em cima, Motor BOT em baixo) */}
      <main className="grid flex-1 min-h-0 grid-cols-3 gap-2.5 p-2.5">
        {[1, 2, 3].map((regionNum) => {
          const regionNodes = (config?.nodes ?? []).filter((n) => n.region === regionNum);
          const topCfg = regionNodes.find((n) => n.position === 'top') ?? regionNodes[0];
          const botCfg = regionNodes.find((n) => n.position === 'bot') ?? regionNodes[1];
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
            <div key={regionNum} className="flex min-h-0 flex-col gap-1.5">
              {/* Cabeçalho compacto da Região */}
              <div
                className="flex shrink-0 items-center justify-between rounded-xl px-2.5 py-1 text-[11px]"
                style={{ backgroundColor: 'var(--color-surface-2)' }}
              >
                <span className="font-bold tracking-tight">Região 0{regionNum}</span>
                <span className="font-telemetry" style={{ color: 'var(--color-text-muted)' }}>
                  ΔT {deltaRegion !== null ? `${formatNumberPtBR(deltaRegion, 1)} °C` : '—'}
                </span>
              </div>

              {/* Par TOP (superior) + BOT (inferior) */}
              <div className="grid flex-1 min-h-0 grid-rows-2 gap-2">
                {pair.map((cfg) => {
                  const node = nodes.find((n) => n.slot === cfg.slot);
                  const status = node?.status ?? 'offline';
                  const quality = node?.temperature.quality ?? 'bad';
                  const tempVal = node?.temperature.value ?? null;
                  const band =
                    status === 'online' && quality !== 'bad'
                      ? classifyThermalBand(tempVal, cfg.thresholds)
                      : 'invalid';

                  const alarmInfo = slotAlarmMap.get(cfg.slot);
                  const isCritical =
                    alarmInfo?.severity === 'hihi' ||
                    alarmInfo?.severity === 'comm' ||
                    alarmInfo?.severity === 'fault';
                  const isWarn = alarmInfo?.severity === 'hi';
                  const dimmed = piDown || status !== 'online';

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

                  void telemetryTick;
                  const cardStats = globalBufferPool
                    .get(cfg.slot)
                    .computeTempStats(KIOSK_CARD_PEAK_WINDOW_MS, lastMessageTs ?? undefined);
                  const scaleMin = 20;
                  const scaleMax = cfg.thresholds.tempHihiC + 10;
                  const toPct = (v: number) =>
                    Math.max(0, Math.min(100, ((v - scaleMin) / (scaleMax - scaleMin)) * 100));

                  const pct = tempVal !== null ? toPct(tempVal) : 0;
                  const bandStartPct = toPct(cfg.thresholds.tempLowInfoC);
                  const bandEndPct = toPct(cfg.thresholds.tempHihiC);
                  const hiTickPct = toPct(cfg.thresholds.tempHiC);
                  const hihiTickPct = toPct(cfg.thresholds.tempHihiC);
                  const peakPct = cardStats.max !== null ? toPct(cardStats.max) : null;

                  const barColor =
                    band === 'hihi' || isCritical
                      ? 'var(--color-alarm)'
                      : band === 'hi' || isWarn || status === 'stale'
                        ? 'var(--color-warn)'
                        : band === 'below'
                          ? 'var(--color-info)'
                          : 'var(--color-text-muted)';

                  return (
                    <button
                      key={cfg.slot}
                      type="button"
                      onClick={() => setSelectedSlot(cfg.slot)}
                      className={cn(
                        'relative flex flex-col justify-between rounded-[18px] border p-2.5 text-left transition-transform active:scale-[0.98]',
                        alarmInfo?.unacked && isCritical && 'alarm-blink-critical',
                        alarmInfo?.unacked && isWarn && 'alarm-blink-warn',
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
                        borderWidth: alarmInfo ? 2 : 1,
                      }}
                    >
                      {/* Topo: TOP/BOT + slot + status */}
                      <div className="flex items-center justify-between gap-1.5 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="font-telemetry rounded px-1.5 py-0.5 text-[10px] font-bold leading-none uppercase"
                            style={{
                              backgroundColor: 'var(--color-surface-2)',
                              color: 'var(--color-text)',
                            }}
                          >
                            {cfg.position === 'top' ? 'TOP' : 'BOT'}
                          </span>
                          <span
                            className="font-telemetry text-[10px] truncate"
                            style={{ color: 'var(--color-text-muted)' }}
                          >
                            Motor {cfg.position.toUpperCase()}
                          </span>
                        </div>
                        <NodeStatusBadge status={status} quality={quality} compact />
                      </div>

                      {/* Valor principal de temperatura */}
                      <div className={cn('my-auto py-0.5', dimmed && 'opacity-45')}>
                        <div className="flex items-baseline justify-between gap-1.5 min-w-0">
                          <span className="font-telemetry text-2xl lg:text-3xl font-bold tracking-tight leading-none truncate">
                            {formatTemp(tempVal)}
                          </span>
                          <ThermalBandBadge band={band} compact />
                        </div>

                        {/* Bullet Chart térmico */}
                        <div
                          className="relative mt-1.5 h-2 w-full overflow-hidden rounded-full"
                          style={{ backgroundColor: 'var(--color-surface-2)' }}
                        >
                          <div
                            className="absolute top-0 bottom-0"
                            style={{
                              left: `${bandStartPct}%`,
                              width: `${Math.max(0, bandEndPct - bandStartPct)}%`,
                              backgroundColor: 'var(--color-band-bg)',
                            }}
                          />
                          <div
                            className="relative h-full rounded-full"
                            style={{ width: `${pct}%`, backgroundColor: barColor }}
                          />
                          {peakPct !== null && (
                            <div
                              className="absolute top-0 bottom-0 w-0.5 opacity-80"
                              style={{ left: `${peakPct}%`, backgroundColor: 'var(--color-text)' }}
                            />
                          )}
                          <div
                            className="absolute top-0 bottom-0 w-0.5"
                            style={{ left: `${hiTickPct}%`, backgroundColor: 'var(--color-warn)' }}
                          />
                          <div
                            className="absolute top-0 bottom-0 w-0.5"
                            style={{ left: `${hihiTickPct}%`, backgroundColor: 'var(--color-alarm)' }}
                          />
                        </div>
                      </div>

                      {/* Rodapé: Vibração RMS */}
                      <div
                        className={cn(
                          'flex items-center justify-between text-[11px] pt-1 border-t',
                          dimmed && 'opacity-45',
                        )}
                        style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
                      >
                        <span className="inline-flex items-center gap-1">
                          <Activity className="h-3 w-3" />
                          Vib RMS
                        </span>
                        <span
                          className="font-telemetry font-semibold"
                          style={{ color: 'var(--color-text)' }}
                        >
                          {vib ? formatVibration(vibVal, vibUnit, 2) : 'Indisponível'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </main>

      {/* Faixa fixa inferior de alarmes não reconhecidos (ISA-18.2) */}
      {unackedAlarms.length > 0 && (
        <div
          className="flex shrink-0 items-center justify-between gap-2 border-t px-3 py-2"
          style={{
            backgroundColor: 'var(--color-alarm-bg)',
            borderColor: 'var(--color-alarm)',
            color: 'var(--color-alarm)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertOctagon className="h-5 w-5 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold">
                {unackedAlarms.length}{' '}
                {unackedAlarms.length === 1 ? 'alarme não reconhecido' : 'alarmes não reconhecidos'}
              </div>
              <div className="truncate text-xs opacity-90">{unackedAlarms[0].message}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowAlarmModal(true)}
              className="min-h-[40px] rounded-xl border px-3 text-xs font-semibold active:scale-95"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-alarm)',
                color: 'var(--color-alarm)',
              }}
            >
              Ver ({unackedAlarms.length})
            </button>
            <button
              type="button"
              onClick={() => void ackAlarm(undefined, 'kiosk', 'Operador')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold text-white active:scale-95"
              style={{ backgroundColor: 'var(--color-alarm)' }}
            >
              <CheckCheck className="h-4 w-4" />
              Reconhecer todos
            </button>
          </div>
        </div>
      )}

      {/* Gaveta de Detalhe Touch do Canal */}
      <AnimatePresence>
        {selectedSlot !== null && selectedCfg && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="absolute inset-0 z-20 flex flex-col overflow-hidden"
            style={{ backgroundColor: 'var(--color-bg)' }}
          >
            {/* Cabeçalho da gaveta */}
            <div
              className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2"
              style={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
            >
              <button
                type="button"
                onClick={() => setSelectedSlot(null)}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl border px-4 text-sm font-semibold active:scale-95"
                style={{
                  backgroundColor: 'var(--color-surface-2)',
                  borderColor: 'var(--color-border)',
                }}
              >
                <ArrowLeft className="h-5 w-5" />
                Voltar
              </button>

              <div className="min-w-0 text-center">
                <div className="truncate text-sm font-bold">
                  CH{selectedCfg.slot} — {selectedCfg.label}
                </div>
                <div className="font-telemetry text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                  {selectedCfg.nodeId} · {selectedCfg.usbPath}
                </div>
              </div>

              <NodeStatusBadge
                status={selectedNode?.status ?? 'offline'}
                quality={selectedNode?.temperature.quality}
              />
            </div>

            {/* Corpo da gaveta */}
            <div className="flex flex-1 min-h-0 flex-col gap-2.5 p-3">
              {/* Métricas rápidas */}
              <div className="grid grid-cols-4 gap-2 shrink-0">
                <div className="surface-card p-2.5">
                  <div className="flex items-center gap-1 text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                    <Thermometer className="h-3.5 w-3.5" /> Atual
                  </div>
                  <div className="font-telemetry text-xl font-bold mt-0.5">
                    {formatTemp(selectedNode?.temperature.value)}
                  </div>
                </div>
                <div className="surface-card p-2.5">
                  <div className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                    Mín / Máx (10 min)
                  </div>
                  <div className="font-telemetry text-sm font-semibold mt-1">
                    {formatNumberPtBR(selectedStats?.min, 1)} / {formatNumberPtBR(selectedStats?.max, 1)} °C
                  </div>
                </div>
                <div className="surface-card p-2.5">
                  <div className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                    Taxa térmica
                  </div>
                  <div className="font-telemetry text-sm font-semibold mt-1">
                    {formatRateCPerMin(selectedStats?.ratePerMin)}
                  </div>
                </div>
                <div className="surface-card p-2.5 min-w-0">
                  <div className="text-[11px] truncate" style={{ color: 'var(--color-text-muted)' }}>
                    Vibração X / Y / Z
                  </div>
                  <div className="font-telemetry text-xs font-semibold mt-1.5 truncate">
                    {selectedNode?.vibration?.axes
                      ? `${formatNumberPtBR(selectedNode.vibration.axes.x, 2)} · ${formatNumberPtBR(selectedNode.vibration.axes.y, 2)} · ${formatNumberPtBR(selectedNode.vibration.axes.z, 2)} ${selectedNode.vibration.unit === 'm/s2' ? 'm/s²' : selectedNode.vibration.unit}`
                      : selectedNode?.vibration
                        ? formatVibration(selectedNode.vibration.rms, selectedNode.vibration.unit)
                        : 'Indisponível'}
                  </div>
                </div>
              </div>

              {/* Gráfico 10 min uPlot (leituras a cada 5 s com pontos discretos) */}
              <div className="surface-card flex flex-1 min-h-0 flex-col p-2.5">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold">Temperatura — Últimos 10 minutos (5 s)</span>
                  <span className="font-telemetry text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                    Faixa {formatNumberPtBR(selectedCfg.thresholds.tempLowInfoC, 0)}–
                    {formatNumberPtBR(selectedCfg.thresholds.tempHihiC, 0)} °C · HI{' '}
                    {formatNumberPtBR(selectedCfg.thresholds.tempHiC, 0)} °C
                  </span>
                </div>
                <div className="flex-1 min-h-0">
                  <UPlotChart
                    data={uplotData}
                    series={[
                      {
                        label: selectedCfg.label,
                        stroke:
                          selectedNode?.status === 'offline' ||
                          (selectedNode?.temperature.value ?? 0) > selectedCfg.thresholds.tempHihiC
                            ? theme === 'dark' ? '#FF5A5F' : '#D0242B'
                            : (selectedNode?.temperature.value ?? 0) >= selectedCfg.thresholds.tempHiC
                              ? theme === 'dark' ? '#FFB23F' : '#A66300'
                              : (selectedNode?.temperature.value ?? 50) < selectedCfg.thresholds.tempLowInfoC
                                ? theme === 'dark' ? '#4CC3EC' : '#0B7FA8'
                                : theme === 'dark' ? '#7B93FF' : '#1428A0',
                        width: 2.2,
                      },
                    ]}
                    height={160}
                    yRange={[20, 100]}
                    yUnit="°C"
                    theme={theme}
                    showPoints
                    thermalGuide={{
                      lowInfoC: selectedCfg.thresholds.tempLowInfoC,
                      hiC: selectedCfg.thresholds.tempHiC,
                      hihiC: selectedCfg.thresholds.tempHihiC,
                    }}
                    revision={telemetryTick}
                    minRedrawMs={100}
                  />
                </div>
              </div>

              {/* Barra inferior de troca rápida R1..R3 TOP/BOT + Reconhecer */}
              <div className="flex shrink-0 items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {(config?.nodes ?? []).map((n) => (
                    <button
                      key={n.slot}
                      type="button"
                      onClick={() => setSelectedSlot(n.slot)}
                      className="min-h-[48px] px-2.5 rounded-2xl border font-telemetry text-xs font-bold active:scale-95"
                      style={{
                        backgroundColor:
                          selectedSlot === n.slot ? 'var(--color-accent)' : 'var(--color-surface)',
                        borderColor:
                          selectedSlot === n.slot ? 'var(--color-accent)' : 'var(--color-border)',
                        color:
                          selectedSlot === n.slot ? 'var(--color-accent-on)' : 'var(--color-text)',
                      }}
                    >
                      R{n.region} {n.position.toUpperCase()}
                    </button>
                  ))}
                </div>

                {selectedSlotAlarms.some(
                  (a) => a.state === 'active_unacked' || a.state === 'cleared_unacked',
                ) && (
                  <button
                    type="button"
                    onClick={() => {
                      for (const a of selectedSlotAlarms) {
                        if (a.state === 'active_unacked' || a.state === 'cleared_unacked') {
                          void ackAlarm(a.id, 'kiosk', 'Operador');
                        }
                      }
                    }}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl px-4 text-sm font-semibold text-white active:scale-95"
                    style={{ backgroundColor: 'var(--color-alarm)' }}
                  >
                    <CheckCheck className="h-5 w-5" />
                    Reconhecer alarme
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal rápido de lista de alarmes no Display 7" */}
      <AnimatePresence>
        {showAlarmModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="absolute inset-0 z-30 flex items-center justify-center p-4"
            style={{ backgroundColor: 'rgba(0,0,0,0.65)' }}
          >
            <div className="surface-card flex max-h-full w-full max-w-lg flex-col overflow-hidden p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 font-bold">
                  <AlertTriangle className="h-5 w-5" style={{ color: 'var(--color-alarm)' }} />
                  Alarmes ativos ({activeAlarms.length})
                </div>
                <button
                  type="button"
                  onClick={() => setShowAlarmModal(false)}
                  className="min-h-[44px] rounded-xl border px-4 text-sm font-semibold"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  Fechar
                </button>
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto">
                {activeAlarms.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border p-3"
                    style={{
                      backgroundColor: 'var(--color-surface-2)',
                      borderColor: 'var(--color-border)',
                    }}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold">{a.message}</div>
                      <div className="font-telemetry text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                        Início: {formatTimePtBR(a.startedAt)} · Pico:{' '}
                        {a.peakValue !== null ? `${formatNumberPtBR(a.peakValue, 1)} ${a.unit ?? ''}` : '—'}
                      </div>
                    </div>
                    {(a.state === 'active_unacked' || a.state === 'cleared_unacked') && (
                      <button
                        type="button"
                        onClick={() => void ackAlarm(a.id, 'kiosk', 'Operador')}
                        className="min-h-[44px] shrink-0 rounded-xl px-3 text-xs font-semibold text-white"
                        style={{ backgroundColor: 'var(--color-accent)' }}
                      >
                        Reconhecer
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
