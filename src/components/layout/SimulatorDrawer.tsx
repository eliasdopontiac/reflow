import { useState } from 'react';
import { Clock, Flame, Snowflake, Unplug, WifiOff, Wrench, X } from 'lucide-react';
import { mockProviderInstance } from '@/store/useReflowStore';

/**
 * Painel de injeção de falhas do simulador (Fase 1) para validar alarmes ISA-18.2,
 * histerese, stale, desconexão USB, falha de sensor e capacidades de vibração.
 */
export function SimulatorDrawer({ onClose }: { onClose: () => void }) {
  const [slot, setSlot] = useState(4);
  const [, setTick] = useState(0);
  const refresh = () => setTick((n) => n + 1);

  const faults = mockProviderInstance.faults;

  return (
    <div
      className="border-b px-6 py-3.5"
      style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
    >
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold mr-1">Simulador (Testes):</span>

          <div className="inline-flex items-center gap-1 rounded-xl border p-1" style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface)' }}>
            {[1, 2, 3, 4, 5, 6].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSlot(s)}
                className="rounded-lg px-2 py-1 font-telemetry font-semibold"
                style={{
                  backgroundColor: slot === s ? 'var(--color-accent)' : 'transparent',
                  color: slot === s ? 'var(--color-accent-on)' : 'var(--color-text-muted)',
                }}
              >
                CH{s}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              mockProviderInstance.setSlotTempOverride(slot, faults.tempOverride[slot] === 83.5 ? null : 83.5);
              refresh();
            }}
            className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 font-semibold"
            style={{
              backgroundColor: faults.tempOverride[slot] === 83.5 ? 'var(--color-alarm-bg)' : 'var(--color-surface)',
              borderColor: faults.tempOverride[slot] === 83.5 ? 'var(--color-alarm)' : 'var(--color-border)',
              color: faults.tempOverride[slot] === 83.5 ? 'var(--color-alarm)' : 'var(--color-text)',
            }}
          >
            <Flame className="h-3.5 w-3.5" />
            HIHI 83,5 °C
          </button>

          <button
            type="button"
            onClick={() => {
              mockProviderInstance.setSlotTempOverride(slot, faults.tempOverride[slot] === 77.2 ? null : 77.2);
              refresh();
            }}
            className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 font-semibold"
            style={{
              backgroundColor: faults.tempOverride[slot] === 77.2 ? 'var(--color-warn-bg)' : 'var(--color-surface)',
              borderColor: faults.tempOverride[slot] === 77.2 ? 'var(--color-warn)' : 'var(--color-border)',
              color: faults.tempOverride[slot] === 77.2 ? 'var(--color-warn)' : 'var(--color-text)',
            }}
          >
            <Flame className="h-3.5 w-3.5" />
            HI 77,2 °C
          </button>

          <button
            type="button"
            onClick={() => {
              mockProviderInstance.setSlotTempOverride(slot, faults.tempOverride[slot] === 34.0 ? null : 34.0);
              refresh();
            }}
            className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 font-semibold"
            style={{
              backgroundColor: faults.tempOverride[slot] === 34.0 ? 'var(--color-info-bg)' : 'var(--color-surface)',
              borderColor: faults.tempOverride[slot] === 34.0 ? 'var(--color-info)' : 'var(--color-border)',
              color: faults.tempOverride[slot] === 34.0 ? 'var(--color-info)' : 'var(--color-text)',
            }}
          >
            <Snowflake className="h-3.5 w-3.5" />
            34 °C
          </button>

          <button
            type="button"
            onClick={() => {
              mockProviderInstance.toggleSlotOffline(slot);
              refresh();
            }}
            className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 font-semibold"
            style={{
              backgroundColor: faults.offlineSlots[slot] ? 'var(--color-alarm-bg)' : 'var(--color-surface)',
              borderColor: faults.offlineSlots[slot] ? 'var(--color-alarm)' : 'var(--color-border)',
              color: faults.offlineSlots[slot] ? 'var(--color-alarm)' : 'var(--color-text)',
            }}
          >
            <Unplug className="h-3.5 w-3.5" />
            USB Offline
          </button>

          <button
            type="button"
            onClick={() => {
              mockProviderInstance.toggleSlotStale(slot);
              refresh();
            }}
            className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 font-semibold"
            style={{
              backgroundColor: faults.staleSlots[slot] ? 'var(--color-warn-bg)' : 'var(--color-surface)',
              borderColor: faults.staleSlots[slot] ? 'var(--color-warn)' : 'var(--color-border)',
              color: faults.staleSlots[slot] ? 'var(--color-warn)' : 'var(--color-text)',
            }}
          >
            <Clock className="h-3.5 w-3.5" />
            Dado parado
          </button>

          <button
            type="button"
            onClick={() => {
              mockProviderInstance.toggleSensorFault(slot);
              refresh();
            }}
            className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 font-semibold"
            style={{
              backgroundColor: faults.sensorFaultSlots[slot] ? 'var(--color-alarm-bg)' : 'var(--color-surface)',
              borderColor: faults.sensorFaultSlots[slot] ? 'var(--color-alarm)' : 'var(--color-border)',
              color: faults.sensorFaultSlots[slot] ? 'var(--color-alarm)' : 'var(--color-text)',
            }}
          >
            <Wrench className="h-3.5 w-3.5" />
            Falha sensor
          </button>

          <button
            type="button"
            onClick={() => {
              mockProviderInstance.setFault({ piDisconnected: !faults.piDisconnected });
              refresh();
            }}
            className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 font-semibold"
            style={{
              backgroundColor: faults.piDisconnected ? 'var(--color-alarm-bg)' : 'var(--color-surface)',
              borderColor: faults.piDisconnected ? 'var(--color-alarm)' : 'var(--color-border)',
              color: faults.piDisconnected ? 'var(--color-alarm)' : 'var(--color-text)',
            }}
          >
            <WifiOff className="h-3.5 w-3.5" />
            Queda Pi
          </button>

          <select
            value={faults.vibMode}
            onChange={(e) => {
              mockProviderInstance.setFault({
                vibMode: e.target.value as 'scalar' | 'triaxial' | 'spectrum',
              });
              refresh();
            }}
            className="rounded-xl border px-2.5 py-1.5 font-medium"
            style={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
            aria-label="Modo de vibração simulado"
          >
            <option value="spectrum">Vib: Escalar + Triaxial + FFT</option>
            <option value="triaxial">Vib: Escalar + Triaxial</option>
            <option value="scalar">Vib: Apenas Escalar (RMS)</option>
          </select>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1"
          style={{ color: 'var(--color-text-muted)' }}
          aria-label="Fechar painel do simulador"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
