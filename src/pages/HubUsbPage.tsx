import { useState } from 'react';
import { AlertTriangle, Check, Edit3, Lightbulb, ShieldAlert, Usb, X } from 'lucide-react';
import { NodeStatusBadge } from '@/components/ui/StatusBadge';
import { formatDuration, formatNumberPtBR, formatTimePtBR } from '@/lib/format';
import { useReflowStore } from '@/store/useReflowStore';

export function HubUsbPage() {
  const nodes = useReflowStore((s) => s.nodes);
  const config = useReflowStore((s) => s.config);
  const diagnostics = useReflowStore((s) => s.diagnostics);
  const hub = useReflowStore((s) => s.hub);
  const invalidPacketCount = useReflowStore((s) => s.invalidPacketCount);
  const lastInvalidReason = useReflowStore((s) => s.lastInvalidReason);
  const lastMessageTs = useReflowStore((s) => s.lastMessageTs);
  const updateConfig = useReflowStore((s) => s.updateConfig);
  const identifyNode = useReflowStore((s) => s.identifyNode);

  const [editingSlot, setEditingSlot] = useState<number | null>(null);
  const [draftLabel, setDraftLabel] = useState('');
  const [identifiedSlot, setIdentifiedSlot] = useState<number | null>(null);

  const startEdit = (slot: number, currentLabel: string) => {
    setEditingSlot(slot);
    setDraftLabel(currentLabel);
  };

  const saveEdit = async () => {
    if (!config || editingSlot === null) return;
    const trimmed = draftLabel.trim();
    if (!trimmed) return;
    const next = structuredClone(config);
    const target = next.nodes.find((n) => n.slot === editingSlot);
    if (target) {
      target.label = trimmed;
      await updateConfig(next, 'Operador');
    }
    setEditingSlot(null);
  };

  const triggerIdentify = async (slot: number, nodeId: string) => {
    const ok = await identifyNode(nodeId);
    if (ok) {
      setIdentifiedSlot(slot);
      setTimeout(() => {
        setIdentifiedSlot((cur) => (cur === slot ? null : cur));
      }, 3000);
    }
  };

  const now = lastMessageTs ?? Date.now();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Hub USB & Sensores (6× ESP32)</h1>
          <p className="text-sm mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
            Identificação estável por porta física (<code className="font-telemetry">/dev/reflow/slotN</code>) e chip ID do firmware
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <div className="surface-card flex items-center gap-2 px-3.5 py-2">
            <Usb className="h-4 w-4" style={{ color: 'var(--color-accent)' }} />
            <span className="font-telemetry font-semibold">
              {hub.connected} / {hub.expected} portas ativas
            </span>
          </div>
          {invalidPacketCount > 0 && (
            <div
              className="flex items-center gap-1.5 rounded-2xl border px-3.5 py-2 font-semibold"
              style={{
                backgroundColor: 'var(--color-warn-bg)',
                borderColor: 'var(--color-warn)',
                color: 'var(--color-warn)',
              }}
              title={lastInvalidReason ?? undefined}
            >
              <ShieldAlert className="h-4 w-4" />
              {invalidPacketCount} pacote(s) inválido(s) descartado(s)
            </div>
          )}
        </div>
      </div>

      {/* Cards de diagnóstico físico agrupados por Região (TOP + BOT) */}
      <div className="space-y-5">
        {[1, 2, 3].map((regionNum) => {
          const regionNodes = (config?.nodes ?? []).filter((n) => n.region === regionNum);
          return (
            <div key={regionNum} className="space-y-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold tracking-tight">Região 0{regionNum}</h2>
                <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  Par Motor TOP &amp; Motor BOT
                </span>
              </div>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {regionNodes.map((cfg) => {
                  const node = nodes.find((n) => n.slot === cfg.slot);
                  const diag = diagnostics[cfg.slot];
                  const status = node?.status ?? 'offline';
                  const uptimeMs =
                    diag?.connectedSinceTs && status === 'online' ? Math.max(0, now - diag.connectedSinceTs) : 0;

                  return (
                    <div key={cfg.slot} className="surface-card p-5 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className="font-telemetry rounded-md px-1.5 py-0.5 text-xs font-bold uppercase"
                              style={{ backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' }}
                            >
                              {cfg.position}
                            </span>
                            <span className="font-telemetry text-xs" style={{ color: 'var(--color-text-muted)' }}>
                              SLOT {cfg.slot} · {cfg.usbPath}
                            </span>
                          </div>

                          {editingSlot === cfg.slot ? (
                            <div className="mt-2 flex items-center gap-2">
                              <input
                                type="text"
                                value={draftLabel}
                                maxLength={40}
                                onChange={(e) => setDraftLabel(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void saveEdit();
                                  if (e.key === 'Escape') setEditingSlot(null);
                                }}
                                className="w-full rounded-xl border px-3 py-1.5 text-sm font-medium outline-none"
                                style={{
                                  backgroundColor: 'var(--color-surface-2)',
                                  borderColor: 'var(--color-accent)',
                                }}
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => void saveEdit()}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
                                style={{ backgroundColor: 'var(--color-accent)' }}
                                aria-label="Salvar nome"
                              >
                                <Check className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingSlot(null)}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border"
                                style={{ borderColor: 'var(--color-border)' }}
                                aria-label="Cancelar edição"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          ) : (
                            <div className="mt-1 flex items-center gap-2">
                              <h3 className="truncate text-base font-bold">{cfg.label}</h3>
                              <button
                                type="button"
                                onClick={() => startEdit(cfg.slot, cfg.label)}
                                className="rounded-lg p-1 opacity-70 hover:opacity-100"
                                title="Renomear canal (atualiza PC e Display 7&quot;)"
                                style={{ color: 'var(--color-text-muted)' }}
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        <NodeStatusBadge status={status} quality={node?.temperature.quality} />
                      </div>

                      {cfg.slotMismatch && (
                        <div
                          className="flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold"
                          style={{
                            backgroundColor: 'var(--color-warn-bg)',
                            borderColor: 'var(--color-warn)',
                            color: 'var(--color-warn)',
                          }}
                        >
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          Nó trocado de porta: chip ID diferente do cadastrado para o Slot {cfg.slot}.
                        </div>
                      )}

                      <div
                        className="grid grid-cols-2 gap-3 rounded-2xl p-3.5 sm:grid-cols-4"
                        style={{ backgroundColor: 'var(--color-surface-2)' }}
                      >
                        <div>
                          <div className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                            Chip ID (nodeId)
                          </div>
                          <div className="font-telemetry text-xs font-semibold truncate mt-0.5" title={cfg.nodeId}>
                            {cfg.nodeId}
                          </div>
                        </div>

                        <div>
                          <div className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                            Taxa / Firmware
                          </div>
                          <div className="font-telemetry text-xs font-semibold mt-0.5">
                            {node?.sampleRateHz ?? 0} Hz · v{node?.fw ?? '—'}
                          </div>
                        </div>

                        <div>
                          <div className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                            Perda (seq)
                          </div>
                          <div
                            className="font-telemetry text-xs font-semibold mt-0.5"
                            style={{
                              color: (diag?.lossPct ?? 0) > 1 ? 'var(--color-warn)' : 'var(--color-text)',
                            }}
                          >
                            {formatNumberPtBR(diag?.lossPct ?? 0, 2)}% ({diag?.droppedFrames ?? 0})
                          </div>
                        </div>

                        <div>
                          <div className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                            Uptime / Último pct
                          </div>
                          <div className="font-telemetry text-xs font-semibold mt-0.5">
                            {status === 'online' ? formatDuration(uptimeMs) : '—'} ·{' '}
                            {formatTimePtBR(node?.lastSeenTs)}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-medium" style={{ color: 'var(--color-text-muted)' }}>
                            Capacidades:
                          </span>
                          <span
                            className="rounded-lg px-2 py-0.5 font-medium"
                            style={{ backgroundColor: 'var(--color-surface-2)' }}
                          >
                            Temperatura (°C)
                          </span>
                          {(node?.vibration?.capabilities ?? []).map((cap) => (
                            <span
                              key={cap}
                              className="rounded-lg px-2 py-0.5 font-medium"
                              style={{ backgroundColor: 'var(--color-surface-2)' }}
                            >
                              {cap === 'scalar'
                                ? 'Vib RMS'
                                : cap === 'triaxial'
                                  ? 'Triaxial X/Y/Z'
                                  : 'Espectro FFT'}
                            </span>
                          ))}
                        </div>

                        <button
                          type="button"
                          disabled={status !== 'online'}
                          onClick={() => void triggerIdentify(cfg.slot, cfg.nodeId)}
                          className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                          style={{
                            backgroundColor:
                              identifiedSlot === cfg.slot
                                ? 'var(--color-accent-soft)'
                                : 'var(--color-surface-2)',
                            borderColor:
                              identifiedSlot === cfg.slot ? 'var(--color-accent)' : 'var(--color-border)',
                            color:
                              identifiedSlot === cfg.slot ? 'var(--color-accent)' : 'var(--color-text)',
                          }}
                        >
                          <Lightbulb className="h-3.5 w-3.5" />
                          {identifiedSlot === cfg.slot ? 'LED piscando (10s)…' : 'Identificar LED'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
