// Environnement headless minimal pour importer les modules src/ sous Node.js (ESM + node:test).
// DOIT être importé avant tout `await import('../../src/...')` dynamique car `src/state/teams.js`
// capture `ctx.THREE = globalThis.THREE` au chargement du module.

class MockVector3 {
  constructor(x = 0, y = 0, z = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
  }
  set(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }
  copy(v) {
    this.x = v.x;
    this.y = v.y;
    this.z = v.z;
    return this;
  }
  clone() {
    return new MockVector3(this.x, this.y, this.z);
  }
  add(v) {
    this.x += v.x;
    this.y += v.y;
    this.z += v.z;
    return this;
  }
  sub(v) {
    this.x -= v.x;
    this.y -= v.y;
    this.z -= v.z;
    return this;
  }
  multiplyScalar(s) {
    this.x *= s;
    this.y *= s;
    this.z *= s;
    return this;
  }
  setScalar(s) {
    this.x = s;
    this.y = s;
    this.z = s;
    return this;
  }
  length() {
    return Math.hypot(this.x, this.y, this.z);
  }
  lengthSq() {
    return this.x * this.x + this.y * this.y + this.z * this.z;
  }
  normalize() {
    const l = this.length();
    if (l > 0) this.multiplyScalar(1 / l);
    return this;
  }
  dot(v) {
    return this.x * v.x + this.y * v.y + this.z * v.z;
  }
  distanceTo(v) {
    return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z);
  }
  distanceToSquared(v) {
    const dx = this.x - v.x;
    const dy = this.y - v.y;
    const dz = this.z - v.z;
    return dx * dx + dy * dy + dz * dz;
  }
  applyAxisAngle() {
    return this;
  }
  setFromMatrixPosition() {
    return this;
  }
  lerp(v, t) {
    this.x += (v.x - this.x) * t;
    this.y += (v.y - this.y) * t;
    this.z += (v.z - this.z) * t;
    return this;
  }
}

class MockVector2 {
  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
  }
  set(x, y) {
    this.x = x;
    this.y = y;
    return this;
  }
  copy(v) {
    this.x = v.x;
    this.y = v.y;
    return this;
  }
  clone() {
    return new MockVector2(this.x, this.y);
  }
}

class MockEuler {
  constructor(x = 0, y = 0, z = 0, order = 'XYZ') {
    this.x = x;
    this.y = y;
    this.z = z;
    this.order = order;
  }
  set(x, y, z, order = this.order) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.order = order;
    return this;
  }
}

class MockQuaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
  }
  set(x, y, z, w) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
    return this;
  }
  copy(q) {
    this.x = q.x;
    this.y = q.y;
    this.z = q.z;
    this.w = q.w;
    return this;
  }
  clone() {
    return new MockQuaternion(this.x, this.y, this.z, this.w);
  }
  setFromEuler() {
    return this;
  }
  setFromAxisAngle() {
    return this;
  }
}

class MockMatrix4 {
  constructor() {
    this.elements = new Float32Array(16);
    this.identity();
  }
  identity() {
    this.elements.fill(0);
    this.elements[0] = 1;
    this.elements[5] = 1;
    this.elements[10] = 1;
    this.elements[15] = 1;
    return this;
  }
  copy(m) {
    this.elements.set(m.elements);
    return this;
  }
  clone() {
    return new MockMatrix4().copy(this);
  }
  makeTranslation() { return this; }
  makeRotationY() { return this; }
  compose() { return this; }
  multiplyMatrices() { return this; }
}

class MockColor {
  constructor(c = 0xffffff) {
    this.value = c;
    this.r = 1;
    this.g = 1;
    this.b = 1;
  }
  set(c) { this.value = c; return this; }
  setHex(h) { this.value = h; return this; }
  copy(c) { this.value = c.value; this.r = c.r; this.g = c.g; this.b = c.b; return this; }
  clone() { return new MockColor(this.value).copy(this); }
  getHex() { return typeof this.value === 'number' ? this.value : 0xffffff; }
}

class MockBox3 {
  constructor(min = new MockVector3(), max = new MockVector3()) {
    this.min = min;
    this.max = max;
  }
  setFromObject() { return this; }
  containsPoint() { return false; }
  intersectsBox() { return false; }
}

class MockSphere {
  constructor(center = new MockVector3(), radius = 0) {
    this.center = center;
    this.radius = radius;
  }
}

class MockObject3D {
  constructor() {
    this.position = new MockVector3();
    this.rotation = new MockEuler();
    this.quaternion = new MockQuaternion();
    this.scale = new MockVector3(1, 1, 1);
    this.children = [];
    this.parent = null;
    this.visible = true;
    this.userData = {};
    this.castShadow = false;
    this.receiveShadow = false;
    this.renderOrder = 0;
  }
  add(...objs) {
    for (const o of objs) {
      if (!o) continue;
      if (o.parent && o.parent !== this && o.parent.remove) o.parent.remove(o);
      o.parent = this;
      this.children.push(o);
    }
    return this;
  }
  remove(...objs) {
    for (const o of objs) {
      const idx = this.children.indexOf(o);
      if (idx >= 0) {
        this.children.splice(idx, 1);
        o.parent = null;
      }
    }
    return this;
  }
  traverse(fn) {
    fn(this);
    for (const c of this.children) {
      if (c && typeof c.traverse === 'function') c.traverse(fn);
    }
  }
  lookAt() {}
  updateMatrixWorld() {}
  getWorldPosition(target = new MockVector3()) {
    return target.copy(this.position);
  }
}

class MockGroup extends MockObject3D {
  constructor() {
    super();
    this.isGroup = true;
  }
}

class MockScene extends MockObject3D {
  constructor() {
    super();
    this.isScene = true;
    this.background = null;
    this.fog = null;
  }
}

class MockGeometry {
  constructor(...args) {
    this.args = args;
    this.attributes = {};
    this.index = null;
    this.instanceCount = 0;
  }
  rotateX() { return this; }
  rotateY() { return this; }
  rotateZ() { return this; }
  translate() { return this; }
  scale() { return this; }
  computeVertexNormals() { return this; }
  setAttribute(name, attr) { this.attributes[name] = attr; return this; }
  getAttribute(name) { return this.attributes[name] || null; }
  setIndex(idx) { this.index = idx; return this; }
  dispose() {}
}

class MockMaterial {
  constructor(params = {}) {
    Object.assign(this, params);
    this.color = params.color instanceof MockColor ? params.color : new MockColor(params.color ?? 0xffffff);
    this.emissive = params.emissive instanceof MockColor ? params.emissive : new MockColor(params.emissive ?? 0x000000);
    this.opacity = params.opacity ?? 1;
    this.transparent = !!params.transparent;
  }
  clone() {
    return new MockMaterial({ ...this, color: this.color.clone(), emissive: this.emissive.clone() });
  }
  dispose() {}
}

class MockMesh extends MockObject3D {
  constructor(geometry = new MockGeometry(), material = new MockMaterial()) {
    super();
    this.isMesh = true;
    this.geometry = geometry;
    this.material = material;
  }
}

class MockLine extends MockObject3D {
  constructor(geometry = new MockGeometry(), material = new MockMaterial()) {
    super();
    this.isLine = true;
    this.geometry = geometry;
    this.material = material;
  }
}

class MockCanvasTexture {
  constructor(canvas = null) {
    this.image = canvas;
    this.offset = new MockVector2();
    this.repeat = new MockVector2(1, 1);
    this.needsUpdate = false;
  }
  dispose() {}
}

class MockShape {
  moveTo() { return this; }
  lineTo() { return this; }
  absarc() { return this; }
  quadraticCurveTo() { return this; }
  bezierCurveTo() { return this; }
  closePath() { return this; }
}

class MockPath extends MockShape {}

class MockLight extends MockObject3D {
  constructor(color = 0xffffff, intensity = 1) {
    super();
    this.color = new MockColor(color);
    this.intensity = intensity;
    this.shadow = {
      mapSize: { width: 1024, height: 1024 },
      camera: { near: 0.5, far: 100, left: -10, right: 10, top: 10, bottom: -10 }
    };
  }
}

class MockCamera extends MockObject3D {
  constructor() {
    super();
    this.fov = 60;
    this.aspect = 16 / 9;
    this.near = 0.1;
    this.far = 1000;
  }
  updateProjectionMatrix() {}
}

class MockBufferAttribute {
  constructor(array, itemSize) {
    this.array = array;
    this.itemSize = itemSize;
    this.needsUpdate = false;
  }
  setUsage() { return this; }
  setXY(i, x, y) {
    this.array[i * 2] = x;
    this.array[i * 2 + 1] = y;
    return this;
  }
  setXYZ(i, x, y, z) {
    this.array[i * 3] = x;
    this.array[i * 3 + 1] = y;
    this.array[i * 3 + 2] = z;
    return this;
  }
}

class MockWebGLRenderer {
  constructor() {
    this.domElement = createMockElement('canvas', '');
    this.shadowMap = { enabled: false, type: 0 };
    this.toneMapping = 0;
    this.toneMappingExposure = 1;
    this.outputColorSpace = 'srgb';
  }
  setSize() {}
  setPixelRatio() {}
  render() {}
  dispose() {}
}

class MockRaycaster {
  constructor() {
    this.ray = { origin: new MockVector3(), direction: new MockVector3(0, -1, 0) };
  }
  setFromCamera() {}
  intersectObjects() { return []; }
}

class MockPlane {
  constructor(normal = new MockVector3(0, 1, 0), constant = 0) {
    this.normal = normal;
    this.constant = constant;
  }
}

const MockTHREE = {
  Vector2: MockVector2,
  Vector3: MockVector3,
  Euler: MockEuler,
  Quaternion: MockQuaternion,
  Matrix4: MockMatrix4,
  Color: MockColor,
  Box3: MockBox3,
  Sphere: MockSphere,
  Object3D: MockObject3D,
  Group: MockGroup,
  Scene: MockScene,
  Mesh: MockMesh,
  Line: MockLine,
  LineLoop: MockLine,
  LineSegments: MockLine,
  Points: MockObject3D,
  Sprite: MockObject3D,
  InstancedMesh: MockMesh,
  BufferGeometry: MockGeometry,
  InstancedBufferGeometry: MockGeometry,
  BoxGeometry: MockGeometry,
  SphereGeometry: MockGeometry,
  CylinderGeometry: MockGeometry,
  ConeGeometry: MockGeometry,
  PlaneGeometry: MockGeometry,
  RingGeometry: MockGeometry,
  CircleGeometry: MockGeometry,
  TorusGeometry: MockGeometry,
  ExtrudeGeometry: MockGeometry,
  ShapeGeometry: MockGeometry,
  TubeGeometry: MockGeometry,
  LatheGeometry: MockGeometry,
  DodecahedronGeometry: MockGeometry,
  IcosahedronGeometry: MockGeometry,
  OctahedronGeometry: MockGeometry,
  CapsuleGeometry: MockGeometry,
  EdgesGeometry: MockGeometry,
  BufferAttribute: MockBufferAttribute,
  InstancedBufferAttribute: MockBufferAttribute,
  Float32BufferAttribute: MockBufferAttribute,
  MeshStandardMaterial: MockMaterial,
  MeshToonMaterial: MockMaterial,
  MeshBasicMaterial: MockMaterial,
  MeshPhongMaterial: MockMaterial,
  MeshLambertMaterial: MockMaterial,
  LineBasicMaterial: MockMaterial,
  LineDashedMaterial: MockMaterial,
  PointsMaterial: MockMaterial,
  SpriteMaterial: MockMaterial,
  ShaderMaterial: MockMaterial,
  CanvasTexture: MockCanvasTexture,
  Texture: MockCanvasTexture,
  Shape: MockShape,
  Path: MockPath,
  AmbientLight: MockLight,
  DirectionalLight: MockLight,
  HemisphereLight: MockLight,
  PointLight: MockLight,
  SpotLight: MockLight,
  PerspectiveCamera: MockCamera,
  OrthographicCamera: MockCamera,
  Raycaster: MockRaycaster,
  Plane: MockPlane,
  WebGLRenderer: MockWebGLRenderer,
  UniformsLib: { fog: {} },
  UniformsUtils: { merge(arr) { return Object.assign({}, ...arr); } },
  Fog: class { constructor(color, near, far) { this.color = color; this.near = near; this.far = far; } },
  FogExp2: class { constructor(color, density) { this.color = color; this.density = density; } },
  NearestFilter: 1003,
  LinearFilter: 1006,
  DynamicDrawUsage: 35048,
  DoubleSide: 2,
  FrontSide: 0,
  BackSide: 1,
  AdditiveBlending: 2,
  NormalBlending: 1,
  RepeatWrapping: 1000,
  ClampToEdgeWrapping: 1001,
  SRGBColorSpace: 'srgb',
  PCFSoftShadowMap: 2,
  NoToneMapping: 0,
  ACESFilmicToneMapping: 4,
  CatmullRomCurve3: class { constructor(pts = []) { this.points = pts; } getPoints() { return this.points; } }
};

function createMockCanvasContext() {
  const grad = { addColorStop() {} };
  return {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    save() {},
    restore() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    rect() {},
    fill() {},
    stroke() {},
    clip() {},
    translate() {},
    rotate() {},
    scale() {},
    setTransform() {},
    setLineDash() {},
    fillText() {},
    strokeText() {},
    measureText(t) { return { width: String(t || '').length * 7 }; },
    drawImage() {},
    createLinearGradient() { return grad; },
    createRadialGradient() { return grad; },
    getImageData(_x, _y, w, h) { return { data: new Uint8ClampedArray(Math.max(1, w * h * 4)) }; },
    putImageData() {}
  };
}

function createMockElement(tag = 'div', id = '') {
  const classSet = new Set();
  const children = [];
  const style = {};
  const attrs = new Map();
  const listeners = new Map();
  const el = {
    tagName: String(tag).toUpperCase(),
    id,
    className: '',
    style,
    dataset: {},
    innerHTML: '',
    textContent: '',
    value: '',
    checked: false,
    disabled: false,
    hidden: false,
    width: 300,
    height: 150,
    offsetWidth: 300,
    offsetHeight: 150,
    clientWidth: 300,
    clientHeight: 150,
    children,
    parentNode: null,
    classList: {
      add(...cls) { cls.forEach((c) => classSet.add(c)); },
      remove(...cls) { cls.forEach((c) => classSet.delete(c)); },
      toggle(c, force) {
        if (force === true) { classSet.add(c); return true; }
        if (force === false) { classSet.delete(c); return false; }
        if (classSet.has(c)) { classSet.delete(c); return false; }
        classSet.add(c);
        return true;
      },
      contains(c) { return classSet.has(c); }
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    appendChild(child) {
      if (child) {
        child.parentNode = el;
        children.push(child);
      }
      return child;
    },
    removeChild(child) {
      const idx = children.indexOf(child);
      if (idx >= 0) {
        children.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    },
    remove() {
      if (el.parentNode && el.parentNode.removeChild) el.parentNode.removeChild(el);
    },
    replaceChildren(...nextChildren) {
      children.length = 0;
      for (const c of nextChildren) {
        if (c) {
          c.parentNode = el;
          children.push(c);
        }
      }
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchEvent() { return true; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    closest() { return null; },
    getBoundingClientRect() {
      return { left: 0, top: 0, right: 300, bottom: 150, width: 300, height: 150, x: 0, y: 0 };
    },
    getContext() { return createMockCanvasContext(); },
    focus() {},
    blur() {},
    click() {}
  };
  return el;
}

const memoryStorage = new Map();
const mockLocalStorage = {
  getItem(k) { return memoryStorage.has(String(k)) ? memoryStorage.get(String(k)) : null; },
  setItem(k, v) { memoryStorage.set(String(k), String(v)); },
  removeItem(k) { memoryStorage.delete(String(k)); },
  clear() { memoryStorage.clear(); },
  key(i) { return Array.from(memoryStorage.keys())[i] ?? null; },
  get length() { return memoryStorage.size; }
};

const elementsById = new Map();
const mockBody = createMockElement('body', '');
const mockDocument = {
  body: mockBody,
  documentElement: createMockElement('html', ''),
  hidden: false,
  pointerLockElement: null,
  activeElement: mockBody,
  createElement(tag) {
    return createMockElement(tag, '');
  },
  getElementById(id) {
    return elementsById.get(id) || null;
  },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  addEventListener() {},
  removeEventListener() {},
  exitPointerLock() {}
};

const mockWindow = {
  innerWidth: 1280,
  innerHeight: 720,
  devicePixelRatio: 1,
  location: { href: 'http://localhost/', protocol: 'http:', host: 'localhost', hostname: 'localhost', search: '', hash: '' },
  navigator: { userAgent: 'node-test', maxTouchPoints: 0, getGamepads: () => [] },
  document: mockDocument,
  localStorage: mockLocalStorage,
  performance: globalThis.performance,
  addEventListener() {},
  removeEventListener() {},
  matchMedia() { return { matches: false, addEventListener() {}, removeEventListener() {} }; },
  requestAnimationFrame(cb) { return setTimeout(() => cb(performance.now()), 16); },
  cancelAnimationFrame(id) { clearTimeout(id); }
};

export function registerMockElement(id, tag = 'div') {
  const el = createMockElement(tag, id);
  elementsById.set(id, el);
  return el;
}

export function clearMockElements() {
  elementsById.clear();
}

export function installMockEnv() {
  globalThis.THREE = MockTHREE;
  globalThis.window = mockWindow;
  globalThis.document = mockDocument;
  globalThis.localStorage = mockLocalStorage;
  globalThis.requestAnimationFrame = mockWindow.requestAnimationFrame;
  globalThis.cancelAnimationFrame = mockWindow.cancelAnimationFrame;
  if (!globalThis.performance) {
    globalThis.performance = { now: () => Date.now() };
  }
  mockWindow.performance = globalThis.performance;
  return {
    THREE: MockTHREE,
    window: mockWindow,
    document: mockDocument,
    localStorage: mockLocalStorage,
    registerMockElement,
    clearMockElements
  };
}

installMockEnv();
