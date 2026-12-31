import * as THREE from 'three';
import type { AvatarId, PoseFrame } from '../types/game';

export interface AvatarRig {
  id: AvatarId;
  root: THREE.Group;
  bodyRoot: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  shadow: THREE.Mesh;
  extras: {
    cape?: THREE.Group;
    tail?: THREE.Group;
    antenna?: THREE.Group;
    flames?: THREE.Mesh[];
    headbandTails?: THREE.Group;
    eyes?: THREE.Mesh[];
    mouth?: THREE.Mesh;
  };
  applyPose: (pose: PoseFrame, dt: number, elapsed: number, mirrorView: boolean) => void;
}

function toyMat(color: number, roughness = 0.42, metalness = 0.08, emissive = 0x000000, emissiveIntensity = 0) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity
  });
}

function makeCapsuleMesh(radius: number, length: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.CapsuleGeometry(radius, length, 8, 14);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeRoundedBox(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d, 2, 2, 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function addShoe(parent: THREE.Group, mainMat: THREE.Material, soleMat: THREE.Material, yOffset: number) {
  const shoe = new THREE.Group();
  shoe.position.set(0, yOffset, 0);

  const upper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.38), mainMat);
  upper.position.set(0, 0.08, -0.05);
  upper.castShadow = true;
  shoe.add(upper);

  const toe = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), mainMat);
  toe.scale.set(0.95, 0.65, 1.0);
  toe.position.set(0, 0.075, -0.22);
  toe.castShadow = true;
  shoe.add(toe);

  const sole = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.055, 0.44), soleMat);
  sole.position.set(0, 0.025, -0.07);
  sole.castShadow = true;
  shoe.add(sole);

  parent.add(shoe);
}

function addEyesAndSmile(
  head: THREE.Group,
  zFront: number,
  eyeColor = 0x1e293b,
  eyeWhite = true,
  eyeY = 0.04,
  eyeSpacing = 0.14,
  emissiveEye = false
): { eyes: THREE.Mesh[]; mouth: THREE.Mesh } {
  const eyes: THREE.Mesh[] = [];
  const pupilMat = emissiveEye
    ? toyMat(eyeColor, 0.2, 0.1, eyeColor, 1.1)
    : toyMat(eyeColor, 0.15, 0.1);
  const whiteMat = toyMat(0xffffff, 0.2, 0.0);

  for (const side of [-1, 1]) {
    if (eyeWhite) {
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 12), whiteMat);
      sclera.scale.set(0.95, 1.15, 0.5);
      sclera.position.set(side * eyeSpacing, eyeY, zFront);
      head.add(sclera);
    }
    const pupil = new THREE.Mesh(
      new THREE.SphereGeometry(eyeWhite ? 0.048 : 0.068, 12, 12),
      pupilMat
    );
    pupil.scale.set(1, 1.15, 0.55);
    pupil.position.set(side * eyeSpacing, eyeY, zFront + (eyeWhite ? 0.028 : 0.01));
    head.add(pupil);
    eyes.push(pupil);

    if (eyeWhite) {
      const sparkle = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), whiteMat);
      sparkle.position.set(side * eyeSpacing + 0.018, eyeY + 0.02, zFront + 0.052);
      head.add(sparkle);
    }
  }

  // Cheerful smiling mouth (curved torus arc)
  const mouthMat = emissiveEye
    ? toyMat(0x38bdf8, 0.2, 0.1, 0x38bdf8, 0.9)
    : toyMat(0x1e1b4b, 0.3, 0.0);
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.09, 0.02, 8, 16, Math.PI),
    mouthMat
  );
  mouth.rotation.z = Math.PI;
  mouth.position.set(0, eyeY - 0.12, zFront + 0.015);
  head.add(mouth);

  return { eyes, mouth };
}

export function createAvatar(id: AvatarId): AvatarRig {
  const root = new THREE.Group();
  const bodyRoot = new THREE.Group();
  root.add(bodyRoot);

  // Soft blob shadow beneath the avatar
  const shadowGeo = new THREE.CircleGeometry(0.62, 24);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: 0.32,
    depthWrite: false
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  // Palette per avatar
  const palettes: Record<
    AvatarId,
    {
      body: number;
      secondary: number;
      accent: number;
      limb: number;
      hand: number;
      shoe: number;
      sole: number;
    }
  > = {
    robo: {
      body: 0x38bdf8,
      secondary: 0xe2e8f0,
      accent: 0xfacc15,
      limb: 0x60a5fa,
      hand: 0xfacc15,
      shoe: 0x1d4ed8,
      sole: 0x38bdf8
    },
    dino: {
      body: 0x22c55e,
      secondary: 0xfef08a,
      accent: 0xfacc15,
      limb: 0x16a34a,
      hand: 0x4ade80,
      shoe: 0xef4444,
      sole: 0xffffff
    },
    astro: {
      body: 0xf8fafc,
      secondary: 0xfb923c,
      accent: 0x38bdf8,
      limb: 0xe2e8f0,
      hand: 0xf97316,
      shoe: 0xf97316,
      sole: 0x334155
    },
    hero: {
      body: 0x2563eb,
      secondary: 0xef4444,
      accent: 0xfacc15,
      limb: 0x3b82f6,
      hand: 0xef4444,
      shoe: 0xef4444,
      sole: 0xfacc15
    },
    kitty: {
      body: 0xa78bfa,
      secondary: 0xfde68a,
      accent: 0xfb7185,
      limb: 0xfde68a,
      hand: 0xfef3c7,
      shoe: 0x34d399,
      sole: 0xffffff
    }
  };

  const pal = palettes[id];
  const bodyMat = toyMat(pal.body, 0.38, id === 'robo' ? 0.35 : 0.06);
  const secondaryMat = toyMat(pal.secondary, 0.42, 0.08);
  const accentMat = toyMat(pal.accent, 0.32, 0.15);
  const limbMat = toyMat(pal.limb, 0.42, id === 'robo' ? 0.25 : 0.05);
  const handMat = toyMat(pal.hand, 0.38, 0.08);
  const shoeMat = toyMat(pal.shoe, 0.35, 0.1);
  const soleMat = toyMat(pal.sole, 0.45, 0.05);

  // Skeleton hierarchy (default facing -Z)
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.88, 0);
  bodyRoot.add(pelvis);

  const pelvisMesh = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), secondaryMat);
  pelvisMesh.scale.set(1.12, 0.72, 0.88);
  pelvisMesh.castShadow = true;
  pelvis.add(pelvisMesh);

  const torso = new THREE.Group();
  torso.position.set(0, 0.1, 0);
  pelvis.add(torso);

  // Torso shape
  if (id === 'robo') {
    const chest = makeRoundedBox(0.68, 0.68, 0.46, bodyMat);
    chest.position.set(0, 0.36, 0);
    torso.add(chest);
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.08, 18),
      toyMat(0xfacc15, 0.2, 0.2, 0xfacc15, 0.8)
    );
    core.rotation.x = Math.PI / 2;
    core.position.set(0, 0.4, -0.23);
    torso.add(core);
  } else {
    const chest = makeCapsuleMesh(0.32, 0.3, bodyMat);
    chest.scale.set(1.06, 1.0, 0.86);
    chest.position.set(0, 0.37, 0);
    torso.add(chest);
  }

  // Torso belly/badge details
  if (id === 'dino') {
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 12), secondaryMat);
    belly.scale.set(0.95, 1.15, 0.5);
    belly.position.set(0, 0.34, -0.22);
    torso.add(belly);
    for (let i = 0; i < 3; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 8), accentMat);
      spike.rotation.x = Math.PI / 2.4;
      spike.position.set(0, 0.56 - i * 0.18, 0.28);
      spike.castShadow = true;
      torso.add(spike);
    }
  } else if (id === 'astro') {
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.11, 18), secondaryMat);
    belt.position.set(0, 0.13, 0);
    torso.add(belt);
    const badge = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.1, 0),
      toyMat(0xfacc15, 0.25, 0.3, 0xfacc15, 0.55)
    );
    badge.position.set(0, 0.42, -0.28);
    torso.add(badge);
  } else if (id === 'hero') {
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 18), accentMat);
    belt.position.set(0, 0.12, 0);
    torso.add(belt);
    const emblem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.13, 0),
      toyMat(0xfacc15, 0.2, 0.2, 0xfacc15, 0.4)
    );
    emblem.scale.set(1.1, 1.2, 0.4);
    emblem.position.set(0, 0.42, -0.28);
    torso.add(emblem);
  } else if (id === 'kitty') {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 10, 20), accentMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.67, 0);
    torso.add(collar);
    const bell = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 12, 12),
      toyMat(0xfacc15, 0.2, 0.4)
    );
    bell.position.set(0, 0.61, -0.26);
    torso.add(bell);
  }

  const extras: AvatarRig['extras'] = {};

  // Back accessories: jetpacks, cape, tail
  if (id === 'robo' || id === 'astro') {
    const pack = new THREE.Group();
    pack.position.set(0, 0.4, 0.3);
    const packBox = makeRoundedBox(0.46, 0.44, 0.22, secondaryMat);
    pack.add(packBox);
    const flames: THREE.Mesh[] = [];
    for (const side of [-0.14, 0.14]) {
      const nozzle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.075, 0.095, 0.16, 12),
        toyMat(0x475569, 0.3, 0.5)
      );
      nozzle.position.set(side, -0.24, 0.02);
      pack.add(nozzle);

      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.085, 0.36, 10),
        toyMat(id === 'robo' ? 0x38bdf8 : 0xfb923c, 0.1, 0, id === 'robo' ? 0x38bdf8 : 0xf97316, 1.5)
      );
      flame.rotation.x = Math.PI;
      flame.position.set(side, -0.46, 0.02);
      pack.add(flame);
      flames.push(flame);
    }
    torso.add(pack);
    extras.flames = flames;
  }

  if (id === 'hero') {
    const cape = new THREE.Group();
    cape.position.set(0, 0.66, 0.24);
    const capeMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.88, 0.05),
      toyMat(0xef4444, 0.55, 0.04)
    );
    capeMesh.position.set(0, -0.44, 0.05);
    capeMesh.castShadow = true;
    cape.add(capeMesh);
    torso.add(cape);
    extras.cape = cape;
  }

  if (id === 'dino' || id === 'kitty') {
    const tail = new THREE.Group();
    tail.position.set(0, 0.06, 0.25);
    if (id === 'dino') {
      const seg1 = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.72, 12), bodyMat);
      seg1.rotation.x = Math.PI * 0.42;
      seg1.position.set(0, -0.02, 0.32);
      seg1.castShadow = true;
      tail.add(seg1);
    } else {
      const seg1 = makeCapsuleMesh(0.065, 0.45, secondaryMat);
      seg1.rotation.x = Math.PI * 0.36;
      seg1.position.set(0, 0.08, 0.24);
      tail.add(seg1);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), accentMat);
      tip.position.set(0, 0.28, 0.45);
      tail.add(tip);
    }
    pelvis.add(tail);
    extras.tail = tail;
  }

  // HEAD (big chunky kid-friendly proportions!)
  const head = new THREE.Group();
  head.position.set(0, 0.78, 0);
  torso.add(head);

  // Remember: front of avatar is -Z, so face details go at negative Z!
  // Let's wrap face features in a frontFace group rotated PI around Y so +Z inside frontFace points to avatar front (-Z)!
  const frontFace = new THREE.Group();
  frontFace.rotation.y = Math.PI;
  head.add(frontFace);

  if (id === 'robo') {
    const cranium = makeRoundedBox(0.68, 0.56, 0.56, bodyMat);
    cranium.position.y = 0.26;
    head.add(cranium);

    const visor = makeRoundedBox(0.56, 0.34, 0.08, toyMat(0x0f172a, 0.15, 0.4));
    visor.position.set(0, 0.26, 0.27);
    frontFace.add(visor);

    const { eyes, mouth } = addEyesAndSmile(frontFace, 0.3, 0x38bdf8, false, 0.28, 0.14, true);
    extras.eyes = eyes;
    extras.mouth = mouth;

    for (const side of [-0.37, 0.37]) {
      const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 14), accentMat);
      ear.rotation.z = Math.PI / 2;
      ear.position.set(side, 0.26, 0);
      head.add(ear);
    }

    const antenna = new THREE.Group();
    antenna.position.set(0, 0.54, 0);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.24, 8), secondaryMat);
    rod.position.y = 0.12;
    antenna.add(rod);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 12, 12),
      toyMat(0xfacc15, 0.2, 0.1, 0xfacc15, 1.0)
    );
    bulb.position.y = 0.26;
    antenna.add(bulb);
    head.add(antenna);
    extras.antenna = antenna;
  } else if (id === 'dino') {
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 14), bodyMat);
    cranium.scale.set(1.02, 0.96, 1.08);
    cranium.position.y = 0.26;
    cranium.castShadow = true;
    head.add(cranium);

    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.34), bodyMat);
    snout.position.set(0, 0.19, 0.3);
    snout.castShadow = true;
    frontFace.add(snout);

    for (const side of [-0.1, 0.1]) {
      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), toyMat(0x14532d));
      nostril.position.set(side, 0.25, 0.46);
      frontFace.add(nostril);
    }
    for (const side of [-0.12, 0.12]) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 6), toyMat(0xffffff));
      tooth.rotation.x = Math.PI;
      tooth.position.set(side, 0.05, 0.42);
      frontFace.add(tooth);
    }

    const { eyes, mouth } = addEyesAndSmile(frontFace, 0.33, 0x0f172a, true, 0.33, 0.15, false);
    mouth.position.set(0, 0.12, 0.46);
    extras.eyes = eyes;
    extras.mouth = mouth;

    for (let i = 0; i < 3; i++) {
      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.18, 8), accentMat);
      crest.position.set(0, 0.57 - i * 0.1, -0.05 + i * 0.18);
      crest.rotation.x = i * 0.45;
      head.add(crest);
    }
  } else if (id === 'astro') {
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.4, 20, 18),
      toyMat(0xf8fafc, 0.22, 0.12)
    );
    helmet.position.y = 0.28;
    helmet.castShadow = true;
    head.add(helmet);

    const visor = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 18, 16),
      toyMat(0x1e293b, 0.1, 0.65)
    );
    visor.scale.set(0.98, 0.82, 0.55);
    visor.position.set(0, 0.28, 0.22);
    frontFace.add(visor);

    const { eyes, mouth } = addEyesAndSmile(frontFace, 0.39, 0xfef08a, false, 0.3, 0.13, true);
    extras.eyes = eyes;
    extras.mouth = mouth;

    for (const side of [-0.4, 0.4]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14), secondaryMat);
      pod.rotation.z = Math.PI / 2;
      pod.position.set(side, 0.28, 0);
      head.add(pod);
    }
  } else if (id === 'hero') {
    const skinMat = toyMat(0xfdba74, 0.55, 0.02);
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 16), skinMat);
    cranium.position.y = 0.27;
    cranium.castShadow = true;
    head.add(cranium);

    // Fun spiky hair
    const hairMat = toyMat(0x451a03, 0.6, 0.02);
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
    hairCap.position.y = 0.3;
    head.add(hairCap);
    for (let i = -1; i <= 1; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 8), hairMat);
      spike.position.set(i * 0.12, 0.62, -0.05);
      spike.rotation.z = -i * 0.25;
      spike.rotation.x = -0.25;
      head.add(spike);
    }

    // Superhero mask strip
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.17, 0.16), bodyMat);
    mask.position.set(0, 0.3, 0.27);
    frontFace.add(mask);

    const { eyes, mouth } = addEyesAndSmile(frontFace, 0.33, 0x0f172a, true, 0.3, 0.13, false);
    extras.eyes = eyes;
    extras.mouth = mouth;
  } else {
    // Mochi Ninja Kitty
    const furMat = toyMat(0xfef3c7, 0.5, 0.02);
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.35, 18, 16), furMat);
    cranium.scale.set(1.06, 0.96, 0.96);
    cranium.position.y = 0.27;
    cranium.castShadow = true;
    head.add(cranium);

    // Pointy cat ears
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.24, 4), furMat);
      ear.position.set(side * 0.23, 0.57, 0);
      ear.rotation.z = -side * 0.28;
      ear.castShadow = true;
      head.add(ear);

      const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.14, 4), accentMat);
      innerEar.position.set(side * 0.23, 0.56, -0.04);
      innerEar.rotation.z = -side * 0.28;
      head.add(innerEar);

      // Cute rosy cheeks
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), accentMat);
      cheek.scale.set(1.2, 0.7, 0.4);
      cheek.position.set(side * 0.21, 0.21, 0.29);
      frontFace.add(cheek);
    }

    // Ninja headband + fluttering ribbons
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.05, 8, 22), accentMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.42;
    head.add(band);

    const headbandTails = new THREE.Group();
    headbandTails.position.set(0, 0.42, 0.34);
    for (const side of [-0.07, 0.07]) {
      const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.38), accentMat);
      ribbon.position.set(side, -0.02, 0.18);
      ribbon.rotation.y = side * 2;
      headbandTails.add(ribbon);
    }
    head.add(headbandTails);
    extras.headbandTails = headbandTails;

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), accentMat);
    nose.position.set(0, 0.23, 0.35);
    frontFace.add(nose);

    const { eyes, mouth } = addEyesAndSmile(frontFace, 0.32, 0x1e1b4b, true, 0.29, 0.14, false);
    extras.eyes = eyes;
    extras.mouth = mouth;
  }

  // ARMS (local -X = avatar's left side when facing -Z, local +X = avatar's right side)
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.42, 0.62, 0);
    torso.add(shoulder);

    const shoulderBall = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 10), accentMat);
    shoulder.add(shoulderBall);

    const upperArm = makeCapsuleMesh(0.095, 0.22, limbMat);
    upperArm.position.set(0, -0.17, 0);
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.34, 0);
    shoulder.add(elbow);

    const forearm = makeCapsuleMesh(0.085, 0.2, limbMat);
    forearm.position.set(0, -0.14, 0);
    elbow.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 12), handMat);
    hand.position.set(0, -0.29, 0);
    hand.castShadow = true;
    elbow.add(hand);

    return { shoulder, elbow };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // LEGS
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.18, -0.04, 0);
    pelvis.add(hip);

    const thigh = makeCapsuleMesh(0.115, 0.24, limbMat);
    thigh.position.set(0, -0.2, 0);
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.4, 0);
    hip.add(knee);

    const shin = makeCapsuleMesh(0.1, 0.22, limbMat);
    shin.position.set(0, -0.19, 0);
    knee.add(shin);

    addShoe(knee, shoeMat, soleMat, -0.42);
    return { hip, knee };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  let facingAngle = 0;

  const applyPose = (pose: PoseFrame, dt: number, elapsed: number, mirrorView: boolean) => {
    // Smoothly turn avatar to face camera in Mirror View, or face forward (-Z) in Runner/Side view
    const targetFacing = mirrorView ? Math.PI : 0;
    facingAngle += (targetFacing - facingAngle) * Math.min(1, dt * 9);
    bodyRoot.rotation.y = facingAngle;

    const a = pose.angles;

    // When facing camera (mirrorView), swap local left/right so screen-left/right matches child's reflection 1:1!
    const lArmZ = mirrorView ? a.rightArmZ : a.leftArmZ;
    const rArmZ = mirrorView ? a.leftArmZ : a.rightArmZ;
    const lArmX = mirrorView ? a.rightArmX : a.leftArmX;
    const rArmX = mirrorView ? a.leftArmX : a.rightArmX;
    const lElbow = mirrorView ? a.rightElbow : a.leftElbow;
    const rElbow = mirrorView ? a.leftElbow : a.rightElbow;

    const lLegX = mirrorView ? a.rightLegX : a.leftLegX;
    const rLegX = mirrorView ? a.leftLegX : a.rightLegX;
    const lLegZ = mirrorView ? a.rightLegZ : a.leftLegZ;
    const rLegZ = mirrorView ? a.leftLegZ : a.rightLegZ;
    const lKnee = mirrorView ? a.rightKnee : a.leftKnee;
    const rKnee = mirrorView ? a.leftKnee : a.rightKnee;

    // Vertical bounce while running + jump arc + crouch
    const runBounce = pose.runSpeed > 0.12 ? Math.abs(Math.sin(elapsed * (7 + pose.runSpeed * 9))) * 0.14 * pose.runSpeed : Math.sin(elapsed * 2.5) * 0.025;
    const jumpY = pose.jumpHeight * 1.95;
    const duckY = -pose.duckAmount * 0.42;

    pelvis.position.y = Math.max(0.42, 0.88 + runBounce + jumpY + duckY);

    // Ground shadow shrinks and softens during jump
    const shadowScale = Math.max(0.42, 1 - pose.jumpHeight * 0.55);
    shadow.scale.set(shadowScale, shadowScale, 1);
    (shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.1, 0.34 - pose.jumpHeight * 0.22);

    // Torso lean & twist
    torso.rotation.x = -a.torsoLeanX * (mirrorView ? 0.45 : 1);
    torso.rotation.z = mirrorView ? a.torsoLeanZ : -a.torsoLeanZ;
    torso.rotation.y = mirrorView ? -a.torsoTwistY : a.torsoTwistY;

    // Head tilt & playful look
    head.rotation.z = mirrorView ? a.headTiltZ : -a.headTiltZ;
    head.rotation.y = mirrorView ? -a.headTurnY : a.headTurnY;
    head.rotation.x = pose.jumpHeight * 0.15 - pose.duckAmount * 0.25;

    // Arms: rotation.z = -lArmZ raises local -X arm outward/upward; +rArmZ raises local +X arm outward/upward
    leftArm.shoulder.rotation.z = -lArmZ;
    leftArm.shoulder.rotation.x = lArmX;
    leftArm.elbow.rotation.x = lElbow * 0.72;
    leftArm.elbow.rotation.z = -lElbow * 0.22;

    rightArm.shoulder.rotation.z = rArmZ;
    rightArm.shoulder.rotation.x = rArmX;
    rightArm.elbow.rotation.x = rElbow * 0.72;
    rightArm.elbow.rotation.z = rElbow * 0.22;

    // Legs: +X swings leg forward toward -Z!
    leftLeg.hip.rotation.x = lLegX;
    leftLeg.hip.rotation.z = -lLegZ;
    leftLeg.knee.rotation.x = -lKnee;

    rightLeg.hip.rotation.x = rLegX;
    rightLeg.hip.rotation.z = rLegZ;
    rightLeg.knee.rotation.x = -rKnee;

    // Expressive secondary animations!
    if (extras.cape) {
      const flutter = Math.sin(elapsed * (10 + pose.runSpeed * 12)) * (0.08 + pose.runSpeed * 0.16);
      extras.cape.rotation.x = 0.18 + pose.runSpeed * 0.75 + pose.jumpHeight * 0.55 + flutter;
    }

    if (extras.tail) {
      extras.tail.rotation.y = Math.sin(elapsed * (5 + pose.runSpeed * 8)) * 0.45;
      extras.tail.rotation.x = pose.jumpHeight * 0.35;
    }

    if (extras.antenna) {
      extras.antenna.rotation.z = Math.sin(elapsed * 8) * (0.08 + pose.runSpeed * 0.22);
      extras.antenna.rotation.x = pose.runSpeed * 0.35;
    }

    if (extras.headbandTails) {
      extras.headbandTails.rotation.x = 0.15 + pose.runSpeed * 0.5 + Math.sin(elapsed * 12) * 0.14;
      extras.headbandTails.rotation.y = Math.sin(elapsed * 9) * 0.22;
    }

    if (extras.flames) {
      const thrust = 0.25 + pose.runSpeed * 0.9 + pose.jumpHeight * 1.4;
      for (const flame of extras.flames) {
        const flicker = 0.85 + Math.sin(elapsed * 35) * 0.2;
        flame.scale.set(0.7 + thrust * 0.35, thrust * flicker, 0.7 + thrust * 0.35);
        flame.visible = thrust > 0.3;
      }
    }

    // Cute periodic blink + excited eyes when jumping or waving!
    if (extras.eyes) {
      const blinkCycle = elapsed % 3.6;
      const isBlinking = blinkCycle > 3.45 && blinkCycle < 3.57;
      const excite = pose.jumpHeight > 0.3 || pose.isWaving || pose.handsUp ? 1.25 : 1.0;
      for (const eye of extras.eyes) {
        eye.scale.y = isBlinking ? 0.12 : 1.15 * excite;
        eye.scale.x = excite;
      }
    }
  };

  return {
    id,
    root,
    bodyRoot,
    pelvis,
    torso,
    head,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    shadow,
    extras,
    applyPose
  };
}
