import { THREE } from './shared.js';

const textureCache = new Map();

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) * 0.5;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }
  return [h, s, l];
}

function hueToRgb(p, q, t) {
  let tt = t;
  if (tt < 0) tt += 1;
  if (tt > 1) tt -= 1;
  if (tt < 1 / 6) return p + (q - p) * 6 * tt;
  if (tt < 1 / 2) return q;
  if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
  return p;
}

function hslToRgb(h, s, l) {
  const hn = ((h % 360) + 360) % 360 / 360;
  if (s <= 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hueToRgb(p, q, hn + 1 / 3) * 255),
    Math.round(hueToRgb(p, q, hn) * 255),
    Math.round(hueToRgb(p, q, hn - 1 / 3) * 255)
  ];
}

function recolorEnemyPixel(role, h, s, l) {
  // Protéger la peau pêche et le maillot blanc neutre
  const isSkin = h >= 10 && h <= 34 && s >= 0.20 && s <= 0.75 && l > 0.42;
  if (isSkin) return null;
  const isWhiteJersey = s < 0.16 && l > 0.65;
  if (isWhiteJersey) return null;

  // Jupe/bottes bleu nuit -> indigo-violet profond
  const isDarkNavy = h >= 200 && h <= 265 && l < 0.34 && s > 0.10;

  if (role === 'G') {
    // Cheveux magenta -> blanc argenté bleuté
    if ((h >= 280 && h <= 358) && s > 0.30) {
      return [208, 0.15, Math.min(0.96, 0.72 + l * 0.28)];
    }
    // Yeux cyan -> violet améthyste
    if (h >= 172 && h <= 224 && s > 0.38) {
      return [276, Math.min(1, s * 1.05), l];
    }
    // Liseré or -> lavande violette
    if (h >= 36 && h <= 64 && s > 0.22 && l > 0.32) {
      return [272, 0.72, Math.min(0.78, l * 1.08)];
    }
    if (isDarkNavy) {
      return [266, Math.min(0.55, s * 1.15), l];
    }
    return null;
  }

  if (role === 'C') {
    // Cheveux & liseré or -> violet vif
    if (h >= 36 && h <= 70 && s > 0.28) {
      return [274, Math.min(1, Math.max(0.55, s * 0.96)), Math.min(0.92, l * 1.04)];
    }
    // Yeux verts -> turquoise néon
    if (h >= 100 && h <= 170 && s > 0.32) {
      return [172, 0.90, l];
    }
    if (isDarkNavy) {
      return [266, Math.min(0.55, s * 1.15), l];
    }
    return null;
  }

  // role === 'D'
  // Cheveux cyan électrique -> rouge cramoisi
  if (h >= 174 && h <= 224 && s > 0.35 && l > 0.26) {
    return [348, Math.min(1, s * 1.04), l * 0.92];
  }
  // Yeux rose néon -> or vif
  if (h >= 290 && h <= 355 && s > 0.40) {
    return [46, 0.95, l];
  }
  // Liseré or -> lavande violette
  if (h >= 36 && h <= 64 && s > 0.22 && l > 0.32) {
    return [272, 0.72, Math.min(0.78, l * 1.08)];
  }
  if (isDarkNavy) {
    return [266, Math.min(0.55, s * 1.15), l];
  }
  return null;
}

export function createCharacterTexture(imageElement, team, role) {
  const key = `${team}_${role}`;
  if (textureCache.has(key)) return textureCache.get(key);

  if (team !== 'enemy') {
    const tex = new THREE.Texture(imageElement);
    tex.flipY = false;
    tex.needsUpdate = true;
    textureCache.set(key, tex);
    return tex;
  }

  const w = imageElement.naturalWidth || imageElement.width || 1024;
  const h = imageElement.naturalHeight || imageElement.height || 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c2d = canvas.getContext('2d');
  c2d.drawImage(imageElement, 0, 0, w, h);

  const imgData = c2d.getImageData(0, 0, w, h);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const [hue, sat, lum] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    const shifted = recolorEnemyPixel(role, hue, sat, lum);
    if (!shifted) continue;
    const [nr, ng, nb] = hslToRgb(shifted[0], shifted[1], shifted[2]);
    data[i] = nr;
    data[i + 1] = ng;
    data[i + 2] = nb;
  }
  c2d.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}
