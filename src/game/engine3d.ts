import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import { SkyDrifterRig, type RunnerPose } from './character3d';
import { BOSS_ENVIRONMENT, ENVIRONMENTS, blendEnvironments } from './environments';
import { createProceduralCityTextures, type BuildingTextureSet } from './textures';
import type {
  BossKind,
  CustomRigConfig,
  EnvironmentPalette,
  GameMode,
  GameState,
  HudSnapshot,
} from './types';

export const BOSS_INTERVAL_SEC = 180; // Boss encounter every 3 minutes
const ENV_CYCLE_SEC = 48;
const ENV_BLEND_SEC = 8;
const CANYON_HALF_W = 24;
const FLOOR_Y = 0;
const OVERDRIVE_DURATION = 8.5;
const HYPER_BOOST_DURATION = 3.0;
const RINGS_FOR_HYPER = 3;
const MIN_RING_SPACING = 148;
const MAX_HP = 100;
const ENEMY_DAMAGE = 20;
const HAZARD_DAMAGE = 25;
const FIXED_DT = 1 / 120;

// Reusable module-scope math objects (zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _scaleVec = new THREE.Vector3();
const _tmpColor = new THREE.Color();

interface CanyonBuilding {
  group: THREE.Group;
  side: -1 | 1;
  z: number;
  depth: number;
  width: number;
  height: number;
  anchorWorld: THREE.Vector3;
  beacon?: THREE.Mesh;
  beaconPhase: number;
  anchorRing: THREE.Mesh;
}

type WorldItemKind = 'ring' | 'token' | 'core_crystal' | 'shield_orb' | 'updraft' | 'sky_bridge' | 'beacon';

interface WorldItem {
  kind: WorldItemKind;
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  height?: number;
  collected: boolean;
  anim: number;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

type AerialEnemyKind = 'seeker_drone' | 'lancer';

interface AerialEnemy {
  kind: AerialEnemyKind;
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  trackingLocked: boolean;
  nearMissAwarded: boolean;
  hit: boolean;
  bobPhase: number;
}

interface BossProjectile {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  life: number;
  kind: 'dart' | 'orb';
}

interface ActiveBoss {
  kind: BossKind;
  name: string;
  level: number;
  group: THREE.Group;
  reticle: THREE.Mesh;
  accentMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshStandardMaterial;
  x: number;
  y: number;
  zOffset: number;
  hp: number;
  maxHp: number;
  phase: 'entering' | 'cruising' | 'telegraph' | 'attack' | 'vulnerable' | 'staggered';
  phaseTimer: number;
  attackCounter: number;
  hitFlash: number;
  projectiles: BossProjectile[];
}

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class ApexDrift3DEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onRunEnd: (result: {
    score: number;
    distance: number;
    maxCombo: number;
    tokensEarned: number;
    bossesDefeated: number;
    isNewBest: boolean;
  }) => void;
  private sound: SoundEngine;

  // Three.js core
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private fog: THREE.FogExp2;
  private textures: BuildingTextureSet;

  // Lighting & Sky dome
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private skyMat: THREE.ShaderMaterial;
  private skyMesh: THREE.Mesh;
  private streetMesh: THREE.Mesh;

  // Traffic streaks InstancedMesh + Atmospheric Dust Motes + Mist + Light Shafts
  private carInstanced: THREE.InstancedMesh;
  private carData: { x: number; zOffset: number; laneSpeed: number; dir: 1 | -1 }[] = [];
  private dustPoints: THREE.Points;
  private dustPositions: Float32Array;
  private mistGroup: THREE.Group;
  private mistMat: THREE.MeshBasicMaterial;
  private mistLayers: { mesh: THREE.Mesh; baseX: number; baseY: number; zOffset: number; driftSpeed: number; phase: number }[] = [];
  private shaftGroup: THREE.Group;
  private shaftMat: THREE.MeshBasicMaterial;
  private shaftMeshes: { mesh: THREE.Mesh; zOffset: number }[] = [];

  // Shared materials & geos
  private glassBuildingMat: THREE.MeshStandardMaterial;
  private concreteBuildingMat: THREE.MeshStandardMaterial;
  private steelTrimMat: THREE.MeshStandardMaterial;
  private carbonTrimMat: THREE.MeshStandardMaterial;
  private chromeTrimMat: THREE.MeshStandardMaterial;
  private neonStripMat: THREE.MeshStandardMaterial;
  private billboardMats: THREE.MeshBasicMaterial[];
  private anchorRingMat: THREE.MeshStandardMaterial;
  private gateRingMat: THREE.MeshStandardMaterial;
  private gateLensMat: THREE.MeshBasicMaterial;
  private tokenMat: THREE.MeshStandardMaterial;
  private tokenDarkMat: THREE.MeshStandardMaterial;
  private crystalMat: THREE.MeshPhysicalMaterial;
  private crystalInnerMat: THREE.MeshBasicMaterial;
  private shieldPickupMat: THREE.ShaderMaterial;
  private bridgeWarnMat: THREE.MeshStandardMaterial;
  private bridgeStrobeMat: THREE.MeshBasicMaterial;
  private updraftMat: THREE.MeshBasicMaterial;
  private beaconMat: THREE.MeshBasicMaterial;
  private glowSpriteCyanMat: THREE.SpriteMaterial;
  private glowSpriteGoldMat: THREE.SpriteMaterial;
  private glowSpriteVioletMat: THREE.SpriteMaterial;
  private glowSpriteRedMat: THREE.SpriteMaterial;
  private enemyHullMat: THREE.MeshStandardMaterial;
  private enemyEyeMat: THREE.MeshBasicMaterial;
  private enemyFlameMat: THREE.MeshBasicMaterial;
  private beaconGeo: THREE.BufferGeometry;
  private particleGeo: THREE.OctahedronGeometry;
  private rainLines: THREE.LineSegments;
  private rainPositions: Float32Array;
  private rainMat: THREE.LineBasicMaterial;
  private hyperLines: THREE.LineSegments;
  private hyperPositions: Float32Array;
  private hyperMat: THREE.LineBasicMaterial;
  private hyperGeo: THREE.BufferGeometry;
  private sonicRingGeo: THREE.TorusGeometry;
  private sonicRings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; age: number }[] = [];
  private sonicRingTimer = 0;

  // Hero & Tether visuals
  private hero: SkyDrifterRig;
  private tetherMesh: THREE.Mesh;
  private tetherMat: THREE.MeshBasicMaterial;
  private tetherFlare: THREE.Mesh;
  private previewMarker: THREE.Mesh;
  private trailGeo: THREE.BufferGeometry;
  private trailPositions: Float32Array;
  private trailLine: THREE.Line;
  private trailPoints: THREE.Vector3[] = [];
  private trailMat: THREE.LineBasicMaterial;
  private leftTipGeo: THREE.BufferGeometry;
  private rightTipGeo: THREE.BufferGeometry;
  private leftTipPositions: Float32Array;
  private rightTipPositions: Float32Array;
  private leftTipLine: THREE.Line;
  private rightTipLine: THREE.Line;
  private leftTipPoints: THREE.Vector3[] = [];
  private rightTipPoints: THREE.Vector3[] = [];
  private wingTipMat: THREE.LineBasicMaterial;
  private contactShadow: THREE.Mesh;

  // World pools
  private buildings: CanyonBuilding[] = [];
  private items: WorldItem[] = [];
  private enemies: AerialEnemy[] = [];
  private particles: BurstParticle[] = [];
  private boss: ActiveBoss | null = null;
  private nextSpawnZ = -20;
  private nextItemZ = -68;
  private lastRingZ = 0;
  private enemySpawnTimer = 2.6;

  // Choreographed inline flight-line generator state
  private flightLineX = 0;
  private flightLineY = 44;
  private flightStartX = 0;
  private flightStartY = 44;
  private flightTargetX = 0;
  private flightTargetY = 44;
  private flightPattern: 'straight' | 'climb_arc' | 'dive_arc' | 'weave' | 'bridge_over' | 'bridge_under' = 'straight';
  private flightStep = 0;
  private flightSteps = 6;
  private flightBridgePlaced = false;
  private flightRingPlaced = false;

  // Loop & Timing
  private rafId = 0;
  private isDisposed = false;
  private lastTimestamp = 0;
  private accumulator = 0;
  private hudThrottle = 0;
  private time = 0;

  // Game State
  private gameState: GameState = 'TITLE_MENU';
  private gameMode: GameMode = 'ENDLESS';
  private hangarMode = false;
  private hangarYaw = 0;
  private rigConfig: CustomRigConfig;
  private bestScoreRef = 0;
  private totalTokensRef = 0;

  // Environment Transition State
  private envIndex = 0;
  private envTimer = 0;
  private envBlend = 1;
  private fromEnv: EnvironmentPalette = ENVIRONMENTS[0];
  private targetEnv: EnvironmentPalette = ENVIRONMENTS[0];
  private currentEnv: EnvironmentPalette = ENVIRONMENTS[0];

  // Player 3D Physics State (-Z forward, +Y up, +X right)
  private px = 0;
  private py = 46;
  private pz = 0;
  private vx = 0;
  private vy = 0;
  private vz = -56;

  // Smooth spring-damped roll (banking) & pitch (altitude control)
  private rollAngle = 0;  // + = banked left, - = banked right
  private rollVel = 0;
  private pitchAngle = 0; // + = nose UP climbing, - = nose DOWN diving
  private pitchVel = 0;
  private wallDraftRatio = 0;
  private groundEffectRatio = 0;

  private hp = MAX_HP;
  private maxHp = MAX_HP;
  private invulnTimer = 0;
  private damageFlashTimer = 0;
  private deathReason = '';
  private isNewBest = false;

  // Controls
  private tetherHeld = false;
  private diveBtnHeld = false;
  private climbBtnHeld = false;
  private steerInput = 0; // -1 left .. +1 right
  private pitchInput = 0; // -1 lower (dive) .. +1 higher (climb)

  // Tether Pendulum State
  private tethered = false;
  private tetherAnchor = new THREE.Vector3();
  private tetherSide: -1 | 1 = 1;
  private lastTetherSide: -1 | 1 = -1;
  private ropeLen = 28;
  private tetherDuration = 0;
  private tetherCooldown = 0;

  // Surge / Flip / Power-up Aura / Juice
  private surgeCharges = 2;
  private maxSurgeCharges = 2;
  private surgeRechargeTimer = 0;
  private surgeActiveTimer = 0;
  private flipTimer = 0;
  private flipAngle = 0;
  private powerupAnimTimer = 0;
  private powerupSpin = 0;
  private overdriveTimer = 0;
  private hasShieldAura = false;
  private ringPowerCharge = 0; // 0..RINGS_FOR_HYPER
  private hyperBoostTimer = 0;
  private hyperSpinAngle = 0;
  private boostRatio = 0;
  private strikeTimer = 0;
  private hitStopTimer = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private camBank = 0;
  private camFov = 62;

  // Scoring
  private distance = 0;
  private bonusScore = 0;
  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private comboDecayTimer = 0;
  private tokensEarned = 0;

  // Boss Schedule
  private bossTimerSec = BOSS_INTERVAL_SEC;
  private bossesDefeatedThisRun = 0;
  private bossCycleIndex = 0;

  // Banner
  private bannerText: string | null = null;
  private bannerSubtext: string | null = null;
  private bannerKind: HudSnapshot['bannerKind'] = null;
  private bannerTimer = 0;

  constructor(options: {
    container: HTMLElement;
    rigConfig: CustomRigConfig;
    bestScore: number;
    totalTokens: number;
    muted: boolean;
    onHudUpdate: (snapshot: HudSnapshot) => void;
    onRunEnd: (result: {
      score: number;
      distance: number;
      maxCombo: number;
      tokensEarned: number;
      bossesDefeated: number;
      isNewBest: boolean;
    }) => void;
  }) {
    this.container = options.container;
    this.rigConfig = options.rigConfig;
    this.bestScoreRef = options.bestScore;
    this.totalTokensRef = options.totalTokens;
    this.onHudUpdate = options.onHudUpdate;
    this.onRunEnd = options.onRunEnd;

    this.sound = new SoundEngine();
    this.sound.setMuted(options.muted);

    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    this.container.appendChild(canvas);
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(ENVIRONMENTS[0].fogColor, 0.0046);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const w = Math.max(300, this.container.clientWidth || 390);
    const h = Math.max(400, this.container.clientHeight || 844);
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.5, 560);
    this.renderer.setSize(w, h, false);

    this.textures = createProceduralCityTextures(this.renderer.capabilities.getMaxAnisotropy());

    // 3-point warm/cool outdoor studio rig
    this.hemiLight = new THREE.HemisphereLight(
      ENVIRONMENTS[0].hemiSky,
      ENVIRONMENTS[0].hemiGround,
      ENVIRONMENTS[0].hemiIntensity
    );
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(ENVIRONMENTS[0].keyColor, ENVIRONMENTS[0].keyIntensity);
    this.keyLight.position.set(35, 90, 40);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(1024, 1024);
      this.keyLight.shadow.camera.near = 10;
      this.keyLight.shadow.camera.far = 220;
      const d = 42;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.bias = -0.0005;
      this.keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(ENVIRONMENTS[0].rimColor, ENVIRONMENTS[0].rimIntensity);
    this.rimLight.position.set(-28, 30, -80);
    this.scene.add(this.rimLight);

    // Rich vertical gradient sky dome with solar halo
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color(ENVIRONMENTS[0].skyTop) },
        uMid: { value: new THREE.Color(ENVIRONMENTS[0].skyMid) },
        uBottom: { value: new THREE.Color(ENVIRONMENTS[0].skyBottom) },
        uSunColor: { value: new THREE.Color(ENVIRONMENTS[0].sunColor) },
        uSunDir: { value: new THREE.Vector3(0.08, 0.3, -1.0).normalize() },
        uSunVisible: { value: 1.0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uBottom;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uSunVisible;
        varying vec3 vWorldDir;
        void main() {
          float h = clamp(vWorldDir.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(uBottom, uMid, smoothstep(0.42, 0.66, h));
          col = mix(col, uTop, smoothstep(0.64, 0.96, h));
          if (uSunVisible > 0.1) {
            float d = max(dot(normalize(vWorldDir), uSunDir), 0.0);
            col += uSunColor * pow(d, 180.0) * 1.25;
            col += uSunColor * pow(d, 12.0) * 0.38;
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(420, 24, 16), this.skyMat);
    this.scene.add(this.skyMesh);

    // Endless gleaming avenue far below
    const streetMat = new THREE.MeshStandardMaterial({
      map: this.textures.streetMap,
      emissiveMap: this.textures.streetMap,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.85,
      roughness: 0.36,
      metalness: 0.48,
    });
    this.streetMesh = new THREE.Mesh(new THREE.PlaneGeometry(58, 560), streetMat);
    this.streetMesh.rotation.x = -Math.PI / 2;
    this.streetMesh.position.set(0, FLOOR_Y, -190);
    this.scene.add(this.streetMesh);

    // Instanced moving 3D traffic light streaks on avenue below
    const carGeo = new THREE.BoxGeometry(0.95, 0.42, 7.5);
    const carMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.carInstanced = new THREE.InstancedMesh(carGeo, carMat, 36);
    this.carInstanced.frustumCulled = false;
    for (let i = 0; i < 36; i++) {
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const lane = i % 3;
      this.carData.push({
        x: dir === 1 ? -14 + lane * 4.2 : 5.6 + lane * 4.2,
        zOffset: -Math.random() * 280,
        laneSpeed: 22 + Math.random() * 24,
        dir,
      });
      _tmpColor.set(dir === 1 ? '#fef08a' : '#fb7185');
      this.carInstanced.setColorAt(i, _tmpColor);
    }
    this.carInstanced.instanceColor!.needsUpdate = true;
    this.scene.add(this.carInstanced);

    // Floating sunlit atmospheric dust motes for thrilling 3D speed parallax
    const dustCount = 120;
    this.dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      this.dustPositions[i * 3 + 0] = (Math.random() - 0.5) * 52;
      this.dustPositions[i * 3 + 1] = 10 + Math.random() * 82;
      this.dustPositions[i * 3 + 2] = -Math.random() * 140;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: '#f8fafc',
      size: 0.45,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.dustPoints);

    // Volumetric low-canyon mist sheets drifting between skyscrapers
    this.mistGroup = new THREE.Group();
    this.mistMat = new THREE.MeshBasicMaterial({
      map: this.textures.mistMap,
      color: ENVIRONMENTS[0].fogColor,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mistGeo = new THREE.PlaneGeometry(66, 26);
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(mistGeo, this.mistMat);
      const baseX = (i % 2 === 0 ? -1 : 1) * (6 + Math.random() * 10);
      const baseY = 8 + Math.random() * 10;
      const zOffset = -20 - i * 26;
      m.position.set(baseX, baseY, zOffset);
      this.mistGroup.add(m);
      this.mistLayers.push({
        mesh: m,
        baseX,
        baseY,
        zOffset,
        driftSpeed: 0.6 + Math.random() * 0.7,
        phase: Math.random() * Math.PI * 2,
      });
    }
    this.scene.add(this.mistGroup);

    // Diagonal atmospheric sunlit light shafts across the canyon
    this.shaftGroup = new THREE.Group();
    this.shaftMat = new THREE.MeshBasicMaterial({
      color: ENVIRONMENTS[0].sunColor,
      transparent: true,
      opacity: 0.065,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const shaftGeo = new THREE.PlaneGeometry(24, 150);
    for (let i = 0; i < 6; i++) {
      const shaft = new THREE.Mesh(shaftGeo, this.shaftMat);
      shaft.rotation.z = -0.34;
      shaft.rotation.y = 0.25;
      const zOffset = -42 - i * 52;
      shaft.position.set(i % 2 === 0 ? -8 : 8, 56, zOffset);
      this.shaftGroup.add(shaft);
      this.shaftMeshes.push({ mesh: shaft, zOffset });
    }
    this.scene.add(this.shaftGroup);

    // Shared skyscraper & world object PBR materials
    this.glassBuildingMat = new THREE.MeshStandardMaterial({
      map: this.textures.glassMap,
      emissiveMap: this.textures.glassEmissive,
      emissive: new THREE.Color('#ffdfb0'),
      emissiveIntensity: ENVIRONMENTS[0].windowGlow,
      color: new THREE.Color(ENVIRONMENTS[0].buildingTint),
      roughness: 0.2,
      metalness: 0.72,
    });
    this.concreteBuildingMat = new THREE.MeshStandardMaterial({
      map: this.textures.concreteMap,
      emissiveMap: this.textures.concreteEmissive,
      emissive: new THREE.Color('#ffd39e'),
      emissiveIntensity: ENVIRONMENTS[0].windowGlow,
      color: new THREE.Color(ENVIRONMENTS[0].buildingTint),
      roughness: 0.76,
      metalness: 0.14,
    });
    this.steelTrimMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      map: this.textures.brushedMetalMap,
      roughness: 0.34,
      metalness: 0.88,
    });
    this.carbonTrimMat = new THREE.MeshStandardMaterial({
      color: '#1b2230',
      bumpMap: this.textures.carbonBumpMap,
      bumpScale: 0.08,
      roughness: 0.42,
      metalness: 0.65,
    });
    this.chromeTrimMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.14,
      metalness: 0.96,
    });
    this.neonStripMat = new THREE.MeshStandardMaterial({
      color: ENVIRONMENTS[0].accentStripColor,
      emissive: ENVIRONMENTS[0].accentStripColor,
      emissiveIntensity: 1.45,
      roughness: 0.2,
      metalness: 0.3,
    });
    this.billboardMats = this.textures.billboardMaps.map(
      (map) =>
        new THREE.MeshBasicMaterial({
          map,
          color: '#ffffff',
        })
    );
    this.anchorRingMat = new THREE.MeshStandardMaterial({
      color: this.rigConfig.accent,
      emissive: this.rigConfig.accent,
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.4,
    });
    this.gateRingMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0ea5e9',
      emissiveIntensity: 1.55,
      roughness: 0.16,
      metalness: 0.72,
    });
    this.gateLensMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.tokenMat = new THREE.MeshStandardMaterial({
      color: '#d9a441',
      map: this.textures.brushedMetalMap,
      emissive: '#b45309',
      emissiveIntensity: 0.55,
      roughness: 0.22,
      metalness: 0.94,
    });
    this.tokenDarkMat = new THREE.MeshStandardMaterial({
      color: '#1e2433',
      bumpMap: this.textures.carbonBumpMap,
      bumpScale: 0.06,
      roughness: 0.35,
      metalness: 0.85,
    });
    this.crystalMat = new THREE.MeshPhysicalMaterial({
      color: '#18181b',
      roughness: 0.08,
      metalness: 0.88,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });
    this.crystalInnerMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.95,
    });
    this.shieldPickupMat = new THREE.ShaderMaterial({
      transparent: false,
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        varying vec3 vLocal;
        void main() {
          vLocal = normalize(position);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        varying vec3 vLocal;
        uniform float uTime;
        void main() {
          vec3 n = normalize(vNormal);
          vec3 v = normalize(vViewPos);
          float fresnel = pow(1.0 - max(dot(n, v), 0.0), 2.0);
          float swirl = 0.5 + 0.5 * sin(vLocal.x * 7.0 + vLocal.y * 9.0 + uTime * 2.5);
          float swirl2 = 0.5 + 0.5 * cos(vLocal.z * 8.0 - vLocal.y * 6.0 - uTime * 2.0);
          vec3 deep = vec3(0.08, 0.04, 0.25);
          vec3 violet = vec3(0.55, 0.2, 0.95);
          vec3 magenta = vec3(0.92, 0.28, 0.72);
          vec3 cyan = vec3(0.25, 0.88, 1.0);
          vec3 col = mix(deep, violet, swirl);
          col = mix(col, magenta, swirl2 * 0.65);
          col = mix(col, cyan, fresnel * 0.95);
          gl_FragColor = vec4(col * (1.0 + fresnel * 0.7), 1.0);
        }
      `,
    });
    this.bridgeWarnMat = new THREE.MeshStandardMaterial({
      color: '#ea580c',
      emissive: '#c2410c',
      emissiveIntensity: 1.25,
      roughness: 0.35,
      metalness: 0.55,
    });
    this.bridgeStrobeMat = new THREE.MeshBasicMaterial({
      color: '#f8fafc',
    });
    this.updraftMat = new THREE.MeshBasicMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.beaconMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.glowSpriteCyanMat = new THREE.SpriteMaterial({
      map: this.textures.glowSpriteMap,
      color: '#38bdf8',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.glowSpriteGoldMat = new THREE.SpriteMaterial({
      map: this.textures.glowSpriteMap,
      color: '#fbbf24',
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.glowSpriteVioletMat = new THREE.SpriteMaterial({
      map: this.textures.glowSpriteMap,
      color: '#a855f7',
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.glowSpriteRedMat = new THREE.SpriteMaterial({
      map: this.textures.glowSpriteMap,
      color: '#f43f5e',
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.enemyHullMat = new THREE.MeshStandardMaterial({
      color: '#1f2937',
      map: this.textures.brushedMetalMap,
      bumpMap: this.textures.carbonBumpMap,
      bumpScale: 0.08,
      roughness: 0.28,
      metalness: 0.88,
    });
    this.enemyEyeMat = new THREE.MeshBasicMaterial({
      color: '#fb7185',
    });
    this.enemyFlameMat = new THREE.MeshBasicMaterial({
      color: '#f43f5e',
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    // Sleek AR flight-director chevron geometry
    const chevShape = new THREE.Shape();
    chevShape.moveTo(0, 0.55);
    chevShape.lineTo(1.2, -0.35);
    chevShape.lineTo(0.88, -0.52);
    chevShape.lineTo(0, 0.16);
    chevShape.lineTo(-0.88, -0.52);
    chevShape.lineTo(-1.2, -0.35);
    chevShape.closePath();
    this.beaconGeo = new THREE.ExtrudeGeometry(chevShape, {
      depth: 0.14,
      bevelEnabled: false,
    });
    this.beaconGeo.translate(0, 0, -0.07);
    this.particleGeo = new THREE.OctahedronGeometry(0.42, 0);

    // Rain streaks
    const rainCount = 190;
    this.rainPositions = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 62;
      const ry = Math.random() * 110;
      const rz = (Math.random() - 0.5) * 140;
      this.rainPositions[i * 6 + 0] = rx;
      this.rainPositions[i * 6 + 1] = ry;
      this.rainPositions[i * 6 + 2] = rz;
      this.rainPositions[i * 6 + 3] = rx - 0.4;
      this.rainPositions[i * 6 + 4] = ry - 5.2;
      this.rainPositions[i * 6 + 5] = rz + 1.2;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: '#dbeafe',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
    this.scene.add(this.rainLines);

    // 3D Hyperspace speed-blur tunnel lines rushing past camera during Hyper Boost
    const hyperCount = 190;
    this.hyperPositions = new Float32Array(hyperCount * 6);
    for (let i = 0; i < hyperCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 5.5 + Math.random() * 19;
      const hx = Math.cos(ang) * rad;
      const hy = Math.sin(ang) * rad;
      const hz = -Math.random() * 160;
      const len = 16 + Math.random() * 26;
      this.hyperPositions[i * 6 + 0] = hx;
      this.hyperPositions[i * 6 + 1] = hy;
      this.hyperPositions[i * 6 + 2] = hz;
      this.hyperPositions[i * 6 + 3] = hx;
      this.hyperPositions[i * 6 + 4] = hy;
      this.hyperPositions[i * 6 + 5] = hz + len;
    }
    this.hyperGeo = new THREE.BufferGeometry();
    this.hyperGeo.setAttribute('position', new THREE.BufferAttribute(this.hyperPositions, 3));
    this.hyperMat = new THREE.LineBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.hyperLines = new THREE.LineSegments(this.hyperGeo, this.hyperMat);
    this.hyperLines.frustumCulled = false;
    this.hyperLines.visible = false;
    this.scene.add(this.hyperLines);
    this.sonicRingGeo = new THREE.TorusGeometry(3.2, 0.24, 10, 42);

    // Hero Rig
    this.hero = new SkyDrifterRig(this.rigConfig);
    this.scene.add(this.hero.root);

    this.contactShadow = new THREE.Mesh(
      new THREE.CircleGeometry(2.8, 20),
      new THREE.MeshBasicMaterial({
        color: '#000000',
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = FLOOR_Y + 0.08;
    this.scene.add(this.contactShadow);

    // Tether Cable + Flare + Anchor Preview
    this.tetherMat = new THREE.MeshBasicMaterial({
      color: this.rigConfig.accent,
      transparent: true,
      opacity: 0.95,
    });
    this.tetherMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1, 8, 1, true), this.tetherMat);
    this.tetherMesh.visible = false;
    this.scene.add(this.tetherMesh);

    this.tetherFlare = new THREE.Mesh(new THREE.SphereGeometry(0.88, 10, 10), this.tetherMat);
    this.tetherFlare.visible = false;
    this.scene.add(this.tetherFlare);

    this.previewMarker = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.2, 8, 24), this.tetherMat);
    this.previewMarker.visible = false;
    this.scene.add(this.previewMarker);

    // Motion trail ribbon
    const trailLen = 26;
    this.trailPositions = new Float32Array(trailLen * 3);
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    this.trailMat = new THREE.LineBasicMaterial({
      color: this.rigConfig.accent,
      transparent: true,
      opacity: 0.72,
    });
    this.trailLine = new THREE.Line(this.trailGeo, this.trailMat);
    this.trailLine.frustumCulled = false;
    this.scene.add(this.trailLine);

    // Dual wingtip slipstream contrails driven by sculpted wingtip markers
    const tipTrailLen = 22;
    this.leftTipPositions = new Float32Array(tipTrailLen * 3);
    this.rightTipPositions = new Float32Array(tipTrailLen * 3);
    this.leftTipGeo = new THREE.BufferGeometry();
    this.rightTipGeo = new THREE.BufferGeometry();
    this.leftTipGeo.setAttribute('position', new THREE.BufferAttribute(this.leftTipPositions, 3));
    this.rightTipGeo.setAttribute('position', new THREE.BufferAttribute(this.rightTipPositions, 3));
    this.wingTipMat = new THREE.LineBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.leftTipLine = new THREE.Line(this.leftTipGeo, this.wingTipMat);
    this.rightTipLine = new THREE.Line(this.rightTipGeo, this.wingTipMat);
    this.leftTipLine.frustumCulled = false;
    this.rightTipLine.frustumCulled = false;
    this.scene.add(this.leftTipLine);
    this.scene.add(this.rightTipLine);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resetWorld('TITLE_MENU', 'ENDLESS');
    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  public setRigConfig(config: CustomRigConfig): void {
    this.rigConfig = config;
    this.hero.applyConfig(config);
    this.tetherMat.color.set(config.accent);
    this.trailMat.color.set(config.accent);
    this.anchorRingMat.color.set(config.accent);
    this.anchorRingMat.emissive.set(config.accent);
  }

  public setHangarMode(enabled: boolean): void {
    this.hangarMode = enabled;
    if (enabled) {
      this.hangarYaw = 0.25;
      this.tetherMesh.visible = false;
      this.tetherFlare.visible = false;
      this.previewMarker.visible = false;
      this.sound.updateWind(0, false, false);
    }
  }

  public rotateHangar(deltaX: number): void {
    this.hangarYaw += deltaX * 0.012;
  }

  public setMuted(muted: boolean): void {
    this.sound.setMuted(muted);
  }

  public updatePersistedTotals(bestScore: number, totalTokens: number): void {
    this.bestScoreRef = bestScore;
    this.totalTokensRef = totalTokens;
    if (this.gameState !== 'PLAYING') this.emitHud();
  }

  public setGameMode(mode: GameMode): void {
    this.gameMode = mode;
    this.emitHud();
  }

  public startGame(mode?: GameMode): void {
    this.sound.unlock();
    this.hangarMode = false;
    const chosen = mode ?? this.gameMode;
    this.resetWorld('PLAYING', chosen);
    this.sound.playWebThwip(1.0);
    if (chosen === 'BOSS_RUSH') {
      this.showBanner('Boss Rush', 'Target incoming ahead', 'boss', 2.2);
    } else {
      this.showBanner('Golden Sunset', 'Dodge interceptors · Pass through rings', 'env', 2.2);
    }
    this.emitHud();
  }

  public togglePause(): void {
    if (this.gameState === 'PLAYING') {
      this.gameState = 'PAUSED';
      this.tetherHeld = false;
      this.diveBtnHeld = false;
      this.climbBtnHeld = false;
      this.steerInput = 0;
      this.pitchInput = 0;
      this.sound.updateWind(0, false, false);
      this.emitHud();
    } else if (this.gameState === 'PAUSED') {
      this.gameState = 'PLAYING';
      this.hangarMode = false;
      this.lastTimestamp = performance.now();
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    this.hangarMode = false;
    this.resetWorld('TITLE_MENU', this.gameMode);
    this.sound.updateWind(0, false, false);
    this.emitHud();
  }

  public setTetherInput(held: boolean): void {
    this.sound.unlock();
    if (this.gameState !== 'PLAYING' || this.hangarMode) return;
    if (held && !this.tetherHeld) {
      this.tetherHeld = true;
      this.tryAttachTether();
    } else if (!held && this.tetherHeld) {
      this.tetherHeld = false;
      if (this.tethered) this.releaseTether();
    }
  }

  public setDiveInput(held: boolean): void {
    this.sound.unlock();
    if (this.gameState !== 'PLAYING' || this.hangarMode) return;
    this.diveBtnHeld = held;
    if (held && this.tethered) this.releaseTether(true);
  }

  public setClimbInput(held: boolean): void {
    this.sound.unlock();
    if (this.gameState !== 'PLAYING' || this.hangarMode) return;
    this.climbBtnHeld = held;
  }

  public setSteerInput(val: number): void {
    this.steerInput = Math.max(-1, Math.min(1, val));
  }

  public setPitchInput(val: number): void {
    this.pitchInput = Math.max(-1, Math.min(1, val));
  }

  public triggerSurgeOrStrike(): void {
    this.sound.unlock();
    if (this.gameState !== 'PLAYING' || this.hangarMode) return;

    if (this.boss && this.boss.phase === 'vulnerable' && this.strikeTimer <= 0) {
      this.strikeTimer = 0.28;
      this.tethered = false;
      this.sound.playWebZip();
      this.boostRatio = 1.25;
      this.addShake(0.14, 0.55);
      return;
    }

    if (this.surgeCharges <= 0 || this.surgeActiveTimer > 0) return;
    this.surgeCharges -= 1;
    this.tethered = false;
    this.surgeActiveTimer = 0.36;
    this.boostRatio = 1.2;
    this.vz = Math.min(this.vz - 24, -76);
    this.vy = Math.max(this.vy, 14) + 12;
    this.hero.triggerAuraBurst(this.rigConfig.accent);
    this.sound.playWebZip();
    this.spawnBurst(this.px, this.py, this.pz, this.rigConfig.accent, 14);
    this.addShake(0.12, 0.42);
  }

  public triggerHyperBoost(): boolean {
    this.sound.unlock();
    if (this.gameState !== 'PLAYING' || this.hangarMode) return false;
    if (this.hyperBoostTimer > 0.2 || this.ringPowerCharge < RINGS_FOR_HYPER) return false;

    this.ringPowerCharge = 0;
    this.hyperBoostTimer = HYPER_BOOST_DURATION;
    this.hyperSpinAngle = 0;
    this.tethered = false;
    this.surgeActiveTimer = 0;
    this.hitStopTimer = 0.055;
    this.boostRatio = 2.4;
    this.vz = Math.min(this.vz - 96, -180);
    this.sonicRingTimer = 0;
    this.spawnSonicRing();
    this.hero.triggerAuraBurst('#e0f2fe');
    this.sound.playHyperBoost();
    this.spawnBurst(this.px, this.py, this.pz, '#38bdf8', 36);
    this.spawnBurst(this.px, this.py, this.pz, '#f8fafc', 22);
    this.addShake(0.36, 1.15);
    this.showBanner('Sonic Boom', '3s Mach Overdrive', 'victory', 1.6);
    this.emitHud();
    return true;
  }

  private spawnSonicRing(): void {
    const mat = new THREE.MeshBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.sonicRingGeo, mat);
    mesh.position.set(this.px, this.py, this.pz - 1.5);
    this.scene.add(mesh);
    this.sonicRings.push({ mesh, mat, age: 0 });
  }

  public handleResize(): void {
    const w = Math.max(300, this.container.clientWidth || 390);
    const h = Math.max(400, this.container.clientHeight || 844);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  }

  public dispose(): void {
    this.isDisposed = true;
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.rafId);
    this.sound.updateWind(0, false, false);
    this.hero.dispose();
    this.textures.dispose();
    this.glassBuildingMat.dispose();
    this.concreteBuildingMat.dispose();
    this.steelTrimMat.dispose();
    this.carbonTrimMat.dispose();
    this.chromeTrimMat.dispose();
    this.neonStripMat.dispose();
    this.billboardMats.forEach((m) => m.dispose());
    this.anchorRingMat.dispose();
    this.gateRingMat.dispose();
    this.gateLensMat.dispose();
    this.tokenMat.dispose();
    this.tokenDarkMat.dispose();
    this.crystalMat.dispose();
    this.crystalInnerMat.dispose();
    this.shieldPickupMat.dispose();
    this.bridgeWarnMat.dispose();
    this.bridgeStrobeMat.dispose();
    this.updraftMat.dispose();
    this.beaconMat.dispose();
    this.glowSpriteCyanMat.dispose();
    this.glowSpriteGoldMat.dispose();
    this.glowSpriteVioletMat.dispose();
    this.glowSpriteRedMat.dispose();
    this.enemyHullMat.dispose();
    this.enemyEyeMat.dispose();
    this.enemyFlameMat.dispose();
    this.beaconGeo.dispose();
    this.mistMat.dispose();
    this.shaftMat.dispose();
    this.wingTipMat.dispose();
    this.leftTipGeo.dispose();
    this.rightTipGeo.dispose();
    this.trailGeo.dispose();
    this.tetherMat.dispose();
    this.trailMat.dispose();
    this.rainMat.dispose();
    this.hyperMat.dispose();
    this.hyperGeo.dispose();
    this.sonicRingGeo.dispose();
    for (const sr of this.sonicRings) {
      this.scene.remove(sr.mesh);
      sr.mat.dispose();
    }
    this.skyMat.dispose();
    this.particleGeo.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private resetWorld(nextState: GameState, mode: GameMode): void {
    this.gameState = nextState;
    this.gameMode = mode;
    this.envIndex = 0;
    this.envTimer = 0;
    this.envBlend = 1;
    this.fromEnv = ENVIRONMENTS[0];
    this.targetEnv = ENVIRONMENTS[0];
    this.currentEnv = ENVIRONMENTS[0];
    this.applyEnvironmentToScene(this.currentEnv);

    this.px = 0;
    this.py = 44;
    this.pz = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = -56;
    this.rollAngle = 0;
    this.rollVel = 0;
    this.pitchAngle = 0;
    this.pitchVel = 0;
    this.wallDraftRatio = 0;
    this.groundEffectRatio = 0;

    this.hp = this.maxHp;
    this.invulnTimer = 0;
    this.damageFlashTimer = 0;
    this.deathReason = '';
    this.isNewBest = false;

    this.tetherHeld = false;
    this.diveBtnHeld = false;
    this.climbBtnHeld = false;
    this.steerInput = 0;
    this.pitchInput = 0;
    this.tethered = false;
    this.tetherDuration = 0;
    this.tetherCooldown = 0;
    this.lastTetherSide = -1;

    this.surgeCharges = this.maxSurgeCharges;
    this.surgeRechargeTimer = 0;
    this.surgeActiveTimer = 0;
    this.flipTimer = 0;
    this.flipAngle = 0;
    this.powerupAnimTimer = 0;
    this.powerupSpin = 0;
    this.overdriveTimer = 0;
    this.hasShieldAura = false;
    this.ringPowerCharge = 0;
    this.hyperBoostTimer = 0;
    this.hyperSpinAngle = 0;
    this.boostRatio = 0;
    this.strikeTimer = 0;
    this.hitStopTimer = 0;
    this.shakeTimer = 0;
    this.camBank = 0;
    this.camFov = 62;

    this.distance = 0;
    this.bonusScore = 0;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboDecayTimer = 0;
    this.tokensEarned = 0;

    this.bossTimerSec = mode === 'BOSS_RUSH' ? 3 : BOSS_INTERVAL_SEC;
    this.bossesDefeatedThisRun = 0;
    this.bossCycleIndex = 0;

    this.bannerText = null;
    this.bannerSubtext = null;
    this.bannerKind = null;
    this.bannerTimer = 0;

    for (const b of this.buildings) this.scene.remove(b.group);
    this.buildings = [];
    for (const it of this.items) this.scene.remove(it.mesh);
    this.items = [];
    for (const en of this.enemies) this.scene.remove(en.mesh);
    this.enemies = [];
    for (const p of this.particles) this.scene.remove(p.mesh);
    this.particles = [];
    if (this.boss) {
      for (const pr of this.boss.projectiles) this.scene.remove(pr.mesh);
      this.scene.remove(this.boss.group);
      this.boss = null;
    }

    this.trailPoints = [];
    for (let i = 0; i < 26; i++) {
      this.trailPoints.push(new THREE.Vector3(this.px, this.py, this.pz + i * 0.35));
    }
    this.leftTipPoints = [];
    this.rightTipPoints = [];
    for (let i = 0; i < 22; i++) {
      this.leftTipPoints.push(new THREE.Vector3(this.px - 0.7, this.py, this.pz + i * 0.32));
      this.rightTipPoints.push(new THREE.Vector3(this.px + 0.7, this.py, this.pz + i * 0.32));
    }

    // Clear active sonic rings & tunnel lines on reset
    for (const sr of this.sonicRings) {
      this.scene.remove(sr.mesh);
      sr.mat.dispose();
    }
    this.sonicRings = [];
    this.sonicRingTimer = 0;
    this.hyperLines.visible = false;

    // Seed choreographed flight ribbon with deliberate steering offsets & spacious ring intervals
    this.flightLineX = Math.random() > 0.5 ? 7.5 : -7.5;
    this.flightLineY = 48;
    this.flightStartX = this.flightLineX;
    this.flightStartY = 48;
    this.flightTargetX = -this.flightLineX * 1.1;
    this.flightTargetY = Math.random() > 0.5 ? 58 : 32;
    this.flightPattern = 'weave';
    this.flightStep = 0;
    this.flightSteps = 5;
    this.flightBridgePlaced = false;
    this.flightRingPlaced = false;
    this.lastRingZ = 80;
    this.enemySpawnTimer = 2.8;

    for (let i = 0; i < this.shaftMeshes.length; i++) {
      this.shaftMeshes[i].zOffset = -42 - i * 52;
      this.shaftMeshes[i].mesh.position.z = this.pz + this.shaftMeshes[i].zOffset;
    }

    this.nextSpawnZ = 18;
    this.nextItemZ = -68;
    this.ensureCanyonGenerated();
  }

  private ensureCanyonGenerated(): void {
    const horizonZ = this.pz - 330;
    while (this.nextSpawnZ > horizonZ) {
      const depth = 22 + Math.random() * 14;
      this.spawnBuildingPair(this.nextSpawnZ, depth);
      this.nextSpawnZ -= depth + 3.5 + Math.random() * 4.5;
    }

    while (this.nextItemZ > this.pz - 300) {
      const stepSpacing = this.spawnFlightLineItem(this.nextItemZ);
      this.nextItemZ -= stepSpacing;
    }

    const cullZ = this.pz + 55;
    this.buildings = this.buildings.filter((b) => {
      if (b.z - b.depth > cullZ) {
        this.scene.remove(b.group);
        return false;
      }
      return true;
    });
    this.items = this.items.filter((it) => {
      if (it.z > cullZ || (it.collected && it.anim >= 1)) {
        this.scene.remove(it.mesh);
        return false;
      }
      return true;
    });
  }

  private spawnBuildingPair(z: number, depth: number): void {
    ([-1, 1] as const).forEach((side) => {
      const width = 18 + Math.random() * 12;
      const height = 78 + Math.random() * 92;
      const group = new THREE.Group();
      const mat = Math.random() > 0.45 ? this.glassBuildingMat : this.concreteBuildingMat;

      const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), mat);
      body.position.set(0, height * 0.5, 0);
      body.receiveShadow = true;
      group.add(body);

      // Architectural glowing vertical edge accent strip facing the canyon!
      if (Math.random() > 0.48) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.42, height * 0.78, 0.42), this.neonStripMat);
        strip.position.set(-side * (width * 0.5 + 0.12), height * 0.44, depth * 0.36);
        group.add(strip);
      }

      // Futuristic glowing architectural billboards mounted on canyon-facing facades
      if (Math.random() > 0.62 && this.billboardMats.length > 0) {
        const bMat = this.billboardMats[Math.floor(Math.random() * this.billboardMats.length)];
        const bW = Math.min(depth * 0.72, 16);
        const bH = bW * 0.48;
        const board = new THREE.Mesh(new THREE.PlaneGeometry(bW, bH), bMat);
        board.position.set(-side * (width * 0.5 + 0.35), 26 + Math.random() * 38, 0);
        board.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
        group.add(board);
      }

      const hasCrown = Math.random() > 0.35;
      if (hasCrown) {
        const cW = width * 0.74;
        const cH = 12 + Math.random() * 18;
        const cD = depth * 0.74;
        const crown = new THREE.Mesh(new THREE.BoxGeometry(cW, cH, cD), this.steelTrimMat);
        crown.position.set(0, height + cH * 0.5, 0);
        group.add(crown);
      }

      let beacon: THREE.Mesh | undefined;
      if (Math.random() > 0.5) {
        const spireH = 14 + Math.random() * 18;
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.55, spireH, 6), this.steelTrimMat);
        spire.position.set(0, height + (hasCrown ? 14 : 0) + spireH * 0.5, 0);
        group.add(spire);
        beacon = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 8), new THREE.MeshBasicMaterial({ color: '#ef4444' }));
        beacon.position.set(0, height + (hasCrown ? 14 : 0) + spireH, 0);
        group.add(beacon);
      }

      // Cantilevered Magnetic Anchor Pylon
      const anchorY = 48 + Math.random() * Math.min(36, height - 56);
      const armLen = 4.8;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.9, 1.15), this.steelTrimMat);
      arm.position.set(-side * (width * 0.5 + armLen * 0.5), anchorY, 0);
      group.add(arm);

      const anchorRing = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.24, 8, 16), this.anchorRingMat);
      anchorRing.position.set(-side * (width * 0.5 + armLen), anchorY, 0);
      anchorRing.rotation.y = Math.PI / 2;
      group.add(anchorRing);

      const worldX = side * (CANYON_HALF_W + width * 0.5);
      group.position.set(worldX, FLOOR_Y, z);
      this.scene.add(group);

      this.buildings.push({
        group,
        side,
        z,
        depth,
        width,
        height,
        anchorWorld: new THREE.Vector3(worldX - side * (width * 0.5 + armLen), anchorY, z),
        beacon,
        beaconPhase: Math.random() * Math.PI * 2,
        anchorRing,
      });
    });
  }

  private pickNextFlightPattern(): void {
    this.flightStartX = this.flightLineX;
    this.flightStartY = this.flightLineY;
    this.flightStep = 0;
    this.flightBridgePlaced = false;
    this.flightRingPlaced = false;

    const r = Math.random();
    if (r < 0.24) {
      this.flightPattern = 'climb_arc';
      this.flightSteps = 4;
      this.flightTargetX = THREE.MathUtils.clamp(this.flightLineX + (Math.random() - 0.5) * 16, -11, 11);
      this.flightTargetY = THREE.MathUtils.clamp(Math.max(this.flightLineY + 18, 60 + Math.random() * 14), 56, 76);
    } else if (r < 0.48) {
      this.flightPattern = 'dive_arc';
      this.flightSteps = 4;
      this.flightTargetX = THREE.MathUtils.clamp(this.flightLineX + (Math.random() - 0.5) * 16, -11, 11);
      this.flightTargetY = THREE.MathUtils.clamp(Math.min(this.flightLineY - 18, 28 + Math.random() * 6), 20, 34);
    } else if (r < 0.72) {
      this.flightPattern = 'weave';
      this.flightSteps = 5;
      this.flightTargetX = this.flightLineX > 0 ? -11.5 : 11.5;
      this.flightTargetY = THREE.MathUtils.clamp(this.flightLineY + (Math.random() - 0.5) * 14, 30, 58);
    } else if (r < 0.86 && !this.boss) {
      const goOver = Math.random() > 0.5;
      this.flightPattern = goOver ? 'bridge_over' : 'bridge_under';
      this.flightSteps = 4;
      this.flightTargetX = THREE.MathUtils.clamp((Math.random() - 0.5) * 10, -6, 6);
      this.flightTargetY = goOver ? 58 + Math.random() * 10 : 21 + Math.random() * 6;
    } else {
      this.flightPattern = 'straight';
      this.flightSteps = 4;
      this.flightTargetX = THREE.MathUtils.clamp((Math.random() - 0.5) * 12, -9, 9);
      this.flightTargetY = THREE.MathUtils.clamp(40 + (Math.random() - 0.5) * 16, 28, 56);
    }
  }

  private spawnFlightLineItem(z: number): number {
    if (this.flightStep >= this.flightSteps) {
      this.pickNextFlightPattern();
    }

    const idx = this.flightStep;
    const total = this.flightSteps;
    const t = total <= 1 ? 1 : (idx + 1) / total;
    const ease = 0.5 - 0.5 * Math.cos(t * Math.PI);

    let x = THREE.MathUtils.lerp(this.flightStartX, this.flightTargetX, ease);
    let y = THREE.MathUtils.lerp(this.flightStartY, this.flightTargetY, ease);

    if (this.flightPattern === 'weave') {
      const wave = Math.sin(t * Math.PI * 1.4);
      x = THREE.MathUtils.clamp(this.flightStartX * (1 - t) + wave * 12, -13, 13);
    }

    const prevX = this.flightLineX;
    const prevY = this.flightLineY;
    this.flightLineX = x;
    this.flightLineY = y;
    this.flightStep += 1;

    const canSpawnRing = !this.flightRingPlaced && this.lastRingZ - z >= MIN_RING_SPACING;
    let kind: WorldItemKind = 'token';

    if (this.flightPattern === 'climb_arc') {
      if (idx === 0 && prevY < 48) {
        this.spawnSingleItem('updraft', x, 28, z, 52);
        kind = 'token';
      } else if (idx === 1 && canSpawnRing) {
        kind = 'ring';
      } else if (idx === total - 1) {
        kind = Math.random() > 0.48 ? 'core_crystal' : 'shield_orb';
      } else {
        kind = 'token';
      }
    } else if (this.flightPattern === 'dive_arc') {
      if (idx === 1 && canSpawnRing) {
        kind = 'ring';
      } else if (idx === total - 1) {
        kind = Math.random() > 0.52 ? 'shield_orb' : 'token';
      } else {
        kind = 'token';
      }
    } else if (this.flightPattern === 'bridge_over' || this.flightPattern === 'bridge_under') {
      if (idx === 2 && !this.flightBridgePlaced) {
        this.flightBridgePlaced = true;
        const bridgeY = this.flightPattern === 'bridge_over' ? Math.max(24, y - 19) : Math.min(62, y + 19);
        this.spawnSingleItem('sky_bridge', 0, bridgeY, z);
        kind = canSpawnRing ? 'ring' : 'token';
      } else if (idx === total - 1 && Math.random() > 0.45) {
        kind = 'core_crystal';
      } else {
        kind = 'token';
      }
    } else {
      if (idx === 1 && canSpawnRing) {
        kind = 'ring';
      } else if (idx === total - 1) {
        kind = Math.random() > 0.55 ? 'core_crystal' : Math.random() > 0.45 ? 'shield_orb' : 'token';
      } else {
        kind = 'token';
      }
    }

    if (kind === 'ring') {
      this.flightRingPlaced = true;
      this.lastRingZ = z;
    }

    const spacing =
      this.flightPattern === 'dive_arc'
        ? 46
        : this.flightPattern === 'climb_arc'
        ? 52
        : this.flightPattern === 'weave'
        ? 54
        : 48;
    this.spawnSingleItem(kind, x, y, z);

    // Subtle AR flight-director chevron halfway between spaced nodes
    if (idx > 0) {
      this.spawnSingleItem('beacon', (prevX + x) * 0.5, (prevY + y) * 0.5, z + spacing * 0.5);
    }

    return spacing;
  }

  private spawnSingleItem(kind: WorldItemKind, x: number, y: number, z: number, height?: number): void {
    const group = new THREE.Group();

    if (kind === 'beacon') {
      // Sleek holographic AR flight-director chevron (fighter-jet style)
      const m = new THREE.Mesh(this.beaconGeo, this.beaconMat);
      group.add(m);
    } else if (kind === 'token') {
      // Machined hexagonal titanium & gold aerospace gyro power-cell
      const outer = new THREE.Mesh(new THREE.TorusGeometry(2.85, 0.24, 12, 32), this.tokenDarkMat);
      group.add(outer);
      const inner = new THREE.Mesh(new THREE.TorusGeometry(2.38, 0.14, 10, 24), this.tokenMat);
      inner.rotation.y = Math.PI * 0.5;
      group.add(inner);
      const hexCore = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.95, 6), this.tokenDarkMat);
      hexCore.rotation.x = Math.PI / 2;
      group.add(hexCore);
      const goldCap = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 1.06, 6), this.tokenMat);
      goldCap.rotation.x = Math.PI / 2;
      group.add(goldCap);
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        const lug = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.6), this.chromeTrimMat);
        lug.position.set(Math.cos(a) * 2.85, Math.sin(a) * 2.85, 0);
        group.add(lug);
      }
      const halo = new THREE.Sprite(this.glowSpriteGoldMat);
      halo.scale.set(7.5, 7.5, 1);
      group.add(halo);
    } else if (kind === 'core_crystal') {
      // High-detail quantum singularity containment core (obsidian armor + glowing inner core + triple gimbals)
      const coreGlow = new THREE.Mesh(new THREE.OctahedronGeometry(1.65, 1), this.crystalInnerMat);
      group.add(coreGlow);
      const shell = new THREE.Mesh(new THREE.OctahedronGeometry(2.35, 0), this.crystalMat);
      shell.scale.set(0.88, 1.25, 0.88);
      group.add(shell);

      const g1 = new THREE.Group();
      g1.add(new THREE.Mesh(new THREE.TorusGeometry(3.85, 0.24, 12, 36), this.carbonTrimMat));
      g1.add(new THREE.Mesh(new THREE.TorusGeometry(3.55, 0.08, 8, 36), this.gateRingMat));
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        const node = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), this.tokenMat);
        node.position.set(Math.cos(a) * 3.85, Math.sin(a) * 3.85, 0);
        g1.add(node);
      }
      g1.rotation.x = Math.PI * 0.34;
      group.add(g1);

      const g2 = new THREE.Group();
      g2.add(new THREE.Mesh(new THREE.TorusGeometry(4.45, 0.2, 10, 36), this.chromeTrimMat));
      g2.add(new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.07, 8, 36), this.tokenMat));
      g2.rotation.y = Math.PI * 0.42;
      group.add(g2);

      const halo = new THREE.Sprite(this.glowSpriteGoldMat);
      halo.scale.set(14, 14, 1);
      group.add(halo);
    } else if (kind === 'shield_orb') {
      // Bottled galaxy nebula containment pod inside precision astrolabe arcs
      const galaxyCore = new THREE.Mesh(new THREE.SphereGeometry(2.15, 28, 20), this.shieldPickupMat);
      group.add(galaxyCore);
      const ringA = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.18, 10, 32), this.chromeTrimMat);
      ringA.rotation.x = Math.PI * 0.38;
      group.add(ringA);
      const ringB = new THREE.Mesh(new THREE.TorusGeometry(3.45, 0.12, 10, 36), this.carbonTrimMat);
      ringB.rotation.y = Math.PI * 0.3;
      group.add(ringB);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.65, 8), this.chromeTrimMat);
        pin.position.set(Math.cos(a) * 3.1, 0, Math.sin(a) * 3.1);
        pin.rotation.z = Math.PI / 2;
        group.add(pin);
      }
      const halo = new THREE.Sprite(this.glowSpriteVioletMat);
      halo.scale.set(12.5, 12.5, 1);
      group.add(halo);
    } else if (kind === 'updraft') {
      // Realistic helical wind-stream vortex ribbons rising from canyon vent
      const h = height ?? 52;
      for (let s = 0; s < 5; s++) {
        const pts: THREE.Vector3[] = [];
        const baseAngle = (s / 5) * Math.PI * 2;
        for (let k = 0; k <= 18; k++) {
          const frac = k / 18;
          const r = 4.2 + frac * 2.8;
          const a = baseAngle + frac * Math.PI * 2.4;
          pts.push(new THREE.Vector3(Math.cos(a) * r, (frac - 0.5) * h, Math.sin(a) * r));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.24, 6, false);
        group.add(new THREE.Mesh(tubeGeo, this.updraftMat));
      }
      // Subtle translucent shimmer core
      const core = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 1.8, h, 12, 1, true), this.updraftMat);
      group.add(core);
    } else if (kind === 'sky_bridge') {
      // Architectural steel X-braced truss skyway gantry with obstruction strobes
      const span = CANYON_HALF_W * 2.08;
      const topChord = new THREE.Mesh(new THREE.BoxGeometry(span, 0.85, 3.6), this.steelTrimMat);
      topChord.position.y = 1.65;
      group.add(topChord);
      const botChord = new THREE.Mesh(new THREE.BoxGeometry(span, 0.85, 3.6), this.steelTrimMat);
      botChord.position.y = -1.65;
      group.add(botChord);
      const walkway = new THREE.Mesh(new THREE.BoxGeometry(span, 0.45, 2.8), this.carbonTrimMat);
      group.add(walkway);

      // Diagonal X-bracing bays
      const bayW = 4.6;
      const numBays = Math.floor(span / bayW);
      const diagGeo = new THREE.BoxGeometry(0.32, 4.9, 0.32);
      for (let i = 0; i < numBays; i++) {
        const bx = -span * 0.5 + (i + 0.5) * bayW;
        for (const fz of [-1.55, 1.55]) {
          const d1 = new THREE.Mesh(diagGeo, this.carbonTrimMat);
          d1.position.set(bx, 0, fz);
          d1.rotation.z = 0.88;
          group.add(d1);
          const d2 = new THREE.Mesh(diagGeo, this.carbonTrimMat);
          d2.position.set(bx, 0, fz);
          d2.rotation.z = -0.88;
          group.add(d2);
        }
        // Aviation hazard lights & high-vis amber trim strips
        if (i % 2 === 0) {
          const light = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 8), this.bridgeWarnMat);
          light.position.set(bx, 2.25, 1.7);
          group.add(light);
          const lightBack = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), this.bridgeStrobeMat);
          lightBack.position.set(bx, -2.2, 1.7);
          group.add(lightBack);
        }
      }
      const warnStripTop = new THREE.Mesh(new THREE.BoxGeometry(span, 0.28, 3.85), this.bridgeWarnMat);
      warnStripTop.position.y = 1.65;
      group.add(warnStripTop);
      const warnStripBot = new THREE.Mesh(new THREE.BoxGeometry(span, 0.28, 3.85), this.bridgeWarnMat);
      warnStripBot.position.y = -1.65;
      group.add(warnStripBot);
    } else {
      // Precision aerospace accelerator turbine gate ring!
      const housing = new THREE.Mesh(new THREE.TorusGeometry(5.65, 0.54, 14, 42), this.carbonTrimMat);
      group.add(housing);
      const brushedRim = new THREE.Mesh(new THREE.TorusGeometry(6.08, 0.16, 10, 42), this.chromeTrimMat);
      group.add(brushedRim);
      const plasmaRailFront = new THREE.Mesh(new THREE.TorusGeometry(4.98, 0.18, 10, 42), this.gateRingMat);
      plasmaRailFront.position.z = 0.24;
      group.add(plasmaRailFront);
      const plasmaRailBack = new THREE.Mesh(new THREE.TorusGeometry(4.98, 0.16, 10, 42), this.gateRingMat);
      plasmaRailBack.position.z = -0.24;
      group.add(plasmaRailBack);

      // 8 radial stator clamps/fins locking the plasma coil inside the carbon frame
      const strutGeo = new THREE.BoxGeometry(0.55, 1.45, 0.95);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const strut = new THREE.Mesh(strutGeo, this.steelTrimMat);
        strut.position.set(Math.cos(a) * 5.65, Math.sin(a) * 5.65, 0);
        strut.rotation.z = a - Math.PI / 2;
        group.add(strut);
      }
      // Ultra-subtle holographic accelerator lens disk
      const lens = new THREE.Mesh(new THREE.CircleGeometry(4.9, 32), this.gateLensMat);
      group.add(lens);
      const halo = new THREE.Sprite(this.glowSpriteCyanMat);
      halo.scale.set(14.5, 14.5, 1);
      group.add(halo);
    }

    group.position.set(x, y, z);
    this.scene.add(group);
    this.items.push({ kind, mesh: group, x, y, z, height, collected: false, anim: 0 });
  }

  private getEffectivePitchInput(): number {
    if (this.climbBtnHeld && !this.diveBtnHeld) return 1;
    if (this.diveBtnHeld && !this.climbBtnHeld) return -1;
    return this.pitchInput;
  }

  private findBestAnchor(preferredSide?: -1 | 1): CanyonBuilding | null {
    let best: CanyonBuilding | null = null;
    let bestScore = -Infinity;
    for (const b of this.buildings) {
      const dz = this.pz - b.anchorWorld.z;
      if (dz < 14 || dz > 76) continue;
      if (b.anchorWorld.y < this.py - 10) continue;
      let score = -Math.abs(dz - 42) * 1.1 + (b.anchorWorld.y - this.py) * 0.9;
      if (preferredSide && b.side === preferredSide) score += 28;
      else if (!preferredSide && b.side !== this.lastTetherSide) score += 18;
      if (score > bestScore) {
        bestScore = score;
        best = b;
      }
    }
    return best;
  }

  private tryAttachTether(): void {
    if (this.tetherCooldown > 0 || this.strikeTimer > 0) return;
    const preferred = this.steerInput > 0.25 ? 1 : this.steerInput < -0.25 ? -1 : undefined;
    const target = this.findBestAnchor(preferred);
    if (!target) {
      this.tetherSide = this.lastTetherSide === 1 ? -1 : 1;
      this.tetherAnchor.set(this.tetherSide * (CANYON_HALF_W - 2), Math.max(60, this.py + 22), this.pz - 42);
    } else {
      this.tetherSide = target.side;
      this.tetherAnchor.copy(target.anchorWorld);
    }

    this.lastTetherSide = this.tetherSide;
    this.tethered = true;
    this.tetherDuration = 0;
    this.flipTimer = 0;
    const dist = Math.hypot(this.px - this.tetherAnchor.x, this.py - this.tetherAnchor.y, this.pz - this.tetherAnchor.z);
    this.ropeLen = Math.max(18, Math.min(48, dist * 0.92));

    // Real Dive-to-Tether kinetic energy transfer (mgh -> 1/2 mv^2!)
    if (this.vy < -14) {
      const kineticBoost = Math.min(28, Math.abs(this.vy) * 0.78);
      this.vz -= kineticBoost;
      this.vy *= 0.2;
      this.boostRatio = 1.25;
      this.sound.playWebThwip(1.26);
      this.spawnBurst(this.px, this.py, this.pz, this.rigConfig.accent, 14);
      this.addCombo(1);
      this.addShake(0.11, 0.42);
    } else {
      this.sound.playWebThwip(0.95 + Math.random() * 0.14);
    }
  }

  private releaseTether(cancelledByDive = false): void {
    if (!this.tethered) return;
    this.tethered = false;
    this.tetherCooldown = 0.08;
    if (!cancelledByDive && this.tetherDuration > 0.12 && this.vy > 3.2) {
      this.vz = Math.max(-102, this.vz - 12);
      this.vy = Math.min(34, this.vy + 11);
      this.flipTimer = 0.56;
      this.boostRatio = 1.08;
      this.sound.playReleaseBoost(this.combo);
      this.spawnBurst(this.px, this.py, this.pz, this.rigConfig.accent, 10);
      this.addCombo(1);
      this.surgeRechargeTimer += 0.9;
    } else if (!cancelledByDive && this.vy > -2.5) {
      this.vy += 6;
      this.flipTimer = 0.36;
    }
  }

  private addCombo(delta: number): void {
    this.combo += delta;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboDecayTimer = 4.6;
    const auraMult = this.overdriveTimer > 0 ? 2 : 1;
    const mult = Math.min(5, 1 + Math.floor(this.combo / 4)) * auraMult;
    this.bonusScore += 250 * mult;
  }

  private scheduleNextFrame(): void {
    if (this.isDisposed) return;
    const tick = () => {
      if (this.isDisposed) return;
      const now = performance.now();
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
      this.lastTimestamp = now;

      this.update(rawDt);
      this.renderer.render(this.scene, this.camera);

      this.hudThrottle += rawDt;
      if (this.hudThrottle >= 0.06) {
        this.hudThrottle = 0;
        this.emitHud();
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.rafId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) this.afterDraw(tick);
    else this.rafId = requestAnimationFrame(tick);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.rafId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.isDisposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.rafId = window.setTimeout(poll, 6);
      } else {
        if (sync) gl.deleteSync(sync);
        this.rafId = window.setTimeout(cb, 80);
      }
    };
    this.rafId = window.setTimeout(poll, 6);
  }

  private update(dt: number): void {
    this.time += dt;

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return;
    }

    if (this.hangarMode) {
      this.hero.root.position.set(this.px, this.py, this.pz);
      this.hero.root.rotation.set(0, this.hangarYaw, 0);
      this.hero.animate({
        pose: 'glide',
        time: this.time,
        dt,
        bankAngle: 0,
        pitchAngle: 0,
        tetherSide: 1,
        flipAngle: 0,
        powerupSpin: 0,
        boostRatio: 0.4,
        overdriveActive: this.overdriveTimer > 0,
        overdriveRatio: this.overdriveTimer / OVERDRIVE_DURATION,
        hasShield: this.hasShieldAura,
        hangarMode: true,
      });
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.px, 6, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.py - 0.65, 6, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.pz - 5.6, 6, dt);
      this.camera.lookAt(this.px, this.py - 0.5, this.pz);
      this.camera.rotation.z = 0;
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 46, 5, dt);
      this.camera.updateProjectionMatrix();
      this.skyMesh.position.copy(this.camera.position);
      return;
    }

    if (this.gameState === 'PAUSED' || this.gameState === 'GAME_OVER') {
      this.skyMesh.position.copy(this.camera.position);
      return;
    }

    // Deterministic fixed-timestep physics accumulator!
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 6) {
      this.stepPhysics(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
    }

    this.updateVisualsAndCamera(dt);
  }

  private stepPhysics(dt: number): void {
    if (this.gameState === 'TITLE_MENU') {
      this.updateTitleAutopilot();
    } else {
      this.updateEnvironmentCycle(dt);
      this.updateBossCountdown(dt);
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.bannerTimer <= 0) {
        this.bannerText = null;
        this.bannerSubtext = null;
        this.bannerKind = null;
      }
    }

    if (this.tetherCooldown > 0) this.tetherCooldown = Math.max(0, this.tetherCooldown - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.damageFlashTimer > 0) this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
    if (this.overdriveTimer > 0) this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
    if (this.boostRatio > 0) this.boostRatio = Math.max(0, this.boostRatio - dt * 1.65);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);

    if (this.powerupAnimTimer > 0) {
      this.powerupAnimTimer = Math.max(0, this.powerupAnimTimer - dt);
      this.powerupSpin += dt * 18;
    }

    if (this.combo > 0 && this.gameState === 'PLAYING') {
      this.comboDecayTimer -= dt;
      if (this.comboDecayTimer <= 0) this.combo = 0;
    }

    if (this.surgeCharges < this.maxSurgeCharges) {
      this.surgeRechargeTimer += dt;
      if (this.surgeRechargeTimer >= 3.2) {
        this.surgeRechargeTimer = 0;
        this.surgeCharges += 1;
      }
    }

    const effPitch = this.getEffectivePitchInput();

    if (this.hyperBoostTimer > 0) {
      this.hyperBoostTimer = Math.max(0, this.hyperBoostTimer - dt);
      // Crisp corkscrew barrel roll in the first 0.85s, then razor-locked straight spear for the remaining 2.15s!
      const elapsed = HYPER_BOOST_DURATION - this.hyperBoostTimer;
      if (elapsed < 0.85) {
        this.hyperSpinAngle = (elapsed / 0.85) * Math.PI * 4;
      } else {
        this.hyperSpinAngle = THREE.MathUtils.damp(this.hyperSpinAngle, 0, 14, dt);
      }
    } else {
      this.hyperSpinAngle = 0;
    }

    // Silky critically-damped superhero banking & pitch (buttery smooth, zero jitter!)
    const targetRoll = -this.steerInput * 0.76 + (this.tethered ? -this.tetherSide * 0.14 : 0);
    const springK = 76;
    const dampC = 15.2;
    this.rollVel += ((targetRoll - this.rollAngle) * springK - this.rollVel * dampC) * dt;
    this.rollAngle += this.rollVel * dt;

    const targetPitch = effPitch * 0.64;
    const pitchK = 78;
    const pitchD = 15.4;
    this.pitchVel += ((targetPitch - this.pitchAngle) * pitchK - this.pitchVel * pitchD) * dt;
    this.pitchAngle += this.pitchVel * dt;

    // Subtle atmospheric world feel: ground-effect cushion, altitude air density, wall slipstream
    this.groundEffectRatio = THREE.MathUtils.clamp((22 - this.py) / 16, 0, 1);
    const airDensity = THREE.MathUtils.lerp(1.04, 0.7, THREE.MathUtils.clamp((this.py - 18) / 72, 0, 1));
    this.wallDraftRatio = THREE.MathUtils.clamp((Math.abs(this.px) - 15.0) / 4.6, 0, 1);

    const speed = Math.hypot(this.vx, this.vy, this.vz);
    const isHyper = this.hyperBoostTimer > 0;
    const overdriveMult = isHyper ? 2.65 : this.overdriveTimer > 0 ? 1.24 : 1.0;

    if (this.strikeTimer > 0 && this.boss) {
      this.strikeTimer -= dt;
      const bx = this.boss.x;
      const by = this.boss.y;
      this.px = THREE.MathUtils.lerp(this.px, bx, Math.min(1, dt * 18));
      this.py = THREE.MathUtils.lerp(this.py, by, Math.min(1, dt * 18));
      this.pz -= 96 * dt;
      if (this.strikeTimer <= 0 || Math.hypot(this.px - bx, this.py - by) < 6.2) {
        this.strikeTimer = 0;
        this.landBossStrike();
      }
    } else if (this.surgeActiveTimer > 0) {
      this.surgeActiveTimer = Math.max(0, this.surgeActiveTimer - dt);
      const latAcc = this.steerInput * 82 - Math.sin(this.rollAngle) * 32;
      this.vx += (latAcc - this.vx * 5.2) * dt;
      this.px += this.vx * dt;
      this.py += this.vy * dt;
      this.vy -= 10 * dt;
      this.pz += this.vz * dt;
    } else if (this.tethered) {
      // Snappy 3D pendulum with active climb/dive rope winch control!
      this.tetherDuration += dt;
      if (effPitch > 0.12) {
        this.ropeLen = Math.max(14, this.ropeLen - 34 * dt);
        this.vy += 42 * dt;
      } else if (effPitch < -0.12) {
        this.ropeLen = Math.min(54, this.ropeLen + 36 * dt);
        this.vy -= 38 * dt;
      }
      this.vy -= 32 * dt;
      const tetherLatForce = this.steerInput * 74;
      this.vx += (tetherLatForce - this.vx * 3.8) * dt;

      this.px += this.vx * dt;
      this.py += this.vy * dt;
      this.pz += this.vz * dt;

      _v1.set(this.px - this.tetherAnchor.x, this.py - this.tetherAnchor.y, this.pz - this.tetherAnchor.z);
      const dist = _v1.length() || 1;
      if (dist > this.ropeLen) {
        _v1.divideScalar(dist);
        this.px = this.tetherAnchor.x + _v1.x * this.ropeLen;
        this.py = this.tetherAnchor.y + _v1.y * this.ropeLen;
        this.pz = this.tetherAnchor.z + _v1.z * this.ropeLen;

        const vDotN = this.vx * _v1.x + this.vy * _v1.y + this.vz * _v1.z;
        if (vDotN > 0) {
          this.vx -= vDotN * _v1.x;
          this.vy -= vDotN * _v1.y;
          this.vz -= vDotN * _v1.z;
        }
        this.vz -= 26 * overdriveMult * dt;
      }

      if (this.pz < this.tetherAnchor.z - 22 && this.vy > 4.5) {
        this.releaseTether();
        if (this.tetherHeld) this.tryAttachTether();
      }
    } else {
      // === ULTRA-SNAPPY PHYSICALLY GROUNDED AERO-GLIDER FLIGHT ===
      const gravity = 28;
      const forwardSpd = Math.max(24, -this.vz);
      const sinPitch = Math.sin(this.pitchAngle);
      const isDiving = sinPitch < -0.1;
      const isClimbing = sinPitch > 0.1;

      const baseDragCoeff = isHyper ? 0.00025 : isDiving ? 0.00044 : isClimbing ? 0.0014 : 0.00095;
      const effectiveDragCoeff = baseDragCoeff * airDensity * (1 - this.wallDraftRatio * 0.34);
      const drag = effectiveDragCoeff * speed * speed;

      // Smooth responsive superhero lateral glide
      const isReversingX = this.steerInput * this.vx < -0.5;
      const desiredVx = this.steerInput * (46 + forwardSpd * 0.34);
      const latGain = Math.abs(this.steerInput) > 0.05 ? (isReversingX ? 12.8 : 9.6) : 8.4;
      this.vx += (desiredVx - this.vx) * latGain * dt;

      // Fluid altitude control with soothing hover stability when thumb is centered
      const aoaLift = 0.62 + sinPitch * 1.1;
      const liftAccel = Math.min(72, forwardSpd * forwardSpd * 0.014 * airDensity * aoaLift);
      const groundLift = this.groundEffectRatio * 22;
      const hoverBreath = Math.abs(effPitch) < 0.05 ? Math.sin(this.time * 1.8) * 1.4 : 0;
      const desiredVy = sinPitch * Math.min(forwardSpd, 74) * 1.15 + hoverBreath;
      const vertGain = Math.abs(effPitch) > 0.05 ? 10.6 : 7.4;
      const netVyAccel = (desiredVy - this.vy) * vertGain + (liftAccel * 0.14 + groundLift - gravity * 0.14);
      this.vy += netVyAccel * dt;
      this.vy = THREE.MathUtils.clamp(this.vy, -70, 68);

      // Potential-to-kinetic energy trade + wall drafting + Hyper Boost supersonic thrust
      const gravityEnergyTrade = sinPitch * 24;
      const wallBoost = this.wallDraftRatio * -18;
      this.vz += (drag + gravityEnergyTrade + wallBoost) * dt;
      if (isDiving) this.vz -= 16 * dt;
      if (isHyper) {
        const hyperTargetZ = -202;
        this.vz += (hyperTargetZ - this.vz) * 12.0 * dt;
      }

      this.px += this.vx * dt;
      this.py += this.vy * dt;
      this.pz += this.vz * dt;
    }

    // Soft canyon wall cushion with slight rebounding deflection
    const maxLat = CANYON_HALF_W - 4.4;
    if (this.px < -maxLat) {
      this.px = -maxLat;
      this.vx = Math.max(0, this.vx * -0.22);
      this.rollVel -= 4 * dt;
    } else if (this.px > maxLat) {
      this.px = maxLat;
      this.vx = Math.min(0, this.vx * -0.22);
      this.rollVel += 4 * dt;
    }

    // Upper stratosphere ceiling
    if (this.py > 92) {
      this.py = 92;
      if (this.vy > 0) this.vy *= 0.2;
    }

    // Elevated smooth forward cruise speed (faster & more exhilarating!)
    const minSpeed = (-56 - Math.min(24, this.distance * 0.012)) * overdriveMult;
    if (this.vz > minSpeed) this.vz += (minSpeed - this.vz) * (isHyper ? 11.0 : 2.6) * dt;
    this.vz = Math.max(isHyper ? -212 : -124, this.vz);

    if (this.py < 4.8) {
      if (this.gameState === 'TITLE_MENU') {
        this.py = 14;
        this.vy = 22;
      } else {
        this.handleLowImpact();
      }
    }

    if (this.flipTimer > 0) {
      this.flipTimer = Math.max(0, this.flipTimer - dt);
      this.flipAngle += dt * 11.5;
    }

    this.updateItems(dt);
    this.updateEnemies(dt);
    if (this.boss && this.gameState === 'PLAYING') {
      this.updateBoss(dt);
    }
    this.ensureCanyonGenerated();

    if (this.gameState === 'PLAYING') {
      this.distance = Math.max(this.distance, Math.floor(Math.abs(this.pz) / 3.5));
      this.score = this.distance * 10 + this.bonusScore;
    }
  }

  private updateTitleAutopilot(): void {
    this.steerInput = Math.sin(this.time * 0.55) * 0.36;
    this.pitchInput = Math.cos(this.time * 0.42) * 0.22;
    this.tethered = false;
  }

  private updateItems(dt: number): void {
    this.shieldPickupMat.uniforms.uTime.value = this.time;

    for (const it of this.items) {
      if (it.collected) {
        it.anim = Math.min(1, it.anim + dt * 4);
        const s = 1 + it.anim * 1.6;
        it.mesh.scale.set(s, s, s);
        it.mesh.visible = it.anim < 0.95;
        continue;
      }

      if (it.kind === 'beacon') {
        if (Math.abs(this.pz - it.z) < 4) it.collected = true;
        continue;
      }

      if (it.kind === 'token') {
        it.mesh.rotation.y += dt * 2.6;
        it.mesh.children[1].rotation.x += dt * 3.1;
      } else if (it.kind === 'core_crystal') {
        it.mesh.rotation.y += dt * 1.8;
        it.mesh.children[2].rotation.z += dt * 3.2;
        it.mesh.children[3].rotation.x -= dt * 2.6;
      } else if (it.kind === 'shield_orb') {
        it.mesh.rotation.y -= dt * 1.6;
        it.mesh.children[1].rotation.z += dt * 2.4;
        it.mesh.children[2].rotation.x -= dt * 1.9;
      } else if (it.kind === 'ring') {
        it.mesh.children[2].rotation.z += dt * 1.8;
        it.mesh.children[3].rotation.z -= dt * 1.4;
      } else if (it.kind === 'updraft') {
        it.mesh.rotation.y += dt * 3.0;
      }

      // Gentle magnet pull ONLY on tokens during Overdrive Aura — rings STAY strictly locked in place!
      if (this.overdriveTimer > 0 && it.kind === 'token') {
        const d = Math.hypot(this.px - it.x, this.py - it.y, this.pz - it.z);
        if (d < 14) {
          it.x = THREE.MathUtils.lerp(it.x, this.px, dt * 10);
          it.y = THREE.MathUtils.lerp(it.y, this.py, dt * 10);
          it.mesh.position.set(it.x, it.y, it.z);
        }
      }

      if (it.kind === 'updraft') {
        const distXZ = Math.hypot(this.px - it.x, this.pz - it.z);
        if (distXZ < 7.2 && this.py < (it.height ?? 52)) {
          this.vy = Math.max(this.vy, 34);
          this.boostRatio = 1.05;
          if (Math.random() < 0.14) {
            this.sound.playUpdraft();
            this.spawnBurst(this.px, this.py, this.pz, '#7dd3fc', 6);
          }
        }
        continue;
      }

      if (it.kind === 'sky_bridge') {
        if (
          this.gameState === 'PLAYING' &&
          Math.abs(this.pz - it.z) < 3.6 &&
          Math.abs(this.py - it.y) < 3.6
        ) {
          if (this.overdriveTimer > 0 || this.hyperBoostTimer > 0) {
            // Smash right through the sky bridge with Overdrive Aura or Hyper Boost!
            it.collected = true;
            this.addShake(0.24, 0.8);
            this.sound.playBossHit();
            this.spawnBurst(this.px, it.y, it.z, '#fb923c', 22);
            this.addCombo(2);
          } else {
            this.takeDamage('Collided with sky bridge');
            it.collected = true;
          }
        }
        continue;
      }

      // Tight realistic aperture check for rings so players must genuinely fly through them!
      const hitRadius = it.kind === 'ring' ? 5.25 : it.kind === 'core_crystal' ? 6.4 : 5.4;
      const dist = Math.hypot(this.px - it.x, this.py - it.y, this.pz - it.z);
      if (dist < hitRadius) {
        it.collected = true;
        if (this.gameState !== 'PLAYING') continue;

        if (it.kind === 'core_crystal') {
          this.overdriveTimer = OVERDRIVE_DURATION;
          this.powerupAnimTimer = 0.62;
          this.powerupSpin = 0;
          this.hitStopTimer = 0.065;
          this.boostRatio = 1.45;
          this.vz = Math.min(this.vz - 16, -72);
          this.surgeCharges = this.maxSurgeCharges;
          this.hero.triggerAuraBurst('#fde047');
          this.sound.playAuraActivate();
          this.spawnBurst(it.x, it.y, it.z, '#fde047', 26);
          this.addShake(0.24, 0.75);
          this.addCombo(3);
          this.showBanner('Overdrive Aura', '2× Score · Magnet Pull · Unstoppable', 'victory', 2.4);
        } else if (it.kind === 'shield_orb') {
          this.powerupAnimTimer = 0.48;
          this.powerupSpin = 0;
          this.hero.triggerAuraBurst('#a855f7');
          this.sound.playShieldActivate();
          this.spawnBurst(it.x, it.y, it.z, '#c084fc', 22);
          if (this.hp < this.maxHp) {
            this.hp = Math.min(this.maxHp, this.hp + 25);
            this.showBanner('Armor Repaired', '+25% Health restored', 'env', 1.6);
          } else {
            this.hasShieldAura = true;
            this.showBanner('Astral Shield', 'Galaxy barrier active', 'env', 1.8);
          }
        } else if (it.kind === 'token') {
          this.sound.playRingCollect(this.combo, true);
          this.tokensEarned += this.overdriveTimer > 0 ? 20 : 10;
          this.spawnBurst(it.x, it.y, it.z, '#fbbf24', 10);
          this.addCombo(1);
        } else {
          // Boost Ring charges the double-tap Hyper Boost meter!
          this.sound.playRingCollect(this.combo, false);
          this.surgeCharges = Math.min(this.maxSurgeCharges, this.surgeCharges + 1);
          const wasReady = this.ringPowerCharge >= RINGS_FOR_HYPER;
          this.ringPowerCharge = Math.min(RINGS_FOR_HYPER, this.ringPowerCharge + 1);
          if (!wasReady && this.ringPowerCharge >= RINGS_FOR_HYPER) {
            this.sound.playAuraActivate();
            this.hero.triggerAuraBurst('#38bdf8');
            this.showBanner('Hyper Ready', 'Double-tap to blast off', 'victory', 1.8);
          }
          this.vz = Math.max(-124, this.vz - 16);
          this.boostRatio = 1.2;
          this.spawnBurst(it.x, it.y, it.z, '#38bdf8', 16);
          this.addCombo(1);
        }
      }
    }
  }

  private spawnAerialEnemy(): void {
    const kind: AerialEnemyKind = Math.random() > 0.42 ? 'seeker_drone' : 'lancer';
    const mesh = new THREE.Group();

    if (kind === 'seeker_drone') {
      // Sleek twin-boom gunmetal interceptor drone with glowing crimson eye
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.55, 1), this.enemyHullMat);
      core.scale.set(1.15, 0.72, 1.45);
      mesh.add(core);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 10), this.enemyEyeMat);
      eye.position.set(0, 0, 1.75);
      mesh.add(eye);
      for (const s of [-1, 1]) {
        const boom = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 4.4), this.enemyHullMat);
        boom.position.set(s * 2.15, 0, -0.3);
        mesh.add(boom);
        const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 1.7), this.enemyHullMat);
        wing.position.set(s * 1.45, 0.05, 0);
        wing.rotation.z = s * -0.18;
        mesh.add(wing);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 0.22), this.enemyEyeMat);
        strip.position.set(s * 1.5, 0.12, 0.85);
        mesh.add(strip);
      }
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.62, 2.8, 8, 1, true), this.enemyFlameMat);
      flame.rotation.x = -Math.PI / 2;
      flame.position.set(0, 0, -2.5);
      mesh.add(flame);
      const halo = new THREE.Sprite(this.glowSpriteRedMat);
      halo.scale.set(8.5, 8.5, 1);
      mesh.add(halo);
    } else {
      // Fast crimson-striped needle-nose ramming dart
      const fus = new THREE.Mesh(new THREE.ConeGeometry(1.18, 5.8, 8), this.enemyHullMat);
      fus.rotation.x = Math.PI / 2;
      mesh.add(fus);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.8, 8), this.enemyEyeMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.set(0, 0, 2.5);
      mesh.add(tip);
      const finH = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.22, 1.8), this.enemyHullMat);
      finH.position.set(0, 0, -1.2);
      mesh.add(finH);
      const halo = new THREE.Sprite(this.glowSpriteRedMat);
      halo.scale.set(7.5, 7.5, 1);
      mesh.add(halo);
    }

    const startX = THREE.MathUtils.clamp(this.px + (Math.random() - 0.5) * 26, -16, 16);
    const startY = THREE.MathUtils.clamp(this.py + (Math.random() - 0.5) * 20, 16, 76);
    const startZ = this.pz - 165 - Math.random() * 55;
    mesh.position.set(startX, startY, startZ);
    this.scene.add(mesh);

    this.enemies.push({
      kind,
      mesh,
      x: startX,
      y: startY,
      z: startZ,
      vx: 0,
      vy: 0,
      vz: kind === 'lancer' ? 42 : 24,
      trackingLocked: false,
      nearMissAwarded: false,
      hit: false,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  private updateEnemies(dt: number): void {
    if (this.gameState === 'PLAYING' && !this.boss && this.pz < -95) {
      this.enemySpawnTimer -= dt;
      const maxActive = Math.min(4, 2 + Math.floor(this.distance / 350));
      if (this.enemySpawnTimer <= 0 && this.enemies.length < maxActive) {
        this.spawnAerialEnemy();
        const difficulty = Math.min(1, this.distance / 900);
        this.enemySpawnTimer = THREE.MathUtils.lerp(3.8, 2.0, difficulty) + Math.random() * 1.1;
      }
    }

    for (const en of this.enemies) {
      if (en.hit) continue;
      const dz = this.pz - en.z;

      // Track smoothly toward player when ahead, then lock vector once close so dodging feels fair & rewarding!
      if (!en.trackingLocked && dz > 34) {
        const trackRate = en.kind === 'seeker_drone' ? 3.2 : 2.1;
        const desiredVx = THREE.MathUtils.clamp((this.px - en.x) * 1.4, -22, 22);
        const desiredVy = THREE.MathUtils.clamp((this.py - en.y) * 1.3, -18, 18);
        en.vx = THREE.MathUtils.damp(en.vx, desiredVx, trackRate, dt);
        en.vy = THREE.MathUtils.damp(en.vy, desiredVy, trackRate, dt);
      } else {
        en.trackingLocked = true;
      }

      en.x = THREE.MathUtils.clamp(en.x + en.vx * dt, -CANYON_HALF_W + 4, CANYON_HALF_W - 4);
      en.y = THREE.MathUtils.clamp(
        en.y + en.vy * dt + Math.sin(this.time * 3.8 + en.bobPhase) * 2.2 * dt,
        12,
        82
      );
      en.z += en.vz * dt;
      en.mesh.position.set(en.x, en.y, en.z);
      en.mesh.rotation.z = THREE.MathUtils.damp(en.mesh.rotation.z, -en.vx * 0.04, 8, dt);

      if (this.gameState !== 'PLAYING') continue;

      const dist = Math.hypot(this.px - en.x, this.py - en.y, this.pz - en.z);
      if (dist < 4.5) {
        en.hit = true;
        if (this.hyperBoostTimer > 0 || this.overdriveTimer > 0) {
          // Smash cleanly right through interceptors during Hyper Boost or Overdrive Aura!
          this.sound.playEnemySmash();
          this.addShake(0.18, 0.72);
          this.spawnBurst(en.x, en.y, en.z, this.hyperBoostTimer > 0 ? '#38bdf8' : '#fde047', 22);
          this.bonusScore += 500;
          this.addCombo(2);
        } else {
          this.spawnBurst(en.x, en.y, en.z, '#f43f5e', 18);
          this.takeDamage('Hit by interceptor drone', ENEMY_DAMAGE);
        }
      } else if (!en.nearMissAwarded && en.z > this.pz + 1.5 && dist < 10.5) {
        en.nearMissAwarded = true;
        this.sound.playNearMiss();
        this.addCombo(1);
        this.bonusScore += 150;
      }
    }

    this.enemies = this.enemies.filter((en) => {
      if (en.hit || en.z > this.pz + 32) {
        this.scene.remove(en.mesh);
        return false;
      }
      return true;
    });
  }

  private updateVisualsAndCamera(dt: number): void {
    const effPitch = this.getEffectivePitchInput();
    const pose: RunnerPose =
      this.hyperBoostTimer > 0
        ? 'hyper'
        : this.powerupAnimTimer > 0
        ? 'powerup'
        : this.strikeTimer > 0
        ? 'strike'
        : this.surgeActiveTimer > 0
        ? 'surge'
        : this.tethered
        ? 'tether'
        : effPitch < -0.18
        ? 'dive'
        : effPitch > 0.18
        ? 'climb'
        : this.flipTimer > 0
        ? 'flip'
        : 'glide';

    this.hero.root.position.set(this.px, this.py, this.pz);
    this.hero.root.rotation.set(0, 0, 0);
    this.hero.root.visible = this.invulnTimer <= 0 || Math.floor(this.time * 18) % 2 === 0;
    this.hero.animate({
      pose,
      time: this.time,
      dt,
      bankAngle: this.rollAngle,
      pitchAngle: this.pitchAngle,
      tetherSide: this.tetherSide,
      flipAngle: this.flipAngle,
      powerupSpin: this.powerupSpin,
      boostRatio: this.boostRatio,
      overdriveActive: this.overdriveTimer > 0,
      overdriveRatio: this.overdriveTimer / OVERDRIVE_DURATION,
      hasShield: this.hasShieldAura,
      hyperBoostActive: this.hyperBoostTimer > 0,
      hyperSpinAngle: this.hyperSpinAngle,
    });

    // Contact shadow on avenue below
    this.contactShadow.position.set(this.px, FLOOR_Y + 0.08, this.pz);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(
      1 - this.py / 95,
      0.08,
      0.45
    );

    // Moving street traffic instanced cars
    for (let i = 0; i < this.carData.length; i++) {
      const c = this.carData[i];
      c.zOffset += c.dir * c.laneSpeed * dt;
      if (c.zOffset > 40) c.zOffset -= 300;
      if (c.zOffset < -260) c.zOffset += 300;
      _v1.set(c.x, FLOOR_Y + 0.25, this.pz + c.zOffset);
      _quat.identity();
      _scaleVec.set(1, 1, 1);
      _mat4.compose(_v1, _quat, _scaleVec);
      this.carInstanced.setMatrixAt(i, _mat4);
    }
    this.carInstanced.instanceMatrix.needsUpdate = true;

    // Floating sunlit dust motes rushing past camera
    for (let i = 0; i < this.dustPositions.length; i += 3) {
      if (this.dustPositions[i + 2] > this.pz + 18) {
        this.dustPositions[i + 0] = this.px + (Math.random() - 0.5) * 48;
        this.dustPositions[i + 1] = 10 + Math.random() * 82;
        this.dustPositions[i + 2] = this.pz - 110 - Math.random() * 50;
      }
    }
    this.dustPoints.geometry.attributes.position.needsUpdate = true;

    // Volumetric canyon mist sheets recycled smoothly along -Z
    for (const ml of this.mistLayers) {
      ml.zOffset += this.vz * dt * 0.24;
      if (ml.zOffset > 30) ml.zOffset -= 312;
      if (ml.zOffset < -282) ml.zOffset += 312;
      ml.mesh.position.set(
        ml.baseX + Math.sin(this.time * ml.driftSpeed + ml.phase) * 4.5,
        ml.baseY + Math.cos(this.time * 0.4 + ml.phase) * 1.2,
        this.pz + ml.zOffset
      );
      ml.mesh.quaternion.copy(this.camera.quaternion);
    }

    // Diagonal sunlit god-ray shafts recycled along -Z
    for (const s of this.shaftMeshes) {
      let worldZ = s.mesh.position.z;
      while (worldZ > this.pz + 32) worldZ -= 312;
      while (worldZ < this.pz - 290) worldZ += 312;
      s.mesh.position.z = worldZ;
    }

    this.updateTetherVisual();
    this.updateTrail();
    this.updateParticles(dt);
    this.updateRain(dt);

    // Extreme hyperspace speed-blur streak tunnel + repeating sonic shockwave rings!
    const hyperActive = this.hyperBoostTimer > 0;
    this.hyperLines.visible = hyperActive;
    if (hyperActive) {
      const hyperRatio = THREE.MathUtils.clamp(this.hyperBoostTimer / HYPER_BOOST_DURATION, 0, 1);
      this.hyperMat.opacity = Math.min(0.88, hyperRatio * 2.2 + 0.25);
      const hArr = this.hyperPositions;
      for (let i = 0; i < hArr.length; i += 6) {
        hArr[i + 2] += 360 * dt;
        hArr[i + 5] += 360 * dt;
        if (hArr[i + 2] > this.pz + 20) {
          const ang = Math.random() * Math.PI * 2;
          const rad = 5.2 + Math.random() * 19;
          const hx = this.px + Math.cos(ang) * rad;
          const hy = this.py + Math.sin(ang) * rad;
          const hz = this.pz - 120 - Math.random() * 80;
          const len = 18 + Math.random() * 32;
          hArr[i + 0] = hx;
          hArr[i + 1] = hy;
          hArr[i + 2] = hz;
          hArr[i + 3] = hx;
          hArr[i + 4] = hy;
          hArr[i + 5] = hz + len;
        }
      }
      this.hyperGeo.attributes.position.needsUpdate = true;

      this.sonicRingTimer -= dt;
      if (this.sonicRingTimer <= 0) {
        this.sonicRingTimer = 0.28;
        this.spawnSonicRing();
      }
    }

    // Animate & expire expanding sonic boom rings left in the canyon wake
    for (const sr of this.sonicRings) {
      sr.age += dt;
      const p = sr.age / 0.72;
      const s = 1 + p * 6.5;
      sr.mesh.scale.set(s, s, 1);
      sr.mat.opacity = Math.max(0, (1 - p) * 0.78);
    }
    this.sonicRings = this.sonicRings.filter((sr) => {
      if (sr.age >= 0.72) {
        this.scene.remove(sr.mesh);
        sr.mat.dispose();
        return false;
      }
      return true;
    });

    for (const b of this.buildings) {
      if (b.beacon) b.beacon.visible = Math.sin(this.time * 4 + b.beaconPhase) > 0.2;
      b.anchorRing.rotation.x += dt * 1.4;
    }

    this.streetMesh.position.z = this.pz - 170;
    this.textures.streetMap.offset.y -= this.vz * dt * 0.012;

    // Silky dynamic chase camera with subtle lead-in & supersonic FOV warp!
    const speedRatio = THREE.MathUtils.clamp((Math.abs(this.vz) - 52) / 62, 0, 1);
    const pitchNorm = THREE.MathUtils.clamp(this.pitchAngle / 0.64, -1, 1);
    const targetFov =
      62 +
      speedRatio * 17 +
      (this.overdriveTimer > 0 ? 5 : 0) +
      (hyperActive ? 22 : 0) +
      Math.max(0, -pitchNorm) * 5;
    this.camFov = THREE.MathUtils.damp(this.camFov, targetFov, hyperActive ? 8.5 : 5.6, dt);
    if (Math.abs(this.camera.fov - this.camFov) > 0.05) {
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      shakeX = (Math.random() - 0.5) * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity;
    }
    if (hyperActive) {
      shakeX += (Math.random() - 0.5) * 0.36;
      shakeY += (Math.random() - 0.5) * 0.36;
    }
    if (this.groundEffectRatio > 0.05 && this.gameState === 'PLAYING') {
      shakeY += Math.sin(this.time * 40) * this.groundEffectRatio * 0.12;
    }

    this.camBank = THREE.MathUtils.damp(this.camBank, this.rollAngle, 5.2, dt);
    this.camera.position.x = THREE.MathUtils.damp(
      this.camera.position.x,
      this.px * 0.7 + this.steerInput * 1.15 + shakeX,
      6.8,
      dt
    );
    const targetCamY = this.py + 2.8 - pitchNorm * 1.9 + shakeY;
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetCamY, 6.6, dt);
    this.camera.position.z = this.pz + (hyperActive ? 13.4 : 10.6) + speedRatio * 2.1 + Math.abs(pitchNorm) * 0.6;
    this.camera.lookAt(
      this.px * 0.62 + this.steerInput * 1.4,
      this.py + 0.5 + pitchNorm * 5.2,
      this.pz - 32
    );
    this.camera.rotation.z += this.camBank * 0.22;

    this.skyMesh.position.copy(this.camera.position);
    this.keyLight.position.set(this.px + 32, this.py + 55, this.pz + 28);
    this.keyLight.target.position.set(this.px, this.py, this.pz - 12);
    this.keyLight.target.updateMatrixWorld();

    if (this.gameState === 'PLAYING') {
      this.sound.updateWind(speedRatio + (hyperActive ? 0.6 : 0.22), effPitch < -0.25 || hyperActive, true);
    }
  }

  private updateTetherVisual(): void {
    this.previewMarker.visible = false;

    if (this.tethered) {
      this.hero.root.updateMatrixWorld(true);
      const tip = this.tetherSide === 1 ? this.hero.rightGauntletTip : this.hero.leftGauntletTip;
      tip.getWorldPosition(_v1);
      _v2.copy(this.tetherAnchor);
      _v3.subVectors(_v2, _v1);
      const len = _v3.length();
      this.tetherMesh.visible = true;
      this.tetherMesh.position.addVectors(_v1, _v2).multiplyScalar(0.5);
      this.tetherMesh.scale.set(1, Math.max(0.1, len), 1);
      _v3.normalize();
      _quat.setFromUnitVectors(_up, _v3);
      this.tetherMesh.quaternion.copy(_quat);
      this.tetherFlare.visible = true;
      this.tetherFlare.position.copy(_v2);
    } else if (this.strikeTimer > 0 && this.boss) {
      _v1.set(this.px, this.py, this.pz);
      _v2.set(this.boss.x, this.boss.y, this.pz + this.boss.zOffset);
      _v3.subVectors(_v2, _v1);
      const len = _v3.length();
      this.tetherMesh.visible = true;
      this.tetherMesh.position.addVectors(_v1, _v2).multiplyScalar(0.5);
      this.tetherMesh.scale.set(2, Math.max(0.1, len), 2);
      _v3.normalize();
      _quat.setFromUnitVectors(_up, _v3);
      this.tetherMesh.quaternion.copy(_quat);
      this.tetherFlare.visible = false;
    } else {
      this.tetherMesh.visible = false;
      this.tetherFlare.visible = false;
    }
  }

  private updateTrail(): void {
    this.trailMat.color.set(this.overdriveTimer > 0 ? '#fde047' : this.rigConfig.accent);
    this.trailPoints.pop();
    this.trailPoints.unshift(new THREE.Vector3(this.px, this.py, this.pz));
    for (let i = 0; i < this.trailPoints.length; i++) {
      this.trailPositions[i * 3 + 0] = this.trailPoints[i].x;
      this.trailPositions[i * 3 + 1] = this.trailPoints[i].y;
      this.trailPositions[i * 3 + 2] = this.trailPoints[i].z;
    }
    this.trailGeo.attributes.position.needsUpdate = true;

    // Dual wingtip slipstream contrails driven by sculpted wingtip emitters
    this.hero.root.updateMatrixWorld(true);
    this.hero.leftWingTipMarker.getWorldPosition(_v1);
    this.hero.rightWingTipMarker.getWorldPosition(_v2);

    const lastL = this.leftTipPoints.pop()!;
    lastL.copy(_v1);
    this.leftTipPoints.unshift(lastL);

    const lastR = this.rightTipPoints.pop()!;
    lastR.copy(_v2);
    this.rightTipPoints.unshift(lastR);

    for (let i = 0; i < this.leftTipPoints.length; i++) {
      this.leftTipPositions[i * 3 + 0] = this.leftTipPoints[i].x;
      this.leftTipPositions[i * 3 + 1] = this.leftTipPoints[i].y;
      this.leftTipPositions[i * 3 + 2] = this.leftTipPoints[i].z;
      this.rightTipPositions[i * 3 + 0] = this.rightTipPoints[i].x;
      this.rightTipPositions[i * 3 + 1] = this.rightTipPoints[i].y;
      this.rightTipPositions[i * 3 + 2] = this.rightTipPoints[i].z;
    }
    this.leftTipGeo.attributes.position.needsUpdate = true;
    this.rightTipGeo.attributes.position.needsUpdate = true;

    const speedRatio = THREE.MathUtils.clamp((Math.abs(this.vz) - 38) / 52, 0, 1);
    this.wingTipMat.color.set(this.overdriveTimer > 0 ? '#fef08a' : '#e0f2fe');
    this.wingTipMat.opacity = 0.16 + speedRatio * 0.42 + Math.abs(this.rollAngle) * 0.22 + (this.overdriveTimer > 0 ? 0.2 : 0);
  }

  private handleLowImpact(): void {
    if (this.invulnTimer > 0) {
      this.py = 12;
      this.vy = 28;
      return;
    }
    if (this.hasShieldAura) {
      this.hasShieldAura = false;
      this.invulnTimer = 1.4;
      this.py = 14;
      this.vy = 32;
      this.sound.playShieldBreak();
      this.hero.triggerAuraBurst('#a855f7');
      this.spawnBurst(this.px, 10, this.pz, '#c084fc', 20);
      return;
    }
    this.hp = Math.max(0, this.hp - HAZARD_DAMAGE);
    this.invulnTimer = 1.35;
    this.damageFlashTimer = 0.45;
    this.combo = 0;
    this.sound.playDamage();
    this.addShake(0.28, 0.95);
    this.spawnBurst(this.px, 6, this.pz, '#f87171', 16);
    if (this.hp <= 0) this.triggerGameOver('Dropped into the street canyon');
    else {
      this.py = 12;
      this.vy = 32;
      this.tethered = false;
    }
  }

  private takeDamage(reason: string, amount = HAZARD_DAMAGE): void {
    if (this.invulnTimer > 0 || this.gameState !== 'PLAYING') return;
    if (this.overdriveTimer > 0 || this.hyperBoostTimer > 0) {
      this.spawnBurst(this.px, this.py, this.pz, this.hyperBoostTimer > 0 ? '#38bdf8' : '#fde047', 12);
      return;
    }
    if (this.hasShieldAura) {
      this.hasShieldAura = false;
      this.invulnTimer = 1.35;
      this.sound.playShieldBreak();
      this.hero.triggerAuraBurst('#a855f7');
      this.spawnBurst(this.px, this.py, this.pz, '#c084fc', 24);
      this.showBanner('Astral Shield Broken', 'Galaxy barrier absorbed hit', 'env', 1.4);
      return;
    }
    this.hp = Math.max(0, this.hp - amount);
    this.invulnTimer = 1.35;
    this.damageFlashTimer = 0.45;
    this.combo = 0;
    this.sound.playDamage();
    this.hitStopTimer = 0.045;
    this.addShake(0.22, 0.85);
    this.spawnBurst(this.px, this.py, this.pz, '#f87171', 16);
    if (this.hp <= 0) this.triggerGameOver(reason);
  }

  private triggerGameOver(reason: string): void {
    this.gameState = 'GAME_OVER';
    this.deathReason = reason;
    this.tetherHeld = false;
    this.diveBtnHeld = false;
    this.climbBtnHeld = false;
    this.steerInput = 0;
    this.pitchInput = 0;
    this.sound.updateWind(0, false, false);
    this.isNewBest = this.score > this.bestScoreRef;
    this.onRunEnd({
      score: this.score,
      distance: this.distance,
      maxCombo: this.maxCombo,
      tokensEarned: this.tokensEarned,
      bossesDefeated: this.bossesDefeatedThisRun,
      isNewBest: this.isNewBest,
    });
    this.emitHud();
  }

  private updateEnvironmentCycle(dt: number): void {
    if (this.boss) {
      if (this.envBlend < 1) {
        this.envBlend = Math.min(1, this.envBlend + dt / 2.2);
        this.currentEnv = blendEnvironments(this.fromEnv, BOSS_ENVIRONMENT, this.envBlend);
        this.applyEnvironmentToScene(this.currentEnv);
      }
      return;
    }
    this.envTimer += dt;
    if (this.envBlend < 1) {
      this.envBlend = Math.min(1, this.envBlend + dt / ENV_BLEND_SEC);
      this.currentEnv = blendEnvironments(this.fromEnv, this.targetEnv, this.envBlend);
      this.applyEnvironmentToScene(this.currentEnv);
    }
    if (this.envTimer >= ENV_CYCLE_SEC) {
      this.envTimer = 0;
      this.envIndex = (this.envIndex + 1) % ENVIRONMENTS.length;
      this.fromEnv = this.currentEnv;
      this.targetEnv = ENVIRONMENTS[this.envIndex];
      this.envBlend = 0;
      this.sound.playEnvShift();
      this.showBanner(this.targetEnv.name, 'Atmosphere shifting', 'env', 2.4);
    }
  }

  private applyEnvironmentToScene(env: EnvironmentPalette): void {
    this.fog.color.set(env.fogColor);
    this.keyLight.color.set(env.keyColor);
    this.keyLight.intensity = env.keyIntensity;
    this.hemiLight.color.set(env.hemiSky);
    this.hemiLight.groundColor.set(env.hemiGround);
    this.hemiLight.intensity = env.hemiIntensity;
    this.rimLight.color.set(env.rimColor);
    this.rimLight.intensity = env.rimIntensity;

    this.skyMat.uniforms.uTop.value.set(env.skyTop);
    this.skyMat.uniforms.uMid.value.set(env.skyMid);
    this.skyMat.uniforms.uBottom.value.set(env.skyBottom);
    this.skyMat.uniforms.uSunColor.value.set(env.sunColor);
    this.skyMat.uniforms.uSunDir.value.set(0.08, env.sunPosY, -1).normalize();
    this.skyMat.uniforms.uSunVisible.value = env.sunVisible ? 1.0 : 0.0;

    this.glassBuildingMat.color.set(env.buildingTint);
    this.glassBuildingMat.emissiveIntensity = env.windowGlow;
    this.concreteBuildingMat.color.set(env.buildingTint);
    this.concreteBuildingMat.emissiveIntensity = env.windowGlow * 0.9;
    this.neonStripMat.color.set(env.accentStripColor);
    this.neonStripMat.emissive.set(env.accentStripColor);
    this.rainMat.opacity = env.rainOpacity * 0.48;
    this.mistMat.color.set(env.fogColor);
    this.mistMat.opacity = env.rainOpacity > 0.3 ? 0.42 : 0.28;
    this.shaftMat.color.set(env.sunColor);
    this.shaftMat.opacity = env.sunVisible ? 0.068 : 0.0;
  }

  private updateBossCountdown(dt: number): void {
    if (this.boss) return;
    this.bossTimerSec -= dt;
    if (this.bossTimerSec <= 0) {
      this.bossTimerSec = 0;
      this.spawnBoss();
    }
  }

  private spawnBoss(): void {
    const kinds: BossKind[] = ['aegis_talon', 'bastion_core', 'viper_disc'];
    const kind = kinds[this.bossCycleIndex % kinds.length];
    const level = this.bossCycleIndex + 1;
    const names: Record<BossKind, string> = {
      aegis_talon: 'Aegis Talon',
      bastion_core: 'Bastion Core',
      viper_disc: 'Viper Disc',
    };
    const accentColors: Record<BossKind, string> = {
      aegis_talon: '#34d399',
      bastion_core: '#f97316',
      viper_disc: '#ef4444',
    };

    const group = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({
      color: '#252d3c',
      map: this.textures.brushedMetalMap,
      bumpMap: this.textures.carbonBumpMap,
      bumpScale: 0.08,
      roughness: 0.3,
      metalness: 0.88,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: accentColors[kind],
      emissive: accentColors[kind],
      emissiveIntensity: 1.7,
      roughness: 0.2,
      metalness: 0.5,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#fef08a',
      emissive: '#fbbf24',
      emissiveIntensity: 1.8,
      roughness: 0.15,
      metalness: 0.4,
    });

    if (kind === 'aegis_talon') {
      const fus = new THREE.Mesh(new THREE.ConeGeometry(2.6, 8, 8), hullMat);
      fus.rotation.x = Math.PI / 2;
      group.add(fus);
      [-1, 1].forEach((s) => {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.7, 3.6), hullMat);
        wing.position.set(s * 5.8, 0.4, 0.6);
        wing.rotation.z = s * -0.18;
        wing.rotation.y = s * 0.25;
        group.add(wing);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.35, 0.6), accentMat);
        strip.position.set(s * 5.8, 0.7, -0.8);
        strip.rotation.z = s * -0.18;
        group.add(strip);
      });
    } else if (kind === 'bastion_core') {
      group.add(new THREE.Mesh(new THREE.TorusGeometry(5.6, 1.25, 12, 24), hullMat));
      group.add(new THREE.Mesh(new THREE.TorusGeometry(4.1, 0.42, 8, 24), accentMat));
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        const fin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3.2, 2.2), hullMat);
        fin.position.set(Math.cos(a) * 6.8, Math.sin(a) * 6.8, 0);
        fin.rotation.z = a;
        group.add(fin);
      }
    } else {
      group.add(new THREE.Mesh(new THREE.CylinderGeometry(6.8, 6.2, 1.4, 18), hullMat));
      const rim = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.36, 8, 28), accentMat);
      rim.rotation.x = Math.PI / 2;
      group.add(rim);
    }

    group.add(new THREE.Mesh(new THREE.SphereGeometry(2.1, 14, 12), coreMat));
    const reticle = new THREE.Mesh(
      new THREE.TorusGeometry(9.2, 0.42, 8, 28),
      new THREE.MeshBasicMaterial({ color: '#fbbf24' })
    );
    reticle.visible = false;
    group.add(reticle);

    const maxHp = 3 + Math.min(3, this.bossCycleIndex);
    this.boss = {
      kind,
      name: names[kind],
      level,
      group,
      reticle,
      accentMat,
      coreMat,
      x: 0,
      y: 48,
      zOffset: -120,
      hp: maxHp,
      maxHp,
      phase: 'entering',
      phaseTimer: 1.8,
      attackCounter: 0,
      hitFlash: 0,
      projectiles: [],
    };
    group.position.set(0, 48, this.pz - 120);
    this.scene.add(group);

    this.fromEnv = this.currentEnv;
    this.targetEnv = BOSS_ENVIRONMENT;
    this.envBlend = 0;

    this.sound.playBossHorn();
    this.addShake(0.45, 0.75);
    this.showBanner(names[kind], 'Dodge attacks, then strike', 'boss', 3.2);
  }

  private updateBoss(dt: number): void {
    const boss = this.boss;
    if (!boss) return;

    boss.phaseTimer -= dt;
    if (boss.hitFlash > 0) {
      boss.hitFlash = Math.max(0, boss.hitFlash - dt * 4.5);
      boss.coreMat.emissive.set(boss.hitFlash > 0.2 ? '#ffffff' : '#fbbf24');
    }

    if (boss.phase === 'entering') {
      boss.zOffset = THREE.MathUtils.damp(boss.zOffset, -42, 2.5, dt);
      boss.y = THREE.MathUtils.damp(boss.y, 44, 3, dt);
      if (boss.phaseTimer <= 0) {
        boss.phase = 'cruising';
        boss.phaseTimer = 1.4;
      }
    } else if (boss.phase === 'cruising') {
      boss.x = THREE.MathUtils.damp(boss.x, Math.sin(this.time * 1.4) * 12, 3, dt);
      boss.y = THREE.MathUtils.damp(boss.y, 44 + Math.cos(this.time * 2.1) * 10, 3, dt);
      boss.zOffset = THREE.MathUtils.damp(boss.zOffset, -40, 3, dt);
      if (boss.phaseTimer <= 0) {
        boss.phase = 'telegraph';
        boss.phaseTimer = 0.9;
      }
    } else if (boss.phase === 'telegraph') {
      boss.x = THREE.MathUtils.damp(boss.x, this.px * 0.6, 3.5, dt);
      boss.y = THREE.MathUtils.damp(boss.y, this.py, 3.5, dt);
      if (boss.phaseTimer <= 0) {
        boss.phase = 'attack';
        boss.phaseTimer = 1.3;
        boss.attackCounter += 1;
        this.fireBossAttack(boss);
      }
    } else if (boss.phase === 'attack') {
      if (boss.phaseTimer <= 0) {
        if (boss.attackCounter >= 2) {
          boss.attackCounter = 0;
          boss.phase = 'vulnerable';
          boss.phaseTimer = 4.4;
        } else {
          boss.phase = 'cruising';
          boss.phaseTimer = 1.4;
        }
      }
    } else if (boss.phase === 'vulnerable') {
      boss.zOffset = THREE.MathUtils.damp(boss.zOffset, -30, 4, dt);
      boss.x = THREE.MathUtils.damp(boss.x, this.px * 0.5, 4, dt);
      boss.y = THREE.MathUtils.damp(boss.y, this.py + 2, 4, dt);
      boss.reticle.visible = true;
      boss.reticle.rotation.z += dt * 3.5;
      if (boss.phaseTimer <= 0) {
        boss.reticle.visible = false;
        boss.phase = 'cruising';
        boss.phaseTimer = 1.4;
      }
    } else if (boss.phase === 'staggered') {
      boss.reticle.visible = false;
      boss.zOffset = THREE.MathUtils.damp(boss.zOffset, -46, 4, dt);
      if (boss.phaseTimer <= 0) {
        boss.phase = 'cruising';
        boss.phaseTimer = 1.4;
      }
    }

    if (boss.kind === 'bastion_core') boss.group.rotation.z += dt * 1.4;
    else if (boss.kind === 'viper_disc') boss.group.rotation.y += dt * 2.2;
    boss.group.position.set(boss.x, boss.y, this.pz + boss.zOffset);

    for (const p of boss.projectiles) {
      p.life -= dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += (this.vz * 0.4 + p.vz) * dt;
      if (this.invulnTimer <= 0 && this.strikeTimer <= 0) {
        const d = Math.hypot(
          this.px - p.mesh.position.x,
          this.py - p.mesh.position.y,
          this.pz - p.mesh.position.z
        );
        if (d < p.radius + 2.2) {
          p.life = 0;
          this.takeDamage(`Hit by ${boss.name}`);
        }
      }
    }
    boss.projectiles = boss.projectiles.filter((p) => {
      if (p.life <= 0 || p.mesh.position.z > this.pz + 16) {
        this.scene.remove(p.mesh);
        return false;
      }
      return true;
    });
  }

  private fireBossAttack(boss: ActiveBoss): void {
    this.sound.playWebThwip(0.62);
    const bz = this.pz + boss.zOffset;
    const mat = new THREE.MeshBasicMaterial({
      color: boss.kind === 'aegis_talon' ? '#34d399' : boss.kind === 'bastion_core' ? '#f97316' : '#ef4444',
    });
    const count = boss.kind === 'aegis_talon' ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) / 2) * 8;
      const mesh = new THREE.Mesh(
        boss.kind === 'aegis_talon' ? new THREE.ConeGeometry(1.1, 4.2, 6) : new THREE.SphereGeometry(1.65, 10, 10),
        mat
      );
      if (boss.kind === 'aegis_talon') mesh.rotation.x = Math.PI / 2;
      mesh.position.set(boss.x + spread * 0.5, boss.y, bz + 4);
      this.scene.add(mesh);
      boss.projectiles.push({
        mesh,
        vx: (this.px - boss.x + spread) * 0.65,
        vy: (this.py - boss.y) * 0.65,
        vz: 48 + boss.level * 5,
        radius: 1.9,
        life: 3.4,
        kind: boss.kind === 'aegis_talon' ? 'dart' : 'orb',
      });
    }
  }

  private landBossStrike(): void {
    const boss = this.boss;
    if (!boss) return;
    boss.hp -= 1;
    boss.hitFlash = 1;
    boss.reticle.visible = false;
    this.hitStopTimer = 0.085;
    this.sound.playBossHit();
    this.hero.triggerAuraBurst('#fbbf24');
    this.addShake(0.32, 1.15);
    this.spawnBurst(boss.x, boss.y, this.pz + boss.zOffset, '#fbbf24', 28);

    this.vy = 26;
    this.vz = -54;
    this.flipTimer = 0.62;
    this.surgeCharges = this.maxSurgeCharges;
    this.invulnTimer = Math.max(this.invulnTimer, 0.9);

    if (boss.hp <= 0) {
      this.sound.playBossVictory();
      this.spawnBurst(boss.x, boss.y, this.pz + boss.zOffset, '#fb923c', 42);
      for (const pr of boss.projectiles) this.scene.remove(pr.mesh);
      this.scene.remove(boss.group);
      this.bossesDefeatedThisRun += 1;
      this.bossCycleIndex += 1;
      this.tokensEarned += 150;
      this.bonusScore += 5000 * boss.level;
      this.hp = this.maxHp;
      this.showBanner(`${boss.name} Defeated`, '+5,000 pts · +150 Tokens · Armor Restored', 'victory', 3.6);
      this.boss = null;
      this.bossTimerSec = this.gameMode === 'BOSS_RUSH' ? 10 : BOSS_INTERVAL_SEC;
      this.envIndex = (this.envIndex + 1) % ENVIRONMENTS.length;
      this.fromEnv = BOSS_ENVIRONMENT;
      this.targetEnv = ENVIRONMENTS[this.envIndex];
      this.envBlend = 0;
    } else {
      boss.phase = 'staggered';
      boss.phaseTimer = 1.65;
      this.addCombo(3);
    }
  }

  private spawnBurst(x: number, y: number, z: number, hexColor: string, count: number): void {
    const mat = new THREE.MeshBasicMaterial({ color: hexColor });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat);
      m.position.set(x, y, z);
      const speed = 12 + Math.random() * 24;
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.5) * Math.PI;
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(theta) * Math.cos(phi) * speed,
        vy: Math.sin(phi) * speed,
        vz: Math.sin(theta) * Math.cos(phi) * speed,
        life: 0.42 + Math.random() * 0.35,
        maxLife: 0.77,
      });
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      p.life -= dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 6;
      p.mesh.rotation.y += dt * 5;
      const s = Math.max(0.01, p.life / p.maxLife);
      p.mesh.scale.set(s, s, s);
    }
    this.particles = this.particles.filter((p) => {
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        return false;
      }
      return true;
    });
  }

  private updateRain(dt: number): void {
    if (this.currentEnv.rainOpacity < 0.05) return;
    const arr = this.rainPositions;
    for (let i = 0; i < arr.length; i += 6) {
      arr[i + 1] -= 92 * dt;
      arr[i + 4] -= 92 * dt;
      if (arr[i + 1] < 0) {
        const rx = this.px + (Math.random() - 0.5) * 60;
        const ry = this.py + 55 + Math.random() * 35;
        const rz = this.pz - Math.random() * 95 + 15;
        arr[i + 0] = rx;
        arr[i + 1] = ry;
        arr[i + 2] = rz;
        arr[i + 3] = rx - 0.4;
        arr[i + 4] = ry - 5.2;
        arr[i + 5] = rz + 1.2;
      }
    }
    this.rainLines.geometry.attributes.position.needsUpdate = true;
  }

  private addShake(duration: number, intensity: number): void {
    this.shakeTimer = Math.max(this.shakeTimer, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  private showBanner(text: string, subtext: string, kind: HudSnapshot['bannerKind'], duration: number): void {
    this.bannerText = text;
    this.bannerSubtext = subtext;
    this.bannerKind = kind;
    this.bannerTimer = duration;
  }

  private emitHud(): void {
    const effPitch = this.getEffectivePitchInput();
    _tmpColor.set(this.currentEnv.skyTop);
    this.onHudUpdate({
      gameState: this.gameState,
      gameMode: this.gameMode,
      score: this.score,
      distance: this.distance,
      speedKmh: Math.round(Math.hypot(this.vx, this.vy, this.vz) * 2.2),
      combo: this.combo,
      maxCombo: this.maxCombo,
      hp: this.hp,
      maxHp: this.maxHp,
      surgeCharges: this.surgeCharges,
      maxSurgeCharges: this.maxSurgeCharges,
      tokensEarned: this.tokensEarned,
      totalTokens: this.gameState === 'GAME_OVER' ? this.totalTokensRef : this.totalTokensRef + this.tokensEarned,
      environmentName: this.currentEnv.name,
      envBgHex: `#${_tmpColor.getHexString()}`,
      bossTimerSec: Math.max(0, Math.ceil(this.bossTimerSec)),
      bossActive: Boolean(this.boss),
      bossName: this.boss?.name ?? '',
      bossKind: this.boss?.kind ?? null,
      bossLevel: this.boss?.level ?? 1,
      bossHp: this.boss?.hp ?? 0,
      bossMaxHp: this.boss?.maxHp ?? 1,
      bossVulnerable: this.boss?.phase === 'vulnerable',
      bossDefeatedCount: this.bossesDefeatedThisRun,
      bannerText: this.bannerText,
      bannerSubtext: this.bannerSubtext,
      bannerKind: this.bannerKind,
      isTethered: this.tethered,
      isDiving: effPitch < -0.25,
      isClimbing: effPitch > 0.25,
      altitudeMeters: Math.round(this.py * 1.4),
      overdriveRatio: this.overdriveTimer / OVERDRIVE_DURATION,
      hasShieldAura: this.hasShieldAura,
      ringPowerRatio: this.ringPowerCharge / RINGS_FOR_HYPER,
      ringPowerReady: this.ringPowerCharge >= RINGS_FOR_HYPER,
      hyperBoostRatio: this.hyperBoostTimer / HYPER_BOOST_DURATION,
      damageFlashRatio: Math.min(1, this.damageFlashTimer / 0.45),
      deathReason: this.deathReason,
      isNewBest: this.isNewBest,
    });
  }
}
