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
  /** Exibe pontos discretos sobre a curva (útil para leituras a cada 5 s) */
  showPoints?: boolean;
  /** Versão monotônica para disparar redraw throttled via rAF */
  revision: number;
  /** Intervalo mínimo entre redraws em ms (ex: 100ms no kiosk ~10fps, 33ms no PC ~30fps) */
  minRedrawMs?: number;
}

function formatAxisXValue(val: number, mode: 'time' | 'ms' | 'hz'): string {
  if (mode === 'hz') return `${val.toFixed(1).replace('.', ',')} Hz`;
  if (mode === 'ms') return `${val.toFixed(1).replace('.', ',')} ms`;
  const d = new Date(val * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatYValue(val: number | null | undefined, yUnit: string): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  const decimals = yUnit === '°C' ? 1 : 3;
  const formatted = val.toFixed(decimals).replace('.', ',');
  return yUnit ? `${formatted} ${yUnit}` : formatted;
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
  showPoints = false,
  revision,
  minRedrawMs = 33,
}: UPlotChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);
  const dataRef = useRef(data);
  const seriesRef = useRef(series);
  const lastDrawRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  dataRef.current = data;
  seriesRef.current = series;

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
        focus: { prox: 24 },
        points: {
          show: true,
          size: 8,
          width: 2,
        },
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
          points: showPoints ? { show: true, size: 5, fill: s.stroke } : { show: false },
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
            if (clampBot > clampTop) {
              ctx.fillStyle = bandBg;
              ctx.fillRect(left, clampTop, bw, clampBot - clampTop);
            }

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
        setCursor: [
          (u) => {
            const tip = tooltipRef.current;
            if (!tip) return;

            const idx = u.cursor.idx;
            const left = u.cursor.left;
            const top = u.cursor.top;

            if (
              idx === null ||
              idx === undefined ||
              left === undefined ||
              left < 0 ||
              top === undefined ||
              top < 0 ||
              !u.data[0] ||
              u.data[0].length === 0
            ) {
              tip.style.display = 'none';
              return;
            }

            const xVal = u.data[0][idx];
            if (xVal === undefined || Number.isNaN(xVal)) {
              tip.style.display = 'none';
              return;
            }

            const defs = seriesRef.current;
            const rowsHtml = defs
              .map((s, sIdx) => {
                const raw = u.data[sIdx + 1]?.[idx] as number | null | undefined;
                const valStr = formatYValue(raw, yUnit);
                return `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;line-height:1.45;">
                  <span style="display:inline-flex;align-items:center;gap:6px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                    <span style="width:8px;height:8px;border-radius:9999px;background:${s.stroke};flex-shrink:0;"></span>
                    <span style="opacity:0.85;">${s.label}</span>
                  </span>
                  <span style="font-family:'JetBrains Mono',monospace;font-weight:700;white-space:nowrap;">${valStr}</span>
                </div>`;
              })
              .join('');

            tip.innerHTML = `<div style="font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:700;margin-bottom:4px;padding-bottom:4px;border-bottom:1px solid var(--color-border);color:var(--color-text-muted);">${formatAxisXValue(xVal, xAxisMode)}</div>${rowsHtml}`;
            tip.style.display = 'block';

            // Posiciona ao lado do cursor, invertendo para a esquerda se perto da borda direita
            const plotLeft = u.bbox.left / devicePixelRatio;
            const plotTop = u.bbox.top / devicePixelRatio;
            const hostW = el.clientWidth;
            const tipW = tip.offsetWidth || 180;
            const tipH = tip.offsetHeight || 60;

            let xPos = plotLeft + left + 14;
            if (xPos + tipW > hostW - 6) {
              xPos = Math.max(6, plotLeft + left - tipW - 14);
            }
            const yPos = Math.max(6, Math.min(height - tipH - 6, plotTop + top - tipH / 2));

            tip.style.transform = `translate3d(${Math.round(xPos)}px, ${Math.round(yPos)}px, 0)`;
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
      if (tooltipRef.current) tooltipRef.current.style.display = 'none';
      plot.destroy();
      plotRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesKey, guideKey, yRangeKey, height, theme, yUnit, xAxisMode, showPoints]);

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

  return (
    <div className="relative w-full overflow-hidden" style={{ height }}>
      <div ref={containerRef} className="w-full" style={{ height }} />
      <div
        ref={tooltipRef}
        className="pointer-events-none absolute top-0 left-0 z-20 hidden max-w-[260px] rounded-xl border px-3 py-2 text-xs shadow-lg"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          color: 'var(--color-text)',
          boxShadow: 'var(--shadow-elevated)',
        }}
      />
    </div>
  );
}
