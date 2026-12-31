export type AvatarId = 'robo' | 'dino' | 'astro' | 'hero' | 'kitty';
export type WorldId = 'subway' | 'street' | 'playground' | 'space';
export type GameMode = 'freeplay' | 'challenge';
export type CameraView = 'runner' | 'mirror' | 'side';
export type TrackingSource = 'camera' | 'demo';

export type KidAction =
  | 'idle'
  | 'running'
  | 'sprinting'
  | 'jumping'
  | 'ducking'
  | 'waving'
  | 'celebrating';

export interface JointAngles {
  // Arm raise (0 = straight down at side, +PI = straight up overhead)
  leftArmZ: number;
  rightArmZ: number;
  // Arm forward/back swing (- = back, + = forward)
  leftArmX: number;
  rightArmX: number;
  // Elbow bend (0 = straight, + = bent inward/up)
  leftElbow: number;
  rightElbow: number;
  // Leg forward/back swing (+ = knee raised forward)
  leftLegX: number;
  rightLegX: number;
  // Leg sideways spread (star jump / side step)
  leftLegZ: number;
  rightLegZ: number;
  // Knee bend (0 = straight, + = bent backward)
  leftKnee: number;
  rightKnee: number;
  // Torso lean & twist
  torsoLeanX: number;
  torsoLeanZ: number;
  torsoTwistY: number;
  // Head tilt & turn
  headTiltZ: number;
  headTurnY: number;
}

export interface PoseFrame {
  timestamp: number;
  detected: boolean;
  fullBodyVisible: boolean;
  /** Horizontal body position on screen: -1 (left) to +1 (right) */
  laneX: number;
  /** Running intensity: 0 (standing) to 1 (full sprint) */
  runSpeed: number;
  /** Jump height normalized 0..1 */
  jumpHeight: number;
  /** Squat / duck amount normalized 0..1 */
  duckAmount: number;
  /** Whether hands are raised / waving */
  isWaving: boolean;
  /** Arms wide open or overhead celebration */
  handsUp: boolean;
  /** Current high-level detected activity */
  action: KidAction;
  /** Direct limb angles mimicking the child's body */
  angles: JointAngles;
}

export interface GameStats {
  score: number;
  stars: number;
  streak: number;
  bestStreak: number;
  distanceMeters: number;
  lastEvent?: {
    id: number;
    label: string;
    color: string;
  };
}

export interface AvatarMeta {
  id: AvatarId;
  name: string;
  tagline: string;
  emoji: string;
  primaryColor: string;
  accentColor: string;
}

export interface WorldMeta {
  id: WorldId;
  name: string;
  tagline: string;
  emoji: string;
  gradient: string;
}

export const AVATARS: AvatarMeta[] = [
  {
    id: 'robo',
    name: 'Bibo Bot',
    tagline: 'Turbo Jetpack Robot',
    emoji: '🤖',
    primaryColor: '#38bdf8',
    accentColor: '#facc15'
  },
  {
    id: 'dino',
    name: 'Rexy Dino',
    tagline: 'Bouncy T-Rex Pal',
    emoji: '🦖',
    primaryColor: '#22c55e',
    accentColor: '#facc15'
  },
  {
    id: 'astro',
    name: 'Astro Nova',
    tagline: 'Star Explorer',
    emoji: '🧑‍🚀',
    primaryColor: '#f8fafc',
    accentColor: '#fb923c'
  },
  {
    id: 'hero',
    name: 'Capt. Zoom',
    tagline: 'Flying Cape Hero',
    emoji: '🦸',
    primaryColor: '#ef4444',
    accentColor: '#3b82f6'
  },
  {
    id: 'kitty',
    name: 'Mochi Cat',
    tagline: 'Ninja Kitty',
    emoji: '🐱',
    primaryColor: '#fde68a',
    accentColor: '#fb7185'
  }
];

export const WORLDS: WorldMeta[] = [
  {
    id: 'subway',
    name: 'Metro Subway',
    tagline: 'Zoom past toy trains!',
    emoji: '🚇',
    gradient: 'linear-gradient(135deg, #2563eb 0%, #7c3aed 100%)'
  },
  {
    id: 'street',
    name: 'Sunny Street',
    tagline: 'Run through toy town!',
    emoji: '🏙️',
    gradient: 'linear-gradient(135deg, #0ea5e9 0%, #f59e0b 100%)'
  },
  {
    id: 'playground',
    name: 'Wonder Park',
    tagline: 'Slides, swings & balloons!',
    emoji: '🎠',
    gradient: 'linear-gradient(135deg, #10b981 0%, #ec4899 100%)'
  },
  {
    id: 'space',
    name: 'Cosmic Moon',
    tagline: 'Bounce across the stars!',
    emoji: '🚀',
    gradient: 'linear-gradient(135deg, #312e81 0%, #c026d3 100%)'
  }
];

export function createNeutralPose(): PoseFrame {
  return {
    timestamp: Date.now(),
    detected: false,
    fullBodyVisible: false,
    laneX: 0,
    runSpeed: 0,
    jumpHeight: 0,
    duckAmount: 0,
    isWaving: false,
    handsUp: false,
    action: 'idle',
    angles: {
      leftArmZ: 0.18,
      rightArmZ: 0.18,
      leftArmX: 0,
      rightArmX: 0,
      leftElbow: 0.25,
      rightElbow: 0.25,
      leftLegX: 0,
      rightLegX: 0,
      leftLegZ: 0.05,
      rightLegZ: 0.05,
      leftKnee: 0.05,
      rightKnee: 0.05,
      torsoLeanX: 0,
      torsoLeanZ: 0,
      torsoTwistY: 0,
      headTiltZ: 0,
      headTurnY: 0
    }
  };
}
