import { performance } from 'node:perf_hooks';
import { registerMockElement } from '../tests/helpers/mock_env.js';

registerMockElement('canvas-container', 'div');
registerMockElement('labels-container', 'div');
registerMockElement('minimap-canvas', 'canvas');
registerMockElement('minimap-spotted-count', 'span');

const { state, ctx } = await import('../src/state.js');
const { applyArenaMapData, JUNGLE_WALLS, JUNGLE_OBSTACLES } = await import('../src/world.js');
const { activeToolWalls } = await import('../src/physics/shared.js');
const { activeLeafWalls } = await import('../src/ultimates/shared.js');
const {
  initRender3d,
  players,
  camera
} = await import('../src/render3d.js');
const {
  initNav,
  rebuildNavGrid,
  markNavDynamicDirty,
  computeMobaPath,
  hasGridLOS
} = await import('../src/nav.js');
const {
  initAI,
  getAIProfile
} = await import('../src/ai/shared.js').then(async (m) => {
  const ctrl = await import('../src/ai/controller.js');
  return { ...m, initAI: ctrl.initAI };
});
const {
  computeGroundObstacleSteering,
  resolveAINavSteerTarget
} = await import('../src/ai/steering.js');
const { uiState } = await import('../src/ui/shared.js');
const { updateAerialVisionCones3D } = await import('../src/ui/vision_cones.js');
const { renderMinimap } = await import('../src/ui/minimap_render.js');
const { updateFloatingLabels } = await import('../src/ui/floating_labels.js');

const WARMUP = 15;
const SAMPLES = 80;

function setupRiftWorld() {
  state.mapId = 'rift';
  state.mode = 'match';
  state.phase = 'play';
  state.cameraMode = 'aerial';
  state.minimapVisionMode = 'omniscient';
  state.lowSpecMode = false;
  state.aiDifficulty = 'hard';
  state.myTeam = 'ally';
  state.controlledRole = 'C';
  state.round = 1;
  state.roundPlayTime = 10;

  applyArenaMapData('rift');
  if (!players.length) initRender3d();
  const cam = ctx.camera || camera;
  initNav();
  initAI();

  ctx.entities.activeToolWalls = activeToolWalls;
  ctx.entities.activeLeafWalls = activeLeafWalls;
  ctx.entities.activeToolBeacons = [];
  ctx.entities.activeToolPads = [];
  ctx.entities.activeSlidePatches = [];

  if (typeof globalThis.document.createDocumentFragment !== 'function') {
    globalThis.document.createDocumentFragment = () => ({
      children: [],
      append(...nodes) { this.children.push(...nodes); }
    });
  }

  // Mock projection for floating labels
  if (typeof globalThis.THREE.Vector3.prototype.project !== 'function') {
    globalThis.THREE.Vector3.prototype.project = function () {
      this.x = Math.max(-0.9, Math.min(0.9, this.x * 0.01));
      this.y = Math.max(-0.9, Math.min(0.9, this.z * 0.01));
      this.z = 0.5;
      return this;
    };
  }
  if (cam && typeof cam.getWorldDirection !== 'function') {
    cam.getWorldDirection = (v) => v.set(0, -1, 0);
  }
  if (cam) cam.position.set(0, 68, 42);

  // Wire minimap mock canvas
  const mmCanvas = registerMockElement('minimap-canvas', 'canvas');
  mmCanvas.width = 268;
  mmCanvas.height = 174;
  uiState.minimapCanvas = mmCanvas;
  uiState.minimapCtx = mmCanvas.getContext('2d');
  uiState.minimapSpottedEl = registerMockElement('minimap-spotted-count', 'span');
  uiState.tmpProjVec = new globalThis.THREE.Vector3();

  // Place 6 players in spread rift positions
  const coords = [
    [-58, -12, 0.4],
    [-24, 24, 0.8],
    [12, 58, -0.5],
    [58, 12, -2.1],
    [24, -24, -2.4],
    [-12, -58, 2.5]
  ];
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    const c = coords[i % coords.length];
    p.pos.set(c[0], 0, c[1]);
    p.facingAngle = c[2];
    p.onCanopy = false;
    p.state = 'standing';
    p.tutorialHidden = false;
    p.visibleTo = { ally: true, enemy: true };
    p.mesh.labelEl = registerMockElement(`lbl_${p.id}`, 'div');
  }

  activeToolWalls.length = 0;
  activeLeafWalls.length = 0;
  rebuildNavGrid();
}

function populateDynamicWalls() {
  activeToolWalls.length = 0;
  activeLeafWalls.length = 0;

  // 2 ground tool walls across common rift lanes
  activeToolWalls.push(
    { ownerId: 'enemy_D', ax: -8, az: -12, bx: 8, bz: -12, cy: 0, thickness: 0.45, onCanopy: false },
    { ownerId: 'ally_D', ax: 18, az: 2, bx: 18, bz: 18, cy: 0, thickness: 0.45, onCanopy: false }
  );

  // 2 grown leaf walls (8 nodes each)
  const nodesA = [];
  const nodesB = [];
  for (let i = 0; i < 8; i++) {
    nodesA.push({ x: -16 + i * 2.2, y: 0, z: 10 + Math.sin(i * 0.5) * 1.2 });
    nodesB.push({ x: 30, y: 0, z: -20 + i * 2.4 });
  }
  activeLeafWalls.push(
    { phase: 'grown', nodes: nodesA },
    { phase: 'grown', nodes: nodesB }
  );
  markNavDynamicDirty();
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
}

function bench(name, fn, iterations = SAMPLES, warmup = WARMUP) {
  let check = 0;
  for (let i = 0; i < warmup; i++) {
    check = fn(i);
  }
  const times = new Float64Array(iterations);
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    check = fn(i);
    times[i] = performance.now() - t0;
  }
  times.sort();
  return {
    name,
    p50: percentile(times, 0.5),
    p95: percentile(times, 0.95),
    max: times[times.length - 1],
    check
  };
}

const RIFT_LONG_PATHS = [
  [-70, -68, 70, 68],
  [-64, 58, 64, -58],
  [-58, -12, 58, 12],
  [-12, -58, 12, 58],
  [-72, 10, 72, -10],
  [48, -62, -48, 62]
];

const RIFT_LOS_PAIRS = [
  [-20, 10, 20, 10],
  [-40, 10, 40, 10],
  [-60, 0, 60, 0],
  [-25, 25, 25, 25],
  [-25, -25, 25, -25],
  [0, -45, 0, 45],
  [-50, -50, 50, -50],
  [-50, 50, 50, 50],
  [-45, 25, 45, -25],
  [15, -15, 65, -15]
];

setupRiftWorld();
const profile = getAIProfile();

const results = [];

// 1. A* normal mode (static rift, 6 long paths per sample)
state.lowSpecMode = false;
activeToolWalls.length = 0;
activeLeafWalls.length = 0;
rebuildNavGrid();
results.push(
  bench('A* rift 6 long paths (normal)', () => {
    let sum = 0;
    for (let i = 0; i < RIFT_LONG_PATHS.length; i++) {
      const q = RIFT_LONG_PATHS[i];
      const path = computeMobaPath(q[0], q[1], q[2], q[3]);
      sum += path.length * 100 + Math.round(path[path.length - 1].x + path[path.length - 1].z);
    }
    return sum;
  }, 50, 10)
);

// 2. A* lowSpecMode (static rift, 6 long paths per sample)
state.lowSpecMode = true;
results.push(
  bench('A* rift 6 long paths (lowSpec)', () => {
    let sum = 0;
    for (let i = 0; i < RIFT_LONG_PATHS.length; i++) {
      const q = RIFT_LONG_PATHS[i];
      const path = computeMobaPath(q[0], q[1], q[2], q[3]);
      sum += path.length * 100 + Math.round(path[path.length - 1].x + path[path.length - 1].z);
    }
    return sum;
  }, 50, 10)
);

// 3. A* with dynamic obstacles + dirty stamp rebuild
state.lowSpecMode = false;
populateDynamicWalls();
results.push(
  bench('A* rift 6 long + dynWalls (dirty)', () => {
    markNavDynamicDirty();
    let sum = 0;
    for (let i = 0; i < RIFT_LONG_PATHS.length; i++) {
      const q = RIFT_LONG_PATHS[i];
      const path = computeMobaPath(q[0], q[1], q[2], q[3]);
      sum += path.length * 100 + Math.round(path[path.length - 1].x + path[path.length - 1].z);
    }
    return sum;
  }, 50, 10)
);

// 4. hasGridLOS batch (10 pairs × 10 = 100 raycasts per sample)
results.push(
  bench('hasGridLOS rift (100 rays + dyn)', () => {
    let hits = 0;
    for (let rep = 0; rep < 10; rep++) {
      for (let i = 0; i < RIFT_LOS_PAIRS.length; i++) {
        const q = RIFT_LOS_PAIRS[i];
        if (hasGridLOS(q[0], q[1], q[2], q[3])) hits++;
      }
    }
    return hits;
  })
);

// 5. Steering hot path (6 AI players × 50 ticks/frame-batch with leaf+tool+jungle walls)
results.push(
  bench('AI steering (6x50 w/ dyn+jungle)', () => {
    let acc = 0;
    for (let tick = 0; tick < 50; tick++) {
      for (let i = 0; i < players.length; i++) {
        const v = computeGroundObstacleSteering(players[i], 0.7071, 0.7071);
        acc += v.sx + v.sz;
      }
    }
    return Math.round(acc * 100);
  })
);

// 6. resolveAINavSteerTarget (6 AI players following cached paths, 50 ticks)
const steerTargets = RIFT_LONG_PATHS.map((q) => new globalThis.THREE.Vector3(q[2], 0, q[3]));
for (let i = 0; i < players.length; i++) {
  players[i]._aiNavPath = null;
  players[i]._aiNavGoal = null;
  players[i]._aiNavAt = 0;
  players[i]._aiNavVer = -1;
}
results.push(
  bench('AI resolveNavSteer (6x50 cached)', () => {
    let acc = 0;
    for (let tick = 0; tick < 50; tick++) {
      for (let i = 0; i < players.length; i++) {
        const tgt = resolveAINavSteerTarget(players[i], profile, steerTargets[i]);
        acc += tgt.x + tgt.z;
      }
    }
    return Math.round(acc * 10);
  })
);

// 7. Aerial vision cones (stationary, normal mode)
state.lowSpecMode = false;
results.push(
  bench('VisionCones3D static (normal)', () => {
    updateAerialVisionCones3D();
    return players.length;
  })
);

// 8. Aerial vision cones (moving, normal mode)
results.push(
  bench('VisionCones3D moving (normal)', (i) => {
    for (let k = 0; k < players.length; k++) {
      players[k].pos.x += (i % 2 === 0 ? 0.15 : -0.15);
      players[k].facingAngle += 0.02;
    }
    updateAerialVisionCones3D();
    return players.length;
  })
);

// 9. Aerial vision cones (moving, lowSpec mode)
state.lowSpecMode = true;
results.push(
  bench('VisionCones3D moving (lowSpec)', (i) => {
    for (let k = 0; k < players.length; k++) {
      players[k].pos.x += (i % 2 === 0 ? 0.15 : -0.15);
      players[k].facingAngle += 0.02;
    }
    updateAerialVisionCones3D();
    return players.length;
  })
);

// 10. Minimap render (static, normal mode)
state.lowSpecMode = false;
results.push(
  bench('renderMinimap static (normal)', () => {
    renderMinimap();
    return players.length;
  })
);

// 11. Minimap render (static, lowSpec mode)
state.lowSpecMode = true;
results.push(
  bench('renderMinimap static (lowSpec)', () => {
    renderMinimap();
    return players.length;
  })
);

// 12. Minimap render (moving, normal mode)
state.lowSpecMode = false;
results.push(
  bench('renderMinimap moving (normal)', (i) => {
    for (let k = 0; k < players.length; k++) {
      players[k].pos.x += (i % 2 === 0 ? 0.15 : -0.15);
      players[k].facingAngle += 0.02;
    }
    renderMinimap();
    return players.length;
  })
);

// 13. Minimap render (moving, lowSpec mode)
state.lowSpecMode = true;
results.push(
  bench('renderMinimap moving (lowSpec)', (i) => {
    for (let k = 0; k < players.length; k++) {
      players[k].pos.x += (i % 2 === 0 ? 0.15 : -0.15);
      players[k].facingAngle += 0.02;
    }
    renderMinimap();
    return players.length;
  })
);

// 14. updateFloatingLabels (10 ticks per sample)
state.lowSpecMode = false;
results.push(
  bench('updateFloatingLabels (10x)', () => {
    for (let t = 0; t < 10; t++) updateFloatingLabels();
    return players.length;
  })
);

console.log(`=== Coilball B3 Perf Benchmark (rift 176x176, walls=${JUNGLE_WALLS.length}, obs=${JUNGLE_OBSTACLES.length}, dynTool=${activeToolWalls.length}, dynLeaf=${activeLeafWalls.length}) ===`);
console.log('benchmark'.padEnd(36) + 'p50(ms)'.padStart(10) + 'p95(ms)'.padStart(10) + 'max(ms)'.padStart(10) + 'check'.padStart(12));
console.log('-'.repeat(78));
for (const r of results) {
  console.log(
    r.name.padEnd(36) +
    r.p50.toFixed(3).padStart(10) +
    r.p95.toFixed(3).padStart(10) +
    r.max.toFixed(3).padStart(10) +
    String(r.check).padStart(12)
  );
}
if (process.env.BENCH_JSON === '1') {
  console.log('JSON:' + JSON.stringify(results));
}
