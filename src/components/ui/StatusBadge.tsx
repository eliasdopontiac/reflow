import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Snowflake,
  Unplug,
  Wrench,
} from 'lucide-react';
import type { AlarmState, NodeStatus, SignalQuality } from '@/core/contract';
import type { ThermalBand } from '@/core/alarms';
import { cn } from '@/lib/cn';

/**
 * Badge de status do nó — nunca depende apenas de cor (sempre ícone + texto).
 */
export function NodeStatusBadge({
  status,
  quality,
  compact = false,
}: {
  status: NodeStatus;
  quality?: SignalQuality;
  compact?: boolean;
}) {
  if (status === 'offline') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full font-medium',
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        )}
        style={{ backgroundColor: 'var(--color-alarm-bg)', color: 'var(--color-alarm)' }}
      >
        <Unplug className="h-3.5 w-3.5 shrink-0" />
        <span>Offline</span>
      </span>
    );
  }

  if (status === 'stale') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full font-medium',
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        )}
        style={{ backgroundColor: 'var(--color-warn-bg)', color: 'var(--color-warn)' }}
      >
        <Clock className="h-3.5 w-3.5 shrink-0" />
        <span>Parado</span>
      </span>
    );
  }

  if (quality === 'bad') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full font-medium',
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        )}
        style={{ backgroundColor: 'var(--color-alarm-bg)', color: 'var(--color-alarm)' }}
      >
        <Wrench className="h-3.5 w-3.5 shrink-0" />
        <span>Falha sensor</span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full font-medium',
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
      )}
      style={{ backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text-muted)' }}
    >
      <span className="led-online" aria-hidden="true" />
      <span>Online</span>
    </span>
  );
}

export function ThermalBandBadge({
  band,
  compact = false,
}: {
  band: ThermalBand;
  compact?: boolean;
}) {
  if (band === 'hihi') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-full font-semibold',
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs',
        )}
        style={{ backgroundColor: 'var(--color-alarm-bg)', color: 'var(--color-alarm)' }}
      >
        <AlertOctagon className="h-3.5 w-3.5 shrink-0" />
        <span>Crítico</span>
      </span>
    );
  }

  if (band === 'hi') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-full font-semibold',
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs',
        )}
        style={{ backgroundColor: 'var(--color-warn-bg)', color: 'var(--color-warn)' }}
      >
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        <span>Pré-alarme</span>
      </span>
    );
  }

  if (band === 'below') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-full font-medium',
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs',
        )}
        style={{ backgroundColor: 'var(--color-info-bg)', color: 'var(--color-info)' }}
      >
        <Snowflake className="h-3.5 w-3.5 shrink-0" />
        <span>Aquecendo</span>
      </span>
    );
  }

  if (band === 'nominal') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-full font-medium',
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs',
        )}
        style={{ backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text-muted)' }}
      >
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        <span>Nominal</span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full font-medium',
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs',
      )}
      style={{ backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text-disabled)' }}
    >
      <span>Sem leitura</span>
    </span>
  );
}

export function AlarmStateBadge({ state }: { state: AlarmState }) {
  switch (state) {
    case 'active_unacked':
      return (
        <span
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
          style={{ backgroundColor: 'var(--color-alarm-bg)', color: 'var(--color-alarm)' }}
        >
          <AlertOctagon className="h-3.5 w-3.5" />
          Ativo não reconhecido
        </span>
      );
    case 'active_acked':
      return (
        <span
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
          style={{ backgroundColor: 'var(--color-warn-bg)', color: 'var(--color-warn)' }}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          Ativo reconhecido
        </span>
      );
    case 'cleared_unacked':
      return (
        <span
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium"
          style={{ backgroundColor: 'var(--color-info-bg)', color: 'var(--color-info)' }}
        >
          <Clock className="h-3.5 w-3.5" />
          Normalizado (pendente)
        </span>
      );
    case 'normal':
      return (
        <span
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium"
          style={{ backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text-muted)' }}
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          Normal
        </span>
      );
  }
}
