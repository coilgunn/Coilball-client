import { state } from '../state.js';
import { THREE } from './shared.js';
import { createCharacterTexture } from './character_recolor.js';

const GLB_MAGIC = 0x46546c67; // 'glTF'
const CHUNK_JSON = 0x4e4f534a; // 'JSON'
const CHUNK_BIN = 0x004e4942; // 'BIN\0'

const TYPE_COUNTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16
};

const COMP_SIZES = {
  5120: 1, // BYTE
  5121: 1, // UNSIGNED_BYTE
  5122: 2, // SHORT
  5123: 2, // UNSIGNED_SHORT
  5125: 4, // UNSIGNED_INT
  5126: 4  // FLOAT
};

const TRACKED_BONES = [
  'Hips',
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  'LeftShoulder',
  'LeftArm',
  'LeftForeArm',
  'LeftHand',
  'RightShoulder',
  'RightArm',
  'RightForeArm',
  'RightHand',
  'LeftUpLeg',
  'LeftLeg',
  'LeftFoot',
  'RightUpLeg',
  'RightLeg',
  'RightFoot'
];

const templateCache = new Map();

function readComponent(view, byteOffset, componentType) {
  switch (componentType) {
    case 5120: return view.getInt8(byteOffset);
    case 5121: return view.getUint8(byteOffset);
    case 5122: return view.getInt16(byteOffset, true);
    case 5123: return view.getUint16(byteOffset, true);
    case 5125: return view.getUint32(byteOffset, true);
    case 5126: return view.getFloat32(byteOffset, true);
    default: throw new Error(`Unsupported glTF componentType: ${componentType}`);
  }
}

function normalizeComponent(val, componentType) {
  switch (componentType) {
    case 5120: return Math.max(val / 127, -1);
    case 5121: return val / 255;
    case 5122: return Math.max(val / 32767, -1);
    case 5123: return val / 65535;
    default: return val;
  }
}

function readAccessor(gltf, binView, binByteOffset, accessorIndex, forceType = null) {
  const acc = gltf.accessors[accessorIndex];
  const bv = gltf.bufferViews[acc.bufferView];
  const numComps = TYPE_COUNTS[acc.type];
  const compSize = COMP_SIZES[acc.componentType];
  const stride = bv.byteStride || numComps * compSize;
  const base = binByteOffset + (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const total = acc.count * numComps;

  let out;
  if (forceType === 'float32' || acc.componentType === 5126) out = new Float32Array(total);
  else if (forceType === 'uint32' || acc.componentType === 5125) out = new Uint32Array(total);
  else if (forceType === 'uint16' || acc.componentType === 5123) out = new Uint16Array(total);
  else if (acc.componentType === 5121) out = new Uint8Array(total);
  else if (acc.componentType === 5122) out = new Int16Array(total);
  else out = new Int8Array(total);

  const shouldNorm = !!acc.normalized && out instanceof Float32Array;
  for (let i = 0; i < acc.count; i++) {
    const row = base + i * stride;
    for (let c = 0; c < numComps; c++) {
      const raw = readComponent(binView, row + c * compSize, acc.componentType);
      out[i * numComps + c] = shouldNorm ? normalizeComponent(raw, acc.componentType) : raw;
    }
  }
  return out;
}

export function parseStandardGlb(arrayBuffer) {
  const buf = arrayBuffer instanceof ArrayBuffer
    ? arrayBuffer
    : arrayBuffer.buffer.slice(arrayBuffer.byteOffset, arrayBuffer.byteOffset + arrayBuffer.byteLength);
  const dv = new DataView(buf);
  const magic = dv.getUint32(0, true);
  const version = dv.getUint32(4, true);
  if (magic !== GLB_MAGIC || version !== 2) {
    throw new Error(`Invalid GLB header (magic=0x${magic.toString(16)}, version=${version})`);
  }

  const totalLen = dv.getUint32(8, true);
  let offset = 12;
  let gltf = null;
  let binOffset = 0;
  let binLength = 0;

  while (offset < totalLen) {
    const chunkLen = dv.getUint32(offset, true);
    const chunkType = dv.getUint32(offset + 4, true);
    const chunkStart = offset + 8;
    if (chunkType === CHUNK_JSON) {
      const bytes = new Uint8Array(buf, chunkStart, chunkLen);
      gltf = JSON.parse(new TextDecoder('utf-8').decode(bytes));
    } else if (chunkType === CHUNK_BIN) {
      binOffset = chunkStart;
      binLength = chunkLen;
    }
    offset = chunkStart + chunkLen;
  }

  if (!gltf) throw new Error('GLB missing JSON chunk');
  if (!binLength) throw new Error('GLB missing BIN chunk');

  const reqExts = gltf.extensionsRequired || [];
  if (reqExts.length > 0) {
    throw new Error(`GLB requires unsupported extensions: ${reqExts.join(', ')}`);
  }

  const prim = gltf.meshes[0].primitives[0];
  const attrs = prim.attributes;

  const positions = readAccessor(gltf, dv, binOffset, attrs.POSITION, 'float32');
  const normals = attrs.NORMAL !== undefined ? readAccessor(gltf, dv, binOffset, attrs.NORMAL, 'float32') : null;
  const uvs = attrs.TEXCOORD_0 !== undefined ? readAccessor(gltf, dv, binOffset, attrs.TEXCOORD_0, 'float32') : null;
  const skinIndices = attrs.JOINTS_0 !== undefined ? readAccessor(gltf, dv, binOffset, attrs.JOINTS_0, 'uint16') : null;
  const rawWeights = attrs.WEIGHTS_0 !== undefined ? readAccessor(gltf, dv, binOffset, attrs.WEIGHTS_0, 'float32') : null;

  let skinWeights = null;
  if (rawWeights) {
    skinWeights = new Float32Array(rawWeights.length);
    for (let i = 0; i < rawWeights.length; i += 4) {
      const s = rawWeights[i] + rawWeights[i + 1] + rawWeights[i + 2] + rawWeights[i + 3];
      if (s > 1e-6) {
        const inv = 1 / s;
        skinWeights[i] = rawWeights[i] * inv;
        skinWeights[i + 1] = rawWeights[i + 1] * inv;
        skinWeights[i + 2] = rawWeights[i + 2] * inv;
        skinWeights[i + 3] = rawWeights[i + 3] * inv;
      } else {
        skinWeights[i] = 1;
        skinWeights[i + 1] = 0;
        skinWeights[i + 2] = 0;
        skinWeights[i + 3] = 0;
      }
    }
  }

  let indices = null;
  if (prim.indices !== undefined) {
    const idxAcc = gltf.accessors[prim.indices];
    indices = readAccessor(
      gltf,
      dv,
      binOffset,
      prim.indices,
      idxAcc.componentType === 5125 ? 'uint32' : 'uint16'
    );
  }

  const skin = gltf.skins && gltf.skins[0];
  const jointNodeIndices = skin ? [...skin.joints] : [];
  const inverseBindMatrices =
    skin && skin.inverseBindMatrices !== undefined
      ? readAccessor(gltf, dv, binOffset, skin.inverseBindMatrices, 'float32')
      : null;

  const nodes = (gltf.nodes || []).map((n) => ({
    name: n.name || '',
    children: n.children ? [...n.children] : [],
    translation: n.translation ? [...n.translation] : [0, 0, 0],
    rotation: n.rotation ? [...n.rotation] : [0, 0, 0, 1],
    scale: n.scale ? [...n.scale] : [1, 1, 1],
    hasSkin: n.skin !== undefined
  }));

  const sceneIndex = gltf.scene || 0;
  const sceneRootNodes = gltf.scenes && gltf.scenes[sceneIndex] ? [...gltf.scenes[sceneIndex].nodes] : [0];

  let image = null;
  if (gltf.images && gltf.images[0] && gltf.images[0].bufferView !== undefined) {
    const im = gltf.images[0];
    const bv = gltf.bufferViews[im.bufferView];
    const start = binOffset + (bv.byteOffset || 0);
    const bytes = new Uint8Array(buf.slice(start, start + bv.byteLength));
    image = { bytes, mimeType: im.mimeType || 'image/jpeg' };
  }

  return {
    gltf,
    positions,
    normals,
    uvs,
    skinIndices,
    skinWeights,
    indices,
    jointNodeIndices,
    inverseBindMatrices,
    nodes,
    sceneRootNodes,
    image
  };
}

function decodeImageElement(imageData) {
  return new Promise((resolve, reject) => {
    if (!imageData || !imageData.bytes) {
      reject(new Error('No embedded image in GLB'));
      return;
    }
    const blob = new Blob([imageData.bytes], { type: imageData.mimeType || 'image/jpeg' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function buildSharedGeometry(parsed) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(parsed.positions, 3));
  if (parsed.normals) geo.setAttribute('normal', new THREE.BufferAttribute(parsed.normals, 3));
  if (parsed.uvs) geo.setAttribute('uv', new THREE.BufferAttribute(parsed.uvs, 2));
  if (parsed.skinIndices) geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(parsed.skinIndices, 4));
  if (parsed.skinWeights) geo.setAttribute('skinWeight', new THREE.BufferAttribute(parsed.skinWeights, 4));
  if (parsed.indices) geo.setIndex(new THREE.BufferAttribute(parsed.indices, 1));
  if (!parsed.normals) geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export function loadCharacterTemplate(role) {
  if (templateCache.has(role)) return templateCache.get(role);
  const promise = (async () => {
    const res = await fetch(`./assets/models/ally_${role}.glb`);
    if (!res.ok) throw new Error(`HTTP ${res.status} loading ally_${role}.glb`);
    const buf = await res.arrayBuffer();
    const parsed = parseStandardGlb(buf);
    const imageEl = await decodeImageElement(parsed.image);
    const geometry = buildSharedGeometry(parsed);
    return { parsed, imageEl, geometry };
  })();
  templateCache.set(role, promise);
  return promise;
}

function createOutlineSkinnedMaterial() {
  const outlineMat = new THREE.MeshToonMaterial({
    color: 0x000000,
    emissive: 0x0f1020,
    side: THREE.BackSide,
    skinning: true
  });
  outlineMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      'vec3 transformed = vec3( position ) + normalize( objectNormal ) * 0.0035;'
    );
  };
  return outlineMat;
}

export function instantiateRiggedCharacter(template, { team, role, gradientMap, regStealthMat }) {
  const { parsed, imageEl, geometry } = template;
  const jointSet = new Set(parsed.jointNodeIndices);

  const nodeObjects = parsed.nodes.map((n, idx) => {
    const obj = jointSet.has(idx) ? new THREE.Bone() : new THREE.Object3D();
    obj.name = n.name;
    obj.position.set(n.translation[0], n.translation[1], n.translation[2]);
    obj.quaternion.set(n.rotation[0], n.rotation[1], n.rotation[2], n.rotation[3]);
    obj.scale.set(n.scale[0], n.scale[1], n.scale[2]);
    return obj;
  });

  parsed.nodes.forEach((n, idx) => {
    const parentObj = nodeObjects[idx];
    for (let c = 0; c < n.children.length; c++) {
      const childIdx = n.children[c];
      if (nodeObjects[childIdx]) parentObj.add(nodeObjects[childIdx]);
    }
  });

  const bones = parsed.jointNodeIndices.map((idx) => nodeObjects[idx]);
  const boneInverses = [];
  if (parsed.inverseBindMatrices) {
    for (let i = 0; i < bones.length; i++) {
      const m = new THREE.Matrix4();
      m.fromArray(parsed.inverseBindMatrices, i * 16);
      boneInverses.push(m);
    }
  }
  const skeleton = new THREE.Skeleton(bones, boneInverses);

  const charTex = createCharacterTexture(imageEl, team, role);
  const toonMat = regStealthMat(
    new THREE.MeshToonMaterial({
      map: charTex,
      gradientMap,
      skinning: true
    })
  );

  const skinnedMesh = new THREE.SkinnedMesh(geometry, toonMat);
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = false;
  skinnedMesh.frustumCulled = false;
  skinnedMesh.bind(skeleton, new THREE.Matrix4());

  const outlineMat = createOutlineSkinnedMaterial();
  const outlineMesh = new THREE.SkinnedMesh(geometry, outlineMat);
  outlineMesh.castShadow = false;
  outlineMesh.receiveShadow = false;
  outlineMesh.frustumCulled = false;
  outlineMesh.visible = !state.lowSpecMode;
  outlineMesh.bind(skeleton, skinnedMesh.bindMatrix);

  const baseScale = 2.65;
  const baseRotY = -Math.PI / 2;
  const glbGroup = new THREE.Group();
  glbGroup.rotation.y = baseRotY;
  glbGroup.scale.setScalar(baseScale);

  for (let i = 0; i < parsed.sceneRootNodes.length; i++) {
    const rootNode = nodeObjects[parsed.sceneRootNodes[i]];
    if (rootNode) glbGroup.add(rootNode);
  }
  glbGroup.add(skinnedMesh);
  glbGroup.add(outlineMesh);

  // Calcul des quaternions de repos en espace personnage (+Z avant, +Y haut, +X gauche)
  glbGroup.updateMatrixWorld(true);
  const tmpWorldQ = new THREE.Quaternion();
  const boneTable = {};

  for (let i = 0; i < bones.length; i++) {
    const b = bones[i];
    if (!b || !b.name) continue;
    const shortName = b.name.startsWith('mixamorig:') ? b.name.slice(10) : b.name;
    if (!TRACKED_BONES.includes(shortName)) continue;
    b.getWorldQuaternion(tmpWorldQ);
    const restCharQ = tmpWorldQ.clone();
    const invRestCharQ = restCharQ.clone().invert();
    boneTable[shortName] = {
      bone: b,
      restPos: b.position.clone(),
      restQ: b.quaternion.clone(),
      restCharQ,
      invRestCharQ
    };
  }

  // Mesurer précisément la surface dos/poitrine du maillot en espace personnage
  const midY = 1.74;
  let backZ = -0.15;
  let frontZ = 0.18;
  let minFound = Infinity;
  let maxFound = -Infinity;
  const tmpV = new THREE.Vector3();
  const posArr = parsed.positions;
  for (let i = 0; i < posArr.length; i += 3) {
    tmpV.set(posArr[i], posArr[i + 1], posArr[i + 2]).applyMatrix4(glbGroup.matrixWorld);
    if (tmpV.y >= 1.56 && tmpV.y <= 1.90 && Math.abs(tmpV.x) < 0.16) {
      if (tmpV.z < minFound) minFound = tmpV.z;
      if (tmpV.z > maxFound) maxFound = tmpV.z;
    }
  }
  if (Number.isFinite(minFound)) backZ = minFound;
  if (Number.isFinite(maxFound)) frontZ = maxFound;

  // Ancrage 1:1 en espace personnage attaché à Spine2 pour que les écussons suivent le torse
  const torsoAnchor = new THREE.Group();
  torsoAnchor.position.set(0, midY, 0);
  torsoAnchor.updateMatrixWorld(true);
  const spine2Bone = boneTable.Spine2 ? boneTable.Spine2.bone : glbGroup;
  spine2Bone.attach(torsoAnchor);

  return {
    glbGroup,
    skinnedMesh,
    outlineMesh,
    outlineMat,
    toonMat,
    bones: boneTable,
    torsoAnchor,
    torsoMetrics: { backZ, frontZ, midY },
    baseScale,
    baseRotY
  };
}
