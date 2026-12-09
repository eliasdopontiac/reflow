import { WifiOff } from 'lucide-react';
import { formatDateTimePtBR } from '@/lib/format';
import { useReflowStore } from '@/store/useReflowStore';

/**
 * Faixa/alerta obrigatório quando a conexão com a Pi cai.
 * Nunca congelar silenciosamente o último valor.
 */
export function ConnectionBanner({ compact = false }: { compact?: boolean }) {
  const status = useReflowStore((s) => s.connectionStatus);
  const lastTs = useReflowStore((s) => s.lastMessageTs);

  if (status === 'connected') return null;

  return (
    <div
      role="alert"
      className={
        compact
          ? 'flex items-center justify-between gap-2 px-3 py-1.5 text-xs font-semibold'
          : 'flex items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-sm font-semibold'
      }
      style={{
        backgroundColor: 'var(--color-alarm-bg)',
        borderColor: 'var(--color-alarm)',
        color: 'var(--color-alarm)',
      }}
    >
      <div className="flex items-center gap-2">
        <WifiOff className="h-4 w-4 shrink-0" />
        <span>
          Sem comunicação com a Raspberry Pi —{' '}
          {status === 'reconnecting' ? 'reconectando…' : 'desconectado'}
        </span>
      </div>
      <span className="font-telemetry text-xs opacity-90">
        Última leitura: {formatDateTimePtBR(lastTs)}
      </span>
    </div>
  );
}
