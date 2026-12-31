import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import { createNeutralPose, type JointAngles, type KidAction, type PoseFrame } from '../types/game';

const POSE_CONNECTIONS: Array<[number, number]> = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28]
];

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function angle2D(dx: number, dy: number): number {
  return Math.atan2(dx, dy);
}

function jointBendAngle(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  c: NormalizedLandmark
): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const dot = v1x * v2x + v1y * v2y;
  const mag1 = Math.hypot(v1x, v1y) || 1e-5;
  const mag2 = Math.hypot(v2x, v2y) || 1e-5;
  const cos = clamp(dot / (mag1 * mag2), -1, 1);
  // Straight arm/leg = PI -> bend = 0; 90-deg bent -> PI/2
  return Math.PI - Math.acos(cos);
}

export class PoseTracker {
  private landmarker: PoseLandmarker | null = null;
  private isInitializing = false;
  private initError: string | null = null;

  // Baseline standing calibration
  private baselineY: number | null = null;
  private baselineShoulderSpan = 0.22;
  private calibrationSamples = 0;

  // Motion history for running/waving detection
  private prevLeftKneeY = 0;
  private prevRightKneeY = 0;
  private prevShoulderY = 0;
  private prevLeftWristX = 0;
  private prevRightWristX = 0;
  private runEnergy = 0;
  private waveEnergy = 0;
  private stridePhase = 0;
  private lastTimestamp = 0;

  private smoothed: PoseFrame = createNeutralPose();
  private lastLandmarks: NormalizedLandmark[] | null = null;

  async init(): Promise<void> {
    if (this.landmarker || this.isInitializing) return;
    this.isInitializing = true;
    this.initError = null;
    try {
      const vision = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
      );
      this.landmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
          delegate: 'GPU'
        },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.45,
        minPosePresenceConfidence: 0.45,
        minTrackingConfidence: 0.45
      });
    } catch (gpuErr) {
      // Fallback to CPU delegate if WebGL delegate is unavailable on some devices
      try {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
        );
        this.landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
            delegate: 'CPU'
          },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.45,
          minPosePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45
        });
      } catch (cpuErr) {
        this.initError =
          cpuErr instanceof Error
            ? cpuErr.message
            : gpuErr instanceof Error
              ? gpuErr.message
              : 'Could not load MediaPipe pose model.';
      }
    } finally {
      this.isInitializing = false;
    }
  }

  get ready(): boolean {
    return this.landmarker !== null;
  }

  get error(): string | null {
    return this.initError;
  }

  recalibrate(): void {
    this.baselineY = null;
    this.calibrationSamples = 0;
    this.runEnergy = 0;
    this.waveEnergy = 0;
  }

  processVideo(video: HTMLVideoElement, nowMs: number): PoseFrame {
    if (!this.landmarker || video.readyState < 2 || video.videoWidth === 0) {
      return this.smoothed;
    }

    const dt = this.lastTimestamp > 0 ? clamp((nowMs - this.lastTimestamp) / 1000, 0.008, 0.12) : 0.033;
    this.lastTimestamp = nowMs;

    const result = this.landmarker.detectForVideo(video, nowMs);
    const lm = result.landmarks?.[0];

    if (!lm || lm.length < 29) {
      this.lastLandmarks = null;
      this.smoothed = {
        ...this.smoothed,
        timestamp: nowMs,
        detected: false,
        runSpeed: lerp(this.smoothed.runSpeed, 0, 0.12),
        jumpHeight: lerp(this.smoothed.jumpHeight, 0, 0.18),
        duckAmount: lerp(this.smoothed.duckAmount, 0, 0.18),
        action: 'idle'
      };
      return this.smoothed;
    }

    this.lastLandmarks = lm;

    // Landmarks (mirrored horizontally so screen-right matches user's right when facing camera)
    const nose = lm[0];
    const leftEar = lm[7];
    const rightEar = lm[8];
    const lShoulder = lm[11];
    const rShoulder = lm[12];
    const lElbow = lm[13];
    const rElbow = lm[14];
    const lWrist = lm[15];
    const rWrist = lm[16];
    const lHip = lm[23];
    const rHip = lm[24];
    const lKnee = lm[25];
    const rKnee = lm[26];
    const lAnkle = lm[27];
    const rAnkle = lm[28];

    const shoulderMidX = (lShoulder.x + rShoulder.x) * 0.5;
    const shoulderMidY = (lShoulder.y + rShoulder.y) * 0.5;
    const hipMidX = (lHip.x + rHip.x) * 0.5;
    const hipMidY = (lHip.y + rHip.y) * 0.5;
    const shoulderSpan = Math.max(0.08, Math.hypot(lShoulder.x - rShoulder.x, lShoulder.y - rShoulder.y));

    const hipsVisible = (lHip.visibility ?? 0.8) > 0.4 && (rHip.visibility ?? 0.8) > 0.4;
    const legsVisible =
      hipsVisible &&
      (lKnee.visibility ?? 0) > 0.45 &&
      (rKnee.visibility ?? 0) > 0.45 &&
      (lAnkle.visibility ?? 0) > 0.35 &&
      (rAnkle.visibility ?? 0) > 0.35;

    const anchorY = hipsVisible ? (shoulderMidY * 0.6 + hipMidY * 0.4) : shoulderMidY;

    // Auto-calibrate standing baseline during initial frames and drift slowly when calm
    if (this.baselineY === null) {
      this.baselineY = anchorY;
      this.baselineShoulderSpan = shoulderSpan;
      this.calibrationSamples = 1;
    } else if (this.calibrationSamples < 35) {
      this.baselineY = lerp(this.baselineY, anchorY, 0.14);
      this.baselineShoulderSpan = lerp(this.baselineShoulderSpan, shoulderSpan, 0.14);
      this.calibrationSamples++;
    } else if (Math.abs(anchorY - this.baselineY) < this.baselineShoulderSpan * 0.25) {
      // Gentle adaptation if kid steps slightly closer/farther
      this.baselineY = lerp(this.baselineY, anchorY, 0.015);
      this.baselineShoulderSpan = lerp(this.baselineShoulderSpan, shoulderSpan, 0.02);
    }

    // Horizontal lane position (mirrored: stepping to kid's right moves right on screen)
    const bodyCenterX = hipsVisible ? (shoulderMidX + hipMidX) * 0.5 : shoulderMidX;
    const rawLaneX = clamp((0.5 - bodyCenterX) * 3.1, -1, 1);

    // Jump & Duck detection relative to calibrated height and shoulder scale
    const verticalOffset = (this.baselineY - anchorY) / Math.max(0.12, this.baselineShoulderSpan);
    const rawJump = verticalOffset > 0.26 ? clamp((verticalOffset - 0.22) * 1.45, 0, 1) : 0;
    const rawDuck = verticalOffset < -0.34 ? clamp((-verticalOffset - 0.3) * 1.35, 0, 1) : 0;

    // Running-in-place detection: combine alternating knee velocity + upper-body bounce + arm pump
    let runImpulse = 0;
    const shoulderVelY = Math.abs(shoulderMidY - this.prevShoulderY) / dt;
    this.prevShoulderY = shoulderMidY;

    if (legsVisible) {
      const lKneeVel = Math.abs(lKnee.y - this.prevLeftKneeY) / dt;
      const rKneeVel = Math.abs(rKnee.y - this.prevRightKneeY) / dt;
      const kneeDelta = Math.abs(lKnee.y - rKnee.y) / Math.max(0.12, shoulderSpan);
      runImpulse = (lKneeVel + rKneeVel) * 0.9 + kneeDelta * 0.75 + shoulderVelY * 0.55;
      this.prevLeftKneeY = lKnee.y;
      this.prevRightKneeY = rKnee.y;
    } else {
      // Upper-body-only fallback (great when kids are closer to the phone camera!)
      const armDelta = Math.abs(lWrist.y - rWrist.y) / Math.max(0.12, shoulderSpan);
      runImpulse = shoulderVelY * 1.45 + (shoulderVelY > 0.12 ? armDelta * 0.5 : 0);
    }

    // Filter out single big jump/duck spikes from counting as steady running
    const adjustedImpulse = rawJump > 0.45 || rawDuck > 0.5 ? runImpulse * 0.25 : runImpulse;
    if (adjustedImpulse > 0.32) {
      this.runEnergy = clamp(this.runEnergy + (adjustedImpulse - 0.25) * dt * 2.4, 0, 1.2);
    } else {
      this.runEnergy = Math.max(0, this.runEnergy - dt * 1.15);
    }
    const rawRunSpeed = clamp(this.runEnergy, 0, 1);

    // Waving & hands-up detection
    const leftHandHigh = lWrist.y < lShoulder.y - shoulderSpan * 0.15;
    const rightHandHigh = rWrist.y < rShoulder.y - shoulderSpan * 0.15;
    const handsUp = leftHandHigh && rightHandHigh;

    const wristVelX =
      (Math.abs(lWrist.x - this.prevLeftWristX) + Math.abs(rWrist.x - this.prevRightWristX)) / dt;
    this.prevLeftWristX = lWrist.x;
    this.prevRightWristX = rWrist.x;

    if ((leftHandHigh || rightHandHigh) && wristVelX > 0.55) {
      this.waveEnergy = clamp(this.waveEnergy + dt * 3.2, 0, 1);
    } else {
      this.waveEnergy = Math.max(0, this.waveEnergy - dt * 1.8);
    }
    const isWaving = this.waveEnergy > 0.42;

    // --- Direct 1:1 Mirror Joint Angles ---
    // Note: MediaPipe left landmarks (11,13,15) appear on the right side of a mirrored webcam image.
    // To feel like looking in a magic mirror, we map the kid's mirrored left/right naturally:
    // Avatar left arm mirrors kid's MediaPipe right arm (screen-left) and vice versa.
    const avLeftShoulder = rShoulder;
    const avLeftElbow = rElbow;
    const avLeftWrist = rWrist;
    const avRightShoulder = lShoulder;
    const avRightElbow = lElbow;
    const avRightWrist = lWrist;

    // Arm side-raise angle: 0 = straight down, PI = straight overhead
    const leftArmZ = clamp(
      angle2D(avLeftShoulder.x - avLeftElbow.x, avLeftElbow.y - avLeftShoulder.y),
      -0.4,
      Math.PI * 0.95
    );
    const rightArmZ = clamp(
      angle2D(avRightElbow.x - avRightShoulder.x, avRightElbow.y - avRightShoulder.y),
      -0.4,
      Math.PI * 0.95
    );

    // Arm forward/back pitch using z depth + vertical swing during running
    const leftArmX = clamp((avLeftShoulder.z - avLeftWrist.z) * 2.1, -1.3, 1.5);
    const rightArmX = clamp((avRightShoulder.z - avRightWrist.z) * 2.1, -1.3, 1.5);

    const leftElbow = clamp(jointBendAngle(avLeftShoulder, avLeftElbow, avLeftWrist), 0.1, 2.3);
    const rightElbow = clamp(jointBendAngle(avRightShoulder, avRightElbow, avRightWrist), 0.1, 2.3);

    // Legs: use real MediaPipe legs if visible, else procedural lively stride driven by runSpeed!
    let leftLegX = 0;
    let rightLegX = 0;
    let leftLegZ = 0.06;
    let rightLegZ = 0.06;
    let leftKnee = 0.08;
    let rightKnee = 0.08;

    this.stridePhase += dt * (4 + rawRunSpeed * 11);

    if (legsVisible) {
      const avLeftHip = rHip;
      const avLeftKnee = rKnee;
      const avLeftAnkle = rAnkle;
      const avRightHip = lHip;
      const avRightKnee = lKnee;
      const avRightAnkle = lAnkle;

      // Knee lift height relative to hip gives super responsive running-in-place mimic!
      const thighLen = Math.max(0.12, shoulderSpan * 1.15);
      const lLift = clamp((avLeftHip.y + thighLen - avLeftKnee.y) / thighLen, -0.4, 1.25);
      const rLift = clamp((avRightHip.y + thighLen - avRightKnee.y) / thighLen, -0.4, 1.25);

      leftLegX = clamp((lLift - 0.18) * 1.45 + (avLeftHip.z - avLeftKnee.z) * 1.1, -0.95, 1.35);
      rightLegX = clamp((rLift - 0.18) * 1.45 + (avRightHip.z - avRightKnee.z) * 1.1, -0.95, 1.35);

      leftLegZ = clamp(
        angle2D(avLeftHip.x - avLeftKnee.x, avLeftKnee.y - avLeftHip.y),
        -0.25,
        1.1
      );
      rightLegZ = clamp(
        angle2D(avRightKnee.x - avRightHip.x, avRightKnee.y - avRightHip.y),
        -0.25,
        1.1
      );

      leftKnee = clamp(jointBendAngle(avLeftHip, avLeftKnee, avLeftAnkle), 0.05, 2.0);
      rightKnee = clamp(jointBendAngle(avRightHip, avRightKnee, avRightAnkle), 0.05, 2.0);
    } else if (rawRunSpeed > 0.08) {
      const swing = Math.sin(this.stridePhase) * (0.45 + rawRunSpeed * 0.75);
      leftLegX = swing;
      rightLegX = -swing;
      leftKnee = Math.max(0.1, -swing * 0.8 + 0.35);
      rightKnee = Math.max(0.1, swing * 0.8 + 0.35);
    }

    // Torso lean & twist
    const torsoLeanZ = clamp((shoulderMidX - hipMidX) * 2.5, -0.55, 0.55);
    const torsoLeanX = clamp(rawRunSpeed * 0.28 + rawDuck * 0.62, -0.2, 0.85);
    const torsoTwistY = clamp((lShoulder.z - rShoulder.z) * 1.8, -0.7, 0.7);

    // Head tilt & turn
    const headTiltZ = clamp(Math.atan2(leftEar.y - rightEar.y, leftEar.x - rightEar.x), -0.55, 0.55);
    const earMidX = (leftEar.x + rightEar.x) * 0.5;
    const headTurnY = clamp((earMidX - nose.x) * 4.5, -0.75, 0.75);

    const rawAngles: JointAngles = {
      leftArmZ,
      rightArmZ,
      leftArmX,
      rightArmX,
      leftElbow,
      rightElbow,
      leftLegX,
      rightLegX,
      leftLegZ,
      rightLegZ,
      leftKnee,
      rightKnee,
      torsoLeanX,
      torsoLeanZ,
      torsoTwistY,
      headTiltZ,
      headTurnY
    };

    // Action classification
    let action: KidAction = 'idle';
    if (rawJump > 0.35) action = 'jumping';
    else if (rawDuck > 0.38) action = 'ducking';
    else if (isWaving) action = 'waving';
    else if (handsUp) action = 'celebrating';
    else if (rawRunSpeed > 0.65) action = 'sprinting';
    else if (rawRunSpeed > 0.16) action = 'running';

    // Smooth all values with snappy EMA (zero jitter, super responsive!)
    const s = this.smoothed;
    const alpha = 0.36;
    const fastAlpha = 0.52;

    const smoothedAngles: JointAngles = {
      leftArmZ: lerp(s.angles.leftArmZ, rawAngles.leftArmZ, fastAlpha),
      rightArmZ: lerp(s.angles.rightArmZ, rawAngles.rightArmZ, fastAlpha),
      leftArmX: lerp(s.angles.leftArmX, rawAngles.leftArmX, alpha),
      rightArmX: lerp(s.angles.rightArmX, rawAngles.rightArmX, alpha),
      leftElbow: lerp(s.angles.leftElbow, rawAngles.leftElbow, alpha),
      rightElbow: lerp(s.angles.rightElbow, rawAngles.rightElbow, alpha),
      leftLegX: lerp(s.angles.leftLegX, rawAngles.leftLegX, fastAlpha),
      rightLegX: lerp(s.angles.rightLegX, rawAngles.rightLegX, fastAlpha),
      leftLegZ: lerp(s.angles.leftLegZ, rawAngles.leftLegZ, alpha),
      rightLegZ: lerp(s.angles.rightLegZ, rawAngles.rightLegZ, alpha),
      leftKnee: lerp(s.angles.leftKnee, rawAngles.leftKnee, alpha),
      rightKnee: lerp(s.angles.rightKnee, rawAngles.rightKnee, alpha),
      torsoLeanX: lerp(s.angles.torsoLeanX, rawAngles.torsoLeanX, alpha),
      torsoLeanZ: lerp(s.angles.torsoLeanZ, rawAngles.torsoLeanZ, alpha),
      torsoTwistY: lerp(s.angles.torsoTwistY, rawAngles.torsoTwistY, alpha),
      headTiltZ: lerp(s.angles.headTiltZ, rawAngles.headTiltZ, alpha),
      headTurnY: lerp(s.angles.headTurnY, rawAngles.headTurnY, alpha)
    };

    this.smoothed = {
      timestamp: nowMs,
      detected: true,
      fullBodyVisible: legsVisible,
      laneX: lerp(s.laneX, rawLaneX, 0.28),
      runSpeed: lerp(s.runSpeed, rawRunSpeed, 0.22),
      jumpHeight: lerp(s.jumpHeight, rawJump, 0.45),
      duckAmount: lerp(s.duckAmount, rawDuck, 0.4),
      isWaving,
      handsUp,
      action,
      angles: smoothedAngles
    };

    return this.smoothed;
  }

  drawSkeletonOverlay(canvas: HTMLCanvasElement): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const lm = this.lastLandmarks;
    if (!lm) return;

    const w = canvas.width;
    const h = canvas.height;

    ctx.save();
    // Mirror X to match mirrored camera video
    ctx.lineCap = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#38bdf8';
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 8;

    for (const [a, b] of POSE_CONNECTIONS) {
      const pa = lm[a];
      const pb = lm[b];
      if (!pa || !pb) continue;
      if ((pa.visibility ?? 1) < 0.35 || (pb.visibility ?? 1) < 0.35) continue;
      ctx.beginPath();
      ctx.moveTo((1 - pa.x) * w, pa.y * h);
      ctx.lineTo((1 - pb.x) * w, pb.y * h);
      ctx.stroke();
    }

    // Draw colorful glowing joint dots
    const keyJoints = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
    for (const idx of keyJoints) {
      const p = lm[idx];
      if (!p || (p.visibility ?? 1) < 0.35) continue;
      ctx.beginPath();
      ctx.fillStyle = idx === 0 ? '#facc15' : idx <= 16 ? '#f472b6' : '#4ade80';
      ctx.arc((1 - p.x) * w, p.y * h, idx === 0 ? 7 : 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  dispose(): void {
    this.landmarker?.close();
    this.landmarker = null;
  }
}

export type DemoActionPreset = 'auto' | 'run' | 'sprint' | 'jump' | 'duck' | 'wave' | 'dance';

/**
 * Interactive Virtual Kid Simulator for testing without a camera or letting kids tap/use keyboard!
 */
export class DemoPoseSimulator {
  private preset: DemoActionPreset = 'auto';
  private laneX = 0;
  private targetLaneX = 0;
  private jumpTimer = 0;
  private duckTimer = 0;
  private waveTimer = 0;
  private t = 0;

  setPreset(preset: DemoActionPreset): void {
    this.preset = preset;
    if (preset === 'jump') this.jumpTimer = 0.72;
    if (preset === 'duck') this.duckTimer = 0.9;
    if (preset === 'wave') this.waveTimer = 1.6;
  }

  getPreset(): DemoActionPreset {
    return this.preset;
  }

  triggerJump(): void {
    this.jumpTimer = 0.72;
  }

  triggerDuck(): void {
    this.duckTimer = 0.85;
  }

  triggerWave(): void {
    this.waveTimer = 1.6;
  }

  nudgeLane(delta: number): void {
    this.targetLaneX = clamp(this.targetLaneX + delta, -0.85, 0.85);
  }

  setLane(lane: number): void {
    this.targetLaneX = clamp(lane, -0.85, 0.85);
  }

  step(dt: number, nowMs: number): PoseFrame {
    this.t += dt;

    if (this.jumpTimer > 0) this.jumpTimer = Math.max(0, this.jumpTimer - dt);
    if (this.duckTimer > 0) this.duckTimer = Math.max(0, this.duckTimer - dt);
    if (this.waveTimer > 0) this.waveTimer = Math.max(0, this.waveTimer - dt);

    let runSpeed = 0.55;
    let isWaving = this.waveTimer > 0;
    let handsUp = false;

    if (this.preset === 'auto') {
      // Lively automated showcase: runs, weaves between lanes, occasionally jumps and waves
      runSpeed = 0.62 + Math.sin(this.t * 0.7) * 0.2;
      this.targetLaneX = Math.sin(this.t * 0.55) * 0.72;
      const cycle = this.t % 7.5;
      if (cycle > 2.6 && cycle < 3.2 && this.jumpTimer <= 0) {
        this.jumpTimer = 0.65;
      } else if (cycle > 5.4 && cycle < 6.4) {
        isWaving = true;
      }
    } else if (this.preset === 'sprint') {
      runSpeed = 0.98;
    } else if (this.preset === 'run') {
      runSpeed = 0.6;
    } else if (this.preset === 'wave') {
      runSpeed = 0.12;
      isWaving = true;
    } else if (this.preset === 'dance') {
      runSpeed = 0.25;
      handsUp = Math.sin(this.t * 4) > 0;
    } else if (this.preset === 'duck') {
      runSpeed = 0.45;
      if (this.duckTimer <= 0) this.duckTimer = 0.5;
    }

    this.laneX = lerp(this.laneX, this.targetLaneX, clamp(dt * 8, 0, 1));

    const jumpHeight =
      this.jumpTimer > 0 ? Math.sin((this.jumpTimer / 0.72) * Math.PI) : 0;
    const duckAmount =
      this.duckTimer > 0 ? Math.sin(Math.min(1, this.duckTimer / 0.85) * Math.PI) : 0;

    const stride = this.t * (5 + runSpeed * 11);
    const legSwing = Math.sin(stride) * (0.25 + runSpeed * 0.85);
    const armSwing = -legSwing * 0.9;

    const angles: JointAngles = {
      leftArmZ: isWaving
        ? 2.55 + Math.sin(this.t * 14) * 0.35
        : this.preset === 'dance'
          ? 1.5 + Math.sin(this.t * 6) * 0.9
          : jumpHeight > 0.2
            ? 2.2
            : 0.28 + Math.abs(armSwing) * 0.25,
      rightArmZ: isWaving
        ? 0.45
        : this.preset === 'dance'
          ? 1.5 - Math.sin(this.t * 6) * 0.9
          : jumpHeight > 0.2
            ? 2.2
            : 0.28 + Math.abs(armSwing) * 0.25,
      leftArmX: isWaving ? 0.3 : armSwing,
      rightArmX: -armSwing,
      leftElbow: isWaving ? 0.55 + Math.sin(this.t * 14) * 0.3 : 0.7 + runSpeed * 0.5,
      rightElbow: 0.7 + runSpeed * 0.5,
      leftLegX: jumpHeight > 0.2 ? 0.75 : duckAmount > 0.3 ? 0.85 : legSwing,
      rightLegX: jumpHeight > 0.2 ? -0.45 : duckAmount > 0.3 ? 0.85 : -legSwing,
      leftLegZ: this.preset === 'dance' ? 0.25 + Math.abs(Math.sin(this.t * 5)) * 0.25 : 0.08,
      rightLegZ: this.preset === 'dance' ? 0.25 + Math.abs(Math.cos(this.t * 5)) * 0.25 : 0.08,
      leftKnee: jumpHeight > 0.2 ? 1.1 : duckAmount > 0.3 ? 1.4 : Math.max(0.1, -legSwing * 0.8 + 0.4),
      rightKnee: jumpHeight > 0.2 ? 0.9 : duckAmount > 0.3 ? 1.4 : Math.max(0.1, legSwing * 0.8 + 0.4),
      torsoLeanX: runSpeed * 0.25 + duckAmount * 0.65,
      torsoLeanZ: (this.targetLaneX - this.laneX) * 0.45 + (this.preset === 'dance' ? Math.sin(this.t * 6) * 0.25 : 0),
      torsoTwistY: Math.sin(stride) * 0.14 * runSpeed,
      headTiltZ: this.preset === 'dance' ? Math.sin(this.t * 6) * 0.3 : (this.targetLaneX - this.laneX) * 0.2,
      headTurnY: (this.targetLaneX - this.laneX) * 0.35
    };

    let action: KidAction = 'running';
    if (jumpHeight > 0.25) action = 'jumping';
    else if (duckAmount > 0.3) action = 'ducking';
    else if (isWaving) action = 'waving';
    else if (handsUp || this.preset === 'dance') action = 'celebrating';
    else if (runSpeed > 0.78) action = 'sprinting';
    else if (runSpeed < 0.15) action = 'idle';

    return {
      timestamp: nowMs,
      detected: true,
      fullBodyVisible: true,
      laneX: this.laneX,
      runSpeed,
      jumpHeight,
      duckAmount,
      isWaving,
      handsUp: handsUp || jumpHeight > 0.4,
      action,
      angles
    };
  }
}
