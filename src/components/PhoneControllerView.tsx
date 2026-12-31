import React from 'react';
import { Eye, Sparkles, Star, Trophy, Tv, Unplug } from 'lucide-react';
import {
  AVATARS,
  WORLDS,
  type AvatarId,
  type CameraView,
  type GameMode,
  type GameStats,
  type PoseFrame,
  type TrackingSource,
  type WorldId
} from '../types/game';
import type { DemoActionPreset } from '../vision/poseEngine';
import { CameraFeedPanel } from './CameraFeedPanel';

interface PhoneControllerViewProps {
  roomCode: string;
  tvStats: GameStats;
  avatar: AvatarId;
  world: WorldId;
  mode: GameMode;
  cameraView: CameraView;
  videoRef: React.RefObject<HTMLVideoElement>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement>;
  source: TrackingSource;
  cameraActive: boolean;
  cameraLoading: boolean;
  cameraError: string | null;
  pose: PoseFrame;
  demoPreset: DemoActionPreset;
  onDisconnect: () => void;
  onSelectAvatar: (id: AvatarId) => void;
  onSelectWorld: (id: WorldId) => void;
  onSelectMode: (mode: GameMode) => void;
  onSelectCameraView: (view: CameraView) => void;
  onStartCamera: () => void;
  onSwitchToDemo: () => void;
  onFlipCamera: () => void;
  onRecalibrate: () => void;
  onDemoPreset: (preset: DemoActionPreset) => void;
  onDemoJump: () => void;
  onDemoDuck: () => void;
  onDemoWave: () => void;
  onDemoLane: (delta: number) => void;
}

export const PhoneControllerView: React.FC<PhoneControllerViewProps> = ({
  roomCode,
  tvStats,
  avatar,
  world,
  mode,
  cameraView,
  videoRef,
  overlayCanvasRef,
  source,
  cameraActive,
  cameraLoading,
  cameraError,
  pose,
  demoPreset,
  onDisconnect,
  onSelectAvatar,
  onSelectWorld,
  onSelectMode,
  onSelectCameraView,
  onStartCamera,
  onSwitchToDemo,
  onFlipCamera,
  onRecalibrate,
  onDemoPreset,
  onDemoJump,
  onDemoDuck,
  onDemoWave,
  onDemoLane
}) => {
  return (
    <div className="phone-controller">
      <header className="phone-controller__header">
        <div className="conn-pill conn-pill--ok">
          <Tv size={16} />
          <span>Connected to TV • {roomCode}</span>
        </div>

        <div className="phone-controller__right">
          <div className="score-pill">
            <Star size={15} fill="#facc15" color="#facc15" />
            <span>{tvStats.stars}</span>
          </div>
          <button type="button" className="disconnect-btn" onClick={onDisconnect}>
            <Unplug size={15} />
            <span>Stop Cast</span>
          </button>
        </div>
      </header>

      <main className="phone-controller__body">
        <section className="controller-camera-wrap">
          <p className="controller-tip">
            Prop your phone facing your child — movements stream live to your TV!
          </p>
          <CameraFeedPanel
            videoRef={videoRef}
            overlayCanvasRef={overlayCanvasRef}
            source={source}
            cameraActive={cameraActive}
            cameraLoading={cameraLoading}
            cameraError={cameraError}
            pose={pose}
            demoPreset={demoPreset}
            large
            onStartCamera={onStartCamera}
            onSwitchToDemo={onSwitchToDemo}
            onFlipCamera={onFlipCamera}
            onRecalibrate={onRecalibrate}
            onDemoPreset={onDemoPreset}
            onDemoJump={onDemoJump}
            onDemoDuck={onDemoDuck}
            onDemoWave={onDemoWave}
            onDemoLane={onDemoLane}
          />
        </section>

        <section className="controller-remote">
          <div className="remote-section">
            <span className="remote-label">Game Mode &amp; TV Camera</span>
            <div className="remote-row">
              <button
                type="button"
                className={`pill-btn ${mode === 'freeplay' ? 'pill-btn--active' : ''}`}
                onClick={() => onSelectMode('freeplay')}
              >
                <Sparkles size={15} /> Free Play
              </button>
              <button
                type="button"
                className={`pill-btn ${mode === 'challenge' ? 'pill-btn--active' : ''}`}
                onClick={() => onSelectMode('challenge')}
              >
                <Trophy size={15} /> Star Runner
              </button>
              <button
                type="button"
                className="pill-btn"
                onClick={() =>
                  onSelectCameraView(
                    cameraView === 'runner' ? 'mirror' : cameraView === 'mirror' ? 'side' : 'runner'
                  )
                }
              >
                <Eye size={15} /> View: {cameraView}
              </button>
            </div>
          </div>

          <div className="remote-section">
            <span className="remote-label">Choose 3D Avatar</span>
            <div className="picker-grid">
              {AVATARS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`avatar-tile ${avatar === a.id ? 'avatar-tile--active' : ''}`}
                  onClick={() => onSelectAvatar(a.id)}
                >
                  <span className="avatar-tile__emoji">{a.emoji}</span>
                  <span className="avatar-tile__name">{a.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="remote-section">
            <span className="remote-label">Choose Play Area</span>
            <div className="picker-grid picker-grid--worlds">
              {WORLDS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  className={`world-tile ${world === w.id ? 'world-tile--active' : ''}`}
                  style={{ background: w.gradient }}
                  onClick={() => onSelectWorld(w.id)}
                >
                  <span>{w.emoji}</span>
                  <span>{w.name}</span>
                </button>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
