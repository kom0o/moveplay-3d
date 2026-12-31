import * as THREE from 'three';
import type { WorldId } from '../types/game';

export interface WorldEnvironment {
  id: WorldId;
  group: THREE.Group;
  skyColor: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  ambientColor: number;
  sunColor: number;
  update: (distanceDelta: number, elapsed: number) => void;
  dispose: () => void;
}

const SEGMENT_LENGTH = 14;
const SEGMENT_COUNT = 9;
const TOTAL_LOOP = SEGMENT_LENGTH * SEGMENT_COUNT;

function stdMat(color: number, roughness = 0.65, metalness = 0.05, emissive = 0x000000, emissiveIntensity = 0) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity
  });
}

function buildToyTrain(color: number, accent: number): THREE.Group {
  const train = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.5, 9.5), stdMat(color, 0.35, 0.2));
  body.position.y = 1.45;
  body.castShadow = true;
  body.receiveShadow = true;
  train.add(body);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.36, 9.56), stdMat(accent, 0.3, 0.1));
  stripe.position.y = 1.15;
  train.add(stripe);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.25, 9.0), stdMat(0xe2e8f0, 0.4, 0.2));
  roof.position.y = 2.8;
  train.add(roof);

  // Glowing front windshield + headlights facing +Z (toward runner!)
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.9, 0.1), stdMat(0x0f172a, 0.1, 0.5));
  windshield.position.set(0, 1.95, 4.75);
  train.add(windshield);

  const lightMat = stdMat(0xfef08a, 0.1, 0, 0xfef08a, 1.4);
  for (const sx of [-0.65, 0.65]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), lightMat);
    lamp.position.set(sx, 0.95, 4.78);
    train.add(lamp);
  }

  // Side windows
  const winMat = stdMat(0xbae6fd, 0.15, 0.2, 0x38bdf8, 0.35);
  for (let i = -3; i <= 3; i += 2) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.72, 1.3), winMat);
    win.position.set(0, 1.85, i);
    train.add(win);
  }

  return train;
}

function buildCartoonTree(foliageColor: number): THREE.Group {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 1.6, 8), stdMat(0x92400e, 0.85));
  trunk.position.y = 0.8;
  trunk.castShadow = true;
  tree.add(trunk);

  const crown1 = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 10), stdMat(foliageColor, 0.75));
  crown1.position.y = 2.2;
  crown1.castShadow = true;
  tree.add(crown1);

  const crown2 = new THREE.Mesh(new THREE.SphereGeometry(0.8, 10, 10), stdMat(foliageColor, 0.75));
  crown2.position.set(0.55, 1.85, 0.2);
  tree.add(crown2);

  return tree;
}

function buildSubwaySegment(index: number): THREE.Group {
  const seg = new THREE.Group();

  // Center 3-lane metro track bed
  const trackBed = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 0.25, SEGMENT_LENGTH + 0.05),
    stdMat(0x334155, 0.8)
  );
  trackBed.position.y = -0.125;
  trackBed.receiveShadow = true;
  seg.add(trackBed);

  // Wooden/toy sleepers + shiny steel rails for 3 lanes (-2.1, 0, +2.1)
  const railMat = stdMat(0xcbd5e1, 0.25, 0.75);
  for (const laneX of [-2.1, 0, 2.1]) {
    for (const offset of [-0.45, 0.45]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.08, SEGMENT_LENGTH),
        railMat
      );
      rail.position.set(laneX + offset, 0.03, 0);
      seg.add(rail);
    }
  }

  const sleeperMat = stdMat(0x78350f, 0.85);
  for (let z = -SEGMENT_LENGTH / 2 + 1; z < SEGMENT_LENGTH / 2; z += 1.75) {
    const tie = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.05, 0.34), sleeperMat);
    tie.position.set(0, 0.01, z);
    tie.receiveShadow = true;
    seg.add(tie);
  }

  // Left & right raised colorful subway platforms with bright yellow safety edge!
  const platformMat = stdMat(0x475569, 0.65);
  const safetyMat = stdMat(0xfacc15, 0.4, 0.05, 0xfacc15, 0.15);
  const wallColors = [0x3b82f6, 0x8b5cf6, 0x06b6d4, 0xec4899];
  const tileColor = wallColors[index % wallColors.length];

  for (const side of [-1, 1]) {
    const platform = new THREE.Mesh(
      new THREE.BoxGeometry(5.5, 0.75, SEGMENT_LENGTH + 0.05),
      platformMat
    );
    platform.position.set(side * 6.35, 0.25, 0);
    platform.receiveShadow = true;
    seg.add(platform);

    const yellowLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.78, SEGMENT_LENGTH + 0.05),
      safetyMat
    );
    yellowLine.position.set(side * 3.76, 0.25, 0);
    seg.add(yellowLine);

    // Subway station pillar + glowing color stripe
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.75, 6.2, 0.75), stdMat(tileColor, 0.4));
    pillar.position.set(side * 5.2, 3.1, 0);
    pillar.castShadow = true;
    seg.add(pillar);

    // Metro station sign board
    if (index % 2 === 0) {
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.85, 3.2),
        stdMat(0x0f172a, 0.3, 0.2, tileColor, 0.45)
      );
      sign.position.set(side * 4.78, 3.9, 0);
      seg.add(sign);
    }

    // Outer metro station wall
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 6.5, SEGMENT_LENGTH + 0.05),
      stdMat(0x1e293b, 0.7)
    );
    wall.position.set(side * 9.0, 3.2, 0);
    seg.add(wall);
  }

  // Overhead glowing metro arch + neon strip!
  const arch = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.55, 0.7), stdMat(0x334155, 0.45, 0.3));
  arch.position.set(0, 6.1, 0);
  seg.add(arch);

  const neonLight = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.16, 0.26),
    stdMat(0x38bdf8, 0.1, 0, 0x38bdf8, 1.4)
  );
  neonLight.position.set(0, 5.78, 0);
  seg.add(neonLight);

  // Parked colorful toy subway trains along side platforms!
  if (index % 2 === 1) {
    const side = index % 4 === 1 ? -1 : 1;
    const train = buildToyTrain(
      side === -1 ? 0xef4444 : 0x22c55e,
      side === -1 ? 0xfacc15 : 0x38bdf8
    );
    train.position.set(side * 6.9, 0.62, 0);
    seg.add(train);
  }

  return seg;
}

function buildStreetSegment(index: number): THREE.Group {
  const seg = new THREE.Group();

  // Toy asphalt street
  const road = new THREE.Mesh(
    new THREE.BoxGeometry(7.6, 0.2, SEGMENT_LENGTH + 0.05),
    stdMat(0x475569, 0.85)
  );
  road.position.y = -0.1;
  road.receiveShadow = true;
  seg.add(road);

  // Crisp dashed lane dividers
  const lineMat = stdMat(0xfef08a, 0.5);
  for (const laneEdge of [-1.15, 1.15]) {
    for (let z = -5; z <= 5; z += 4.2) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 2.0), lineMat);
      dash.position.set(laneEdge, 0.01, z);
      seg.add(dash);
    }
  }

  // Occasional bright white zebra crosswalk!
  if (index % 3 === 0) {
    const whiteMat = stdMat(0xffffff, 0.55);
    for (let x = -2.8; x <= 2.8; x += 0.92) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.035, 2.2), whiteMat);
      stripe.position.set(x, 0.012, 0);
      seg.add(stripe);
    }
  }

  const buildingColors = [0xf472b6, 0x38bdf8, 0xfbbf24, 0x34d399, 0xa78bfa, 0xfb7185];
  const awningColors = [0xef4444, 0x2563eb, 0x10b981, 0xf97316];

  for (const side of [-1, 1]) {
    // Sidewalk & curb
    const walk = new THREE.Mesh(
      new THREE.BoxGeometry(6.2, 0.35, SEGMENT_LENGTH + 0.05),
      stdMat(0xe2e8f0, 0.75)
    );
    walk.position.set(side * 6.9, 0.08, 0);
    walk.receiveShadow = true;
    seg.add(walk);

    // Toy city buildings with colorful windows & shop awnings
    for (let b = 0; b < 2; b++) {
      const bColor = buildingColors[(index * 2 + b + (side > 0 ? 3 : 0)) % buildingColors.length];
      const h = 4.6 + ((index + b * 3) % 4) * 1.4;
      const bldg = new THREE.Mesh(new THREE.BoxGeometry(3.8, h, 5.8), stdMat(bColor, 0.55));
      bldg.position.set(side * 8.1, h / 2 + 0.2, b === 0 ? -3.4 : 3.4);
      bldg.castShadow = true;
      bldg.receiveShadow = true;
      seg.add(bldg);

      // Glowing shop awning
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.25, 3.6),
        stdMat(awningColors[(index + b) % awningColors.length], 0.4)
      );
      awning.position.set(side * 5.9, 2.2, b === 0 ? -3.4 : 3.4);
      awning.rotation.z = side * 0.25;
      seg.add(awning);

      // Windows
      const winMat = stdMat(0xe0f2fe, 0.2, 0.1, 0xbae6fd, 0.3);
      for (let wy = 3.2; wy < h - 0.5; wy += 1.45) {
        for (const wz of [-1.2, 1.2]) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.85, 0.9), winMat);
          win.position.set(side * 6.18, wy, (b === 0 ? -3.4 : 3.4) + wz);
          seg.add(win);
        }
      }
    }

    // Street lamp + cartoon tree
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 4.2, 8), stdMat(0x334155, 0.4, 0.5));
    pole.position.set(side * 4.4, 2.1, -3);
    seg.add(pole);

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 10, 10),
      stdMat(0xfef08a, 0.1, 0, 0xfef08a, 1.2)
    );
    bulb.position.set(side * 4.15, 4.2, -3);
    seg.add(bulb);

    const tree = buildCartoonTree(side === -1 ? 0x22c55e : 0x4ade80);
    tree.position.set(side * 4.55, 0.2, 0.0);
    seg.add(tree);
  }

  // Floating puffy white clouds overhead!
  if (index % 2 === 0) {
    const cloud = new THREE.Group();
    const cMat = stdMat(0xffffff, 0.9);
    for (const [cx, cy, r] of [
      [-0.9, 0, 0.75],
      [0, 0.3, 1.05],
      [0.95, 0.05, 0.8]
    ]) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), cMat);
      puff.position.set(cx, cy, 0);
      cloud.add(puff);
    }
    cloud.position.set(index % 4 === 0 ? -5.5 : 5.5, 9.2, 0);
    seg.add(cloud);
  }

  return seg;
}

function buildPlaygroundSegment(index: number): THREE.Group {
  const seg = new THREE.Group();

  // Soft pastel rainbow running track!
  const track = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 0.22, SEGMENT_LENGTH + 0.05),
    stdMat(0xfb7185, 0.72)
  );
  track.position.y = -0.11;
  track.receiveShadow = true;
  seg.add(track);

  // White bouncy track lanes
  const stripeMat = stdMat(0xffffff, 0.55);
  for (const x of [-3.3, -1.15, 1.15, 3.3]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, SEGMENT_LENGTH), stripeMat);
    line.position.set(x, 0.01, 0);
    seg.add(line);
  }

  // Lush sunny green grass fields on both sides
  for (const side of [-1, 1]) {
    const lawn = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.2, SEGMENT_LENGTH + 0.05),
      stdMat(0x4ade80, 0.85)
    );
    lawn.position.set(side * 10.6, -0.12, 0);
    lawn.receiveShadow = true;
    seg.add(lawn);

    // Cute white picket fence
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, SEGMENT_LENGTH), stdMat(0xffffff, 0.5));
    rail.position.set(side * 4.2, 0.75, 0);
    seg.add(rail);
    for (let z = -6; z <= 6; z += 2) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.1, 0.16), stdMat(0xffffff, 0.5));
      post.position.set(side * 4.2, 0.55, z);
      seg.add(post);
    }

    // Playground toys: giant colorful blocks, slides, trees, balloons!
    if ((index + (side > 0 ? 1 : 0)) % 2 === 0) {
      // Toy Slide!
      const slideGroup = new THREE.Group();
      const tower = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.8, 1.6), stdMat(0x38bdf8, 0.4));
      tower.position.y = 1.4;
      tower.castShadow = true;
      slideGroup.add(tower);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.4, 1.2, 4), stdMat(0xfacc15, 0.4));
      roof.position.y = 3.4;
      roof.rotation.y = Math.PI / 4;
      slideGroup.add(roof);

      const chute = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.2, 3.2), stdMat(0xf472b6, 0.3));
      chute.position.set(-side * 1.4, 1.35, 0);
      chute.rotation.z = side * 0.65;
      slideGroup.add(chute);

      slideGroup.position.set(side * 7.2, 0, -2);
      seg.add(slideGroup);
    } else {
      // Stacked toy alphabet blocks + trees
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, 1.8), stdMat(0xfbbf24, 0.4));
      b1.position.set(side * 7.0, 0.9, 1.5);
      b1.rotation.y = 0.25;
      b1.castShadow = true;
      seg.add(b1);

      const b2 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), stdMat(0xa78bfa, 0.4));
      b2.position.set(side * 7.1, 2.5, 1.5);
      b2.rotation.y = -0.35;
      b2.castShadow = true;
      seg.add(b2);
    }

    const tree = buildCartoonTree(0x22c55e);
    tree.position.set(side * 5.8, 0, 4.2);
    seg.add(tree);

    // Floating colorful party balloons!
    const balloonColors = [0xef4444, 0xfacc15, 0x38bdf8, 0xc084fc];
    const balloon = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 12, 10),
      stdMat(balloonColors[(index + (side > 0 ? 2 : 0)) % balloonColors.length], 0.25, 0.1)
    );
    balloon.scale.set(0.88, 1.15, 0.88);
    balloon.position.set(side * 4.8, 4.2 + (index % 3) * 0.7, -3.5);
    seg.add(balloon);
  }

  // Cheerful rainbow playground arch every 3rd segment!
  if (index % 3 === 1) {
    const archColors = [0xef4444, 0xfacc15, 0x38bdf8];
    archColors.forEach((col, ci) => {
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(4.4 - ci * 0.25, 0.16, 10, 28, Math.PI),
        stdMat(col, 0.35, 0.05, col, 0.15)
      );
      arc.position.set(0, 0.6, 0);
      seg.add(arc);
    });
  }

  return seg;
}

function buildSpaceSegment(index: number): THREE.Group {
  const seg = new THREE.Group();

  // Glowing sci-fi rainbow space bridge!
  const bridge = new THREE.Mesh(
    new THREE.BoxGeometry(7.0, 0.28, SEGMENT_LENGTH + 0.05),
    stdMat(0x1e1b4b, 0.35, 0.4)
  );
  bridge.position.y = -0.14;
  bridge.receiveShadow = true;
  seg.add(bridge);

  const neonColors = [0x38bdf8, 0xe879f9, 0x4ade80, 0xfacc15];
  const neonCol = neonColors[index % neonColors.length];
  const edgeMat = stdMat(neonCol, 0.15, 0.1, neonCol, 1.3);

  for (const x of [-3.4, 3.4]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, SEGMENT_LENGTH), edgeMat);
    rail.position.set(x, 0.08, 0);
    seg.add(rail);
  }

  for (const laneEdge of [-1.15, 1.15]) {
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.04, SEGMENT_LENGTH),
      stdMat(0x818cf8, 0.2, 0.2, 0x818cf8, 0.9)
    );
    strip.position.set(laneEdge, 0.02, 0);
    seg.add(strip);
  }

  // Glowing space rings arching over the bridge
  if (index % 2 === 0) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.6, 0.16, 10, 30, Math.PI),
      edgeMat
    );
    ring.position.set(0, 0.5, 0);
    seg.add(ring);
  }

  // Floating glowing moon rocks & crystals beside the track
  for (const side of [-1, 1]) {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.1 + (index % 3) * 0.45, 0),
      stdMat(0x4338ca, 0.7, 0.2)
    );
    rock.position.set(side * (6.2 + (index % 2) * 1.5), 1.4 + (index % 3) * 1.1, -2);
    rock.rotation.set(index, index * 0.7, 0);
    seg.add(rock);

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.65, 0),
      stdMat(neonCol, 0.15, 0.2, neonCol, 0.9)
    );
    crystal.scale.set(0.7, 1.9, 0.7);
    crystal.position.set(side * 5.2, 1.1, 3.5);
    seg.add(crystal);
  }

  return seg;
}

export function createWorld(id: WorldId): WorldEnvironment {
  const group = new THREE.Group();
  const segments: THREE.Group[] = [];

  for (let i = 0; i < SEGMENT_COUNT; i++) {
    let seg: THREE.Group;
    if (id === 'subway') seg = buildSubwaySegment(i);
    else if (id === 'street') seg = buildStreetSegment(i);
    else if (id === 'playground') seg = buildPlaygroundSegment(i);
    else seg = buildSpaceSegment(i);

    seg.position.z = 14 - i * SEGMENT_LENGTH;
    group.add(seg);
    segments.push(seg);
  }

  // Static scenic backdrop objects (giant ringed planet in Space, bright cartoon sun in Street/Playground)
  const backdrop = new THREE.Group();
  let planet: THREE.Group | null = null;
  if (id === 'space') {
    planet = new THREE.Group();
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(9, 24, 20),
      stdMat(0xc084fc, 0.5, 0.1, 0x7e22ce, 0.4)
    );
    planet.add(sphere);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(14, 1.1, 8, 40),
      stdMat(0x38bdf8, 0.3, 0.2, 0x38bdf8, 0.55)
    );
    ring.rotation.x = Math.PI * 0.38;
    ring.rotation.y = 0.3;
    planet.add(ring);
    planet.position.set(16, 18, -82);
    backdrop.add(planet);

    // Starfield
    const starPositions: number[] = [];
    for (let i = 0; i < 320; i++) {
      starPositions.push(
        (Math.random() - 0.5) * 140,
        Math.random() * 65 + 4,
        -15 - Math.random() * 105
      );
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xfef9c3, size: 0.65 })
    );
    backdrop.add(stars);
  } else if (id === 'street' || id === 'playground') {
    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(6.5, 20, 16),
      stdMat(0xfde047, 0.2, 0, 0xfacc15, 0.85)
    );
    sun.position.set(-18, 24, -85);
    backdrop.add(sun);
  }
  group.add(backdrop);

  const themes: Record<
    WorldId,
    { sky: number; fog: number; near: number; far: number; amb: number; sun: number }
  > = {
    subway: {
      sky: 0x1e293b,
      fog: 0x1e293b,
      near: 28,
      far: 92,
      amb: 0xbae6fd,
      sun: 0xffffff
    },
    street: {
      sky: 0x7dd3fc,
      fog: 0xbae6fd,
      near: 34,
      far: 98,
      amb: 0xfffbeb,
      sun: 0xfff7ed
    },
    playground: {
      sky: 0x67e8f9,
      fog: 0xa5f3fc,
      near: 34,
      far: 98,
      amb: 0xfef9c3,
      sun: 0xffffff
    },
    space: {
      sky: 0x0f0a2c,
      fog: 0x1e1b4b,
      near: 30,
      far: 105,
      amb: 0xc4b5fd,
      sun: 0xe0f2fe
    }
  };

  const t = themes[id];

  const update = (distanceDelta: number, elapsed: number) => {
    for (const seg of segments) {
      seg.position.z += distanceDelta;
      if (seg.position.z > 20) {
        seg.position.z -= TOTAL_LOOP;
      }
    }
    if (planet) {
      planet.rotation.y = elapsed * 0.08;
    }
  };

  const dispose = () => {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  };

  return {
    id,
    group,
    skyColor: t.sky,
    fogColor: t.fog,
    fogNear: t.near,
    fogFar: t.far,
    ambientColor: t.amb,
    sunColor: t.sun,
    update,
    dispose
  };
}
