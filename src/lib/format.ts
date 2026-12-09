/**
 * Formatação numérica e temporal no padrão pt-BR (vírgula decimal, dd/mm/aaaa HH:mm:ss).
 */

const numFormatters = new Map<number, Intl.NumberFormat>();

function getFormatter(decimals: number): Intl.NumberFormat {
  let fmt = numFormatters.get(decimals);
  if (!fmt) {
    fmt = new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    numFormatters.set(decimals, fmt);
  }
  return fmt;
}

export function formatNumberPtBR(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || Number.isNaN(value) || !Number.isFinite(value)) {
    return '—';
  }
  return getFormatter(decimals).format(value);
}

export function formatTemp(value: number | null | undefined): string {
  const num = formatNumberPtBR(value, 1);
  return num === '—' ? '—' : `${num} °C`;
}

export function formatRateCPerMin(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const sign = value > 0.05 ? '+' : '';
  return `${sign}${formatNumberPtBR(value, 1)} °C/min`;
}

export function formatVibration(
  value: number | null | undefined,
  unit: 'g' | 'm/s2' | 'mm/s',
  decimals = 2,
): string {
  const num = formatNumberPtBR(value, decimals);
  if (num === '—') return '—';
  const displayUnit = unit === 'm/s2' ? 'm/s²' : unit;
  return `${num} ${displayUnit}`;
}

export function formatDateTimePtBR(ts: number | null | undefined): string {
  if (ts === null || ts === undefined || !Number.isFinite(ts)) return '—';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function formatTimePtBR(ts: number | null | undefined): string {
  if (ts === null || ts === undefined || !Number.isFinite(ts)) return '—';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0s';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

export const CHANNEL_COLORS_LIGHT = [
  '#1428A0',
  '#0E9FB5',
  '#7A4FD6',
  '#B8378F',
  '#5E6B7D',
  '#2A9468',
] as const;

export const CHANNEL_COLORS_DARK = [
  '#7B93FF',
  '#3FD0E6',
  '#A98BFF',
  '#F07AC9',
  '#B4BECC',
  '#5FD3A0',
] as const;

export function getChannelColor(slot: number, theme: 'light' | 'dark'): string {
  const idx = Math.max(0, Math.min(5, slot - 1));
  return theme === 'dark' ? CHANNEL_COLORS_DARK[idx] : CHANNEL_COLORS_LIGHT[idx];
}

/**
 * Conversão permitida no front-end: apenas aceleração g <-> m/s².
 * NUNCA converter aceleração para velocidade (mm/s) no front-end.
 */
export const GRAVITY_MS2 = 9.80665;

export function convertAccelerationUnit(
  value: number,
  from: 'g' | 'm/s2',
  to: 'g' | 'm/s2',
): number {
  if (from === to) return value;
  return from === 'g' ? value * GRAVITY_MS2 : value / GRAVITY_MS2;
}
