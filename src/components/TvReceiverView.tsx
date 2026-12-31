import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { ArrowLeft, Smartphone, Star, Tv, Volume2, VolumeX, Wifi } from 'lucide-react';
import {
  AVATARS,
  WORLDS,
  createNeutralPose,
  type AvatarId,
  type CameraView,
  type GameMode,
  type GameStats,
  type PoseFrame,
  type WorldId
} from '../types/game';
import { GameEngine } from '../game/GameEngine';
import { getPublicAppOrigin, isLocalDevHost, TvCastClient, type TvConnectionState } from '../tv/tvCastClient';
import { soundFx } from '../audio/soundFx';

const ACTION_BADGE: Record<PoseFrame['action'], string> = {
  idle: '✨ Ready!',
  running: '🏃 RUNNING!',
  sprinting: '⚡ TURBO SPEED!',
  jumping: '🦘 SUPER JUMP!',
  ducking: '🦆 DUCK!',
  waving: '👋 WAVE HI!',
  celebrating: '🌟 AWESOME!'
};

export const TvReceiverView: React.FC = () => {
  const stageRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const clientRef = useRef<TvCastClient | null>(null);

  const [roomCode, setRoomCode] = useState<string>('');
  const [connState, setConnState] = useState<TvConnectionState>('connecting');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [joinUrl, setJoinUrl] = useState<string>('');

  const [avatar, setAvatar] = useState<AvatarId>('robo');
  const [world, setWorld] = useState<WorldId>('subway');
  const [mode, setMode] = useState<GameMode>('freeplay');
  const [cameraView, setCameraView] = useState<CameraView>('runner');
  const [muted, setMuted] = useState(false);

  const [action, setAction] = useState<PoseFrame['action']>('idle');
  const [stats, setStats] = useState<GameStats>({
    score: 0,
    stars: 0,
    streak: 0,
    bestStreak: 0,
    distanceMeters: 0
  });

  // Mount full-screen 3D engine
  useEffect(() => {
    if (!stageRef.current) return;
    const engine = new GameEngine(
      stageRef.current,
      avatar,
      world,
      mode,
      cameraView,
      (nextStats) => {
        setStats(nextStats);
        clientRef.current?.sendStats(nextStats);
      }
    );
    engine.setPose(createNeutralPose());
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setAvatar(avatar);
  }, [avatar]);

  useEffect(() => {
    engineRef.current?.setWorld(world);
  }, [world]);

  useEffect(() => {
    engineRef.current?.setMode(mode);
  }, [mode]);

  useEffect(() => {
    engineRef.current?.setCameraView(cameraView);
  }, [cameraView]);

  // Connect WebSocket as TV Receiver
  useEffect(() => {
    const client = new TvCastClient('tv');
    clientRef.current = client;

    client.onStateChange = (state) => setConnState(state);
    client.onRoomCreated = (code) => setRoomCode(code);
    client.onPose = (pose) => {
      engineRef.current?.setPose(pose);
      setAction(pose.action);
    };
    client.onConfig = (cfg) => {
      if (cfg.avatar) setAvatar(cfg.avatar);
      if (cfg.world) setWorld(cfg.world);
      if (cfg.mode) setMode(cfg.mode);
      if (cfg.cameraView) setCameraView(cfg.cameraView);
      if (cfg.resetScore) engineRef.current?.resetScore();
    };

    client.connectAsTv();

    return () => {
      client.disconnect();
      clientRef.current = null;
    };
  }, []);

  // Build QR code when room code is created (only use LAN IP during local dev; keep real domain in prod!)
  useEffect(() => {
    if (!roomCode) return;
    const buildQr = async () => {
      let baseUrl = getPublicAppOrigin();
      if (isLocalDevHost()) {
        try {
          const res = await fetch('/api/lan-info');
          const info = await res.json();
          if (info?.lanIp) {
            baseUrl = `${window.location.protocol}//${info.lanIp}:${info.port}`;
          }
        } catch {
          // fallback to current origin
        }
      }
      const url = `${baseUrl}/?join=${roomCode}`;
      setJoinUrl(url);
      const dataUrl = await QRCode.toDataURL(url, {
        width: 220,
        margin: 1,
        color: { dark: '#1e1b4b', light: '#ffffff' }
      });
      setQrDataUrl(dataUrl);
    };
    buildQr();
  }, [roomCode]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundFx.setMuted(next);
  };

  const currentAvatarMeta = AVATARS.find((a) => a.id === avatar)!;
  const currentWorldMeta = WORLDS.find((w) => w.id === world)!;

  return (
    <div className="tv-receiver">
      <div ref={stageRef} className="stage-canvas" />

      {/* Crisp TV Top HUD */}
      <div className="tv-hud">
        <div className="tv-hud__left">
          <a href="/" className="glass-btn" title="Exit TV Mode">
            <ArrowLeft size={18} />
          </a>
          <div className="tv-brand-pill">
            <Tv size={18} />
            <span>MovePlay TV</span>
          </div>
          <div className="tv-world-pill">
            <span>{currentAvatarMeta.emoji} {currentAvatarMeta.name}</span>
            <span className="dot-sep">•</span>
            <span>{currentWorldMeta.emoji} {currentWorldMeta.name}</span>
          </div>
        </div>

        <div className="tv-hud__center">
          {connState === 'connected' && (
            <div className="action-banner">{ACTION_BADGE[action]}</div>
          )}
        </div>

        <div className="tv-hud__right">
          <div className="score-pill">
            <Star size={18} fill="#facc15" color="#facc15" />
            <span>{stats.stars}</span>
            {mode === 'challenge' && (
              <>
                <span className="dot-sep">•</span>
                <span>{stats.score} pts</span>
              </>
            )}
          </div>
          <div className={`conn-pill ${connState === 'connected' ? 'conn-pill--ok' : ''}`}>
            <Wifi size={15} />
            <span>{connState === 'connected' ? `Phone Paired (${roomCode})` : `Room ${roomCode || '…'}`}</span>
          </div>
          <button type="button" className="glass-btn" onClick={toggleMute}>
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
        </div>
      </div>

      {/* Big celebratory floating event callout */}
      {stats.lastEvent && connState === 'connected' && (
        <div
          key={stats.lastEvent.id}
          className="event-toast"
          style={{ borderColor: stats.lastEvent.color }}
        >
          {stats.lastEvent.label}
        </div>
      )}

      {/* Pairing overlay shown until the phone camera joins */}
      {connState !== 'connected' && (
        <div className="tv-pairing-overlay">
          <div className="tv-pairing-card">
            <div className="tv-pairing-badge">
              <Tv size={20} />
              <span>MovePlay 3D — TV Screen Ready</span>
            </div>
            <h1>Connect Your Phone Camera</h1>
            <p className="tv-pairing-sub">
              Point your phone camera at your child — their 3D avatar will mimic every move right here
              on the TV!
            </p>

            <div className="tv-pairing-grid">
              <div className="tv-qr-box">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="Scan QR to pair phone" className="tv-qr-img" />
                ) : (
                  <div className="spinner" />
                )}
                <span className="tv-qr-caption">Scan with Phone Camera</span>
              </div>

              <div className="tv-code-col">
                <span className="tv-code-label">OR ENTER ROOM CODE</span>
                <div className="tv-code-digits">
                  {(roomCode || '----').split('').map((d, i) => (
                    <span key={i} className="digit-tile">
                      {d}
                    </span>
                  ))}
                </div>
                <div className="tv-steps-list">
                  <div>
                    <Smartphone size={16} /> Open <strong>MovePlay 3D</strong> on Android or iPhone
                  </div>
                  <div>
                    <Wifi size={16} /> Tap <strong>Play on TV</strong> &amp; enter the code above
                  </div>
                </div>
                {joinUrl && <code className="tv-url-note">{joinUrl}</code>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
