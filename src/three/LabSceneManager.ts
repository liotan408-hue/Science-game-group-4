import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { buildMixtureDisplayName } from '../engine/chemistryEngine';
import { BeakerState, SavedMixture, SimulationSnapshot, ToolId } from '../types/chemistry';

interface ParticleItem {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  baseScale: number;
  color: THREE.Color;
  magnetic: boolean;
  dissolvedRatio: number;
  active: boolean;
  angle: number;
  radius: number;
  attractedToMagnet: boolean;
}

interface BubbleItem {
  x: number;
  y: number;
  z: number;
  speed: number;
  scale: number;
}

interface SteamItem {
  x: number;
  y: number;
  z: number;
  vy: number;
  life: number;
  maxLife: number;
  scale: number;
}

interface CabinetJarSlot {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  homePos: THREE.Vector3;
  mixture: SavedMixture | null;
  renderedKey: string;
  labelMesh: THREE.Mesh;
  labelMat: THREE.MeshBasicMaterial;
  labelTexture: THREE.CanvasTexture | null;
  tagSprite: THREE.Sprite;
  tagMat: THREE.SpriteMaterial;
  tagTexture: THREE.CanvasTexture | null;
  liquidMesh: THREE.Mesh;
  liquidMat: THREE.MeshStandardMaterial;
  oilMesh: THREE.Mesh;
  baseLayerMesh: THREE.Mesh;
  baseLayerMat: THREE.MeshStandardMaterial;
  crystalMesh: THREE.Mesh;
  crystalMat: THREE.MeshStandardMaterial;
}

export interface LabSceneCallbacks {
  onLoadMixtureFromCabinet?: (mixture: SavedMixture) => void;
  onCabinetOpenChange?: (open: boolean) => void;
  onHoverCabinetMixture?: (mixture: SavedMixture | null) => void;
}

// Reusable math temporaries (zero GC in render loop)
const _dummy = new THREE.Object3D();
const _targetColor = new THREE.Color();
const _vec3 = new THREE.Vector3();
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.75);
const _dragIntersect = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createBenchTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#273244';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle dark slate laboratory benchtop tiles with brushed grain
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#1e293b');
  grad.addColorStop(0.5, '#283548');
  grad.addColorStop(1, '#1a2436');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  for (let i = 0; i < 320; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const w = 12 + Math.random() * 48;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(148, 163, 184, 0.035)' : 'rgba(15, 23, 42, 0.14)';
    ctx.fillRect(x, y, w, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

function createLabTileWallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 512);

  const cols = 4;
  const rows = 8;
  const tw = 512 / cols;
  const th = 512 / rows;

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : tw * 0.5;
    for (let c = -1; c <= cols; c++) {
      const shade = 20 + Math.floor(Math.random() * 8);
      ctx.fillStyle = `rgb(${shade}, ${shade + 9}, ${shade + 24})`;
      ctx.fillRect(c * tw + offset + 2, r * th + 2, tw - 4, th - 4);
    }
  }

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 2;
  for (let r = 0; r <= rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * th);
    ctx.lineTo(512, r * th);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 3);
  return tex;
}

function createWireGauzeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 10) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBeakerScaleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.lineWidth = 3;
  ctx.font = 'bold 21px monospace';
  ctx.textAlign = 'left';

  const marks = [
    { y: 425, label: '50 mL' },
    { y: 350, label: '100' },
    { y: 275, label: '150' },
    { y: 200, label: '200' },
    { y: 125, label: '250 mL' },
  ];

  marks.forEach((m) => {
    ctx.beginPath();
    ctx.moveTo(205, m.y);
    ctx.lineTo(255, m.y);
    ctx.stroke();
    ctx.fillText(m.label, 265, m.y + 7);
  });

  for (let y = 125; y <= 425; y += 25) {
    ctx.beginPath();
    ctx.moveTo(226, y);
    ctx.lineTo(252, y);
    ctx.stroke();
  }

  ctx.font = 'bold 15px sans-serif';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.fillText('BORO 3.3', 204, 86);
  ctx.font = '12px monospace';
  ctx.fillText('APPROX ±5%', 204, 102);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBottleLabelTexture(formula: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 256, 22);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 124);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(formula, 128, 76);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSpecimenBottleLabelTexture(name: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  // Matte light-slate paper well below bloom threshold (max channel ~0.82)
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 512, 46);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 248);

  ctx.fillStyle = '#020617';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const clean = name.trim();
  const words = clean.split(/\s+/);
  let line1 = clean;
  let line2 = '';
  if (clean.length > 13 && words.length > 1) {
    const mid = Math.ceil(words.length / 2);
    line1 = words.slice(0, mid).join(' ');
    line2 = words.slice(mid).join(' ');
  }

  if (line2) {
    ctx.font = 'bold 48px sans-serif';
    ctx.fillText(line1.slice(0, 18), 256, 114);
    ctx.font = 'bold 42px sans-serif';
    ctx.fillText(line2.slice(0, 20), 256, 184);
  } else {
    ctx.font = 'bold 50px sans-serif';
    ctx.fillText(line1.slice(0, 17), 256, 150);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSpecimenTagTexture(name: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 128);

  // Deep obsidian badge with controlled border & text brightness (no bloom washout)
  ctx.fillStyle = 'rgba(2, 6, 23, 0.96)';
  ctx.beginPath();
  ctx.roundRect(10, 14, 492, 98, 22);
  ctx.fill();
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(54, 63, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const label = name.length > 24 ? `${name.slice(0, 23)}…` : name;
  ctx.fillText(label, 86, 65);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBookCoverTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, 0, 256, 320);
  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(0, 0, 28, 320);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('SCIENCE', 48, 86);
  ctx.fillText('AHEAD 8', 48, 120);
  ctx.fillStyle = '#bae6fd';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('MIXTURES &', 48, 170);
  ctx.fillText('REACTIONS', 48, 194);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMagnetLabelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(128, 0, 128, 128);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', 64, 66);
  ctx.fillStyle = '#1e293b';
  ctx.fillText('S', 192, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSteamPuffTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
  grad.addColorStop(0.5, 'rgba(241, 245, 249, 0.35)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 124);
  grad.addColorStop(0, 'rgba(2, 6, 23, 0.62)');
  grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.25)');
  grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPeriodicTableTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#070f22';
  ctx.fillRect(0, 0, 512, 320);

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 500, 308);

  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('PERIODIC ELEMENTS · LAB REFERENCE', 24, 38);

  const elements = [
    { sym: 'H', num: '1', col: '#38bdf8', r: 0, c: 0 },
    { sym: 'He', num: '2', col: '#a855f7', r: 0, c: 7 },
    { sym: 'Li', num: '3', col: '#f43f5e', r: 1, c: 0 },
    { sym: 'C', num: '6', col: '#10b981', r: 1, c: 3 },
    { sym: 'N', num: '7', col: '#10b981', r: 1, c: 4 },
    { sym: 'O', num: '8', col: '#10b981', r: 1, c: 5 },
    { sym: 'Ne', num: '10', col: '#a855f7', r: 1, c: 7 },
    { sym: 'Na', num: '11', col: '#f43f5e', r: 2, c: 0 },
    { sym: 'Mg', num: '12', col: '#f59e0b', r: 2, c: 1 },
    { sym: 'Si', num: '14', col: '#14b8a6', r: 2, c: 3 },
    { sym: 'S', num: '16', col: '#10b981', r: 2, c: 5 },
    { sym: 'Cl', num: '17', col: '#22d3ee', r: 2, c: 6 },
    { sym: 'K', num: '19', col: '#f43f5e', r: 3, c: 0 },
    { sym: 'Ca', num: '20', col: '#f59e0b', r: 3, c: 1 },
    { sym: 'Fe', num: '26', col: '#3b82f6', r: 3, c: 3 },
    { sym: 'Cu', num: '29', col: '#3b82f6', r: 3, c: 4 },
    { sym: 'Zn', num: '30', col: '#3b82f6', r: 3, c: 5 },
    { sym: 'I', num: '53', col: '#22d3ee', r: 3, c: 6 },
  ];

  const cw = 54;
  const ch = 54;
  const ox = 24;
  const oy = 60;

  elements.forEach((el) => {
    const x = ox + el.c * (cw + 4);
    const y = oy + el.r * (ch + 6);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(x, y, cw, ch);
    ctx.strokeStyle = el.col;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, cw, ch);
    ctx.fillStyle = el.col;
    ctx.font = 'bold 11px monospace';
    ctx.fillText(el.num, x + 5, y + 14);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 21px sans-serif';
    ctx.fillText(el.sym, x + 12, y + 40);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMoteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.4, 'rgba(125, 211, 252, 0.45)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCabinetHeaderTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#071124';
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 504, 88);
  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DISPLAY CABINET', 256, 36);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 17px monospace';
  ctx.fillText('SPECIMEN COLLECTION', 256, 70);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLabBlueprintTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#061224';
  ctx.fillRect(0, 0, 512, 320);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= 512; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 320);
    ctx.stroke();
  }
  for (let y = 0; y <= 320; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 496, 304);

  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('MOLECULAR & SEPARATION GUIDE', 26, 40);

  // H2O molecule diagram
  ctx.strokeStyle = '#7dd3fc';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(95, 165);
  ctx.lineTo(140, 130);
  ctx.lineTo(185, 165);
  ctx.stroke();

  ctx.fillStyle = '#f43f5e';
  ctx.beginPath();
  ctx.arc(140, 130, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('O', 133, 137);

  [95, 185].forEach((hx) => {
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(hx, 165, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('H', hx - 5, 170);
  });
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('H2O · SOLVENT', 88, 210);

  // CO2 linear diagram
  ctx.strokeStyle = '#a7f3d0';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(290, 145);
  ctx.lineTo(430, 145);
  ctx.stroke();
  [
    { x: 290, col: '#f43f5e', t: 'O' },
    { x: 360, col: '#34d399', t: 'C' },
    { x: 430, col: '#f43f5e', t: 'O' },
  ].forEach((n) => {
    ctx.fillStyle = n.col;
    ctx.beginPath();
    ctx.arc(n.x, 145, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(n.t, n.x - 6, 151);
  });
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('CO2 · GAS REACTION', 292, 210);

  // Separation methods footer
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('FILTRATION  |  EVAPORATION  |  MAGNETIC  |  DECANTING', 28, 275);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLabFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#091120';
  ctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#0d172a' : '#111d33';
      ctx.fillRect(x * 128 + 2, y * 128 + 2, 124, 124);
    }
  }
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

export class LabSceneManager {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  // Camera choreography
  private titleMode = true;
  private cameraTransitionActive = false;

  // Hero groups
  private apparatusGroup = new THREE.Group();
  private beakerGroup = new THREE.Group();
  private faceGroup = new THREE.Group();
  private leftPupil!: THREE.Mesh;
  private rightPupil!: THREE.Mesh;
  private leftEyelid!: THREE.Mesh;
  private rightEyelid!: THREE.Mesh;
  private leftBrow!: THREE.Mesh;
  private rightBrow!: THREE.Mesh;
  private mouthMesh!: THREE.Mesh;

  // Liquid & Reaction layers (Density tower + Wave uniforms)
  private honeyLayerMesh!: THREE.Mesh;
  private glycerinLayerMesh!: THREE.Mesh;
  private liquidMesh!: THREE.Mesh;
  private liquidMat!: THREE.MeshPhysicalMaterial;
  private meniscusMesh!: THREE.Mesh;
  private meniscusMat!: THREE.MeshPhysicalMaterial;
  private meniscusRimMesh!: THREE.Mesh;
  private meniscusRimMat!: THREE.MeshBasicMaterial;
  private oilLayerMesh!: THREE.Mesh;
  private oilMat!: THREE.MeshPhysicalMaterial;
  private foamMesh!: THREE.Mesh;
  private foamMat!: THREE.MeshStandardMaterial;
  private precipitateMesh!: THREE.Mesh;
  private precipitateMat!: THREE.MeshStandardMaterial;
  private crystalGroup = new THREE.Group();
  private waveUniforms = {
    uTime: { value: 0 },
    uVortex: { value: 0 },
  };

  // Burner flame & gauze glow
  private flameOuter!: THREE.Mesh;
  private flameInner!: THREE.Mesh;
  private flameLight!: THREE.PointLight;
  private ceramicGlowMat!: THREE.MeshStandardMaterial;

  // Interactive 3D Tools
  private stirRodGroup = new THREE.Group();
  private magnetGroup = new THREE.Group();
  private filterRigGroup = new THREE.Group();
  private filterResidueMesh!: THREE.Mesh;
  private filterFiltrateMesh!: THREE.Mesh;
  private filterDropletMesh!: THREE.Mesh;
  private separatorRigGroup = new THREE.Group();
  private separatorDropletMesh!: THREE.Mesh;
  private dropRingMesh!: THREE.Mesh;

  // Instanced particle systems
  private solidInstanced!: THREE.InstancedMesh;
  private solidParticles: ParticleItem[] = [];
  private readonly MAX_SOLIDS = 180;

  private bubbleInstanced!: THREE.InstancedMesh;
  private bubbles: BubbleItem[] = [];
  private readonly MAX_BUBBLES = 90;

  private steamInstanced!: THREE.InstancedMesh;
  private steamPuffs: SteamItem[] = [];
  private readonly MAX_STEAM = 48;

  // Pouring stream
  private pourStreamMesh!: THREE.Mesh;
  private pourStreamMat!: THREE.MeshStandardMaterial;
  private pourTimer = 0;

  // Tool animation timers
  private magnetTimer = 0;
  private filterTimer = 0;
  private separatorTimer = 0;
  private beakerBounce = 0;
  private blinkTimer = 3.2;

  // Latest state synced from React
  private latestState: BeakerState | null = null;
  private latestSnapshot: SimulationSnapshot | null = null;
  private isDraggingOver = false;
  private pointerNdc = new THREE.Vector2(0, 0);

  // Atmospheric background animations & Interactive 3D Display Cabinet
  private auroraUniforms = { uTime: { value: 0 } };
  private atomGroup = new THREE.Group();
  private atomRings: THREE.Mesh[] = [];
  private ambientMotes!: THREE.Points;
  private cabinetGroup = new THREE.Group();
  private leftDoorPivot = new THREE.Group();
  private rightDoorPivot = new THREE.Group();
  private cabinetHitMesh!: THREE.Mesh;
  private cabinetSlots: CabinetJarSlot[] = [];
  private cabinetOpen = false;
  private doorOpenProgress = 0;

  // Raycast interaction & 3D Jar Drag-to-Beaker
  private raycaster = new THREE.Raycaster();
  private callbacks: LabSceneCallbacks;
  private activeDragSlot: CabinetJarSlot | null = null;
  private activePointerId: number | null = null;
  private pointerDownScreen = new THREE.Vector2();
  private hasDraggedJar = false;
  private cameraPulledBackForDrag = false;
  private pendingCabinetTap = false;

  // Post-processing (GPU only)
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  // Disposables
  private disposableResources: Array<{ dispose: () => void }> = [];

  constructor(container: HTMLElement, callbacks: LabSceneCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060b18);
    this.scene.fog = new THREE.FogExp2(0x060b18, 0.013);

    // Studio environment reflection on all devices
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();
    this.disposableResources.push(envTarget);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const aspect = w / h;
    const isPortrait = aspect < 0.85;
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 70);
    // Frame thoughtfully for desktop left-lockup vs portrait mobile bottom-lockup
    if (isPortrait) {
      this.camera.position.set(0.3, 3.85, 10.2);
    } else {
      this.camera.position.set(-1.8, 3.9, 8.0);
    }

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(isPortrait ? 0 : -1.0, isPortrait ? 1.35 : 2.0, 0);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 10.6;
    this.controls.minPolarAngle = 0.3;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.06;
    this.controls.enablePan = false;
    this.controls.autoRotate = !this.isSoftwareGl;
    this.controls.autoRotateSpeed = 0.7;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.cameraTransitionActive = false;
    });

    this.setupLighting();
    this.buildLabEnvironment();
    this.buildHeroApparatus();
    this.buildParticleSystems();
    this.buildInteractiveTools();

    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.composer.setSize(w, h);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.36, 0.94);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.tick();
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposableResources.push(res);
    return res;
  }

  private setupLighting() {
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 0.95);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.05);
    keyLight.position.set(4.5, 9.5, 6.0);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 25;
    keyLight.shadow.camera.left = -6;
    keyLight.shadow.camera.right = 6;
    keyLight.shadow.camera.top = 6;
    keyLight.shadow.camera.bottom = -6;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.4);
    rimLight.position.set(-5.5, 6.5, -4.5);
    this.scene.add(rimLight);

    const accentFill = new THREE.PointLight(0xa855f7, 1.5, 14);
    accentFill.position.set(4.6, 4.2, -2.5);
    this.scene.add(accentFill);

    const cyanFill = new THREE.PointLight(0x22d3ee, 2.2, 13);
    cyanFill.position.set(-4.6, 4.2, -2.5);
    this.scene.add(cyanFill);

    // Studio softbox RectAreaLights for crisp curved glass & metal highlights (GPU only)
    if (!this.isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const warmSoftbox = new THREE.RectAreaLight(0xfff5e4, 2.6, 4.5, 2.6);
      warmSoftbox.position.set(3.8, 5.4, 4.6);
      warmSoftbox.lookAt(0, 1.8, 0);
      this.scene.add(warmSoftbox);

      const coolRimBox = new THREE.RectAreaLight(0x38bdf8, 2.4, 5.2, 2.2);
      coolRimBox.position.set(-4.8, 4.5, -3.6);
      coolRimBox.lookAt(0, 1.7, 0);
      this.scene.add(coolRimBox);
    }
  }

  private buildLabEnvironment() {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // 1. Central Laboratory Island Workbench (top at y = 0, base down to floor at y = -2.4)
    const benchTex = this.track(createBenchTexture());
    benchTex.anisotropy = maxAniso;
    const benchGeo = this.track(new THREE.BoxGeometry(11.4, 0.48, 5.2));
    const benchMat = this.track(
      new THREE.MeshStandardMaterial({
        map: benchTex,
        roughness: 0.3,
        metalness: 0.24,
      })
    );
    const bench = new THREE.Mesh(benchGeo, benchMat);
    bench.position.set(0, -0.24, 0);
    bench.receiveShadow = true;
    this.scene.add(bench);

    // Brushed titanium perimeter rails around the workbench top edge
    const benchTrimMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.9, roughness: 0.18 })
    );
    [-2.62, 2.62].forEach((zEdge) => {
      const rail = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(11.48, 0.09, 0.06)),
        benchTrimMat
      );
      rail.position.set(0, -0.02, zEdge);
      this.scene.add(rail);
    });
    [-5.72, 5.72].forEach((xEdge) => {
      const rail = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(0.06, 0.09, 5.28)),
        benchTrimMat
      );
      rail.position.set(xEdge, -0.02, 0);
      this.scene.add(rail);
    });

    const islandBaseMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.52, metalness: 0.42 })
    );
    const islandBase = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(10.6, 2.0, 4.4)),
      islandBaseMat
    );
    islandBase.position.set(0, -1.45, 0);
    this.scene.add(islandBase);

    const ledStripMat = this.track(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));

    // Cyan LED trim wrapping front and back edges of island bench + plinth floor accent
    [-2.64, 2.64].forEach((zEdge) => {
      const trim = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(11.35, 0.032, 0.025)),
        ledStripMat
      );
      trim.position.set(0, -0.08, zEdge);
      this.scene.add(trim);
    });
    [-2.22, 2.22].forEach((zPlinth) => {
      const plinthLed = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(10.64, 0.04, 0.04)),
        ledStripMat
      );
      plinthLed.position.set(0, -2.37, zPlinth);
      this.scene.add(plinthLed);
    });

    // Illuminated Induction & Measurement Base Plate beneath hero apparatus
    const obsidianDeck = new THREE.Mesh(
      this.track(new THREE.CircleGeometry(1.24, 48)),
      this.track(
        new THREE.MeshPhysicalMaterial({
          color: 0x091120,
          roughness: 0.08,
          metalness: 0.15,
          clearcoat: 1.0,
        })
      )
    );
    obsidianDeck.rotation.x = -Math.PI / 2;
    obsidianDeck.position.set(0, 0.012, 0);
    obsidianDeck.receiveShadow = true;
    this.scene.add(obsidianDeck);

    const brassTrimRing = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(1.36, 0.024, 14, 56)),
      this.track(
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.92, roughness: 0.18 })
      )
    );
    brassTrimRing.rotation.x = Math.PI / 2;
    brassTrimRing.position.set(0, 0.022, 0);
    this.scene.add(brassTrimRing);

    const padRing = new THREE.Mesh(
      this.track(new THREE.RingGeometry(1.25, 1.32, 56)),
      this.track(
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
        })
      )
    );
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.set(0, 0.016, 0);
    this.scene.add(padRing);

    // 2. Full 360-Degree Laboratory Room Floor & Ceiling
    const floorTex = this.track(createLabFloorTexture());
    floorTex.anisotropy = maxAniso;
    const labFloor = new THREE.Mesh(
      this.track(new THREE.PlaneGeometry(26, 26)),
      this.track(
        new THREE.MeshStandardMaterial({
          map: floorTex,
          roughness: 0.42,
          metalness: 0.22,
        })
      )
    );
    labFloor.rotation.x = -Math.PI / 2;
    labFloor.position.set(0, -2.4, 0);
    labFloor.receiveShadow = true;
    this.scene.add(labFloor);

    const ceiling = new THREE.Mesh(
      this.track(new THREE.PlaneGeometry(26, 26)),
      this.track(new THREE.MeshStandardMaterial({ color: 0x0b1324, roughness: 0.85 }))
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, 9.2, 0);
    this.scene.add(ceiling);

    // Overhead glowing LED light fixtures on ceiling
    const ceilingLightMat = this.track(new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));
    [
      [-3.5, -3.5],
      [3.5, -3.5],
      [-3.5, 3.5],
      [3.5, 3.5],
    ].forEach(([lx, lz]) => {
      const panel = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(3.2, 0.08, 0.7)),
        ceilingLightMat
      );
      panel.position.set(lx, 9.12, lz);
      this.scene.add(panel);
    });

    // 3. Shared Animated Aurora & Starfield Sky Shader Material (North & South Observatory Windows!)
    const skyBackdropMat = this.track(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: this.auroraUniforms.uTime,
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          varying vec2 vUv;

          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }

          void main() {
            vec2 uv = vUv;
            vec3 topCol = vec3(0.025, 0.055, 0.14);
            vec3 midCol = vec3(0.055, 0.13, 0.28);
            vec3 horCol = vec3(0.09, 0.24, 0.42);
            vec3 col = mix(horCol, midCol, smoothstep(0.0, 0.55, uv.y));
            col = mix(col, topCol, smoothstep(0.5, 1.0, uv.y));

            float wave1 = sin(uv.x * 5.2 + uTime * 0.42 + sin(uv.x * 2.1 - uTime * 0.25));
            float band1 = exp(-abs(uv.y - (0.58 + wave1 * 0.11)) * 9.0);
            float wave2 = cos(uv.x * 3.8 - uTime * 0.34);
            float band2 = exp(-abs(uv.y - (0.44 + wave2 * 0.09)) * 10.5);

            col += vec3(0.06, 0.65, 0.85) * band1 * 0.55;
            col += vec3(0.22, 0.88, 0.58) * band2 * 0.36;
            col += vec3(0.52, 0.26, 0.88) * band1 * band2 * 0.85;

            float cityStep = floor(uv.x * 34.0);
            float bHeight = 0.07 + hash(vec2(cityStep, 1.0)) * 0.11;
            if (uv.y < bHeight) {
              col = vec3(0.02, 0.035, 0.08);
              float winX = fract(uv.x * 34.0);
              float winY = fract(uv.y * 58.0);
              if (winX > 0.28 && winX < 0.72 && winY > 0.32 && winY < 0.72) {
                float lit = step(0.58, hash(vec2(cityStep, floor(uv.y * 58.0))));
                col += vec3(0.95, 0.78, 0.42) * lit * 0.42;
              }
            }

            vec2 starGrid = floor(uv * vec2(70.0, 40.0));
            vec2 starLocal = fract(uv * vec2(70.0, 40.0)) - 0.5;
            float starSeed = hash(starGrid);
            if (starSeed > 0.94 && uv.y > 0.26) {
              float d = length(starLocal);
              float twinkle = 0.55 + 0.45 * sin(uTime * 2.5 + starSeed * 40.0);
              col += vec3(0.85, 0.94, 1.0) * smoothstep(0.18, 0.0, d) * twinkle;
            }

            gl_FragColor = vec4(col, 1.0);
          }
        `,
        depthWrite: false,
      })
    );

    const wallTex = this.track(createLabTileWallTexture());
    wallTex.anisotropy = maxAniso;
    const wallMat = this.track(
      new THREE.MeshStandardMaterial({
        map: wallTex,
        roughness: 0.65,
        metalness: 0.12,
      })
    );
    const frameMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.25 })
    );
    const shelfMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.45, roughness: 0.38 })
    );

    const periodicTex = this.track(createPeriodicTableTexture());
    periodicTex.anisotropy = maxAniso;
    const periodicMat = this.track(
      new THREE.MeshStandardMaterial({
        map: periodicTex,
        emissive: 0x0ea5e9,
        emissiveMap: periodicTex,
        emissiveIntensity: 0.42,
        roughness: 0.35,
      })
    );

    const blueprintTex = this.track(createLabBlueprintTexture());
    blueprintTex.anisotropy = maxAniso;
    const blueprintMat = this.track(
      new THREE.MeshStandardMaterial({
        map: blueprintTex,
        emissive: 0x38bdf8,
        emissiveMap: blueprintTex,
        emissiveIntensity: 0.38,
        roughness: 0.35,
      })
    );

    // Helper to build an observatory wall (used for both North -Z front and South +Z back!)
    const buildObservatoryWall = (zPos: number, rotY: number) => {
      const wallGroup = new THREE.Group();
      wallGroup.position.set(0, 0, zPos);
      wallGroup.rotation.y = rotY;

      const leftSec = new THREE.Mesh(this.track(new THREE.PlaneGeometry(6.2, 12.2)), wallMat);
      leftSec.position.set(-9.4, 3.4, 0);
      const rightSec = new THREE.Mesh(this.track(new THREE.PlaneGeometry(6.2, 12.2)), wallMat);
      rightSec.position.set(9.4, 3.4, 0);
      const botSec = new THREE.Mesh(this.track(new THREE.PlaneGeometry(13.2, 4.4)), wallMat);
      botSec.position.set(0, -0.3, 0);
      const topSec = new THREE.Mesh(this.track(new THREE.PlaneGeometry(13.2, 2.8)), wallMat);
      topSec.position.set(0, 8.2, 0);
      wallGroup.add(leftSec, rightSec, botSec, topSec);

      const skyWindow = new THREE.Mesh(
        this.track(new THREE.PlaneGeometry(13.2, 5.4)),
        skyBackdropMat
      );
      skyWindow.position.set(0, 4.35, -0.22);
      wallGroup.add(skyWindow);

      const topBar = new THREE.Mesh(this.track(new THREE.BoxGeometry(13.0, 0.2, 0.28)), frameMat);
      topBar.position.set(0, 6.85, 0.05);
      const botBar = new THREE.Mesh(this.track(new THREE.BoxGeometry(13.0, 0.2, 0.36)), frameMat);
      botBar.position.set(0, 1.85, 0.08);
      wallGroup.add(topBar, botBar);

      [-6.4, -2.15, 2.15, 6.4].forEach((mx) => {
        const mullion = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.18, 5.1, 0.26)),
          frameMat
        );
        mullion.position.set(mx, 4.35, 0.06);
        wallGroup.add(mullion);
      });

      // Side illuminated posters (Periodic Table on left, Molecular Blueprint on right)
      const leftPoster = new THREE.Mesh(this.track(new THREE.PlaneGeometry(3.8, 2.35)), periodicMat);
      leftPoster.position.set(-9.3, 4.4, 0.08);
      const rightPoster = new THREE.Mesh(
        this.track(new THREE.PlaneGeometry(3.8, 2.35)),
        blueprintMat
      );
      rightPoster.position.set(9.3, 4.4, 0.08);
      wallGroup.add(leftPoster, rightPoster);

      // Floating LED reagent shelves on left & right of observatory window
      [-9.3, 9.3].forEach((sx, sideIdx) => {
        const shelf = new THREE.Mesh(this.track(new THREE.BoxGeometry(4.0, 0.18, 1.2)), shelfMat);
        shelf.position.set(sx, 2.25, 0.62);
        const strip = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(3.8, 0.04, 0.05)),
          ledStripMat
        );
        strip.position.set(sx, 2.16, 1.19);
        wallGroup.add(shelf, strip);

        const flaskColors =
          sideIdx === 0 ? [0x0284c7, 0x10b981, 0xf59e0b] : [0x8b5cf6, 0x06b6d4, 0xf43f5e];
        flaskColors.forEach((col, fi) => {
          const bBody = new THREE.Mesh(
            this.track(new THREE.CylinderGeometry(0.24, 0.3, 0.72, 16)),
            this.track(
              new THREE.MeshStandardMaterial({
                color: col,
                emissive: col,
                emissiveIntensity: 0.4,
                transparent: true,
                opacity: 0.85,
                roughness: 0.15,
              })
            )
          );
          bBody.position.set(sx - 1.15 + fi * 1.15, 2.7, 0.62);
          wallGroup.add(bBody);
        });
      });

      this.scene.add(wallGroup);
    };

    // Build BOTH North (-Z, frontground) and South (+Z, behind camera!) observatory walls
    buildObservatoryWall(-12.2, 0);
    buildObservatoryWall(12.2, Math.PI);

    // Build West (-X) and East (+X) Laboratory Walls with pilasters, LED coving, & display boards
    const buildSideWall = (xPos: number, rotY: number) => {
      const sideGroup = new THREE.Group();
      sideGroup.position.set(xPos, 0, 0);
      sideGroup.rotation.y = rotY;

      const panel = new THREE.Mesh(this.track(new THREE.PlaneGeometry(24.6, 12.2)), wallMat);
      panel.position.set(0, 3.4, 0);
      sideGroup.add(panel);

      // Glowing horizontal LED cove bar
      const coveLed = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(23.5, 0.06, 0.08)),
        ledStripMat
      );
      coveLed.position.set(0, 6.8, 0.06);
      sideGroup.add(coveLed);

      // Vertical architectural pilasters
      [-8.0, -2.8, 2.8, 8.0].forEach((px) => {
        const pilaster = new THREE.Mesh(
          this.track(new THREE.BoxGeometry(0.32, 11.6, 0.28)),
          frameMat
        );
        pilaster.position.set(px, 3.4, 0.14);
        sideGroup.add(pilaster);
      });

      // Illuminated Reference Boards & Countertop Cabinets along side walls
      const boardA = new THREE.Mesh(this.track(new THREE.PlaneGeometry(4.2, 2.6)), blueprintMat);
      boardA.position.set(-5.4, 4.3, 0.08);
      const boardB = new THREE.Mesh(this.track(new THREE.PlaneGeometry(4.2, 2.6)), periodicMat);
      boardB.position.set(5.4, 4.3, 0.08);
      sideGroup.add(boardA, boardB);

      // Lab storage counter along side wall
      const sideCounter = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(10.5, 2.6, 1.4)),
        islandBaseMat
      );
      sideCounter.position.set(0, -1.1, 0.72);
      const counterTop = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(10.7, 0.14, 1.55)),
        shelfMat
      );
      counterTop.position.set(0, 0.24, 0.72);
      sideGroup.add(sideCounter, counterTop);

      // Glowing showcase flasks on side wall counter
      [-3.4, -1.7, 0, 1.7, 3.4].forEach((fx, i) => {
        const cols = [0x38bdf8, 0xf59e0b, 0x10b981, 0xa855f7, 0xf43f5e];
        const jar = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.24, 0.34, 0.85, 16)),
          this.track(
            new THREE.MeshStandardMaterial({
              color: cols[i],
              emissive: cols[i],
              emissiveIntensity: 0.42,
              transparent: true,
              opacity: 0.85,
              roughness: 0.14,
            })
          )
        );
        jar.position.set(fx, 0.73, 0.72);
        sideGroup.add(jar);
      });

      this.scene.add(sideGroup);
    };

    buildSideWall(-12.2, Math.PI / 2);
    buildSideWall(12.2, -Math.PI / 2);

    // 4. Benchtop Props: Mortar & Pestle + Spinning 3D Atom (Left) + Science Ahead Book 8 + Succulent
    const mortarGroup = new THREE.Group();
    const mortarMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 })
    );
    const mortarPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.3, 0),
      new THREE.Vector2(0.42, 0.38),
      new THREE.Vector2(0.35, 0.38),
      new THREE.Vector2(0.24, 0.09),
      new THREE.Vector2(0, 0.09),
    ];
    const mortar = new THREE.Mesh(
      this.track(new THREE.LatheGeometry(mortarPts, 24)),
      mortarMat
    );
    const pestle = new THREE.Mesh(
      this.track(new THREE.CapsuleGeometry(0.07, 0.44, 6, 12)),
      mortarMat
    );
    pestle.position.set(0.11, 0.34, 0);
    pestle.rotation.z = -0.55;
    mortarGroup.add(mortar, pestle);
    mortarGroup.position.set(-2.95, 0, -1.25);
    this.scene.add(mortarGroup);

    // Science Ahead Book 8 prop on left-back bench
    const bookGroup = new THREE.Group();
    const bookTex = this.track(createBookCoverTexture());
    bookTex.anisotropy = maxAniso;
    const bookGeo = this.track(new THREE.BoxGeometry(0.85, 1.05, 0.22));
    const bookCoverMat = this.track(
      new THREE.MeshStandardMaterial({ map: bookTex, roughness: 0.45 })
    );
    const bookPagesMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 })
    );
    const bookMesh = new THREE.Mesh(bookGeo, [
      bookPagesMat,
      bookCoverMat,
      bookPagesMat,
      bookPagesMat,
      bookCoverMat,
      bookCoverMat,
    ]);
    bookMesh.position.y = 0.525;
    bookGroup.add(bookMesh);
    bookGroup.position.set(-4.35, 0, -0.35);
    bookGroup.rotation.y = 0.48;
    this.scene.add(bookGroup);

    // Illuminated 3D Atomic Orbit Sculpture on brass pedestal (left-back bench)
    const pedestalMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.85, roughness: 0.22 })
    );
    const pedestal = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.34, 0.44, 0.16, 20)),
      pedestalMat
    );
    pedestal.position.set(-4.15, 0.08, -1.65);
    const stem = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.04, 0.05, 0.72, 12)),
      pedestalMat
    );
    stem.position.set(-4.15, 0.5, -1.65);
    this.scene.add(pedestal, stem);

    this.atomGroup.position.set(-4.15, 1.38, -1.65);
    const nucleus = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.16, 18, 16)),
      this.track(
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0ea5e9,
          emissiveIntensity: 1.4,
          roughness: 0.2,
        })
      )
    );
    this.atomGroup.add(nucleus);

    const orbitMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.75,
        metalness: 0.6,
        roughness: 0.2,
      })
    );
    const electronMat = this.track(new THREE.MeshBasicMaterial({ color: 0xfde047 }));
    const ringTilts: Array<[number, number, number]> = [
      [0.45, 0.2, 0],
      [-0.55, 0.9, 0.4],
      [0.2, -0.75, 1.1],
    ];
    ringTilts.forEach(([rx, ry, rz]) => {
      const orbitRing = new THREE.Mesh(
        this.track(new THREE.TorusGeometry(0.62, 0.016, 10, 40)),
        orbitMat
      );
      orbitRing.rotation.set(rx, ry, rz);
      const electron = new THREE.Mesh(
        this.track(new THREE.SphereGeometry(0.055, 12, 10)),
        electronMat
      );
      electron.position.set(0.62, 0, 0);
      orbitRing.add(electron);
      this.atomRings.push(orbitRing);
      this.atomGroup.add(orbitRing);
    });
    this.scene.add(this.atomGroup);

    // 5. Interactive 3D Glass Display Cabinet on right side of island bench
    const cabinetGroup = this.cabinetGroup;
    cabinetGroup.position.set(3.65, 0, -1.35);
    cabinetGroup.rotation.y = -0.36;

    const cabFrameMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.3 })
    );
    const cabBackMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x0b1324, roughness: 0.55, metalness: 0.3 })
    );
    const cabHandleMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.9, roughness: 0.18 })
    );
    const cabGlassMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xe0f2fe,
        roughness: 0.08,
        transparent: true,
        opacity: 0.14,
        clearcoat: 0.8,
        depthWrite: false,
      })
    );

    // Base plinth & top crown
    const cabBase = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(2.25, 0.16, 0.92)),
      cabFrameMat
    );
    cabBase.position.y = 0.08;
    const cabTop = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(2.25, 0.18, 0.92)),
      cabFrameMat
    );
    cabTop.position.y = 2.46;
    const cabBack = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(2.16, 2.24, 0.06)),
      cabBackMat
    );
    cabBack.position.set(0, 1.28, -0.4);
    cabinetGroup.add(cabBase, cabTop, cabBack);

    // Invisible hit collider on cabinet body for easy tapping/clicking to inspect inside
    this.cabinetHitMesh = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(2.3, 2.75, 1.05)),
      this.track(
        new THREE.MeshBasicMaterial({
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      )
    );
    this.cabinetHitMesh.position.set(0, 1.4, 0);
    cabinetGroup.add(this.cabinetHitMesh);

    // 4 Corner pillars
    [
      [-1.06, 0.4],
      [1.06, 0.4],
      [-1.06, -0.4],
      [1.06, -0.4],
    ].forEach(([cx, cz]) => {
      const post = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(0.1, 2.26, 0.1)),
        cabFrameMat
      );
      post.position.set(cx, 1.28, cz);
      cabinetGroup.add(post);
    });

    // Double Hinged Front Glass Doors (swing open smoothly to interact inside!)
    this.leftDoorPivot.position.set(-1.02, 1.28, 0.44);
    const leftDoorGlass = new THREE.Mesh(
      this.track(new THREE.PlaneGeometry(1.01, 2.18)),
      cabGlassMat
    );
    leftDoorGlass.position.set(0.505, 0, 0);
    leftDoorGlass.renderOrder = 14;
    const leftDoorHandle = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.04, 0.48, 0.045)),
      cabHandleMat
    );
    leftDoorHandle.position.set(0.94, 0, 0.02);
    this.leftDoorPivot.add(leftDoorGlass, leftDoorHandle);
    cabinetGroup.add(this.leftDoorPivot);

    this.rightDoorPivot.position.set(1.02, 1.28, 0.44);
    const rightDoorGlass = new THREE.Mesh(
      this.track(new THREE.PlaneGeometry(1.01, 2.18)),
      cabGlassMat
    );
    rightDoorGlass.position.set(-0.505, 0, 0);
    rightDoorGlass.renderOrder = 14;
    const rightDoorHandle = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.04, 0.48, 0.045)),
      cabHandleMat
    );
    rightDoorHandle.position.set(-0.94, 0, 0.02);
    this.rightDoorPivot.add(rightDoorGlass, rightDoorHandle);
    cabinetGroup.add(this.rightDoorPivot);

    [-1.08, 1.08].forEach((sx) => {
      const sideGlass = new THREE.Mesh(
        this.track(new THREE.PlaneGeometry(0.76, 2.2)),
        cabGlassMat
      );
      sideGlass.position.set(sx, 1.28, 0);
      sideGlass.rotation.y = Math.PI / 2;
      sideGlass.renderOrder = 14;
      cabinetGroup.add(sideGlass);
    });

    // Header Plaque ("LEMARI KOLEKSI")
    const cabTex = this.track(createCabinetHeaderTexture());
    cabTex.anisotropy = maxAniso;
    const cabSign = new THREE.Mesh(
      this.track(new THREE.PlaneGeometry(1.9, 0.34)),
      this.track(
        new THREE.MeshStandardMaterial({
          map: cabTex,
          emissive: 0x0ea5e9,
          emissiveMap: cabTex,
          emissiveIntensity: 0.45,
          roughness: 0.3,
        })
      )
    );
    cabSign.position.set(0, 2.74, 0.32);
    cabinetGroup.add(cabSign);

    // 3 Glass Display Shelves + LED strips inside Lemari
    const shelfHeights = [0.22, 0.94, 1.66];
    shelfHeights.forEach((sy) => {
      const gShelf = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(2.04, 0.04, 0.76)),
        cabGlassMat
      );
      gShelf.position.set(0, sy, 0);
      const led = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(1.95, 0.025, 0.03)),
        ledStripMat
      );
      led.position.set(0, sy + 0.64, -0.35);
      cabinetGroup.add(gShelf, led);
    });

    // Pre-allocate 12 reusable 3D Specimen Jar slots (4 per shelf × 3 shelves)
    const jarGlassGeo = this.track(new THREE.CylinderGeometry(0.14, 0.15, 0.46, 16));
    const jarNeckGeo = this.track(new THREE.CylinderGeometry(0.06, 0.08, 0.1, 12));
    const jarCapGeo = this.track(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 12));
    const jarLiqGeo = this.track(new THREE.CylinderGeometry(0.125, 0.135, 0.28, 14));
    const jarOilGeo = this.track(new THREE.CylinderGeometry(0.124, 0.124, 0.07, 14));
    const jarBaseGeo = this.track(new THREE.CylinderGeometry(0.128, 0.134, 0.09, 14));
    const jarCrystalGeo = this.track(new THREE.OctahedronGeometry(0.06, 0));

    const jarGlassMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.08,
        transparent: true,
        opacity: 0.25,
        clearcoat: 0.85,
        depthWrite: false,
      })
    );
    const jarCapMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.65 })
    );

    const jarHitGeo = this.track(new THREE.CylinderGeometry(0.22, 0.22, 0.64, 10));
    const jarHitMat = this.track(
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    const jarLabelGeo = this.track(
      new THREE.CylinderGeometry(0.151, 0.157, 0.22, 18, 1, true, -1.1, 2.2)
    );

    for (let row = 0; row < 3; row++) {
      // Top shelf first (index 0..3 at top, 4..7 middle, 8..11 bottom)
      const baseShelfY = shelfHeights[2 - row] + 0.02;
      for (let col = 0; col < 4; col++) {
        const jarGroup = new THREE.Group();
        const homePos = new THREE.Vector3(-0.69 + col * 0.46, baseShelfY, 0.04);
        jarGroup.position.copy(homePos);
        jarGroup.visible = false;

        const hitMesh = new THREE.Mesh(jarHitGeo, jarHitMat);
        hitMesh.position.y = 0.3;

        const bottle = new THREE.Mesh(jarGlassGeo, jarGlassMat);
        bottle.position.y = 0.23;
        bottle.renderOrder = 13;
        const neck = new THREE.Mesh(jarNeckGeo, jarGlassMat);
        neck.position.y = 0.5;
        const cap = new THREE.Mesh(jarCapGeo, jarCapMat);
        cap.position.y = 0.56;

        const labelMat = this.track(
          new THREE.MeshBasicMaterial({
            color: 0xffffff,
            toneMapped: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
          })
        );
        const labelMesh = new THREE.Mesh(jarLabelGeo, labelMat);
        labelMesh.position.y = 0.22;
        labelMesh.renderOrder = 16;

        const tagMat = this.track(
          new THREE.SpriteMaterial({
            transparent: true,
            opacity: 0,
            depthTest: false,
            toneMapped: false,
          })
        );
        const tagSprite = new THREE.Sprite(tagMat);
        tagSprite.position.set(0, 0.7, 0.05);
        tagSprite.scale.set(0.56, 0.14, 1);
        tagSprite.renderOrder = 20;

        const liqMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: 0x0ea5e9,
            emissiveIntensity: 0.34,
            transparent: true,
            opacity: 0.88,
            roughness: 0.14,
          })
        );
        const liquidMesh = new THREE.Mesh(jarLiqGeo, liqMat);
        liquidMesh.position.y = 0.17;

        const oilMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xf59e0b,
            transparent: true,
            opacity: 0.92,
            roughness: 0.1,
          })
        );
        const oilMesh = new THREE.Mesh(jarOilGeo, oilMat);
        oilMesh.position.y = 0.34;
        oilMesh.visible = false;

        const baseMat = this.track(
          new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.35 })
        );
        const baseLayerMesh = new THREE.Mesh(jarBaseGeo, baseMat);
        baseLayerMesh.position.y = 0.07;
        baseLayerMesh.visible = false;

        const crystalMat = this.track(
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 })
        );
        const crystalMesh = new THREE.Mesh(jarCrystalGeo, crystalMat);
        crystalMesh.position.y = 0.08;
        crystalMesh.visible = false;

        jarGroup.add(
          hitMesh,
          liquidMesh,
          baseLayerMesh,
          oilMesh,
          crystalMesh,
          bottle,
          neck,
          cap,
          labelMesh,
          tagSprite
        );
        cabinetGroup.add(jarGroup);

        this.cabinetSlots.push({
          group: jarGroup,
          hitMesh,
          homePos,
          mixture: null,
          renderedKey: '',
          labelMesh,
          labelMat,
          labelTexture: null,
          tagSprite,
          tagMat,
          tagTexture: null,
          liquidMesh,
          liquidMat: liqMat,
          oilMesh,
          baseLayerMesh,
          baseLayerMat: baseMat,
          crystalMesh,
          crystalMat,
        });
      }
    }

    const cabInnerLight = new THREE.PointLight(0x38bdf8, 0.72, 3.8);
    cabInnerLight.position.set(0, 1.45, 0.12);
    cabinetGroup.add(cabInnerLight);

    this.scene.add(cabinetGroup);

    // 6. Ambient floating laboratory light motes across the room
    const moteCount = 110;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 18;
      motePos[i * 3 + 1] = 0.3 + Math.random() * 7.2;
      motePos[i * 3 + 2] = (Math.random() - 0.5) * 18;
    }
    const moteGeo = this.track(new THREE.BufferGeometry());
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteTex = this.track(createMoteTexture());
    const moteMat = this.track(
      new THREE.PointsMaterial({
        map: moteTex,
        size: 0.16,
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.ambientMotes = new THREE.Points(moteGeo, moteMat);
    this.scene.add(this.ambientMotes);

    // Soft contact shadow under main apparatus (offset by 0.02 to prevent Z-fighting)
    const shadowTex = this.track(createContactShadowTexture());
    const shadowPlane = new THREE.Mesh(
      this.track(new THREE.PlaneGeometry(4.0, 4.0)),
      this.track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.85,
        })
      )
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0, 0.02, 0);
    this.scene.add(shadowPlane);
  }

  private buildHeroApparatus() {
    this.scene.add(this.apparatusGroup);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // 1. Tripod Stand & Woven Wire Gauze
    const metalMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x64748b,
        metalness: 0.88,
        roughness: 0.22,
      })
    );
    const ringGeo = this.track(new THREE.TorusGeometry(1.05, 0.055, 16, 40));
    const ring = new THREE.Mesh(ringGeo, metalMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.02;
    ring.castShadow = !this.isSoftwareGl;
    this.apparatusGroup.add(ring);

    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.35;
      const legGeo = this.track(new THREE.CylinderGeometry(0.042, 0.048, 1.15, 12));
      const leg = new THREE.Mesh(legGeo, metalMat);
      leg.position.set(Math.cos(a) * 1.12, 0.52, Math.sin(a) * 1.12);
      leg.rotation.z = Math.cos(a) * 0.22;
      leg.rotation.x = -Math.sin(a) * 0.22;
      leg.castShadow = !this.isSoftwareGl;
      this.apparatusGroup.add(leg);
    }

    const gauzeTex = this.track(createWireGauzeTexture());
    gauzeTex.anisotropy = maxAniso;
    const gauzeGeo = this.track(new THREE.CylinderGeometry(1.08, 1.08, 0.035, 32));
    const gauzeMat = this.track(
      new THREE.MeshStandardMaterial({
        map: gauzeTex,
        metalness: 0.72,
        roughness: 0.42,
      })
    );
    const gauze = new THREE.Mesh(gauzeGeo, gauzeMat);
    gauze.position.y = 1.06;
    gauze.receiveShadow = true;
    this.apparatusGroup.add(gauze);

    // Ceramic center on gauze
    const ceramicGeo = this.track(new THREE.CylinderGeometry(0.64, 0.64, 0.042, 24));
    this.ceramicGlowMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.88,
        emissive: 0xf97316,
        emissiveIntensity: 0,
      })
    );
    const ceramic = new THREE.Mesh(ceramicGeo, this.ceramicGlowMat);
    ceramic.position.y = 1.062;
    this.apparatusGroup.add(ceramic);

    // 2. 3D Bunsen Burner
    const burnerGroup = new THREE.Group();
    const baseMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.55, roughness: 0.45 })
    );
    const brassMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.9, roughness: 0.2 })
    );
    const burnerBase = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.32, 0.44, 0.1, 24)),
      baseMat
    );
    burnerBase.position.y = 0.05;
    const collar = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.115, 0.115, 0.14, 18)),
      brassMat
    );
    collar.position.y = 0.17;
    const tube = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.075, 0.085, 0.44, 18)),
      metalMat
    );
    tube.position.y = 0.42;
    const nozzle = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.035, 0.035, 0.28, 12)),
      brassMat
    );
    nozzle.rotation.z = Math.PI / 2;
    nozzle.position.set(0.22, 0.14, 0);
    burnerGroup.add(burnerBase, collar, tube, nozzle);

    const outerFlameGeo = this.track(new THREE.ConeGeometry(0.15, 0.46, 18));
    outerFlameGeo.translate(0, 0.23, 0);
    const outerFlameMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.flameOuter = new THREE.Mesh(outerFlameGeo, outerFlameMat);
    this.flameOuter.position.y = 0.63;
    this.flameOuter.visible = false;

    const innerFlameGeo = this.track(new THREE.ConeGeometry(0.09, 0.3, 18));
    innerFlameGeo.translate(0, 0.15, 0);
    const innerFlameMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.flameInner = new THREE.Mesh(innerFlameGeo, innerFlameMat);
    this.flameInner.position.y = 0.63;
    this.flameInner.visible = false;

    this.flameLight = new THREE.PointLight(0xf97316, 0, 5.5);
    this.flameLight.position.set(0, 0.82, 0);
    burnerGroup.add(this.flameOuter, this.flameInner, this.flameLight);
    this.apparatusGroup.add(burnerGroup);

    // 3. Hero Borosilicate Glass Beaker (y = 1.08)
    this.beakerGroup.position.set(0, 1.08, 0);
    this.apparatusGroup.add(this.beakerGroup);

    const lathePoints = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.84, 0.0),
      new THREE.Vector2(0.95, 0.1),
      new THREE.Vector2(0.95, 2.28),
      new THREE.Vector2(1.06, 2.42),
      new THREE.Vector2(1.01, 2.45),
      new THREE.Vector2(0.9, 2.29),
      new THREE.Vector2(0.9, 0.12),
      new THREE.Vector2(0.82, 0.05),
      new THREE.Vector2(0.0, 0.05),
    ];
    const beakerGeo = this.track(new THREE.LatheGeometry(lathePoints, 48));
    const glassMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xf0f9ff,
        metalness: 0.02,
        roughness: 0.04,
        transmission: this.isSoftwareGl ? 0 : 0.92,
        transparent: true,
        opacity: this.isSoftwareGl ? 0.2 : 1.0,
        ior: 1.52,
        thickness: 0.22,
        attenuationColor: new THREE.Color(0xdbeafe),
        attenuationDistance: 2.4,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        specularIntensity: 1.0,
        envMapIntensity: 1.15,
        depthWrite: false,
      })
    );
    const beakerMesh = new THREE.Mesh(beakerGeo, glassMat);
    beakerMesh.renderOrder = 10;
    beakerMesh.castShadow = !this.isSoftwareGl;
    this.beakerGroup.add(beakerMesh);

    const scaleTex = this.track(createBeakerScaleTexture());
    scaleTex.anisotropy = maxAniso;
    const scaleGeo = this.track(
      new THREE.CylinderGeometry(0.956, 0.956, 2.05, 40, 1, true, -0.8, 1.6)
    );
    const scaleMat = this.track(
      new THREE.MeshBasicMaterial({
        map: scaleTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const scaleMesh = new THREE.Mesh(scaleGeo, scaleMat);
    scaleMesh.position.y = 1.15;
    scaleMesh.rotation.y = 0.25;
    scaleMesh.renderOrder = 11;
    this.beakerGroup.add(scaleMesh);

    // 4. Expressive Lively Face
    this.buildBeakerFace();

    // 5. Multi-Layer Liquid Density Tower + Wave Shader
    const honeyGeo = this.track(new THREE.CylinderGeometry(0.87, 0.87, 1.0, 36));
    honeyGeo.translate(0, 0.5, 0);
    this.honeyLayerMesh = new THREE.Mesh(
      honeyGeo,
      this.track(
        new THREE.MeshPhysicalMaterial({
          color: 0xb45309,
          roughness: 0.15,
          transparent: true,
          opacity: 0.96,
          clearcoat: 0.85,
          depthWrite: false,
        })
      )
    );
    this.honeyLayerMesh.position.y = 0.06;
    this.honeyLayerMesh.visible = false;
    this.honeyLayerMesh.renderOrder = 1;
    this.beakerGroup.add(this.honeyLayerMesh);

    const glyGeo = this.track(new THREE.CylinderGeometry(0.87, 0.87, 1.0, 36));
    glyGeo.translate(0, 0.5, 0);
    this.glycerinLayerMesh = new THREE.Mesh(
      glyGeo,
      this.track(
        new THREE.MeshPhysicalMaterial({
          color: 0x94a3b8,
          roughness: 0.1,
          transparent: true,
          opacity: 0.84,
          clearcoat: 1.0,
          depthWrite: false,
        })
      )
    );
    this.glycerinLayerMesh.visible = false;
    this.glycerinLayerMesh.renderOrder = 2;
    this.beakerGroup.add(this.glycerinLayerMesh);

    const liqGeo = this.track(new THREE.CylinderGeometry(0.87, 0.87, 1.0, 40, 12));
    liqGeo.translate(0, 0.5, 0);
    this.liquidMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0x0ea5e9,
        roughness: 0.12,
        metalness: 0.0,
        transparent: true,
        opacity: 0.78,
        clearcoat: 0.85,
        depthWrite: false,
      })
    );
    this.liquidMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.waveUniforms.uTime;
      shader.uniforms.uVortex = this.waveUniforms.uVortex;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;
           uniform float uVortex;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float rDist = length(transformed.xz);
           float topMask = smoothstep(0.65, 1.0, transformed.y);
           float ripple = sin(rDist * 10.0 - uTime * 5.0) * 0.015 * (0.35 + uVortex * 1.4);
           float vortexDip = -uVortex * 0.16 * (1.0 - smoothstep(0.0, 0.85, rDist));
           transformed.y += topMask * (ripple + vortexDip);`
        );
    };
    this.liquidMesh = new THREE.Mesh(liqGeo, this.liquidMat);
    this.liquidMesh.position.y = 0.06;
    this.liquidMesh.scale.set(1, 0.001, 1);
    this.liquidMesh.visible = false;
    this.liquidMesh.renderOrder = 3;
    this.beakerGroup.add(this.liquidMesh);

    const menGeo = this.track(new THREE.CircleGeometry(0.868, 40));
    this.meniscusMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        roughness: 0.08,
        transparent: true,
        opacity: 0.84,
        clearcoat: 1.0,
      })
    );
    this.meniscusMesh = new THREE.Mesh(menGeo, this.meniscusMat);
    this.meniscusMesh.rotation.x = -Math.PI / 2;
    this.meniscusMesh.visible = false;
    this.meniscusMesh.renderOrder = 4;
    this.beakerGroup.add(this.meniscusMesh);

    const rimGeo = this.track(new THREE.TorusGeometry(0.865, 0.016, 10, 44));
    this.meniscusRimMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.72,
      })
    );
    this.meniscusRimMesh = new THREE.Mesh(rimGeo, this.meniscusRimMat);
    this.meniscusRimMesh.rotation.x = Math.PI / 2;
    this.meniscusRimMesh.visible = false;
    this.meniscusRimMesh.renderOrder = 5;
    this.beakerGroup.add(this.meniscusRimMesh);

    // Floating Oil Layer
    const oilGeo = this.track(new THREE.CylinderGeometry(0.865, 0.865, 0.24, 36));
    oilGeo.translate(0, 0.12, 0);
    this.oilMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xf59e0b,
        roughness: 0.06,
        transparent: true,
        opacity: 0.94,
        clearcoat: 1.0,
        iridescence: 0.8,
        iridescenceIOR: 1.38,
        depthWrite: false,
      })
    );
    this.oilLayerMesh = new THREE.Mesh(oilGeo, this.oilMat);
    this.oilLayerMesh.visible = false;
    this.oilLayerMesh.renderOrder = 5;
    this.beakerGroup.add(this.oilLayerMesh);

    // Effervescent Foam Cap
    const foamGeo = this.track(new THREE.CylinderGeometry(0.86, 0.86, 0.22, 28));
    foamGeo.translate(0, 0.11, 0);
    this.foamMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        transparent: true,
        opacity: 0.92,
      })
    );
    this.foamMesh = new THREE.Mesh(foamGeo, this.foamMat);
    this.foamMesh.visible = false;
    this.foamMesh.renderOrder = 6;
    this.beakerGroup.add(this.foamMesh);

    // Settled Precipitate Mound
    const precGeo = this.track(new THREE.CylinderGeometry(0.84, 0.86, 0.18, 28));
    precGeo.translate(0, 0.09, 0);
    this.precipitateMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x2dd4bf,
        roughness: 0.9,
        transparent: true,
        opacity: 0.94,
      })
    );
    this.precipitateMesh = new THREE.Mesh(precGeo, this.precipitateMat);
    this.precipitateMesh.position.y = 0.06;
    this.precipitateMesh.visible = false;
    this.precipitateMesh.renderOrder = 1;
    this.beakerGroup.add(this.precipitateMesh);

    // Crystallization Cluster on beaker floor
    const crystalGeo = this.track(new THREE.OctahedronGeometry(0.11, 0));
    const crystalMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.1,
        metalness: 0.15,
        clearcoat: 1.0,
        iridescence: 0.7,
        iridescenceIOR: 1.45,
        envMapIntensity: 1.35,
      })
    );
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const r = 0.15 + (i % 3) * 0.22;
      const cMesh = new THREE.Mesh(crystalGeo, crystalMat);
      cMesh.position.set(Math.cos(a) * r, 0.09, Math.sin(a) * r);
      cMesh.rotation.set(i * 0.7, i * 1.1, i * 0.4);
      const s = 0.7 + (i % 4) * 0.25;
      cMesh.scale.set(s, s * 1.35, s);
      this.crystalGroup.add(cMesh);
    }
    this.crystalGroup.visible = false;
    this.beakerGroup.add(this.crystalGroup);

    // Drag-and-drop target ring
    const dropGeo = this.track(new THREE.RingGeometry(1.18, 1.34, 48));
    const dropMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.0,
      })
    );
    this.dropRingMesh = new THREE.Mesh(dropGeo, dropMat);
    this.dropRingMesh.rotation.x = -Math.PI / 2;
    this.dropRingMesh.position.y = 1.12;
    this.apparatusGroup.add(this.dropRingMesh);
  }

  private buildBeakerFace() {
    this.faceGroup.position.set(0, 1.88, 0.96);
    this.beakerGroup.add(this.faceGroup);

    const scleraMat = this.track(
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, clearcoat: 1.0 })
    );
    const pupilMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0x0f172a,
        roughness: 0.05,
        metalness: 0.1,
        clearcoat: 1.0,
      })
    );
    const lidMat = this.track(new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.4 }));
    const browMat = this.track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 }));

    const eyeGeo = this.track(new THREE.SphereGeometry(0.14, 22, 18));
    const pupilGeo = this.track(new THREE.SphereGeometry(0.068, 18, 14));
    const lidGeo = this.track(
      new THREE.SphereGeometry(0.145, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2)
    );
    const browGeo = this.track(new THREE.CapsuleGeometry(0.025, 0.14, 4, 8));

    const leftEye = new THREE.Mesh(eyeGeo, scleraMat);
    leftEye.position.set(-0.22, 0, 0);
    leftEye.scale.set(1, 1.08, 0.72);
    const rightEye = new THREE.Mesh(eyeGeo, scleraMat);
    rightEye.position.set(0.22, 0, 0);
    rightEye.scale.set(1, 1.08, 0.72);

    this.leftPupil = new THREE.Mesh(pupilGeo, pupilMat);
    this.leftPupil.position.set(-0.22, 0, 0.075);
    this.rightPupil = new THREE.Mesh(pupilGeo, pupilMat);
    this.rightPupil.position.set(0.22, 0, 0.075);

    this.leftEyelid = new THREE.Mesh(lidGeo, lidMat);
    this.leftEyelid.position.set(-0.22, 0.01, 0);
    this.leftEyelid.rotation.x = -Math.PI * 0.45;
    this.rightEyelid = new THREE.Mesh(lidGeo, lidMat);
    this.rightEyelid.position.set(0.22, 0.01, 0);
    this.rightEyelid.rotation.x = -Math.PI * 0.45;

    this.leftBrow = new THREE.Mesh(browGeo, browMat);
    this.leftBrow.rotation.z = Math.PI / 2 + 0.12;
    this.leftBrow.position.set(-0.23, 0.21, 0.04);
    this.rightBrow = new THREE.Mesh(browGeo, browMat);
    this.rightBrow.rotation.z = Math.PI / 2 - 0.12;
    this.rightBrow.position.set(0.23, 0.21, 0.04);

    const mouthGeo = this.track(new THREE.TorusGeometry(0.08, 0.02, 8, 16, Math.PI));
    this.mouthMesh = new THREE.Mesh(mouthGeo, browMat);
    this.mouthMesh.rotation.z = Math.PI;
    this.mouthMesh.position.set(0, -0.17, 0.05);

    this.faceGroup.add(
      leftEye,
      rightEye,
      this.leftPupil,
      this.rightPupil,
      this.leftEyelid,
      this.rightEyelid,
      this.leftBrow,
      this.rightBrow,
      this.mouthMesh
    );
  }

  private buildParticleSystems() {
    // 1. Solid particles InstancedMesh
    const solidGeo = this.track(new THREE.DodecahedronGeometry(0.062, 0));
    const solidMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.5,
        metalness: 0.22,
      })
    );
    this.solidInstanced = new THREE.InstancedMesh(solidGeo, solidMat, this.MAX_SOLIDS);
    this.solidInstanced.frustumCulled = false;
    this.solidInstanced.renderOrder = 7;

    for (let i = 0; i < this.MAX_SOLIDS; i++) {
      this.solidParticles.push({
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        baseScale: 1,
        color: new THREE.Color(0xffffff),
        magnetic: false,
        dissolvedRatio: 0,
        active: false,
        angle: Math.random() * Math.PI * 2,
        radius: Math.random() * 0.72,
        attractedToMagnet: false,
      });
      _dummy.position.set(0, -10, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.solidInstanced.setMatrixAt(i, _dummy.matrix);
      this.solidInstanced.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.solidInstanced.instanceMatrix.needsUpdate = true;
    if (this.solidInstanced.instanceColor) this.solidInstanced.instanceColor.needsUpdate = true;
    this.beakerGroup.add(this.solidInstanced);

    // 2. Rising Bubbles InstancedMesh
    const bubbleGeo = this.track(new THREE.SphereGeometry(0.04, 12, 10));
    const bubbleMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.04,
        transparent: true,
        opacity: 0.68,
        clearcoat: 1.0,
      })
    );
    this.bubbleInstanced = new THREE.InstancedMesh(bubbleGeo, bubbleMat, this.MAX_BUBBLES);
    this.bubbleInstanced.frustumCulled = false;
    this.bubbleInstanced.renderOrder = 8;
    for (let i = 0; i < this.MAX_BUBBLES; i++) {
      this.bubbles.push({
        x: (Math.random() - 0.5) * 1.3,
        y: 0.1 + Math.random() * 1.2,
        z: (Math.random() - 0.5) * 1.3,
        speed: 0.6 + Math.random() * 1.1,
        scale: 0.4 + Math.random() * 0.95,
      });
      _dummy.position.set(0, -10, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.bubbleInstanced.setMatrixAt(i, _dummy.matrix);
    }
    this.bubbleInstanced.instanceMatrix.needsUpdate = true;
    this.beakerGroup.add(this.bubbleInstanced);

    // 3. Soft Radial Steam Wisps
    const steamTex = this.track(createSteamPuffTexture());
    const steamGeo = this.track(new THREE.PlaneGeometry(0.45, 0.45));
    const steamMat = this.track(
      new THREE.MeshBasicMaterial({
        map: steamTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.steamInstanced = new THREE.InstancedMesh(steamGeo, steamMat, this.MAX_STEAM);
    this.steamInstanced.frustumCulled = false;
    this.steamInstanced.renderOrder = 12;
    for (let i = 0; i < this.MAX_STEAM; i++) {
      this.steamPuffs.push({
        x: 0,
        y: -10,
        z: 0,
        vy: 0.55 + Math.random() * 0.55,
        life: Math.random() * 2,
        maxLife: 1.8 + Math.random() * 0.9,
        scale: 0.8 + Math.random() * 1.1,
      });
      _dummy.position.set(0, -10, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.steamInstanced.setMatrixAt(i, _dummy.matrix);
    }
    this.steamInstanced.instanceMatrix.needsUpdate = true;
    this.beakerGroup.add(this.steamInstanced);

    // 4. Pour stream cone
    const streamGeo = this.track(new THREE.CylinderGeometry(0.045, 0.12, 1.9, 14));
    this.pourStreamMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.12,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.pourStreamMesh = new THREE.Mesh(streamGeo, this.pourStreamMat);
    this.pourStreamMesh.position.set(0, 2.75, 0);
    this.pourStreamMesh.visible = false;
    this.beakerGroup.add(this.pourStreamMesh);
  }

  private buildInteractiveTools() {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // 1. Glass Stirring Rod
    const rodGeo = this.track(new THREE.CylinderGeometry(0.04, 0.04, 2.75, 16));
    const rodMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xe0f2fe,
        roughness: 0.06,
        metalness: 0.05,
        transparent: true,
        opacity: 0.84,
        clearcoat: 1.0,
      })
    );
    const rod = new THREE.Mesh(rodGeo, rodMat);
    rod.position.y = 1.6;
    const knob = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.065, 14, 12)),
      this.track(new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2 }))
    );
    knob.position.y = 2.98;
    this.stirRodGroup.add(rod, knob);
    this.stirRodGroup.visible = false;
    this.beakerGroup.add(this.stirRodGroup);

    // 2. Bar Magnet (N/S labeled)
    const magTex = this.track(createMagnetLabelTexture());
    magTex.anisotropy = maxAniso;
    const magBody = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.75, 0.24, 0.24)),
      this.track(new THREE.MeshStandardMaterial({ map: magTex, roughness: 0.35, metalness: 0.4 }))
    );
    const magHandle = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 12)),
      this.track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 }))
    );
    magHandle.position.y = 0.36;
    this.magnetGroup.add(magBody, magHandle);
    this.magnetGroup.position.set(0, 3.6, 0);
    this.magnetGroup.visible = false;
    this.apparatusGroup.add(this.magnetGroup);

    // 3. Filter Funnel Rig
    const standMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.82, roughness: 0.28 })
    );
    const flaskGlassMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.06,
        transparent: true,
        opacity: 0.38,
        clearcoat: 1.0,
        depthWrite: false,
      })
    );
    const funnelPts = [
      new THREE.Vector2(0.06, 0.0),
      new THREE.Vector2(0.06, 0.45),
      new THREE.Vector2(0.55, 1.1),
      new THREE.Vector2(0.5, 1.12),
      new THREE.Vector2(0.03, 0.45),
      new THREE.Vector2(0.03, 0.0),
    ];
    const funnelMesh = new THREE.Mesh(
      this.track(new THREE.LatheGeometry(funnelPts, 28)),
      flaskGlassMat
    );
    funnelMesh.position.y = 1.35;

    const paperCone = new THREE.Mesh(
      this.track(new THREE.ConeGeometry(0.47, 0.56, 24, 1, true)),
      this.track(
        new THREE.MeshStandardMaterial({
          color: 0xf8fafc,
          side: THREE.DoubleSide,
          roughness: 0.9,
        })
      )
    );
    paperCone.rotation.x = Math.PI;
    paperCone.position.y = 2.15;

    this.filterResidueMesh = new THREE.Mesh(
      this.track(new THREE.ConeGeometry(0.28, 0.25, 18)),
      this.track(new THREE.MeshStandardMaterial({ color: 0xd4a373, roughness: 0.9 }))
    );
    this.filterResidueMesh.rotation.x = Math.PI;
    this.filterResidueMesh.position.y = 2.02;

    const flaskPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.58, 0),
      new THREE.Vector2(0.58, 0.14),
      new THREE.Vector2(0.2, 1.0),
      new THREE.Vector2(0.2, 1.35),
      new THREE.Vector2(0.24, 1.38),
    ];
    const flaskMesh = new THREE.Mesh(
      this.track(new THREE.LatheGeometry(flaskPts, 28)),
      flaskGlassMat
    );

    this.filterFiltrateMesh = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.44, 0.54, 0.45, 24)),
      this.track(
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.58,
          roughness: 0.12,
        })
      )
    );
    this.filterFiltrateMesh.position.y = 0.24;

    this.filterDropletMesh = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.045, 10, 10)),
      this.track(new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.1 }))
    );
    this.filterDropletMesh.position.y = 1.25;

    const ringArm = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.03, 0.03, 2.5, 10)),
      standMat
    );
    ringArm.position.set(0.7, 1.25, 0);
    const ringBase = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(1.1, 0.08, 0.9)),
      standMat
    );
    ringBase.position.set(0.25, 0.04, 0);

    this.filterRigGroup.add(
      ringBase,
      ringArm,
      flaskMesh,
      this.filterFiltrateMesh,
      this.filterDropletMesh,
      funnelMesh,
      paperCone,
      this.filterResidueMesh
    );
    this.filterRigGroup.position.set(2.35, 0, 0.1);
    this.filterRigGroup.visible = false;
    this.apparatusGroup.add(this.filterRigGroup);

    // 4. Separating Funnel Rig
    const sepStandBase = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(1.0, 0.08, 0.9)),
      standMat
    );
    sepStandBase.position.set(-0.2, 0.04, 0);
    const sepPole = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.03, 0.03, 2.7, 10)),
      standMat
    );
    sepPole.position.set(-0.6, 1.35, 0);
    const sepBulb = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.45, 22, 18)),
      flaskGlassMat
    );
    sepBulb.position.y = 2.05;
    const sepOil = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.36, 0.42, 0.26, 20)),
      this.track(
        new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.88,
          roughness: 0.12,
        })
      )
    );
    sepOil.position.y = 2.02;
    const sepStem = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.04, 0.04, 0.65, 12)),
      flaskGlassMat
    );
    sepStem.position.y = 1.35;
    const sepValve = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.04, 0.04, 0.24, 10)),
      this.track(new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3 }))
    );
    sepValve.rotation.z = Math.PI / 2;
    sepValve.position.y = 1.48;
    const catchCup = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.38, 0.36, 0.72, 20)),
      flaskGlassMat
    );
    catchCup.position.y = 0.42;
    const catchWater = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.34, 0.34, 0.4, 20)),
      this.track(
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.6,
        })
      )
    );
    catchWater.position.y = 0.26;
    this.separatorDropletMesh = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.045, 10, 10)),
      this.track(new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.1 }))
    );
    this.separatorDropletMesh.position.y = 0.95;

    this.separatorRigGroup.add(
      sepStandBase,
      sepPole,
      sepBulb,
      sepOil,
      sepStem,
      sepValve,
      catchCup,
      catchWater,
      this.separatorDropletMesh
    );
    this.separatorRigGroup.position.set(-2.35, 0, 0.1);
    this.separatorRigGroup.visible = false;
    this.apparatusGroup.add(this.separatorRigGroup);
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const pr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(pr);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w, h);
    }
  };

  private updateNdc(clientX: number, clientY: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handlePointerDown = (e: PointerEvent) => {
    if (this.disposed || this.titleMode) return;
    this.updateNdc(e.clientX, e.clientY);
    this.pointerDownScreen.set(e.clientX, e.clientY);
    this.activePointerId = e.pointerId;
    this.pendingCabinetTap = false;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    // 1. Check saved specimen jars first (allow dragging or tapping when cabinet has jars)
    const activeJarHits = this.cabinetSlots
      .filter((s) => s.group.visible && s.mixture !== null)
      .map((s) => s.hitMesh);

    if (activeJarHits.length > 0 && (this.cabinetOpen || this.doorOpenProgress > 0.25)) {
      const hits = this.raycaster.intersectObjects(activeJarHits, false);
      if (hits.length > 0) {
        const hitMesh = hits[0].object as THREE.Mesh;
        const slot = this.cabinetSlots.find((s) => s.hitMesh === hitMesh);
        if (slot && slot.mixture) {
          this.activeDragSlot = slot;
          this.hasDraggedJar = false;
          this.cameraPulledBackForDrag = false;
          this.controls.enabled = false;
          this.scene.attach(slot.group);
          slot.group.scale.setScalar(1.38);
          this.renderer.domElement.style.cursor = 'grabbing';
          this.callbacks.onHoverCabinetMixture?.(slot.mixture);
          return;
        }
      }
    }

    // 2. Otherwise check if user tapped the Display Cabinet itself (to swing doors open & look inside)
    const cabHits = this.raycaster.intersectObject(this.cabinetHitMesh, false);
    if (cabHits.length > 0) {
      this.pendingCabinetTap = true;
    }
  };

  private handlePointerMove = (e: PointerEvent) => {
    this.updateNdc(e.clientX, e.clientY);

    if (this.activeDragSlot && e.pointerId === this.activePointerId) {
      const dist = Math.hypot(
        e.clientX - this.pointerDownScreen.x,
        e.clientY - this.pointerDownScreen.y
      );
      if (dist > 8) {
        this.hasDraggedJar = true;
      }

      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      if (this.raycaster.ray.intersectPlane(_dragPlane, _dragIntersect)) {
        const clampedX = THREE.MathUtils.clamp(_dragIntersect.x, -4.5, 4.8);
        const clampedZ = THREE.MathUtils.clamp(_dragIntersect.z, -2.8, 3.0);
        const distToBeaker = Math.hypot(clampedX, clampedZ);
        const overBeaker = distToBeaker < 1.9;

        this.activeDragSlot.group.position.set(clampedX, overBeaker ? 2.75 : 1.9, clampedZ);
        this.isDraggingOver = overBeaker;

        // Pull camera back to the workbench overview automatically as user drags jar out toward the beaker
        if (!this.cameraPulledBackForDrag && this.hasDraggedJar && clampedX < 2.45) {
          this.cameraPulledBackForDrag = true;
          this.resetCamera(false);
        }
      }
      return;
    }

    if (this.pendingCabinetTap) {
      const dist = Math.hypot(
        e.clientX - this.pointerDownScreen.x,
        e.clientY - this.pointerDownScreen.y
      );
      if (dist > 10) {
        this.pendingCabinetTap = false;
      }
    }

    // Hover cursor & specimen label affordance
    if (!this.titleMode) {
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const activeJarHits = this.cabinetSlots
        .filter((s) => s.group.visible && s.mixture !== null)
        .map((s) => s.hitMesh);
      if ((this.cabinetOpen || this.doorOpenProgress > 0.25) && activeJarHits.length > 0) {
        const jarHits = this.raycaster.intersectObjects(activeJarHits, false);
        if (jarHits.length > 0) {
          const hitMesh = jarHits[0].object as THREE.Mesh;
          const slot = this.cabinetSlots.find((s) => s.hitMesh === hitMesh);
          this.renderer.domElement.style.cursor = 'grab';
          this.callbacks.onHoverCabinetMixture?.(slot?.mixture ?? null);
          return;
        }
      }
      this.callbacks.onHoverCabinetMixture?.(null);
      if (this.raycaster.intersectObject(this.cabinetHitMesh, false).length > 0) {
        this.renderer.domElement.style.cursor = 'pointer';
      } else {
        this.renderer.domElement.style.cursor = 'auto';
      }
    }
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (this.activeDragSlot && e.pointerId === this.activePointerId) {
      const slot = this.activeDragSlot;
      const pos = slot.group.position;
      const distToBeaker = Math.hypot(pos.x, pos.z);
      const shouldLoadIntoBeaker = (distToBeaker < 2.05 || !this.hasDraggedJar) && slot.mixture;
      const droppedMixture = slot.mixture;

      // Return jar mesh back to its cabinet shelf slot
      this.cabinetGroup.attach(slot.group);
      slot.group.position.copy(slot.homePos);
      slot.group.rotation.set(0, 0, 0);
      slot.group.scale.setScalar(1);

      this.isDraggingOver = false;
      this.controls.enabled = true;
      this.activeDragSlot = null;
      this.activePointerId = null;
      this.renderer.domElement.style.cursor = 'auto';
      this.callbacks.onHoverCabinetMixture?.(null);

      if (shouldLoadIntoBeaker && droppedMixture) {
        this.callbacks.onLoadMixtureFromCabinet?.(droppedMixture);
        this.setCabinetOpen(false, true);
      } else if (this.cameraPulledBackForDrag && this.cabinetOpen) {
        // Snapped back to shelf because not dropped on beaker — re-focus cabinet if still open
        this.focusCabinet();
      }
      return;
    }

    if (this.pendingCabinetTap && e.pointerId === this.activePointerId) {
      this.pendingCabinetTap = false;
      this.activePointerId = null;
      this.setCabinetOpen(!this.cabinetOpen, true);
      return;
    }

    this.activePointerId = null;
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  private handleContextRestored = () => {
    if (!this.disposed) this.tick();
  };

  public setTitleMode(active: boolean) {
    this.titleMode = active;
    this.controls.autoRotate = active && !this.isSoftwareGl;
    if (active && this.cabinetOpen) {
      this.setCabinetOpen(false, false);
    }
    if (!active) {
      this.resetCamera();
    } else {
      const aspect =
        (this.container.clientWidth || window.innerWidth) /
        (this.container.clientHeight || window.innerHeight);
      const isPortrait = aspect < 0.85;
      if (isPortrait) {
        _camGoalPos.set(0.3, 3.85, 10.2);
        _camGoalTarget.set(0, 1.35, 0);
      } else {
        _camGoalPos.set(-1.8, 3.9, 8.0);
        _camGoalTarget.set(-1.0, 2.0, 0);
      }
      this.cameraTransitionActive = true;
    }
  }

  public syncCabinet(savedMixtures: SavedMixture[]) {
    const newest = savedMixtures.slice(0, this.cabinetSlots.length);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    for (let i = 0; i < this.cabinetSlots.length; i++) {
      const slot = this.cabinetSlots[i];
      const item = newest[i];
      if (!item) {
        slot.group.visible = false;
        slot.mixture = null;
        slot.renderedKey = '';
        continue;
      }
      const displayName = buildMixtureDisplayName(item.items, item.name);
      const normalizedItem: SavedMixture =
        displayName !== item.name ? { ...item, name: displayName } : item;

      slot.group.visible = true;
      slot.mixture = normalizedItem;
      slot.liquidMat.color.set(item.liquidColor);
      slot.liquidMat.emissive.set(item.liquidColor);
      slot.liquidMat.opacity = Math.max(0.45, Math.min(0.95, item.liquidOpacity));

      slot.oilMesh.visible = item.hasOilLayer;

      if (item.hasHoneyLayer || item.hasGlycerinLayer || item.precipitateColor) {
        slot.baseLayerMesh.visible = true;
        const baseColor = item.hasHoneyLayer
          ? '#b45309'
          : item.hasGlycerinLayer
            ? '#94a3b8'
            : item.precipitateColor ?? '#ffffff';
        slot.baseLayerMat.color.set(baseColor);
      } else {
        slot.baseLayerMesh.visible = false;
      }

      if (item.crystalColor) {
        slot.crystalMesh.visible = true;
        slot.crystalMat.color.set(item.crystalColor);
      } else {
        slot.crystalMesh.visible = false;
      }

      const key = `${item.id}:${displayName}:${item.liquidColor}`;
      if (slot.renderedKey !== key) {
        slot.renderedKey = key;

        slot.labelTexture?.dispose();
        const labelTex = createSpecimenBottleLabelTexture(displayName, item.liquidColor);
        labelTex.anisotropy = maxAniso;
        slot.labelTexture = labelTex;
        slot.labelMat.map = labelTex;
        slot.labelMat.needsUpdate = true;

        slot.tagTexture?.dispose();
        const tagTex = createSpecimenTagTexture(displayName, item.liquidColor);
        tagTex.anisotropy = maxAniso;
        slot.tagTexture = tagTex;
        slot.tagMat.map = tagTex;
        slot.tagMat.needsUpdate = true;
      }
    }
  }

  public setCabinetOpen(open: boolean, animateCamera = true) {
    this.cabinetOpen = open;
    this.callbacks.onCabinetOpenChange?.(open);
    if (animateCamera) {
      if (open) {
        this.focusCabinet();
      } else {
        this.resetCamera(false);
      }
    }
  }

  public focusCabinet() {
    this.cabinetOpen = true;
    this.callbacks.onCabinetOpenChange?.(true);
    const aspect =
      (this.container.clientWidth || window.innerWidth) /
      (this.container.clientHeight || window.innerHeight);
    if (aspect < 0.85) {
      _camGoalPos.set(2.35, 2.3, 2.45);
      _camGoalTarget.set(3.65, 1.32, -1.32);
    } else {
      _camGoalPos.set(2.45, 2.15, 2.05);
      _camGoalTarget.set(3.65, 1.32, -1.32);
    }
    this.cameraTransitionActive = true;
  }

  public setDraggingOver(over: boolean) {
    this.isDraggingOver = over;
  }

  public syncSimulation(state: BeakerState, snapshot: SimulationSnapshot) {
    this.latestState = state;
    this.latestSnapshot = snapshot;

    let cursor = 0;
    for (const group of snapshot.solidGroups) {
      const col = new THREE.Color(group.color);
      for (let i = 0; i < group.count && cursor < this.MAX_SOLIDS; i++) {
        const p = this.solidParticles[cursor];
        const wasInactive = !p.active;
        p.active = true;
        p.color.copy(col);
        p.magnetic = group.magnetic;
        p.dissolvedRatio = group.dissolvedRatio;
        if (wasInactive) {
          p.angle = Math.random() * Math.PI * 2;
          p.radius = 0.08 + Math.random() * 0.66;
          p.x = Math.cos(p.angle) * p.radius;
          p.z = Math.sin(p.angle) * p.radius;
          p.y = 2.1 + Math.random() * 0.6;
          p.vy = -1.2 - Math.random() * 0.8;
          p.baseScale = 0.7 + Math.random() * 0.65;
          p.attractedToMagnet = false;
        }
        cursor++;
      }
    }
    for (let i = cursor; i < this.MAX_SOLIDS; i++) {
      this.solidParticles[i].active = false;
      this.solidParticles[i].attractedToMagnet = false;
    }
  }

  public triggerPourEffect(colorHex: string) {
    this.pourStreamMat.color.set(colorHex);
    this.pourStreamMesh.visible = true;
    this.pourTimer = 0.55;
    this.beakerBounce = 0.16;
  }

  public triggerToolAnimation(toolId: ToolId, residueColor?: string, filtrateColor?: string) {
    if (toolId === 'magnet') {
      this.magnetTimer = 2.1;
      this.magnetGroup.visible = true;
      this.solidParticles.forEach((p) => {
        if (p.active && p.magnetic) {
          p.attractedToMagnet = true;
        }
      });
    } else if (toolId === 'filter') {
      this.filterTimer = 3.6;
      this.filterRigGroup.visible = true;
      if (residueColor) {
        (this.filterResidueMesh.material as THREE.MeshStandardMaterial).color.set(residueColor);
      }
      if (filtrateColor) {
        (this.filterFiltrateMesh.material as THREE.MeshStandardMaterial).color.set(filtrateColor);
        (this.filterDropletMesh.material as THREE.MeshStandardMaterial).color.set(filtrateColor);
      }
    } else if (toolId === 'separator') {
      this.separatorTimer = 3.6;
      this.separatorRigGroup.visible = true;
    }
  }

  public resetCamera(closeCabinet = true) {
    if (closeCabinet && this.cabinetOpen) {
      this.cabinetOpen = false;
      this.callbacks.onCabinetOpenChange?.(false);
    }
    const aspect =
      (this.container.clientWidth || window.innerWidth) /
      (this.container.clientHeight || window.innerHeight);
    _camGoalPos.set(0.4, 3.8, aspect < 0.85 ? 10.0 : 8.2);
    _camGoalTarget.set(0, 1.95, 0);
    this.cameraTransitionActive = true;
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.getElapsedTime();

    if (this.cameraTransitionActive) {
      const factor = 1 - Math.exp(-5.5 * dt);
      this.camera.position.lerp(_camGoalPos, factor);
      this.controls.target.lerp(_camGoalTarget, factor);
      if (
        this.camera.position.distanceTo(_camGoalPos) < 0.03 &&
        this.controls.target.distanceTo(_camGoalTarget) < 0.02
      ) {
        this.camera.position.copy(_camGoalPos);
        this.controls.target.copy(_camGoalTarget);
        this.cameraTransitionActive = false;
      }
    }

    this.updateSceneAnimation(dt, elapsed);

    if (!this.isSoftwareGl || this.titleMode) {
      this.controls.update();
    }

    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateSceneAnimation(dt: number, elapsed: number) {
    const state = this.latestState;
    const snap = this.latestSnapshot;

    this.waveUniforms.uTime.value = elapsed;
    this.auroraUniforms.uTime.value = elapsed;

    // Animated 3D atomic sculpture & ambient lab motes
    this.atomGroup.rotation.y = elapsed * 0.35;
    this.atomGroup.position.y = 1.38 + Math.sin(elapsed * 1.45) * 0.045;
    this.atomRings.forEach((ring, idx) => {
      ring.rotation.z += dt * (0.9 + idx * 0.35);
    });
    if (this.ambientMotes) {
      this.ambientMotes.rotation.y = Math.sin(elapsed * 0.08) * 0.12;
      this.ambientMotes.position.y = Math.sin(elapsed * 0.4) * 0.18;
    }

    // Display Cabinet Doors smooth swing animation + floating bottle nameplates
    this.doorOpenProgress = THREE.MathUtils.damp(
      this.doorOpenProgress,
      this.cabinetOpen ? 1 : 0,
      7,
      dt
    );
    this.leftDoorPivot.rotation.y = -this.doorOpenProgress * 1.95;
    this.rightDoorPivot.rotation.y = this.doorOpenProgress * 1.95;

    for (const slot of this.cabinetSlots) {
      if (!slot.group.visible) continue;
      const isActiveSlot = this.activeDragSlot === slot;
      const targetOpacity =
        isActiveSlot || this.doorOpenProgress > 0.35
          ? Math.min(1, isActiveSlot ? 1 : (this.doorOpenProgress - 0.35) / 0.4)
          : 0;
      slot.tagMat.opacity = targetOpacity;
      slot.tagSprite.visible = targetOpacity > 0.03;
    }

    // Drag-over highlight ring
    const ringMat = this.dropRingMesh.material as THREE.MeshBasicMaterial;
    const targetRingOpacity = this.isDraggingOver ? 0.78 + Math.sin(elapsed * 8) * 0.15 : 0;
    ringMat.opacity = THREE.MathUtils.damp(ringMat.opacity, targetRingOpacity, 10, dt);
    const ringScale = this.isDraggingOver ? 1.0 + Math.sin(elapsed * 6) * 0.05 : 0.92;
    this.dropRingMesh.scale.setScalar(ringScale);

    // Beaker squash/bounce on drop
    if (this.beakerBounce > 0) {
      this.beakerBounce = Math.max(0, this.beakerBounce - dt * 0.7);
      const wave = Math.sin(this.beakerBounce * 28) * this.beakerBounce * 0.35;
      this.beakerGroup.scale.set(1 + wave * 0.4, 1 - wave * 0.5, 1 + wave * 0.4);
    } else {
      this.beakerGroup.scale.set(1, 1, 1);
    }

    // Pour stream timer
    if (this.pourTimer > 0) {
      this.pourTimer -= dt;
      this.pourStreamMesh.scale.set(1, Math.min(1, this.pourTimer * 3), 1);
      if (this.pourTimer <= 0) {
        this.pourStreamMesh.visible = false;
      }
    }

    if (!state || !snap) return;

    this.waveUniforms.uVortex.value = THREE.MathUtils.damp(
      this.waveUniforms.uVortex.value,
      snap.vortexIntensity,
      5,
      dt
    );

    // 1. Multi-Layer Density Tower Stacking
    let currentY = 0.06;

    if (snap.hasHoneyLayer) {
      const targetHoneyH = snap.honeyLevel * 1.8;
      this.honeyLayerMesh.visible = true;
      this.honeyLayerMesh.position.y = currentY;
      this.honeyLayerMesh.scale.y = THREE.MathUtils.damp(
        this.honeyLayerMesh.scale.y,
        targetHoneyH,
        7,
        dt
      );
      currentY += this.honeyLayerMesh.scale.y;
    } else {
      this.honeyLayerMesh.visible = false;
    }

    if (snap.hasGlycerinLayer) {
      const targetGlyH = snap.glycerinLevel * 1.8;
      this.glycerinLayerMesh.visible = true;
      this.glycerinLayerMesh.position.y = currentY;
      this.glycerinLayerMesh.scale.y = THREE.MathUtils.damp(
        this.glycerinLayerMesh.scale.y,
        targetGlyH,
        7,
        dt
      );
      currentY += this.glycerinLayerMesh.scale.y;
    } else {
      this.glycerinLayerMesh.visible = false;
    }

    const targetLiqHeight = Math.max(0.001, snap.liquidLevel * 1.9);
    if (snap.liquidLevel > 0.01) {
      this.liquidMesh.visible = true;
      this.liquidMesh.position.y = currentY;
      this.liquidMesh.scale.y = THREE.MathUtils.damp(
        this.liquidMesh.scale.y,
        targetLiqHeight,
        7,
        dt
      );

      _targetColor.set(snap.liquidColor);
      this.liquidMat.color.lerp(_targetColor, 1 - Math.exp(-5 * dt));
      this.liquidMat.opacity = THREE.MathUtils.damp(
        this.liquidMat.opacity,
        snap.liquidOpacity,
        6,
        dt
      );

      currentY += this.liquidMesh.scale.y;

      this.meniscusMesh.visible = true;
      this.meniscusMesh.position.y = currentY + 0.003;
      this.meniscusMat.color.copy(this.liquidMat.color).offsetHSL(0, 0, 0.08);
      this.meniscusRimMesh.visible = true;
      this.meniscusRimMesh.position.y = currentY + 0.004;
      this.meniscusRimMat.color.copy(this.liquidMat.color).offsetHSL(0, 0, 0.2);
    } else {
      this.liquidMesh.visible = false;
      this.meniscusMesh.visible = currentY > 0.08;
      this.meniscusRimMesh.visible = currentY > 0.08;
      if (this.meniscusMesh.visible) {
        this.meniscusMesh.position.y = currentY + 0.003;
        this.meniscusMat.color.set(snap.hasGlycerinLayer ? 0x94a3b8 : 0xd97706);
        this.meniscusRimMesh.position.y = currentY + 0.004;
        this.meniscusRimMat.color.set(0xffffff);
      }
    }

    if (snap.hasOilLayer) {
      this.oilLayerMesh.visible = true;
      this.oilLayerMesh.position.y = currentY;
      this.oilLayerMesh.rotation.y = elapsed * 0.3;
      currentY += 0.24;
      this.meniscusRimMesh.visible = true;
      this.meniscusRimMesh.position.y = currentY + 0.003;
      this.meniscusRimMat.color.set(0xfde68a);
    } else {
      this.oilLayerMesh.visible = false;
    }

    if (snap.foamLevel > 0.05 && currentY > 0.1) {
      this.foamMesh.visible = true;
      this.foamMesh.position.y = currentY - 0.04;
      const foamPulse = 0.8 + Math.sin(elapsed * 14) * 0.15;
      this.foamMesh.scale.y = THREE.MathUtils.damp(
        this.foamMesh.scale.y,
        snap.foamLevel * 1.3 * foamPulse,
        6,
        dt
      );
    } else {
      this.foamMesh.visible = false;
    }

    if (snap.precipitateAmount > 0.05 && snap.precipitateColor) {
      this.precipitateMesh.visible = true;
      this.precipitateMat.color.set(snap.precipitateColor);
      this.precipitateMesh.scale.y = THREE.MathUtils.damp(
        this.precipitateMesh.scale.y,
        snap.precipitateAmount * 1.2,
        4,
        dt
      );
    } else {
      this.precipitateMesh.visible = false;
    }

    if (snap.crystalAmount > 0.05 && snap.crystalColor) {
      this.crystalGroup.visible = true;
      this.crystalGroup.scale.setScalar(snap.crystalAmount);
      this.crystalGroup.children.forEach((child) => {
        const m = (child as THREE.Mesh).material as THREE.MeshPhysicalMaterial;
        m.color.set(snap.crystalColor!);
      });
    } else {
      this.crystalGroup.visible = false;
    }

    // 2. Bunsen Burner Flame & Ceramic Heat Glow
    if (state.isHeating) {
      this.flameOuter.visible = true;
      this.flameInner.visible = true;
      const flicker = 0.92 + Math.sin(elapsed * 26) * 0.08 + Math.cos(elapsed * 19) * 0.05;
      this.flameOuter.scale.set(1, flicker, 1);
      this.flameInner.scale.set(1, flicker * 0.95, 1);
      this.flameLight.intensity = 1.8 * flicker;
      this.ceramicGlowMat.emissiveIntensity = THREE.MathUtils.damp(
        this.ceramicGlowMat.emissiveIntensity,
        0.75,
        3,
        dt
      );
    } else {
      this.flameOuter.visible = false;
      this.flameInner.visible = false;
      this.flameLight.intensity = 0;
      this.ceramicGlowMat.emissiveIntensity = THREE.MathUtils.damp(
        this.ceramicGlowMat.emissiveIntensity,
        0,
        3,
        dt
      );
    }

    // 3. Stirring Rod Animation
    if (state.isStirring) {
      this.stirRodGroup.visible = true;
      this.stirRodGroup.position.x = Math.cos(elapsed * 6.5) * 0.28;
      this.stirRodGroup.position.z = Math.sin(elapsed * 6.5) * 0.28;
      this.stirRodGroup.rotation.y = -elapsed * 6.5;
    } else {
      this.stirRodGroup.visible = false;
    }

    // 4. Bar Magnet Sweep
    if (this.magnetTimer > 0) {
      this.magnetTimer -= dt;
      const t = 1 - this.magnetTimer / 2.1;
      const dipY =
        t < 0.5
          ? THREE.MathUtils.lerp(3.6, 2.55, t * 2)
          : THREE.MathUtils.lerp(2.55, 3.8, (t - 0.5) * 2);
      this.magnetGroup.position.set(Math.sin(t * Math.PI * 2) * 0.25, dipY, 0);
      this.magnetGroup.rotation.y = Math.sin(t * Math.PI) * 0.4;
      if (this.magnetTimer <= 0) {
        this.magnetGroup.visible = false;
      }
    }

    // 5. Filter & Separator Rig Timers
    if (this.filterTimer > 0) {
      this.filterTimer -= dt;
      this.filterRigGroup.position.x = THREE.MathUtils.damp(
        this.filterRigGroup.position.x,
        2.15,
        6,
        dt
      );
      const dropCycle = (elapsed * 2.2) % 1;
      this.filterDropletMesh.position.y = THREE.MathUtils.lerp(1.32, 0.42, dropCycle);
      if (this.filterTimer <= 0) this.filterRigGroup.visible = false;
    }

    if (this.separatorTimer > 0) {
      this.separatorTimer -= dt;
      this.separatorRigGroup.position.x = THREE.MathUtils.damp(
        this.separatorRigGroup.position.x,
        -2.15,
        6,
        dt
      );
      const dropCycle = (elapsed * 2.5) % 1;
      this.separatorDropletMesh.position.y = THREE.MathUtils.lerp(1.02, 0.42, dropCycle);
      if (this.separatorTimer <= 0) this.separatorRigGroup.visible = false;
    }

    // 6. Solid Particles
    const floorY = 0.09;
    const liqTopY = Math.max(floorY + 0.1, currentY);
    for (let i = 0; i < this.MAX_SOLIDS; i++) {
      const p = this.solidParticles[i];
      if (!p.active || p.dissolvedRatio >= 0.96) {
        _dummy.position.set(0, -10, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.solidInstanced.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      if (p.attractedToMagnet && this.magnetGroup.visible) {
        _vec3.set(
          this.magnetGroup.position.x,
          this.magnetGroup.position.y - 0.16,
          this.magnetGroup.position.z
        );
        p.x = THREE.MathUtils.damp(p.x, _vec3.x + (Math.random() - 0.5) * 0.35, 9, dt);
        p.y = THREE.MathUtils.damp(p.y, _vec3.y, 9, dt);
        p.z = THREE.MathUtils.damp(p.z, _vec3.z + (Math.random() - 0.5) * 0.15, 9, dt);
      } else if (state.isStirring && currentY > 0.1) {
        p.angle += dt * (4.2 + (1 - p.radius) * 3.0);
        const swirlY =
          floorY +
          0.08 +
          ((Math.sin(p.angle * 0.5 + i) + 1) * 0.5) * Math.max(0.2, liqTopY - 0.25);
        p.x = THREE.MathUtils.damp(p.x, Math.cos(p.angle) * p.radius, 8, dt);
        p.z = THREE.MathUtils.damp(p.z, Math.sin(p.angle) * p.radius, 8, dt);
        p.y = THREE.MathUtils.damp(p.y, swirlY, 6, dt);
      } else {
        if (p.y > floorY + (i % 4) * 0.022) {
          p.vy -= 4.8 * dt;
          p.y += p.vy * dt;
          if (p.y <= floorY + (i % 4) * 0.022) {
            p.y = floorY + (i % 4) * 0.022;
            p.vy = 0;
          }
        }
      }

      const scale = p.baseScale * (1 - p.dissolvedRatio * 0.92);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(i * 0.5 + p.angle * 0.2, p.angle, 0);
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      this.solidInstanced.setMatrixAt(i, _dummy.matrix);
      this.solidInstanced.setColorAt(i, p.color);
    }
    this.solidInstanced.instanceMatrix.needsUpdate = true;
    if (this.solidInstanced.instanceColor) this.solidInstanced.instanceColor.needsUpdate = true;

    // 7. Rising Bubbles
    const activeBubbles = Math.floor(snap.bubbleRate * this.MAX_BUBBLES);
    for (let i = 0; i < this.MAX_BUBBLES; i++) {
      const b = this.bubbles[i];
      if (i >= activeBubbles || currentY < 0.1) {
        _dummy.position.set(0, -10, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.bubbleInstanced.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      b.y += b.speed * (0.8 + snap.bubbleRate * 1.4) * dt;
      if (b.y > liqTopY) {
        b.y = 0.08 + Math.random() * 0.15;
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * 0.72;
        b.x = Math.cos(a) * r;
        b.z = Math.sin(a) * r;
      }
      _dummy.position.set(b.x + Math.sin(elapsed * 5 + i) * 0.03, b.y, b.z);
      _dummy.scale.setScalar(b.scale);
      _dummy.updateMatrix();
      this.bubbleInstanced.setMatrixAt(i, _dummy.matrix);
    }
    this.bubbleInstanced.instanceMatrix.needsUpdate = true;

    // 8. Soft Radial Steam Wisps
    const activeSteam = Math.floor(snap.steamRate * this.MAX_STEAM);
    for (let i = 0; i < this.MAX_STEAM; i++) {
      const s = this.steamPuffs[i];
      if (i >= activeSteam) {
        _dummy.position.set(0, -10, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.steamInstanced.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.life = 0;
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * 0.52;
        s.x = Math.cos(a) * r;
        s.z = Math.sin(a) * r;
        s.y = Math.max(liqTopY + 0.1, 1.8);
      }
      const prog = s.life / s.maxLife;
      s.y += s.vy * dt;
      const puffScale = s.scale * Math.sin(prog * Math.PI);
      _dummy.position.set(s.x + Math.sin(elapsed * 2 + i) * 0.12, s.y, s.z);
      _dummy.quaternion.copy(this.camera.quaternion);
      _dummy.scale.setScalar(Math.max(0.01, puffScale));
      _dummy.updateMatrix();
      this.steamInstanced.setMatrixAt(i, _dummy.matrix);
    }
    this.steamInstanced.instanceMatrix.needsUpdate = true;

    // 9. Expressive Beaker Character Face Animation
    this.blinkTimer -= dt;
    let blinkScale = 0.01;
    if (this.blinkTimer <= 0) {
      if (this.blinkTimer > -0.14) {
        blinkScale = 1.0;
      } else {
        this.blinkTimer = 2.6 + Math.random() * 2.5;
      }
    }

    const px = THREE.MathUtils.clamp(this.pointerNdc.x * 0.04, -0.04, 0.04);
    const py = THREE.MathUtils.clamp(this.pointerNdc.y * 0.035, -0.035, 0.035);
    this.leftPupil.position.set(-0.22 + px, py, 0.085);
    this.rightPupil.position.set(0.22 + px, py, 0.085);

    const mood = snap.beakerMood;
    if (mood === 'fizzy') {
      this.leftEyelid.scale.y = 0.01;
      this.rightEyelid.scale.y = 0.01;
      this.leftBrow.position.y = 0.25 + Math.sin(elapsed * 16) * 0.02;
      this.rightBrow.position.y = 0.25 + Math.sin(elapsed * 16) * 0.02;
      this.mouthMesh.rotation.z = 0;
      this.mouthMesh.scale.setScalar(1.25 + Math.sin(elapsed * 14) * 0.12);
    } else if (mood === 'sparkle' || mood === 'happy') {
      this.leftEyelid.scale.y = blinkScale;
      this.rightEyelid.scale.y = blinkScale;
      this.leftBrow.position.y = 0.23;
      this.rightBrow.position.y = 0.23;
      this.mouthMesh.rotation.z = Math.PI;
      this.mouthMesh.scale.setScalar(1.2);
    } else if (mood === 'hot') {
      this.leftEyelid.scale.y = Math.max(blinkScale, 0.35);
      this.rightEyelid.scale.y = Math.max(blinkScale, 0.35);
      this.leftBrow.position.y = 0.19;
      this.rightBrow.position.y = 0.19;
      this.mouthMesh.rotation.z = 0;
      this.mouthMesh.scale.set(1.1, 0.7, 1);
    } else {
      this.leftEyelid.scale.y = blinkScale;
      this.rightEyelid.scale.y = blinkScale;
      this.leftBrow.position.y = 0.21;
      this.rightBrow.position.y = 0.21;
      this.mouthMesh.rotation.z = Math.PI;
      this.mouthMesh.scale.setScalar(0.95);
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.controls.dispose();
    this.composer?.dispose();
    this.cabinetSlots.forEach((s) => {
      s.labelTexture?.dispose();
      s.tagTexture?.dispose();
    });
    this.disposableResources.forEach((r) => r.dispose());
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
