import { state } from '../state.js';
import {
  NEAR_OBSTACLE_PENALTY,
  OCTILE_D2_MINUS_D1,
  NEIGHBOR_DX,
  NEIGHBOR_DZ,
  NEIGHBOR_COST,
  navState,
  worldToGridX,
  worldToGridZ,
  isCellWalkable
} from './shared.js';
import { syncDynamicObstaclesIfDirty, projectToNearestWalkable, hasGridLOSNoSync } from './grid.js';

function heapSiftUp(heapNodes, heapF, heapPos, pos) {
  const node = heapNodes[pos];
  const f = heapF[pos];
  while (pos > 0) {
    const p = (pos - 1) >> 1;
    const pf = heapF[p];
    if (pf <= f) break;
    const pNode = heapNodes[p];
    heapNodes[pos] = pNode;
    heapF[pos] = pf;
    heapPos[pNode] = pos;
    pos = p;
  }
  heapNodes[pos] = node;
  heapF[pos] = f;
  heapPos[node] = pos;
}

function heapSiftDown(heapNodes, heapF, heapPos, heapSize, pos) {
  const node = heapNodes[pos];
  const f = heapF[pos];
  const half = heapSize >> 1;
  while (pos < half) {
    let child = (pos << 1) + 1;
    const right = child + 1;
    if (right < heapSize && heapF[right] < heapF[child]) {
      child = right;
    }
    const cf = heapF[child];
    if (cf >= f) break;
    const cNode = heapNodes[child];
    heapNodes[pos] = cNode;
    heapF[pos] = cf;
    heapPos[cNode] = pos;
    pos = child;
  }
  heapNodes[pos] = node;
  heapF[pos] = f;
  heapPos[node] = pos;
}

let _rawCap = 512;
let _rawX = new Float64Array(_rawCap);
let _rawZ = new Float64Array(_rawCap);
const _smoothIdx = [];

function ensureRawCap(needed) {
  if (needed <= _rawCap) return;
  while (_rawCap < needed) _rawCap <<= 1;
  _rawX = new Float64Array(_rawCap);
  _rawZ = new Float64Array(_rawCap);
}

function smoothPathLOSFlat(n) {
  _smoothIdx.length = 0;
  _smoothIdx.push(0);
  if (n <= 1) return;
  if (n === 2) {
    _smoothIdx.push(1);
    return;
  }
  let anchor = 0;
  while (anchor < n - 1) {
    let furthest = anchor + 1;
    const ax = _rawX[anchor];
    const az = _rawZ[anchor];
    while (furthest + 1 < n && hasGridLOSNoSync(ax, az, _rawX[furthest + 1], _rawZ[furthest + 1])) {
      furthest++;
    }
    _smoothIdx.push(furthest);
    anchor = furthest;
  }
}

function octileHeuristic(ax, az, gxGoal, gzGoal) {
  const dx = ax > gxGoal ? ax - gxGoal : gxGoal - ax;
  const dz = az > gzGoal ? az - gzGoal : gzGoal - az;
  return dx > dz ? dx + OCTILE_D2_MINUS_D1 * dz : dz + OCTILE_D2_MINUS_D1 * dx;
}

function getMaxExpansions(options) {
  if (typeof options.maxExpansions === 'number') return options.maxExpansions;
  if (state.mapId === 'rift') return state.lowSpecMode ? 4500 : 9000;
  return state.lowSpecMode ? 2500 : 4500;
}

const _astarReq = {
  sx: 0,
  sz: 0,
  gxGoal: 0,
  gzGoal: 0,
  startIdx: 0,
  goalIdx: 0,
  startWalkX: 0,
  startWalkZ: 0,
  startWasProjected: false,
  projGoalX: 0,
  projGoalZ: 0,
  fastPath: null
};

const _astarRes = { reached: false, bestIdx: 0 };
const _revIndices = [];

function prepareAStarEndpoints(startX, startZ, goalX, goalZ) {
  const projGoal = projectToNearestWalkable(goalX, goalZ, startX, startZ);
  const directDist = Math.hypot(projGoal.x - startX, projGoal.z - startZ);
  if (directDist <= 0.45) {
    _astarReq.fastPath = [{ x: projGoal.x, z: projGoal.z, onCanopy: false }];
    return;
  }

  let sx = worldToGridX(startX);
  let sz = worldToGridZ(startZ);
  let startWalkX = startX;
  let startWalkZ = startZ;
  let startWasProjected = false;

  if (!isCellWalkable(sx, sz)) {
    const projStart = projectToNearestWalkable(startX, startZ, projGoal.x, projGoal.z);
    sx = projStart.gx;
    sz = projStart.gz;
    startWalkX = projStart.x;
    startWalkZ = projStart.z;
    startWasProjected = true;
  }

  // Fast-path ligne droite sans A*
  if (hasGridLOSNoSync(startWalkX, startWalkZ, projGoal.x, projGoal.z)) {
    if (startWasProjected && Math.hypot(startWalkX - startX, startWalkZ - startZ) > 0.35) {
      _astarReq.fastPath = [
        { x: startWalkX, z: startWalkZ, onCanopy: false },
        { x: projGoal.x, z: projGoal.z, onCanopy: false }
      ];
      return;
    }
    _astarReq.fastPath = [{ x: projGoal.x, z: projGoal.z, onCanopy: false }];
    return;
  }

  const cols = navState.cols;
  _astarReq.fastPath = null;
  _astarReq.sx = sx;
  _astarReq.sz = sz;
  _astarReq.gxGoal = projGoal.gx;
  _astarReq.gzGoal = projGoal.gz;
  _astarReq.startIdx = sz * cols + sx;
  _astarReq.goalIdx = projGoal.gz * cols + projGoal.gx;
  _astarReq.startWalkX = startWalkX;
  _astarReq.startWalkZ = startWalkZ;
  _astarReq.startWasProjected = startWasProjected;
  _astarReq.projGoalX = projGoal.x;
  _astarReq.projGoalZ = projGoal.z;
}

function initAStarSearch() {
  const { sx, sz, gxGoal, gzGoal, startIdx } = _astarReq;
  const { gScore, fScore, parentCell, openStamp, closedStamp, heapNodes, heapF, heapPos } = navState;
  navState.searchStamp++;
  if (navState.searchStamp >= 65530) {
    openStamp.fill(0);
    closedStamp.fill(0);
    navState.searchStamp = 1;
  }
  const stamp = navState.searchStamp;
  navState.heapSize = 1;
  const h0 = octileHeuristic(sx, sz, gxGoal, gzGoal);
  gScore[startIdx] = 0;
  fScore[startIdx] = h0;
  parentCell[startIdx] = -1;
  openStamp[startIdx] = stamp;
  heapNodes[0] = startIdx;
  heapF[0] = h0;
  heapPos[startIdx] = 0;
  return h0;
}

function runAStarSearch(maxExpansions) {
  const h0 = initAStarSearch();
  const { gxGoal, gzGoal, startIdx, goalIdx } = _astarReq;
  const {
    cols,
    rows,
    staticGrid,
    dynGrid,
    dynStamp,
    gScore,
    fScore,
    parentCell,
    openStamp,
    closedStamp,
    heapNodes,
    heapF,
    heapPos
  } = navState;
  const stamp = navState.searchStamp;
  let heapSize = navState.heapSize;
  let bestIdx = startIdx;
  let bestH = h0;
  let reached = false;
  let expansions = 0;

  while (heapSize > 0 && expansions < maxExpansions) {
    const cur = heapNodes[0];
    heapPos[cur] = -1;
    heapSize--;
    if (heapSize > 0) {
      const lastNode = heapNodes[heapSize];
      heapNodes[0] = lastNode;
      heapF[0] = heapF[heapSize];
      heapPos[lastNode] = 0;
      heapSiftDown(heapNodes, heapF, heapPos, heapSize, 0);
    }

    if (cur === goalIdx) {
      bestIdx = cur;
      reached = true;
      break;
    }

    closedStamp[cur] = stamp;
    expansions++;

    const cx = cur % cols;
    const cz = (cur - cx) / cols;
    const rowOff = cur - cx;
    const curG = gScore[cur];

    for (let dir = 0; dir < 8; dir++) {
      const dx = NEIGHBOR_DX[dir];
      const dz = NEIGHBOR_DZ[dir];
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;

      const nRowOff = rowOff + dz * cols;
      const nIdx = nRowOff + nx;
      if (closedStamp[nIdx] === stamp) continue;
      const cell = staticGrid[nIdx];
      if (cell === 0 || dynGrid[nIdx] === dynStamp) continue;

      // Prévention stricte du corner-cutting en diagonale
      if (dir >= 4) {
        const adjA = rowOff + nx;
        const adjB = nRowOff + cx;
        if (staticGrid[adjA] === 0 || dynGrid[adjA] === dynStamp || staticGrid[adjB] === 0 || dynGrid[adjB] === dynStamp) {
          continue;
        }
      }

      const tentativeG = curG + NEIGHBOR_COST[dir] + (cell === 2 ? NEAR_OBSTACLE_PENALTY : 0);

      if (openStamp[nIdx] !== stamp) {
        const adx = nx > gxGoal ? nx - gxGoal : gxGoal - nx;
        const adz = nz > gzGoal ? nz - gzGoal : gzGoal - nz;
        const h = adx > adz ? adx + OCTILE_D2_MINUS_D1 * adz : adz + OCTILE_D2_MINUS_D1 * adx;
        const f = tentativeG + h;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = f;
        parentCell[nIdx] = cur;
        openStamp[nIdx] = stamp;
        const pos = heapSize++;
        heapNodes[pos] = nIdx;
        heapF[pos] = f;
        heapPos[nIdx] = pos;
        heapSiftUp(heapNodes, heapF, heapPos, pos);
        if (h < bestH) {
          bestH = h;
          bestIdx = nIdx;
        }
      } else if (tentativeG < gScore[nIdx]) {
        const h = fScore[nIdx] - gScore[nIdx];
        const f = tentativeG + h;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = f;
        parentCell[nIdx] = cur;
        const pos = heapPos[nIdx];
        if (pos < 0 || pos >= heapSize || heapNodes[pos] !== nIdx) {
          const p = heapSize++;
          heapNodes[p] = nIdx;
          heapF[p] = f;
          heapPos[nIdx] = p;
          heapSiftUp(heapNodes, heapF, heapPos, p);
        } else {
          const oldF = heapF[pos];
          heapF[pos] = f;
          if (f < oldF) heapSiftUp(heapNodes, heapF, heapPos, pos);
          else if (f > oldF) heapSiftDown(heapNodes, heapF, heapPos, heapSize, pos);
        }
      }
    }
  }

  navState.heapSize = heapSize;
  _astarRes.reached = reached;
  _astarRes.bestIdx = bestIdx;
}

function buildSmoothedAStarPath(startX, startZ) {
  const { startIdx, goalIdx, startWalkX, startWalkZ, startWasProjected, projGoalX, projGoalZ } = _astarReq;
  const { reached, bestIdx } = _astarRes;
  const { cols, originX, originZ, parentCell } = navState;

  _revIndices.length = 0;
  let trace = reached ? goalIdx : bestIdx;
  while (trace !== -1 && trace !== startIdx) {
    _revIndices.push(trace);
    trace = parentCell[trace];
  }

  const revLen = _revIndices.length;
  const rawLen = 1 + revLen;
  ensureRawCap(rawLen);
  _rawX[0] = startWalkX;
  _rawZ[0] = startWalkZ;
  let w = 1;
  for (let i = revLen - 1; i >= 0; i--) {
    const idx = _revIndices[i];
    const gx = idx % cols;
    const gz = (idx - gx) / cols;
    _rawX[w] = originX + gx + 0.5;
    _rawZ[w] = originZ + gz + 0.5;
    w++;
  }

  if (reached && rawLen > 1) {
    _rawX[rawLen - 1] = projGoalX;
    _rawZ[rawLen - 1] = projGoalZ;
  }

  smoothPathLOSFlat(rawLen);

  // Retirer le point d'ancrage de départ pour ne renvoyer que les waypoints à parcourir
  const result = [];
  const startOffset = startWasProjected && Math.hypot(startWalkX - startX, startWalkZ - startZ) > 0.45 ? 0 : 1;
  for (let i = startOffset; i < _smoothIdx.length; i++) {
    const rIdx = _smoothIdx[i];
    result.push({ x: _rawX[rIdx], z: _rawZ[rIdx], onCanopy: false });
  }

  if (result.length === 0) {
    result.push({ x: projGoalX, z: projGoalZ, onCanopy: false });
  }
  return result;
}

export function computeMobaPath(startX, startZ, goalX, goalZ, options = {}) {
  syncDynamicObstaclesIfDirty();
  prepareAStarEndpoints(startX, startZ, goalX, goalZ);
  if (_astarReq.fastPath) return _astarReq.fastPath;
  runAStarSearch(getMaxExpansions(options));
  return buildSmoothedAStarPath(startX, startZ);
}
