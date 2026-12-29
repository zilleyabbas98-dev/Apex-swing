export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type GameMode = 'ENDLESS' | 'BOSS_RUSH';

export type VisorStyle = 'arc' | 'dual' | 'blade' | 'mono';

export type BackRigStyle = 'aero_wings' | 'ribbons' | 'jet_fins' | 'halo';

export interface RigPreset {
  id: string;
  name: string;
  cost: number;
  primary: string;   // armor shell / jacket
  secondary: string; // undersuit / joints
  accent: string;    // visor / energy / tether / trim
  visorStyle: VisorStyle;
  backRig: BackRigStyle;
  finish: 'matte' | 'metallic' | 'gloss';
}

export interface CustomRigConfig {
  presetId: string;
  primary: string;
  secondary: string;
  accent: string;
  visorStyle: VisorStyle;
  backRig: BackRigStyle;
  finish: RigPreset['finish'];
}

export interface SaveData {
  highScore: number;
  bestDistance: number;
  bestCombo: number;
  bossesDefeated: number;
  tokens: number;
  unlockedRigs: string[];
  activeRig: CustomRigConfig;
  muted: boolean;
}

export type BossKind = 'aegis_talon' | 'bastion_core' | 'viper_disc';

export interface EnvironmentPalette {
  id: string;
  name: string;
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  sunColor: string;
  sunPosY: number;
  sunVisible: boolean;
  isNight: boolean;
  fogColor: string;
  keyColor: string;
  keyIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rimColor: string;
  rimIntensity: number;
  buildingTint: string;
  windowGlow: number;
  rainOpacity: number;
  accentStripColor: string;
}

export interface HudSnapshot {
  gameState: GameState;
  gameMode: GameMode;
  score: number;
  distance: number;
  speedKmh: number;
  combo: number;
  maxCombo: number;
  hp: number;
  maxHp: number;
  surgeCharges: number;
  maxSurgeCharges: number;
  tokensEarned: number;
  totalTokens: number;
  environmentName: string;
  envBgHex: string;
  bossTimerSec: number;
  bossActive: boolean;
  bossName: string;
  bossKind: BossKind | null;
  bossLevel: number;
  bossHp: number;
  bossMaxHp: number;
  bossVulnerable: boolean;
  bossDefeatedCount: number;
  bannerText: string | null;
  bannerSubtext: string | null;
  bannerKind: 'env' | 'boss' | 'victory' | null;
  isTethered: boolean;
  isDiving: boolean;
  isClimbing: boolean;
  altitudeMeters: number;
  overdriveRatio: number; // 0..1 remaining aura duration
  hasShieldAura: boolean;
  ringPowerRatio: number; // 0..1 charged by collecting rings
  ringPowerReady: boolean;
  hyperBoostRatio: number; // 0..1 remaining double-tap hyper boost
  damageFlashRatio: number; // 0..1 red hit flash vignette
  deathReason: string;
  isNewBest: boolean;
}
