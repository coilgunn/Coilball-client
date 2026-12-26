import { THREE } from './shared.js';

// Scratch objects zero-allocation pour 60 FPS
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _rChar = new THREE.Quaternion();
const _qLocal = new THREE.Quaternion();
const _targetQ = new THREE.Quaternion();

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);

export function poseBone(rig, shortName, pitchX, yawY, rollZ, blend) {
  const entry = rig.bones[shortName];
  if (!entry) return;
  _euler.set(pitchX, yawY, rollZ, 'YXZ');
  _rChar.setFromEuler(_euler);
  _qLocal.copy(entry.invRestCharQ).multiply(_rChar).multiply(entry.restCharQ);
  _targetQ.copy(entry.restQ).multiply(_qLocal);
  entry.bone.quaternion.slerp(_targetQ, blend);
}

export function setHipsOffset(rig, dxLeft, dyUp, dzFwd, blend) {
  const entry = rig.bones.Hips;
  if (!entry) return;
  // glbGroup.rotation.y = -PI/2 maps GLB +X -> char +Z and GLB -Z -> char +X
  entry.bone.position.x = THREE.MathUtils.lerp(entry.bone.position.x, entry.restPos.x + dzFwd, blend);
  entry.bone.position.y = THREE.MathUtils.lerp(entry.bone.position.y, entry.restPos.y + dyUp, blend);
  entry.bone.position.z = THREE.MathUtils.lerp(entry.bone.position.z, entry.restPos.z - dxLeft, blend);
}

export function applyLeafChannelPose(rig, p, nowSec, b) {
  const baseS = rig.baseScale || 2.65;
  const prog = clamp01(1 - (p.leafChannelTimer || 0) / 1.0);

  if (prog < 0.62) {
    // Phase 1 : ancrage profond au sol, mains vers la terre pour invoquer la branche
    const coil = easeOutCubic(Math.min(1, prog / 0.28));
    const tremor = Math.sin(nowSec * 68) * (0.015 + prog * 0.04);

    setHipsOffset(rig, 0, -0.19 * coil, -0.02, b);
    poseBone(rig, 'Hips', 0, 0, 0, b);
    poseBone(rig, 'Spine', 0.44 * coil, 0, 0, b);
    poseBone(rig, 'Spine1', 0.18 * coil, 0, 0, b);
    poseBone(rig, 'Spine2', 0.08 * coil, 0, 0, b);
    poseBone(rig, 'Neck', -0.24 * coil, 0, 0, b);
    poseBone(rig, 'Head', -0.28 * coil, 0, 0, b);

    poseBone(rig, 'LeftUpLeg', -0.88 * coil, 0.22 * coil, 0, b);
    poseBone(rig, 'LeftLeg', 1.02 * coil, 0, 0, b);
    poseBone(rig, 'LeftFoot', -0.14 * coil, 0, 0, b);
    poseBone(rig, 'RightUpLeg', -0.82 * coil, -0.22 * coil, 0, b);
    poseBone(rig, 'RightLeg', 0.96 * coil, 0, 0, b);
    poseBone(rig, 'RightFoot', -0.14 * coil, 0, 0, b);

    poseBone(rig, 'LeftShoulder', 0, -0.18 * coil, 0, b);
    poseBone(rig, 'RightShoulder', 0, 0.18 * coil, 0, b);
    poseBone(rig, 'LeftArm', 0, -0.62 * coil, -0.86 + tremor, b);
    poseBone(rig, 'RightArm', 0, 0.62 * coil, 0.86 - tremor, b);
    poseBone(rig, 'LeftForeArm', 0, -0.32 * coil, 0, b);
    poseBone(rig, 'RightForeArm', 0, 0.32 * coil, 0, b);
    poseBone(rig, 'LeftHand', -0.35 * coil, 0, 0, b);
    poseBone(rig, 'RightHand', -0.35 * coil, 0, 0, b);

    const sq = 1 + Math.sin(nowSec * 42) * 0.02 * prog;
    rig.glbGroup.scale.set(
      baseS * (1 + 0.03 * coil) * sq,
      baseS * (1 - 0.06 * coil),
      baseS * (1 + 0.03 * coil) * sq
    );
    return;
  }

  // Phase 2 : bond sur la branche émergente -> transition fluide vers la pose Naruto Run
  const hopT = easeOutCubic((prog - 0.62) / 0.38);
  const arcY = Math.sin(hopT * Math.PI) * 0.13;
  const lerp = THREE.MathUtils.lerp;

  setHipsOffset(rig, 0, lerp(-0.18, -0.02, hopT) + arcY, lerp(-0.02, 0.04, hopT), b);
  poseBone(rig, 'Hips', 0, lerp(0, 0.42, hopT), lerp(0, 0.06, hopT), b);
  poseBone(rig, 'Spine', lerp(0.44, 0.54, hopT), lerp(0, -0.24, hopT), 0, b);
  poseBone(rig, 'Spine1', lerp(0.18, 0.24, hopT), lerp(0, -0.14, hopT), 0, b);
  poseBone(rig, 'Spine2', lerp(0.08, 0.12, hopT), lerp(0, -0.06, hopT), 0, b);
  poseBone(rig, 'Neck', lerp(-0.24, -0.40, hopT), lerp(0, 0.04, hopT), 0, b);
  poseBone(rig, 'Head', lerp(-0.28, -0.44, hopT), 0, 0, b);

  poseBone(rig, 'LeftUpLeg', lerp(-0.88, -0.58, hopT), lerp(0.22, 0.12, hopT), 0, b);
  poseBone(rig, 'LeftLeg', lerp(1.02, 0.68, hopT), 0, 0, b);
  poseBone(rig, 'LeftFoot', lerp(-0.14, -0.10, hopT), 0, 0, b);
  poseBone(rig, 'RightUpLeg', lerp(-0.82, 0.28, hopT), lerp(-0.22, -0.12, hopT), 0, b);
  poseBone(rig, 'RightLeg', lerp(0.96, 0.18, hopT), 0, 0, b);
  poseBone(rig, 'RightFoot', -0.14, 0, 0, b);

  poseBone(rig, 'LeftShoulder', 0, lerp(-0.18, 0.16, hopT), 0, b);
  poseBone(rig, 'RightShoulder', 0, lerp(0.18, -0.16, hopT), 0, b);
  poseBone(rig, 'LeftArm', 0, lerp(-0.62, 1.30, hopT), lerp(-0.86, -0.82, hopT), b);
  poseBone(rig, 'RightArm', 0, lerp(0.62, -1.30, hopT), lerp(0.86, 0.82, hopT), b);
  poseBone(rig, 'LeftForeArm', 0, lerp(-0.32, 0, hopT), 0, b);
  poseBone(rig, 'RightForeArm', 0, lerp(0.32, 0, hopT), 0, b);
  poseBone(rig, 'LeftHand', lerp(-0.35, 0, hopT), 0, 0, b);
  poseBone(rig, 'RightHand', lerp(-0.35, 0, hopT), 0, 0, b);

  const st = 1 + Math.sin(hopT * Math.PI) * 0.065;
  rig.glbGroup.scale.set(baseS / Math.sqrt(st), baseS * st, baseS / Math.sqrt(st));
}

export function applyLeafSurfPose(rig, nowSec, b) {
  const carve = Math.sin(nowSec * 6.5);
  const waveY = Math.sin(nowSec * 11) * 0.015;
  const flutter = Math.sin(nowSec * 28) * 0.07;

  setHipsOffset(rig, 0, -0.02 + waveY, 0.04, b);
  poseBone(rig, 'Hips', 0, 0.42 + carve * 0.12, carve * 0.08, b);
  poseBone(rig, 'LeftUpLeg', -0.58, 0.12, 0, b);
  poseBone(rig, 'LeftLeg', 0.68, 0, 0, b);
  poseBone(rig, 'LeftFoot', -0.10, 0, 0, b);
  poseBone(rig, 'RightUpLeg', 0.28, -0.12, 0, b);
  poseBone(rig, 'RightLeg', 0.18, 0, 0, b);
  poseBone(rig, 'RightFoot', -0.14, 0, 0, b);
  poseBone(rig, 'Spine', 0.54, -0.24 - carve * 0.08, 0, b);
  poseBone(rig, 'Spine1', 0.24, -0.14, 0, b);
  poseBone(rig, 'Spine2', 0.12, -0.06, 0, b);
  poseBone(rig, 'Neck', -0.40, 0.04, 0, b);
  poseBone(rig, 'Head', -0.44, 0, 0, b);
  poseBone(rig, 'LeftShoulder', 0, 0.16, 0, b);
  poseBone(rig, 'RightShoulder', 0, -0.16, 0, b);
  poseBone(rig, 'LeftArm', 0, 1.30, -0.82 + flutter, b);
  poseBone(rig, 'RightArm', 0, -1.30, 0.82 - flutter, b);
  poseBone(rig, 'LeftForeArm', 0, 0, 0, b);
  poseBone(rig, 'RightForeArm', 0, 0, 0, b);
  poseBone(rig, 'LeftHand', 0, 0, flutter * 1.4, b);
  poseBone(rig, 'RightHand', 0, 0, -flutter * 1.4, b);
}

export function applyFireKamePose(rig, anim, nowSec, b) {
  const baseS = rig.baseScale || 2.65;
  if (anim.phase === 'charge') {
    const prog = clamp01(anim.elapsed / Math.max(0.05, anim.chargeDur || 0.5));
    const coil = easeOutCubic(Math.min(1, prog / 0.32));
    const tremor = Math.sin(nowSec * 75) * (0.02 + prog * 0.045);

    setHipsOffset(rig, -0.03 * coil, -0.16 - 0.03 * prog, -0.02, b);
    poseBone(rig, 'Hips', 0, -0.22 * coil, 0, b);
    poseBone(rig, 'Spine', 0.22 * coil, -0.38 * coil, 0, b);
    poseBone(rig, 'Spine1', 0.10 * coil, -0.28 * coil, 0, b);
    poseBone(rig, 'Spine2', 0.06 * coil, -0.22 * coil, 0, b);
    poseBone(rig, 'Neck', -0.08, 0.38 * coil, 0, b);
    poseBone(rig, 'Head', -0.08, 0.52 * coil, 0, b);

    // Posture martiale large
    poseBone(rig, 'LeftUpLeg', -0.78 * coil, 0.28, 0, b);
    poseBone(rig, 'LeftLeg', 0.86 * coil, 0, 0, b);
    poseBone(rig, 'RightUpLeg', 0.48 * coil, -0.28, 0, b);
    poseBone(rig, 'RightLeg', 0.68 * coil, 0, 0, b);

    // Deux mains serrées en coupe à la hanche droite
    poseBone(rig, 'LeftShoulder', 0, -0.28 * coil, 0, b);
    poseBone(rig, 'RightShoulder', 0, 0.22 * coil, 0, b);
    poseBone(rig, 'LeftArm', 0, -1.28, -0.62 + tremor, b);
    poseBone(rig, 'LeftForeArm', 0, -0.78, -0.22, b);
    poseBone(rig, 'RightArm', 0, -0.38, 0.82 - tremor, b);
    poseBone(rig, 'RightForeArm', 0, -1.08, 0.22, b);

    // Légère pulsation squash/stretch pendant la montée en puissance
    const sq = 1 + Math.sin(nowSec * 36) * 0.025 * prog;
    rig.glbGroup.scale.set(baseS * sq, baseS * (1 - 0.04 * prog), baseS * sq);
    return;
  }

  // Phase 'fire' : snap fouetté ultra-rapide avec overlapping action
  const prog = clamp01(anim.elapsed / Math.max(0.1, anim.fireDur || 0.8));
  const snapBlend = Math.min(1, b * 2.8);
  const recoil = Math.sin(nowSec * 72) * 0.055 * (1 - prog * 0.7);

  setHipsOffset(rig, 0, -0.10, 0.06, snapBlend);
  poseBone(rig, 'Hips', 0, 0, 0, snapBlend);
  poseBone(rig, 'Spine', 0.34, 0, 0, snapBlend);
  poseBone(rig, 'Spine1', 0.12, 0, 0, snapBlend);
  poseBone(rig, 'Spine2', 0.04, 0, 0, snapBlend);
  poseBone(rig, 'Neck', -0.22, 0, 0, snapBlend);
  poseBone(rig, 'Head', -0.20, 0, 0, snapBlend);
  poseBone(rig, 'LeftUpLeg', -0.68, 0.18, 0, snapBlend);
  poseBone(rig, 'LeftLeg', 0.62, 0, 0, snapBlend);
  poseBone(rig, 'RightUpLeg', 0.56, -0.18, 0, snapBlend);
  poseBone(rig, 'RightLeg', 0.28, 0, 0, snapBlend);

  poseBone(rig, 'LeftShoulder', 0, -0.24, 0, snapBlend);
  poseBone(rig, 'RightShoulder', 0, 0.24, 0, snapBlend);
  poseBone(rig, 'LeftArm', 0, -1.42 + recoil, -0.14, snapBlend);
  poseBone(rig, 'LeftForeArm', 0, -0.06, 0, snapBlend);
  poseBone(rig, 'RightArm', 0, 1.42 - recoil, 0.14, snapBlend);
  poseBone(rig, 'RightForeArm', 0, 0.06, 0, snapBlend);
  poseBone(rig, 'LeftHand', -0.45, 0, 0, snapBlend);
  poseBone(rig, 'RightHand', -0.45, 0, 0, snapBlend);

  const burst = prog < 0.25 ? 1 + (0.25 - prog) * 0.24 : 1;
  rig.glbGroup.scale.set(baseS / Math.sqrt(burst), baseS * (1 + (burst - 1) * 0.45), baseS * burst);
}

export function applyWaterBendPose(rig, anim, b, applyLandingCushion) {
  const dur = Math.max(0.1, anim.duration || 1.05);
  const prog = clamp01(anim.elapsed / dur);
  const baseY = typeof rig.baseRotY === 'number' ? rig.baseRotY : -Math.PI / 2;

  if (anim.type === 'water_pull') {
    setHipsOffset(rig, 0, -0.12, prog < 0.25 ? 0.06 : -0.07, b);
    if (prog < 0.25) {
      poseBone(rig, 'Spine', 0.26, 0, 0, b);
      poseBone(rig, 'LeftArm', 0, -1.35, -0.10, b);
      poseBone(rig, 'RightArm', 0, 1.35, 0.10, b);
      poseBone(rig, 'LeftForeArm', 0, -0.14, 0, b);
      poseBone(rig, 'RightForeArm', 0, 0.14, 0, b);
    } else {
      const sb = Math.min(1, b * 2.1);
      poseBone(rig, 'Spine', -0.38, 0, 0, sb);
      poseBone(rig, 'Spine1', -0.14, 0, 0, sb);
      poseBone(rig, 'Head', 0.26, 0, 0, sb);
      poseBone(rig, 'LeftArm', 0, 0.45, -0.58, sb);
      poseBone(rig, 'RightArm', 0, -0.45, 0.58, sb);
      poseBone(rig, 'LeftForeArm', 0, -1.25, 0, sb);
      poseBone(rig, 'RightForeArm', 0, 1.25, 0, sb);
    }
    return;
  }

  // Vague 360° évoluée : croix serrée puis saut tournoyant 360° bras grands ouverts
  if (anim.evolved) {
    if (prog < 0.26) {
      setHipsOffset(rig, 0, -0.17, 0, b);
      poseBone(rig, 'Spine', 0.28, 0, 0, b);
      poseBone(rig, 'Head', -0.16, 0, 0, b);
      poseBone(rig, 'LeftUpLeg', -0.78, 0.22, 0, b);
      poseBone(rig, 'LeftLeg', 0.90, 0, 0, b);
      poseBone(rig, 'RightUpLeg', -0.78, -0.22, 0, b);
      poseBone(rig, 'RightLeg', 0.90, 0, 0, b);
      poseBone(rig, 'LeftArm', 0, -1.18, -0.45, b);
      poseBone(rig, 'RightArm', 0, 1.18, 0.45, b);
      poseBone(rig, 'LeftForeArm', 0, -0.95, 0, b);
      poseBone(rig, 'RightForeArm', 0, 0.95, 0, b);
    } else if (prog < 0.74) {
      const spinT = (prog - 0.26) / 0.48;
      rig.glbGroup.rotation.y = baseY + easeOutCubic(spinT) * Math.PI * 2;
      setHipsOffset(rig, 0, Math.sin(spinT * Math.PI) * 0.08, 0, b);
      poseBone(rig, 'Spine', -0.24, 0, 0, b);
      poseBone(rig, 'Spine1', -0.12, 0, 0, b);
      poseBone(rig, 'Head', 0.08, 0, 0, b);
      poseBone(rig, 'LeftArm', 0, 0.08, 0.22, b);
      poseBone(rig, 'RightArm', 0, -0.08, -0.22, b);
      poseBone(rig, 'LeftForeArm', 0, -0.12, 0, b);
      poseBone(rig, 'RightForeArm', 0, 0.12, 0, b);
    } else {
      rig.glbGroup.rotation.y = THREE.MathUtils.lerp(rig.glbGroup.rotation.y, baseY + Math.PI * 2, b);
      applyLandingCushion(rig, b);
    }
    return;
  }

  // Vague directionnelle : arc Tai-Chi asymétrique -> fouetté avant
  if (prog < 0.24) {
    setHipsOffset(rig, 0.04, -0.14, -0.03, b);
    poseBone(rig, 'Hips', 0, 0.28, 0, b);
    poseBone(rig, 'Spine', 0.12, 0.34, 0, b);
    poseBone(rig, 'Spine1', 0.06, 0.24, 0, b);
    poseBone(rig, 'Head', -0.08, -0.45, 0, b);
    poseBone(rig, 'LeftArm', 0, -0.58, -0.68, b);
    poseBone(rig, 'RightArm', 0, 0.85, 0.65, b);
    poseBone(rig, 'LeftForeArm', 0, -0.85, 0, b);
    poseBone(rig, 'RightForeArm', 0, 0.72, 0, b);
  } else if (prog < 0.64) {
    const sb = Math.min(1, b * 1.9);
    setHipsOffset(rig, 0, -0.08, 0.08, sb);
    poseBone(rig, 'Hips', 0, -0.14, 0, sb);
    poseBone(rig, 'Spine', 0.30, -0.22, 0, sb);
    poseBone(rig, 'Spine1', 0.12, -0.12, 0, sb);
    poseBone(rig, 'Head', -0.22, 0.26, 0, sb);
    poseBone(rig, 'LeftUpLeg', -0.72, 0.22, 0, sb);
    poseBone(rig, 'LeftLeg', 0.68, 0, 0, sb);
    poseBone(rig, 'RightUpLeg', 0.56, -0.22, 0, sb);
    poseBone(rig, 'RightLeg', 0.28, 0, 0, sb);
    poseBone(rig, 'LeftArm', 0, -1.36, -0.12, sb);
    poseBone(rig, 'RightArm', 0, 1.36, 0.12, sb);
    poseBone(rig, 'LeftForeArm', 0, -0.08, 0, sb);
    poseBone(rig, 'RightForeArm', 0, 0.08, 0, sb);
  } else {
    setHipsOffset(rig, 0, -0.04, 0, b);
    poseBone(rig, 'Spine', 0.08, 0, 0, b);
    poseBone(rig, 'LeftArm', 0, -0.82, -0.45, b);
    poseBone(rig, 'RightArm', 0, 0.82, 0.45, b);
    poseBone(rig, 'LeftForeArm', 0, -0.35, 0, b);
    poseBone(rig, 'RightForeArm', 0, 0.35, 0, b);
  }
}
