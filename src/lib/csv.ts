import { formatDateTimePtBR, formatNumberPtBR } from './format';

export interface CsvExportRow {
  ts: number;
  slot: number;
  nodeId: string;
  label: string;
  status: string;
  temperatureC: number | null;
  tempQuality: string;
  vibRms: number | null;
  vibPeak: number | null;
  vibUnit: string;
  vibX?: number | null;
  vibY?: number | null;
  vibZ?: number | null;
}

export interface CsvExportMetadata {
  sessionName: string;
  exportedAt: number;
  clockSynced: boolean;
  thresholdsSummary: string;
}

function escapeCell(value: string): string {
  if (value.includes(';') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Gera CSV compatível com Excel em pt-BR:
 * - UTF-8 com BOM (\uFEFF)
 * - Separador ';'
 * - Vírgula decimal nos números
 * - Cabeçalho com metadados e unidades explícitas
 */
export function buildPtBrCsv(rows: CsvExportRow[], meta: CsvExportMetadata): string {
  const lines: string[] = [];

  lines.push(`# Sessao;${escapeCell(meta.sessionName)}`);
  lines.push(`# Exportado_em;${formatDateTimePtBR(meta.exportedAt)}`);
  lines.push(`# Relogio_Pi_sincronizado;${meta.clockSynced ? 'SIM' : 'NAO (tempo relativo/nao confiavel)'}`);
  lines.push(`# Limites_vigentes;${escapeCell(meta.thresholdsSummary)}`);

  const unit = rows[0]?.vibUnit ?? 'g';
  const unitTag = unit === 'm/s2' ? 'm_s2' : unit === 'mm/s' ? 'mm_s' : 'g';

  lines.push(
    [
      'data_hora',
      'timestamp_ms',
      'slot',
      'node_id',
      'canal',
      'status',
      'temperatura_C',
      'qualidade_temp',
      `vib_rms_${unitTag}`,
      `vib_pico_${unitTag}`,
      `vib_x_${unitTag}`,
      `vib_y_${unitTag}`,
      `vib_z_${unitTag}`,
    ].join(';'),
  );

  for (const r of rows) {
    const num = (v: number | null | undefined, d: number) =>
      v === null || v === undefined || Number.isNaN(v) ? '' : formatNumberPtBR(v, d);

    lines.push(
      [
        formatDateTimePtBR(r.ts),
        String(r.ts),
        String(r.slot),
        escapeCell(r.nodeId),
        escapeCell(r.label),
        r.status,
        num(r.temperatureC, 1),
        r.tempQuality,
        num(r.vibRms, 3),
        num(r.vibPeak, 3),
        num(r.vibX, 3),
        num(r.vibY, 3),
        num(r.vibZ, 3),
      ].join(';'),
    );
  }

  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export function downloadTextFile(filename: string, content: string, mime = 'text/csv;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
