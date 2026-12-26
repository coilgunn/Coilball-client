import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerMockElement } from './helpers/mock_env.js';

registerMockElement('canvas-container');
registerMockElement('labels-container');

const { ctx, state } = await import('../src/state.js');
const { MONTREAL_MAPS } = await import('../src/world/map_catalog.js');
ctx.world.MONTREAL_MAPS = MONTREAL_MAPS;

const { encodeNetPacket, decodeNetPacket } = await import('../src/net/codec.js');
const { initRender3d } = await import('../src/render3d/scene.js');
initRender3d();
const { players } = await import('../src/render3d/shared.js');
const { activeFireLasers, activeLeafWalls, activeWaterWaves, clearAllUltimates } = await import('../src/ultimates/shared.js');
const { spawnLeafWallUltimate, updateLeafWalls } = await import('../src/ultimates/leaf.js');
const { serializeLateUltimates, applyLateUltimates } = await import('../src/ultimates/hud_sync.js');
const { activeToolBeacons, activeToolWalls, activeToolPads, activeSlidePatches } = await import('../src/physics/shared.js');
const { serializeLateToolsAndPatches, applyLateToolsAndPatches, clearAllDeployedTools, deployPlayerTool } = await import('../src/physics/tools.js');
const { clearAllSlidePatches, spawnSlidePatch } = await import('../src/physics/slide_patches.js');

function makePlayer(id, team, role, color) {
  return {
    id,
    team,
    role,
    color,
    state: 'standing',
    carryingBall: null,
    pos: new globalThis.THREE.Vector3(0, 0, 0),
    vel: new globalThis.THREE.Vector3(0, 0, 0),
    facingAngle: 0,
    onCanopy: false,
    toolCooldown: 0,
    leafChannelTimer: 0,
    leafUltTimer: 0,
    leafUltMaxDuration: 0,
    leafUltSpeedMult: 1,
    activeReactivableWave: null,
  };
}

test('codec réseau : aller-retour binaire MP_PLAYER_INPUT', () => {
  const input = {
    type: 'MP_PLAYER_INPUT',
    _binMsgId: 42,
    peerId: 'p_alpha',
    round: 3,
    seq: 1205,
    team: 'enemy',
    role: 'C',
    oc: 1,
    actionTriggered: true,
    rev: ['G', 'D'],
    x: 12.5,
    y: 1.25,
    z: -8.75,
    vx: 3.5,
    vy: 0,
    vz: -2.5,
    facingAngle: 1.2,
    moveForward: 0.75,
    moveRight: -0.5,
    camYaw: -0.4,
  };
  const buf = encodeNetPacket(input);
  assert.ok(buf instanceof ArrayBuffer);
  const decoded = decodeNetPacket(buf);
  assert.equal(decoded.type, 'MP_PLAYER_INPUT');
  assert.equal(decoded._msgId, 'b_42');
  assert.equal(decoded.peerId, 'p_alpha');
  assert.equal(decoded.round, 3);
  assert.equal(decoded.seq, 1205);
  assert.equal(decoded.team, 'enemy');
  assert.equal(decoded.role, 'C');
  assert.equal(decoded.oc, 1);
  assert.equal(decoded.actionTriggered, true);
  assert.deepEqual(decoded.rev, ['G', 'D']);
  assert.ok(Math.abs(decoded.x - 12.5) < 1e-4);
  assert.ok(Math.abs(decoded.z + 8.75) < 1e-4);
  assert.ok(Math.abs(decoded.moveForward - 0.75) < 1e-4);
});

test('codec réseau : aller-retour binaire MP_WORLD_STATE', () => {
  const world = {
    type: 'MP_WORLD_STATE',
    _binMsgId: 99,
    _sender: 'host_1',
    mapId: 'rift',
    round: 2,
    seq: 777,
    allyPV: 3,
    allyPE: 15,
    enemyPV: 1,
    enemyPE: 12,
    roles: [{ id: 'p_alpha', r: 'D' }],
    players: [
      {
        id: 'ally_G',
        x: -10,
        y: 0,
        z: 5,
        vx: 1,
        vy: 0,
        vz: -1,
        a: 0.5,
        st: 'standing',
        c: 'blue',
        cb: 1,
        r1: 'enemy_C',
        lt: 1.25,
        ws: 0.5,
        fs: 3,
        oc: 0,
        su: true,
        uu: 1,
        ra: 0,
        re: 1,
        sa: 0,
        se: 1,
      },
    ],
    balls: [
      { id: 1, x: 2, y: 0.8, z: -3, vx: 4, vy: 1, vz: -2, st: 'thrown', c: 'red', oc: 1 },
    ],
  };

  const buf = encodeNetPacket(world);
  assert.ok(buf instanceof ArrayBuffer);
  const decoded = decodeNetPacket(buf);
  assert.equal(decoded.type, 'MP_WORLD_STATE');
  assert.equal(decoded._msgId, 'b_99');
  assert.equal(decoded.mapId, 'rift');
  assert.equal(decoded.round, 2);
  assert.equal(decoded.seq, 777);
  assert.equal(decoded.allyPV, 3);
  assert.equal(decoded.enemyPE, 12);
  assert.deepEqual(decoded.roles, [{ id: 'p_alpha', r: 'D' }]);
  assert.equal(decoded.players.length, 1);
  assert.equal(decoded.players[0].id, 'ally_G');
  assert.equal(decoded.players[0].cb, 1);
  assert.equal(decoded.players[0].su, true);
  assert.equal(decoded.players[0].uu, 1);
  assert.ok(Math.abs(decoded.players[0].lt - 1.25) < 1e-2);
  assert.equal(decoded.balls.length, 1);
  assert.equal(decoded.balls[0].st, 'thrown');
  assert.equal(decoded.balls[0].c, 'red');
  assert.equal(decoded.balls[0].oc, 1);
});

test('ultimates : serializeLateUltimates / applyLateUltimates', () => {
  players.length = 0;
  players.push(makePlayer('ally_G', 'ally', 'G', 'blue'));
  players.push(makePlayer('ally_C', 'ally', 'C', 'green'));
  players.push(makePlayer('ally_D', 'ally', 'D', 'red'));

  clearAllUltimates();
  const payload = {
    fireLasers: [
      {
        casterId: 'ally_D',
        evolved: true,
        ox: 1,
        oy: 1.2,
        oz: 2,
        aimAngle: 0.4,
        phase: 'firing',
        timer: 0.25,
        currentLen: 14,
        maxLen: 36,
        lingerTimer: 0.5,
        arcTime: 0.1,
        hitPlayers: ['enemy_G'],
      },
    ],
    leafWalls: [
      {
        casterId: 'ally_C',
        evolved: false,
        phase: 'grown',
        sprintTimer: 0,
        sprintMaxDuration: 1.6,
        growDelayTimer: 0,
        wallTimer: 5.5,
        wallMaxDuration: 8,
        growAnim: 0.9,
        nodes: [{ x: 0, y: 0, z: -2 }, { x: 0, y: 0, z: 2 }],
      },
    ],
    waterWaves: [
      {
        casterId: 'ally_G',
        onCanopy: false,
        evolved: true,
        aimAngle: 0,
        traveled: 6,
        maxRange: 28,
        finishedWave: false,
        pullWindowTimer: 1.2,
        pullTriggered: false,
        hitPlayerIds: ['enemy_C'],
        segments: [{ x: 0, y: 0.5, z: 6, dirX: 0, dirZ: 1, active: true }],
      },
    ],
  };

  applyLateUltimates(payload);
  assert.equal(activeFireLasers.length, 1);
  assert.equal(activeLeafWalls.length, 1);
  assert.equal(activeWaterWaves.length, 1);

  const reserialized = serializeLateUltimates();
  assert.equal(reserialized.fireLasers.length, 1);
  assert.equal(reserialized.fireLasers[0].casterId, 'ally_D');
  assert.equal(reserialized.fireLasers[0].phase, 'firing');
  assert.deepEqual(reserialized.fireLasers[0].hitPlayers, ['enemy_G']);
  assert.equal(reserialized.leafWalls.length, 1);
  assert.equal(reserialized.leafWalls[0].nodes.length, 2);
  assert.equal(reserialized.waterWaves.length, 1);
  assert.equal(reserialized.waterWaves[0].evolved, true);
  assert.deepEqual(reserialized.waterWaves[0].hitPlayerIds, ['enemy_C']);

  clearAllUltimates();
});

test('leaf ultimate : canalisation 1s, lancement, interruption et late-join', () => {
  players.length = 0;
  const caster = makePlayer('ally_C', 'ally', 'C', 'green');
  players.push(caster);
  clearAllUltimates();

  // 1. Spawn -> phase channeling, figée sur place, 0 nœud planté
  spawnLeafWallUltimate(caster, 0.25);
  assert.equal(activeLeafWalls.length, 1);
  assert.equal(activeLeafWalls[0].phase, 'channeling');
  assert.equal(caster.leafChannelTimer, 1.0);
  assert.equal(caster.leafUltTimer, 0);
  assert.equal(activeLeafWalls[0].nodes.length, 0);

  // 2. À mi-canalisation (0.5s) : toujours en channeling
  updateLeafWalls(0.5);
  assert.equal(activeLeafWalls[0].phase, 'channeling');
  assert.ok(Math.abs(caster.leafChannelTimer - 0.5) < 1e-4);
  assert.equal(activeLeafWalls[0].nodes.length, 0);

  // 3. Round-trip late-join pendant la canalisation
  const snap = serializeLateUltimates();
  assert.equal(snap.leafWalls[0].phase, 'channeling');
  assert.ok(Math.abs(snap.leafWalls[0].channelTimer - 0.5) < 1e-4);
  caster.leafChannelTimer = 0;
  applyLateUltimates(snap);
  assert.equal(activeLeafWalls.length, 1);
  assert.equal(activeLeafWalls[0].phase, 'channeling');
  assert.ok(Math.abs(caster.leafChannelTimer - 0.5) < 1e-4);

  // 4. Fin de canalisation -> passage en sprinting + 1er germe planté
  updateLeafWalls(0.6);
  assert.equal(activeLeafWalls[0].phase, 'sprinting');
  assert.equal(caster.leafChannelTimer, 0);
  assert.ok(caster.leafUltTimer > 0);
  assert.equal(activeLeafWalls[0].nodes.length, 1);

  // 5. Interruption si la joueuse est assise pendant la canalisation
  clearAllUltimates();
  caster.state = 'standing';
  caster.leafUltTimer = 0;
  spawnLeafWallUltimate(caster, 0);
  caster.state = 'sitting';
  updateLeafWalls(0.1);
  assert.equal(activeLeafWalls.length, 0);
  assert.equal(caster.leafChannelTimer, 0);

  clearAllUltimates();
});

test('tools & slide patches : serializeLateToolsAndPatches / applyLateToolsAndPatches', () => {
  state.vanillaMode = false;
  players.length = 0;
  const pG = makePlayer('ally_G', 'ally', 'G', 'blue');
  const pD = makePlayer('ally_D', 'ally', 'D', 'red');
  players.push(pG, pD);

  clearAllDeployedTools();
  clearAllSlidePatches();

  const deployed = deployPlayerTool(pD, 'wall', {
    x: 0,
    y: 0,
    z: 0,
    facingAngle: 0,
    onCanopy: false,
    fromNetwork: true,
  });
  assert.equal(deployed, true);
  spawnSlidePatch('ally_G', 'ally', 3, 0, 4, false);

  const snap = serializeLateToolsAndPatches();
  assert.equal(snap.tools.length, 1);
  assert.equal(snap.tools[0].toolKey, 'wall');
  assert.equal(snap.slides.length, 1);

  clearAllDeployedTools();
  clearAllSlidePatches();
  assert.equal(activeToolBeacons.length + activeToolWalls.length + activeToolPads.length, 0);
  assert.equal(activeSlidePatches.length, 0);

  applyLateToolsAndPatches(snap);
  assert.equal(activeToolWalls.length, 1);
  assert.equal(activeSlidePatches.length, 1);

  clearAllDeployedTools();
  clearAllSlidePatches();
});

test('cohérence DOM : chaque getElementById littéral dans game.js / src/**/*.js existe dans index.html', () => {
  const root = process.cwd();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const htmlIds = new Set([...html.matchAll(/\bid\s*=\s*["']([^"']+)["']/g)].map((m) => m[1]));

  // Exceptions dynamiques vérifiées (IDs créés par JS au runtime) :
  const VERIFIED_DYNAMIC_IDS = new Set([]);

  const jsFiles = [path.join(root, 'game.js')];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) jsFiles.push(full);
    }
  };
  walk(path.join(root, 'src'));

  const missing = [];
  for (const file of jsFiles) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/getElementById\(\s*["']([^"']+)["']\s*\)/g)) {
      const id = m[1];
      if (!htmlIds.has(id) && !VERIFIED_DYNAMIC_IDS.has(id)) {
        missing.push(`${path.relative(root, file)}: #${id}`);
      }
    }
  }

  assert.equal(
    missing.length,
    0,
    `IDs DOM introuvables dans index.html:\n${missing.join('\n')}`
  );
});
