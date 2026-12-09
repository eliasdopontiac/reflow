/**
 * RingBuffer de tamanho fixo em Float64Array por canal.
 * Mantém séries temporais fora do estado reativo do React para operação 24/7
 * sem vazamento de memória na Raspberry Pi 4B.
 */

export interface ChannelSample {
  ts: number; // ms
  temp: number; // NaN se inválido/ausente
  vibRms: number; // NaN se inválido/ausente
  vibPeak: number;
  vibX: number;
  vibY: number;
  vibZ: number;
}

export interface WindowStats {
  count: number;
  min: number | null;
  avg: number | null;
  max: number | null;
  last: number | null;
  ratePerMin: number | null;
}

export interface ExtractedSeries {
  /** Timestamps em segundos (formato nativo do uPlot) */
  tsSec: Float64Array;
  temp: Float64Array;
  vibRms: Float64Array;
  vibPeak: Float64Array;
  vibX: Float64Array;
  vibY: Float64Array;
  vibZ: Float64Array;
}

export class ChannelRingBuffer {
  readonly capacity: number;
  private head = 0;
  private size = 0;

  private readonly ts: Float64Array;
  private readonly temp: Float64Array;
  private readonly vibRms: Float64Array;
  private readonly vibPeak: Float64Array;
  private readonly vibX: Float64Array;
  private readonly vibY: Float64Array;
  private readonly vibZ: Float64Array;

  /**
   * Default: 18.000 amostras = 1 hora a 5 Hz (~1 MB por canal -> ~6 MB no total).
   */
  constructor(capacity = 18000) {
    if (capacity < 2) {
      throw new Error('RingBuffer capacity deve ser >= 2');
    }
    this.capacity = capacity;
    this.ts = new Float64Array(capacity);
    this.temp = new Float64Array(capacity);
    this.vibRms = new Float64Array(capacity);
    this.vibPeak = new Float64Array(capacity);
    this.vibX = new Float64Array(capacity);
    this.vibY = new Float64Array(capacity);
    this.vibZ = new Float64Array(capacity);
  }

  get length(): number {
    return this.size;
  }

  push(sample: ChannelSample): void {
    const i = this.head;
    this.ts[i] = sample.ts;
    this.temp[i] = sample.temp;
    this.vibRms[i] = sample.vibRms;
    this.vibPeak[i] = sample.vibPeak;
    this.vibX[i] = sample.vibX;
    this.vibY[i] = sample.vibY;
    this.vibZ[i] = sample.vibZ;

    this.head = (i + 1) % this.capacity;
    if (this.size < this.capacity) {
      this.size += 1;
    }
  }

  clear(): void {
    this.head = 0;
    this.size = 0;
  }

  private indexAt(logicalIndex: number): number {
    const start = this.size < this.capacity ? 0 : this.head;
    return (start + logicalIndex) % this.capacity;
  }

  /**
   * Extrai todas as amostras dentro dos últimos `windowMs` milissegundos (ou tudo se omitido).
   */
  extractWindow(windowMs?: number, nowTs?: number): ExtractedSeries {
    if (this.size === 0) {
      return {
        tsSec: new Float64Array(0),
        temp: new Float64Array(0),
        vibRms: new Float64Array(0),
        vibPeak: new Float64Array(0),
        vibX: new Float64Array(0),
        vibY: new Float64Array(0),
        vibZ: new Float64Array(0),
      };
    }

    const latestTs = nowTs ?? this.ts[this.indexAt(this.size - 1)];
    const cutoff = windowMs !== undefined ? latestTs - windowMs : -Infinity;

    // Busca binária pelo primeiro índice >= cutoff
    let lo = 0;
    let hi = this.size - 1;
    let firstValid = this.size;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.ts[this.indexAt(mid)] >= cutoff) {
        firstValid = mid;
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }

    const outLen = Math.max(0, this.size - firstValid);
    const tsSec = new Float64Array(outLen);
    const temp = new Float64Array(outLen);
    const vibRms = new Float64Array(outLen);
    const vibPeak = new Float64Array(outLen);
    const vibX = new Float64Array(outLen);
    const vibY = new Float64Array(outLen);
    const vibZ = new Float64Array(outLen);

    for (let k = 0; k < outLen; k++) {
      const idx = this.indexAt(firstValid + k);
      tsSec[k] = this.ts[idx] / 1000;
      temp[k] = this.temp[idx];
      vibRms[k] = this.vibRms[idx];
      vibPeak[k] = this.vibPeak[idx];
      vibX[k] = this.vibX[idx];
      vibY[k] = this.vibY[idx];
      vibZ[k] = this.vibZ[idx];
    }

    return { tsSec, temp, vibRms, vibPeak, vibX, vibY, vibZ };
  }

  /**
   * Calcula Mín, Média, Máx, Último e taxa de variação (°C/min) por regressão/média de extremos
   * na janela especificada.
   */
  computeTempStats(windowMs = 60_000, nowTs?: number): WindowStats {
    if (this.size === 0) {
      return { count: 0, min: null, avg: null, max: null, last: null, ratePerMin: null };
    }

    const latestTs = nowTs ?? this.ts[this.indexAt(this.size - 1)];
    const cutoff = latestTs - windowMs;

    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let count = 0;
    let last: number | null = null;

    // Para taxa °C/min estável, compara média dos primeiros 15% e últimos 15% da janela
    let firstTs = 0;
    let lastTs = 0;
    const validTemps: number[] = [];
    const validTimes: number[] = [];

    for (let logical = this.size - 1; logical >= 0; logical--) {
      const idx = this.indexAt(logical);
      const t = this.ts[idx];
      if (t < cutoff) break;
      const v = this.temp[idx];
      if (Number.isNaN(v)) continue;

      if (last === null) last = v;
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
      count += 1;
      validTemps.push(v);
      validTimes.push(t);
    }

    if (count === 0) {
      return { count: 0, min: null, avg: null, max: null, last: null, ratePerMin: null };
    }

    let ratePerMin: number | null = null;
    if (count >= 4) {
      // validTemps está em ordem reversa (mais novo primeiro)
      const edgeN = Math.max(1, Math.floor(count * 0.2));
      let recentSum = 0;
      let recentTime = 0;
      let oldSum = 0;
      let oldTime = 0;
      for (let i = 0; i < edgeN; i++) {
        recentSum += validTemps[i];
        recentTime += validTimes[i];
        oldSum += validTemps[count - 1 - i];
        oldTime += validTimes[count - 1 - i];
      }
      firstTs = oldTime / edgeN;
      lastTs = recentTime / edgeN;
      const dtMin = (lastTs - firstTs) / 60_000;
      if (dtMin > 0.05) {
        ratePerMin = (recentSum / edgeN - oldSum / edgeN) / dtMin;
      }
    }

    return {
      count,
      min,
      avg: sum / count,
      max,
      last,
      ratePerMin,
    };
  }
}

/**
 * Pool global de buffers circulares (1 por slot 1..6), acessível sem provocar re-renders React.
 */
export class TelemetryBufferPool {
  private readonly buffers = new Map<number, ChannelRingBuffer>();
  readonly capacity: number;

  constructor(capacity = 18000) {
    this.capacity = capacity;
    for (let slot = 1; slot <= 6; slot++) {
      this.buffers.set(slot, new ChannelRingBuffer(capacity));
    }
  }

  get(slot: number): ChannelRingBuffer {
    let buf = this.buffers.get(slot);
    if (!buf) {
      buf = new ChannelRingBuffer(this.capacity);
      this.buffers.set(slot, buf);
    }
    return buf;
  }

  clearAll(): void {
    for (const buf of this.buffers.values()) {
      buf.clear();
    }
  }
}

export const globalBufferPool = new TelemetryBufferPool();
