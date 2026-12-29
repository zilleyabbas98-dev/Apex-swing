import type { EnvironmentPalette } from './types';

export const ENVIRONMENTS: EnvironmentPalette[] = [
  {
    id: 'golden_sunset',
    name: 'Golden Sunset',
    skyTop: '#243c6b',
    skyMid: '#c46256',
    skyBottom: '#f7b26b',
    sunColor: '#fff2c9',
    sunPosY: 0.36,
    sunVisible: true,
    isNight: false,
    fogColor: '#cf7d65',
    keyColor: '#ffdfb0',
    keyIntensity: 2.8,
    hemiSky: '#8fa9d6',
    hemiGround: '#b8684d',
    hemiIntensity: 1.25,
    rimColor: '#ffd4a3',
    rimIntensity: 1.6,
    buildingTint: '#9c7e8c',
    windowGlow: 0.65,
    rainOpacity: 0,
    accentStripColor: '#fbbf24',
  },
  {
    id: 'indigo_dusk',
    name: 'Indigo Dusk',
    skyTop: '#0d142c',
    skyMid: '#2d2459',
    skyBottom: '#9c436b',
    sunColor: '#ffbfa3',
    sunPosY: 0.22,
    sunVisible: true,
    isNight: true,
    fogColor: '#3d2859',
    keyColor: '#f5b8c8',
    keyIntensity: 2.0,
    hemiSky: '#4e4c94',
    hemiGround: '#241838',
    hemiIntensity: 1.15,
    rimColor: '#38bdf8',
    rimIntensity: 1.8,
    buildingTint: '#4d4870',
    windowGlow: 1.15,
    rainOpacity: 0,
    accentStripColor: '#38bdf8',
  },
  {
    id: 'midnight_rain',
    name: 'Midnight Rain',
    skyTop: '#070b14',
    skyMid: '#122238',
    skyBottom: '#233c59',
    sunColor: '#dbeafe',
    sunPosY: 0.52,
    sunVisible: true,
    isNight: true,
    fogColor: '#152538',
    keyColor: '#c4e0ff',
    keyIntensity: 1.85,
    hemiSky: '#3b648f',
    hemiGround: '#0f172a',
    hemiIntensity: 1.1,
    rimColor: '#67e8f9',
    rimIntensity: 2.1,
    buildingTint: '#364d66',
    windowGlow: 1.35,
    rainOpacity: 0.72,
    accentStripColor: '#67e8f9',
  },
  {
    id: 'harbor_dawn',
    name: 'Harbor Dawn',
    skyTop: '#365075',
    skyMid: '#9693ab',
    skyBottom: '#f2d3bf',
    sunColor: '#fff9eb',
    sunPosY: 0.34,
    sunVisible: true,
    isNight: false,
    fogColor: '#c7b8c2',
    keyColor: '#fff1dc',
    keyIntensity: 2.65,
    hemiSky: '#9bb5d9',
    hemiGround: '#8f7d78',
    hemiIntensity: 1.35,
    rimColor: '#fde68a',
    rimIntensity: 1.4,
    buildingTint: '#8e96ab',
    windowGlow: 0.35,
    rainOpacity: 0,
    accentStripColor: '#fb923c',
  },
  {
    id: 'midtown_noon',
    name: 'Midtown Noon',
    skyTop: '#1f70a8',
    skyMid: '#58aad6',
    skyBottom: '#cbe8f7',
    sunColor: '#ffffff',
    sunPosY: 0.62,
    sunVisible: true,
    isNight: false,
    fogColor: '#98cde8',
    keyColor: '#ffffff',
    keyIntensity: 3.1,
    hemiSky: '#9ed2f5',
    hemiGround: '#4b6b85',
    hemiIntensity: 1.35,
    rimColor: '#e0f2fe',
    rimIntensity: 1.2,
    buildingTint: '#8eaac2',
    windowGlow: 0.15,
    rainOpacity: 0,
    accentStripColor: '#0ea5e9',
  },
];

export const BOSS_ENVIRONMENT: EnvironmentPalette = {
  id: 'redline_storm',
  name: 'Redline Storm',
  skyTop: '#140b16',
  skyMid: '#471824',
  skyBottom: '#9e2c26',
  sunColor: '#fca5a5',
  sunPosY: 0.3,
  sunVisible: false,
  isNight: true,
  fogColor: '#4f1b24',
  keyColor: '#ffb3a3',
  keyIntensity: 2.3,
  hemiSky: '#7d2834',
  hemiGround: '#1a0b10',
  hemiIntensity: 1.15,
  rimColor: '#f97316',
  rimIntensity: 2.4,
  buildingTint: '#59333a',
  windowGlow: 1.25,
  rainOpacity: 0.52,
  accentStripColor: '#f87171',
};

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [15, 23, 42];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${clamp(r).toString(16).padStart(2, '0')}${clamp(g).toString(16).padStart(2, '0')}${clamp(b).toString(16).padStart(2, '0')}`;
}

export function lerpColor(a: string, b: string, t: number): string {
  const [r1, g1, b1] = parseHex(a);
  const [r2, g2, b2] = parseHex(b);
  return toHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

export function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function blendEnvironments(from: EnvironmentPalette, to: EnvironmentPalette, t: number): EnvironmentPalette {
  const k = Math.max(0, Math.min(1, t));
  return {
    id: k > 0.5 ? to.id : from.id,
    name: k > 0.5 ? to.name : from.name,
    skyTop: lerpColor(from.skyTop, to.skyTop, k),
    skyMid: lerpColor(from.skyMid, to.skyMid, k),
    skyBottom: lerpColor(from.skyBottom, to.skyBottom, k),
    sunColor: lerpColor(from.sunColor, to.sunColor, k),
    sunPosY: lerpNum(from.sunPosY, to.sunPosY, k),
    sunVisible: k > 0.5 ? to.sunVisible : from.sunVisible,
    isNight: k > 0.5 ? to.isNight : from.isNight,
    fogColor: lerpColor(from.fogColor, to.fogColor, k),
    keyColor: lerpColor(from.keyColor, to.keyColor, k),
    keyIntensity: lerpNum(from.keyIntensity, to.keyIntensity, k),
    hemiSky: lerpColor(from.hemiSky, to.hemiSky, k),
    hemiGround: lerpColor(from.hemiGround, to.hemiGround, k),
    hemiIntensity: lerpNum(from.hemiIntensity, to.hemiIntensity, k),
    rimColor: lerpColor(from.rimColor, to.rimColor, k),
    rimIntensity: lerpNum(from.rimIntensity, to.rimIntensity, k),
    buildingTint: lerpColor(from.buildingTint, to.buildingTint, k),
    windowGlow: lerpNum(from.windowGlow, to.windowGlow, k),
    rainOpacity: lerpNum(from.rainOpacity, to.rainOpacity, k),
    accentStripColor: lerpColor(from.accentStripColor, to.accentStripColor, k),
  };
}
