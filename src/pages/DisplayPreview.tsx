import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Flame, Monitor, Moon, Sun, Unplug, WifiOff } from 'lucide-react';
import { mockProviderInstance } from '@/store/useReflowStore';
import { DisplayKiosk } from './DisplayKiosk';

const PRESETS = [
  { id: '800x480', label: '800 × 480 (Oficial 7" v1)', width: 800, height: 480 },
  { id: '1024x600', label: '1024 × 600 (HDMI 7")', width: 1024, height: 600 },
  { id: '1280x720', label: '1280 × 720 (Touch Display 2)', width: 1280, height: 720 },
] as const;

export function DisplayPreview() {
  const [presetId, setPresetId] = useState<(typeof PRESETS)[number]['id']>('800x480');
  const [previewTheme, setPreviewTheme] = useState<'dark' | 'light'>('dark');
  const [, setForceTick] = useState(0);

  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];

  const refresh = () => setForceTick((n) => n + 1);

  return (
    <div
      className="flex min-h-screen flex-col items-center gap-5 p-6"
      style={{ backgroundColor: 'var(--color-bg)', color: 'var(--color-text)' }}
    >
      {/* Barra superior de controle */}
      <div className="surface-card flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-medium"
            style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-2)' }}
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar ao PC
          </Link>
          <div className="flex items-center gap-2">
            <Monitor className="h-4 w-4" style={{ color: 'var(--color-accent)' }} />
            <span className="text-sm font-semibold">Simulador do Display 7&quot;</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPresetId(p.id)}
              className="rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors"
              style={{
                backgroundColor:
                  presetId === p.id ? 'var(--color-accent)' : 'var(--color-surface-2)',
                borderColor: presetId === p.id ? 'var(--color-accent)' : 'var(--color-border)',
                color: presetId === p.id ? 'var(--color-accent-on)' : 'var(--color-text)',
              }}
            >
              {p.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setPreviewTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold"
            style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-2)' }}
          >
            {previewTheme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {previewTheme === 'dark' ? 'Tema claro' : 'Tema escuro'}
          </button>
        </div>
      </div>

      {/* Atalhos rápidos de injeção de falha para validar o Kiosk */}
      <div className="surface-card flex w-full max-w-6xl flex-wrap items-center gap-2 px-4 py-2.5 text-xs">
        <span className="font-semibold mr-1" style={{ color: 'var(--color-text-muted)' }}>
          Testes rápidos (Simulador):
        </span>
        <button
          type="button"
          onClick={() => {
            const cur = mockProviderInstance.faults.tempOverride[4];
            mockProviderInstance.setSlotTempOverride(4, cur ? null : 83.5);
            refresh();
          }}
          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-medium"
          style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-2)' }}
        >
          <Flame className="h-3.5 w-3.5" style={{ color: 'var(--color-alarm)' }} />
          {mockProviderInstance.faults.tempOverride[4] ? 'Normalizar CH4' : 'Sobretemp. CH4 (83,5 °C)'}
        </button>

        <button
          type="button"
          onClick={() => {
            mockProviderInstance.toggleSlotOffline(2);
            refresh();
          }}
          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-medium"
          style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-2)' }}
        >
          <Unplug className="h-3.5 w-3.5" style={{ color: 'var(--color-alarm)' }} />
          {mockProviderInstance.faults.offlineSlots[2] ? 'Reconectar USB CH2' : 'Desconectar USB CH2'}
        </button>

        <button
          type="button"
          onClick={() => {
            mockProviderInstance.setFault({
              piDisconnected: !mockProviderInstance.faults.piDisconnected,
            });
            refresh();
          }}
          className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-medium"
          style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-2)' }}
        >
          <WifiOff className="h-3.5 w-3.5" style={{ color: 'var(--color-warn)' }} />
          {mockProviderInstance.faults.piDisconnected ? 'Restaurar Pi' : 'Simular queda da Pi'}
        </button>
      </div>

      {/* Moldura exata da tela de 7" */}
      <div className="overflow-auto max-w-full pb-6">
        <div
          className="rounded-[28px] border-[10px] shadow-2xl overflow-hidden"
          style={{
            width: preset.width + 20,
            height: preset.height + 20,
            borderColor: '#1f2128',
            backgroundColor: '#000000',
          }}
        >
          <div style={{ width: preset.width, height: preset.height }}>
            <DisplayKiosk embeddedTheme={previewTheme} />
          </div>
        </div>
      </div>
    </div>
  );
}
