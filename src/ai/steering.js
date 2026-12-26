import { state, ctx } from '../state.js';
import {
  PARK_LANDMARKS,
  CANOPY_SPEC,
  JUNGLE_OBSTACLES,
  JUNGLE_WALLS
} from '../world.js';
import { LEAF_ULT_WALL_RADIUS, activeLeafWalls } from '../ultimates.js';
import { computeMobaPath, hasGridLOS, getNavVersion } from '../nav.js';

const THREE = ctx.THREE;
const _steerDir = { x: 0, z: 0 };
const _steerBox = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
const _aiSteerVec = { sx: 0, sz: 0 };
const _navSteerVec = new THREE.Vector3();
let _accSx = 0;
let _accSz = 0;

const LAFONTAINE_POND_CIRCLES = [
  { x: -17.5, z: 0, radius: 11.4 },
  { x: 17.5, z: 0, radius: 11.4 },
  { x: -9.0, z: 0, radius: 11.8 },
  { x: 9.0, z: 0, radius: 11.8 }
];
const MONT_ROYAL_CIRCLES = [
  { x: 0, z: -5.2, radius: 2.4 },
  { x: 0, z: 4.2, radius: 5.5 }
];

function setSteerBox(minX, maxX, minZ, maxZ) {
  _steerBox.minX = minX;
  _steerBox.maxX = maxX;
  _steerBox.minZ = minZ;
  _steerBox.maxZ = maxZ;
  return _steerBox;
}

function addBoxObstacleSteer(pos, dir, box, pad) {
  const cx = pos.x < box.minX ? box.minX : pos.x > box.maxX ? box.maxX : pos.x;
  const cz = pos.z < box.minZ ? box.minZ : pos.z > box.maxZ ? box.maxZ : pos.z;
  const toBoxX = cx - pos.x;
  const toBoxZ = cz - pos.z;
  const distSq = toBoxX * toBoxX + toBoxZ * toBoxZ;
  if (distSq <= 1e-6 || distSq >= pad * pad) return;

  const dist = Math.sqrt(distSq);
  const invD = 1 / dist;
  const pushW = (pad - dist) * 1.6;
  const rx = -toBoxX * invD;
  const rz = -toBoxZ * invD;
  const t1x = -rz;
  const t1z = rx;
  const t2x = rz;
  const t2z = -rx;
  const d1 = t1x * dir.x + t1z * dir.z;
  const d2 = t2x * dir.x + t2z * dir.z;
  const chosenX = d1 >= d2 ? t1x : t2x;
  const chosenZ = d1 >= d2 ? t1z : t2z;
  const tanW = ((pad - dist) / pad) * 2.2;
  _accSx += rx * pushW + chosenX * tanW;
  _accSz += rz * pushW + chosenZ * tanW;
}

function addCircleObstacleSteer(px, pz, baseDirX, baseDirZ, ox, oz, radius) {
  const toObsX = ox - px;
  const toObsZ = oz - pz;
  const avoidR = radius + 1.85;
  const distSq = toObsX * toObsX + toObsZ * toObsZ;
  // Fast reject when obstacle is far outside both push radius and forward lookahead corridor
  const maxCheckR = Math.max(avoidR, 5.0 + radius + 1.25);
  if (distSq >= maxCheckR * maxCheckR) return;

  const obsDist = Math.sqrt(distSq);
  if (obsDist < avoidR && obsDist > 0.001) {
    const pushWeight = (avoidR - obsDist) * 1.35;
    const invD = 1 / obsDist;
    _accSx -= toObsX * invD * pushWeight;
    _accSz -= toObsZ * invD * pushWeight;
  }

  const proj = toObsX * baseDirX + toObsZ * baseDirZ;
  if (proj <= 0 || proj >= 5.0) return;

  const latX = px + baseDirX * proj - ox;
  const latZ = pz + baseDirZ * proj - oz;
  const safeCorridor = radius + 1.25;
  const latDistSq = latX * latX + latZ * latZ;
  if (latDistSq >= safeCorridor * safeCorridor) return;

  const latDist = Math.sqrt(latDistSq);
  const rx = obsDist > 0.001 ? -toObsX / obsDist : 1;
  const rz = obsDist > 0.001 ? -toObsZ / obsDist : 0;
  const t1x = -rz;
  const t1z = rx;
  const t2x = rz;
  const t2z = -rx;
  const d1 = t1x * baseDirX + t1z * baseDirZ;
  const d2 = t2x * baseDirX + t2z * baseDirZ;
  let chosenX = d1 >= d2 ? t1x : t2x;
  let chosenZ = d1 >= d2 ? t1z : t2z;
  if (Math.abs(d1 - d2) < 0.12) {
    const preferOuterZ = pz >= oz ? 1 : -1;
    const pickT2 = t1z * preferOuterZ < t2z * preferOuterZ;
    chosenX = pickT2 ? t2x : t1x;
    chosenZ = pickT2 ? t2z : t1z;
  }
  const tangentWeight = ((safeCorridor - latDist) / safeCorridor) * 2.1;
  _accSx += chosenX * tangentWeight;
  _accSz += chosenZ * tangentWeight;
}

function addWallSegmentsSteer(px, pz, baseDirX, baseDirZ, walls, skipCanopy) {
  if (!walls || walls.length === 0) return;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (skipCanopy && (!w || w.onCanopy)) continue;
    const vx = w.bx - w.ax;
    const vz = w.bz - w.az;
    const lenSq = vx * vx + vz * vz;
    let t = 0;
    if (lenSq > 0.0001) {
      t = ((px - w.ax) * vx + (pz - w.az) * vz) / lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }
    addCircleObstacleSteer(
      px,
      pz,
      baseDirX,
      baseDirZ,
      w.ax + t * vx,
      w.az + t * vz,
      skipCanopy ? w.thickness || 0.36 : w.radius
    );
  }
}

function addCircleObstaclesSteer(px, pz, baseDirX, baseDirZ, list) {
  for (let i = 0; i < list.length; i++) {
    const obs = list[i];
    addCircleObstacleSteer(px, pz, baseDirX, baseDirZ, obs.x, obs.z, obs.radius);
  }
}

function resolveLaFontaineFallback(p, targetPos) {
  const lf = PARK_LANDMARKS.lafontaine;
  const crossesPondZ =
    (p.pos.z < -11.5 && targetPos.z > 11.5) || (p.pos.z > 11.5 && targetPos.z < -11.5);
  const onBridgeCorridor =
    Math.abs(p.pos.x) <= lf.bridgeHalfX - 0.3 && Math.abs(p.pos.z) <= lf.bridgeHalfZ;
  if (!crossesPondZ || onBridgeCorridor) return targetPos;

  const crossings = [
    { x: 0, z: 0 },
    { x: -35.5, z: 0 },
    { x: 35.5, z: 0 }
  ];
  let bestWp = crossings[0];
  let bestLen = Infinity;
  for (let ci = 0; ci < crossings.length; ci++) {
    const wp = crossings[ci];
    const totalLen =
      Math.hypot(wp.x - p.pos.x, wp.z - p.pos.z) +
      Math.hypot(targetPos.x - wp.x, targetPos.z - wp.z);
    if (totalLen < bestLen) {
      bestLen = totalLen;
      bestWp = wp;
    }
  }
  return new THREE.Vector3(bestWp.x, 0, bestWp.z);
}

function resolveSaintViateurFallback(p, targetPos) {
  const sv = PARK_LANDMARKS.saintViateur;
  const onBridge =
    Math.abs(p.pos.x) >= sv.bridgeInnerX - 0.5 &&
    Math.abs(p.pos.x) <= sv.bridgeOuterX + 0.5 &&
    Math.abs(p.pos.z) <= sv.bridgeHalfZ;
  const targetOnIsland = Math.hypot(targetPos.x / sv.islandRx, targetPos.z / sv.islandRz) < 1.0;
  const selfOutsideMoat = Math.hypot(p.pos.x / sv.pondRx, p.pos.z / sv.pondRz) > 1.0;
  const selfOnIsland = Math.hypot(p.pos.x / sv.islandRx, p.pos.z / sv.islandRz) < 1.0;
  const targetOutsideMoat = Math.hypot(targetPos.x / sv.pondRx, targetPos.z / sv.pondRz) > 1.0;
  const crossesWholePondX =
    Math.abs(p.pos.z) < sv.pondRz &&
    ((p.pos.x < -sv.islandRx && targetPos.x > sv.islandRx) ||
      (p.pos.x > sv.islandRx && targetPos.x < -sv.islandRx));

  if (!onBridge && ((targetOnIsland && selfOutsideMoat) || (selfOnIsland && targetOutsideMoat))) {
    const bx =
      p.pos.x >= 0
        ? (sv.bridgeInnerX + sv.bridgeOuterX) * 0.5
        : -(sv.bridgeInnerX + sv.bridgeOuterX) * 0.5;
    return new THREE.Vector3(bx, 0, 0);
  }
  if (!onBridge && crossesWholePondX && !selfOnIsland) {
    const edgeZ = p.pos.z >= 0 ? sv.pondRz + 2.8 : -(sv.pondRz + 2.8);
    return new THREE.Vector3(0, 0, edgeZ);
  }
  return targetPos;
}

function resolveParkNavFallback(p, targetPos) {
  if (state.mapId === 'lafontaine' && Math.abs(p.pos.x) < 33) {
    return resolveLaFontaineFallback(p, targetPos);
  }
  if (state.mapId === 'saint-viateur') {
    return resolveSaintViateurFallback(p, targetPos);
  }
  return targetPos;
}

export function resolveAINavSteerTarget(p, profile, targetPos) {
  if (hasGridLOS(p.pos.x, p.pos.z, targetPos.x, targetPos.z)) {
    p._aiNavPath = null;
    return targetPos;
  }
  const nowMs = performance.now();
  const navVer = getNavVersion();
  const goalMoved =
    !p._aiNavGoal ||
    Math.hypot(targetPos.x - p._aiNavGoal.x, targetPos.z - p._aiNavGoal.z) > 3.2;
  const needRecompute =
    !Array.isArray(p._aiNavPath) ||
    p._aiNavPath.length === 0 ||
    (p._aiNavIndex || 0) >= p._aiNavPath.length ||
    nowMs - (p._aiNavAt || 0) > profile.navReplanMs ||
    navVer !== p._aiNavVer ||
    goalMoved;
  if (needRecompute) {
    p._aiNavPath = computeMobaPath(p.pos.x, p.pos.z, targetPos.x, targetPos.z, {
      maxExpansions: state.mapId === 'rift' ? 3600 : 2400
    });
    p._aiNavIndex = 0;
    p._aiNavAt = nowMs;
    p._aiNavVer = navVer;
    if (p._aiNavGoal) {
      p._aiNavGoal.x = targetPos.x;
      p._aiNavGoal.z = targetPos.z;
    } else {
      p._aiNavGoal = { x: targetPos.x, z: targetPos.z };
    }
  }

  if (Array.isArray(p._aiNavPath) && p._aiNavPath.length > 0) {
    while (p._aiNavIndex < p._aiNavPath.length) {
      const wp = p._aiNavPath[p._aiNavIndex];
      if (Math.hypot(wp.x - p.pos.x, wp.z - p.pos.z) > 1.15) break;
      p._aiNavIndex++;
    }
    if (p._aiNavIndex < p._aiNavPath.length) {
      const wp = p._aiNavPath[p._aiNavIndex];
      _navSteerVec.set(wp.x, 0, wp.z);
      return _navSteerVec;
    }
    return targetPos;
  }

  return resolveParkNavFallback(p, targetPos);
}

function addParkLandmarkSteering(p, baseDirX, baseDirZ) {
  if (state.mapId === 'saint-viateur') {
    const sv = PARK_LANDMARKS.saintViateur;
    addBoxObstacleSteer(
      p.pos, _steerDir,
      setSteerBox(sv.chaletMinX - 0.3, sv.chaletMaxX + 0.3, sv.chaletMinZ - 0.3, sv.chaletMaxZ + 0.3), 2.8
    );
    const onBridgeBand =
      Math.abs(p.pos.x) >= sv.bridgeInnerX &&
      Math.abs(p.pos.x) <= sv.bridgeOuterX &&
      Math.abs(p.pos.z) <= sv.bridgeHalfZ;
    if (!onBridgeBand && Math.hypot(p.pos.x / sv.pondRx, p.pos.z / sv.pondRz) > 0.96) {
      addBoxObstacleSteer(p.pos, _steerDir, setSteerBox(-sv.bridgeOuterX, -sv.bridgeInnerX, -sv.bridgeParapetOuterZ, -sv.bridgeHalfZ), 1.3);
      addBoxObstacleSteer(p.pos, _steerDir, setSteerBox(-sv.bridgeOuterX, -sv.bridgeInnerX, sv.bridgeHalfZ, sv.bridgeParapetOuterZ), 1.3);
      addBoxObstacleSteer(p.pos, _steerDir, setSteerBox(sv.bridgeInnerX, sv.bridgeOuterX, -sv.bridgeParapetOuterZ, -sv.bridgeHalfZ), 1.3);
      addBoxObstacleSteer(p.pos, _steerDir, setSteerBox(sv.bridgeInnerX, sv.bridgeOuterX, sv.bridgeHalfZ, sv.bridgeParapetOuterZ), 1.3);
    }
  } else if (state.mapId === 'lafontaine') {
    const lf = PARK_LANDMARKS.lafontaine;
    addBoxObstacleSteer(p.pos, _steerDir, setSteerBox(-lf.bridgeParapetOuterX, -lf.bridgeHalfX, -lf.bridgeHalfZ, lf.bridgeHalfZ), 1.4);
    addBoxObstacleSteer(p.pos, _steerDir, setSteerBox(lf.bridgeHalfX, lf.bridgeParapetOuterX, -lf.bridgeHalfZ, lf.bridgeHalfZ), 1.4);
    if (Math.abs(p.pos.x) > lf.bridgeHalfX) {
      addCircleObstaclesSteer(p.pos.x, p.pos.z, baseDirX, baseDirZ, LAFONTAINE_POND_CIRCLES);
    }
  } else if (state.mapId === 'mont-royal') {
    addCircleObstaclesSteer(p.pos.x, p.pos.z, baseDirX, baseDirZ, MONT_ROYAL_CIRCLES);
  }
}

export function computeGroundObstacleSteering(p, baseDirX, baseDirZ) {
  const px = p.pos.x;
  const pz = p.pos.z;
  _accSx = baseDirX;
  _accSz = baseDirZ;

  addCircleObstaclesSteer(px, pz, baseDirX, baseDirZ, JUNGLE_OBSTACLES);
  if (JUNGLE_WALLS.length > 0) {
    addWallSegmentsSteer(px, pz, baseDirX, baseDirZ, JUNGLE_WALLS, false);
  }

  for (let w = 0; w < activeLeafWalls.length; w++) {
    const wall = activeLeafWalls[w];
    if (wall.phase !== 'grown') continue;
    const nodes = wall.nodes;
    for (let i = 0; i < nodes.length; i++) {
      const nd = nodes[i];
      addCircleObstacleSteer(px, pz, baseDirX, baseDirZ, nd.x, nd.z, LEAF_ULT_WALL_RADIUS);
    }
  }

  const toolWalls = ctx.entities.activeToolWalls;
  if (toolWalls && toolWalls.length > 0) {
    addWallSegmentsSteer(px, pz, baseDirX, baseDirZ, toolWalls, true);
  }

  _steerDir.x = baseDirX;
  _steerDir.z = baseDirZ;
  if (CANOPY_SPEC.hasCanopy) {
    addCircleObstaclesSteer(px, pz, baseDirX, baseDirZ, CANOPY_SPEC.trunks);
    if (p.pos.y < CANOPY_SPEC.launchLipY) {
      const pierBoxes = CANOPY_SPEC.aiPierBoxes;
      for (let i = 0; i < pierBoxes.length; i++) {
        const box = pierBoxes[i];
        addBoxObstacleSteer(p.pos, _steerDir, setSteerBox(box[0], box[1], box[2], box[3]), box[4]);
      }
    }
    if (p.pos.y < 2.2) {
      const skirtBoxes = CANOPY_SPEC.aiRampSkirtBoxes;
      for (let i = 0; i < skirtBoxes.length; i++) {
        const box = skirtBoxes[i];
        addBoxObstacleSteer(p.pos, _steerDir, setSteerBox(box[0], box[1], box[2], box[3]), box[4]);
      }
    }
  } else {
    addParkLandmarkSteering(p, baseDirX, baseDirZ);
  }
  _aiSteerVec.sx = _accSx;
  _aiSteerVec.sz = _accSz;
  return _aiSteerVec;
}
