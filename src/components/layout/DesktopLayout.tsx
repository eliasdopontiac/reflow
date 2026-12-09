import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  Bell,
  Clock,
  Cpu,
  FlaskConical,
  History,
  LayoutDashboard,
  Menu,
  Monitor,
  Moon,
  Radio,
  Settings,
  Sun,
  Usb,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { ConnectionBanner } from '@/components/ui/ConnectionBanner';
import { cn } from '@/lib/cn';
import { formatTimePtBR } from '@/lib/format';
import { useReflowStore } from '@/store/useReflowStore';
import { SimulatorDrawer } from './SimulatorDrawer';

const NAV_ITEMS = [
  { to: '/', label: 'Visão Geral', icon: LayoutDashboard, end: true },
  { to: '/telemetria', label: 'Telemetria', icon: Activity, end: false },
  { to: '/hub', label: 'Hub USB & Sensores', icon: Usb, end: false },
  { to: '/alarmes', label: 'Alarmes', icon: Bell, end: false },
  { to: '/historico', label: 'Histórico & CSV', icon: History, end: false },
  { to: '/configuracoes', label: 'Configurações', icon: Settings, end: false },
];

export function DesktopLayout() {
  const alarms = useReflowStore((s) => s.alarms);
  const hub = useReflowStore((s) => s.hub);
  const clock = useReflowStore((s) => s.clock);
  const sessions = useReflowStore((s) => s.sessions);
  const connectionStatus = useReflowStore((s) => s.connectionStatus);
  const lastMessageTs = useReflowStore((s) => s.lastMessageTs);
  const providerKind = useReflowStore((s) => s.providerKind);
  const theme = useReflowStore((s) => s.theme);
  const setTheme = useReflowStore((s) => s.setTheme);
  const syncClockWithPc = useReflowStore((s) => s.syncClockWithPc);

  const [simOpen, setSimOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const unackedCount = alarms.filter(
    (a) => a.state === 'active_unacked' || a.state === 'cleared_unacked',
  ).length;
  const activeSession = sessions.find((s) => s.active);

  return (
    <div
      className="flex min-h-screen w-full"
      style={{ backgroundColor: 'var(--color-bg)', color: 'var(--color-text)' }}
    >
      {/* Overlay mobile/tablet da sidebar */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar esquerda (fixa em lg+, drawer em telas menores) */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex h-screen w-64 shrink-0 flex-col justify-between border-r p-4 transition-transform duration-150 lg:sticky lg:top-0 lg:translate-x-0',
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full',
        )}
        style={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
      >
        <div className="space-y-6">
          {/* Marca Samsung Blue */}
          <div className="flex items-center justify-between px-2 pt-1">
            <div className="flex items-center gap-3">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-2xl text-lg font-bold tracking-tight"
                style={{ backgroundColor: 'var(--color-blue-700)', color: '#ffffff' }}
              >
                R
              </div>
              <div>
                <div className="text-base font-bold tracking-tight leading-none">Reflow</div>
                <div className="text-[11px] font-medium mt-1" style={{ color: 'var(--color-text-muted)' }}>
                  RPi 4B · 6× ESP32 USB
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="rounded-xl p-1.5 lg:hidden"
              style={{ color: 'var(--color-text-muted)' }}
              aria-label="Fechar menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Navegação principal */}
          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isAlarms = item.to === '/alarmes';
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileNavOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-colors',
                      isActive ? 'font-semibold' : 'hover:opacity-90',
                    )
                  }
                  style={({ isActive }) => ({
                    backgroundColor: isActive ? 'var(--color-accent-soft)' : 'transparent',
                    color: isActive ? 'var(--color-accent)' : 'var(--color-text-muted)',
                  })}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </span>
                  {isAlarms && unackedCount > 0 && (
                    <span
                      className="font-telemetry rounded-full px-2 py-0.5 text-[11px] font-bold text-white"
                      style={{ backgroundColor: 'var(--color-alarm)' }}
                    >
                      {unackedCount}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* Rodapé da sidebar: Display 7" e fonte de dados */}
        <div className="space-y-2.5 border-t pt-4" style={{ borderColor: 'var(--color-border)' }}>
          <Link
            to="/display-preview"
            className="flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs font-semibold transition-colors"
            style={{
              backgroundColor: 'var(--color-surface-2)',
              borderColor: 'var(--color-border)',
              color: 'var(--color-text)',
            }}
          >
            <span className="flex items-center gap-2">
              <Monitor className="h-4 w-4" style={{ color: 'var(--color-accent)' }} />
              Preview Display 7&quot;
            </span>
            <span className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
              3 res.
            </span>
          </Link>

          <Link
            to="/display"
            className="flex items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-medium"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <Cpu className="h-3.5 w-3.5" />
            Abrir rota Kiosk (/display)
          </Link>

          <div
            className="flex items-center justify-between rounded-2xl px-3 py-2 text-[11px]"
            style={{ backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text-muted)' }}
          >
            <span className="flex items-center gap-1.5 font-medium">
              <Radio className="h-3.5 w-3.5" style={{ color: 'var(--color-accent)' }} />
              {providerKind === 'mock' ? 'Simulador local' : 'WebSocket Pi'}
            </span>
            <span className="font-telemetry">v1</span>
          </div>
        </div>
      </aside>

      {/* Área principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Cabeçalho superior */}
        <header
          className="sticky top-0 z-10 flex h-16 shrink-0 items-center justify-between gap-4 border-b px-4 lg:px-6"
          style={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border lg:hidden"
              style={{
                backgroundColor: 'var(--color-surface-2)',
                borderColor: 'var(--color-border)',
                color: 'var(--color-text)',
              }}
              aria-label="Abrir menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold font-telemetry"
              style={{
                backgroundColor:
                  hub.connected < hub.expected ? 'var(--color-alarm-bg)' : 'var(--color-surface-2)',
                color:
                  hub.connected < hub.expected ? 'var(--color-alarm)' : 'var(--color-text)',
              }}
            >
              <Usb className="h-3.5 w-3.5" />
              USB {hub.connected}/{hub.expected}
            </span>

            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
              style={{
                backgroundColor:
                  connectionStatus === 'connected'
                    ? 'var(--color-ok-bg)'
                    : 'var(--color-alarm-bg)',
                color:
                  connectionStatus === 'connected' ? 'var(--color-ok)' : 'var(--color-alarm)',
              }}
            >
              {connectionStatus === 'connected' ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              {connectionStatus === 'connected' ? 'Pi conectada' : 'Pi offline'}
            </span>

            {activeSession && (
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
                style={{ backgroundColor: 'var(--color-alarm-bg)', color: 'var(--color-alarm)' }}
              >
                <span className="h-2 w-2 rounded-full bg-current" />
                Gravando: {activeSession.name}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {!clock.synced && (
              <button
                type="button"
                onClick={() => void syncClockWithPc('Operador')}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor: 'var(--color-warn-bg)',
                  borderColor: 'var(--color-warn)',
                  color: 'var(--color-warn)',
                }}
                title="A Raspberry Pi 4B não tem RTC. Clique para enviar a hora deste PC."
              >
                <Clock className="h-3.5 w-3.5" />
                Relógio Pi não sinc. · Sincronizar com PC
              </button>
            )}

            <span className="font-telemetry text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
              {formatTimePtBR(lastMessageTs)}
            </span>

            {providerKind === 'mock' && (
              <button
                type="button"
                onClick={() => setSimOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold"
                style={{
                  backgroundColor: simOpen ? 'var(--color-accent-soft)' : 'var(--color-surface-2)',
                  borderColor: simOpen ? 'var(--color-accent)' : 'var(--color-border)',
                  color: simOpen ? 'var(--color-accent)' : 'var(--color-text)',
                }}
              >
                <FlaskConical className="h-3.5 w-3.5" />
                Injetar falhas
              </button>
            )}

            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label="Alternar tema claro/escuro"
              className="flex h-9 w-9 items-center justify-center rounded-xl border"
              style={{
                backgroundColor: 'var(--color-surface-2)',
                borderColor: 'var(--color-border)',
                color: 'var(--color-text)',
              }}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Painel de controle do simulador (quando aberto) */}
        {simOpen && providerKind === 'mock' && (
          <SimulatorDrawer onClose={() => setSimOpen(false)} />
        )}

        {/* Conteúdo da página */}
        <main className="flex-1 space-y-5 p-6 max-w-[1480px] w-full mx-auto">
          <ConnectionBanner />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
