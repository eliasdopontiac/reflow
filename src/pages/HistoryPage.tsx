import { useState } from 'react';
import { Clock, Database, Download, FileJson, Play, Square } from 'lucide-react';
import { globalBufferPool } from '@/core/ringBuffer';
import { buildPtBrCsv, downloadTextFile, type CsvExportRow } from '@/lib/csv';
import { convertAccelerationUnit, formatDateTimePtBR, formatNumberPtBR } from '@/lib/format';
import { useReflowStore } from '@/store/useReflowStore';

export function HistoryPage() {
  const config = useReflowStore((s) => s.config);
  const nodes = useReflowStore((s) => s.nodes);
  const clock = useReflowStore((s) => s.clock);
  const sessions = useReflowStore((s) => s.sessions);
  const providerKind = useReflowStore((s) => s.providerKind);
  const startSession = useReflowStore((s) => s.startSession);
  const stopSession = useReflowStore((s) => s.stopSession);

  const [sessionName, setSessionName] = useState('Ensaio Térmico #01');
  const [exportWindowMin, setExportWindowMin] = useState(10);

  const activeSession = sessions.find((s) => s.active);
  const accelUnit = config?.displayAccelUnit ?? 'g';

  const collectBufferRows = (): CsvExportRow[] => {
    const rows: CsvExportRow[] = [];
    const windowMs = exportWindowMin * 60_000;

    for (const cfg of config?.nodes ?? []) {
      const node = nodes.find((n) => n.slot === cfg.slot);
      const extracted = globalBufferPool.get(cfg.slot).extractWindow(windowMs);
      const rawUnit = node?.vibration?.unit ?? 'g';
      const isAccel = (node?.vibration?.quantity ?? 'acceleration') === 'acceleration';
      const outUnit = isAccel ? accelUnit : rawUnit;

      const conv = (v: number): number | null => {
        if (Number.isNaN(v)) return null;
        if (isAccel && (rawUnit === 'g' || rawUnit === 'm/s2')) {
          return convertAccelerationUnit(v, rawUnit, accelUnit);
        }
        return v;
      };

      for (let i = 0; i < extracted.tsSec.length; i++) {
        const temp = extracted.temp[i];
        rows.push({
          ts: Math.round(extracted.tsSec[i] * 1000),
          slot: cfg.slot,
          nodeId: cfg.nodeId,
          label: cfg.label,
          status: Number.isNaN(temp) ? 'offline/bad' : 'online',
          temperatureC: Number.isNaN(temp) ? null : temp,
          tempQuality: Number.isNaN(temp) ? 'bad' : 'good',
          vibRms: conv(extracted.vibRms[i]),
          vibPeak: conv(extracted.vibPeak[i]),
          vibUnit: outUnit,
          vibX: conv(extracted.vibX[i]),
          vibY: conv(extracted.vibY[i]),
          vibZ: conv(extracted.vibZ[i]),
        });
      }
    }

    return rows.sort((a, b) => a.ts - b.ts || a.slot - b.slot);
  };

  const handleExportCsv = (name: string) => {
    const rows = collectBufferRows();
    const refTh = config?.nodes[0]?.thresholds;
    const summary = refTh
      ? `Faixa=${formatNumberPtBR(refTh.tempLowInfoC, 1)}-${formatNumberPtBR(refTh.tempHihiC, 1)}°C | HI=${formatNumberPtBR(refTh.tempHiC, 1)}°C | HIHI=${formatNumberPtBR(refTh.tempHihiC, 1)}°C`
      : 'Padrão';

    const csv = buildPtBrCsv(rows, {
      sessionName: name,
      exportedAt: Date.now(),
      clockSynced: clock.synced,
      thresholdsSummary: summary,
    });
    const safeSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    downloadTextFile(`reflow-${safeSlug || 'ensaio'}.csv`, csv);
  };

  const handleExportJson = (name: string) => {
    const rows = collectBufferRows();
    const payload = {
      schemaVersion: 1,
      sessionName: name,
      exportedAt: Date.now(),
      clockSynced: clock.synced,
      rowCount: rows.length,
      rows,
    };
    const safeSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    downloadTextFile(
      `reflow-${safeSlug || 'ensaio'}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8',
    );
  };

  const handleStart = async () => {
    const trimmed = sessionName.trim();
    if (!trimmed) return;
    await startSession(trimmed);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Histórico & Exportação</h1>
        <p className="text-sm mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
          Registro de ensaios e exportação CSV compatível com Excel pt-BR (UTF-8 BOM, separador <code className="font-telemetry">;</code>, vírgula decimal)
        </p>
      </div>

      {!clock.synced && (
        <div
          className="flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold"
          style={{
            backgroundColor: 'var(--color-warn-bg)',
            borderColor: 'var(--color-warn)',
            color: 'var(--color-warn)',
          }}
        >
          <Clock className="h-4 w-4 shrink-0" />
          Relógio da Raspberry Pi não sincronizado: os arquivos exportados incluirão aviso de tempo relativo/não confiável no cabeçalho.
        </div>
      )}

      {/* Controle de Sessão de Gravação */}
      <section className="surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold">Sessão de Coleta na Raspberry Pi</h2>
            <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              {providerKind === 'mock'
                ? 'Modo simulador: gravação em memória local para validação do fluxo.'
                : 'Conectado à Pi: persiste no SQLite local (GET /api/sessions).'}
            </p>
          </div>
          {activeSession && (
            <span
              className="font-telemetry inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
              style={{ backgroundColor: 'var(--color-alarm-bg)', color: 'var(--color-alarm)' }}
            >
              Gravando · {activeSession.sampleCount} amostras
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={sessionName}
            onChange={(e) => setSessionName(e.target.value)}
            disabled={Boolean(activeSession)}
            maxLength={80}
            placeholder="Nome do ensaio…"
            className="min-w-[260px] flex-1 rounded-2xl border px-4 py-2.5 text-sm font-medium outline-none disabled:opacity-50"
            style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
          />

          {!activeSession ? (
            <button
              type="button"
              onClick={() => void handleStart()}
              className="inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold"
              style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-accent-on)' }}
            >
              <Play className="h-4 w-4" />
              Iniciar coleta
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void stopSession()}
              className="inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold text-white"
              style={{ backgroundColor: 'var(--color-alarm)' }}
            >
              <Square className="h-4 w-4" />
              Encerrar coleta
            </button>
          )}
        </div>
      </section>

      {/* Exportação rápida do buffer ativo */}
      <section className="surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4" style={{ color: 'var(--color-accent)' }} />
            <div>
              <h2 className="text-sm font-bold">Exportação Direta da Janela Recente</h2>
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Baixa as leituras dos 6 canais armazenadas no buffer circular diretamente para este PC
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={exportWindowMin}
              onChange={(e) => setExportWindowMin(Number(e.target.value))}
              className="rounded-xl border px-3 py-2 text-xs font-semibold"
              style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
            >
              <option value={1}>Último 1 minuto</option>
              <option value={5}>Últimos 5 minutos</option>
              <option value={10}>Últimos 10 minutos</option>
              <option value={60}>Última 1 hora</option>
            </select>

            <button
              type="button"
              onClick={() => handleExportCsv(activeSession?.name ?? sessionName)}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
              style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-accent-on)' }}
            >
              <Download className="h-4 w-4" />
              Exportar CSV (Excel pt-BR)
            </button>

            <button
              type="button"
              onClick={() => handleExportJson(activeSession?.name ?? sessionName)}
              className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold"
              style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
            >
              <FileJson className="h-4 w-4" />
              Exportar JSON
            </button>
          </div>
        </div>
      </section>

      {/* Tabela de Sessões Registradas */}
      <section className="surface-card overflow-hidden">
        <div className="border-b px-5 py-3.5 text-sm font-bold" style={{ borderColor: 'var(--color-border)' }}>
          Sessões Registradas ({sessions.length})
        </div>

        {sessions.length === 0 ? (
          <div className="p-8 text-center text-sm" style={{ color: 'var(--color-text-muted)' }}>
            Nenhuma sessão registrada ainda. Inicie uma coleta acima para registrar um ensaio.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr
                  className="border-b text-[11px] uppercase tracking-wider"
                  style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
                >
                  <th className="px-5 py-3">Sessão</th>
                  <th className="px-4 py-3">Início</th>
                  <th className="px-4 py-3">Término</th>
                  <th className="px-4 py-3">Relógio</th>
                  <th className="px-4 py-3">Amostras</th>
                  <th className="px-5 py-3 text-right">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
                {sessions.map((s) => (
                  <tr key={s.id} style={{ borderColor: 'var(--color-border)' }}>
                    <td className="px-5 py-3 font-semibold">{s.name}</td>
                    <td className="px-4 py-3 font-telemetry">{formatDateTimePtBR(s.startedAt)}</td>
                    <td className="px-4 py-3 font-telemetry">
                      {s.active ? 'Em andamento…' : formatDateTimePtBR(s.endedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        style={{
                          backgroundColor: s.clockSynced
                            ? 'var(--color-ok-bg)'
                            : 'var(--color-warn-bg)',
                          color: s.clockSynced ? 'var(--color-ok)' : 'var(--color-warn)',
                        }}
                      >
                        {s.clockSynced ? 'Sincronizado' : 'Relativo'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-telemetry">{s.sampleCount}</td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleExportCsv(s.name)}
                        className="inline-flex items-center gap-1 rounded-xl border px-3 py-1 text-xs font-semibold"
                        style={{
                          backgroundColor: 'var(--color-surface-2)',
                          borderColor: 'var(--color-border)',
                        }}
                      >
                        <Download className="h-3.5 w-3.5" />
                        CSV
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
