import React from 'react';
import { Camera, Gamepad2, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import type { PoseFrame, TrackingSource } from '../types/game';
import type { DemoActionPreset } from '../vision/poseEngine';

interface CameraFeedPanelProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement>;
  source: TrackingSource;
  cameraActive: boolean;
  cameraLoading: boolean;
  cameraError: string | null;
  pose: PoseFrame;
  demoPreset: DemoActionPreset;
  large?: boolean;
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

const ACTION_LABELS: Record<PoseFrame['action'], string> = {
  idle: 'Ready to Move!',
  running: '🏃 Running!',
  sprinting: '⚡ Turbo Sprint!',
  jumping: '🦘 Big Jump!',
  ducking: '🦆 Ducking!',
  waving: '👋 Waving Hi!',
  celebrating: '🌟 Super Star!'
};

export const CameraFeedPanel: React.FC<CameraFeedPanelProps> = ({
  videoRef,
  overlayCanvasRef,
  source,
  cameraActive,
  cameraLoading,
  cameraError,
  pose,
  demoPreset,
  large = false,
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
    <div className={`camera-panel ${large ? 'camera-panel--large' : ''}`}>
      <div className="camera-panel__header">
        <div className="camera-panel__tabs">
          <button
            type="button"
            className={`mini-pill ${source === 'camera' ? 'mini-pill--active' : ''}`}
            onClick={onStartCamera}
          >
            <Camera size={14} />
            <span>Camera</span>
          </button>
          <button
            type="button"
            className={`mini-pill ${source === 'demo' ? 'mini-pill--active' : ''}`}
            onClick={onSwitchToDemo}
          >
            <Gamepad2 size={14} />
            <span>Demo</span>
          </button>
        </div>

        {source === 'camera' && cameraActive && (
          <div className="camera-panel__actions">
            <button
              type="button"
              className="icon-chip"
              title="Flip Front / Back Camera"
              onClick={onFlipCamera}
            >
              <RefreshCw size={14} />
            </button>
            <button
              type="button"
              className="icon-chip"
              title="Recalibrate Standing Height"
              onClick={onRecalibrate}
            >
              <RotateCcw size={14} />
            </button>
          </div>
        )}
      </div>

      {source === 'camera' ? (
        <div className="camera-stage">
          <video
            ref={videoRef}
            className="camera-video"
            playsInline
            muted
            autoPlay
          />
          <canvas
            ref={overlayCanvasRef}
            className="camera-overlay"
            width={320}
            height={240}
          />

          {!cameraActive && (
            <div className="camera-placeholder">
              {cameraLoading ? (
                <>
                  <div className="spinner" />
                  <p>Starting AI Motion Camera…</p>
                </>
              ) : (
                <>
                  <Camera size={28} className="camera-placeholder__icon" />
                  <p>{cameraError || 'Turn on camera to copy your moves!'}</p>
                  <button type="button" className="cta-btn cta-btn--sm" onClick={onStartCamera}>
                    Enable Camera
                  </button>
                </>
              )}
            </div>
          )}

          {cameraActive && (
            <div className="camera-status-bar">
              <span className={`status-dot ${pose.detected ? 'status-dot--ok' : 'status-dot--wait'}`} />
              <span>
                {pose.detected
                  ? pose.fullBodyVisible
                    ? 'Full Body Tracked'
                    : 'Upper Body Tracked'
                  : 'Step into camera view'}
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="demo-pad">
          <div className="demo-pad__status">
            <Sparkles size={15} />
            <span>{ACTION_LABELS[pose.action]}</span>
          </div>

          <div className="demo-pad__row">
            <button type="button" className="demo-btn" onClick={() => onDemoLane(-0.85)}>
              ⬅️ Left
            </button>
            <button type="button" className="demo-btn demo-btn--accent" onClick={onDemoJump}>
              🦘 Jump
            </button>
            <button type="button" className="demo-btn" onClick={() => onDemoLane(0.85)}>
              Right ➡️
            </button>
          </div>

          <div className="demo-pad__row">
            <button type="button" className="demo-btn" onClick={onDemoDuck}>
              🦆 Duck
            </button>
            <button type="button" className="demo-btn" onClick={onDemoWave}>
              👋 Wave
            </button>
            <button
              type="button"
              className={`demo-btn ${demoPreset === 'sprint' ? 'demo-btn--selected' : ''}`}
              onClick={() => onDemoPreset(demoPreset === 'sprint' ? 'run' : 'sprint')}
            >
              ⚡ Sprint
            </button>
          </div>

          <div className="demo-pad__presets">
            {(['auto', 'run', 'dance'] as DemoActionPreset[]).map((p) => (
              <button
                key={p}
                type="button"
                className={`chip-sm ${demoPreset === p ? 'chip-sm--active' : ''}`}
                onClick={() => onDemoPreset(p)}
              >
                {p === 'auto' ? '🤖 Auto Kid' : p === 'run' ? '🏃 Jog' : '💃 Dance'}
              </button>
            ))}
          </div>
          <p className="demo-pad__hint">Keys: A/D or ◀/▶ move • Space jump • S/▼ duck • W wave</p>
        </div>
      )}
    </div>
  );
};
