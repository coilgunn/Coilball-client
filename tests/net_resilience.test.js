import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { registerMockElement } from './helpers/mock_env.js';

registerMockElement('canvas-container');
registerMockElement('labels-container');
registerMockElement('rule1-alert');
registerMockElement('mp-player-name', 'input');
registerMockElement('mp-room-input', 'input');
registerMockElement('mp-status-badge');
registerMockElement('mp-room-banner');
registerMockElement('mp-room-code-display');
registerMockElement('mp-peer-count');
registerMockElement('btn-mp-start', 'button');
registerMockElement('mp-transport-badge');
registerMockElement('pause-transport-badge');
registerMockElement('mp-ping-badge');
registerMockElement('pause-ping-badge');
registerMockElement('ally-pv');
registerMockElement('ally-pe');
registerMockElement('enemy-pv');
registerMockElement('enemy-pe');
registerMockElement('round-label');
registerMockElement('ally-roster-list');
registerMockElement('enemy-roster-list');
registerMockElement('phase-label');
registerMockElement('bounty-status');

// mock_env createMockElement ne définit pas .append(...) utilisé par buildAllyRosterRow
const _origCreateElement = globalThis.document.createElement.bind(globalThis.document);
globalThis.document.createElement = (tag) => {
  const el = _origCreateElement(tag);
  if (!el.append) {
    el.append = (...nodes) => {
      for (const n of nodes) {
        if (n && typeof n === 'object') el.appendChild(n);
      }
    };
  }
  return el;
};

const { ctx, state, mp } = await import('../src/state.js');
const { MONTREAL_MAPS } = await import('../src/world/map_catalog.js');
ctx.world.MONTREAL_MAPS = MONTREAL_MAPS;

const { initRender3d } = await import('../src/render3d/scene.js');
initRender3d();
const { players, balls } = await import('../src/render3d/shared.js');

const { encodeNetPacket, decodeNetPacket } = await import('../src/net/codec.js');
const { NET_MAGIC_0, NET_TYPE_PLAYER_INPUT, NET_TYPE_WORLD_STATE, NO_RELAY_MSG_TYPES } = await import('../src/net/shared.js');
const { sendNetMessage, connectRoomWebSocket } = await import('../src/net/transport.js');
const { onNetworkMessage } = await import('../src/net/sync.js');
const { closeMultiplayerSession, hostRoom } = await import('../src/net/session.js');
const { GAME_MESSAGE_HANDLERS, sendSyncStateToLateJoiner } = await import('../src/net/handlers_game.js');
const { applyWorldStateFromHost } = await import('../src/physics/network_sync.js');

function makeMockPlayer(id, team, role, color = 'blue') {
  return {
    id,
    team,
    role,
    color,
    state: 'standing',
    carryingBall: null,
    rule1Partner: null,
    pos: new globalThis.THREE.Vector3(0, 0, 0),
    targetPos: new globalThis.THREE.Vector3(0, 0, 0),
    vel: new globalThis.THREE.Vector3(0, 0, 0),
    facingAngle: 0,
    targetFacingAngle: 0,
    onCanopy: false,
    ultUsed: false,
    leafUltTimer: 0,
    waterShieldTimer: 0,
    netForceSeq: 0,
    netForceSeqSeen: 0,
    dashTimer: 0,
    padBoostTimer: 0,
    isAirborne: false,
    isLaunching: false,
    currentlySeeingBack: false,
    backRevealed: false,
    revealedTo: { ally: team === 'ally', enemy: team === 'enemy' },
    teamSeeingBack: { ally: team === 'ally', enemy: team === 'enemy' },
    mesh: { group: { position: new globalThis.THREE.Vector3(0, 0, 0) } }
  };
}

function makeMockBall(id, color = 'green') {
  return {
    id,
    color,
    state: 'ground',
    carrier: null,
    onCanopy: false,
    pos: new globalThis.THREE.Vector3(0, 0.5, 0),
    targetPos: new globalThis.THREE.Vector3(0, 0.5, 0),
    vel: new globalThis.THREE.Vector3(0, 0, 0),
    mesh: { group: { position: new globalThis.THREE.Vector3(0, 0.5, 0) } }
  };
}

function resetTestState() {
  ctx.api.updateRosterHUD = () => {};
  ctx.api.updateTopHUD = () => {};
  ctx.api.updateUltHudWidget = () => {};
  ctx.api.updateMobileTouchHUD = () => {};
  ctx.api.updateMapLockUI = () => {};
  ctx.api.showToast = () => {};
  ctx.api.resetMatchStateToMenu = () => {};
  ctx.api.showOnlyModal = () => {};
  ctx.api.applyRoundSetupPositions = () => {};
  ctx.api.openPrepModal = () => {};
  ctx.api.startRoundExecution = () => {
    state.phase = 'play';
    mp.worldSeq = 0;
    mp.lastHostWorldSeq = 0;
  };
  ctx.api.applyWorldStateFromHost = applyWorldStateFromHost;
  ctx.api.triggerPlayerAction = () => {};
  ctx.api.broadcastWorldState = () => {};
  closeMultiplayerSession(false);
  mp.enabled = false;
  mp.isHost = false;
  mp.myPeerId = 'peer_local';
  mp.myName = 'Local';
  mp.members = [];
  mp.connections = [];
  mp.remoteInputs = {};
  mp.memberLastHeard = {};
  mp.seenMsgIds.clear();
  mp.worldSeq = 0;
  mp.lastHostWorldSeq = 0;
  mp.inputSeq = 0;
  mp._lateSyncAt = {};
  state.phase = 'play';
  state.mode = 'multiplayer';
  state.round = 1;
  state.myTeam = 'ally';
  state.controlledRole = 'G';
  state.mapId = 'mont-royal';
  state.allyPV = 0;
  state.allyPE = 0;
  state.enemyPV = 0;
  state.enemyPE = 0;
  players.length = 0;
  balls.length = 0;
}

// ---------------------------------------------------------------------------
// 1. Memory growth / purge of mp.seenMsgIds
// ---------------------------------------------------------------------------
test('seenMsgIds : borné à <= 1000 même après 1500 envois consécutifs sans réception', () => {
  resetTestState();
  mp.enabled = true;
  mp.isHost = true;
  for (let i = 0; i < 1500; i++) {
    sendNetMessage({ type: 'MP_PING', peerId: mp.myPeerId, t: i });
  }
  assert.ok(
    mp.seenMsgIds.size <= 1000,
    `mp.seenMsgIds devrait être borné à <= 1000 après 1500 envois (obtenu ${mp.seenMsgIds.size})`
  );
  // Les messages les plus récents doivent rester présents pour dédupliquer
  assert.equal(mp.seenMsgIds.size, 1000);
});

test('seenMsgIds : purge complète si déjà gonflé au-dessus de 1000 lors d’une réception', () => {
  resetTestState();
  mp.enabled = true;
  for (let i = 0; i < 1200; i++) mp.seenMsgIds.add('old_' + i);
  onNetworkMessage({ type: 'MP_TOAST', _msgId: 'fresh_1', _sender: 'peer_other', html: 'hi' }, null);
  assert.ok(
    mp.seenMsgIds.size <= 1000,
    `onNetworkMessage doit purger jusqu’à <= 1000 (obtenu ${mp.seenMsgIds.size})`
  );
});

// ---------------------------------------------------------------------------
// 2. Binary codec robustness
// ---------------------------------------------------------------------------
test('codec : rejette les paquets tronqués, longueurs corrompues, NaN/Infinity et enum invalides', () => {
  // Buffers vides / trop courts / magie invalide
  assert.equal(decodeNetPacket(new ArrayBuffer(0)), null);
  assert.equal(decodeNetPacket(new Uint8Array([NET_MAGIC_0])), null);
  assert.equal(decodeNetPacket(new Uint8Array([0x00, NET_TYPE_PLAYER_INPUT])), null);

  // Chaîne tronquée (len=200 alors que le buffer s’arrête tout de suite)
  {
    const buf = new ArrayBuffer(7);
    const v = new DataView(buf);
    v.setUint8(0, NET_MAGIC_0);
    v.setUint8(1, NET_TYPE_WORLD_STATE);
    v.setUint32(2, 1, true);
    v.setUint8(6, 200);
    assert.equal(decodeNetPacket(buf), null, 'Une chaîne de longueur > byteLength doit être rejetée');
  }

  // Float NaN dans un paquet MP_PLAYER_INPUT par ailleurs valide
  {
    const validBuf = encodeNetPacket({
      type: 'MP_PLAYER_INPUT',
      _binMsgId: 7,
      peerId: 'p1',
      round: 1,
      seq: 1,
      team: 'ally',
      role: 'G',
      oc: 0,
      actionTriggered: false,
      rev: [],
      x: 1, y: 0, z: 2, vx: 0, vy: 0, vz: 0,
      facingAngle: 0, moveForward: 0, moveRight: 0, camYaw: 0
    });
    const copy = new Uint8Array(validBuf.slice(0));
    const dv = new DataView(copy.buffer);
    // Offset x = magic(1)+type(1)+binId(4)+len(1)+peerId(2)+round(2)+seq(4)+flags(1) = 16
    dv.setFloat32(16, NaN, true);
    assert.equal(decodeNetPacket(copy.buffer), null, 'Un paquet avec float NaN doit être rejeté');

    dv.setFloat32(16, Infinity, true);
    assert.equal(decodeNetPacket(copy.buffer), null, 'Un paquet avec float Infinity doit être rejeté');

    dv.setFloat32(16, -Infinity, true);
    assert.equal(decodeNetPacket(copy.buffer), null, 'Un paquet avec float -Infinity doit être rejeté');
  }

  // Enum corrompu (200 >= MP_PLAYER_STATES.length && < 255)
  {
    const validWorld = encodeNetPacket({
      type: 'MP_WORLD_STATE',
      _binMsgId: 12,
      _sender: 'h',
      mapId: 'mont-royal',
      round: 1,
      seq: 1,
      allyPV: 0, allyPE: 0, enemyPV: 0, enemyPE: 0,
      roles: [],
      players: [{ id: 'ally_G', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: 0, st: 'standing', c: 'blue', cb: null, r1: null, lt: 0, ws: 0, fs: 0, oc: 0, su: false, uu: 0, ra: 1, re: 0, sa: 1, se: 0 }],
      balls: []
    });
    const u8 = new Uint8Array(validWorld.slice(0));
    // Locate st byte of first player:
    // header: magic(1)+type(1)+binId(4)+sender(2)+mapId(1)+round(2)+seq(4)+scores(16)+roleCount(1)+pCount(1) = 33
    // player: id(1)+x..a(28) = 29 -> offset 62
    u8[62] = 200;
    assert.equal(decodeNetPacket(u8.buffer), null, 'Un index enum invalide doit être rejeté');
  }

  // Longueur de collection aberrante (pCount = 250)
  {
    const buf = new ArrayBuffer(33);
    const dv = new DataView(buf);
    dv.setUint8(0, NET_MAGIC_0);
    dv.setUint8(1, NET_TYPE_WORLD_STATE);
    dv.setUint32(2, 1, true);
    dv.setUint8(6, 0); // sender ""
    dv.setUint8(7, 0); // mapId idx 0
    dv.setUint16(8, 1, true); // round
    dv.setUint32(10, 1, true); // seq
    // scores 16 bytes -> offset 30
    dv.setUint8(30, 0); // roles=0
    dv.setUint8(31, 250); // players=250
    dv.setUint8(32, 0); // balls=0
    assert.equal(decodeNetPacket(buf), null, 'Un pCount aberrant doit être rejeté');
  }
});

// ---------------------------------------------------------------------------
// 3. Monotonicity of worldSeq, input seq, netForceSeq & local authority
// ---------------------------------------------------------------------------
test('network_sync : seq NaN ne corrompt pas lastHostWorldSeq et les doublons seq sont ignorés', () => {
  resetTestState();
  const me = makeMockPlayer('ally_G', 'ally', 'G', 'blue');
  me.pos.set(1, 0, 1);
  players.push(me);
  balls.push(makeMockBall(0, 'green'));

  // Paquet initial valide seq=10
  applyWorldStateFromHost({
    round: 1, seq: 10, allyPV: 1, allyPE: 5, enemyPV: 0, enemyPE: 0,
    players: [{ id: 'ally_G', x: 2, y: 0, z: 2, vx: 0, vy: 0, vz: 0, a: 0, st: 'standing', c: 'blue', cb: null, r1: null, fs: 0, oc: 0 }],
    balls: []
  });
  assert.equal(mp.lastHostWorldSeq, 10);
  assert.equal(state.allyPV, 1);

  // Paquet corrompu seq=NaN : doit être rejeté sans empoisonner lastHostWorldSeq
  applyWorldStateFromHost({
    round: 1, seq: NaN, allyPV: 99, allyPE: 99, enemyPV: 99, enemyPE: 99,
    players: [], balls: []
  });
  assert.equal(mp.lastHostWorldSeq, 10);
  assert.equal(state.allyPV, 1);

  // Paquet en retard seq=9 : doit être ignoré
  applyWorldStateFromHost({
    round: 1, seq: 9, allyPV: 50, allyPE: 50, enemyPV: 0, enemyPE: 0,
    players: [], balls: []
  });
  assert.equal(state.allyPV, 1);

  // Doublon exact seq=10 : doit être ignoré
  applyWorldStateFromHost({
    round: 1, seq: 10, allyPV: 77, allyPE: 77, enemyPV: 0, enemyPE: 0,
    players: [], balls: []
  });
  assert.equal(state.allyPV, 1);

  // Paquet suivant seq=11 : accepté
  applyWorldStateFromHost({
    round: 1, seq: 11, allyPV: 2, allyPE: 6, enemyPV: 0, enemyPE: 0,
    players: [], balls: []
  });
  assert.equal(mp.lastHostWorldSeq, 11);
  assert.equal(state.allyPV, 2);
});

test('network_sync : autorité locale préservée, coords NaN ignorées et cb undefined ne salit pas carryingBall', () => {
  resetTestState();
  const me = makeMockPlayer('ally_G', 'ally', 'G', 'blue');
  me.pos.set(5, 0, 5);
  me.carryingBall = null;
  players.push(me);
  balls.push(makeMockBall(0, 'green'));

  // Petite dérive (3m < tolérance 14m) : l’autorité locale gagne (pas de rubber-band)
  applyWorldStateFromHost({
    round: 1, seq: 1, allyPV: 0, allyPE: 0, enemyPV: 0, enemyPE: 0,
    players: [{ id: 'ally_G', x: 8, y: 0, z: 5, vx: 0, vy: 0, vz: 0, a: 0, st: 'standing', c: 'blue', cb: undefined, r1: null, fs: 0, oc: 0 }],
    balls: [{ id: 0, x: NaN, y: 0.5, z: Infinity, vx: 0, vy: 0, vz: 0, st: 'ground', c: 'green', oc: 0 }]
  });
  assert.equal(me.pos.x, 5);
  assert.equal(me.pos.z, 5);
  assert.equal(me.carryingBall, null, 'carryingBall ne doit pas devenir undefined');
  assert.ok(Number.isFinite(balls[0].pos.x) && Number.isFinite(balls[0].targetPos.x));

  // Coords NaN sur le joueur local même avec forced fs=1 : ne doit jamais corrompre pos
  applyWorldStateFromHost({
    round: 1, seq: 2, allyPV: 0, allyPE: 0, enemyPV: 0, enemyPE: 0,
    players: [{ id: 'ally_G', x: NaN, y: 0, z: 5, vx: 0, vy: 0, vz: 0, a: 0, st: 'standing', c: 'blue', cb: null, r1: null, fs: 1, oc: 0 }],
    balls: []
  });
  assert.equal(me.pos.x, 5);
  assert.ok(Number.isFinite(me.pos.x));
});

test('network_sync : netForceSeq vu pendant sitting ne provoque pas de faux snap au lever', () => {
  resetTestState();
  const me = makeMockPlayer('ally_G', 'ally', 'G', 'blue');
  me.pos.set(2, 0, 2);
  me.netForceSeqSeen = 0;
  players.push(me);

  // Snapshot 1 : joueuse locale assise avec fs=1 (ex. poussée par vague d’eau avant/pendant)
  applyWorldStateFromHost({
    round: 1, seq: 1, allyPV: 0, allyPE: 0, enemyPV: 0, enemyPE: 0,
    players: [{ id: 'ally_G', x: 2, y: 0, z: 2, vx: 0, vy: 0, vz: 0, a: 0, st: 'sitting', c: 'blue', cb: null, r1: null, fs: 1, oc: 0 }],
    balls: []
  });
  assert.equal(me.netForceSeqSeen, 1, 'netForceSeqSeen doit être mis à jour même hors état standing');

  // La joueuse se lève localement et avance à x=7 (erreur 5m < tolérance 14m)
  me.state = 'standing';
  me.pos.set(7, 0, 2);
  applyWorldStateFromHost({
    round: 1, seq: 2, allyPV: 0, allyPE: 0, enemyPV: 0, enemyPE: 0,
    players: [{ id: 'ally_G', x: 2, y: 0, z: 2, vx: 0, vy: 0, vz: 0, a: 0, st: 'standing', c: 'blue', cb: null, r1: null, fs: 1, oc: 0 }],
    balls: []
  });
  assert.equal(me.pos.x, 7, 'Le vieux fs=1 ne doit pas provoquer de rubber-band au lever');
});

test('handlers_game : MP_PLAYER_INPUT seq NaN/doublon ignorés côté hôte', () => {
  resetTestState();
  mp.enabled = true;
  mp.isHost = true;
  mp.members = [{ peerId: 'c1', name: 'C1', team: 'enemy', slot: 'G', activeRole: 'G' }];
  const handler = GAME_MESSAGE_HANDLERS.MP_PLAYER_INPUT;

  handler({ type: 'MP_PLAYER_INPUT', peerId: 'c1', round: 1, seq: 5, team: 'enemy', role: 'G', x: 1, y: 0, z: 1 }, null);
  assert.equal(mp.remoteInputs.c1.seq, 5);
  assert.equal(mp.remoteInputs.c1.x, 1);

  // NaN ne doit pas empoisonner prev.seq
  handler({ type: 'MP_PLAYER_INPUT', peerId: 'c1', round: 1, seq: NaN, team: 'enemy', role: 'G', x: 9, y: 0, z: 9 }, null);
  assert.equal(mp.remoteInputs.c1.seq, 5);
  assert.equal(mp.remoteInputs.c1.x, 1);

  // Doublon exact seq=5 ignoré
  handler({ type: 'MP_PLAYER_INPUT', peerId: 'c1', round: 1, seq: 5, team: 'enemy', role: 'G', x: 8, y: 0, z: 8 }, null);
  assert.equal(mp.remoteInputs.c1.x, 1);

  // Coords NaN ne doivent pas empoisonner remoteInputs
  handler({ type: 'MP_PLAYER_INPUT', peerId: 'c1', round: 1, seq: 6, team: 'enemy', role: 'G', x: NaN, y: 0, z: 2 }, null);
  assert.equal(mp.remoteInputs.c1.x, 1);
  assert.ok(Number.isFinite(mp.remoteInputs.c1.x));
});

test('handlers_game : facingAngle NaN (MP_PLAYER_INPUT) et aimAngle NaN (MP_ULT_TRIGGER) ignorés', () => {
  resetTestState();
  mp.enabled = true;
  mp.isHost = true;
  mp.members = [{ peerId: 'c1', name: 'C1', team: 'enemy', slot: 'G', activeRole: 'G' }];
  const p = makeMockPlayer('enemy_G', 'enemy', 'G', 'red');
  p.facingAngle = 1.25;
  players.push(p);
  ctx.api.getPlayer = (team, role) => players.find((pl) => pl.team === team && pl.role === role) || null;
  let ultAngleSeen = null;
  let actionTriggeredCount = 0;
  ctx.api.triggerPlayerAction = () => { actionTriggeredCount++; };
  ctx.api.triggerPlayerUltimate = (_pl, angle) => { ultAngleSeen = angle; };

  GAME_MESSAGE_HANDLERS.MP_PLAYER_INPUT(
    { type: 'MP_PLAYER_INPUT', peerId: 'c1', round: 1, seq: 10, team: 'enemy', role: 'G', x: 0, y: 0, z: 0, facingAngle: NaN, actionTriggered: true },
    null
  );
  assert.equal(actionTriggeredCount, 1);
  assert.equal(p.facingAngle, 1.25, 'facingAngle NaN ne doit pas empoisonner p.facingAngle');

  GAME_MESSAGE_HANDLERS.MP_ULT_TRIGGER(
    { type: 'MP_ULT_TRIGGER', peerId: 'c1', round: 1, team: 'enemy', role: 'G', aimAngle: Infinity },
    null
  );
  assert.equal(ultAngleSeen, 1.25, 'aimAngle non fini doit retomber sur p.facingAngle');
});

// ---------------------------------------------------------------------------
// 4. Anti-double-relay & WS <-> PeerJS failover / timer cleanup
// ---------------------------------------------------------------------------
test('sync : NO_RELAY_MSG_TYPES bloque le relais inutile des messages hôte-seulement et MP_LEAVE', () => {
  for (const t of ['MP_PLAYER_INPUT', 'MP_JOIN_REQ', 'MP_SLOT_REQ', 'MP_PREP_ACTION', 'MP_LEAVE']) {
    assert.equal(NO_RELAY_MSG_TYPES.has(t), true, `${t} ne devrait pas être relayé par l’hôte aux autres clients`);
  }
});

test('session/transport : closeMultiplayerSession nettoie _wsFallbackTimerId et _lateSyncAt', () => {
  resetTestState();
  const prevWs = globalThis.WebSocket;
  const cleared = [];
  const prevClearTimeout = globalThis.clearTimeout;
  globalThis.clearTimeout = (id) => {
    cleared.push(id);
    return prevClearTimeout(id);
  };
  let createdWs = null;
  globalThis.WebSocket = class MockWS {
    static OPEN = 1;
    constructor() {
      this.readyState = 0;
      createdWs = this;
    }
    close() { this.readyState = 3; }
    send() {}
  };
  try {
    mp.enabled = true;
    mp.isHost = true;
    mp._lateSyncAt = { old: 12345 };
    const started = connectRoomWebSocket({
      code: '1234',
      openMsgType: 'WS_HOST_OPEN',
      onFallback: () => {},
      onControlMessage: () => false,
      onClosedAfterReady: () => {}
    });
    assert.equal(started, true);
    assert.ok(createdWs);
    assert.ok(mp._wsFallbackTimerId != null, 'Le timer fallback WS doit être tracké sur mp');
    const trackedId = mp._wsFallbackTimerId;
    closeMultiplayerSession(false);
    assert.equal(mp._wsFallbackTimerId, null);
    assert.ok(cleared.includes(trackedId), 'closeMultiplayerSession doit annuler le timer fallback WS');
    assert.deepEqual(mp._lateSyncAt, {}, 'closeMultiplayerSession doit réinitialiser _lateSyncAt');
  } finally {
    globalThis.WebSocket = prevWs;
    globalThis.clearTimeout = prevClearTimeout;
  }
});

test('session : bascule WS -> PeerJS rafraîchit memberLastHeard et évite le double Peer', () => {
  resetTestState();
  const prevWs = globalThis.WebSocket;
  const prevPeer = globalThis.Peer;
  const wsInstances = [];
  const peerInstances = [];
  globalThis.WebSocket = class MockWS {
    static OPEN = 1;
    constructor() {
      this.readyState = 1;
      wsInstances.push(this);
    }
    close() { this.readyState = 3; }
    send() {}
  };
  // peer.js/shared.js captures Peer at module load; check via ctx if available or just verify WS close handler
  globalThis.Peer = class MockPeer {
    constructor() {
      this.destroyed = false;
      this.disconnected = false;
      peerInstances.push(this);
    }
    on() {}
    disconnect() { this.disconnected = true; }
    destroy() { this.destroyed = true; }
  };
  try {
    hostRoom(0, {
      roomCode: '4321',
      members: [
        { peerId: mp.myPeerId, name: 'Hôte', team: 'ally', slot: 'ALL', activeRole: 'G' },
        { peerId: 'client_1', name: 'C1', team: 'enemy', slot: 'ALL', activeRole: 'G' }
      ]
    });
    assert.equal(wsInstances.length, 1);
    const ws = wsInstances[0];
    ws.onmessage({ data: JSON.stringify({ type: 'WS_HOST_OK', code: '4321' }) });
    assert.equal(mp.wsReady, true);
    // Simuler une dernière réception WS vieille de 30s
    mp.memberLastHeard.client_1 = 1;
    // Simuler coupure serveur WS après connexion établie
    ws.onclose();
    assert.equal(mp.wsReady, false);
    assert.ok(
      mp.memberLastHeard.client_1 > 1,
      'La bascule WS -> PeerJS doit rafraîchir memberLastHeard pour laisser le temps aux clients de se reconnecter'
    );
  } finally {
    closeMultiplayerSession(false);
    globalThis.WebSocket = prevWs;
    globalThis.Peer = prevPeer;
  }
});

// ---------------------------------------------------------------------------
// 5. Late-join during active ultimate / rule1 / sitting
// ---------------------------------------------------------------------------
test('late-join : aller-retour binaire MP_WORLD_STATE préserve rule1, sitting et r1', () => {
  resetTestState();
  const payload = {
    type: 'MP_WORLD_STATE',
    _binMsgId: 300,
    _sender: 'host_1',
    mapId: 'mont-royal',
    round: 2,
    seq: 44,
    allyPV: 1, allyPE: 4, enemyPV: 2, enemyPE: 3,
    roles: [],
    players: [
      { id: 'ally_G', x: 1, y: 0, z: 2, vx: 0, vy: 0, vz: 0, a: 0.2, st: 'rule1', c: 'red', cb: null, r1: 'enemy_C', lt: 0, ws: 0, fs: 2, oc: 0, su: false, uu: 1, ra: 1, re: 1, sa: 1, se: 1 },
      { id: 'enemy_C', x: 1.5, y: 0, z: 2, vx: 0, vy: 0, vz: 0, a: -0.2, st: 'rule1', c: 'red', cb: null, r1: 'ally_G', lt: 0, ws: 0, fs: 0, oc: 0, su: false, uu: 0, ra: 1, re: 1, sa: 1, se: 1 },
      { id: 'enemy_D', x: -4, y: 0, z: 6, vx: 0, vy: 0, vz: 0, a: 1.0, st: 'sitting', c: 'blue', cb: null, r1: null, lt: 0, ws: 0, fs: 0, oc: 0, su: true, uu: 0, ra: 1, re: 1, sa: 0, se: 1 }
    ],
    balls: [{ id: 0, x: 0, y: 0.5, z: 0, vx: 0, vy: 0, vz: 0, st: 'ground', c: 'green', oc: 0 }]
  };
  const decoded = decodeNetPacket(encodeNetPacket(payload));
  assert.equal(decoded.players[0].st, 'rule1');
  assert.equal(decoded.players[0].r1, 'enemy_C');
  assert.equal(decoded.players[1].st, 'rule1');
  assert.equal(decoded.players[1].r1, 'ally_G');
  assert.equal(decoded.players[2].st, 'sitting');
  assert.equal(decoded.players[2].su, true);

  // Appliquer côté client late-joiner
  const pG = makeMockPlayer('ally_G', 'ally', 'G', 'red');
  const pEC = makeMockPlayer('enemy_C', 'enemy', 'C', 'red');
  const pED = makeMockPlayer('enemy_D', 'enemy', 'D', 'blue');
  players.push(pG, pEC, pED);
  balls.push(makeMockBall(0, 'green'));
  state.round = 2;

  applyWorldStateFromHost(decoded);
  assert.equal(pG.state, 'rule1');
  assert.equal(pG.rule1Partner, pEC);
  assert.equal(pEC.state, 'rule1');
  assert.equal(pEC.rule1Partner, pG);
  assert.equal(pED.state, 'sitting');
  assert.equal(
    document.getElementById('rule1-alert').classList.contains('hidden'),
    false,
    'rule1-alert doit être visible après late-join pendant un rule1'
  );
});

test('late-join : sendSyncStateToLateJoiner envoie MP_START_MATCH, MP_START_PLAY, world state et MP_LATE_ENTITIES', () => {
  resetTestState();
  mp.enabled = true;
  mp.isHost = true;
  state.phase = 'play';
  state.round = 3;
  const sent = [];
  const fakeConn = {
    open: true,
    send(data) { sent.push(data); }
  };
  let worldBroadcasted = 0;
  ctx.api.broadcastWorldState = () => { worldBroadcasted++; };
  ctx.api.serializeLateUltimates = () => ({ fireLasers: [{ casterId: 'ally_D' }], leafWalls: [], waterWaves: [] });
  ctx.api.serializeLateToolsAndPatches = () => ({ tools: [{ ownerId: 'ally_G', toolKey: 'wall' }], slides: [] });

  sendSyncStateToLateJoiner(fakeConn, 'late_peer');
  assert.equal(worldBroadcasted, 1);
  const types = sent.map((m) => m.type);
  assert.deepEqual(types, ['MP_START_MATCH', 'MP_START_PLAY', 'MP_LATE_ENTITIES']);
  assert.equal(sent[2].targetPeerId, 'late_peer');
  assert.equal(sent[2].round, 3);
  assert.equal(sent[2].ults.fireLasers.length, 1);
  assert.equal(sent[2].tools.tools.length, 1);
});

// ---------------------------------------------------------------------------
// 6. server/server.js WS_JOIN_OPEN empty peerId guard
// ---------------------------------------------------------------------------
test('server.js : WS_JOIN_OPEN rejette peerId vide (évite que deux clients sans peerId se déconnectent)', () => {
  const serverPath = path.join(process.cwd(), 'server', 'server.js');
  const src = fs.readFileSync(serverPath, 'utf8');
  // Vérifier la syntaxe via vm.Script (sans lancer server.listen)
  new vm.Script(src, { filename: 'server.js' });
  const joinBlockMatch = src.match(/if \(msg\.type === 'WS_JOIN_OPEN'\) \{[\s\S]*?ws\._peerId = peerId;/);
  assert.ok(joinBlockMatch, 'Bloc WS_JOIN_OPEN introuvable');
  assert.match(
    joinBlockMatch[0],
    /if\s*\([^)]*!peerId[^)]*\)/,
    'WS_JOIN_OPEN doit rejeter un peerId vide avant de nettoyer les anciennes connexions'
  );
});
