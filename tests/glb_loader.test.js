import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import threeMod from '../three.min.js';
import { parseStandardGlb } from '../src/render3d/glb_loader.js';

const THREE = threeMod?.Bone ? threeMod : globalThis.THREE;

for (const role of ['G', 'C', 'D']) {
  test(`GLB ally_${role}.glb is standard unquantized Mixamo glTF 2.0`, () => {
    const filePath = new URL(`../assets/models/ally_${role}.glb`, import.meta.url);
    const buf = fs.readFileSync(filePath);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const parsed = parseStandardGlb(ab);

    assert.deepEqual(parsed.gltf.extensionsRequired || [], [], 'must have no required extensions');
    assert.equal(parsed.jointNodeIndices.length, 65, 'expected 65 Mixamo joints');
    assert.ok(parsed.positions.length > 0 && parsed.positions.length % 3 === 0);
    assert.ok(parsed.normals && parsed.normals.length === parsed.positions.length);
    assert.ok(parsed.uvs && parsed.uvs.length === (parsed.positions.length / 3) * 2);
    assert.ok(parsed.skinIndices && parsed.skinWeights);
    assert.ok(parsed.inverseBindMatrices && parsed.inverseBindMatrices.length === 65 * 16);

    // Vérifier que les poids de skinning sont normalisés (~1.0)
    for (let i = 0; i < parsed.skinWeights.length; i += 4) {
      const sum =
        parsed.skinWeights[i] +
        parsed.skinWeights[i + 1] +
        parsed.skinWeights[i + 2] +
        parsed.skinWeights[i + 3];
      assert.ok(Math.abs(sum - 1) < 1e-3, `skinWeight sum ${sum} not normalized at vertex ${i / 4}`);
    }

    // Vérifier signature JPEG intégrée
    assert.ok(parsed.image && parsed.image.bytes.length > 1000);
    assert.equal(parsed.image.bytes[0], 0xff);
    assert.equal(parsed.image.bytes[1], 0xd8);

    // Régression Three.js r128 : bind(skeleton, new THREE.Matrix4()) préserve les 65 boneInverses
    const jointSet = new Set(parsed.jointNodeIndices);
    const nodeObjs = parsed.nodes.map((n, idx) => {
      const obj = jointSet.has(idx) ? new THREE.Bone() : new THREE.Object3D();
      obj.name = n.name;
      obj.position.fromArray(n.translation);
      obj.quaternion.fromArray(n.rotation);
      obj.scale.fromArray(n.scale);
      return obj;
    });
    parsed.nodes.forEach((n, idx) => n.children.forEach((c) => nodeObjs[idx].add(nodeObjs[c])));
    const bones = parsed.jointNodeIndices.map((idx) => nodeObjs[idx]);
    const inverses = bones.map((_, i) => new THREE.Matrix4().fromArray(parsed.inverseBindMatrices, i * 16));
    const skeleton = new THREE.Skeleton(bones, inverses);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(parsed.positions, 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(parsed.skinIndices, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(parsed.skinWeights, 4));
    const skinnedMesh = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial());
    skinnedMesh.bind(skeleton, new THREE.Matrix4());

    const glbGroup = new THREE.Group();
    glbGroup.rotation.y = -Math.PI / 2;
    glbGroup.scale.setScalar(2.65);
    parsed.sceneRootNodes.forEach((idx) => glbGroup.add(nodeObjs[idx]));
    glbGroup.add(skinnedMesh);
    glbGroup.updateMatrixWorld(true);

    let maxErr = 0;
    const prod = new THREE.Matrix4();
    for (let i = 0; i < bones.length; i++) {
      prod.multiplyMatrices(bones[i].matrixWorld, inverses[i]);
      for (let k = 0; k < 16; k++) {
        maxErr = Math.max(maxErr, Math.abs(prod.elements[k] - glbGroup.matrixWorld.elements[k]));
      }
    }
    assert.ok(maxErr < 1e-3, `rest pose boneWorld*IBM drifted (${maxErr})`);
  });
}
