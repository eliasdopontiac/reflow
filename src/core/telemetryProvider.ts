import type { ClientCommand, ServerMessage } from './contract';

export type ConnectionStatus = 'connected' | 'reconnecting' | 'disconnected';

export type ProviderKind = 'mock' | 'websocket';

export interface TelemetryProvider {
  readonly kind: ProviderKind;
  connect(): void;
  disconnect(): void;
  sendCommand(cmd: ClientCommand): Promise<{ ok: boolean; error?: string }>;
  onMessage(listener: (msg: ServerMessage) => void): () => void;
  onStatus(listener: (status: ConnectionStatus) => void): () => void;
  onInvalidPacket?(listener: (reason: string) => void): () => void;
}
