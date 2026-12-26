import test from 'node:test';
import assert from 'node:assert/strict';
import { registerMockElement } from './helpers/mock_env.js';

registerMockElement('rule1-alert');
registerMockElement('tutorial-sequence-hud');
registerMockElement('tut-overhead-objective');
registerMockElement('tut-obj-kicker');
registerMockElement('tut-obj-main');
registerMockElement('tut-step-title');
registerMockElement('tut-step-desc');
registerMockElement('tut-checklist');
registerMockElement('ally-roster-list');
registerMockElement('enemy-roster-list');
registerMockElement('ally-pv');
registerMockElement('ally-pe');
registerMockElement('enemy-pv');
registerMockElement('enemy-pe');
registerMockElement('round-label');
registerMockElement('phase-label');
registerMockElement('bounty-status');
registerMockElement('mobile-role-bar');
registerMockElement('mob-role-G');
registerMockElement('mob-role-C');
registerMockElement('mob-role-D');

const { TUTORIAL_STEPS, FIELD, ctx, state } = await import('../src/state.js');
const {
  applyArenaMapData,
  TUTORIAL_RECON_STREAM,
  isTutorialReconStreamActive
} = await import('../src/world.js');
const { clampToField } = await import('../src/physics/collision.js');
const { resolveContact } = await import('../src/physics/contact.js');
const {
  initNav,
  rebuildNavGrid,
  markNavDynamicDirty,
  computeMobaPath,
  hasGridLOS
} = await import('../src/nav.js');
const { isDynamicPointBlocked } = await import('../src/nav/walkability.js');
const { getNextTutorialObjectiveItem } = await import('../src/modes/tutorial_defs.js');
const { modesState } = await import('../src/modes/shared.js');

initNav();
ctx.api.showToast = () => {};
modesState.tutorialBeaconGroup = new globalThis.THREE.Group();
modesState.tutorialStreamGroup = new globalThis.THREE.Group();

function makeMockPlayer(team, role, color, x, z, overrides = {}) {
  return {
    id: `${team}_${role}`,
    team,
    role,
    color,
    state: 'standing',
    rule1Partner: null,
    carryingBall: null,
    tutorialHidden: false,
    pos: new globalThis.THREE.Vector3(x, 0, z),
    targetPos: new globalThis.THREE.Vector3(x, 0, z),
    vel: new globalThis.THREE.Vector3(0, 0, 0),
    vy: 0,
    facingAngle: team === 'ally' ? Math.PI / 2 : -Math.PI / 2,
    onCanopy: false,
    isAirborne: false,
    airSource: null,
    isLaunching: false,
    launchBoostTimer: 0,
    dashTimer: 0,
    leafUltTimer: 0,
    waterShieldTimer: 0,
    backRevealed: team === 'ally',
    currentlySeeingBack: team === 'ally',
    revealedTo: { ally: team === 'ally', enemy: team === 'enemy' },
    mesh: { root: { visible: true }, backDisc: { visible: false } },
    ...overrides
  };
}

test('ruisseau tutoriel : actif uniquement en mode=tutorial, mapId=tutorial, étape 4', () => {
  state.mode = 'tutorial';
  state.mapId = 'tutorial';
  state.tutorialStep = TUTORIAL_STEPS.TRIANGLE;
  assert.equal(isTutorialReconStreamActive(), true);

  state.tutorialStep = TUTORIAL_STEPS.PASS;
  assert.equal(isTutorialReconStreamActive(), false);

  state.tutorialStep = TUTORIAL_STEPS.RULE1;
  assert.equal(isTutorialReconStreamActive(), false);

  state.tutorialStep = TUTORIAL_STEPS.TRIANGLE;
  state.mode = 'practice';
  assert.equal(isTutorialReconStreamActive(), false);

  state.mode = 'tutorial';
  state.mapId = 'classic';
  assert.equal(isTutorialReconStreamActive(), false);
});

test('ruisseau tutoriel : clampToField et navigation A* bloquent la face avant et ouvrent le dos', () => {
  state.mode = 'tutorial';
  state.mapId = 'tutorial';
  state.tutorialStep = TUTORIAL_STEPS.TRIANGLE;
  applyArenaMapData('tutorial');
  rebuildNavGrid();
  markNavDynamicDirty();

  assert.equal(FIELD.width, 120);
  // Point juste devant la barrière ouest (x = 6.6, radius = 1.35)
  const frontPos = new globalThis.THREE.Vector3(6.2, 0, -28);
  clampToField(frontPos, 0.72, null, { onCanopy: false, isAirborne: false });
  assert.ok(
    frontPos.x <= 6.6 - TUTORIAL_RECON_STREAM.radius - 0.72 + 1e-3,
    `le ruisseau doit repousser vers l'ouest, reçu x=${frontPos.x}`
  );

  // Entrée par le dos (+X) : aucune obstruction entre (19, -28) et (12, -28)
  const backEntry = new globalThis.THREE.Vector3(19, 0, -28);
  clampToField(backEntry, 0.72, null, { onCanopy: false, isAirborne: false });
  assert.ok(Math.abs(backEntry.x - 19) < 1e-4);
  assert.ok(Math.abs(backEntry.z - -28) < 1e-4);

  // Navigation dynamique : bloquée en ligne droite de face, contournement A* calculé
  assert.equal(isDynamicPointBlocked(6.6, -28), true);
  assert.equal(hasGridLOS(-10, -28, 12, -28), false);
  const path = computeMobaPath(-10, -28, 12, -28);
  assert.ok(Array.isArray(path) && path.length >= 2, 'A* doit trouver un contournement autour du ruisseau');
  const maxXAlongPath = Math.max(...path.map((wp) => wp.x));
  assert.ok(maxXAlongPath >= 16, `le contournement doit passer derrière (+X), maxX=${maxXAlongPath}`);

  // Hors étape 4 (étape 5) : le ruisseau n'est plus actif et la LOS est libre
  state.tutorialStep = TUTORIAL_STEPS.RULE1;
  markNavDynamicDirty();
  assert.equal(isDynamicPointBlocked(6.6, -28), false);
  assert.equal(hasGridLOS(-10, -28, 12, -28), true);
});

test('étape 4 (recon puis tag) : resolveContact refuse le tag avant d’avoir vu le dos', () => {
  state.mode = 'tutorial';
  state.phase = 'play';
  state.mapId = 'tutorial';
  state.tutorialStep = TUTORIAL_STEPS.TRIANGLE;
  state.tutorialChecklist = {};
  state.tutorialIntroVisible = false;

  const allyG = makeMockPlayer('ally', 'G', 'red', 11.2, -28);
  const enemyD = makeMockPlayer('enemy', 'D', 'green', 12, -28);

  resolveContact(allyG, enemyD);
  assert.equal(enemyD.state, 'standing', 'Adv D ne doit pas être taggée sans dos vu');
  assert.equal(enemyD.backRevealed, false, 'backRevealed doit rester false après blocage');
  assert.ok(
    Math.hypot(allyG.pos.x - enemyD.pos.x, allyG.pos.z - enemyD.pos.z) >= 2.1,
    'allyG doit être repoussée loin d’Adv D'
  );

  // Une fois le dos vu, l'interception est autorisée
  enemyD.backRevealed = true;
  allyG.pos.set(12.5, 0, -28);
  resolveContact(allyG, enemyD);
  assert.equal(enemyD.state, 'sitting', 'Adv D doit être interceptée après recon');
  assert.equal(state.tutorialChecklist.intercepted, true);
});

test('étape 5 (Règle 1) : blocage, mauvaise couleur guidée et résolution par la bonne couleur', () => {
  state.mode = 'tutorial';
  state.phase = 'play';
  state.mapId = 'tutorial';
  state.tutorialStep = TUTORIAL_STEPS.RULE1;
  state.tutorialChecklist = {};
  state.tutorialRule1Hint = null;
  state.tutorialIntroVisible = false;
  state.controlledRole = 'G';
  state.enemyPE = 0;
  state.roundEnemyKills = 0;
  state.allyPE = 0;
  state.roundAllyKills = 0;
  ctx.scene = new globalThis.THREE.Scene();

  const allyG = makeMockPlayer('ally', 'G', 'red', -4.5, -28);
  const allyC = makeMockPlayer('ally', 'C', 'blue', -12, -16);
  const allyD = makeMockPlayer('ally', 'D', 'green', -5, -28);
  const enemyC = makeMockPlayer('enemy', 'C', 'red', -4, -28, { backRevealed: true });

  // 1) Même couleur (🔥 G vs 🔥 Adv C) => Règle 1
  resolveContact(allyG, enemyC);
  assert.equal(allyG.state, 'rule1');
  assert.equal(enemyC.state, 'rule1');
  assert.equal(state.tutorialChecklist.rule1Locked, true);

  // 2) Joueur reste sur G (bloquée) => warning explicite
  const lockedObj = getNextTutorialObjectiveItem();
  assert.equal(lockedObj.warn, true);
  assert.match(lockedObj.stepTitle, /BLOQUÉE/i);

  // 3) Joueur essaie D (mauvaise couleur 🌿) => warning même si rule1Switched avait été vrai
  state.controlledRole = 'D';
  state.tutorialChecklist.rule1Switched = true;
  const wrongRoleObj = getNextTutorialObjectiveItem();
  assert.equal(wrongRoleObj.warn, true);
  assert.match(wrongRoleObj.stepTitle, /MAUVAISE COULEUR/i);

  // 4) Contact mauvaise couleur (🌿 D vs 🔥 Adv C) => D s'assoit, G & Adv C restent bloquées, pas de PO ennemi
  resolveContact(allyD, enemyC);
  assert.equal(allyD.state, 'sitting');
  assert.equal(allyG.state, 'rule1');
  assert.equal(enemyC.state, 'rule1');
  assert.equal(state.enemyPE, 0);
  assert.equal(state.tutorialRule1Hint, 'wrong_contact');

  // 5) Bonne couleur (💧 C vs 🔥 Adv C) => Adv C s'assoit, G libérée, hint nettoyé
  state.controlledRole = 'C';
  resolveContact(allyC, enemyC);
  assert.equal(enemyC.state, 'sitting');
  assert.equal(allyG.state, 'standing');
  assert.equal(state.tutorialRule1Hint, null);
  assert.equal(state.tutorialChecklist.rule1Broken, true);
});
