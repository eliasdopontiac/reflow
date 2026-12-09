interface SparklineProps {
  values: Float64Array;
  color: string;
  height?: number;
  min?: number;
  max?: number;
  bandLow?: number;
  bandHigh?: number;
}

/**
 * Mini gráfico SVG leve para os cards de canal.
 * Sem animação contínua para manter CPU baixa na Raspberry Pi.
 */
export function Sparkline({
  values,
  color,
  height = 38,
  min = 25,
  max = 95,
  bandLow = 40,
  bandHigh = 80,
}: SparklineProps) {
  const width = 180;
  const n = values.length;
  const span = Math.max(1, max - min);

  const toY = (v: number) => {
    const clamped = Math.max(min, Math.min(max, v));
    return height - ((clamped - min) / span) * (height - 4) - 2;
  };

  // Subamostragem para no máximo 45 pontos no SVG
  const step = Math.max(1, Math.floor(n / 45));
  const points: string[] = [];
  for (let i = 0; i < n; i += step) {
    const v = values[i];
    if (Number.isNaN(v)) continue;
    const x = n > 1 ? (i / (n - 1)) * width : width;
    points.push(`${x.toFixed(1)},${toY(v).toFixed(1)}`);
  }

  const bandY1 = toY(bandHigh);
  const bandY2 = toY(bandLow);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full overflow-visible"
      style={{ height }}
      aria-hidden="true"
    >
      <rect
        x={0}
        y={bandY1}
        width={width}
        height={Math.max(0, bandY2 - bandY1)}
        fill="var(--color-band-bg)"
        rx={3}
      />
      {points.length >= 2 ? (
        <polyline
          fill="none"
          stroke={color}
          strokeWidth={1.8}
          strokeLinejoin="round"
          strokeLinecap="round"
          points={points.join(' ')}
        />
      ) : (
        <line
          x1={0}
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="var(--color-border)"
          strokeDasharray="3 3"
        />
      )}
    </svg>
  );
}
