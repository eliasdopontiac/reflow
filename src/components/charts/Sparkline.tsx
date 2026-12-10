import { useId } from 'react';

interface SparklineProps {
  values: Float64Array;
  /** Cor orientada pelo estado/condição atual do canal (ISA-101) */
  color: string;
  height?: number;
  bandLow?: number;
  hiLimit?: number;
  hihiLimit?: number;
  windowLabel?: string;
}

/**
 * Area Sparkline limpo e legível para cards compactos (leituras a cada 5 s, janela 5 min):
 * - Escala Y focada na faixa operacional (35–85 °C, expandindo automaticamente se ultrapassar)
 * - Zona de pré-alarme (75–80 °C) sutil + única linha limite HIHI (80 °C) sem poluição visual
 * - Área alinhada à base do gráfico (sem degrau) + ponto ativo destacado na última leitura
 */
export function Sparkline({
  values,
  color,
  height = 74,
  bandLow = 40,
  hiLimit = 75,
  hihiLimit = 80,
  windowLabel = '5 min · 5 s',
}: SparklineProps) {
  const gradId = useId();
  const width = 240;
  const padTop = 8;
  const padBottom = 6;
  const padRight = 24; // espaço para labels discretos 80° / 40°
  const plotW = width - padRight;
  const plotH = height - padTop - padBottom;

  const n = values.length;

  // Escala focada em torno da faixa real 40–80 °C (expande só se houver leitura fora)
  let dataMin = bandLow - 4;
  let dataMax = hihiLimit + 5;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (Number.isNaN(v)) continue;
    if (v < dataMin) dataMin = Math.floor(v - 2);
    if (v > dataMax) dataMax = Math.ceil(v + 2);
  }
  const span = Math.max(1, dataMax - dataMin);

  const toY = (v: number) => {
    const clamped = Math.max(dataMin, Math.min(dataMax, v));
    return padTop + (1 - (clamped - dataMin) / span) * plotH;
  };

  // Mantém até 60 pontos (5 min a cada 5 s)
  const step = Math.max(1, Math.floor(n / 60));
  const coords: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i += step) {
    const v = values[i];
    if (Number.isNaN(v)) continue;
    const x = n > 1 ? (i / (n - 1)) * (plotW - 6) + 2 : plotW - 4;
    coords.push({ x, y: toY(v) });
  }

  if (n > 0) {
    const lastV = values[n - 1];
    if (!Number.isNaN(lastV)) {
      const lastX = plotW - 4;
      const lastY = toY(lastV);
      const prev = coords[coords.length - 1];
      if (!prev || Math.abs(prev.x - lastX) > 0.5) {
        coords.push({ x: lastX, y: lastY });
      }
    }
  }

  const yLow = toY(bandLow);
  const yHi = toY(hiLimit);
  const yHihi = toY(hihiLimit);
  const baseY = padTop + plotH;

  const linePath =
    coords.length >= 2
      ? coords.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
      : '';

  const areaPath =
    coords.length >= 2
      ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${baseY.toFixed(1)} L${coords[0].x.toFixed(1)},${baseY.toFixed(1)} Z`
      : '';

  const lastPt = coords[coords.length - 1];

  return (
    <div className="space-y-1">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        style={{ height }}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.24" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Faixa de pré-alarme (75–80 °C) sutil — substitui duas linhas coladas */}
        <rect
          x={0}
          y={yHihi}
          width={plotW}
          height={Math.max(0, yHi - yHihi)}
          fill="var(--color-warn)"
          fillOpacity="0.12"
          rx={2}
        />

        {/* Linha única de limite crítico HIHI (80 °C) */}
        <line
          x1={0}
          y1={yHihi}
          x2={plotW}
          y2={yHihi}
          stroke="var(--color-alarm)"
          strokeOpacity="0.65"
          strokeWidth={1}
          strokeDasharray="3 3"
        />

        {/* Linha base discreta da faixa nominal (40 °C) */}
        <line
          x1={0}
          y1={yLow}
          x2={plotW}
          y2={yLow}
          stroke="var(--color-border)"
          strokeOpacity="0.7"
          strokeWidth={1}
        />

        {/* Labels mínimos de referência à direita */}
        <text
          x={plotW + 4}
          y={yHihi + 3}
          fontSize="8.5"
          fontFamily="JetBrains Mono, monospace"
          fill="var(--color-text-muted)"
        >
          {hihiLimit}°
        </text>
        <text
          x={plotW + 4}
          y={yLow + 3}
          fontSize="8.5"
          fontFamily="JetBrains Mono, monospace"
          fill="var(--color-text-muted)"
        >
          {bandLow}°
        </text>

        {coords.length >= 2 ? (
          <>
            <path d={areaPath} fill={`url(#${gradId})`} />
            <path
              d={linePath}
              fill="none"
              stroke={color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {lastPt && (
              <>
                <circle cx={lastPt.x} cy={lastPt.y} r={5} fill={color} fillOpacity="0.22" />
                <circle cx={lastPt.x} cy={lastPt.y} r={2.8} fill={color} />
              </>
            )}
          </>
        ) : (
          <line
            x1={0}
            y1={height / 2}
            x2={plotW}
            y2={height / 2}
            stroke="var(--color-border)"
            strokeDasharray="3 3"
          />
        )}
      </svg>

      <div
        className="flex items-center justify-between font-telemetry text-[10px]"
        style={{ color: 'var(--color-text-muted)', paddingRight: '22px' }}
      >
        <span>-{windowLabel}</span>
        <span>agora</span>
      </div>
    </div>
  );
}
