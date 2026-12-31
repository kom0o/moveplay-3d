import type { AvatarId, CameraView, GameMode, GameStats, PoseFrame, WorldId } from '../types/game';

export interface TvConfigSync {
  avatar?: AvatarId;
  world?: WorldId;
  mode?: GameMode;
  cameraView?: CameraView;
  resetScore?: boolean;
}

export type TvConnectionState = 'disconnected' | 'connecting' | 'waiting' | 'connected' | 'error';

export const DEFAULT_PRODUCTION_ORIGIN = 'https://game.horizonz.online';

export function isLocalDevHost(hostname = window.location.hostname): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname === '::1'
  );
}

export function isCapacitorNative(): boolean {
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function getDefaultRelayUrl(): string {
  const envUrl = import.meta.env.VITE_TV_RELAY_URL as string | undefined;
  if (envUrl) return envUrl;
  if (isCapacitorNative()) {
    return DEFAULT_PRODUCTION_ORIGIN.replace(/^http/, 'ws') + '/ws-tv';
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws-tv`;
}

export function getPublicAppOrigin(): string {
  if (isCapacitorNative()) return DEFAULT_PRODUCTION_ORIGIN;
  return window.location.origin;
}

export class TvCastClient {
  private ws: WebSocket | null = null;
  private role: 'tv' | 'controller';
  private roomCode: string | null = null;
  private relayUrl: string;
  private lastPoseSentAt = 0;

  onStateChange?: (state: TvConnectionState, detail?: string) => void;
  onRoomCreated?: (code: string) => void;
  onPose?: (pose: PoseFrame) => void;
  onConfig?: (config: TvConfigSync) => void;
  onStats?: (stats: GameStats) => void;

  constructor(role: 'tv' | 'controller', relayUrl?: string) {
    this.role = role;
    this.relayUrl = relayUrl || getDefaultRelayUrl();
  }

  connectAsTv(preferredCode?: string): void {
    this.disconnect();
    this.onStateChange?.('connecting');
    try {
      const ws = new WebSocket(this.relayUrl);
      this.ws = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'create-room', code: preferredCode }));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'room-created') {
            this.roomCode = msg.code;
            this.onRoomCreated?.(msg.code);
            this.onStateChange?.('waiting', msg.code);
          } else if (msg.type === 'controller-connected') {
            this.onStateChange?.('connected', msg.code);
          } else if (msg.type === 'controller-disconnected') {
            this.onStateChange?.('waiting', this.roomCode ?? undefined);
          } else if (msg.type === 'pose' && msg.pose) {
            this.onPose?.(msg.pose as PoseFrame);
          } else if (msg.type === 'config' && msg.config) {
            this.onConfig?.(msg.config as TvConfigSync);
          }
        } catch {
          // ignore
        }
      };

      ws.onerror = () => {
        this.onStateChange?.('error', 'Could not reach the TV Cast server.');
      };

      ws.onclose = () => {
        if (this.ws === ws) {
          this.ws = null;
          this.onStateChange?.('disconnected');
        }
      };
    } catch {
      this.onStateChange?.('error', 'WebSocket not available.');
    }
  }

  connectAsController(code: string): void {
    this.disconnect();
    const cleaned = code.trim();
    this.onStateChange?.('connecting');

    try {
      const ws = new WebSocket(this.relayUrl);
      this.ws = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'join-room', code: cleaned }));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'joined') {
            this.roomCode = msg.code;
            this.onStateChange?.('connected', msg.code);
          } else if (msg.type === 'error') {
            this.onStateChange?.('error', msg.message || 'Could not join room.');
          } else if (msg.type === 'tv-disconnected') {
            this.onStateChange?.('error', 'TV disconnected.');
          } else if (msg.type === 'stats' && msg.stats) {
            this.onStats?.(msg.stats as GameStats);
          }
        } catch {
          // ignore
        }
      };

      ws.onerror = () => {
        this.onStateChange?.('error', 'Could not connect to TV server.');
      };

      ws.onclose = () => {
        if (this.ws === ws) {
          this.ws = null;
          this.onStateChange?.('disconnected');
        }
      };
    } catch {
      this.onStateChange?.('error', 'WebSocket connection failed.');
    }
  }

  sendPose(pose: PoseFrame): void {
    if (this.role !== 'controller' || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    // Cap streaming at ~30 FPS for ultra-smooth, low-bandwidth Wi-Fi transmission
    if (now - this.lastPoseSentAt < 32) return;
    this.lastPoseSentAt = now;
    this.ws.send(JSON.stringify({ type: 'pose', pose }));
  }

  sendConfig(config: TvConfigSync): void {
    if (this.role !== 'controller' || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'config', config }));
  }

  sendStats(stats: GameStats): void {
    if (this.role !== 'tv' || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'stats', stats }));
  }

  disconnect(): void {
    if (this.ws) {
      const ref = this.ws;
      this.ws = null;
      ref.close();
    }
    this.roomCode = null;
  }
}
