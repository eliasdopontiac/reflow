import { useEffect, useMemo, useState } from 'react';
import { Activity, Radio, Thermometer, Waves } from 'lucide-react';
import type uPlot from 'uplot';
import { globalBufferPool } from '@/core/ringBuffer';
import { UPlotChart, type ChartSeriesDef } from '@/components/charts/UPlotChart';
import {
  convertAccelerationUnit,
  formatRateCPerMin,
  formatTemp,
  formatVibration,
  getChannelColor,
} from '@/lib/format';
import { useReflowStore } from '@/store/useReflowStore';

const WINDOWS = [
  { label: '5 min', ms: 300_000 },
  { label: '15 min', ms: 900_000 },
  { label: '1 h', ms: 3_600_000 },
] as const;

export function TelemetryPage() {
  const nodes = useReflowStore((s) => s.nodes);
  const config = useReflowStore((s) => s.config);
  const theme = useReflowStore((s) => s.theme);
  const telemetryTick = useReflowStore((s) => s.telemetryTick);
  const lastMessageTs = useReflowStore((s) => s.lastMessageTs);
  const waveform = useReflowStore((s) => s.waveform);
  const subscribeWaveform = useReflowStore((s) => s.subscribeWaveform);

  const [selectedSlots, setSelectedSlots] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [windowMs, setWindowMs] = useState<number>(300_000);
  const [autoZoomTemp, setAutoZoomTemp] = useState(false);
  const [focusSlot, setFocusSlot] = useState<number>(1);
  const [waveActive, setWaveActive] = useState(true);

  const accelUnit = config?.displayAccelUnit ?? 'g';
  const focusCfg = config?.nodes.find((n) => n.slot === focusSlot);
  const focusNode = nodes.find((n) => n.slot === focusSlot);

  // Assina waveform/FFT sob demanda apenas para o canal focado enquanto ativo
  useEffect(() => {
    if (!waveActive || !focusCfg) {
      void subscribeWaveform(null);
      return;
    }
    void subscribeWaveform(focusCfg.nodeId);
    return () => {
      void subscribeWaveform(null);
    };
  }, [waveActive, focusCfg?.nodeId, subscribeWaveform]);

  const toggleSlot = (slot: number) => {
    setSelectedSlots((prev) => {
      if (prev.includes(slot)) {
        return prev.length === 1 ? prev : prev.filter((s) => s !== slot);
      }
      return [...prev, slot].sort((a, b) => a - b);
    });
  };

  // Monta séries alinhadas para uPlot (usando o eixo de tempo do primeiro canal selecionado)
  const { tempData, tempSeries, vibData, vibSeries } = useMemo(() => {
    void telemetryTick;
    if (selectedSlots.length === 0) {
      return {
        tempData: [[]] as uPlot.AlignedData,
        tempSeries: [] as ChartSeriesDef[],
        vibData: [[]] as uPlot.AlignedData,
        vibSeries: [] as ChartSeriesDef[],
      };
    }

    const extracted = selectedSlots.map((slot) => ({
      slot,
      series: globalBufferPool.get(slot).extractWindow(windowMs, lastMessageTs ?? undefined),
    }));

    // Base temporal: canal com maior número de pontos na janela
    const base = extracted.reduce((best, cur) =>
      cur.series.tsSec.length > best.series.tsSec.length ? cur : best,
    );
    const baseLen = base.series.tsSec.length;

    const tCols: (Float64Array | number[])[] = [base.series.tsSec];
    const vCols: (Float64Array | number[])[] = [base.series.tsSec];
    const tDefs: ChartSeriesDef[] = [];
    const vDefs: ChartSeriesDef[] = [];

    for (const item of extracted) {
      const cfg = config?.nodes.find((n) => n.slot === item.slot);
      const node = nodes.find((n) => n.slot === item.slot);
      const color = getChannelColor(item.slot, theme);
      const label = cfg ? `CH${item.slot} ${cfg.label}` : `CH${item.slot}`;

      // Alinha tamanho ao baseLen (alinhamento pela cauda mais recente)
      const align = (arr: Float64Array, scale = 1): Float64Array => {
        if (arr.length === baseLen && scale === 1) return arr;
        const out = new Float64Array(baseLen);
        out.fill(Number.NaN);
        const offset = baseLen - arr.length;
        for (let i = 0; i < arr.length; i++) {
          const dst = i + offset;
          if (dst >= 0 && dst < baseLen) {
            out[dst] = Number.isNaN(arr[i]) ? Number.NaN : arr[i] * scale;
          }
        }
        return out;
      };

      const vibScale =
        node?.vibration?.quantity === 'acceleration' &&
        node.vibration.unit === 'g' &&
        accelUnit === 'm/s2'
          ? 9.80665
          : 1;

      tCols.push(align(item.series.temp));
      vCols.push(align(item.series.vibRms, vibScale));
      tDefs.push({ label, stroke: color, width: 2 });
      vDefs.push({ label, stroke: color, width: 2 });
    }

    return {
      tempData: tCols as uPlot.AlignedData,
      tempSeries: tDefs,
      vibData: vCols as uPlot.AlignedData,
      vibSeries: vDefs,
    };
  }, [selectedSlots, windowMs, telemetryTick, lastMessageTs, config, nodes, theme, accelUnit]);

  // Dados FFT sob demanda
  const fftData: uPlot.AlignedData = useMemo(() => {
    if (!waveform?.fftFreqHz || !waveform.fftMagnitude || waveform.slot !== focusSlot) {
      return [[], []];
    }
    return [waveform.fftFreqHz, waveform.fftMagnitude];
  }, [waveform, focusSlot]);

  // Dados de forma de onda no domínio do tempo (eixo X em índice de amostra/ms)
  const waveTimeData: uPlot.AlignedData = useMemo(() => {
    if (!waveform || waveform.slot !== focusSlot || waveform.samples.length === 0) {
      return [[], []];
    }
    const xs = waveform.samples.map((_, i) => (i / waveform.sampleRateHz) * 1000);
    return [xs, waveform.samples];
  }, [waveform, focusSlot]);

  const refThresholds = config?.nodes[0]?.thresholds ?? {
    tempLowInfoC: 40,
    tempHiC: 75,
    tempHihiC: 80,
  };

  const focusCaps = focusNode?.vibration?.capabilities ?? [];
  const hasTriaxial = focusCaps.includes('triaxial') && Boolean(focusNode?.vibration?.axes);
  const hasSpectrum = focusCaps.includes('spectrum');

  return (
    <div className="space-y-6">
      {/* Cabeçalho + controles de janela e canais */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Telemetria & Analytics</h1>
          <p className="text-sm mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
            Gráficos Canvas de alta performance (uPlot) com faixa nominal 40–80 °C e vibração adaptativa
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-2xl border p-1"
            style={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
          >
            {WINDOWS.map((w) => (
              <button
                key={w.ms}
                type="button"
                onClick={() => setWindowMs(w.ms)}
                className="rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor: windowMs === w.ms ? 'var(--color-accent)' : 'transparent',
                  color: windowMs === w.ms ? 'var(--color-accent-on)' : 'var(--color-text-muted)',
                }}
              >
                {w.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setAutoZoomTemp((v) => !v)}
            className="rounded-2xl border px-3 py-2 text-xs font-semibold"
            style={{
              backgroundColor: autoZoomTemp ? 'var(--color-accent-soft)' : 'var(--color-surface)',
              borderColor: autoZoomTemp ? 'var(--color-accent)' : 'var(--color-border)',
              color: autoZoomTemp ? 'var(--color-accent)' : 'var(--color-text)',
            }}
          >
            {autoZoomTemp ? 'Eixo Y: Auto-zoom' : 'Eixo Y: Fixo 20–100 °C'}
          </button>
        </div>
      </div>

      {/* Atalhos rápidos por Região / TOP / BOT + seletor individual */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-semibold mr-1" style={{ color: 'var(--color-text-muted)' }}>
            Comparar:
          </span>
          {[
            { label: 'Todos (6)', slots: [1, 2, 3, 4, 5, 6] },
            { label: 'Região 01 (TOP/BOT)', slots: [1, 2] },
            { label: 'Região 02 (TOP/BOT)', slots: [3, 4] },
            { label: 'Região 03 (TOP/BOT)', slots: [5, 6] },
            { label: 'Todos TOP', slots: [1, 3, 5] },
            { label: 'Todos BOT', slots: [2, 4, 6] },
          ].map((preset) => {
            const isSame =
              selectedSlots.length === preset.slots.length &&
              preset.slots.every((s, idx) => selectedSlots[idx] === s);
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => setSelectedSlots(preset.slots)}
                className="rounded-xl border px-2.5 py-1 font-semibold transition-colors"
                style={{
                  backgroundColor: isSame ? 'var(--color-accent-soft)' : 'var(--color-surface)',
                  borderColor: isSame ? 'var(--color-accent)' : 'var(--color-border)',
                  color: isSame ? 'var(--color-accent)' : 'var(--color-text-muted)',
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(config?.nodes ?? []).map((cfg) => {
            const active = selectedSlots.includes(cfg.slot);
            const color = getChannelColor(cfg.slot, theme);
            return (
              <button
                key={cfg.slot}
                type="button"
                onClick={() => toggleSlot(cfg.slot)}
                className="inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor: active ? 'var(--color-surface)' : 'transparent',
                  borderColor: active ? color : 'var(--color-border)',
                  opacity: active ? 1 : 0.55,
                }}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
                <span className="font-telemetry">
                  R{cfg.region} {cfg.position.toUpperCase()}
                </span>
                <span className="hidden sm:inline" style={{ color: 'var(--color-text-muted)' }}>
                  CH{cfg.slot}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Gráfico 1: Temperatura multicanal */}
      <section className="surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Thermometer className="h-4 w-4" style={{ color: 'var(--color-accent)' }} />
            <h2 className="text-sm font-bold">Temperatura Multicanal (°C)</h2>
          </div>
          <div className="flex items-center gap-4 text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
            <span>Faixa sombreada: 40–80 °C</span>
            <span style={{ color: 'var(--color-warn)' }}>— — HI {refThresholds.tempHiC} °C</span>
            <span style={{ color: 'var(--color-alarm)' }}>— — HIHI {refThresholds.tempHihiC} °C</span>
          </div>
        </div>

        <UPlotChart
          data={tempData}
          series={tempSeries}
          height={290}
          yRange={autoZoomTemp ? null : [20, 100]}
          yUnit="°C"
          theme={theme}
          thermalGuide={{
            lowInfoC: refThresholds.tempLowInfoC,
            hiC: refThresholds.tempHiC,
            hihiC: refThresholds.tempHihiC,
          }}
          revision={telemetryTick}
          minRedrawMs={33}
        />

        {/* Tabela estatística da janela selecionada */}
        <div className="overflow-x-auto border-t pt-3" style={{ borderColor: 'var(--color-border)' }}>
          <table className="w-full text-left text-xs">
            <thead>
              <tr style={{ color: 'var(--color-text-muted)' }}>
                <th className="py-1.5 pr-4">Canal</th>
                <th className="py-1.5 px-3">Atual</th>
                <th className="py-1.5 px-3">Mín</th>
                <th className="py-1.5 px-3">Média</th>
                <th className="py-1.5 px-3">Máx</th>
                <th className="py-1.5 pl-3 text-right">Taxa (°C/min)</th>
              </tr>
            </thead>
            <tbody className="divide-y font-telemetry" style={{ borderColor: 'var(--color-border)' }}>
              {selectedSlots.map((slot) => {
                const cfg = config?.nodes.find((n) => n.slot === slot);
                const stats = globalBufferPool.get(slot).computeTempStats(windowMs, lastMessageTs ?? undefined);
                return (
                  <tr key={slot} style={{ borderColor: 'var(--color-border)' }}>
                    <td className="py-2 pr-4 font-sans font-semibold flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: getChannelColor(slot, theme) }}
                      />
                      CH{slot} · {cfg?.label}
                    </td>
                    <td className="py-2 px-3 font-bold">{formatTemp(stats.last)}</td>
                    <td className="py-2 px-3">{formatTemp(stats.min)}</td>
                    <td className="py-2 px-3">{formatTemp(stats.avg)}</td>
                    <td className="py-2 px-3">{formatTemp(stats.max)}</td>
                    <td className="py-2 pl-3 text-right">{formatRateCPerMin(stats.ratePerMin)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Gráfico 2: Vibração RMS Multicanal */}
      <section className="surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4" style={{ color: 'var(--color-accent)' }} />
            <h2 className="text-sm font-bold">
              Vibração Global RMS ({accelUnit === 'm/s2' ? 'm/s²' : accelUnit})
            </h2>
          </div>
          <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
            Exibe a grandeza recebida do sensor (sem conversão artificial para mm/s)
          </span>
        </div>

        <UPlotChart
          data={vibData}
          series={vibSeries}
          height={220}
          yRange={null}
          yUnit={accelUnit === 'm/s2' ? 'm/s²' : accelUnit}
          theme={theme}
          revision={telemetryTick}
          minRedrawMs={33}
        />
      </section>

      {/* Seção 3: Inspeção Individual (Triaxial + Forma de Onda + FFT sob demanda) */}
      <section className="surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Waves className="h-4 w-4" style={{ color: 'var(--color-accent)' }} />
            <div>
              <h2 className="text-sm font-bold">Inspeção de Canal — Triaxial & Espectro Sob Demanda</h2>
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Assinatura <code className="font-telemetry">waveform</code> enviada apenas para o canal selecionado
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={focusSlot}
              onChange={(e) => setFocusSlot(Number(e.target.value))}
              className="rounded-xl border px-3 py-1.5 text-xs font-semibold"
              style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
            >
              {(config?.nodes ?? []).map((n) => (
                <option key={n.slot} value={n.slot}>
                  CH{n.slot} — {n.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setWaveActive((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold"
              style={{
                backgroundColor: waveActive ? 'var(--color-accent-soft)' : 'var(--color-surface-2)',
                borderColor: waveActive ? 'var(--color-accent)' : 'var(--color-border)',
                color: waveActive ? 'var(--color-accent)' : 'var(--color-text-muted)',
              }}
            >
              <Radio className="h-3.5 w-3.5" />
              {waveActive ? 'Stream Waveform ativo' : 'Stream pausado'}
            </button>
          </div>
        </div>

        {/* Cards Triaxiais X / Y / Z (adaptativos) */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          {(['x', 'y', 'z'] as const).map((axis) => {
            const raw = focusNode?.vibration?.axes?.[axis] ?? null;
            const unit = focusNode?.vibration?.unit ?? 'g';
            const val =
              raw !== null &&
              focusNode?.vibration?.quantity === 'acceleration' &&
              (unit === 'g' || unit === 'm/s2')
                ? convertAccelerationUnit(raw, unit, accelUnit)
                : raw;
            const outUnit =
              focusNode?.vibration?.quantity === 'acceleration' ? accelUnit : unit;

            return (
              <div
                key={axis}
                className="rounded-2xl border p-3.5"
                style={{
                  backgroundColor: 'var(--color-surface-2)',
                  borderColor: 'var(--color-border)',
                }}
              >
                <div className="text-[11px] font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
                  Eixo {axis.toUpperCase()}
                </div>
                <div className="font-telemetry text-xl font-bold mt-1">
                  {hasTriaxial ? formatVibration(val, outUnit, 3) : 'Indisponível'}
                </div>
              </div>
            );
          })}

          <div
            className="rounded-2xl border p-3.5"
            style={{
              backgroundColor: 'var(--color-surface-2)',
              borderColor: 'var(--color-border)',
            }}
          >
            <div className="text-[11px] font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
              Pico (Janela)
            </div>
            <div className="font-telemetry text-xl font-bold mt-1">
              {focusNode?.vibration
                ? formatVibration(
                    focusNode.vibration.peak !== null &&
                      focusNode.vibration.peak !== undefined &&
                      focusNode.vibration.quantity === 'acceleration' &&
                      (focusNode.vibration.unit === 'g' || focusNode.vibration.unit === 'm/s2')
                      ? convertAccelerationUnit(focusNode.vibration.peak, focusNode.vibration.unit, accelUnit)
                      : focusNode.vibration.peak,
                    focusNode.vibration.quantity === 'acceleration' ? accelUnit : focusNode.vibration.unit,
                    3,
                  )
                : '—'}
            </div>
          </div>
        </div>

        {/* Forma de onda + FFT */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div
            className="rounded-2xl border p-4"
            style={{ borderColor: 'var(--color-border)' }}
          >
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-semibold">Forma de Onda Bruta (ms)</span>
              <span className="font-telemetry" style={{ color: 'var(--color-text-muted)' }}>
                {waveform?.slot === focusSlot ? `${waveform.sampleRateHz} Hz` : 'Aguardando…'}
              </span>
            </div>
            <UPlotChart
              data={waveTimeData}
              series={[
                {
                  label: `Waveform CH${focusSlot}`,
                  stroke: getChannelColor(focusSlot, theme),
                  width: 1.8,
                },
              ]}
              height={180}
              yUnit="g"
              theme={theme}
              xAxisMode="ms"
              revision={waveform?.samples.length ? telemetryTick : 0}
              minRedrawMs={100}
            />
          </div>

          <div
            className="rounded-2xl border p-4"
            style={{ borderColor: 'var(--color-border)' }}
          >
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-semibold">Espectro de Frequência (FFT)</span>
              <span className="font-telemetry" style={{ color: 'var(--color-text-muted)' }}>
                {hasSpectrum ? '0 – 400 Hz' : 'Não suportado'}
              </span>
            </div>
            {hasSpectrum ? (
              <UPlotChart
                data={fftData}
                series={[
                  {
                    label: `FFT CH${focusSlot}`,
                    stroke: getChannelColor(focusSlot, theme),
                    width: 2,
                    fill: `${getChannelColor(focusSlot, theme)}26`,
                  },
                ]}
                height={180}
                yUnit="g"
                theme={theme}
                xAxisMode="hz"
                revision={waveform?.fftMagnitude?.length ? telemetryTick : 0}
                minRedrawMs={100}
              />
            ) : (
              <div
                className="flex h-[180px] items-center justify-center rounded-xl border border-dashed text-xs"
                style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
              >
                Espectro FFT indisponível para este sensor / modo atual.
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
