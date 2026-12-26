import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/mock_env.js';

const { FIELD, state, ctx } = await import('../src/state.js');
const { applyArenaMapData, JUNGLE_OBSTACLES } = await import('../src/world.js');
const { activeToolWalls } = await import('../src/physics/shared.js');
const { activeLeafWalls } = await import('../src/ultimates/shared.js');
const {
  initNav,
  rebuildNavGrid,
  markNavDynamicDirty,
  computeMobaPath,
  hasGridLOS,
} = await import('../src/nav.js');
const { isStaticPointWalkable } = await import('../src/nav/walkability.js');

initNav();

test('rift (176x176) : grille, isStaticPointWalkable, hasGridLOS et computeMobaPath', () => {
  state.mapId = 'rift';
  applyArenaMapData('rift');
  activeToolWalls.length = 0;
  activeLeafWalls.length = 0;
  rebuildNavGrid();

  assert.equal(FIELD.width, 176);
  assert.equal(FIELD.depth, 176);

  // Hors arène -> non praticable
  assert.equal(isStaticPointWalkable(95, 0), false);
  assert.equal(isStaticPointWalkable(0, -95), false);

  // Si un obstacle jungle est présent, son centre ne doit pas être praticable
  if (JUNGLE_OBSTACLES.length > 0) {
    const obs = JUNGLE_OBSTACLES[0];
    assert.equal(isStaticPointWalkable(obs.x, obs.z), false);
  }

  // Chemin et LOS dans le couloir ouvert de rift (z = 10)
  assert.equal(isStaticPointWalkable(-20, 10), true);
  assert.equal(isStaticPointWalkable(20, 10), true);
  assert.equal(hasGridLOS(-20, 10, 20, 10), true);

  const path = computeMobaPath(-20, 10, 20, 10);
  assert.ok(Array.isArray(path) && path.length >= 1);
  const last = path[path.length - 1];
  assert.ok(Math.hypot(last.x - 20, last.z - 10) < 1.5, `destination attendue ~(20,10), reçu (${last.x},${last.z})`);
});

test('mont-royal : filtrage dynamique activeToolWalls et activeLeafWalls (sol vs canopée y >= 3.8)', () => {
  state.mapId = 'mont-royal';
  applyArenaMapData('mont-royal');
  ctx.entities.activeToolWalls = activeToolWalls;
  ctx.entities.activeLeafWalls = activeLeafWalls;
  activeToolWalls.length = 0;
  activeLeafWalls.length = 0;
  rebuildNavGrid();

  // Vérifier une ligne ouverte au nord/centre sur mont-royal
  const x0 = -10;
  const x1 = 10;
  const zLine = -20;
  assert.equal(isStaticPointWalkable(x0, zLine), true);
  assert.equal(isStaticPointWalkable(x1, zLine), true);
  assert.equal(hasGridLOS(x0, zLine, x1, zLine), true);

  // 1) Mur d'outil AU SOL -> bloque la LOS et force un contournement A*
  activeToolWalls.push({
    ownerId: 'enemy_D',
    ax: 0,
    az: zLine - 4,
    bx: 0,
    bz: zLine + 4,
    cy: 0,
    thickness: 0.4,
    onCanopy: false,
  });
  markNavDynamicDirty();
  assert.equal(hasGridLOS(x0, zLine, x1, zLine), false);
  const detourTool = computeMobaPath(x0, zLine, x1, zLine);
  assert.ok(detourTool.length >= 2, `contournement attendu autour du mur outil, reçu ${detourTool.length} point(s)`);

  // 2) Mur d'outil sur la CANOPÉE -> ne doit PAS bloquer la grille sol
  activeToolWalls.length = 0;
  activeToolWalls.push({
    ownerId: 'enemy_D',
    ax: 0,
    az: zLine - 4,
    bx: 0,
    bz: zLine + 4,
    cy: 4.5,
    thickness: 0.4,
    onCanopy: true,
  });
  markNavDynamicDirty();
  assert.equal(hasGridLOS(x0, zLine, x1, zLine), true);

  // 3) Mur de feuilles AU SOL (y < 3.8) -> bloque la LOS
  activeToolWalls.length = 0;
  activeLeafWalls.push({
    phase: 'grown',
    nodes: [
      { x: 0, y: 0, z: zLine - 4 },
      { x: 0, y: 0, z: zLine + 4 },
    ],
  });
  markNavDynamicDirty();
  assert.equal(hasGridLOS(x0, zLine, x1, zLine), false);

  // 4) Mur de feuilles sur la CANOPÉE (y >= 3.8) -> filtré uniquement si hasCanopy === true
  activeLeafWalls.length = 0;
  activeLeafWalls.push({
    phase: 'grown',
    nodes: [
      { x: 0, y: 4.2, z: zLine - 4 },
      { x: 0, y: 4.2, z: zLine + 4 },
    ],
  });
  state.mapId = 'classic';
  applyArenaMapData('classic');
  rebuildNavGrid();
  markNavDynamicDirty();
  assert.equal(hasGridLOS(x0, zLine, x1, zLine), true);

  activeToolWalls.length = 0;
  activeLeafWalls.length = 0;
});
