import * as THREE from 'three';
import {
  createNeutralPose,
  type AvatarId,
  type CameraView,
  type GameMode,
  type GameStats,
  type PoseFrame,
  type WorldId
} from '../types/game';
import { createAvatar, type AvatarRig } from './avatars';
import { createWorld, type WorldEnvironment } from './worlds';
import { soundFx } from '../audio/soundFx';

type SpawnKind = 'star' | 'gem' | 'bubble' | 'hurdle' | 'limbo';

interface SpawnItem {
  kind: SpawnKind;
  mesh: THREE.Group;
  laneX: number;
  baseY: number;
  z: number;
  hit: boolean;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

const LANE_X = [-2.1, 0, 2.1];

export class GameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private dirLight: THREE.DirectionalLight;
  private resizeObserver: ResizeObserver;

  private avatar: AvatarRig;
  private world: WorldEnvironment;
  private mode: GameMode = 'freeplay';
  private cameraView: CameraView = 'runner';

  private currentPose: PoseFrame = createNeutralPose();
  private items: SpawnItem[] = [];
  private particles: Particle[] = [];
  private particleGeo = new THREE.SphereGeometry(0.12, 8, 8);

  private elapsed = 0;
  private spawnCooldown = 0;
  private dustCooldown = 0;
  private waveCooldown = 0;
  private wasJumping = false;
  private wasDucking = false;
  private wobbleTimer = 0;
  private cameraShake = 0;
  private eventCounter = 0;

  private stats: GameStats = {
    score: 0,
    stars: 0,
    streak: 0,
    bestStreak: 0,
    distanceMeters: 0
  };
  private onStats?: (stats: GameStats) => void;
  private lastStatsPush = 0;

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private disposed = false;

  // Smooth camera coordinates
  private camPos = new THREE.Vector3(0, 3.6, 6.2);
  private camLook = new THREE.Vector3(0, 1.4, -3.5);

  constructor(
    container: HTMLElement,
    initialAvatar: AvatarId,
    initialWorld: WorldId,
    initialMode: GameMode,
    initialCameraView: CameraView,
    onStats?: (stats: GameStats) => void
  ) {
    this.container = container;
    this.mode = initialMode;
    this.cameraView = initialCameraView;
    this.onStats = onStats;

    this.scene = new THREE.Scene();

    const width = container.clientWidth || 960;
    const height = container.clientHeight || 540;
    this.camera = new THREE.PerspectiveCamera(54, width / height, 0.1, 160);
    this.camera.position.copy(this.camPos);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    // Bright playful toy-box lighting
    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x334155, 0.95);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xffffff, 1.25);
    this.dirLight.position.set(8, 16, 10);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 48;
    const d = 14;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.scene.add(this.dirLight);

    // World + Avatar
    this.world = createWorld(initialWorld);
    this.applyWorldAtmosphere();
    this.scene.add(this.world.group);

    this.avatar = createAvatar(initialAvatar);
    this.scene.add(this.avatar.root);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastFrameMs = performance.now();
    this.loop(this.lastFrameMs);
  }

  private applyWorldAtmosphere(): void {
    this.scene.background = new THREE.Color(this.world.skyColor);
    this.scene.fog = new THREE.Fog(this.world.fogColor, this.world.fogNear, this.world.fogFar);
    this.hemiLight.color.setHex(this.world.ambientColor);
    this.dirLight.color.setHex(this.world.sunColor);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setPose(pose: PoseFrame): void {
    this.currentPose = pose;
  }

  setAvatar(id: AvatarId): void {
    if (this.avatar.id === id) return;
    const pos = this.avatar.root.position.clone();
    this.scene.remove(this.avatar.root);
    this.avatar = createAvatar(id);
    this.avatar.root.position.copy(pos);
    this.scene.add(this.avatar.root);
    this.spawnBurst(new THREE.Vector3(pos.x, 1.3, pos.z), [0xfacc15, 0x38bdf8, 0xf472b6], 18);
    soundFx.playPop();
  }

  setWorld(id: WorldId): void {
    if (this.world.id === id) return;
    this.scene.remove(this.world.group);
    this.world.dispose();
    this.world = createWorld(id);
    this.applyWorldAtmosphere();
    this.scene.add(this.world.group);
    this.clearItems();
    soundFx.playSparkle();
  }

  setMode(mode: GameMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.clearItems();
    this.stats = {
      score: 0,
      stars: 0,
      streak: 0,
      bestStreak: this.stats.bestStreak,
      distanceMeters: 0
    };
    this.emitStats(true);
  }

  setCameraView(view: CameraView): void {
    this.cameraView = view;
  }

  resetScore(): void {
    this.clearItems();
    this.stats = {
      score: 0,
      stars: 0,
      streak: 0,
      bestStreak: 0,
      distanceMeters: 0
    };
    this.emitStats(true);
  }

  private clearItems(): void {
    for (const item of this.items) {
      this.scene.remove(item.mesh);
    }
    this.items = [];
  }

  private emitEvent(label: string, color: string): void {
    this.eventCounter++;
    this.stats = {
      ...this.stats,
      lastEvent: { id: this.eventCounter, label, color }
    };
    this.emitStats(true);
  }

  private emitStats(force = false): void {
    if (!this.onStats) return;
    const now = performance.now();
    if (!force && now - this.lastStatsPush < 160) return;
    this.lastStatsPush = now;
    this.onStats({ ...this.stats });
  }

  private spawnBurst(origin: THREE.Vector3, colors: number[], count: number, upward = 4.2): void {
    for (let i = 0; i < count; i++) {
      const col = colors[i % colors.length];
      const mat = new THREE.MeshBasicMaterial({ color: col });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.copy(origin);
      const scale = 0.65 + Math.random() * 1.1;
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.8;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * spd, upward * (0.4 + Math.random() * 0.8), Math.sin(angle) * spd),
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35
      });
    }
  }

  private spawnItem(): void {
    const laneIdx = Math.floor(Math.random() * 3);
    const laneX = LANE_X[laneIdx];
    const z = -58;

    let kind: SpawnKind = 'star';
    if (this.mode === 'freeplay') {
      kind = Math.random() < 0.55 ? 'bubble' : 'star';
    } else {
      const r = Math.random();
      if (r < 0.42) kind = 'star';
      else if (r < 0.58) kind = 'gem';
      else if (r < 0.82) kind = 'hurdle';
      else kind = 'limbo';
    }

    const group = new THREE.Group();
    let baseY = 1.15;

    if (kind === 'star') {
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.55, 0),
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.65,
          roughness: 0.2,
          metalness: 0.35
        })
      );
      mesh.scale.set(1, 1.15, 0.45);
      mesh.castShadow = true;
      group.add(mesh);
      baseY = 1.25;
    } else if (kind === 'gem') {
      const mesh = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.58, 0),
        new THREE.MeshStandardMaterial({
          color: 0xf472b6,
          emissive: 0xc026d3,
          emissiveIntensity: 0.75,
          roughness: 0.15,
          metalness: 0.25
        })
      );
      mesh.castShadow = true;
      group.add(mesh);
      // Float high to reward jumping!
      baseY = 2.45;
    } else if (kind === 'bubble') {
      const colors = [0x38bdf8, 0xf472b6, 0x4ade80, 0xfacc15, 0xc084fc];
      const col = colors[Math.floor(Math.random() * colors.length)];
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.62, 16, 14),
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.35,
          roughness: 0.1,
          transparent: true,
          opacity: 0.78
        })
      );
      group.add(mesh);
      baseY = Math.random() < 0.4 ? 2.1 : 1.25;
    } else if (kind === 'hurdle') {
      // Chunky toy jump barrier!
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, 0.62, 0.42),
        new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 })
      );
      bar.position.y = 0.72;
      bar.castShadow = true;
      group.add(bar);

      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(1.94, 0.2, 0.45),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 })
      );
      stripe.position.y = 0.72;
      group.add(stripe);

      const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 });
      for (const sx of [-0.78, 0.78]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.75, 0.32), legMat);
        leg.position.set(sx, 0.37, 0);
        group.add(leg);
      }
      baseY = 0;
    } else {
      // Glowing overhead duck limbo bar!
      const postMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35 });
      for (const sx of [-0.95, 0.95]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.7, 10), postMat);
        post.position.set(sx, 1.35, 0);
        group.add(post);
      }
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, 0.58, 0.4),
        new THREE.MeshStandardMaterial({
          color: 0xa855f7,
          emissive: 0x9333ea,
          emissiveIntensity: 0.6,
          roughness: 0.3
        })
      );
      beam.position.y = 2.05;
      beam.castShadow = true;
      group.add(beam);
      baseY = 0;
    }

    group.position.set(laneX, baseY, z);
    this.scene.add(group);
    this.items.push({ kind, mesh: group, laneX, baseY, z, hit: false });
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min(0.05, Math.max(0.004, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.elapsed += dt;

    const pose = this.currentPose;

    // Trigger jump/duck/wave sound & particle celebrations!
    const isJumping = pose.jumpHeight > 0.36;
    if (isJumping && !this.wasJumping) {
      soundFx.playJump();
      this.spawnBurst(
        new THREE.Vector3(this.avatar.root.position.x, 0.3, 0),
        [0x38bdf8, 0xfacc15, 0xffffff],
        10,
        2.8
      );
    }
    this.wasJumping = isJumping;

    const isDucking = pose.duckAmount > 0.42;
    if (isDucking && !this.wasDucking) {
      soundFx.playDuck();
    }
    this.wasDucking = isDucking;

    this.waveCooldown = Math.max(0, this.waveCooldown - dt);
    if ((pose.isWaving || pose.handsUp) && this.waveCooldown <= 0) {
      this.waveCooldown = 0.65;
      soundFx.playSparkle();
      this.spawnBurst(
        new THREE.Vector3(this.avatar.root.position.x, 2.2, 0),
        [0xfacc15, 0xf472b6, 0x38bdf8, 0x4ade80],
        14,
        4.5
      );
    }

    // Move avatar smoothly across the 3 lanes based on child's horizontal position!
    const targetX = pose.laneX * 2.35;
    this.avatar.root.position.x += (targetX - this.avatar.root.position.x) * Math.min(1, dt * 10);

    // Funny gentle wobble if kid bumped an obstacle
    if (this.wobbleTimer > 0) {
      this.wobbleTimer = Math.max(0, this.wobbleTimer - dt);
      this.avatar.root.rotation.z = Math.sin(this.wobbleTimer * 35) * 0.25 * this.wobbleTimer;
    } else {
      this.avatar.root.rotation.z = 0;
    }

    // Apply exact body movement to 3D articulated avatar!
    const isMirrorView = this.cameraView === 'mirror';
    this.avatar.applyPose(pose, dt, this.elapsed, isMirrorView);

    // World forward scrolling speed tied directly to kid's running movement!
    // In Challenge mode we keep a gentle minimum stroll (3.2) so stars keep approaching; running zooms up to 22!
    // In Free Play mode standing still stops the world (or gentle drift), running zooms smoothly!
    const baseScroll = this.mode === 'challenge' ? 4.2 : 0.4;
    const worldSpeed = baseScroll + pose.runSpeed * 18.5;
    const distanceDelta = worldSpeed * dt;

    this.world.update(distanceDelta, this.elapsed);

    if (pose.runSpeed > 0.16 && pose.jumpHeight < 0.25) {
      soundFx.playStep(pose.runSpeed);
      this.dustCooldown -= dt;
      if (this.dustCooldown <= 0) {
        this.dustCooldown = Math.max(0.08, 0.24 - pose.runSpeed * 0.14);
        this.spawnBurst(
          new THREE.Vector3(
            this.avatar.root.position.x + (Math.random() - 0.5) * 0.35,
            0.12,
            0.35
          ),
          [0xffffff, 0xe2e8f0],
          2,
          1.4
        );
      }
    }

    if (pose.runSpeed > 0.1) {
      this.stats.distanceMeters += distanceDelta * 0.35;
      this.emitStats();
    }

    // Spawn & update collectibles / obstacles
    this.spawnCooldown -= dt * (0.65 + pose.runSpeed * 1.15);
    if (this.spawnCooldown <= 0 && worldSpeed > 1.8) {
      this.spawnItem();
      this.spawnCooldown = this.mode === 'challenge' ? 1.15 : 1.55;
    }

    const avatarX = this.avatar.root.position.x;
    const avatarFootY = pose.jumpHeight * 1.95;
    const avatarHeadY = 2.15 + avatarFootY - pose.duckAmount * 0.78;

    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      item.z += distanceDelta;
      item.mesh.position.z = item.z;

      if (item.kind === 'star' || item.kind === 'gem' || item.kind === 'bubble') {
        item.mesh.rotation.y += dt * 2.6;
        item.mesh.position.y = item.baseY + Math.sin(this.elapsed * 3.5 + i) * 0.18;
      }

      // Collision check near avatar Z = 0
      if (!item.hit && Math.abs(item.z) < 0.95 && Math.abs(item.laneX - avatarX) < 1.05) {
        if (item.kind === 'star' || item.kind === 'bubble') {
          item.hit = true;
          this.scene.remove(item.mesh);
          this.items.splice(i, 1);
          this.stats.stars += 1;
          this.stats.streak += 1;
          this.stats.bestStreak = Math.max(this.stats.bestStreak, this.stats.streak);
          this.stats.score += item.kind === 'star' ? 10 : 5;
          if (item.kind === 'bubble') soundFx.playPop();
          else soundFx.playStar(false);
          this.spawnBurst(
            new THREE.Vector3(item.laneX, item.baseY, 0),
            [0xfacc15, 0x38bdf8, 0xf472b6],
            14,
            4.5
          );
          this.emitEvent(item.kind === 'bubble' ? 'POP! +5 🫧' : 'STAR! +10 ⭐', '#facc15');
          continue;
        }

        if (item.kind === 'gem') {
          // Reachable by jumping or raising hands up!
          if (avatarHeadY > 1.85 || pose.handsUp) {
            item.hit = true;
            this.scene.remove(item.mesh);
            this.items.splice(i, 1);
            this.stats.stars += 3;
            this.stats.streak += 1;
            this.stats.bestStreak = Math.max(this.stats.bestStreak, this.stats.streak);
            this.stats.score += 25;
            soundFx.playStar(true);
            this.spawnBurst(
              new THREE.Vector3(item.laneX, item.baseY, 0),
              [0xf472b6, 0xc084fc, 0xfacc15, 0x38bdf8],
              22,
              5.5
            );
            this.emitEvent('SUPER JUMP! +25 💎', '#f472b6');
            continue;
          }
        }

        if (item.kind === 'hurdle') {
          if (avatarFootY < 0.72) {
            item.hit = true;
            this.wobbleTimer = 0.65;
            this.cameraShake = 0.35;
            this.stats.streak = 0;
            soundFx.playBoink();
            this.spawnBurst(new THREE.Vector3(item.laneX, 0.8, 0), [0xf97316, 0xffffff], 12, 3.0);
            this.emitEvent('BOINK! Jump higher! 🦘', '#fb923c');
          } else {
            item.hit = true;
            this.stats.score += 15;
            this.stats.streak += 1;
            this.stats.bestStreak = Math.max(this.stats.bestStreak, this.stats.streak);
            soundFx.playStar(true);
            this.emitEvent('NICE JUMP! +15 🚀', '#4ade80');
          }
        }

        if (item.kind === 'limbo') {
          if (avatarHeadY > 1.68) {
            item.hit = true;
            this.wobbleTimer = 0.65;
            this.cameraShake = 0.35;
            this.stats.streak = 0;
            soundFx.playBoink();
            this.spawnBurst(new THREE.Vector3(item.laneX, 2.0, 0), [0xa855f7, 0xffffff], 12, 3.0);
            this.emitEvent('BOINK! Duck down! 🦆', '#c084fc');
          } else {
            item.hit = true;
            this.stats.score += 15;
            this.stats.streak += 1;
            this.stats.bestStreak = Math.max(this.stats.bestStreak, this.stats.streak);
            soundFx.playStar(true);
            this.emitEvent('AWESOME DUCK! +15 🦆', '#38bdf8');
          }
        }
      }

      if (item.z > 9) {
        this.scene.remove(item.mesh);
        this.items.splice(i, 1);
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      p.vel.y -= 9.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const t = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(Math.max(0.01, t));
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      }
    }

    // Smooth cinematic camera tracking!
    const targetCamPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();

    if (this.cameraView === 'runner') {
      targetCamPos.set(avatarX * 0.42, 3.45 + pose.jumpHeight * 0.35, 6.2 - pose.runSpeed * 0.4);
      targetLook.set(avatarX * 0.25, 1.45, -5.0);
    } else if (this.cameraView === 'mirror') {
      // Face-to-face friendly view so kids watch their avatar copy every wave, dance, and jump!
      targetCamPos.set(avatarX * 0.35, 2.35 + pose.jumpHeight * 0.3, 4.9);
      targetLook.set(avatarX * 0.35, 1.42 + pose.jumpHeight * 0.35, -1.2);
    } else {
      // Classic side-scrolling arcade view!
      targetCamPos.set(6.8, 2.55, 2.4);
      targetLook.set(avatarX * 0.3, 1.35, -1.8);
    }

    this.camPos.lerp(targetCamPos, Math.min(1, dt * 6));
    this.camLook.lerp(targetLook, Math.min(1, dt * 7));

    if (this.cameraShake > 0) {
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.4);
      this.camera.position.set(
        this.camPos.x + (Math.random() - 0.5) * this.cameraShake,
        this.camPos.y + (Math.random() - 0.5) * this.cameraShake,
        this.camPos.z
      );
    } else {
      this.camera.position.copy(this.camPos);
    }
    this.camera.lookAt(this.camLook);

    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.clearItems();
    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particleGeo.dispose();
    this.world.dispose();
    this.renderer.dispose();
  }
}
