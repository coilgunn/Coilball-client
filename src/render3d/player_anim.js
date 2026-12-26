import { THREE } from './shared.js';
import { updateUltimateFx } from './player_ult_fx.js';
import {
  poseBone,
  setHipsOffset,
  applyLeafChannelPose,
  applyLeafSurfPose,
  applyFireKamePose,
  applyWaterBendPose
} from './player_anim_ult.js';

function resetGlbTransform(rig, blend) {
  const baseS = rig.baseScale || 2.65;
  const baseY = typeof rig.baseRotY === 'number' ? rig.baseRotY : -Math.PI / 2;
  rig.glbGroup.rotation.y = THREE.MathUtils.lerp(rig.glbGroup.rotation.y, baseY, blend);
  rig.glbGroup.scale.x = THREE.MathUtils.lerp(rig.glbGroup.scale.x, baseS, blend);
  rig.glbGroup.scale.y = THREE.MathUtils.lerp(rig.glbGroup.scale.y, baseS, blend);
  rig.glbGroup.scale.z = THREE.MathUtils.lerp(rig.glbGroup.scale.z, baseS, blend);
}

// 4 poses clés (Contact -> Crossover/Down -> Upward -> Mid-Air), miroir gauche/droite
const RUN_KEYS = [
  // t, hipsY, lThigh, lKnee, rThigh, rKnee, armSwing, hipYaw
  [0.0, -0.015, -0.82, 0.12, 0.88, 1.15, 0.85, -0.16],
  [0.125, -0.075, -0.18, 0.42, -0.35, 1.54, 0.35, -0.06],
  [0.25, 0.025, 0.72, 0.25, -1.08, 0.96, -0.62, 0.10],
  [0.375, 0.065, 0.96, 0.65, -0.96, 0.52, -0.92, 0.16],
  [0.5, -0.015, 0.88, 1.15, -0.82, 0.12, -0.85, 0.16],
  [0.625, -0.075, -0.35, 1.54, -0.18, 0.42, -0.35, 0.06],
  [0.75, 0.025, -1.08, 0.96, 0.72, 0.25, 0.62, -0.10],
  [0.875, 0.065, -0.96, 0.52, 0.96, 0.65, 0.92, -0.16]
];

function sampleRunKey(phase, out) {
  const u = (((phase % 1) + 1) % 1) * 8;
  const i0 = Math.floor(u) % 8;
  const i1 = (i0 + 1) % 8;
  const t = u - Math.floor(u);
  const s = t * t * (3 - 2 * t);
  const a = RUN_KEYS[i0];
  const b = RUN_KEYS[i1];
  out.hipsY = a[1] + (b[1] - a[1]) * s;
  out.lThigh = a[2] + (b[2] - a[2]) * s;
  out.lKnee = a[3] + (b[3] - a[3]) * s;
  out.rThigh = a[4] + (b[4] - a[4]) * s;
  out.rKnee = a[5] + (b[5] - a[5]) * s;
  out.arm = a[6] + (b[6] - a[6]) * s;
  out.hipYaw = a[7] + (b[7] - a[7]) * s;
}

const _runSample = { hipsY: 0, lThigh: 0, lKnee: 0, rThigh: 0, rKnee: 0, arm: 0, hipYaw: 0 };
const _runLag = { hipsY: 0, lThigh: 0, lKnee: 0, rThigh: 0, rKnee: 0, arm: 0, hipYaw: 0 };

function applyRunPose(rig, p, speedBlend, b) {
  const phase = (p.animTime / (Math.PI * 2)) % 1;
  sampleRunKey(phase, _runSample);
  sampleRunKey(phase - 0.06, _runLag);
  const amp = 0.72 + 0.34 * speedBlend;
  setHipsOffset(rig, 0, _runSample.hipsY * amp - 0.015, 0, b);
  poseBone(rig, 'Hips', 0, _runSample.hipYaw * amp, _runSample.hipYaw * 0.25, b);

  const lean = 0.14 + 0.14 * speedBlend;
  poseBone(rig, 'Spine', lean, -_runLag.hipYaw * 1.15, -_runLag.hipYaw * 0.18, b);
  poseBone(rig, 'Spine1', 0.07, -_runLag.hipYaw * 0.75, 0, b);
  poseBone(rig, 'Spine2', 0, -_runLag.hipYaw * 0.45, 0, b);
  poseBone(rig, 'Neck', -lean * 0.55, _runLag.hipYaw * 0.55, 0, b);
  poseBone(rig, 'Head', -lean * 0.45, _runLag.hipYaw * 0.75, 0, b);

  poseBone(rig, 'LeftUpLeg', _runSample.lThigh * amp, 0, 0, b);
  poseBone(rig, 'RightUpLeg', _runSample.rThigh * amp, 0, 0, b);
  poseBone(rig, 'LeftLeg', _runSample.lKnee * Math.min(1.08, amp), 0, 0, b);
  poseBone(rig, 'RightLeg', _runSample.rKnee * Math.min(1.08, amp), 0, 0, b);
  poseBone(rig, 'LeftFoot', -0.18, 0, 0, b);
  poseBone(rig, 'RightFoot', -0.18, 0, 0, b);

  const aSwing = _runSample.arm * amp;
  const aLag = _runLag.arm * amp;
  poseBone(rig, 'LeftShoulder', 0, aSwing * 0.24, 0, b);
  poseBone(rig, 'RightShoulder', 0, -aSwing * 0.24, 0, b);
  poseBone(rig, 'LeftArm', 0, aSwing * 0.85, -1.05, b);
  poseBone(rig, 'RightArm', 0, aSwing * 0.85, 1.05, b);
  poseBone(rig, 'LeftForeArm', 0, -0.62 - Math.max(0, -aLag) * 0.45, 0, b);
  poseBone(rig, 'RightForeArm', 0, 0.62 + Math.max(0, aLag) * 0.45, 0, b);
}

function applyAirborneOrDashPose(rig, p, b) {
  if (p.isAirborne) {
    if ((p.vy || 0) > 1.0) {
      // Montée : étirement vertical, genou avant levé, bras traînés en arrière
      setHipsOffset(rig, 0, 0.03, 0, b);
      poseBone(rig, 'Spine', -0.16, 0, 0, b);
      poseBone(rig, 'Spine1', -0.06, 0, 0, b);
      poseBone(rig, 'Head', 0.14, 0, 0, b);
      poseBone(rig, 'LeftUpLeg', -1.15, 0, 0, b);
      poseBone(rig, 'LeftLeg', 1.32, 0, 0, b);
      poseBone(rig, 'RightUpLeg', 0.55, 0, 0, b);
      poseBone(rig, 'RightLeg', 0.45, 0, 0, b);
      poseBone(rig, 'LeftArm', 0, 0.65, -0.78, b);
      poseBone(rig, 'RightArm', 0, -0.65, 0.78, b);
      poseBone(rig, 'LeftForeArm', 0, -0.25, 0, b);
      poseBone(rig, 'RightForeArm', 0, 0.25, 0, b);
    } else {
      // Chute : bras écartés vers le haut (traînée d'air), jambes prêtes à atterrir
      setHipsOffset(rig, 0, 0.01, 0, b);
      poseBone(rig, 'Spine', 0.26, 0, 0, b);
      poseBone(rig, 'Head', -0.22, 0, 0, b);
      poseBone(rig, 'LeftUpLeg', -0.62, 0.12, 0, b);
      poseBone(rig, 'LeftLeg', 0.78, 0, 0, b);
      poseBone(rig, 'RightUpLeg', -0.35, -0.12, 0, b);
      poseBone(rig, 'RightLeg', 0.55, 0, 0, b);
      poseBone(rig, 'LeftArm', 0, -0.25, 0.42, b);
      poseBone(rig, 'RightArm', 0, 0.25, -0.42, b);
      poseBone(rig, 'LeftForeArm', 0, -0.22, 0, b);
      poseBone(rig, 'RightForeArm', 0, 0.22, 0, b);
    }
    return;
  }
  // Dash : plongée dynamique vers l'avant
  setHipsOffset(rig, 0, -0.04, 0.04, b);
  poseBone(rig, 'Hips', 0, 0, 0, b);
  poseBone(rig, 'Spine', 0.52, 0, 0, b);
  poseBone(rig, 'Spine1', 0.16, 0, 0, b);
  poseBone(rig, 'Head', -0.46, 0, 0, b);
  poseBone(rig, 'LeftUpLeg', -1.12, 0, 0, b);
  poseBone(rig, 'LeftLeg', 1.35, 0, 0, b);
  poseBone(rig, 'RightUpLeg', 0.78, 0, 0, b);
  poseBone(rig, 'RightLeg', 0.35, 0, 0, b);
  poseBone(rig, 'LeftArm', 0, 1.08, -0.62, b);
  poseBone(rig, 'RightArm', 0, -1.08, 0.62, b);
  poseBone(rig, 'LeftForeArm', 0, 0.15, 0, b);
  poseBone(rig, 'RightForeArm', 0, -0.15, 0, b);
}

function applyLandingCushionPose(rig, b) {
  setHipsOffset(rig, 0, -0.13, 0, b);
  poseBone(rig, 'Spine', 0.32, 0, 0, b); poseBone(rig, 'Head', -0.24, 0, 0, b);
  poseBone(rig, 'LeftUpLeg', -0.78, 0.16, 0, b); poseBone(rig, 'LeftLeg', 0.92, 0, 0, b);
  poseBone(rig, 'RightUpLeg', -0.72, -0.16, 0, b); poseBone(rig, 'RightLeg', 0.88, 0, 0, b);
  poseBone(rig, 'LeftArm', 0, -0.35, -0.72, b); poseBone(rig, 'RightArm', 0, 0.35, 0.72, b);
  poseBone(rig, 'LeftForeArm', 0, -0.48, 0, b); poseBone(rig, 'RightForeArm', 0, 0.48, 0, b);
}

function applySittingPose(rig, nowSec, p, b) {
  const breath = Math.sin(nowSec * 2.0 + p.animTime) * 0.012;
  setHipsOffset(rig, 0, -0.35 + breath, 0, b);
  poseBone(rig, 'Hips', 0, 0, 0, b);
  poseBone(rig, 'Spine', 0.12 + breath * 2, 0, 0, b);
  poseBone(rig, 'Spine1', 0.06, 0, 0, b);
  poseBone(rig, 'Spine2', 0, 0, 0, b);
  poseBone(rig, 'Neck', 0.16, 0, 0, b);
  poseBone(rig, 'Head', 0.16 + Math.sin(nowSec * 1.1) * 0.04, 0, 0, b);
  poseBone(rig, 'LeftUpLeg', -1.48, 0.14, 0, b); poseBone(rig, 'RightUpLeg', -1.48, -0.14, 0, b);
  poseBone(rig, 'LeftLeg', 0.42, 0, 0, b); poseBone(rig, 'RightLeg', 0.42, 0, 0, b);
  poseBone(rig, 'LeftFoot', 0.22, 0, 0, b); poseBone(rig, 'RightFoot', 0.22, 0, 0, b);
  poseBone(rig, 'LeftShoulder', 0, 0, 0, b); poseBone(rig, 'RightShoulder', 0, 0, 0, b);
  poseBone(rig, 'LeftArm', 0, -0.32, -1.08, b); poseBone(rig, 'RightArm', 0, 0.32, 1.08, b);
  poseBone(rig, 'LeftForeArm', 0, -0.45, 0, b); poseBone(rig, 'RightForeArm', 0, 0.45, 0, b);
}

function applySlidePose(rig, b) {
  setHipsOffset(rig, 0, -0.22, -0.02, b);
  poseBone(rig, 'Hips', 0, 0.22, -0.12, b);
  poseBone(rig, 'Spine', -0.50, -0.18, -0.08, b); poseBone(rig, 'Spine1', -0.16, -0.10, 0, b);
  poseBone(rig, 'Head', 0.42, 0.22, 0, b);
  poseBone(rig, 'LeftUpLeg', -1.24, 0.18, 0, b); poseBone(rig, 'LeftLeg', 0.72, 0, 0, b);
  poseBone(rig, 'RightUpLeg', 0.68, -0.16, 0, b); poseBone(rig, 'RightLeg', 0.58, 0, 0, b);
  poseBone(rig, 'LeftArm', 0, -0.45, -0.35, b); poseBone(rig, 'RightArm', 0, 0.85, 0.28, b);
  poseBone(rig, 'LeftForeArm', 0, -0.38, 0, b); poseBone(rig, 'RightForeArm', 0, 0.28, 0, b);
}

function applyIdlePose(rig, nowSec, p, b) {
  const breath = Math.sin(nowSec * 2.8 + p.animTime) * 0.018;
  const sway = Math.sin(nowSec * 1.4 + p.animTime) * 0.045;
  setHipsOffset(rig, sway * 0.25, breath, 0, b);
  poseBone(rig, 'Hips', 0, sway, sway * 0.35, b);
  poseBone(rig, 'Spine', Math.sin(nowSec * 2.8 + p.animTime) * 0.045, -sway * 0.6, 0, b);
  poseBone(rig, 'Spine1', 0.02, -sway * 0.4, 0, b); poseBone(rig, 'Spine2', 0, 0, 0, b);
  poseBone(rig, 'Neck', 0, 0, 0, b); poseBone(rig, 'Head', Math.sin(nowSec * 1.6 + p.animTime) * 0.045, -sway * 0.6, 0, b);
  poseBone(rig, 'LeftUpLeg', -0.10, 0.12, 0, b); poseBone(rig, 'RightUpLeg', 0.06, -0.12, 0, b);
  poseBone(rig, 'LeftLeg', 0.14, 0, 0, b); poseBone(rig, 'RightLeg', 0.08, 0, 0, b);
  poseBone(rig, 'LeftFoot', -0.04, 0, 0, b); poseBone(rig, 'RightFoot', -0.04, 0, 0, b);
  poseBone(rig, 'LeftShoulder', 0, 0, 0, b); poseBone(rig, 'RightShoulder', 0, 0, 0, b);
  poseBone(rig, 'LeftArm', 0, 0.08, -1.16 + Math.sin(nowSec * 2.8) * 0.045, b);
  poseBone(rig, 'RightArm', 0, -0.08, 1.16 - Math.sin(nowSec * 2.8) * 0.045, b);
  poseBone(rig, 'LeftForeArm', 0, -0.22, 0, b); poseBone(rig, 'RightForeArm', 0, 0.22, 0, b);
  poseBone(rig, 'LeftHand', 0, 0, 0, b); poseBone(rig, 'RightHand', 0, 0, 0, b);
}

function applyCarryBallArms(rig, b) {
  poseBone(rig, 'LeftArm', 0, -1.08, -0.45, b); poseBone(rig, 'RightArm', 0, 1.08, 0.45, b);
  poseBone(rig, 'LeftForeArm', 0, -0.38, 0, b); poseBone(rig, 'RightForeArm', 0, 0.38, 0, b);
}

export function updateRiggedPlayerAnimation(p, isSlidePose, nowSec, dt, emitParticles = null) {
  const rig = p.mesh && p.mesh.rig;
  if (!rig) return;
  const safeDt = Math.min(Math.max(dt || 0.016, 0.001), 0.05);
  const b = 1 - Math.exp(-16 * safeDt);

  // Détection d'atterrissage pour amortir la réception
  if (p._wasAirborne && !p.isAirborne && p.state === 'standing') {
    p._landTimer = 0.16;
  }
  p._wasAirborne = !!p.isAirborne;
  if (p._landTimer > 0) p._landTimer = Math.max(0, p._landTimer - safeDt);

  // Avancer l'état d'animation d'ultimate
  if (p.ultAnim) {
    if (p.state !== 'standing') {
      p.ultAnim = null;
    } else {
      p.ultAnim.elapsed += safeDt;
      if (p.ultAnim.type === 'fire') {
        const limit = p.ultAnim.phase === 'charge' ? (p.ultAnim.chargeDur || 0.5) + 0.35 : (p.ultAnim.fireDur || 0.85);
        if (p.ultAnim.elapsed >= limit) p.ultAnim = null;
      } else if (p.ultAnim.elapsed >= (p.ultAnim.duration || 1.05)) {
        p.ultAnim = null;
      }
    }
  }

  const anim = p.ultAnim;
  const speed = p.vel.length();
  const isLeafChannel = (p.leafChannelTimer || 0) > 0 && p.state === 'standing' && !p.carryingBall;
  const isLeafSprint = p.leafUltTimer > 0 && p.state === 'standing' && !p.carryingBall;
  const isDashing =
    (p.dashTimer > 0 || p.isAirborne || p.isLaunching || Math.hypot(p.vel.x, p.vel.z) > 14) &&
    p.state === 'standing' &&
    (!p.carryingBall || p.isAirborne || p.isLaunching);

  p._animSpeedBlend = THREE.MathUtils.lerp(
    p._animSpeedBlend || 0,
    speed > 0.2 ? Math.min(1, speed / 11) : 0,
    1 - Math.exp(-10 * safeDt)
  );

  // Remise à zéro fluide du transform global sauf pendant une animation spéciale
  const holdsGlbTransform =
    (anim && anim.type === 'fire') ||
    (anim && anim.type === 'water_wave' && anim.evolved) ||
    isLeafChannel;
  if (!holdsGlbTransform) {
    resetGlbTransform(rig, b);
  }

  let targetHeadY = 2.26;
  if (p.state === 'sitting') {
    applySittingPose(rig, nowSec, p, b);
    targetHeadY = 1.46;
  } else if (anim && anim.type === 'fire') {
    applyFireKamePose(rig, anim, nowSec, b);
    targetHeadY = 2.02;
  } else if (anim && (anim.type === 'water_wave' || anim.type === 'water_pull')) {
    applyWaterBendPose(rig, anim, b, applyLandingCushionPose);
    targetHeadY = 2.10;
  } else if (isLeafChannel) {
    applyLeafChannelPose(rig, p, nowSec, b);
    targetHeadY = 1.92;
  } else if (isSlidePose) {
    applySlidePose(rig, b);
    targetHeadY = 1.84;
  } else if (isLeafSprint) {
    applyLeafSurfPose(rig, nowSec, b);
    targetHeadY = 2.02;
  } else if (isDashing) {
    applyAirborneOrDashPose(rig, p, b);
  } else if (p._landTimer > 0 && speed < 3) {
    applyLandingCushionPose(rig, b);
    targetHeadY = 1.98;
  } else if (p.state === 'standing' && speed > 0.2) {
    p.animTime += safeDt * speed * 1.75;
    applyRunPose(rig, p, p._animSpeedBlend, b);
  } else {
    applyIdlePose(rig, nowSec, p, b);
  }

  if (p.carryingBall && p.state === 'standing' && !anim) {
    applyCarryBallArms(rig, b);
  }

  p.mesh.bodyGroup.position.y = THREE.MathUtils.lerp(p.mesh.bodyGroup.position.y, 0, b);
  if (p.mesh.headGroup) {
    p.mesh.headGroup.position.y = THREE.MathUtils.lerp(p.mesh.headGroup.position.y, targetHeadY, b);
  }
  // Note : backDisc & chestPlane sont attachés à rig.torsoAnchor (enfant de Spine2)

  updateUltimateFx(p, anim, nowSec, emitParticles);
}
