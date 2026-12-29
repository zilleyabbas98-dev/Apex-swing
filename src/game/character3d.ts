import * as THREE from 'three';
import type { CustomRigConfig } from './types';

export type RunnerPose = 'tether' | 'glide' | 'dive' | 'climb' | 'flip' | 'surge' | 'strike' | 'powerup' | 'hyper';

function createTorsoCuirassGeometry(): THREE.ExtrudeGeometry {
  // Sculpted athletic V-taper armor plate silhouette
  const shape = new THREE.Shape();
  shape.moveTo(-0.42, 0.42);
  shape.quadraticCurveTo(0, 0.48, 0.42, 0.42);
  shape.lineTo(0.49, 0.16);
  shape.quadraticCurveTo(0.36, -0.1, 0.24, -0.38);
  shape.lineTo(-0.24, -0.38);
  shape.quadraticCurveTo(-0.36, -0.1, -0.49, 0.16);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.38,
    bevelEnabled: true,
    bevelThickness: 0.085,
    bevelSize: 0.055,
    bevelSegments: 3,
  });
  geo.translate(0, 0, -0.19);
  return geo;
}

function createAeroHelmetGeometry(): THREE.LatheGeometry {
  // Streamlined racing/sci-fi aero helmet curve
  const pts = [
    new THREE.Vector2(0.01, -0.28),
    new THREE.Vector2(0.19, -0.25),
    new THREE.Vector2(0.28, -0.12),
    new THREE.Vector2(0.3, 0.04),
    new THREE.Vector2(0.27, 0.18),
    new THREE.Vector2(0.18, 0.28),
    new THREE.Vector2(0.01, 0.31),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.scale(0.92, 1.0, 1.18);
  return geo;
}

export class SkyDrifterRig {
  public readonly root: THREE.Group;
  public readonly bodyPivot: THREE.Group;

  // Joint pivots
  private headGroup: THREE.Group;
  private leftArmPivot: THREE.Group;
  private rightArmPivot: THREE.Group;
  private leftForearmPivot: THREE.Group;
  private rightForearmPivot: THREE.Group;
  private leftLegPivot: THREE.Group;
  private rightLegPivot: THREE.Group;
  private leftShinPivot: THREE.Group;
  private rightShinPivot: THREE.Group;

  // World-space emitter markers (tethers & wingtip slipstream contrails!)
  public readonly leftGauntletTip: THREE.Object3D;
  public readonly rightGauntletTip: THREE.Object3D;
  public readonly leftWingTipMarker: THREE.Object3D;
  public readonly rightWingTipMarker: THREE.Object3D;

  // Swappable visors & sleek wingless back rigs
  private visorMeshes: Record<CustomRigConfig['visorStyle'], THREE.Object3D>;
  private backRigs: Record<CustomRigConfig['backRig'], THREE.Group>;
  private haloGroup: THREE.Group;
  private ribbonMeshes: THREE.Mesh[] = [];
  private bootFlames: THREE.Mesh[] = [];
  private jetFlames: THREE.Mesh[] = [];
  private spineFlames: THREE.Mesh[] = [];

  // Full-body Auras
  private overdriveGroup: THREE.Group;
  private overdriveShellMat: THREE.ShaderMaterial;
  private overdriveRingA: THREE.Mesh;
  private overdriveRingB: THREE.Mesh;
  private overdriveMotes: THREE.Group;
  private shieldGroup: THREE.Group;
  private shieldShellMat: THREE.ShaderMaterial;
  private shieldRingA: THREE.Mesh;
  private shieldRingB: THREE.Mesh;
  private shieldStars: THREE.Points;
  private shieldStarGeo: THREE.BufferGeometry;
  private shieldStarMat: THREE.PointsMaterial;
  private machConeMesh: THREE.Mesh;
  private machConeMat: THREE.ShaderMaterial;
  private pulseWaveMesh: THREE.Mesh;
  private pulseWaveMat: THREE.MeshBasicMaterial;
  private pulseWaveProgress = 1;

  // Premium PBR Materials
  private primaryMat: THREE.MeshPhysicalMaterial;
  private secondaryMat: THREE.MeshStandardMaterial;
  private titaniumMat: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshStandardMaterial;
  private glassVisorMat: THREE.MeshPhysicalMaterial;
  private flameMat: THREE.MeshBasicMaterial;

  constructor(initialConfig: CustomRigConfig) {
    this.root = new THREE.Group();
    this.bodyPivot = new THREE.Group();
    // ZYX order: X pitches body flat head-on (-PI/2), Z rolls entire body cleanly around world forward axis
    this.bodyPivot.rotation.order = 'ZYX';
    this.root.add(this.bodyPivot);

    // Rich PBR material contrast: clearcoated sculpted armor vs matte carbon vs dark brushed titanium
    this.primaryMat = new THREE.MeshPhysicalMaterial({
      color: initialConfig.primary,
      roughness: 0.24,
      metalness: 0.32,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
    });
    this.secondaryMat = new THREE.MeshStandardMaterial({
      color: initialConfig.secondary,
      roughness: 0.82,
      metalness: 0.12,
    });
    this.titaniumMat = new THREE.MeshStandardMaterial({
      color: '#1e2636',
      roughness: 0.28,
      metalness: 0.88,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: initialConfig.accent,
      emissive: initialConfig.accent,
      emissiveIntensity: 1.9,
      roughness: 0.15,
      metalness: 0.4,
    });
    this.glassVisorMat = new THREE.MeshPhysicalMaterial({
      color: '#090f1a',
      roughness: 0.08,
      metalness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    });
    this.flameMat = new THREE.MeshBasicMaterial({
      color: initialConfig.accent,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

    // === 1. SCULPTED ANATOMICAL TORSO & BACK CORE ===
    const cuirass = new THREE.Mesh(createTorsoCuirassGeometry(), this.primaryMat);
    cuirass.position.set(0, 0.34, 0);
    cuirass.castShadow = true;
    this.bodyPivot.add(cuirass);

    // Recessed chest plates & front glowing reactor core
    const chestPlateFront = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.28, 0.14), this.titaniumMat);
    chestPlateFront.position.set(0, 0.42, -0.24);
    this.bodyPivot.add(chestPlateFront);

    const chestCore = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), this.accentMat);
    chestCore.rotation.x = Math.PI / 2;
    chestCore.position.set(0, 0.42, -0.3);
    this.bodyPivot.add(chestCore);

    // Segmented abdominal armor slats (undersuit flex look)
    for (let i = 0; i < 3; i++) {
      const slat = new THREE.Mesh(new THREE.CapsuleGeometry(0.24 - i * 0.02, 0.22, 6, 12), this.secondaryMat);
      slat.rotation.z = Math.PI / 2;
      slat.scale.set(0.55, 1, 0.88);
      slat.position.set(0, 0.04 - i * 0.13, 0);
      this.bodyPivot.add(slat);
    }

    // Sculpted armor belt & hip chassis
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.26, 16), this.titaniumMat);
    pelvis.scale.set(1.18, 1, 0.82);
    pelvis.position.set(0, -0.32, 0);
    this.bodyPivot.add(pelvis);

    const beltAccent = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.032, 8, 20), this.accentMat);
    beltAccent.rotation.x = Math.PI / 2;
    beltAccent.scale.set(1.16, 0.82, 1);
    beltAccent.position.set(0, -0.24, 0);
    this.bodyPivot.add(beltAccent);

    // High sculpted tech collar fairing
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 0.24, 18), this.titaniumMat);
    collar.position.set(0, 0.84, 0.02);
    this.bodyPivot.add(collar);

    // Dorsal glowing chevron spine vents (main chase-camera hero read!)
    const spineFrame = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.64, 0.16), this.titaniumMat);
    spineFrame.position.set(0, 0.36, 0.26);
    this.bodyPivot.add(spineFrame);

    for (let i = 0; i < 3; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.07), this.accentMat);
      bar.position.set(0, 0.54 - i * 0.16, 0.33);
      this.bodyPivot.add(bar);

      const spark = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.45, 6, 1, true), this.flameMat);
      spark.rotation.x = Math.PI * 0.65;
      spark.position.set(0, 0.52 - i * 0.16, 0.48);
      this.bodyPivot.add(spark);
      this.spineFlames.push(spark);
    }

    // === 2. SCULPTED AERO HELMET (Lathe fairing + clearcoat glass face dome) ===
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 1.07, -0.02);
    this.bodyPivot.add(this.headGroup);

    const helmetShell = new THREE.Mesh(createAeroHelmetGeometry(), this.primaryMat);
    helmetShell.castShadow = true;
    this.headGroup.add(helmetShell);

    // Sleek glossy dark glass visor shield across front
    const faceDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.268, 20, 16, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.26, Math.PI * 0.42),
      this.glassVisorMat
    );
    faceDome.rotation.y = Math.PI;
    faceDome.scale.set(1.02, 0.96, 1.24);
    faceDome.position.set(0, 0.01, -0.02);
    this.headGroup.add(faceDome);

    // Swept aerodynamic helmet crest ridge
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.09, 0.56), this.titaniumMat);
    crest.position.set(0, 0.27, 0.06);
    crest.rotation.x = -0.14;
    this.headGroup.add(crest);
    const crestGlow = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.035, 0.5), this.accentMat);
    crestGlow.position.set(0, 0.31, 0.05);
    crestGlow.rotation.x = -0.14;
    this.headGroup.add(crestGlow);

    // Twin metallic acoustic pods & swept aero stabilizer fins
    [-1, 1].forEach((side) => {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 0.09, 14), this.titaniumMat);
      pod.rotation.z = Math.PI / 2;
      pod.position.set(side * 0.25, 0.02, 0.04);
      this.headGroup.add(pod);

      const podRing = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.018, 8, 16), this.accentMat);
      podRing.rotation.y = Math.PI / 2;
      podRing.position.set(side * 0.295, 0.02, 0.04);
      this.headGroup.add(podRing);

      const earFin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.14, 0.38), this.primaryMat);
      earFin.position.set(side * 0.27, 0.1, 0.22);
      earFin.rotation.x = 0.28;
      earFin.rotation.z = side * -0.16;
      this.headGroup.add(earFin);
    });

    // Swappable Visor Styles
    const arcVisor = new THREE.Mesh(
      new THREE.TorusGeometry(0.245, 0.036, 8, 22, Math.PI * 0.72),
      this.accentMat
    );
    arcVisor.rotation.x = Math.PI / 2;
    arcVisor.rotation.z = -Math.PI * 0.86;
    arcVisor.position.set(0, 0.02, -0.13);

    const dualVisor = new THREE.Group();
    [-1, 1].forEach((s) => {
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.06), this.accentMat);
      lens.position.set(s * 0.1, 0.03, -0.32);
      lens.rotation.y = s * -0.22;
      lens.rotation.z = s * -0.18;
      dualVisor.add(lens);
    });

    const bladeVisor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.046, 0.075), this.accentMat);
    bladeVisor.position.set(0, 0.03, -0.325);

    const monoVisor = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), this.accentMat);
    monoVisor.scale.set(1.25, 0.56, 0.55);
    monoVisor.position.set(0, 0.03, -0.31);

    this.visorMeshes = { arc: arcVisor, dual: dualVisor, blade: bladeVisor, mono: monoVisor };
    Object.values(this.visorMeshes).forEach((v) => this.headGroup.add(v));

    // === 3. SCULPTED SUPERHERO ARMS, BROAD PAULDRONS & CLENCHED GAUNTLET FISTS ===
    const buildArm = (side: -1 | 1) => {
      const armPivot = new THREE.Group();
      armPivot.position.set(side * 0.6, 0.62, 0);
      this.bodyPivot.add(armPivot);

      // Broad heroic armored pauldron
      const pauldron = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
        this.primaryMat
      );
      pauldron.scale.set(1.08, 0.96, 1.05);
      pauldron.rotation.z = side * -0.52;
      pauldron.position.set(side * 0.05, 0.05, 0);
      armPivot.add(pauldron);

      const pauldronTrim = new THREE.Mesh(
        new THREE.TorusGeometry(0.18, 0.022, 8, 18, Math.PI * 1.1),
        this.accentMat
      );
      pauldronTrim.rotation.x = Math.PI / 2;
      pauldronTrim.rotation.z = side === 1 ? -0.5 : Math.PI - 0.5;
      pauldronTrim.position.set(side * 0.06, -0.02, 0);
      armPivot.add(pauldronTrim);

      const jointSphere = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), this.titaniumMat);
      armPivot.add(jointSphere);

      // Athletic sculpted upper arm (bicep/tricep volume)
      const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.36, 8, 14), this.secondaryMat);
      upperArm.scale.set(1.05, 1.0, 1.12);
      upperArm.position.set(0, -0.26, 0);
      armPivot.add(upperArm);

      const armArmorPlate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.16), this.primaryMat);
      armArmorPlate.position.set(side * 0.095, -0.25, 0.02);
      armPivot.add(armArmorPlate);

      const forearmPivot = new THREE.Group();
      forearmPivot.position.set(0, -0.5, 0);
      armPivot.add(forearmPivot);

      const elbowRing = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), this.titaniumMat);
      forearmPivot.add(elbowRing);

      // Sleek tapered superhero bracer gauntlet
      const gauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.108, 0.48, 16), this.primaryMat);
      gauntlet.position.set(0, -0.25, 0);
      forearmPivot.add(gauntlet);

      // Outer fin ridge on bracer for clean aerodynamic read
      const bracerFin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.38, 0.14), this.titaniumMat);
      bracerFin.position.set(side * 0.11, -0.26, 0.06);
      forearmPivot.add(bracerFin);

      // Dual glowing wrist emitter coils
      for (const cy of [-0.19, -0.41]) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.02, 8, 16), this.accentMat);
        coil.rotation.x = Math.PI / 2;
        coil.position.set(0, cy, 0);
        forearmPivot.add(coil);
      }

      // Clenched armored superhero fist
      const fist = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.17, 0.17), this.titaniumMat);
      fist.position.set(0, -0.52, -0.01);
      forearmPivot.add(fist);
      const knuckles = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.165, 8), this.accentMat);
      knuckles.rotation.z = Math.PI / 2;
      knuckles.position.set(0, -0.585, -0.035);
      forearmPivot.add(knuckles);

      const tip = new THREE.Object3D();
      tip.position.set(0, -0.58, 0);
      forearmPivot.add(tip);

      return { armPivot, forearmPivot, tip };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    this.leftArmPivot = leftArm.armPivot;
    this.leftForearmPivot = leftArm.forearmPivot;
    this.leftGauntletTip = leftArm.tip;
    this.leftWingTipMarker = leftArm.tip;
    this.rightArmPivot = rightArm.armPivot;
    this.rightForearmPivot = rightArm.forearmPivot;
    this.rightGauntletTip = rightArm.tip;
    this.rightWingTipMarker = rightArm.tip;

    // === 4. SCULPTED ATHLETIC LEGS & THRUSTER BOOTS ===
    const buildLeg = (side: -1 | 1) => {
      const legPivot = new THREE.Group();
      legPivot.position.set(side * 0.23, -0.36, 0);
      this.bodyPivot.add(legPivot);

      const hipJoint = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), this.titaniumMat);
      legPivot.add(hipJoint);

      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.135, 0.36, 8, 12), this.secondaryMat);
      thigh.position.set(0, -0.26, 0);
      legPivot.add(thigh);

      // Armor thigh guard plate
      const thighPlate = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.3, 0.14), this.primaryMat);
      thighPlate.position.set(side * 0.08, -0.26, -0.02);
      legPivot.add(thighPlate);

      const shinPivot = new THREE.Group();
      shinPivot.position.set(0, -0.52, 0);
      legPivot.add(shinPivot);

      const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), this.titaniumMat);
      kneeCap.position.set(0, 0, -0.04);
      shinPivot.add(kneeCap);

      const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.36, 8, 12), this.primaryMat);
      shin.position.set(0, -0.26, 0);
      shinPivot.add(shin);

      // Glowing calf fin strip
      const calfFin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, 0.12), this.titaniumMat);
      calfFin.position.set(0, -0.24, 0.1);
      shinPivot.add(calfFin);
      const calfGlow = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.32, 0.04), this.accentMat);
      calfGlow.position.set(0, -0.24, 0.15);
      shinPivot.add(calfGlow);

      // Sculpted mag-hover boot chassis + angled ankle thrusters
      const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.24, 8, 12), this.titaniumMat);
      boot.rotation.x = Math.PI / 2;
      boot.position.set(0, -0.54, -0.08);
      shinPivot.add(boot);

      const thrusterNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.095, 0.16, 14), this.primaryMat);
      thrusterNozzle.position.set(0, -0.58, 0.02);
      shinPivot.add(thrusterNozzle);

      const thrusterRing = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.024, 8, 16), this.accentMat);
      thrusterRing.rotation.x = Math.PI / 2;
      thrusterRing.position.set(0, -0.66, 0.02);
      shinPivot.add(thrusterRing);

      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.125, 0.85, 10, 1, true), this.flameMat);
      flame.rotation.x = Math.PI;
      flame.position.set(0, -1.06, 0.02);
      shinPivot.add(flame);
      this.bootFlames.push(flame);

      return { legPivot, shinPivot };
    };

    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);
    this.leftLegPivot = leftLeg.legPivot;
    this.leftShinPivot = leftLeg.shinPivot;
    this.rightLegPivot = rightLeg.legPivot;
    this.rightShinPivot = rightLeg.shinPivot;

    // === 5. CLEAN WINGLESS SUPERHERO BACK & OPTIONAL SWAPPABLE ACCENTS ===
    const cleanBackGroup = new THREE.Group();
    cleanBackGroup.position.set(0, 0.48, 0.3);
    // Subtle sculpted dorsal shoulder blades (pure athletic superhero silhouette, zero wings)
    [-1, 1].forEach((side) => {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, 0.08), this.primaryMat);
      blade.position.set(side * 0.24, 0.04, 0.0);
      blade.rotation.z = side * -0.18;
      cleanBackGroup.add(blade);
    });

    const ribbonsGroup = new THREE.Group();
    ribbonsGroup.position.set(0, 0.6, 0.3);
    ribbonsGroup.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.42, 6, 12), this.titaniumMat));
    [-1, 1].forEach((side) => {
      const segGeo = new THREE.PlaneGeometry(0.28, 2.7, 1, 12);
      segGeo.translate(0, -1.35, 0);
      const ribbon = new THREE.Mesh(segGeo, this.flameMat);
      ribbon.position.set(side * 0.24, 0, 0.08);
      ribbon.rotation.x = Math.PI * 0.44;
      ribbonsGroup.add(ribbon);
      this.ribbonMeshes.push(ribbon);
    });

    const jetFinsGroup = new THREE.Group();
    jetFinsGroup.position.set(0, 0.5, 0.34);
    [-1, 1].forEach((side) => {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 0.82, 14), this.titaniumMat);
      pod.position.set(side * 0.3, 0.02, 0.06);
      pod.rotation.x = 0.28;
      pod.rotation.z = side * -0.22;
      jetFinsGroup.add(pod);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.024, 8, 16), this.accentMat);
      collar.rotation.x = Math.PI / 2 + 0.28;
      collar.position.set(side * 0.34, -0.32, 0.15);
      jetFinsGroup.add(collar);
      const jetCone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.25, 10, 1, true), this.flameMat);
      jetCone.rotation.x = Math.PI;
      jetCone.position.set(side * 0.36, -0.78, 0.28);
      jetFinsGroup.add(jetCone);
      this.jetFlames.push(jetCone);
    });

    this.haloGroup = new THREE.Group();
    this.haloGroup.position.set(0, 0.56, 0.4);
    this.haloGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.052, 12, 32), this.accentMat));
    this.haloGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.03, 10, 28), this.titaniumMat));

    this.backRigs = {
      aero_wings: cleanBackGroup,
      ribbons: ribbonsGroup,
      jet_fins: jetFinsGroup,
      halo: this.haloGroup,
    };
    Object.values(this.backRigs).forEach((r) => this.bodyPivot.add(r));

    // === 6. OVERDRIVE PLASMA AURA ===
    this.overdriveGroup = new THREE.Group();
    this.overdriveGroup.visible = false;
    this.bodyPivot.add(this.overdriveGroup);

    this.overdriveShellMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color('#facc15') },
        uSecondary: { value: new THREE.Color('#38bdf8') },
        uAlpha: { value: 0.78 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        uniform float uTime;
        void main() {
          vec3 p = position * (1.0 + 0.05 * sin(uTime * 16.0 + position.y * 5.0));
          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          vViewPos = -mvPos.xyz;
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        uniform vec3 uColor;
        uniform vec3 uSecondary;
        uniform float uAlpha;
        uniform float uTime;
        void main() {
          vec3 n = normalize(vNormal);
          vec3 v = normalize(vViewPos);
          float fresnel = pow(1.0 - max(dot(n, v), 0.0), 2.0);
          float pulse = 0.75 + 0.25 * sin(uTime * 12.0 + n.y * 6.0);
          vec3 col = mix(uColor, uSecondary, 0.35 + 0.35 * sin(uTime * 5.0 + n.y * 3.0));
          gl_FragColor = vec4(col * 1.5, fresnel * uAlpha * pulse);
        }
      `,
    });

    const auraShell = new THREE.Mesh(new THREE.SphereGeometry(1.72, 24, 18), this.overdriveShellMat);
    auraShell.scale.set(1.08, 1.38, 1.08);
    this.overdriveGroup.add(auraShell);

    const ringMatA = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringMatB = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.overdriveRingA = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.08, 8, 36), ringMatA);
    this.overdriveRingB = new THREE.Mesh(new THREE.TorusGeometry(1.92, 0.065, 8, 32), ringMatB);
    this.overdriveGroup.add(this.overdriveRingA);
    this.overdriveGroup.add(this.overdriveRingB);

    this.overdriveMotes = new THREE.Group();
    const moteGeo = new THREE.OctahedronGeometry(0.18, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const mote = new THREE.Mesh(moteGeo, i % 2 === 0 ? ringMatA : ringMatB);
      mote.position.set(Math.cos(a) * 1.92, ((i % 3) - 1) * 0.95, Math.sin(a) * 1.92);
      this.overdriveMotes.add(mote);
    }
    this.overdriveGroup.add(this.overdriveMotes);

    // === 7. GALAXY NEBULA SHIELD AURA ===
    this.shieldGroup = new THREE.Group();
    this.shieldGroup.visible = false;
    this.bodyPivot.add(this.shieldGroup);

    this.shieldShellMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        varying vec3 vLocalPos;
        void main() {
          vLocalPos = normalize(position);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPos.xyz;
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        varying vec3 vLocalPos;
        uniform float uTime;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float noise(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
                mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
            f.z
          );
        }

        float fbm(vec3 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 3; i++) {
            v += a * noise(p);
            p = p * 2.05 + vec3(1.7, -1.2, 0.9);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 n = normalize(vNormal);
          vec3 v = normalize(vViewPos);
          float fresnel = pow(1.0 - abs(dot(n, v)), 1.9);

          // Swirl galaxy arms around Y axis
          float angle = uTime * 0.55 + vLocalPos.y * 2.4;
          mat2 rot = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
          vec3 sp = vLocalPos;
          sp.xz = rot * sp.xz;

          float neb1 = fbm(sp * 3.1 + vec3(0.0, uTime * 0.25, 0.0));
          float neb2 = fbm(sp * 5.2 - vec3(uTime * 0.2, 0.0, uTime * 0.18));

          vec3 deepIndigo = vec3(0.11, 0.07, 0.38);
          vec3 royalViolet = vec3(0.48, 0.18, 0.92);
          vec3 nebulaMagenta = vec3(0.95, 0.28, 0.68);
          vec3 cosmicCyan = vec3(0.22, 0.85, 1.0);

          vec3 col = mix(deepIndigo, royalViolet, smoothstep(0.25, 0.72, neb1));
          col = mix(col, nebulaMagenta, smoothstep(0.52, 0.85, neb2) * 0.78);
          col = mix(col, cosmicCyan, smoothstep(0.56, 0.9, neb1 * neb2 * 1.9));

          // Crisp twinkling star speckles suspended in the nebula shell
          float starCell = hash(floor(sp * 22.0));
          float starTwinkle = 0.55 + 0.45 * sin(uTime * 6.0 + starCell * 40.0);
          float stars = step(0.968, starCell) * starTwinkle;
          col += vec3(0.95, 0.97, 1.0) * stars * 1.9;

          float alpha = (0.09 + fresnel * 0.82) * (0.72 + neb1 * 0.55);
          alpha = clamp(alpha + stars * 0.8, 0.0, 0.92);
          gl_FragColor = vec4(col * (0.95 + fresnel * 0.9), alpha);
        }
      `,
    });

    const galaxySphere = new THREE.Mesh(new THREE.SphereGeometry(2.12, 32, 24), this.shieldShellMat);
    galaxySphere.scale.set(1.04, 1.24, 1.04);
    this.shieldGroup.add(galaxySphere);

    // Inclined galactic accretion rings with soft translucent cosmic bands
    const ringMatG1 = new THREE.MeshBasicMaterial({
      color: '#a78bfa',
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ringMatG2 = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.shieldRingA = new THREE.Mesh(new THREE.RingGeometry(2.25, 2.75, 48), ringMatG1);
    this.shieldRingA.rotation.x = Math.PI * 0.42;
    this.shieldRingA.rotation.y = 0.35;
    this.shieldGroup.add(this.shieldRingA);

    this.shieldRingB = new THREE.Mesh(new THREE.TorusGeometry(2.38, 0.032, 8, 48), ringMatG2);
    this.shieldRingB.rotation.x = -Math.PI * 0.28;
    this.shieldGroup.add(this.shieldRingB);

    // 84 multi-colored floating micro-stars orbiting inside & around the galaxy shield
    const starCount = 84;
    const starPos = new Float32Array(starCount * 3);
    const starCols = new Float32Array(starCount * 3);
    const palette = [
      new THREE.Color('#ffffff'),
      new THREE.Color('#bae6fd'),
      new THREE.Color('#e879f9'),
      new THREE.Color('#c4b5fd'),
      new THREE.Color('#fde68a'),
    ];
    for (let i = 0; i < starCount; i++) {
      const inBand = i < 42;
      const r = inBand ? 2.15 + Math.random() * 0.95 : 1.7 + Math.random() * 1.1;
      const theta = Math.random() * Math.PI * 2;
      const phi = inBand ? Math.PI * 0.5 + (Math.random() - 0.5) * 0.45 : Math.acos(2 * Math.random() - 1);
      starPos[i * 3 + 0] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi) * 1.15;
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      const c = palette[i % palette.length];
      starCols[i * 3 + 0] = c.r;
      starCols[i * 3 + 1] = c.g;
      starCols[i * 3 + 2] = c.b;
    }
    this.shieldStarGeo = new THREE.BufferGeometry();
    this.shieldStarGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.shieldStarGeo.setAttribute('color', new THREE.BufferAttribute(starCols, 3));
    this.shieldStarMat = new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shieldStars = new THREE.Points(this.shieldStarGeo, this.shieldStarMat);
    this.shieldGroup.add(this.shieldStars);

    // === 8. SUPERSONIC MACH VAPOR CONE (for Double-Tap Hyper Boost!) ===
    this.machConeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uOpacity;
        void main() {
          float fadeEdge = smoothstep(0.0, 0.3, vUv.y) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
          float streaks = 0.65 + 0.35 * sin(vUv.x * 36.0 + uTime * 28.0);
          vec3 col = mix(vec3(0.32, 0.88, 1.0), vec3(1.0, 1.0, 1.0), vUv.y);
          gl_FragColor = vec4(col * 1.4, fadeEdge * streaks * uOpacity);
        }
      `,
    });
    this.machConeMesh = new THREE.Mesh(
      new THREE.ConeGeometry(2.35, 3.9, 28, 1, true),
      this.machConeMat
    );
    this.machConeMesh.rotation.x = -Math.PI / 2;
    this.machConeMesh.position.set(0, 0.25, -0.35);
    this.machConeMesh.visible = false;
    this.bodyPivot.add(this.machConeMesh);

    // === 9. SHOCKWAVE SPHERE ===
    this.pulseWaveMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.pulseWaveMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), this.pulseWaveMat);
    this.pulseWaveMesh.visible = false;
    this.bodyPivot.add(this.pulseWaveMesh);

    this.applyConfig(initialConfig);
  }

  public triggerAuraBurst(hexColor: string): void {
    this.pulseWaveProgress = 0;
    this.pulseWaveMat.color.set(hexColor);
    this.pulseWaveMesh.visible = true;
  }

  public applyConfig(config: CustomRigConfig): void {
    this.primaryMat.color.set(config.primary);
    this.secondaryMat.color.set(config.secondary);
    this.accentMat.color.set(config.accent);
    this.accentMat.emissive.set(config.accent);
    this.flameMat.color.set(config.accent);
    this.overdriveShellMat.uniforms.uSecondary.value.set(config.accent);

    if (config.finish === 'metallic') {
      this.primaryMat.metalness = 0.85;
      this.primaryMat.roughness = 0.18;
      this.primaryMat.clearcoat = 0.65;
    } else if (config.finish === 'gloss') {
      this.primaryMat.metalness = 0.25;
      this.primaryMat.roughness = 0.16;
      this.primaryMat.clearcoat = 1.0;
    } else {
      this.primaryMat.metalness = 0.08;
      this.primaryMat.roughness = 0.64;
      this.primaryMat.clearcoat = 0.12;
    }

    (Object.keys(this.visorMeshes) as CustomRigConfig['visorStyle'][]).forEach((key) => {
      this.visorMeshes[key].visible = key === config.visorStyle;
    });
    (Object.keys(this.backRigs) as CustomRigConfig['backRig'][]).forEach((key) => {
      this.backRigs[key].visible = key === config.backRig;
    });
  }

  public animate(params: {
    pose: RunnerPose;
    time: number;
    dt: number;
    bankAngle: number;  // + = banking left (left wing dips DOWN)
    pitchAngle: number; // + = climbing nose UP, - = diving nose DOWN
    tetherSide: -1 | 1;
    flipAngle: number;
    powerupSpin: number;
    boostRatio: number;
    overdriveActive: boolean;
    overdriveRatio: number;
    hasShield: boolean;
    hyperBoostActive?: boolean;
    hyperSpinAngle?: number;
    hangarMode?: boolean;
  }): void {
    const {
      pose,
      time,
      dt,
      bankAngle,
      pitchAngle,
      tetherSide,
      flipAngle,
      powerupSpin,
      boostRatio,
      overdriveActive,
      overdriveRatio,
      hasShield,
      hyperBoostActive,
      hyperSpinAngle,
      hangarMode,
    } = params;

    this.overdriveGroup.visible = overdriveActive;
    if (overdriveActive) {
      this.overdriveShellMat.uniforms.uTime.value = time;
      this.overdriveShellMat.uniforms.uAlpha.value = Math.min(0.88, overdriveRatio * 2.5 + 0.25);
      this.overdriveRingA.rotation.set(time * 2.8, time * 1.9, 0.5);
      this.overdriveRingB.rotation.set(-time * 2.4, 0.8, time * 3.1);
      this.overdriveMotes.rotation.y = time * 4.2;
      this.overdriveMotes.rotation.z = Math.sin(time * 2.6) * 0.35;
    }

    this.shieldGroup.visible = hasShield;
    if (hasShield) {
      this.shieldShellMat.uniforms.uTime.value = time;
      this.shieldGroup.rotation.y = time * 0.38;
      this.shieldRingA.rotation.z = time * 0.72;
      this.shieldRingB.rotation.z = -time * 1.05;
      this.shieldStars.rotation.y = -time * 0.65;
      this.shieldStars.rotation.z = Math.sin(time * 0.7) * 0.2;
    }

    this.machConeMesh.visible = Boolean(hyperBoostActive);
    if (hyperBoostActive) {
      this.machConeMat.uniforms.uTime.value = time;
      this.machConeMat.uniforms.uOpacity.value = 0.62;
    }

    if (this.pulseWaveProgress < 1) {
      this.pulseWaveProgress = Math.min(1, this.pulseWaveProgress + dt * 2.6);
      const s = 0.6 + this.pulseWaveProgress * 7.2;
      this.pulseWaveMesh.scale.set(s, s, s);
      this.pulseWaveMat.opacity = (1 - this.pulseWaveProgress) * 0.72;
      if (this.pulseWaveProgress >= 1) this.pulseWaveMesh.visible = false;
    }

    if (hangarMode) {
      this.headGroup.rotation.set(0, 0, 0);
      this.bodyPivot.rotation.set(0.06, 0, Math.sin(time * 1.4) * 0.03);
      this.bodyPivot.position.y = Math.sin(time * 2.2) * 0.12;
      this.leftArmPivot.rotation.set(-0.18, 0, 0.26);
      this.rightArmPivot.rotation.set(-0.18, 0, -0.26);
      this.leftForearmPivot.rotation.set(-0.35, 0, 0);
      this.rightForearmPivot.rotation.set(-0.35, 0, 0);
      this.leftLegPivot.rotation.set(0.16, 0, 0.08);
      this.rightLegPivot.rotation.set(-0.14, 0, -0.08);
      this.leftShinPivot.rotation.set(0.28, 0, 0);
      this.rightShinPivot.rotation.set(0.16, 0, 0);
      this.haloGroup.rotation.z = time * 1.1;
      this.setFlameScale(0.42 + Math.sin(time * 18) * 0.1);
      return;
    }

    this.bodyPivot.position.y = 0;
    // Slight head-up gaze so the helmet looks straight ahead along the canyon in Superman pose
    this.headGroup.rotation.set(0.32, 0, 0);

    if (pose === 'powerup') {
      this.headGroup.rotation.set(0.2, 0, 0);
      this.bodyPivot.rotation.set(-Math.PI * 0.5 + 0.15, powerupSpin, bankAngle * 0.35);
      this.leftArmPivot.rotation.set(-2.3, 0, 0.92);
      this.rightArmPivot.rotation.set(-2.3, 0, -0.92);
      this.leftForearmPivot.rotation.set(-0.14, 0, 0);
      this.rightForearmPivot.rotation.set(-0.14, 0, 0);
      this.leftLegPivot.rotation.set(0.08, 0, 0.16);
      this.rightLegPivot.rotation.set(0.08, 0, -0.16);
      this.leftShinPivot.rotation.set(0.14, 0, 0);
      this.rightShinPivot.rotation.set(0.14, 0, 0);
    } else if (pose === 'flip') {
      this.bodyPivot.rotation.set(-Math.PI * 0.5 - flipAngle, 0, bankAngle * 0.5);
      this.leftArmPivot.rotation.set(-2.7, 0, 0.2);
      this.rightArmPivot.rotation.set(-2.7, 0, -0.2);
      this.leftForearmPivot.rotation.set(-0.28, 0, 0);
      this.rightForearmPivot.rotation.set(-0.28, 0, 0);
      this.leftLegPivot.rotation.set(-0.4, 0, 0.05);
      this.rightLegPivot.rotation.set(-0.4, 0, -0.05);
      this.leftShinPivot.rotation.set(0.75, 0, 0);
      this.rightShinPivot.rotation.set(0.75, 0, 0);
    } else if (pose === 'dive') {
      // Head-on Superman power dive angled smoothly downward
      this.bodyPivot.rotation.set(-Math.PI * 0.5 + pitchAngle * 0.5, 0, bankAngle * 0.85);
      this.leftArmPivot.rotation.set(-3.06, 0, 0.06);
      this.rightArmPivot.rotation.set(-3.06, 0, -0.06);
      this.leftForearmPivot.rotation.set(-0.03, 0, 0);
      this.rightForearmPivot.rotation.set(-0.03, 0, 0);
      this.leftLegPivot.rotation.set(0.04, 0, 0.02);
      this.rightLegPivot.rotation.set(0.04, 0, -0.02);
      this.leftShinPivot.rotation.set(0.05, 0, 0);
      this.rightShinPivot.rotation.set(0.05, 0, 0);
    } else if (pose === 'climb') {
      // Head-on Superman upward flight with arms reaching straight ahead
      this.bodyPivot.rotation.set(-Math.PI * 0.5 + pitchAngle * 0.56, 0, bankAngle * 0.92);
      this.leftArmPivot.rotation.set(-2.98, 0, 0.12);
      this.rightArmPivot.rotation.set(-2.98, 0, -0.12);
      this.leftForearmPivot.rotation.set(-0.05, 0, 0);
      this.rightForearmPivot.rotation.set(-0.05, 0, 0);
      this.leftLegPivot.rotation.set(0.05, 0, 0.04);
      this.rightLegPivot.rotation.set(0.03, 0, -0.04);
      this.leftShinPivot.rotation.set(0.06, 0, 0);
      this.rightShinPivot.rotation.set(0.05, 0, 0);
    } else if (pose === 'tether') {
      this.bodyPivot.rotation.set(-Math.PI * 0.5 + pitchAngle * 0.48, 0, bankAngle * 0.9);
      if (tetherSide === 1) {
        this.rightArmPivot.rotation.set(-2.72, 0, -0.35);
        this.rightForearmPivot.rotation.set(-0.08, 0, 0);
        this.leftArmPivot.rotation.set(-2.98, 0, 0.12);
        this.leftForearmPivot.rotation.set(-0.05, 0, 0);
      } else {
        this.leftArmPivot.rotation.set(-2.72, 0, 0.35);
        this.leftForearmPivot.rotation.set(-0.08, 0, 0);
        this.rightArmPivot.rotation.set(-2.98, 0, -0.12);
        this.rightForearmPivot.rotation.set(-0.05, 0, 0);
      }
      this.leftLegPivot.rotation.set(0.06, 0, 0.05);
      this.rightLegPivot.rotation.set(0.02, 0, -0.04);
      this.leftShinPivot.rotation.set(0.1, 0, 0);
      this.rightShinPivot.rotation.set(0.08, 0, 0);
    } else if (pose === 'hyper') {
      // Supersonic head-on Superman corkscrew spear flight!
      this.bodyPivot.rotation.set(-Math.PI * 0.5 + pitchAngle * 0.28, 0, bankAngle * 0.6 + (hyperSpinAngle ?? 0));
      this.leftArmPivot.rotation.set(-3.1, 0, 0.03);
      this.rightArmPivot.rotation.set(-3.1, 0, -0.03);
      this.leftForearmPivot.rotation.set(-0.02, 0, 0);
      this.rightForearmPivot.rotation.set(-0.02, 0, 0);
      this.leftLegPivot.rotation.set(0.02, 0, 0.01);
      this.rightLegPivot.rotation.set(0.02, 0, -0.01);
      this.leftShinPivot.rotation.set(0.02, 0, 0);
      this.rightShinPivot.rotation.set(0.02, 0, 0);
    } else if (pose === 'surge' || pose === 'strike') {
      this.bodyPivot.rotation.set(-Math.PI * 0.5 + pitchAngle * 0.32, 0, bankAngle * 0.58);
      this.leftArmPivot.rotation.set(-3.06, 0, 0.06);
      this.rightArmPivot.rotation.set(-3.06, 0, -0.06);
      this.leftForearmPivot.rotation.set(-0.03, 0, 0);
      this.rightForearmPivot.rotation.set(-0.03, 0, 0);
      this.leftLegPivot.rotation.set(0.04, 0, 0.02);
      this.rightLegPivot.rotation.set(0.04, 0, -0.02);
      this.leftShinPivot.rotation.set(0.06, 0, 0);
      this.rightShinPivot.rotation.set(0.06, 0, 0);
    } else {
      // Classic flat head-on Superman straight flight (one slightly poised lead fist / sleek symmetry!)
      this.bodyPivot.rotation.set(-Math.PI * 0.5 + pitchAngle * 0.52, 0, bankAngle);
      const subtleArm = Math.sin(time * 2.4) * 0.025;
      this.leftArmPivot.rotation.set(-3.02 + subtleArm, 0, 0.1 + bankAngle * 0.06);
      this.rightArmPivot.rotation.set(-3.02 - subtleArm, 0, -0.1 + bankAngle * 0.06);
      this.leftForearmPivot.rotation.set(-0.04, 0, 0);
      this.rightForearmPivot.rotation.set(-0.04, 0, 0);
      this.leftLegPivot.rotation.set(0.04, 0, 0.03);
      this.rightLegPivot.rotation.set(0.02, 0, -0.03);
      this.leftShinPivot.rotation.set(0.05, 0, 0);
      this.rightShinPivot.rotation.set(0.04, 0, 0);
    }

    this.haloGroup.rotation.z = time * (overdriveActive ? 6.5 : pose === 'surge' || pose === 'strike' ? 5.2 : 2.1);
    for (let i = 0; i < this.ribbonMeshes.length; i++) {
      const m = this.ribbonMeshes[i];
      m.rotation.z = Math.sin(time * 16 + i * 1.4) * 0.18 - bankAngle * 0.45;
      m.rotation.x = Math.PI * (pose === 'dive' ? 0.55 : 0.42) + Math.sin(time * 12 + i) * 0.12;
    }

    const flameAmt = Math.max(
      pose === 'hyper' ? 2.15 : 0,
      overdriveActive ? 1.65 : 0,
      pose === 'surge' || pose === 'strike' || pose === 'climb' ? 1.4 : 0,
      pose === 'dive' ? 1.1 : 0,
      boostRatio * 1.25,
      0.34 + Math.sin(time * 28) * 0.08
    );
    this.setFlameScale(flameAmt);
  }

  private setFlameScale(s: number): void {
    const clamped = Math.max(0.05, Math.min(2.4, s));
    for (const f of this.bootFlames) {
      f.scale.set(0.85 + clamped * 0.25, clamped, 0.85 + clamped * 0.25);
      f.visible = clamped > 0.12;
    }
    for (const f of this.jetFlames) {
      f.scale.set(0.9 + clamped * 0.25, 0.65 + clamped * 0.88, 0.9 + clamped * 0.25);
    }
    for (const f of this.spineFlames) {
      f.scale.set(1, 0.45 + clamped * 0.75, 1);
    }
  }

  public dispose(): void {
    this.primaryMat.dispose();
    this.secondaryMat.dispose();
    this.titaniumMat.dispose();
    this.accentMat.dispose();
    this.glassVisorMat.dispose();
    this.flameMat.dispose();
    this.overdriveShellMat.dispose();
    this.shieldShellMat.dispose();
    this.shieldStarGeo.dispose();
    this.shieldStarMat.dispose();
    this.machConeMat.dispose();
    this.pulseWaveMat.dispose();
  }
}
