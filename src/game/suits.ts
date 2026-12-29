import type { BackRigStyle, CustomRigConfig, RigPreset, SaveData, VisorStyle } from './types';

const STORAGE_KEY = 'apex_drift_3d_save_v1';

export const RIG_PRESETS: RigPreset[] = [
  {
    id: 'cloudrunner',
    name: 'Cloudrunner',
    cost: 0,
    primary: '#f1f5f9',
    secondary: '#1e293b',
    accent: '#06b6d4',
    visorStyle: 'arc',
    backRig: 'aero_wings',
    finish: 'gloss',
  },
  {
    id: 'obsidian_pulse',
    name: 'Obsidian Pulse',
    cost: 0,
    primary: '#18181b',
    secondary: '#27272a',
    accent: '#f59e0b',
    visorStyle: 'blade',
    backRig: 'jet_fins',
    finish: 'matte',
  },
  {
    id: 'signal_coral',
    name: 'Signal Coral',
    cost: 0,
    primary: '#334155',
    secondary: '#0f172a',
    accent: '#fb7185',
    visorStyle: 'dual',
    backRig: 'ribbons',
    finish: 'matte',
  },
  {
    id: 'mint_alloy',
    name: 'Mint Alloy',
    cost: 0,
    primary: '#cbd5e1',
    secondary: '#0f172a',
    accent: '#34d399',
    visorStyle: 'arc',
    backRig: 'halo',
    finish: 'metallic',
  },
  {
    id: 'solar_flare',
    name: 'Solar Flare',
    cost: 120,
    primary: '#f59e0b',
    secondary: '#1c1917',
    accent: '#fef08a',
    visorStyle: 'mono',
    backRig: 'aero_wings',
    finish: 'metallic',
  },
  {
    id: 'cobalt_vector',
    name: 'Cobalt Vector',
    cost: 160,
    primary: '#1e3a8a',
    secondary: '#0b1120',
    accent: '#38bdf8',
    visorStyle: 'blade',
    backRig: 'jet_fins',
    finish: 'gloss',
  },
  {
    id: 'violet_drift',
    name: 'Violet Drift',
    cost: 220,
    primary: '#3b0764',
    secondary: '#09090b',
    accent: '#e879f9',
    visorStyle: 'dual',
    backRig: 'halo',
    finish: 'metallic',
  },
  {
    id: 'titanium_zero',
    name: 'Titanium Zero',
    cost: 280,
    primary: '#94a3b8',
    secondary: '#020617',
    accent: '#e0f2fe',
    visorStyle: 'mono',
    backRig: 'ribbons',
    finish: 'metallic',
  },
];

export const PRIMARY_SWATCHES = [
  '#f1f5f9', // Ceramic White
  '#18181b', // Carbon Black
  '#334155', // Tactical Slate
  '#1e3a8a', // Cobalt
  '#f59e0b', // Amber Gold
  '#be123c', // Crimson
  '#0f766e', // Deep Teal
  '#3b0764', // Royal Plum
  '#94a3b8', // Titanium
  '#475569', // Graphite
];

export const SECONDARY_SWATCHES = [
  '#0f172a', // Deep Navy
  '#18181b', // Matte Charcoal
  '#1e293b', // Slate
  '#27272a', // Gunmetal
  '#e2e8f0', // Silver Mist
  '#1c1917', // Obsidian Warm
  '#0c4a6e', // Ocean Steel
];

export const ACCENT_SWATCHES = [
  '#06b6d4', // Cyan Plasma
  '#f59e0b', // Amber Surge
  '#fb7185', // Coral Flare
  '#34d399', // Mint Bio
  '#e879f9', // Violet Pulse
  '#38bdf8', // Sky Volt
  '#fef08a', // Solar Gold
  '#f8fafc', // Pure Ice
];

export const VISOR_STYLES: { id: VisorStyle; label: string }[] = [
  { id: 'arc', label: 'Arc' },
  { id: 'dual', label: 'Dual' },
  { id: 'blade', label: 'Blade' },
  { id: 'mono', label: 'Mono' },
];

export const BACK_RIG_STYLES: { id: BackRigStyle; label: string }[] = [
  { id: 'aero_wings', label: 'Clean' },
  { id: 'ribbons', label: 'Ribbons' },
  { id: 'jet_fins', label: 'Fins' },
  { id: 'halo', label: 'Halo' },
];

export const FINISH_STYLES: { id: RigPreset['finish']; label: string }[] = [
  { id: 'matte', label: 'Matte' },
  { id: 'gloss', label: 'Gloss' },
  { id: 'metallic', label: 'Metal' },
];

export function presetToConfig(preset: RigPreset): CustomRigConfig {
  return {
    presetId: preset.id,
    primary: preset.primary,
    secondary: preset.secondary,
    accent: preset.accent,
    visorStyle: preset.visorStyle,
    backRig: preset.backRig,
    finish: preset.finish,
  };
}

export function getDefaultSaveData(): SaveData {
  return {
    highScore: 0,
    bestDistance: 0,
    bestCombo: 0,
    bossesDefeated: 0,
    tokens: 150,
    unlockedRigs: ['cloudrunner', 'obsidian_pulse', 'signal_coral', 'mint_alloy'],
    activeRig: presetToConfig(RIG_PRESETS[0]),
    muted: false,
  };
}

export function loadSaveData(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultSaveData();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const defaults = getDefaultSaveData();
    return {
      highScore: typeof parsed.highScore === 'number' ? parsed.highScore : defaults.highScore,
      bestDistance: typeof parsed.bestDistance === 'number' ? parsed.bestDistance : defaults.bestDistance,
      bestCombo: typeof parsed.bestCombo === 'number' ? parsed.bestCombo : defaults.bestCombo,
      bossesDefeated: typeof parsed.bossesDefeated === 'number' ? parsed.bossesDefeated : defaults.bossesDefeated,
      tokens: typeof parsed.tokens === 'number' ? parsed.tokens : defaults.tokens,
      unlockedRigs:
        Array.isArray(parsed.unlockedRigs) && parsed.unlockedRigs.length > 0
          ? Array.from(new Set([...defaults.unlockedRigs, ...parsed.unlockedRigs]))
          : defaults.unlockedRigs,
      activeRig:
        parsed.activeRig && typeof parsed.activeRig.primary === 'string'
          ? { ...defaults.activeRig, ...parsed.activeRig }
          : defaults.activeRig,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return getDefaultSaveData();
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota issues safely
  }
}
