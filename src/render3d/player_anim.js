import { THREE } from './shared.js';

// Scratch objects zero-allocation pour 60 FPS
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _rChar = new THREE.Quaternion();
const _qLocal = new THREE.Quaternion();
const _targetQ = new THREE.Quaternion();
const _particlePos = new THREE.Vector3();

function poseBone(rig, shortName, pitchX, yawY, rollZ, blend) {
  const entry = rig.bones[shortName];
  if (!entry) return;
  _euler.set(pitchX, yawY, rollZ, 'YXZ');
  _rChar.setFromEuler(_euler);
  _qLocal.copy(entry.invRestCharQ).multiply(_rChar).multiply(entry.restCharQ);
  _targetQ.copy(entry.restQ).multiply(_qLocal);
  entry.bone.quaternion.slerp(_targetQ, blend);
}

function setHipsOffset(rig, dxLeft, dyUp, dzFwd, blend) {
  const entry = rig.bones.Hips;
  if (!entry) return;
  // glbGroup.rotation.y = -PI/2 maps GLB +X -> char +Z and GLB -Z -> char +X
  entry.bone.position.x = THREE.MathUtils.lerp(entry.bone.position.x, entry.restPos.x + dzFwd, blend);
  entry.bone.position.y = THREE.MathUtils.lerp(entry.bone.position.y, entry.restPos.y + dyUp, blend);
  entry.bone.position.z = THREE.MathUtils.lerp(entry.bone.position.z, entry.restPos.z - dxLeft, blend);
}

export function buildUltimateFxMeshes(bodyGroup, regStealthMat) {
  // 1. FX Ultimate Feuille : vortex de 7 pétales de feuilles + 2 anneaux de vent ascendants
  const leafFxGroup = new THREE.Group();
  leafFxGroup.visible = false;
  const leafMatA = regStealthMat(new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false }));
  const leafMatB = regStealthMat(new THREE.MeshBasicMaterial({ color: 0xa3e635, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false }));
  const leafRingMat = regStealthMat(new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false }));
  const leafGeo = new THREE.OctahedronGeometry(0.14, 0);
  const leafPetals = [];
  for (let i = 0; i < 7; i++) {
    const petal = new THREE.Mesh(leafGeo, i % 2 === 0 ? leafMatA : leafMatB);
    petal.scale.set(0.45, 1.35, 0.18);
    leafFxGroup.add(petal);
    leafPetals.push({ mesh: petal, phase: (i / 7) * Math.PI * 2 });
  }
  const leafRings = [0, 1].map((idx) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95 + idx * 0.18, 0.032, 6, 28), leafRingMat);
    ring.rotation.x = Math.PI / 2;
    leafFxGroup.add(ring);
    return { mesh: ring, phase: idx * Math.PI };
  });
  bodyGroup.add(leafFxGroup);

  // 2. FX Ultimate Eau : rubans de waterbending tourbillonnants + gouttelettes
  const waterBendFxGroup = new THREE.Group();
  waterBendFxGroup.visible = false;
  const waterArcMatA = regStealthMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.82, depthWrite: false }));
  const waterArcMatB = regStealthMat(new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.9, depthWrite: false }));
  const waterRibbonA = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.075, 8, 28, Math.PI * 1.45), waterArcMatA);
  waterRibbonA.position.y = 1.42;
  waterRibbonA.rotation.x = Math.PI * 0.36;
  waterBendFxGroup.add(waterRibbonA);
  const waterRibbonB = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.055, 8, 24, Math.PI * 1.3), waterArcMatB);
  waterRibbonB.position.y = 1.56;
  waterRibbonB.rotation.x = -Math.PI * 0.32;
  waterBendFxGroup.add(waterRibbonB);
  const waterDropGeo = new THREE.SphereGeometry(0.085, 8, 8);
  const waterDrops = [0, 1, 2, 3].map((i) => {
    const drop = new THREE.Mesh(waterDropGeo, i % 2 === 0 ? waterArcMatB : waterArcMatA);
    waterBendFxGroup.add(drop);
    return { mesh: drop, phase: (i / 4) * Math.PI * 2 };
  });
  bodyGroup.add(waterBendFxGroup);

  // 3. FX Ultimate Feu : sphère Kaméhameha + halo d'énergie
  const fireKameFxGroup = new THREE.Group();
  fireKameFxGroup.visible = false;
  const kameCoreMat = regStealthMat(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96, depthWrite: false }));
  const kameAuraMat = regStealthMat(new THREE.MeshBasicMaterial({ color: 0xff6b00, transparent: true, opacity: 0.65, depthWrite: false }));
  const kameRingMat = regStealthMat(new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.9, depthWrite: false }));
  fireKameFxGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), kameCoreMat));
  fireKameFxGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 14), kameAuraMat));
  const kameRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.036, 8, 22), kameRingMat);
  fireKameFxGroup.add(kameRing);
  bodyGroup.add(fireKameFxGroup);

  return {
    leafFxGroup,
    leafPetals,
    leafRings,
    waterBendFxGroup,
    waterRibbonA,
    waterRibbonB,
    waterDrops,
    fireKameFxGroup,
    kameRing,
    kameAuraMat
  };
}

function updateLeafFx(p, nowSec, emitParticles) {
  const mesh = p.mesh;
  if (!mesh.leafFxGroup) return;
  const active = p.leafUltTimer > 0 && p.state === 'standing' && !p.carryingBall;
  mesh.leafFxGroup.visible = active;
  if (!active) return;

  for (let i = 0; i < mesh.leafPetals.length; i++) {
    const lp = mesh.leafPetals[i];
    const ang = nowSec * 6.5 + lp.phase;
    const h = 0.25 + ((nowSec * 1.45 + i * 0.28) % 2.15);
    const r = 0.72 + Math.sin(ang * 2) * 0.14;
    lp.mesh.position.set(Math.cos(ang) * r, h, Math.sin(ang) * r);
    lp.mesh.rotation.set(nowSec * 4.2, ang, nowSec * 3.1);
  }
  for (let i = 0; i < mesh.leafRings.length; i++) {
    const lr = mesh.leafRings[i];
    const t = (nowSec * 1.8 + lr.phase * 0.2) % 1.0;
    lr.mesh.position.y = 0.22 + t * 1.95;
    const s = 0.8 + t * 0.45;
    lr.mesh.scale.set(s, s, 1);
  }
  if (emitParticles && Math.random() < 0.35) {
    _particlePos.set(p.pos.x + (Math.random() - 0.5) * 0.8, p.pos.y + 0.6 + Math.random() * 1.1, p.pos.z + (Math.random() - 0.5) * 0.8);
    emitParticles(_particlePos, Math.random() < 0.5 ? 0x4ade80 : 0xa3e635, 1);
  }
}

function updateFireKameFx(p, anim, nowSec) {
  const mesh = p.mesh;
  if (!mesh.fireKameFxGroup) return;
  if (!anim || anim.type !== 'fire') {
    mesh.fireKameFxGroup.visible = false;
    return;
  }
  mesh.fireKameFxGroup.visible = true;
  mesh.kameRing.rotation.x = nowSec * 14;
  mesh.kameRing.rotation.y = nowSec * 10;

  if (anim.phase === 'charge') {
    const prog = Math.min(1, anim.elapsed / Math.max(0.05, anim.chargeDur || 0.5));
    const jitter = (Math.random() - 0.5) * 0.04 * prog;
    // Sphère en charge à la hanche droite
    mesh.fireKameFxGroup.position.set(-0.42 + jitter, 1.16 + jitter, -0.18);
    const sc = (anim.evolved ? 1.28 : 1.0) * (0.28 + prog * 0.88 + Math.sin(nowSec * 42) * 0.08);
    mesh.fireKameFxGroup.scale.setScalar(sc);
    mesh.kameAuraMat.opacity = 0.45 + prog * 0.45;
  } else {
    const prog = Math.min(1, anim.elapsed / Math.max(0.1, anim.fireDur || 0.7));
    const fade = Math.max(0, 1 - prog);
    mesh.fireKameFxGroup.position.set(0, 1.48, 0.92 + prog * 0.12);
    const sc = (anim.evolved ? 1.45 : 1.12) * (0.65 + fade * 0.55);
    mesh.fireKameFxGroup.scale.setScalar(Math.max(0.05, sc));
    mesh.kameAuraMat.opacity = fade * 0.75;
  }
}

function updateWaterBendFx(p, anim, nowSec, emitParticles) {
  const mesh = p.mesh;
  if (!mesh.waterBendFxGroup) return;
  if (!anim || (anim.type !== 'water_wave' && anim.type !== 'water_pull')) {
    mesh.waterBendFxGroup.visible = false;
    return;
  }
  mesh.waterBendFxGroup.visible = true;
  const dur = Math.max(0.1, anim.duration || 0.9);
  const prog = Math.min(1, anim.elapsed / dur);
  const isPull = anim.type === 'water_pull';

  const rScale = isPull ? 1.35 - prog * 0.65 : 0.72 + Math.sin(prog * Math.PI) * 0.68;
  mesh.waterBendFxGroup.scale.setScalar(rScale);
  mesh.waterRibbonA.rotation.z = nowSec * (isPull ? -9.5 : 8.2);
  mesh.waterRibbonB.rotation.z = nowSec * (isPull ? 11.0 : -9.4);

  for (let i = 0; i < mesh.waterDrops.length; i++) {
    const wd = mesh.waterDrops[i];
    const ang = nowSec * 9.0 + wd.phase;
    wd.mesh.position.set(Math.cos(ang) * 0.98, 1.35 + Math.sin(ang * 2) * 0.25, Math.sin(ang) * 0.98);
  }
  if (emitParticles && Math.random() < 0.45) {
    _particlePos.set(p.pos.x + (Math.random() - 0.5) * 1.1, p.pos.y + 1.0 + Math.random() * 0.8, p.pos.z + (Math.random() - 0.5) * 1.1);
    emitParticles(_particlePos, Math.random() < 0.5 ? 0x38bdf8 : 0xe0f2fe, 1);
  }
}

function applySittingPose(rig, b) {
  setHipsOffset(rig, 0, -0.34, 0, b);
  poseBone(rig, 'Spine', 0.08, 0, 0, b);
  poseBone(rig, 'Spine1', 0.04, 0, 0, b);
  poseBone(rig, 'Spine2', 0, 0, 0, b);
  poseBone(rig, 'Neck', 0.14, 0, 0, b);
  poseBone(rig, 'Head', 0.12, 0, 0, b);
  poseBone(rig, 'LeftUpLeg', -1.48, 0.08, 0, b);
  poseBone(rig, 'RightUpLeg', -1.48, -0.08, 0, b);
  poseBone(rig, 'LeftLeg', 0.38, 0, 0, b);
  poseBone(rig, 'RightLeg', 0.38, 0, 0, b);
  poseBone(rig, 'LeftFoot', 0.2, 0, 0, b);
  poseBone(rig, 'RightFoot', 0.2, 0, 0, b);
  poseBone(rig, 'LeftShoulder', 0, 0, 0, b);
  poseBone(rig, 'RightShoulder', 0, 0, 0, b);
  poseBone(rig, 'LeftArm', -0.58, 0.18, -1.05, b);
  poseBone(rig, 'RightArm', -0.58, -0.18, 1.05, b);
  poseBone(rig, 'LeftForeArm', -0.42, 0, 0, b);
  poseBone(rig, 'RightForeArm', -0.42, 0, 0, b);
}

function applyFireKamePose(rig, anim, nowSec, b) {
  if (anim.phase === 'charge') {
    const tremor = Math.sin(nowSec * 55) * 0.025;
    setHipsOffset(rig, 0, -0.085, 0, b);
    poseBone(rig, 'Spine', 0.14, -0.26, 0, b);
    poseBone(rig, 'Spine1', 0.08, -0.22, 0, b);
    poseBone(rig, 'Spine2', 0.04, -0.20, 0, b);
    poseBone(rig, 'Neck', -0.06, 0.28, 0, b);
    poseBone(rig, 'Head', -0.04, 0.36, 0, b);
    // Posture martiale basse
    poseBone(rig, 'LeftUpLeg', -0.52, 0.22, 0, b);
    poseBone(rig, 'LeftLeg', 0.56, 0, 0, b);
    poseBone(rig, 'RightUpLeg', 0.28, -0.22, 0, b);
    poseBone(rig, 'RightLeg', 0.48, 0, 0, b);
    poseBone(rig, 'LeftFoot', -0.15, 0, 0, b);
    poseBone(rig, 'RightFoot', -0.35, 0, 0, b);
    // Les deux mains en coupe à la hanche droite
    poseBone(rig, 'LeftArm', 0, -1.18, -0.58 + tremor, b);
    poseBone(rig, 'LeftForeArm', 0, -0.65, -0.25, b);
    poseBone(rig, 'RightArm', 0, -0.32, 0.78 - tremor, b);
    poseBone(rig, 'RightForeArm', 0, -0.95, 0.25, b);
    return;
  }
  // Phase 'fire' : projection explosive vers l'avant (+Z)
  const recoil = Math.sin(nowSec * 65) * 0.035;
  setHipsOffset(rig, 0, -0.055, -0.02, b);
  poseBone(rig, 'Spine', 0.22, 0, 0, b);
  poseBone(rig, 'Spine1', 0.08, 0, 0, b);
  poseBone(rig, 'Spine2', 0.04, 0, 0, b);
  poseBone(rig, 'Neck', -0.16, 0, 0, b);
  poseBone(rig, 'Head', -0.14, 0, 0, b);
  poseBone(rig, 'LeftUpLeg', -0.45, 0.14, 0, b);
  poseBone(rig, 'LeftLeg', 0.42, 0, 0, b);
  poseBone(rig, 'RightUpLeg', 0.36, -0.14, 0, b);
  poseBone(rig, 'RightLeg', 0.24, 0, 0, b);
  poseBone(rig, 'LeftArm', 0, -1.36 + recoil, -0.18, b);
  poseBone(rig, 'LeftForeArm', 0, -0.10, 0, b);
  poseBone(rig, 'RightArm', 0, 1.36 - recoil, 0.18, b);
  poseBone(rig, 'RightForeArm', 0, 0.10, 0, b);
}

function applyWaterBendPose(rig, anim, b) {
  const prog = Math.min(1, anim.elapsed / Math.max(0.1, anim.duration || 0.9));
  setHipsOffset(rig, 0, -0.05, 0, b);
  poseBone(rig, 'LeftUpLeg', -0.36, 0.2, 0, b);
  poseBone(rig, 'LeftLeg', 0.44, 0, 0, b);
  poseBone(rig, 'RightUpLeg', 0.24, -0.2, 0, b);
  poseBone(rig, 'RightLeg', 0.34, 0, 0, b);

  if (anim.type === 'water_pull') {
    if (prog < 0.30) {
      poseBone(rig, 'Spine', 0.14, 0, 0, b);
      poseBone(rig, 'LeftArm', 0, -1.25, -0.12, b);
      poseBone(rig, 'RightArm', 0, 1.25, 0.12, b);
      poseBone(rig, 'LeftForeArm', 0, -0.18, 0, b);
      poseBone(rig, 'RightForeArm', 0, 0.18, 0, b);
    } else {
      poseBone(rig, 'Spine', -0.22, 0, 0, b);
      poseBone(rig, 'Spine2', -0.10, 0, 0, b);
      poseBone(rig, 'LeftArm', 0, -0.45, -0.62, b);
      poseBone(rig, 'RightArm', 0, 0.45, 0.62, b);
      poseBone(rig, 'LeftForeArm', 0, -1.05, 0, b);
      poseBone(rig, 'RightForeArm', 0, 1.05, 0, b);
    }
    return;
  }

  // water_wave : mouvement fluide tai-chi (rassemblement -> poussée / ouverture 360°)
  if (prog < 0.28) {
    poseBone(rig, 'Spine', 0.08, 0.30, 0, b);
    poseBone(rig, 'Spine1', 0.04, 0.22, 0, b);
    poseBone(rig, 'Head', -0.04, -0.35, 0, b);
    poseBone(rig, 'LeftArm', 0, -0.45, -0.55, b);
    poseBone(rig, 'RightArm', 0, 0.65, 0.45, b);
    poseBone(rig, 'LeftForeArm', 0, -0.72, 0, b);
    poseBone(rig, 'RightForeArm', 0, 0.65, 0, b);
  } else if (prog < 0.72) {
    if (anim.evolved) {
      // Vague 360° évoluée : ouverture ample des deux bras comme pour fendre l'océan
      poseBone(rig, 'Spine', -0.08, 0, 0, b);
      poseBone(rig, 'Spine1', -0.06, 0, 0, b);
      poseBone(rig, 'Head', -0.10, 0, 0, b);
      poseBone(rig, 'LeftArm', 0, -0.18, -0.08, b);
      poseBone(rig, 'RightArm', 0, 0.18, 0.08, b);
      poseBone(rig, 'LeftForeArm', 0, -0.18, 0, b);
      poseBone(rig, 'RightForeArm', 0, 0.18, 0, b);
    } else {
      poseBone(rig, 'Spine', 0.22, -0.12, 0, b);
      poseBone(rig, 'Spine1', 0.10, -0.10, 0, b);
      poseBone(rig, 'Head', -0.14, 0.16, 0, b);
      poseBone(rig, 'LeftArm', 0, -1.28, -0.12, b);
      poseBone(rig, 'RightArm', 0, 1.28, 0.12, b);
      poseBone(rig, 'LeftForeArm', 0, -0.14, 0, b);
      poseBone(rig, 'RightForeArm', 0, 0.14, 0, b);
    }
  } else {
    poseBone(rig, 'Spine', 0.08, 0, 0, b);
    poseBone(rig, 'LeftArm', 0, -0.85, -0.38, b);
    poseBone(rig, 'RightArm', 0, 0.85, 0.38, b);
    poseBone(rig, 'LeftForeArm', 0, -0.35, 0, b);
    poseBone(rig, 'RightForeArm', 0, 0.35, 0, b);
  }
}

function applySlidePose(rig, b) {
  setHipsOffset(rig, 0, -0.14, 0, b);
  poseBone(rig, 'Spine', -0.34, 0, -0.08, b);
  poseBone(rig, 'Spine1', -0.12, 0, 0, b);
  poseBone(rig, 'Head', 0.26, 0, 0, b);
  poseBone(rig, 'LeftUpLeg', -1.05, 0.15, 0, b);
  poseBone(rig, 'LeftLeg', 0.65, 0, 0, b);
  poseBone(rig, 'RightUpLeg', 0.55, -0.12, 0, b);
  poseBone(rig, 'RightLeg', 0.45, 0, 0, b);
  poseBone(rig, 'LeftArm', -0.32, 0, -0.55, b);
  poseBone(rig, 'RightArm', 0.45, 0, 0.48, b);
  poseBone(rig, 'LeftForeArm', -0.35, 0, 0, b);
  poseBone(rig, 'RightForeArm', -0.35, 0, 0, b);
}

function applyDashPose(rig, isAirborne, b) {
  setHipsOffset(rig, 0, -0.02, 0, b);
  poseBone(rig, 'Spine', isAirborne ? 0.44 : 0.36, 0, 0, b);
  poseBone(rig, 'Spine1', 0.10, 0, 0, b);
  poseBone(rig, 'Head', -0.28, 0, 0, b);
  poseBone(rig, 'LeftUpLeg', -0.55, 0, 0, b);
  poseBone(rig, 'LeftLeg', 0.72, 0, 0, b);
  poseBone(rig, 'RightUpLeg', 0.42, 0, 0, b);
  poseBone(rig, 'RightLeg', 0.52, 0, 0, b);
  poseBone(rig, 'LeftArm', 0.92, 0, -0.88, b);
  poseBone(rig, 'RightArm', 0.92, 0, 0.88, b);
  poseBone(rig, 'LeftForeArm', -0.18, 0, 0, b);
  poseBone(rig, 'RightForeArm', -0.18, 0, 0, b);
}

function applyRunPose(rig, p, isLeafSprint, b) {
  const s = Math.sin(p.animTime);
  const absCos = Math.abs(Math.cos(p.animTime));
  const bounce = (1 - absCos) * 0.032;
  const amp = isLeafSprint ? 0.92 : 0.72;
  setHipsOffset(rig, 0, bounce - (isLeafSprint ? 0.03 : 0), 0, b);
  poseBone(rig, 'Spine', isLeafSprint ? 0.42 : 0.14, -s * 0.12, 0, b);
  poseBone(rig, 'Spine1', isLeafSprint ? 0.10 : 0.04, -s * 0.08, 0, b);
  poseBone(rig, 'Head', isLeafSprint ? -0.34 : -0.08, s * 0.10, 0, b);

  poseBone(rig, 'LeftUpLeg', -s * amp, 0, 0, b);
  poseBone(rig, 'RightUpLeg', s * amp, 0, 0, b);
  poseBone(rig, 'LeftLeg', 0.14 + Math.max(0, s) * 0.95, 0, 0, b);
  poseBone(rig, 'RightLeg', 0.14 + Math.max(0, -s) * 0.95, 0, 0, b);
  poseBone(rig, 'LeftFoot', -0.12, 0, 0, b);
  poseBone(rig, 'RightFoot', -0.12, 0, 0, b);

  if (isLeafSprint) {
    // Sprint anime rapide bras rejetés en arrière
    poseBone(rig, 'LeftArm', 1.05, 0, -0.78, b);
    poseBone(rig, 'RightArm', 1.05, 0, 0.78, b);
    poseBone(rig, 'LeftForeArm', -0.15, 0, 0, b);
    poseBone(rig, 'RightForeArm', -0.15, 0, 0, b);
  } else {
    poseBone(rig, 'LeftArm', s * 0.65, 0, -1.12, b);
    poseBone(rig, 'RightArm', -s * 0.65, 0, 1.12, b);
    poseBone(rig, 'LeftForeArm', -0.58 - Math.max(0, -s) * 0.25, 0, 0, b);
    poseBone(rig, 'RightForeArm', -0.58 - Math.max(0, s) * 0.25, 0, 0, b);
  }
}

function applyIdlePose(rig, nowSec, p, b) {
  const breath = Math.sin(nowSec * 2.6 + p.animTime) * 0.012;
  setHipsOffset(rig, 0, breath, 0, b);
  poseBone(rig, 'Spine', Math.sin(nowSec * 2.6 + p.animTime) * 0.025, 0, 0, b);
  poseBone(rig, 'Spine1', 0, 0, 0, b);
  poseBone(rig, 'Spine2', 0, 0, 0, b);
  poseBone(rig, 'Neck', 0, 0, 0, b);
  poseBone(rig, 'Head', Math.sin(nowSec * 1.4 + p.animTime) * 0.03, 0, 0, b);
  poseBone(rig, 'LeftUpLeg', -0.02, 0.04, 0, b);
  poseBone(rig, 'RightUpLeg', -0.02, -0.04, 0, b);
  poseBone(rig, 'LeftLeg', 0.04, 0, 0, b);
  poseBone(rig, 'RightLeg', 0.04, 0, 0, b);
  poseBone(rig, 'LeftFoot', 0, 0, 0, b);
  poseBone(rig, 'RightFoot', 0, 0, 0, b);
  poseBone(rig, 'LeftShoulder', 0, 0, 0, b);
  poseBone(rig, 'RightShoulder', 0, 0, 0, b);
  poseBone(rig, 'LeftArm', 0.05, 0, -1.20 + Math.sin(nowSec * 2.6) * 0.03, b);
  poseBone(rig, 'RightArm', 0.05, 0, 1.20 - Math.sin(nowSec * 2.6) * 0.03, b);
  poseBone(rig, 'LeftForeArm', -0.18, 0, 0, b);
  poseBone(rig, 'RightForeArm', -0.18, 0, 0, b);
}

function applyCarryBallArms(rig, b) {
  poseBone(rig, 'LeftArm', 0, -1.05, -0.48, b);
  poseBone(rig, 'RightArm', 0, 1.05, 0.48, b);
  poseBone(rig, 'LeftForeArm', 0, -0.35, 0, b);
  poseBone(rig, 'RightForeArm', 0, 0.35, 0, b);
}

export function updateRiggedPlayerAnimation(p, isSlidePose, nowSec, dt, emitParticles = null) {
  const rig = p.mesh && p.mesh.rig;
  if (!rig) return;
  const safeDt = Math.min(Math.max(dt || 0.016, 0.001), 0.05);
  const b = 1 - Math.exp(-16 * safeDt);

  // Avancer l'état d'animation d'ultimate
  if (p.ultAnim) {
    if (p.state !== 'standing') {
      p.ultAnim = null;
    } else {
      p.ultAnim.elapsed += safeDt;
      if (p.ultAnim.type === 'fire') {
        const limit = p.ultAnim.phase === 'charge' ? (p.ultAnim.chargeDur || 0.5) + 0.35 : (p.ultAnim.fireDur || 0.7);
        if (p.ultAnim.elapsed >= limit) p.ultAnim = null;
      } else if (p.ultAnim.elapsed >= (p.ultAnim.duration || 0.9)) {
        p.ultAnim = null;
      }
    }
  }

  const anim = p.ultAnim;
  const speed = p.vel.length();
  const isLeafSprint = p.leafUltTimer > 0 && p.state === 'standing' && !p.carryingBall;
  const isDashing =
    (p.dashTimer > 0 || p.isAirborne || p.isLaunching || Math.hypot(p.vel.x, p.vel.z) > 14) &&
    p.state === 'standing' &&
    (!p.carryingBall || p.isAirborne || p.isLaunching);

  let targetHeadY = 2.26;
  let targetDiscY = 1.72;

  if (p.state === 'sitting') {
    applySittingPose(rig, b);
    targetHeadY = 1.46;
    targetDiscY = 0.98;
  } else if (anim && anim.type === 'fire') {
    applyFireKamePose(rig, anim, nowSec, b);
    targetHeadY = 2.04;
    targetDiscY = 1.54;
  } else if (anim && (anim.type === 'water_wave' || anim.type === 'water_pull')) {
    applyWaterBendPose(rig, anim, b);
    targetHeadY = 2.12;
    targetDiscY = 1.60;
  } else if (isSlidePose) {
    applySlidePose(rig, b);
    targetHeadY = 1.88;
    targetDiscY = 1.40;
  } else if (isDashing) {
    applyDashPose(rig, !!p.isAirborne, b);
  } else if (p.state === 'standing' && speed > 0.2) {
    p.animTime += safeDt * speed * (isLeafSprint ? 1.45 : 1.85);
    applyRunPose(rig, p, isLeafSprint, b);
  } else {
    applyIdlePose(rig, nowSec, p, b);
  }

  if (p.carryingBall && p.state === 'standing' && !anim) {
    applyCarryBallArms(rig, b);
  }

  // Synchroniser les ancrages auxiliaires (dossard, numéro, couronne ultEvo)
  p.mesh.bodyGroup.position.y = THREE.MathUtils.lerp(p.mesh.bodyGroup.position.y, 0, b);
  if (p.mesh.headGroup) {
    p.mesh.headGroup.position.y = THREE.MathUtils.lerp(p.mesh.headGroup.position.y, targetHeadY, b);
  }
  if (p.mesh.backDisc) {
    p.mesh.backDisc.position.y = THREE.MathUtils.lerp(p.mesh.backDisc.position.y, targetDiscY, b);
  }
  if (p.mesh.chestPlane) {
    p.mesh.chestPlane.position.y = THREE.MathUtils.lerp(p.mesh.chestPlane.position.y, targetDiscY, b);
  }

  // FX des 3 Ultimates
  updateLeafFx(p, nowSec, emitParticles);
  updateFireKameFx(p, anim, nowSec);
  updateWaterBendFx(p, anim, nowSec, emitParticles);
}
