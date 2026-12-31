import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Eye,
  Gamepad2,
  Maximize2,
  Minimize2,
  Sparkles,
  Star,
  Trophy,
  Tv,
  Volume2,
  VolumeX
} from 'lucide-react';
import {
  AVATARS,
  WORLDS,
  createNeutralPose,
  type AvatarId,
  type CameraView,
  type GameMode,
  type GameStats,
  type PoseFrame,
  type TrackingSource,
  type WorldId
} from './types/game';
import { GameEngine } from './game/GameEngine';
import { DemoPoseSimulator, PoseTracker, type DemoActionPreset } from './vision/poseEngine';
import { TvCastClient, type TvConnectionState } from './tv/tvCastClient';
import { soundFx } from './audio/soundFx';
import { CameraFeedPanel } from './components/CameraFeedPanel';
import { TvCastModal } from './components/TvCastModal';
import { TvReceiverView } from './components/TvReceiverView';
import { PhoneControllerView } from './components/PhoneControllerView';

const ACTION_BADGE: Record<PoseFrame['action'], string> = {
  idle: '✨ Move to Play!',
  running: '🏃 RUNNING!',
  sprinting: '⚡ TURBO SPRINT!',
  jumping: '🦘 SUPER JUMP!',
  ducking: '🦆 DUCK!',
  waving: '👋 WAVE HI!',
  celebrating: '🌟 SUPER STAR!'
};

const VIEW_LABELS: Record<CameraView, string> = {
  runner: 'Runner Cam',
  mirror: 'Mirror Cam',
  side: 'Side Cam'
};

function getUrlParams() {
  const params = new URLSearchParams(window.location.search);
  return {
    isTvReceiver: params.get('mode') === 'tv',
    autoJoinCode: params.get('join')
  };
}

export const App: React.FC = () => {
  const { isTvReceiver, autoJoinCode } = getUrlParams();

  // Dedicated full-screen Smart TV Receiver route
  if (isTvReceiver) {
    return <TvReceiverView />;
  }

  return <MovePlayInteractive autoJoinCode={autoJoinCode} />;
};

const MovePlayInteractive: React.FC<{ autoJoinCode: string | null }> = ({ autoJoinCode }) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);

  const engineRef = useRef<GameEngine | null>(null);
  const trackerRef = useRef<PoseTracker | null>(null);
  const demoRef = useRef<DemoPoseSimulator>(new DemoPoseSimulator());
  const streamRef = useRef<MediaStream | null>(null);
  const tvClientRef = useRef<TvCastClient | null>(null);

  const [avatar, setAvatar] = useState<AvatarId>('robo');
  const [world, setWorld] = useState<WorldId>('subway');
  const [mode, setMode] = useState<GameMode>('freeplay');
  const [cameraView, setCameraView] = useState<CameraView>('runner');
  const [muted, setMuted] = useState(false);

  const [source, setSource] = useState<TrackingSource>('demo');
  const [demoPreset, setDemoPreset] = useState<DemoActionPreset>('auto');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [showWelcomeBanner, setShowWelcomeBanner] = useState(true);
  const [showCameraPip, setShowCameraPip] = useState(true);

  const [pose, setPose] = useState<PoseFrame>(createNeutralPose);
  const [stats, setStats] = useState<GameStats>({
    score: 0,
    stars: 0,
    streak: 0,
    bestStreak: 0,
    distanceMeters: 0
  });

  // TV Cast & Mirror state
  const [tvModalOpen, setTvModalOpen] = useState(false);
  const [tvConnState, setTvConnState] = useState<TvConnectionState>('disconnected');
  const [tvRoomCode, setTvRoomCode] = useState<string>('');
  const [tvError, setTvError] = useState<string | null>(null);
  const [tvStats, setTvStats] = useState<GameStats>({
    score: 0,
    stars: 0,
    streak: 0,
    bestStreak: 0,
    distanceMeters: 0
  });
  const [mirrorFullscreen, setMirrorFullscreen] = useState(false);

  const isPhoneControllerMode = tvConnState === 'connected' && Boolean(tvRoomCode);

  const sourceRef = useRef(source);
  sourceRef.current = source;
  const cameraActiveRef = useRef(cameraActive);
  cameraActiveRef.current = cameraActive;

  // Mount / unmount local 3D GameEngine (unmounted when casting wirelessly to save phone battery!)
  useEffect(() => {
    if (isPhoneControllerMode || !stageRef.current) return;

    const engine = new GameEngine(
      stageRef.current,
      avatar,
      world,
      mode,
      cameraView,
      (nextStats) => setStats(nextStats)
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPhoneControllerMode]);

  useEffect(() => {
    engineRef.current?.setAvatar(avatar);
    tvClientRef.current?.sendConfig({ avatar });
  }, [avatar]);

  useEffect(() => {
    engineRef.current?.setWorld(world);
    tvClientRef.current?.sendConfig({ world });
  }, [world]);

  useEffect(() => {
    engineRef.current?.setMode(mode);
    tvClientRef.current?.sendConfig({ mode });
  }, [mode]);

  useEffect(() => {
    engineRef.current?.setCameraView(cameraView);
    tvClientRef.current?.sendConfig({ cameraView });
  }, [cameraView]);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(
    async (requestedFacing?: 'user' | 'environment') => {
      const targetFacing = requestedFacing ?? facingMode;
      setShowWelcomeBanner(false);
      setSource('camera');
      setCameraLoading(true);
      setCameraError(null);
      stopCameraStream();

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(
            'Camera API unavailable here. Use HTTPS on mobile or try Demo Mode!'
          );
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 640 },
            height: { ideal: 480 }
          },
          audio: false
        });
        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        if (!trackerRef.current) {
          trackerRef.current = new PoseTracker();
        }
        await trackerRef.current.init();
        if (trackerRef.current.error) {
          throw new Error(trackerRef.current.error);
        }
        trackerRef.current.recalibrate();
        setCameraActive(true);
      } catch (err) {
        stopCameraStream();
        const msg =
          err instanceof Error
            ? err.message
            : 'Camera access was blocked. Allow camera permission or use Demo Mode!';
        setCameraError(msg);
      } finally {
        setCameraLoading(false);
      }
    },
    [facingMode, stopCameraStream]
  );

  // Re-attach active camera stream whenever Phone Controller / main view switches <video> node
  useEffect(() => {
    if (cameraActive && streamRef.current && videoRef.current) {
      if (videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
        videoRef.current.play().catch(() => {});
      }
    }
  }, [cameraActive, isPhoneControllerMode, showCameraPip]);

  // Unified real-time tracking & demo simulation loop (runs at display refresh rate)
  useEffect(() => {
    let rafId = 0;
    let lastMs = performance.now();
    let lastUiUpdate = 0;

    const tick = (nowMs: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.004, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      let frame: PoseFrame;
      if (
        sourceRef.current === 'camera' &&
        cameraActiveRef.current &&
        trackerRef.current?.ready &&
        videoRef.current
      ) {
        frame = trackerRef.current.processVideo(videoRef.current, nowMs);
        if (overlayCanvasRef.current) {
          trackerRef.current.drawSkeletonOverlay(overlayCanvasRef.current);
        }
      } else {
        frame = demoRef.current.step(dt, nowMs);
      }

      engineRef.current?.setPose(frame);
      tvClientRef.current?.sendPose(frame);

      if (nowMs - lastUiUpdate > 120) {
        lastUiUpdate = nowMs;
        setPose(frame);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Cleanup camera & tracker on unmount
  useEffect(() => {
    return () => {
      stopCameraStream();
      trackerRef.current?.dispose();
      tvClientRef.current?.disconnect();
    };
  }, [stopCameraStream]);

  // Keyboard shortcuts for Demo Mode (great for desktop testing & kids on laptops!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (sourceRef.current !== 'demo') return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
        demoRef.current.setPreset('run');
        setDemoPreset('run');
        demoRef.current.nudgeLane(-0.85);
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
        demoRef.current.setPreset('run');
        setDemoPreset('run');
        demoRef.current.nudgeLane(0.85);
      } else if (e.key === ' ' || e.key === 'ArrowUp') {
        e.preventDefault();
        demoRef.current.triggerJump();
      } else if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') {
        demoRef.current.triggerDuck();
      } else if (e.key.toLowerCase() === 'w' || e.key.toLowerCase() === 'e') {
        demoRef.current.triggerWave();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Wireless TV Cast pairing handler
  const handleJoinTvRoom = useCallback(
    (code: string) => {
      setTvError(null);
      tvClientRef.current?.disconnect();
      const client = new TvCastClient('controller');
      tvClientRef.current = client;

      client.onStateChange = (state, detail) => {
        setTvConnState(state);
        if (state === 'connected') {
          setTvRoomCode(detail || code);
          setTvModalOpen(false);
          setShowWelcomeBanner(false);
          client.sendConfig({ avatar, world, mode, cameraView });
        } else if (state === 'error') {
          setTvError(detail || 'Connection failed.');
        }
      };

      client.onStats = (nextStats) => setTvStats(nextStats);
      client.connectAsController(code);
    },
    [avatar, world, mode, cameraView]
  );

  // Auto-pair if phone scanned the TV QR code (`/?join=4829`)
  useEffect(() => {
    if (autoJoinCode && /^\d{4}$/.test(autoJoinCode)) {
      handleJoinTvRoom(autoJoinCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoJoinCode]);

  const handleDisconnectTv = () => {
    tvClientRef.current?.disconnect();
    tvClientRef.current = null;
    setTvConnState('disconnected');
    setTvRoomCode('');
    setTvError(null);
  };

  const handleFlipCamera = () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    startCamera(next);
  };

  const handleRecalibrate = () => {
    trackerRef.current?.recalibrate();
    soundFx.playPop();
  };

  const handleSwitchToDemo = () => {
    stopCameraStream();
    setSource('demo');
    setShowWelcomeBanner(false);
  };

  const handleDemoPreset = (preset: DemoActionPreset) => {
    setDemoPreset(preset);
    demoRef.current.setPreset(preset);
  };

  const handleDemoLane = (delta: number) => {
    if (demoPreset === 'auto') {
      setDemoPreset('run');
      demoRef.current.setPreset('run');
    }
    demoRef.current.nudgeLane(delta);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundFx.setMuted(next);
  };

  const toggleMirrorFullscreen = () => {
    const next = !mirrorFullscreen;
    setMirrorFullscreen(next);
    if (next && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else if (!next && document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  };

  const cycleCameraView = () => {
    setCameraView((prev) => (prev === 'runner' ? 'mirror' : prev === 'mirror' ? 'side' : 'runner'));
  };

  // Dedicated Phone Camera + Remote Control experience while wirelessly casting to TV!
  if (isPhoneControllerMode) {
    return (
      <PhoneControllerView
        roomCode={tvRoomCode}
        tvStats={tvStats}
        avatar={avatar}
        world={world}
        mode={mode}
        cameraView={cameraView}
        videoRef={videoRef}
        overlayCanvasRef={overlayCanvasRef}
        source={source}
        cameraActive={cameraActive}
        cameraLoading={cameraLoading}
        cameraError={cameraError}
        pose={pose}
        demoPreset={demoPreset}
        onDisconnect={handleDisconnectTv}
        onSelectAvatar={setAvatar}
        onSelectWorld={setWorld}
        onSelectMode={setMode}
        onSelectCameraView={setCameraView}
        onStartCamera={() => startCamera()}
        onSwitchToDemo={handleSwitchToDemo}
        onFlipCamera={handleFlipCamera}
        onRecalibrate={handleRecalibrate}
        onDemoPreset={handleDemoPreset}
        onDemoJump={() => demoRef.current.triggerJump()}
        onDemoDuck={() => demoRef.current.triggerDuck()}
        onDemoWave={() => demoRef.current.triggerWave()}
        onDemoLane={handleDemoLane}
      />
    );
  }

  return (
    <div className={`app-shell ${mirrorFullscreen ? 'app-shell--tv-mirror' : ''}`}>
      {/* Full-bleed 3D Toy World Stage */}
      <div ref={stageRef} className="stage-canvas" />

      {/* Top Floating Kid-Friendly HUD */}
      <header className="top-hud">
        <div className="top-hud__left">
          <div className="brand-badge">
            <span className="brand-badge__logo">🎮</span>
            <span className="brand-badge__title">MovePlay 3D</span>
          </div>

          {!mirrorFullscreen && (
            <div className="mode-switch">
              <button
                type="button"
                className={`mode-switch__btn ${mode === 'freeplay' ? 'mode-switch__btn--active' : ''}`}
                onClick={() => setMode('freeplay')}
              >
                <Sparkles size={15} />
                <span>Free Play</span>
              </button>
              <button
                type="button"
                className={`mode-switch__btn ${mode === 'challenge' ? 'mode-switch__btn--active' : ''}`}
                onClick={() => setMode('challenge')}
              >
                <Trophy size={15} />
                <span>Star Runner</span>
              </button>
            </div>
          )}
        </div>

        <div className="top-hud__center">
          <div className="action-banner">{ACTION_BADGE[pose.action]}</div>
        </div>

        <div className="top-hud__right">
          <div className="score-pill">
            <Star size={17} fill="#facc15" color="#facc15" />
            <span>{stats.stars}</span>
            {mode === 'challenge' && (
              <>
                <span className="dot-sep">•</span>
                <span>{stats.score} pts</span>
              </>
            )}
          </div>

          {!mirrorFullscreen && (
            <>
              <button
                type="button"
                className="glass-btn glass-btn--label"
                onClick={cycleCameraView}
                title="Switch 3D Camera Angle"
              >
                <Eye size={16} />
                <span className="hide-sm">{VIEW_LABELS[cameraView]}</span>
              </button>

              <button
                type="button"
                className="tv-cta-btn"
                onClick={() => setTvModalOpen(true)}
              >
                <Tv size={17} />
                <span>Play on TV</span>
              </button>
            </>
          )}

          <button
            type="button"
            className="glass-btn"
            onClick={toggleMirrorFullscreen}
            title={mirrorFullscreen ? 'Exit Fullscreen' : 'TV Fullscreen Mirror Mode'}
          >
            {mirrorFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          </button>

          <button type="button" className="glass-btn" onClick={toggleMute} title="Toggle Sound">
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
        </div>
      </header>

      {/* Celebratory floating pop toast when collecting stars/jumping obstacles */}
      {stats.lastEvent && (
        <div
          key={stats.lastEvent.id}
          className="event-toast"
          style={{ borderColor: stats.lastEvent.color }}
        >
          {stats.lastEvent.label}
        </div>
      )}

      {/* Friendly first-run starter prompt (lets kids start camera in 1 tap!) */}
      {showWelcomeBanner && !mirrorFullscreen && (
        <div className="welcome-banner">
          <div className="welcome-banner__text">
            <strong>Jump, run &amp; wave!</strong> Your 3D avatar copies every move live on screen or
            on your TV.
          </div>
          <div className="welcome-banner__actions">
            <button type="button" className="cta-btn" onClick={() => startCamera()}>
              <Camera size={17} />
              <span>Start Motion Camera</span>
            </button>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => setShowWelcomeBanner(false)}
            >
              <Gamepad2 size={16} />
              <span>Play Demo</span>
            </button>
          </div>
        </div>
      )}

      {/* Floating Camera / Demo Controller PIP */}
      {!mirrorFullscreen && (
        <div className="floating-camera-slot">
          {showCameraPip ? (
            <div className="floating-camera-wrap">
              <button
                type="button"
                className="pip-toggle-btn"
                onClick={() => setShowCameraPip(false)}
                title="Hide camera box"
              >
                Hide
              </button>
              <CameraFeedPanel
                videoRef={videoRef}
                overlayCanvasRef={overlayCanvasRef}
                source={source}
                cameraActive={cameraActive}
                cameraLoading={cameraLoading}
                cameraError={cameraError}
                pose={pose}
                demoPreset={demoPreset}
                onStartCamera={() => startCamera()}
                onSwitchToDemo={handleSwitchToDemo}
                onFlipCamera={handleFlipCamera}
                onRecalibrate={handleRecalibrate}
                onDemoPreset={handleDemoPreset}
                onDemoJump={() => demoRef.current.triggerJump()}
                onDemoDuck={() => demoRef.current.triggerDuck()}
                onDemoWave={() => demoRef.current.triggerWave()}
                onDemoLane={handleDemoLane}
              />
            </div>
          ) : (
            <button
              type="button"
              className="pip-restore-btn"
              onClick={() => setShowCameraPip(true)}
            >
              {source === 'camera' ? <Camera size={16} /> : <Gamepad2 size={16} />}
              <span>{source === 'camera' ? 'Show Camera' : 'Controls'}</span>
            </button>
          )}
        </div>
      )}

      {/* Bottom Kid-Friendly Avatar & Play Area Dock */}
      {!mirrorFullscreen && (
        <footer className="bottom-dock">
          <div className="dock-group">
            <span className="dock-label">AVATAR</span>
            <div className="dock-row">
              {AVATARS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`dock-chip ${avatar === a.id ? 'dock-chip--active' : ''}`}
                  style={
                    avatar === a.id
                      ? { borderColor: a.primaryColor, boxShadow: `0 0 18px ${a.primaryColor}66` }
                      : undefined
                  }
                  onClick={() => setAvatar(a.id)}
                >
                  <span className="dock-chip__emoji">{a.emoji}</span>
                  <span className="dock-chip__label">{a.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="dock-divider" />

          <div className="dock-group">
            <span className="dock-label">PLAY AREA</span>
            <div className="dock-row">
              {WORLDS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  className={`dock-world ${world === w.id ? 'dock-world--active' : ''}`}
                  style={{ background: w.gradient }}
                  onClick={() => setWorld(w.id)}
                >
                  <span>{w.emoji}</span>
                  <span>{w.name}</span>
                </button>
              ))}
            </div>
          </div>
        </footer>
      )}

      {/* TV Connection Modal (Wireless TV Cast + Direct AirPlay/Chromecast Mirroring) */}
      <TvCastModal
        open={tvModalOpen}
        onClose={() => setTvModalOpen(false)}
        connectionState={tvConnState}
        connectionError={tvError}
        onJoinRoom={handleJoinTvRoom}
        onEnterMirrorMode={toggleMirrorFullscreen}
      />
    </div>
  );
};

export default App;
