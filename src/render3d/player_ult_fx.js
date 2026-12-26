import { THREE, renderState } from './shared.js';

const _particlePos = new THREE.Vector3();

export function buildUltimateFxMeshes(bodyGroup, regStealthMat) {
  // 1. FX Ultimate Feuille : cyclone double-hélice de 10 pétales + 2 anneaux de vent inclinés
  const leafFxGroup = new THREE.Group();
  leafFxGroup.visible = false;
  const leafMatA = regStealthMat(new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide, transparent: true, opacity: 0.94, depthWrite: false }));
  const leafMatB = regStealthMat(new THREE.MeshBasicMaterial({ color: 0xa3e635, side: THREE.DoubleSide, transparent: true, opacity: 0.90, depthWrite: false }));
  const leafMatC = regStealthMat(new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false }));
  const leafRingMat = regStealthMat(new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.62, depthWrite: false }));
  const leafGeo = new THREE.OctahedronGeometry(0.15, 0);
  const leafPetals = [];
  for (let i = 0; i < 10; i++) {
    const mat = i % 5 === 0 ? leafMatC : i % 2 === 0 ? leafMatA : leafMatB;
    const petal = new THREE.Mesh(leafGeo, mat);
    petal.scale.set(0.45, 1.45, 0.16);
    leafFxGroup.add(petal);
    leafPetals.push({ mesh: petal, phase: (i / 10) * Math.PI * 2, helix: i % 2 });
  }
  const leafRings = [0, 1].map((idx) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0 + idx * 0.22, 0.036, 6, 28), leafRingMat);
    ring.rotation.x = Math.PI / 2 + (idx === 0 ? 0.18 : -0.18);
    leafFxGroup.add(ring);
    return { mesh: ring, phase: idx * Math.PI };
  });
  // Branche vivante de surf façon Taliyah (écorce cel-shaded + liane + pousses)
  const leafBranchGroup = new THREE.Group();
  const barkMat = regStealthMat(new THREE.MeshToonMaterial({ color: 0x78350f, gradientMap: renderState.animeGradientMap }));
  const barkOutlineMat = regStealthMat(new THREE.MeshBasicMaterial({ color: 0x1c1917, side: THREE.BackSide }));
  const vineMat = regStealthMat(new THREE.MeshToonMaterial({ color: 0x16a34a, gradientMap: renderState.animeGradientMap }));
  const deckGeo = new THREE.CylinderGeometry(0.14, 0.22, 1.55, 8);
  deckGeo.rotateX(Math.PI / 2);
  const deck = new THREE.Mesh(deckGeo, barkMat);
  deck.position.set(0, 0.20, 0.02);
  deck.scale.set(1.35, 0.62, 1.0);
  const deckOut = new THREE.Mesh(deckGeo, barkOutlineMat);
  deckOut.scale.setScalar(1.07);
  deck.add(deckOut);
  leafBranchGroup.add(deck);

  const prowGeo = new THREE.CylinderGeometry(0.05, 0.14, 0.72, 7);
  prowGeo.rotateX(Math.PI / 2);
  const prow = new THREE.Mesh(prowGeo, barkMat);
  prow.position.set(0, 0.36, 0.96);
  prow.rotation.x = -0.44;
  prow.scale.set(1.18, 0.68, 1.0);
  const prowOut = new THREE.Mesh(prowGeo, barkOutlineMat);
  prowOut.scale.setScalar(1.07);
  prow.add(prowOut);
  leafBranchGroup.add(prow);

  const tailGeo = new THREE.CylinderGeometry(0.18, 0.08, 0.75, 7);
  tailGeo.rotateX(Math.PI / 2);
  const tail = new THREE.Mesh(tailGeo, barkMat);
  tail.position.set(0, 0.11, -0.88);
  tail.rotation.x = 0.22;
  tail.scale.set(1.25, 0.62, 1.0);
  leafBranchGroup.add(tail);

  const vineStripGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.45, 6);
  vineStripGeo.rotateX(Math.PI / 2);
  const vineStrip = new THREE.Mesh(vineStripGeo, vineMat);
  vineStrip.position.set(0.16, 0.24, 0.08);
  vineStrip.rotation.y = 0.10;
  leafBranchGroup.add(vineStrip);

  const tuftCoords = [
    [-0.20, 0.28, 0.72, 0.45],
    [0.20, 0.29, 0.68, -0.45],
    [-0.24, 0.18, -0.62, 0.75],
    [0.24, 0.18, -0.58, -0.75]
  ];
  for (let i = 0; i < tuftCoords.length; i++) {
    const [tx, ty, tz, rz] = tuftCoords[i];
    const tuft = new THREE.Mesh(leafGeo, i % 2 === 0 ? leafMatA : leafMatB);
    tuft.position.set(tx, ty, tz);
    tuft.scale.set(0.55, 1.35, 0.22);
    tuft.rotation.set(0.65, 0, rz);
    leafBranchGroup.add(tuft);
  }
  leafFxGroup.add(leafBranchGroup);
  bodyGroup.add(leafFxGroup);

  // 2. FX Ultimate Eau : 3 rubans de waterbending tourbillonnants + 6 gouttelettes
  const waterBendFxGroup = new THREE.Group();
  waterBendFxGroup.visible = false;
  const waterArcMatA = regStealthMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, depthWrite: false }));
  const waterArcMatB = regStealthMat(new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.92, depthWrite: false }));
  const waterArcMatC = regStealthMat(new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.72, depthWrite: false }));
  const waterRibbonA = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.082, 8, 30, Math.PI * 1.5), waterArcMatA);
  waterRibbonA.position.y = 1.42;
  waterRibbonA.rotation.x = Math.PI * 0.34;
  waterBendFxGroup.add(waterRibbonA);
  const waterRibbonB = new THREE.Mesh(new THREE.TorusGeometry(0.94, 0.058, 8, 26, Math.PI * 1.35), waterArcMatB);
  waterRibbonB.position.y = 1.62;
  waterRibbonB.rotation.x = -Math.PI * 0.30;
  waterBendFxGroup.add(waterRibbonB);
  const waterRibbonC = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.064, 8, 32, Math.PI * 1.65), waterArcMatC);
  waterRibbonC.position.y = 1.15;
  waterRibbonC.rotation.x = Math.PI * 0.46;
  waterBendFxGroup.add(waterRibbonC);
  const waterDropGeo = new THREE.SphereGeometry(0.095, 8, 8);
  const waterDrops = [];
  for (let i = 0; i < 6; i++) {
    const drop = new THREE.Mesh(waterDropGeo, i % 2 === 0 ? waterArcMatB : waterArcMatA);
    waterBendFxGroup.add(drop);
    waterDrops.push({ mesh: drop, phase: (i / 6) * Math.PI * 2 });
  }
  bodyGroup.add(waterBendFxGroup);

  // 3. FX Ultimate Feu : sphère Kaméhameha + 2 anneaux d'énergie + 4 étincelles
  const fireKameFxGroup = new THREE.Group();
  fireKameFxGroup.visible = false;
  const kameCoreMat = regStealthMat(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.98, depthWrite: false }));
  const kameAuraMat = regStealthMat(new THREE.MeshBasicMaterial({ color: 0xff6b00, transparent: true, opacity: 0.72, depthWrite: false }));
  const kameRingMat = regStealthMat(new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.92, depthWrite: false }));
  fireKameFxGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), kameCoreMat));
  fireKameFxGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 14), kameAuraMat));
  const kameRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.04, 8, 24), kameRingMat);
  const kameRingB = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.026, 6, 24), kameAuraMat);
  fireKameFxGroup.add(kameRing, kameRingB);
  const kameSparkGeo = new THREE.OctahedronGeometry(0.075, 0);
  const kameSparks = [];
  for (let i = 0; i < 4; i++) {
    const spark = new THREE.Mesh(kameSparkGeo, i % 2 === 0 ? kameCoreMat : kameRingMat);
    fireKameFxGroup.add(spark);
    kameSparks.push({ mesh: spark, phase: (i / 4) * Math.PI * 2 });
  }
  bodyGroup.add(fireKameFxGroup);

  return {
    leafFxGroup,
    leafBranchGroup,
    leafPetals,
    leafRings,
    waterBendFxGroup,
    waterRibbonA,
    waterRibbonB,
    waterRibbonC,
    waterDrops,
    fireKameFxGroup,
    kameRing,
    kameRingB,
    kameSparks,
    kameAuraMat
  };
}

function updateLeafFx(p, nowSec, emitParticles) {
  const mesh = p.mesh;
  if (!mesh.leafFxGroup) return;
  const isChannel = (p.leafChannelTimer || 0) > 0 && p.state === 'standing' && !p.carryingBall;
  const isSurf = p.leafUltTimer > 0 && p.state === 'standing' && !p.carryingBall;
  const active = isChannel || isSurf;
  mesh.leafFxGroup.visible = active;
  if (!active) return;

  if (isChannel) {
    const prog = Math.min(1, Math.max(0, 1 - (p.leafChannelTimer || 0) / 1.0));
    const speed = 6.0 + prog * 10.0;
    for (let i = 0; i < mesh.leafPetals.length; i++) {
      const lp = mesh.leafPetals[i];
      const dir = lp.helix === 0 ? 1 : -1;
      const ang = nowSec * speed * dir + lp.phase;
      const h = 0.14 + ((nowSec * (1.2 + prog * 1.4) + i * 0.19) % (1.2 + prog * 1.05));
      const r = (1.55 - prog * 0.83) + Math.sin(ang * 2) * 0.12;
      lp.mesh.position.set(Math.cos(ang) * r, h, Math.sin(ang) * r);
      lp.mesh.rotation.set(nowSec * 5.6 * dir, ang, nowSec * 4.2);
    }
    for (let i = 0; i < mesh.leafRings.length; i++) {
      const lr = mesh.leafRings[i];
      const t = (nowSec * (1.6 + prog * 1.8) + lr.phase * 0.25) % 1.0;
      lr.mesh.position.y = 0.10 + t * (0.65 + prog * 1.15);
      const s = 1.25 - prog * 0.32 - t * 0.22;
      lr.mesh.scale.set(s, s, 1);
    }
    if (mesh.leafBranchGroup) {
      const erupt = prog < 0.2 ? (prog / 0.2) * 0.12 : 0.12 + Math.pow((prog - 0.2) / 0.8, 0.72) * 0.88;
      mesh.leafBranchGroup.scale.set(0.55 + erupt * 0.45, Math.max(0.08, erupt), 0.35 + erupt * 0.65);
      mesh.leafBranchGroup.position.y = -0.34 * (1 - erupt) + Math.sin(nowSec * 58) * 0.022 * (1 - prog * 0.4);
      mesh.leafBranchGroup.rotation.x = 0.32 * (1 - erupt);
      mesh.leafBranchGroup.rotation.z = Math.sin(nowSec * 44) * 0.06 * (1 - prog * 0.4);
    }
    if (emitParticles && Math.random() < 0.75) {
      _particlePos.set(
        p.pos.x + (Math.random() - 0.5) * 1.4,
        p.pos.y + 0.08 + Math.random() * 0.32,
        p.pos.z + (Math.random() - 0.5) * 1.4
      );
      const col = Math.random() < 0.38 ? 0x92400e : Math.random() < 0.7 ? 0x4ade80 : 0xfacc15;
      emitParticles(_particlePos, col, 1);
    }
    return;
  }

  for (let i = 0; i < mesh.leafPetals.length; i++) {
    const lp = mesh.leafPetals[i];
    const dir = lp.helix === 0 ? 1 : -1;
    const ang = nowSec * 8.2 * dir + lp.phase;
    const h = 0.2 + ((nowSec * 1.9 + i * 0.22) % 2.25);
    const r = 0.68 + (h / 2.25) * 0.28 + Math.sin(ang * 2) * 0.14;
    lp.mesh.position.set(Math.cos(ang) * r, h, Math.sin(ang) * r);
    lp.mesh.rotation.set(nowSec * 5.2 * dir, ang, nowSec * 3.8);
  }
  for (let i = 0; i < mesh.leafRings.length; i++) {
    const lr = mesh.leafRings[i];
    const t = (nowSec * 2.2 + lr.phase * 0.2) % 1.0;
    lr.mesh.position.y = 0.18 + t * 2.1;
    const s = 0.78 + t * 0.56;
    lr.mesh.scale.set(s, s, 1);
  }
  if (mesh.leafBranchGroup) {
    mesh.leafBranchGroup.scale.set(1, 1, 1);
    mesh.leafBranchGroup.position.y = Math.sin(nowSec * 11) * 0.03;
    mesh.leafBranchGroup.rotation.z = Math.sin(nowSec * 6.5) * 0.11;
    mesh.leafBranchGroup.rotation.x = Math.sin(nowSec * 11) * 0.045;
  }
  if (emitParticles && Math.random() < 0.65) {
    const fx = Math.sin(p.facingAngle || 0);
    const fz = Math.cos(p.facingAngle || 0);
    _particlePos.set(
      p.pos.x - fx * 0.85 + (Math.random() - 0.5) * 0.5,
      p.pos.y + 0.18 + Math.random() * 0.35,
      p.pos.z - fz * 0.85 + (Math.random() - 0.5) * 0.5
    );
    const col = Math.random() < 0.28 ? 0x92400e : Math.random() < 0.6 ? 0x4ade80 : 0xa3e635;
    emitParticles(_particlePos, col, 1);
  }
}

function updateFireKameFx(p, anim, nowSec, emitParticles) {
  const mesh = p.mesh;
  if (!mesh.fireKameFxGroup) return;
  if (!anim || anim.type !== 'fire') {
    mesh.fireKameFxGroup.visible = false;
    return;
  }
  mesh.fireKameFxGroup.visible = true;
  mesh.kameRing.rotation.set(nowSec * 16, nowSec * 11, 0);
  mesh.kameRingB.rotation.set(-nowSec * 12, nowSec * 14, nowSec * 7);

  for (let i = 0; i < mesh.kameSparks.length; i++) {
    const ks = mesh.kameSparks[i];
    const ang = nowSec * 15 + ks.phase;
    ks.mesh.position.set(Math.cos(ang) * 0.58, Math.sin(ang * 1.5) * 0.35, Math.sin(ang) * 0.58);
    ks.mesh.rotation.set(ang, -ang, 0);
  }

  if (anim.phase === 'charge') {
    const prog = Math.min(1, anim.elapsed / Math.max(0.05, anim.chargeDur || 0.5));
    const jitter = (Math.random() - 0.5) * 0.06 * prog;
    mesh.fireKameFxGroup.position.set(-0.46 + jitter, 1.12 + jitter, -0.24);
    const sc = (anim.evolved ? 1.35 : 1.05) * (0.28 + prog * 1.02 + Math.sin(nowSec * 52) * 0.11);
    mesh.fireKameFxGroup.scale.setScalar(sc);
    mesh.kameAuraMat.opacity = 0.45 + prog * 0.48;
    if (emitParticles && Math.random() < 0.65) {
      _particlePos.set(p.pos.x + (Math.random() - 0.5) * 0.9, p.pos.y + 0.8 + Math.random() * 0.9, p.pos.z + (Math.random() - 0.5) * 0.9);
      emitParticles(_particlePos, Math.random() < 0.5 ? 0xfde047 : 0xff6b00, 1);
    }
  } else {
    const prog = Math.min(1, anim.elapsed / Math.max(0.1, anim.fireDur || 0.8));
    const fade = Math.max(0, 1 - prog);
    mesh.fireKameFxGroup.position.set(0, 1.52, 0.98 + prog * 0.14);
    const sc = (anim.evolved ? 1.55 : 1.22) * (0.68 + fade * 0.62);
    mesh.fireKameFxGroup.scale.setScalar(Math.max(0.05, sc));
    mesh.kameAuraMat.opacity = fade * 0.82;
  }
}

function updateWaterBendFx(p, anim, nowSec, emitParticles) {
  const mesh = p.mesh;
  if (!mesh.waterBendFxGroup) return;
  if (!anim || (anim.type !== 'water_wave' && anim.type !== 'water_pull')) {
    mesh.waterBendFxGroup.visible = false;
    return;
  }
  mesh.waterBendFxGroup.visible = true;
  const dur = Math.max(0.1, anim.duration || 1.0);
  const prog = Math.min(1, anim.elapsed / dur);
  const isPull = anim.type === 'water_pull';
  const evoMult = anim.evolved ? 1.38 : 1.0;

  const rScale = (isPull ? 1.48 - prog * 0.72 : 0.72 + Math.sin(prog * Math.PI) * 0.82) * evoMult;
  mesh.waterBendFxGroup.scale.setScalar(rScale);
  mesh.waterRibbonA.rotation.z = nowSec * (isPull ? -10.5 : 9.2);
  mesh.waterRibbonB.rotation.z = nowSec * (isPull ? 12.0 : -10.4);
  mesh.waterRibbonC.visible = !!anim.evolved || !isPull;
  mesh.waterRibbonC.rotation.z = nowSec * (isPull ? 7.5 : -11.5);

  for (let i = 0; i < mesh.waterDrops.length; i++) {
    const wd = mesh.waterDrops[i];
    const ang = nowSec * 10.5 + wd.phase;
    const rad = i % 2 === 0 ? 1.08 : 0.82;
    wd.mesh.position.set(Math.cos(ang) * rad, 1.3 + Math.sin(ang * 2) * 0.34, Math.sin(ang) * rad);
  }
  if (emitParticles && Math.random() < 0.65) {
    _particlePos.set(
      p.pos.x + (Math.random() - 0.5) * 1.25 * evoMult,
      p.pos.y + 0.9 + Math.random() * 0.95,
      p.pos.z + (Math.random() - 0.5) * 1.25 * evoMult
    );
    emitParticles(_particlePos, Math.random() < 0.5 ? 0x38bdf8 : 0xe0f2fe, 1);
  }
}

export function updateUltimateFx(p, anim, nowSec, emitParticles) {
  updateLeafFx(p, nowSec, emitParticles);
  updateFireKameFx(p, anim, nowSec, emitParticles);
  updateWaterBendFx(p, anim, nowSec, emitParticles);
}
