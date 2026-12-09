import { useEffect, useRef } from 'react';
import uPlot from 'uplot';

export interface ChartSeriesDef {
  label: string;
  stroke: string;
  width?: number;
  dash?: number[];
  fill?: string;
}

export interface ThermalGuideConfig {
  lowInfoC: number;
  hiC: number;
  hihiC: number;
}

interface UPlotChartProps {
  /** Dados no formato uPlot: [timestampsSec, serie1, serie2, ...] */
  data: uPlot.AlignedData;
  series: ChartSeriesDef[];
  height: number;
  yRange?: [number, number] | null;
  yUnit?: string;
  theme: 'light' | 'dark';
  thermalGuide?: ThermalGuideConfig;
  /** Modo do eixo X: timestamp real, milissegundos (forma de onda) ou Hz (FFT) */
  xAxisMode?: 'time' | 'ms' | 'hz';
  /** Versão monotônica para disparar redraw throttled via rAF */
  revision: number;
  /** Intervalo mínimo entre redraws em ms (ex: 100ms no kiosk ~10fps, 33ms no PC ~30fps) */
  minRedrawMs?: number;
}

export function UPlotChart({
  data,
  series,
  height,
  yRange = null,
  yUnit = '',
  theme,
  thermalGuide,
  xAxisMode = 'time',
  revision,
  minRedrawMs = 33,
}: UPlotChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);
  const dataRef = useRef(data);
  const lastDrawRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  dataRef.current = data;

  // Criação / recriação quando mudam estrutura de séries, tema, guias ou altura
  const seriesKey = series.map((s) => `${s.label}:${s.stroke}:${s.width ?? 2}`).join('|');
  const guideKey = thermalGuide
    ? `${thermalGuide.lowInfoC}:${thermalGuide.hiC}:${thermalGuide.hihiC}`
    : 'none';
  const yRangeKey = yRange ? `${yRange[0]}:${yRange[1]}` : 'auto';

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const cs = getComputedStyle(document.documentElement);
    const axisColor = cs.getPropertyValue('--color-text-muted').trim() || '#5b606b';
    const gridColor = cs.getPropertyValue('--color-grid-line').trim() || 'rgba(17,18,22,0.08)';
    const bandBg = cs.getPropertyValue('--color-band-bg').trim() || 'rgba(238,241,251,0.8)';
    const warnColor = cs.getPropertyValue('--color-warn').trim() || '#a66300';
    const alarmColor = cs.getPropertyValue('--color-alarm').trim() || '#d0242b';

    const width = Math.max(200, el.clientWidth);

    const opts: uPlot.Options = {
      width,
      height,
      pxAlign: 0,
      legend: { show: false },
      cursor: {
        drag: { x: false, y: false },
        points: { size: 6 },
      },
      scales: {
        x: {
          time: xAxisMode === 'time',
        },
        y: yRange
          ? {
              auto: false,
              range: () => yRange,
            }
          : {
              auto: true,
              range: (_u, min, max) => {
                if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
                if (min === max) return [min - 0.5, max + 0.5];
                const pad = (max - min) * 0.12;
                return [min - pad, max + pad];
              },
            },
      },
      axes: [
        {
          stroke: axisColor,
          grid: { stroke: gridColor, width: 1 },
          ticks: { stroke: gridColor, width: 1 },
          font: '11px "JetBrains Mono", monospace',
          values:
            xAxisMode === 'hz'
              ? (_u, vals) => vals.map((v) => `${Math.round(v)} Hz`)
              : xAxisMode === 'ms'
                ? (_u, vals) => vals.map((v) => `${v.toFixed(0)} ms`)
                : (_u, vals) =>
                    vals.map((v) => {
                      const d = new Date(v * 1000);
                      const pad = (n: number) => String(n).padStart(2, '0');
                      return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
                    }),
        },
        {
          stroke: axisColor,
          grid: { stroke: gridColor, width: 1 },
          ticks: { stroke: gridColor, width: 1 },
          font: '11px "JetBrains Mono", monospace',
          size: 56,
          values: (_u, vals) =>
            vals.map((v) =>
              `${v.toFixed(yUnit === '°C' ? 0 : 2).replace('.', ',')}${yUnit ? ` ${yUnit}` : ''}`,
            ),
        },
      ],
      series: [
        {},
        ...series.map((s) => ({
          label: s.label,
          stroke: s.stroke,
          width: s.width ?? 2,
          dash: s.dash,
          fill: s.fill,
          spanGaps: false,
          points: { show: false },
        })),
      ],
      hooks: {
        drawClear: [
          (u) => {
            if (!thermalGuide) return;
            const ctx = u.ctx;
            const { left, top, width: bw, height: bh } = u.bbox;
            const yTop = u.valToPos(thermalGuide.hihiC, 'y', true);
            const yBot = u.valToPos(thermalGuide.lowInfoC, 'y', true);
            const clampTop = Math.max(top, Math.min(top + bh, yTop));
            const clampBot = Math.max(top, Math.min(top + bh, yBot));

            ctx.save();
            // Faixa de operação 40–80 °C sombreada
            if (clampBot > clampTop) {
              ctx.fillStyle = bandBg;
              ctx.fillRect(left, clampTop, bw, clampBot - clampTop);
            }

            // Linha tracejada HI (pré-alarme)
            const yHi = u.valToPos(thermalGuide.hiC, 'y', true);
            if (yHi >= top && yHi <= top + bh) {
              ctx.strokeStyle = warnColor;
              ctx.lineWidth = 1.25 * devicePixelRatio;
              ctx.setLineDash([5 * devicePixelRatio, 4 * devicePixelRatio]);
              ctx.beginPath();
              ctx.moveTo(left, yHi);
              ctx.lineTo(left + bw, yHi);
              ctx.stroke();
            }

            // Linha tracejada HIHI (alarme crítico)
            const yHihi = u.valToPos(thermalGuide.hihiC, 'y', true);
            if (yHihi >= top && yHihi <= top + bh) {
              ctx.strokeStyle = alarmColor;
              ctx.lineWidth = 1.5 * devicePixelRatio;
              ctx.setLineDash([6 * devicePixelRatio, 4 * devicePixelRatio]);
              ctx.beginPath();
              ctx.moveTo(left, yHihi);
              ctx.lineTo(left + bw, yHihi);
              ctx.stroke();
            }

            ctx.restore();
          },
        ],
      },
    };

    const plot = new uPlot(opts, dataRef.current, el);
    plotRef.current = plot;

    const ro = new ResizeObserver((entries) => {
      const w = Math.floor(entries[0]?.contentRect.width ?? 0);
      if (w > 100 && plotRef.current) {
        plotRef.current.setSize({ width: w, height });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      plot.destroy();
      plotRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesKey, guideKey, yRangeKey, height, theme, yUnit, xAxisMode]);

  // Atualização throttled via rAF
  useEffect(() => {
    const plot = plotRef.current;
    if (!plot) return;

    const now = performance.now();
    if (now - lastDrawRef.current < minRedrawMs) return;

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      lastDrawRef.current = performance.now();
      plotRef.current?.setData(dataRef.current);
    });
  }, [revision, minRedrawMs]);

  return <div ref={containerRef} className="w-full overflow-hidden" style={{ height }} />;
}
