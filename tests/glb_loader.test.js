import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseStandardGlb } from '../src/render3d/glb_loader.js';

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
  });
}
