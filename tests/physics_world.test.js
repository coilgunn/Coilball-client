import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/mock_env.js';

const { FIELD, ctx, state } = await import('../src/state.js');
const {
  rayToCapsuleDistance2D,
  segmentIntersectsCircle2D,
  segmentIntersectsAABB2D,
} = await import('../src/world/geometry.js');
const { applyArenaMapData, CANOPY_SPEC } = await import('../src/world.js');
const { clampToField } = await import('../src/physics/collision.js');
const { stepCharacterVerticalPhysics } = await import('../src/physics/vertical.js');
const { triggerBoomerangReturn } = await import('../src/physics/dash.js');
const { activeToolWalls } = await import('../src/physics/shared.js');

// Scène factice pour les helpers de particules éventuellement invoqués
ctx.scene = new globalThis.THREE.Scene();

function makeMockPlayer(overrides = {}) {
  return {
    id: 'ally_G',
    team: 'ally',
    role: 'G',
    color: 'blue',
    state: 'standing',
    carryingBall: null,
    pos: new globalThis.THREE.Vector3(0, 0, 0),
    vel: new globalThis.THREE.Vector3(0, 0, 0),
    vy: 0,
    facingAngle: 0,
    onCanopy: false,
    isAirborne: false,
    airSource: null,
    isLaunching: false,
    launchVz: 0,
    launchBoostTimer: 0,
    jumpMomentumVx: 0,
    jumpMomentumVz: 0,
    dashTimer: 0,
    dashMaxDuration: 0,
    dashSpeed: 0,
    dashKind: null,
    dashIsSuper: false,
    dashBouncesLeft: 0,
    dashDirX: 0,
    dashDirZ: 1,
    boomerangOrigin: null,
    boomerangWindow: 0,
    onSlidePatch: false,
    iceSlideSpeed: 0,
    iceSlideDirX: 0,
    iceSlideDirZ: 0,
    slideGlideTimer: 0,
    slideGlideVx: 0,
    slideGlideVz: 0,
    slidePatchDist: 0,
    ...overrides,
  };
}

test('rayToCapsuleDistance2D : origine dedans, hit latéral et miss', () => {
  const cap = { ax: 0, az: -5, bx: 0, bz: 5 };
  const radius = 1.5;

  // Origine strictement à l'intérieur de la capsule -> Math.min(minHitDist, maxDist)
  const insideMin = rayToCapsuleDistance2D({ ox: 0.5, oz: 0, dirX: 1, dirZ: 0 }, cap, radius, 20, 0.15);
  assert.equal(insideMin, 0.15);

  const insideClamped = rayToCapsuleDistance2D({ ox: 0, oz: 0, dirX: 1, dirZ: 0 }, cap, radius, 0.08, 0.15);
  assert.equal(insideClamped, 0.08);

  // Hit latéral depuis x = -10 vers +X : la face gauche de la capsule est à x = -1.5, distance = 8.5
  const hitLat = rayToCapsuleDistance2D({ ox: -10, oz: 0, dirX: 1, dirZ: 0 }, cap, radius, 30, 0.15);
  assert.ok(Math.abs(hitLat - 8.5) < 1e-6, `distance attendue 8.5, reçu ${hitLat}`);

  // Miss parallèle au-dessus de la capsule
  const miss = rayToCapsuleDistance2D({ ox: -10, oz: 12, dirX: 1, dirZ: 0 }, cap, radius, 25, 0.15);
  assert.equal(miss, 25);
});

test('segmentIntersectsCircle2D : intersection, miss et origine à l’intérieur', () => {
  const hitT = segmentIntersectsCircle2D({ ax: -10, az: 0, bx: 10, bz: 0 }, 0, 0, 2);
  assert.ok(hitT > 0.45 && hitT < 0.55, `t attendu ~0.5, reçu ${hitT}`);

  const missT = segmentIntersectsCircle2D({ ax: -10, az: 5, bx: 10, bz: 5 }, 0, 0, 2);
  assert.equal(missT, -1);

  const insideStartT = segmentIntersectsCircle2D({ ax: 0, az: 0, bx: 10, bz: 0 }, 0, 0, 2);
  assert.equal(insideStartT, -1);
});

test('segmentIntersectsAABB2D : intersection, miss et origine à l’intérieur', () => {
  const hitT = segmentIntersectsAABB2D({ ax: -10, az: 0, bx: 10, bz: 0 }, -2, 2, -2, 2);
  assert.ok(hitT > 0.45 && hitT < 0.55, `t attendu ~0.5, reçu ${hitT}`);

  const missT = segmentIntersectsAABB2D({ ax: -10, az: 6, bx: 10, bz: 6 }, -2, 2, -2, 2);
  assert.equal(missT, -1);

  const insideStartT = segmentIntersectsAABB2D({ ax: 0, az: 0, bx: 10, bz: 0 }, -2, 2, -2, 2);
  assert.equal(insideStartT, -1);
});

test('clampToField : re-clamp arène et séparation verticale canopée/sol', () => {
  state.mapId = 'classic';
  applyArenaMapData('classic');
  activeToolWalls.length = 0;

  const r = 0.72;
  const maxX = FIELD.width / 2 - r;
  const maxZ = FIELD.depth / 2 - r;

  // Re-clamp hors des limites extérieures de l'arène
  const outPos = new globalThis.THREE.Vector3(FIELD.width * 2, 0, -FIELD.depth * 2);
  clampToField(outPos, r, null, { onCanopy: false, isAirborne: false });
  assert.ok(Math.abs(outPos.x - maxX) < 1e-6);
  assert.ok(Math.abs(outPos.z + maxZ) < 1e-6);

  // Mur d'outil placé au sol (cy = 0) : bloque au sol mais ne bloque PAS sur la canopée
  activeToolWalls.push({
    ownerId: 'enemy_D',
    ax: -5,
    az: 0,
    bx: 5,
    bz: 0,
    cy: 0,
    thickness: 0.5,
    onCanopy: false,
  });

  const groundPos = new globalThis.THREE.Vector3(0, 0, 0.1);
  clampToField(groundPos, r, null, { onCanopy: false, isAirborne: false });
  assert.ok(Math.abs(groundPos.z) >= 0.5 + r - 1e-4, `le mur sol doit repousser groundPos.z, reçu ${groundPos.z}`);

  // Sur la canopée (si la carte classic a une canopée) : le mur sol ne repousse pas
  assert.equal(CANOPY_SPEC.hasCanopy, true);
  const deckY = CANOPY_SPEC.deckY;
  const canopyPos = new globalThis.THREE.Vector3(0, deckY, 0.1);
  clampToField(canopyPos, r, null, { onCanopy: true, isAirborne: false });
  assert.ok(Math.abs(canopyPos.z - 0.1) < 1e-4, `le mur sol ne doit pas repousser canopyPos.z, reçu ${canopyPos.z}`);

  activeToolWalls.length = 0;
});

test('stepCharacterVerticalPhysics : anti-tunneling sous-pas contre un mur fin', () => {
  state.mapId = 'classic';
  applyArenaMapData('classic');
  activeToolWalls.length = 0;

  // Mur fin perpendiculaire à l'axe X à x = 0
  activeToolWalls.push({
    ownerId: 'enemy_D',
    ax: 0,
    az: -8,
    bx: 0,
    bz: 8,
    cy: 0,
    thickness: 0.36,
    onCanopy: false,
  });

  // Grand déplacement horizontal en une seule frame (40 * 0.1 = 4.0m) -> déclenche plusieurs sous-pas
  const p = makeMockPlayer({ pos: new globalThis.THREE.Vector3(-2.0, 0, 0) });
  stepCharacterVerticalPhysics(p, 40, 0, 0.1, false);
  assert.ok(p.pos.x < 0, `la joueuse ne doit pas traverser le mur à x=0 (reçu x=${p.pos.x})`);
  assert.ok(p.pos.x <= -(0.36 + 0.72) + 1e-3, `x attendu <= -1.08, reçu ${p.pos.x}`);

  activeToolWalls.length = 0;
});

test('triggerBoomerangReturn : plafond de vitesse et durée minimale', () => {
  // Cas 1 : grande distance (40m) -> returnDur = 40/65, vitesse plafonnée à 65 m/s
  const farPlayer = makeMockPlayer({
    pos: new globalThis.THREE.Vector3(40, 0, 0),
    boomerangOrigin: { x: 0, y: 0, z: 0, onCanopy: false },
    boomerangWindow: 1.5,
  });
  const okFar = triggerBoomerangReturn(farPlayer);
  assert.equal(okFar, true);
  assert.equal(farPlayer.dashKind, 'boomerang_return');
  assert.ok(farPlayer.dashSpeed <= 65 + 1e-6, `vitesse boomerang trop élevée: ${farPlayer.dashSpeed}`);
  assert.ok(Math.abs(farPlayer.dashSpeed - 65) < 1e-6);
  assert.ok(Math.abs(farPlayer.dashTimer - 40 / 65) < 1e-6);
  assert.equal(farPlayer.boomerangOrigin, null);
  assert.equal(farPlayer.boomerangWindow, 0);

  // Cas 2 : courte distance (5m) -> durée plancher 0.2s, vitesse = 25 m/s (< 65)
  const nearPlayer = makeMockPlayer({
    pos: new globalThis.THREE.Vector3(5, 0, 0),
    boomerangOrigin: { x: 0, y: 0, z: 0, onCanopy: false },
    boomerangWindow: 1.0,
  });
  const okNear = triggerBoomerangReturn(nearPlayer);
  assert.equal(okNear, true);
  assert.ok(Math.abs(nearPlayer.dashTimer - 0.2) < 1e-6);
  assert.ok(Math.abs(nearPlayer.dashSpeed - 25) < 1e-6);
  assert.ok(nearPlayer.dashSpeed <= 65);
});
