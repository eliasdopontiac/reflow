import { useMemo, useState } from 'react';
import { Bell, CheckCheck, Filter } from 'lucide-react';
import { AlarmStateBadge } from '@/components/ui/StatusBadge';
import { formatDateTimePtBR, formatNumberPtBR } from '@/lib/format';
import { useReflowStore } from '@/store/useReflowStore';

export function AlarmsPage() {
  const alarms = useReflowStore((s) => s.alarms);
  const ackAlarm = useReflowStore((s) => s.ackAlarm);

  const [slotFilter, setSlotFilter] = useState<string>('all');
  const [stateFilter, setStateFilter] = useState<string>('all');

  const activeAlarms = useMemo(
    () =>
      alarms
        .filter((a) => a.state !== 'normal')
        .sort((a, b) => {
          const rank = (s: string) =>
            s === 'hihi' ? 0 : s === 'comm' ? 1 : s === 'fault' ? 2 : 3;
          const diff = rank(a.severity) - rank(b.severity);
          return diff !== 0 ? diff : b.startedAt - a.startedAt;
        }),
    [alarms],
  );

  const historyAlarms = useMemo(() => {
    return alarms.filter((a) => {
      if (slotFilter !== 'all' && String(a.slot) !== slotFilter) return false;
      if (stateFilter !== 'all' && a.state !== stateFilter) return false;
      return true;
    });
  }, [alarms, slotFilter, stateFilter]);

  const unackedCount = activeAlarms.filter(
    (a) => a.state === 'active_unacked' || a.state === 'cleared_unacked',
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Gestão de Alarmes (ISA-18.2)</h1>
          <p className="text-sm mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
            Estados oficiais com histerese, atraso anti-oscilação e registro de reconhecimento
          </p>
        </div>

        {unackedCount > 0 && (
          <button
            type="button"
            onClick={() => void ackAlarm(undefined, 'pc', 'Operador')}
            className="inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold text-white"
            style={{ backgroundColor: 'var(--color-alarm)' }}
          >
            <CheckCheck className="h-4 w-4" />
            Reconhecer todos ({unackedCount})
          </button>
        )}
      </div>

      {/* Alarmes Ativos */}
      <section className="surface-card overflow-hidden">
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: 'var(--color-border)' }}
        >
          <div className="flex items-center gap-2 text-sm font-bold">
            <Bell className="h-4 w-4" style={{ color: activeAlarms.length > 0 ? 'var(--color-alarm)' : 'var(--color-text-muted)' }} />
            Alarmes Ativos e Pendentes ({activeAlarms.length})
          </div>
        </div>

        {activeAlarms.length === 0 ? (
          <div className="p-8 text-center text-sm" style={{ color: 'var(--color-text-muted)' }}>
            Nenhum alarme ativo ou pendente de reconhecimento.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr
                  className="border-b text-[11px] uppercase tracking-wider"
                  style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
                >
                  <th className="px-5 py-3">Canal</th>
                  <th className="px-4 py-3">Descrição</th>
                  <th className="px-4 py-3">Estado ISA-18.2</th>
                  <th className="px-4 py-3">Início</th>
                  <th className="px-4 py-3">Valor de Pico</th>
                  <th className="px-5 py-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
                {activeAlarms.map((a) => (
                  <tr key={a.id} style={{ borderColor: 'var(--color-border)' }}>
                    <td className="px-5 py-3.5 font-telemetry font-bold">CH{a.slot}</td>
                    <td className="px-4 py-3.5 font-medium">{a.message}</td>
                    <td className="px-4 py-3.5">
                      <AlarmStateBadge state={a.state} />
                    </td>
                    <td className="px-4 py-3.5 font-telemetry">{formatDateTimePtBR(a.startedAt)}</td>
                    <td className="px-4 py-3.5 font-telemetry font-semibold">
                      {a.peakValue !== null ? `${formatNumberPtBR(a.peakValue, 1)} ${a.unit ?? ''}` : '—'}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {(a.state === 'active_unacked' || a.state === 'cleared_unacked') ? (
                        <button
                          type="button"
                          onClick={() => void ackAlarm(a.id, 'pc', 'Operador')}
                          className="rounded-xl px-3 py-1.5 text-xs font-semibold"
                          style={{
                            backgroundColor: 'var(--color-accent)',
                            color: 'var(--color-accent-on)',
                          }}
                        >
                          Reconhecer
                        </button>
                      ) : (
                        <span className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                          Por {a.ackedBy}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Histórico Completo de Eventos */}
      <section className="surface-card overflow-hidden">
        <div
          className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5"
          style={{ borderColor: 'var(--color-border)' }}
        >
          <div className="flex items-center gap-2 text-sm font-bold">
            <Filter className="h-4 w-4" style={{ color: 'var(--color-accent)' }} />
            Histórico de Eventos ({historyAlarms.length})
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={slotFilter}
              onChange={(e) => setSlotFilter(e.target.value)}
              className="rounded-xl border px-3 py-1.5 font-medium"
              style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
            >
              <option value="all">Todos os canais</option>
              {[1, 2, 3, 4, 5, 6].map((s) => (
                <option key={s} value={String(s)}>
                  Canal CH{s}
                </option>
              ))}
            </select>

            <select
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              className="rounded-xl border px-3 py-1.5 font-medium"
              style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
            >
              <option value="all">Todos os estados</option>
              <option value="active_unacked">Ativo não reconhecido</option>
              <option value="active_acked">Ativo reconhecido</option>
              <option value="cleared_unacked">Normalizado (pendente)</option>
              <option value="normal">Normalizado</option>
            </select>
          </div>
        </div>

        {historyAlarms.length === 0 ? (
          <div className="p-8 text-center text-sm" style={{ color: 'var(--color-text-muted)' }}>
            Nenhum evento registrado ainda. Use &ldquo;Injetar falhas&rdquo; no topo para testar o ciclo ISA-18.2.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr
                  className="border-b text-[11px] uppercase tracking-wider"
                  style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
                >
                  <th className="px-5 py-3">Canal</th>
                  <th className="px-4 py-3">Evento</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3">Início</th>
                  <th className="px-4 py-3">Reconhecimento</th>
                  <th className="px-4 py-3">Normalização</th>
                  <th className="px-5 py-3 text-right">Pico</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
                {historyAlarms.map((a) => (
                  <tr key={a.id} style={{ borderColor: 'var(--color-border)' }}>
                    <td className="px-5 py-3 font-telemetry font-bold">CH{a.slot}</td>
                    <td className="px-4 py-3 font-medium">{a.message}</td>
                    <td className="px-4 py-3">
                      <AlarmStateBadge state={a.state} />
                    </td>
                    <td className="px-4 py-3 font-telemetry">{formatDateTimePtBR(a.startedAt)}</td>
                    <td className="px-4 py-3 font-telemetry">
                      {a.ackedAt ? `${formatDateTimePtBR(a.ackedAt)} (${a.ackedBy})` : '—'}
                    </td>
                    <td className="px-4 py-3 font-telemetry">{formatDateTimePtBR(a.clearedAt)}</td>
                    <td className="px-5 py-3 text-right font-telemetry font-semibold">
                      {a.peakValue !== null ? `${formatNumberPtBR(a.peakValue, 1)} ${a.unit ?? ''}` : '—'}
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
