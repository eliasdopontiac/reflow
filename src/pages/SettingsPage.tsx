import { useEffect, useState } from 'react';
import { Check, Clock, Radio, Save, ShieldCheck } from 'lucide-react';
import type { SystemConfig } from '@/core/contract';
import { formatDateTimePtBR } from '@/lib/format';
import { useReflowStore } from '@/store/useReflowStore';

export function SettingsPage() {
  const config = useReflowStore((s) => s.config);
  const clock = useReflowStore((s) => s.clock);
  const providerKind = useReflowStore((s) => s.providerKind);
  const wsUrl = useReflowStore((s) => s.wsUrl);
  const updateConfig = useReflowStore((s) => s.updateConfig);
  const syncClockWithPc = useReflowStore((s) => s.syncClockWithPc);
  const switchProvider = useReflowStore((s) => s.switchProvider);

  const [draft, setDraft] = useState<SystemConfig | null>(null);
  const [wsInput, setWsInput] = useState(wsUrl);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    if (config && !draft) {
      setDraft(structuredClone(config));
    }
  }, [config, draft]);

  const handleSave = async () => {
    if (!draft) return;
    const ok = await updateConfig(draft, 'Engenharia');
    if (ok) {
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
    }
  };

  const applyFirstToAll = () => {
    if (!draft || draft.nodes.length === 0) return;
    const base = structuredClone(draft.nodes[0].thresholds);
    setDraft({
      ...draft,
      nodes: draft.nodes.map((n) => ({ ...n, thresholds: structuredClone(base) })),
    });
  };

  if (!draft) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Configurações do Sistema</h1>
          <p className="text-sm mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
            Alterações salvas no back-end da Raspberry Pi e replicadas automaticamente no Display 7&quot;
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold"
          style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-accent-on)' }}
        >
          {savedToast ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
          {savedToast ? 'Salvo na Pi' : 'Salvar alterações'}
        </button>
      </div>

      {/* Conexão & Relógio */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="surface-card p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Radio className="h-4 w-4" style={{ color: 'var(--color-accent)' }} />
            Fonte de Dados (Adaptador)
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => switchProvider('mock')}
              className="rounded-xl border px-3.5 py-2 text-xs font-semibold"
              style={{
                backgroundColor:
                  providerKind === 'mock' ? 'var(--color-accent)' : 'var(--color-surface-2)',
                borderColor:
                  providerKind === 'mock' ? 'var(--color-accent)' : 'var(--color-border)',
                color: providerKind === 'mock' ? 'var(--color-accent-on)' : 'var(--color-text)',
              }}
            >
              Simulador Local (6× ESP32)
            </button>
            <button
              type="button"
              onClick={() => switchProvider('websocket', wsInput)}
              className="rounded-xl border px-3.5 py-2 text-xs font-semibold"
              style={{
                backgroundColor:
                  providerKind === 'websocket' ? 'var(--color-accent)' : 'var(--color-surface-2)',
                borderColor:
                  providerKind === 'websocket' ? 'var(--color-accent)' : 'var(--color-border)',
                color:
                  providerKind === 'websocket' ? 'var(--color-accent-on)' : 'var(--color-text)',
              }}
            >
              WebSocket Raspberry Pi
            </button>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
              Endpoint WebSocket da Pi (IP fixo Ethernet sugerido: 192.168.50.1)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={wsInput}
                onChange={(e) => setWsInput(e.target.value)}
                className="font-telemetry flex-1 rounded-xl border px-3 py-2 text-xs outline-none"
                style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
              />
              {providerKind === 'websocket' && (
                <button
                  type="button"
                  onClick={() => switchProvider('websocket', wsInput)}
                  className="rounded-xl border px-3 py-2 text-xs font-semibold"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  Reconectar
                </button>
              )}
            </div>
          </div>
        </section>

        <section className="surface-card p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Clock className="h-4 w-4" style={{ color: 'var(--color-accent)' }} />
            Relógio da Raspberry Pi & Unidades
          </div>

          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3.5 text-xs"
            style={{ backgroundColor: 'var(--color-surface-2)' }}
          >
            <div>
              <div className="font-semibold">
                Status: {clock.synced ? 'Sincronizado' : 'Não sincronizado (Pi sem RTC)'}
              </div>
              <div className="font-telemetry text-[11px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                Última sincronização: {formatDateTimePtBR(clock.lastSyncedAt)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void syncClockWithPc('Engenharia')}
              className="rounded-xl px-3 py-2 text-xs font-semibold"
              style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-accent-on)' }}
            >
              Sincronizar com este PC
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium" style={{ color: 'var(--color-text-muted)' }}>
                Unidade de aceleração
              </span>
              <select
                value={draft.displayAccelUnit}
                onChange={(e) =>
                  setDraft({ ...draft, displayAccelUnit: e.target.value as 'g' | 'm/s2' })
                }
                className="w-full rounded-xl border px-3 py-2 font-semibold"
                style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
              >
                <option value="g">g (aceleração)</option>
                <option value="m/s2">m/s² (aceleração)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium" style={{ color: 'var(--color-text-muted)' }}>
                Timeout dado parado (ms)
              </span>
              <input
                type="number"
                min={500}
                step={500}
                value={draft.staleTimeoutMs}
                onChange={(e) =>
                  setDraft({ ...draft, staleTimeoutMs: Math.max(500, Number(e.target.value)) })
                }
                className="font-telemetry w-full rounded-xl border px-3 py-2"
                style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
              />
            </label>
          </div>
        </section>
      </div>

      {/* Limites Térmicos e de Vibração por Canal */}
      <section className="surface-card overflow-hidden">
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5"
          style={{ borderColor: 'var(--color-border)' }}
        >
          <div>
            <h2 className="text-sm font-bold">Limites de Alarme por Canal (ISA-18.2)</h2>
            <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              Regra única aplicada em gráficos, cards e alarmes (padrão 40–75–80 °C, histerese 1 °C, atraso 10 s · leitura 5 s)
            </p>
          </div>
          <button
            type="button"
            onClick={applyFirstToAll}
            className="rounded-xl border px-3 py-1.5 text-xs font-semibold"
            style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
          >
            Copiar limites do CH1 para todos
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr
                className="border-b text-[11px] uppercase tracking-wider"
                style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
              >
                <th className="px-5 py-3">Canal</th>
                <th className="px-3 py-3">Faixa Mín (°C)</th>
                <th className="px-3 py-3">Pré-alarme HI (°C)</th>
                <th className="px-3 py-3">Crítico HIHI (°C)</th>
                <th className="px-3 py-3">Histerese (°C)</th>
                <th className="px-3 py-3">Atraso (ms)</th>
                <th className="px-5 py-3">Alarme Vibração</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
              {draft.nodes.map((node, idx) => {
                const updateTh = (patch: Partial<typeof node.thresholds>) => {
                  const nextNodes = draft.nodes.map((n, i) =>
                    i === idx ? { ...n, thresholds: { ...n.thresholds, ...patch } } : n,
                  );
                  setDraft({ ...draft, nodes: nextNodes });
                };

                return (
                  <tr key={node.slot} style={{ borderColor: 'var(--color-border)' }}>
                    <td className="px-5 py-3 font-semibold whitespace-nowrap">
                      <span className="font-telemetry mr-1.5" style={{ color: 'var(--color-accent)' }}>
                        CH{node.slot}
                      </span>
                      {node.label}
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        step="0.5"
                        value={node.thresholds.tempLowInfoC}
                        onChange={(e) => updateTh({ tempLowInfoC: Number(e.target.value) })}
                        className="font-telemetry w-20 rounded-lg border px-2 py-1"
                        style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        step="0.5"
                        value={node.thresholds.tempHiC}
                        onChange={(e) => updateTh({ tempHiC: Number(e.target.value) })}
                        className="font-telemetry w-20 rounded-lg border px-2 py-1"
                        style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        step="0.5"
                        value={node.thresholds.tempHihiC}
                        onChange={(e) => updateTh({ tempHihiC: Number(e.target.value) })}
                        className="font-telemetry w-20 rounded-lg border px-2 py-1"
                        style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={node.thresholds.tempHysteresisC}
                        onChange={(e) => updateTh({ tempHysteresisC: Math.max(0, Number(e.target.value)) })}
                        className="font-telemetry w-20 rounded-lg border px-2 py-1"
                        style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        min="0"
                        step="500"
                        value={node.thresholds.alarmDelayMs}
                        onChange={(e) => updateTh({ alarmDelayMs: Math.max(0, Number(e.target.value)) })}
                        className="font-telemetry w-24 rounded-lg border px-2 py-1"
                        style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
                      />
                    </td>
                    <td className="px-5 py-2.5">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={node.thresholds.vibEnabled}
                          onChange={(e) =>
                            updateTh({
                              vibEnabled: e.target.checked,
                              vibHi: e.target.checked ? (node.thresholds.vibHi ?? 1.5) : node.thresholds.vibHi,
                              vibHihi: e.target.checked ? (node.thresholds.vibHihi ?? 2.5) : node.thresholds.vibHihi,
                            })
                          }
                        />
                        <span style={{ color: 'var(--color-text-muted)' }}>
                          {node.thresholds.vibEnabled ? 'Ativo' : 'Desabilitado'}
                        </span>
                      </label>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Registro de Auditoria */}
      <section className="surface-card overflow-hidden">
        <div
          className="flex items-center gap-2 border-b px-5 py-3.5 text-sm font-bold"
          style={{ borderColor: 'var(--color-border)' }}
        >
          <ShieldCheck className="h-4 w-4" style={{ color: 'var(--color-accent)' }} />
          Registro de Alterações (Auditoria na Pi)
        </div>
        <div className="divide-y text-xs" style={{ borderColor: 'var(--color-border)' }}>
          {(config?.auditLog ?? []).slice(0, 10).map((entry) => (
            <div
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5"
              style={{ borderColor: 'var(--color-border)' }}
            >
              <div>
                <span className="font-semibold">{entry.actor}</span>{' '}
                <span style={{ color: 'var(--color-text-muted)' }}>({entry.source})</span> —{' '}
                {entry.summary}
              </div>
              <span className="font-telemetry" style={{ color: 'var(--color-text-muted)' }}>
                {formatDateTimePtBR(entry.ts)}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
