import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from 'three/addons/objects/Sky.js';
import {
  TRACK_LENGTH_METERS,
  TRACK_WIDTH_METERS,
} from '../game/constants';
import type { RaceEvent, RaceSimulation, RunnerState } from '../game/raceEngine';
import { formatFinishTime, stepRace } from '../game/raceEngine';
import { createRunnerRig, disposeRunnerRig, updateRunnerRig, type RunnerRig } from './runnerMesh';
import {
  createContactShadowTexture,
  createDistanceSignTexture,
  createFinishBannerTexture,
  createFinishLineGroundTexture,
  createGrassTexture,
  createTrackAlbedoTexture,
  createTrackBumpTexture,
  drawPodiumBackdropCanvas,
  drawPodiumPlaqueCanvas,
  type PodiumWinnerSummary,
} from './textures';

export type GamePhase = 'title' | 'countdown' | 'playing' | 'gameover';

export interface HudSnapshot {
  elapsedTime: number;
  top10: RunnerState[];
  allRunners: RunnerState[];
  leaderDistance: number;
  finishedCount: number;
  firstFinished: boolean;
  finalSpurtActive: boolean;
  allFinished: boolean;
  focusedRunner: RunnerState | null;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

const PARTICLE_POOL_SIZE = 420;

// Reusable scratch math objects (zero GC in render loop)
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3(0, 1.5, -10);
const _dummyMatrix = new THREE.Matrix4();
const _dummyPos = new THREE.Vector3();
const _dummyScale = new THREE.Vector3();
const _dummyQuat = new THREE.Quaternion();

export class MarathonStage {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private isSoftwareGl: boolean;

  private sim: RaceSimulation;
  private phase: GamePhase = 'title';
  private speedMultiplier = 1;
  private focusedRunnerId: number | null = null;
  private runnerRigs: Map<number, RunnerRig> = new Map();
  private runnersGroup: THREE.Group;

  private shadowTexture: THREE.CanvasTexture;
  private sceneDisposables: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
    textures: THREE.Texture[];
  } = { geometries: [], materials: [], textures: [] };

  // Pooled particle system
  private particleMesh: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;
  private fireworkTimer = 0;

  // Dynamic stadium flags for gentle wind wave
  private flagMeshes: THREE.InstancedMesh | null = null;
  private flagPositions: { x: number; y: number; z: number; phase: number }[] = [];

  // Animated grandstand spectators
  private spectatorMesh: THREE.InstancedMesh | null = null;
  private spectatorSpecs: { x: number; y: number; z: number; baseScaleY: number; phase: number }[] = [];
  private cheerBoostTimer = 0;

  // Large cheering crowd surrounding the victory podium (left, right, rear, front flanks)
  private podiumCrowdBodyMesh: THREE.InstancedMesh | null = null;
  private podiumCrowdHeadMesh: THREE.InstancedMesh | null = null;
  private podiumCrowdSpecs: {
    x: number;
    y: number;
    z: number;
    rotY: number;
    scale: number;
    phase: number;
  }[] = [];

  // Dynamic 3D podium rank plaques & backdrop board
  private podiumPlaques: {
    rank: 1 | 2 | 3;
    canvas: HTMLCanvasElement;
    texture: THREE.CanvasTexture;
  }[] = [];
  private podiumBackdropCanvas: HTMLCanvasElement | null = null;
  private podiumBackdropTexture: THREE.CanvasTexture | null = null;
  private podiumUpdatedForFinish = false;

  private frameId = 0;
  private disposed = false;
  private lastTickMs = 0;
  private simTimeAccum = 0;
  private lastHudPushMs = 0;
  private animTimeSec = 0;

  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onRaceEvents: (events: RaceEvent[], sim: RaceSimulation) => void;
  private onContextLost?: () => void;

  constructor(
    container: HTMLElement,
    initialSim: RaceSimulation,
    callbacks: {
      onHudUpdate: (snapshot: HudSnapshot) => void;
      onRaceEvents: (events: RaceEvent[], sim: RaceSimulation) => void;
      onContextLost?: () => void;
    },
  ) {
    this.container = container;
    this.sim = initialSim;
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onRaceEvents = callbacks.onRaceEvents;
    this.onContextLost = callbacks.onContextLost;

    // Detect software WebGL (SwiftShader / llvmpipe / WARP)
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: this.isSoftwareGl,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    container.appendChild(this.renderer.domElement);

    // Scene, Sky & Fog
    this.scene = new THREE.Scene();
    const horizonColor = new THREE.Color('#c8dff2');
    this.scene.background = horizonColor;
    this.scene.fog = new THREE.FogExp2('#c8dff2', 0.0042);

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.25, 2600);
    this.camera.position.set(11, 5.2, 11);
    _camCurrentLook.set(0, 1.2, -6);
    this.camera.lookAt(_camCurrentLook);

    // Procedural Studio Environment Reflection (mandatory for PBR highlights)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Procedural Atmospheric Sky Dome
    const sky = new Sky();
    sky.scale.setScalar(1800);
    const skyUniforms = sky.material.uniforms;
    skyUniforms['turbidity'].value = 3.2;
    skyUniforms['rayleigh'].value = 1.25;
    skyUniforms['mieCoefficient'].value = 0.004;
    skyUniforms['mieDirectionalG'].value = 0.82;
    const sunVec = new THREE.Vector3();
    sunVec.setFromSphericalCoords(1, THREE.MathUtils.degToRad(68), THREE.MathUtils.degToRad(142));
    skyUniforms['sunPosition'].value.copy(sunVec);
    this.scene.add(sky);

    // Warm/Cool Lighting Rig
    const hemiLight = new THREE.HemisphereLight('#bfe2ff', '#4b6b3c', 0.82);
    this.scene.add(hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff1d6', 2.05);
    this.sunLight.position.set(28, 42, 24);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 140;
    const d = 28;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rimLight = new THREE.DirectionalLight('#bae6fd', 0.55);
    rimLight.position.set(-25, 18, -35);
    this.scene.add(rimLight);

    // Build Stadium World & Props
    this.shadowTexture = createContactShadowTexture();
    this.sceneDisposables.textures.push(this.shadowTexture);
    this.buildStadiumWorld();
    this.buildPodium();

    // Pooled InstancedMesh Particle System (boost trails, spurt sweat/aura, finish fireworks)
    const particleGeo = new THREE.SphereGeometry(0.11, 6, 6);
    const particleMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.sceneDisposables.geometries.push(particleGeo);
    this.sceneDisposables.materials.push(particleMat);

    this.particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, PARTICLE_POOL_SIZE);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        scale: 0,
        color: new THREE.Color('#facc15'),
      });
      _dummyMatrix.makeTranslation(0, -100, 0);
      this.particleMesh.setMatrixAt(i, _dummyMatrix);
      this.particleMesh.setColorAt(i, this.particles[i].color);
    }
    this.scene.add(this.particleMesh);

    // Runners group
    this.runnersGroup = new THREE.Group();
    this.scene.add(this.runnersGroup);
    this.syncRunnerRigs(this.sim.runners);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    this.lastTickMs = performance.now();
    this.pushHudSnapshot(true);
    // Render first frame immediately via rAF before entering afterDraw pacing
    this.frameId = requestAnimationFrame(() => this.tick());
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.onContextLost?.();
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private buildStadiumWorld(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Extended stadium grass terrain (never boxed in an empty void)
    const grassTex = createGrassTexture(maxAniso);
    this.sceneDisposables.textures.push(grassTex);
    const grassGeo = new THREE.PlaneGeometry(480, 1300);
    const grassMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      color: '#ffffff',
      roughness: 0.92,
      metalness: 0.0,
    });
    this.sceneDisposables.geometries.push(grassGeo);
    this.sceneDisposables.materials.push(grassMat);
    const grassMesh = new THREE.Mesh(grassGeo, grassMat);
    grassMesh.rotation.x = -Math.PI / 2;
    grassMesh.position.set(0, -0.04, -460);
    grassMesh.receiveShadow = !this.isSoftwareGl;
    this.scene.add(grassMesh);

    // Rolling distant green hills framing the outdoor horizon
    const hillGeo = new THREE.ConeGeometry(90, 26, 7);
    const hillMat = new THREE.MeshStandardMaterial({ color: '#3b6e47', roughness: 0.95 });
    this.sceneDisposables.geometries.push(hillGeo);
    this.sceneDisposables.materials.push(hillMat);
    const hillInst = new THREE.InstancedMesh(hillGeo, hillMat, 28);
    for (let i = 0; i < 28; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = 80 - i * 42;
      const x = side * (135 + ((i * 37) % 45));
      const s = 0.8 + ((i * 19) % 10) * 0.08;
      _dummyPos.set(x, -2, z);
      _dummyScale.set(s * 1.4, s, s * 1.4);
      _dummyQuat.setFromAxisAngle(_dummyPos.set(0, 1, 0), i * 0.8);
      _dummyPos.set(x, -2, z);
      _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
      hillInst.setMatrixAt(i, _dummyMatrix);
    }
    hillInst.computeBoundingSphere();
    this.scene.add(hillInst);

    // Main Marathon Urethane Track
    const trackTex = createTrackAlbedoTexture(maxAniso);
    const trackBump = createTrackBumpTexture(maxAniso);
    this.sceneDisposables.textures.push(trackTex, trackBump);

    const trackLen = TRACK_LENGTH_METERS + 80;
    const trackGeo = new THREE.PlaneGeometry(TRACK_WIDTH_METERS, trackLen);
    const trackMat = new THREE.MeshStandardMaterial({
      map: trackTex,
      bumpMap: trackBump,
      bumpScale: 0.02,
      color: '#ffffff',
      roughness: 0.72,
      metalness: 0.04,
    });
    this.sceneDisposables.geometries.push(trackGeo);
    this.sceneDisposables.materials.push(trackMat);

    const trackMesh = new THREE.Mesh(trackGeo, trackMat);
    trackMesh.rotation.x = -Math.PI / 2;
    trackMesh.position.set(0, 0, -(TRACK_LENGTH_METERS / 2 - 15));
    trackMesh.receiveShadow = !this.isSoftwareGl;
    this.scene.add(trackMesh);

    // Starting Line Strip (y = 0.02 to prevent Z-fighting)
    const startLineGeo = new THREE.PlaneGeometry(TRACK_WIDTH_METERS, 0.8);
    const startLineMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 });
    this.sceneDisposables.geometries.push(startLineGeo);
    this.sceneDisposables.materials.push(startLineMat);
    const startLine = new THREE.Mesh(startLineGeo, startLineMat);
    startLine.rotation.x = -Math.PI / 2;
    startLine.position.set(0, 0.02, 0.3);
    this.scene.add(startLine);

    // Starting Arch Gate (composite multi-part landmark visible at spawn!)
    this.buildStartGate();

    // Checkered Finish Line Strip at z = -900
    const finishGroundTex = createFinishLineGroundTexture(maxAniso);
    this.sceneDisposables.textures.push(finishGroundTex);
    const finishStripGeo = new THREE.PlaneGeometry(TRACK_WIDTH_METERS, 2.2);
    const finishStripMat = new THREE.MeshStandardMaterial({
      map: finishGroundTex,
      color: '#ffffff',
      roughness: 0.65,
    });
    this.sceneDisposables.geometries.push(finishStripGeo);
    this.sceneDisposables.materials.push(finishStripMat);
    const finishStrip = new THREE.Mesh(finishStripGeo, finishStripMat);
    finishStrip.rotation.x = -Math.PI / 2;
    finishStrip.position.set(0, 0.025, -TRACK_LENGTH_METERS);
    this.scene.add(finishStrip);

    // Finish Banner Truss Arch
    this.buildFinishArch(maxAniso);

    // 100m Distance Marker Signs (100m .. 800m)
    const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 3.6, 8);
    const postMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.35, metalness: 0.7 });
    const signBoardGeo = new THREE.BoxGeometry(2.6, 1.3, 0.16);
    this.sceneDisposables.geometries.push(postGeo, signBoardGeo);
    this.sceneDisposables.materials.push(postMat);

    for (let m = 100; m < TRACK_LENGTH_METERS; m += 100) {
      const signTex = createDistanceSignTexture(m, maxAniso);
      this.sceneDisposables.textures.push(signTex);
      const boardMat = new THREE.MeshStandardMaterial({
        map: signTex,
        color: '#ffffff',
        roughness: 0.4,
        metalness: 0.1,
      });
      this.sceneDisposables.materials.push(boardMat);

      for (const side of [-1, 1]) {
        const signGroup = new THREE.Group();
        signGroup.position.set(side * (TRACK_WIDTH_METERS / 2 + 2.2), 0, -m);

        const post = new THREE.Mesh(postGeo, postMat);
        post.position.y = 1.8;
        signGroup.add(post);

        const board = new THREE.Mesh(signBoardGeo, boardMat);
        board.position.y = 3.2;
        board.rotation.y = side * -0.22;
        signGroup.add(board);

        this.scene.add(signGroup);
      }
    }

    // Trackside Safety Fences (InstancedMesh)
    const fenceCount = Math.floor(trackLen / 6) * 2;
    const fencePostGeo = new THREE.BoxGeometry(0.14, 1.05, 0.14);
    const fencePostMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.45, metalness: 0.5 });
    const railGeo = new THREE.BoxGeometry(0.1, 0.12, trackLen);
    const railMat = new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.4, metalness: 0.35 });
    this.sceneDisposables.geometries.push(fencePostGeo, railGeo);
    this.sceneDisposables.materials.push(fencePostMat, railMat);

    const fencePosts = new THREE.InstancedMesh(fencePostGeo, fencePostMat, fenceCount);
    let fIdx = 0;
    for (let z = 18; z >= -TRACK_LENGTH_METERS - 55; z -= 6) {
      for (const side of [-1, 1]) {
        if (fIdx < fenceCount) {
          _dummyPos.set(side * (TRACK_WIDTH_METERS / 2 + 0.75), 0.525, z);
          _dummyScale.set(1, 1, 1);
          _dummyQuat.identity();
          _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
          fencePosts.setMatrixAt(fIdx++, _dummyMatrix);
        }
      }
    }
    fencePosts.computeBoundingSphere();
    this.scene.add(fencePosts);

    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(side * (TRACK_WIDTH_METERS / 2 + 0.75), 0.92, -(TRACK_LENGTH_METERS / 2 - 15));
      this.scene.add(rail);
    }

    // Roadside Trees (InstancedMesh trunks + 2-tier canopies with scale & tint variation)
    const treeCount = 130;
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.36, 3.2, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4226', roughness: 0.9 });
    const crownGeo = new THREE.ConeGeometry(2.1, 4.6, 8);
    const crownMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 });
    this.sceneDisposables.geometries.push(trunkGeo, crownGeo);
    this.sceneDisposables.materials.push(trunkMat, crownMat);

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
    const treeColors = [new THREE.Color('#2d7a47'), new THREE.Color('#3c8c4e'), new THREE.Color('#25693d')];

    for (let i = 0; i < treeCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = 12 - i * 7.6;
      const x = side * (TRACK_WIDTH_METERS / 2 + 12 + ((i * 13) % 14));
      const scale = 0.85 + ((i * 7) % 10) * 0.032;

      _dummyQuat.setFromAxisAngle(_dummyPos.set(0, 1, 0), i * 1.1);
      _dummyPos.set(x, 1.6 * scale, z);
      _dummyScale.set(scale, scale, scale);
      _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
      trunks.setMatrixAt(i, _dummyMatrix);

      _dummyPos.set(x, 4.4 * scale, z);
      _dummyScale.set(scale, scale, scale);
      _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
      crowns.setMatrixAt(i, _dummyMatrix);
      crowns.setColorAt(i, treeColors[i % treeColors.length]);
    }
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    this.scene.add(trunks, crowns);

    // Fluttering Cheer Flags along track fences
    const flagCount = 96;
    const poleGeo = new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.3, metalness: 0.8 });
    const flagGeo = new THREE.ConeGeometry(0.55, 1.3, 4);
    flagGeo.rotateZ(-Math.PI / 2);
    const flagMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.65 });
    this.sceneDisposables.geometries.push(poleGeo, flagGeo);
    this.sceneDisposables.materials.push(poleMat, flagMat);

    const poles = new THREE.InstancedMesh(poleGeo, poleMat, flagCount);
    this.flagMeshes = new THREE.InstancedMesh(flagGeo, flagMat, flagCount);
    this.flagMeshes.frustumCulled = false;
    const flagPalette = [
      new THREE.Color('#ef4444'),
      new THREE.Color('#3b82f6'),
      new THREE.Color('#facc15'),
      new THREE.Color('#10b981'),
      new THREE.Color('#f97316'),
    ];

    for (let i = 0; i < flagCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = -i * 9.8;
      const x = side * (TRACK_WIDTH_METERS / 2 + 1.1);
      _dummyQuat.identity();
      _dummyPos.set(x, 1.6, z);
      _dummyScale.set(1, 1, 1);
      _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
      poles.setMatrixAt(i, _dummyMatrix);

      this.flagPositions.push({ x: x + side * 0.55, y: 2.85, z, phase: i * 0.7 });
      this.flagMeshes.setColorAt(i, flagPalette[i % flagPalette.length]);
    }
    poles.computeBoundingSphere();
    this.scene.add(poles, this.flagMeshes);

    // Stadium Grandstands with Instanced Spectators (Start, Mid, Finish zones)
    this.buildGrandstands();
  }

  private buildStartGate(): void {
    const gate = new THREE.Group();
    const pillarGeo = new THREE.BoxGeometry(0.9, 7.2, 0.9);
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.7 });
    const beamGeo = new THREE.BoxGeometry(TRACK_WIDTH_METERS + 3.2, 1.35, 1.0);
    const beamMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.3, metalness: 0.4 });
    this.sceneDisposables.geometries.push(pillarGeo, beamGeo);
    this.sceneDisposables.materials.push(pillarMat, beamMat);

    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(pillarGeo, pillarMat);
      p.position.set(side * (TRACK_WIDTH_METERS / 2 + 1.2), 3.6, 0.5);
      gate.add(p);
    }
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, 6.85, 0.5);
    gate.add(beam);

    // START banner canvas
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 160;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 1024, 160);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, 1024, 12);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 148, 1024, 12);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 72px "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('세비앙배 행운의 마라톤', 512, 82);

    const startTex = new THREE.CanvasTexture(canvas);
    startTex.colorSpace = THREE.SRGBColorSpace;
    this.sceneDisposables.textures.push(startTex);

    const signGeo = new THREE.PlaneGeometry(17.5, 1.25);
    const signMat = new THREE.MeshStandardMaterial({ map: startTex, roughness: 0.4 });
    this.sceneDisposables.geometries.push(signGeo);
    this.sceneDisposables.materials.push(signMat);

    const signFront = new THREE.Mesh(signGeo, signMat);
    signFront.position.set(0, 6.85, 1.02);
    const signBack = new THREE.Mesh(signGeo, signMat);
    signBack.position.set(0, 6.85, -0.02);
    signBack.rotation.y = Math.PI;
    gate.add(signFront, signBack);

    this.scene.add(gate);
  }

  private buildFinishArch(maxAniso: number): void {
    const arch = new THREE.Group();
    arch.position.set(0, 0, -TRACK_LENGTH_METERS);

    const pillarGeo = new THREE.BoxGeometry(1.2, 8.2, 1.2);
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.25, metalness: 0.75 });
    const baseGeo = new THREE.BoxGeometry(2.0, 0.7, 2.0);
    const baseMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.6, metalness: 0.4 });
    const trussGeo = new THREE.BoxGeometry(TRACK_WIDTH_METERS + 3.8, 2.2, 1.4);
    const trussMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.35, metalness: 0.7 });

    const bannerTex = createFinishBannerTexture(maxAniso);
    const bannerGeo = new THREE.PlaneGeometry(TRACK_WIDTH_METERS + 2.2, 2.1);
    const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.4 });

    this.sceneDisposables.geometries.push(pillarGeo, baseGeo, trussGeo, bannerGeo);
    this.sceneDisposables.materials.push(pillarMat, baseMat, trussMat, bannerMat);
    this.sceneDisposables.textures.push(bannerTex);

    for (const side of [-1, 1]) {
      const x = side * (TRACK_WIDTH_METERS / 2 + 1.4);
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.set(x, 0.35, 0);
      arch.add(base);

      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(x, 4.1, 0);
      arch.add(pillar);
    }

    const truss = new THREE.Mesh(trussGeo, trussMat);
    truss.position.set(0, 7.8, 0);
    arch.add(truss);

    const bannerFront = new THREE.Mesh(bannerGeo, bannerMat);
    bannerFront.position.set(0, 7.8, 0.72);
    const bannerBack = new THREE.Mesh(bannerGeo, bannerMat);
    bannerBack.position.set(0, 7.8, -0.72);
    bannerBack.rotation.y = Math.PI;
    arch.add(bannerFront, bannerBack);

    this.scene.add(arch);
  }

  private buildGrandstands(): void {
    const zones = [10, -45, -450, -860, -900, -924];
    const stepGeo = new THREE.BoxGeometry(8, 0.7, 36);
    const stepMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85, metalness: 0.1 });
    const roofGeo = new THREE.BoxGeometry(9.5, 0.4, 38);
    const roofMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.4, metalness: 0.6 });
    const specGeo = new THREE.BoxGeometry(0.45, 0.9, 0.45);
    const specMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7 });

    this.sceneDisposables.geometries.push(stepGeo, roofGeo, specGeo);
    this.sceneDisposables.materials.push(stepMat, roofMat, specMat);

    // Count total spectators across zones
    const totalSpecs = zones.length * 2 * 3 * 24;
    const specInst = new THREE.InstancedMesh(specGeo, specMat, totalSpecs);
    specInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    specInst.frustumCulled = false;

    const specColors = [
      new THREE.Color('#ef4444'),
      new THREE.Color('#3b82f6'),
      new THREE.Color('#facc15'),
      new THREE.Color('#f8fafc'),
      new THREE.Color('#10b981'),
      new THREE.Color('#f97316'),
    ];
    let sIdx = 0;

    zones.forEach((zCenter) => {
      for (const side of [-1, 1]) {
        const baseX = side * (TRACK_WIDTH_METERS / 2 + 7.5);
        for (let tier = 0; tier < 3; tier++) {
          const tierMesh = new THREE.Mesh(stepGeo, stepMat);
          tierMesh.position.set(baseX + side * tier * 1.8, 0.6 + tier * 0.95, zCenter);
          this.scene.add(tierMesh);

          for (let row = 0; row < 24; row++) {
            if (sIdx < totalSpecs) {
              const sz = zCenter - 16 + row * 1.4 + (row % 2) * 0.2;
              const sx = baseX + side * (tier * 1.8 - 1.2);
              const sy = 1.4 + tier * 0.95;
              const baseScaleY = 0.85 + ((sIdx * 3) % 5) * 0.08;
              _dummyQuat.identity();
              _dummyPos.set(sx, sy, sz);
              _dummyScale.set(1, baseScaleY, 1);
              _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
              specInst.setMatrixAt(sIdx, _dummyMatrix);
              specInst.setColorAt(sIdx, specColors[(sIdx * 7) % specColors.length]);
              this.spectatorSpecs.push({
                x: sx,
                y: sy,
                z: sz,
                baseScaleY,
                phase: sIdx * 0.43,
              });
              sIdx++;
            }
          }
        }

        const roof = new THREE.Mesh(roofGeo, roofMat);
        roof.position.set(baseX + side * 2.2, 5.4, zCenter);
        roof.rotation.z = side * -0.15;
        this.scene.add(roof);
      }
    });

    specInst.computeBoundingSphere();
    this.spectatorMesh = specInst;
    this.scene.add(specInst);
  }

  private buildPodium(): void {
    const podiumGroup = new THREE.Group();
    podiumGroup.position.set(0, 0, -TRACK_LENGTH_METERS - 24);

    const stageBaseGeo = new THREE.BoxGeometry(12, 0.35, 5.8);
    const stageBaseMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.5, metalness: 0.5 });
    this.sceneDisposables.geometries.push(stageBaseGeo);
    this.sceneDisposables.materials.push(stageBaseMat);
    const stageBase = new THREE.Mesh(stageBaseGeo, stageBaseMat);
    stageBase.position.y = 0.175;
    podiumGroup.add(stageBase);

    // Podium Backdrop Board behind Top 3 champions
    const backPillarGeo = new THREE.BoxGeometry(0.45, 5.6, 0.45);
    const backPillarMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.7 });
    const backFrameGeo = new THREE.BoxGeometry(10.6, 4.1, 0.32);
    const backFrameMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4, metalness: 0.6 });
    this.sceneDisposables.geometries.push(backPillarGeo, backFrameGeo);
    this.sceneDisposables.materials.push(backPillarMat, backFrameMat);

    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(backPillarGeo, backPillarMat);
      p.position.set(side * 5.2, 3.3, -2.35);
      podiumGroup.add(p);
    }

    const backFrame = new THREE.Mesh(backFrameGeo, backFrameMat);
    backFrame.position.set(0, 4.75, -2.35);
    podiumGroup.add(backFrame);

    const bdCanvas = document.createElement('canvas');
    bdCanvas.width = 1024;
    bdCanvas.height = 384;
    drawPodiumBackdropCanvas(bdCanvas, []);
    const bdTex = new THREE.CanvasTexture(bdCanvas);
    bdTex.colorSpace = THREE.SRGBColorSpace;
    const bdGeo = new THREE.PlaneGeometry(10.2, 3.82);
    const bdMat = new THREE.MeshStandardMaterial({ map: bdTex, roughness: 0.38 });
    this.sceneDisposables.geometries.push(bdGeo);
    this.sceneDisposables.materials.push(bdMat);
    this.sceneDisposables.textures.push(bdTex);
    this.podiumBackdropCanvas = bdCanvas;
    this.podiumBackdropTexture = bdTex;

    const bdMesh = new THREE.Mesh(bdGeo, bdMat);
    bdMesh.position.set(0, 4.75, -2.18);
    podiumGroup.add(bdMesh);

    const blocks: { rank: 1 | 2 | 3; x: number; h: number; color: string; trim: string }[] = [
      { rank: 1, x: 0, h: 1.45, color: '#f59e0b', trim: '#fef08a' },
      { rank: 2, x: -2.9, h: 0.98, color: '#94a3b8', trim: '#f8fafc' },
      { rank: 3, x: 2.9, h: 0.68, color: '#b45309', trim: '#fdba74' },
    ];

    blocks.forEach((b) => {
      const geo = new THREE.BoxGeometry(2.6, b.h, 2.4);
      const mat = new THREE.MeshStandardMaterial({
        color: b.color,
        roughness: 0.28,
        metalness: 0.82,
      });
      const trimGeo = new THREE.BoxGeometry(2.72, 0.14, 2.52);
      const trimMat = new THREE.MeshStandardMaterial({
        color: b.trim,
        roughness: 0.22,
        metalness: 0.9,
      });
      this.sceneDisposables.geometries.push(geo, trimGeo);
      this.sceneDisposables.materials.push(mat, trimMat);

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(b.x, 0.35 + b.h / 2, 0);
      podiumGroup.add(mesh);

      const topTrim = new THREE.Mesh(trimGeo, trimMat);
      topTrim.position.set(b.x, 0.35 + b.h, 0);
      podiumGroup.add(topTrim);

      // Front plaque displaying rank, winner name & 0.001s finish time
      const plaqueCanvas = document.createElement('canvas');
      plaqueCanvas.width = 512;
      plaqueCanvas.height = 256;
      drawPodiumPlaqueCanvas(plaqueCanvas, b.rank);
      const plaqueTex = new THREE.CanvasTexture(plaqueCanvas);
      plaqueTex.colorSpace = THREE.SRGBColorSpace;
      const plaqueH = Math.min(1.15, b.h * 0.84);
      const plaqueW = plaqueH * 2.0;
      const plaqueGeo = new THREE.PlaneGeometry(plaqueW, plaqueH);
      const plaqueMat = new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.35 });
      this.sceneDisposables.geometries.push(plaqueGeo);
      this.sceneDisposables.materials.push(plaqueMat);
      this.sceneDisposables.textures.push(plaqueTex);
      this.podiumPlaques.push({ rank: b.rank, canvas: plaqueCanvas, texture: plaqueTex });

      const plaqueMesh = new THREE.Mesh(plaqueGeo, plaqueMat);
      plaqueMesh.position.set(b.x, 0.35 + b.h * 0.48, 1.215);
      podiumGroup.add(plaqueMesh);
    });

    this.scene.add(podiumGroup);
    this.buildPodiumCrowd();
  }

  private buildPodiumCrowd(): void {
    const podiumZ = -TRACK_LENGTH_METERS - 24;
    const spots: { x: number; y: number; z: number; rotY: number; scale: number; phase: number }[] = [];

    const addSpot = (x: number, y: number, z: number, seed: number) => {
      const rotY = Math.atan2(-x, podiumZ - z);
      const scale = 0.9 + ((seed * 17) % 10) * 0.025;
      spots.push({ x, y, z, rotY, scale, phase: seed * 0.41 });
    };

    let seed = 1;
    // Left wing crowd (-15.5m .. -6.5m)
    for (let xi = 0; xi < 7; xi++) {
      for (let zi = 0; zi < 18; zi++) {
        const jx = ((seed * 13) % 7) * 0.06 - 0.18;
        const jz = ((seed * 19) % 7) * 0.07 - 0.21;
        addSpot(-6.5 - xi * 1.12 + jx, 0, podiumZ + 10.5 - zi * 1.12 + jz, seed++);
      }
    }
    // Right wing crowd (+6.5m .. +15.5m)
    for (let xi = 0; xi < 7; xi++) {
      for (let zi = 0; zi < 18; zi++) {
        const jx = ((seed * 11) % 7) * 0.06 - 0.18;
        const jz = ((seed * 23) % 7) * 0.07 - 0.21;
        addSpot(6.5 + xi * 1.12 + jx, 0, podiumZ + 10.5 - zi * 1.12 + jz, seed++);
      }
    }
    // Rear tiered risers behind & flanking the backdrop board so rear cheering crowd is clearly visible
    for (let row = 0; row < 4; row++) {
      const yLift = 0.7 + row * 0.65;
      for (let col = -9; col <= 9; col++) {
        const jx = ((seed * 7) % 5) * 0.08 - 0.16;
        const jz = ((seed * 29) % 5) * 0.08 - 0.16;
        addSpot(col * 1.18 + jx, yLift, podiumZ - 3.9 - row * 1.15 + jz, seed++);
      }
    }
    // Front-left & front-right foreground crowd flanks leaving central camera corridor [-4.8, +4.8] clear
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 5; col++) {
        const jx = ((seed * 17) % 5) * 0.06 - 0.12;
        const jz = ((seed * 31) % 5) * 0.06 - 0.12;
        addSpot(-4.9 - col * 1.1 + jx, 0, podiumZ + 6.2 + row * 1.25 + jz, seed++);
        addSpot(4.9 + col * 1.1 - jx, 0, podiumZ + 6.2 + row * 1.25 + jz, seed++);
      }
    }

    const bodyGeo = new THREE.CylinderGeometry(0.21, 0.24, 0.94, 8);
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72 });
    const headGeo = new THREE.SphereGeometry(0.165, 8, 8);
    const headMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 });

    this.sceneDisposables.geometries.push(bodyGeo, headGeo);
    this.sceneDisposables.materials.push(bodyMat, headMat);

    const count = spots.length;
    const bodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
    const headInst = new THREE.InstancedMesh(headGeo, headMat, count);
    bodyInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    headInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    bodyInst.frustumCulled = false;
    headInst.frustumCulled = false;

    const shirtPalette = [
      new THREE.Color('#ef4444'),
      new THREE.Color('#2563eb'),
      new THREE.Color('#facc15'),
      new THREE.Color('#10b981'),
      new THREE.Color('#f97316'),
      new THREE.Color('#a855f7'),
      new THREE.Color('#06b6d4'),
      new THREE.Color('#f8fafc'),
    ];
    const skinPalette = [
      new THREE.Color('#f6d2b8'),
      new THREE.Color('#eac09e'),
      new THREE.Color('#d9a47c'),
      new THREE.Color('#c68b59'),
    ];

    for (let i = 0; i < count; i++) {
      const sp = spots[i];
      _dummyQuat.setFromAxisAngle(_dummyPos.set(0, 1, 0), sp.rotY);

      _dummyPos.set(sp.x, sp.y + 0.47 * sp.scale, sp.z);
      _dummyScale.set(sp.scale, sp.scale, sp.scale);
      _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
      bodyInst.setMatrixAt(i, _dummyMatrix);
      bodyInst.setColorAt(i, shirtPalette[(i * 5) % shirtPalette.length]);

      _dummyPos.set(sp.x, sp.y + 1.12 * sp.scale, sp.z);
      _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
      headInst.setMatrixAt(i, _dummyMatrix);
      headInst.setColorAt(i, skinPalette[(i * 3) % skinPalette.length]);
    }

    bodyInst.computeBoundingSphere();
    headInst.computeBoundingSphere();
    this.podiumCrowdSpecs = spots;
    this.podiumCrowdBodyMesh = bodyInst;
    this.podiumCrowdHeadMesh = headInst;
    this.scene.add(bodyInst, headInst);
  }

  private updatePodiumVisuals(runners: RunnerState[]): void {
    const sorted = [...runners].sort((a, b) => a.rank - b.rank).slice(0, 3);
    const summaries: PodiumWinnerSummary[] = [];

    for (const r of sorted) {
      if (r.rank === 1 || r.rank === 2 || r.rank === 3) {
        summaries.push({
          rank: r.rank,
          name: r.name,
          timeText: r.finishTime !== null ? formatFinishTime(r.finishTime) : '--:--.---',
        });
      }
    }

    for (const plaque of this.podiumPlaques) {
      const match = summaries.find((s) => s.rank === plaque.rank);
      drawPodiumPlaqueCanvas(plaque.canvas, plaque.rank, match?.name, match?.timeText);
      plaque.texture.needsUpdate = true;
    }

    if (this.podiumBackdropCanvas && this.podiumBackdropTexture) {
      drawPodiumBackdropCanvas(this.podiumBackdropCanvas, summaries);
      this.podiumBackdropTexture.needsUpdate = true;
    }
  }

  private syncRunnerRigs(runners: RunnerState[]): void {
    // Dispose previous rigs
    this.runnerRigs.forEach((rig) => {
      this.runnersGroup.remove(rig.root);
      disposeRunnerRig(rig);
    });
    this.runnerRigs.clear();

    const castShadow = !this.isSoftwareGl;
    runners.forEach((runner) => {
      const rig = createRunnerRig(runner, this.shadowTexture, castShadow);
      this.runnerRigs.set(runner.id, rig);
      this.runnersGroup.add(rig.root);
      updateRunnerRig(rig, runner, false, false, 0);
    });
  }

  public resetRace(newSim: RaceSimulation, autoPlay = false): void {
    this.sim = newSim;
    this.focusedRunnerId = null;
    this.speedMultiplier = 1;
    this.simTimeAccum = 0;
    this.cheerBoostTimer = 0;
    this.podiumUpdatedForFinish = false;
    this.syncRunnerRigs(this.sim.runners);

    // Reset podium plaques to waiting state
    for (const plaque of this.podiumPlaques) {
      drawPodiumPlaqueCanvas(plaque.canvas, plaque.rank);
      plaque.texture.needsUpdate = true;
    }
    if (this.podiumBackdropCanvas && this.podiumBackdropTexture) {
      drawPodiumBackdropCanvas(this.podiumBackdropCanvas, []);
      this.podiumBackdropTexture.needsUpdate = true;
    }

    // Clear active particles
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles[i].active = false;
      _dummyMatrix.makeTranslation(0, -100, 0);
      this.particleMesh.setMatrixAt(i, _dummyMatrix);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;

    if (autoPlay) {
      this.phase = 'playing';
      this.sim.started = true;
      this.cheerBoostTimer = 2.4;
    } else {
      this.phase = 'title';
      this.camera.position.set(11, 5.2, 11);
      _camCurrentLook.set(0, 1.2, -6);
    }
    this.pushHudSnapshot(true);
  }

  public enterCountdown(): void {
    this.phase = 'countdown';
    this.sim.started = false;
    this.pushHudSnapshot(true);
  }

  public startRace(): void {
    this.phase = 'playing';
    this.sim.started = true;
    this.cheerBoostTimer = 2.4;
    this.pushHudSnapshot(true);
  }

  public fastForwardToPodium(): void {
    this.sim.started = true;
    let safety = 0;
    while (!this.sim.allFinished && safety < 5000) {
      stepRace(this.sim, 0.05);
      safety++;
    }
    this.phase = 'gameover';
    this.cheerBoostTimer = 6.0;
    this.podiumUpdatedForFinish = true;
    this.updatePodiumVisuals(this.sim.runners);
    const isNarrow = (this.container.clientWidth || window.innerWidth) < 1024;
    const offsetX = isNarrow ? 0 : 2.6;
    this.camera.position.set(offsetX, 4.35, -TRACK_LENGTH_METERS - 6.2);
    _camCurrentLook.set(offsetX, 2.75, -TRACK_LENGTH_METERS - 24);
    this.camera.lookAt(_camCurrentLook);
    this.pushHudSnapshot(true);
  }

  public triggerCheerBurst(durationSec = 2.0): void {
    this.cheerBoostTimer = Math.max(this.cheerBoostTimer, durationSec);
  }

  public setSpeedMultiplier(mult: 1 | 2 | 4): void {
    this.speedMultiplier = mult;
  }

  public setFocusedRunner(runnerId: number | null): void {
    this.focusedRunnerId = runnerId;
    this.pushHudSnapshot(true);
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    scale: number,
    hexColor: number,
  ): void {
    const slot = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.life = life;
    slot.maxLife = life;
    slot.scale = scale;
    slot.color.setHex(hexColor);
  }

  private updateParticles(dt: number): void {
    let dirty = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummyMatrix.makeTranslation(0, -100, 0);
        this.particleMesh.setMatrixAt(i, _dummyMatrix);
        continue;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 4.2 * dt; // subtle gravity for sweat / firework sparks

      const frac = p.life / p.maxLife;
      const s = p.scale * frac;
      _dummyQuat.identity();
      _dummyPos.set(p.x, p.y, p.z);
      _dummyScale.set(s, s, s);
      _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
      this.particleMesh.setMatrixAt(i, _dummyMatrix);
      this.particleMesh.setColorAt(i, p.color);
    }

    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    let polls = 0;
    const poll = () => {
      if (this.disposed) return;
      polls += 1;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED && polls < 80) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(() => {
          if (!this.disposed) {
            this.frameId = requestAnimationFrame(cb);
          }
        }, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;

    const nowMs = performance.now();
    const rawDt = Math.min((nowMs - this.lastTickMs) / 1000, 0.08);
    this.lastTickMs = nowMs;
    this.animTimeSec += rawDt;

    // Advance simulation (supports 1x, 2x, 4x cleanly via fixed substeps)
    if (this.phase === 'playing' && this.sim.started && !this.sim.allFinished) {
      const scaledDt = rawDt * this.speedMultiplier;
      this.simTimeAccum += scaledDt;
      const fixedStep = 1 / 60;
      const allEvents: RaceEvent[] = [];

      // Cap substeps per frame while still supporting true 4x speed at ~12-60fps
      this.simTimeAccum = Math.min(this.simTimeAccum, 0.5);
      let substeps = 0;
      while (this.simTimeAccum >= fixedStep && substeps < 24) {
        const evs = stepRace(this.sim, fixedStep);
        if (evs.length > 0) allEvents.push(...evs);
        this.simTimeAccum -= fixedStep;
        substeps++;
      }

      if (allEvents.length > 0) {
        for (const ev of allEvents) {
          if (ev.type === 'lead_change' || ev.type === 'big_surge') {
            this.cheerBoostTimer = Math.max(this.cheerBoostTimer, 2.0);
          } else if (ev.type === 'final_spurt' || ev.type === 'first_finish') {
            this.cheerBoostTimer = Math.max(this.cheerBoostTimer, 3.6);
          }
        }
        this.onRaceEvents(allEvents, this.sim);
      }

      if (this.sim.allFinished) {
        this.phase = 'gameover';
        this.cheerBoostTimer = 6.0;
        if (!this.podiumUpdatedForFinish) {
          this.podiumUpdatedForFinish = true;
          this.updatePodiumVisuals(this.sim.runners);
        }
        this.pushHudSnapshot(true);
      }
    }

    // Update runner 3D transforms & emit particles
    const isGameOver = this.phase === 'gameover';
    for (const r of this.sim.runners) {
      const rig = this.runnerRigs.get(r.id);
      if (!rig) continue;

      if (isGameOver && r.rank <= 3) {
        rig.root.visible = true;
        // Place Top 3 on the Victory Podium facing camera (+Z)
        const podiumSpecs: Record<number, { x: number; y: number }> = {
          1: { x: 0, y: 1.8 },
          2: { x: -2.9, y: 1.33 },
          3: { x: 2.9, y: 1.03 },
        };
        const spot = podiumSpecs[r.rank];
        rig.root.position.set(spot.x, spot.y, -TRACK_LENGTH_METERS - 24);
        rig.root.rotation.y = Math.PI;
        updateRunnerRig(rig, r, false, true, this.animTimeSec, true);
      } else {
        rig.root.visible = !isGameOver;
        rig.root.rotation.y = 0;
        updateRunnerRig(rig, r, r.id === this.focusedRunnerId, false, this.animTimeSec, isGameOver);

        // Emit boost / spurt particles
        if (this.phase === 'playing' && r.finishTime === null) {
          if (r.state === 'boost' && Math.random() < 0.45) {
            this.spawnParticle(
              r.laneX + (Math.random() - 0.5) * 0.4,
              0.7 + Math.random() * 0.9,
              -r.distance + 0.5,
              (Math.random() - 0.5) * 0.6,
              0.5 + Math.random() * 0.8,
              2.5 + Math.random() * 2.0,
              0.55,
              1.1,
              Math.random() > 0.4 ? 0xfacc15 : 0x38bdf8,
            );
          } else if (r.state === 'spurt' && Math.random() < 0.25) {
            this.spawnParticle(
              r.laneX + (Math.random() - 0.5) * 0.35,
              1.4 + Math.random() * 0.4,
              -r.distance + 0.2,
              (Math.random() - 0.5) * 1.4,
              1.4 + Math.random() * 1.0,
              0.8,
              0.42,
              0.75,
              Math.random() > 0.3 ? 0xef4444 : 0xbae6fd,
            );
          }
        }
      }
    }

    // Victory fireworks above podium
    if (this.phase === 'gameover') {
      this.fireworkTimer -= rawDt;
      if (this.fireworkTimer <= 0) {
        this.fireworkTimer = 0.42;
        const fx = (Math.random() - 0.5) * 14;
        const fy = 6.2 + Math.random() * 4.5;
        const fz = -TRACK_LENGTH_METERS - 25 + (Math.random() - 0.5) * 4;
        const colors = [0xfacc15, 0x38bdf8, 0xf43f5e, 0x34d399, 0xa855f7];
        const col = colors[Math.floor(Math.random() * colors.length)];
        for (let k = 0; k < 24; k++) {
          const theta = Math.random() * Math.PI * 2;
          const phi = Math.random() * Math.PI;
          const spd = 2.8 + Math.random() * 4.2;
          this.spawnParticle(
            fx,
            fy,
            fz,
            Math.sin(phi) * Math.cos(theta) * spd,
            Math.cos(phi) * spd + 1.5,
            Math.sin(phi) * Math.sin(theta) * spd,
            0.95 + Math.random() * 0.5,
            1.4,
            col,
          );
        }
      }
    }

    // Gentle wind wave on stadium cheer flags
    if (this.flagMeshes) {
      for (let i = 0; i < this.flagPositions.length; i++) {
        const fp = this.flagPositions[i];
        const flutter = Math.sin(this.animTimeSec * 4.5 + fp.phase) * 0.22;
        _dummyQuat.setFromAxisAngle(_dummyPos.set(0, 1, 0), flutter);
        _dummyPos.set(fp.x, fp.y, fp.z);
        _dummyScale.set(1, 1, 1);
        _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
        this.flagMeshes.setMatrixAt(i, _dummyMatrix);
      }
      this.flagMeshes.instanceMatrix.needsUpdate = true;
    }

    // Animate cheering grandstand spectators
    if (this.cheerBoostTimer > 0) {
      this.cheerBoostTimer = Math.max(0, this.cheerBoostTimer - rawDt);
    }
    if (this.spectatorMesh) {
      const excited =
        this.phase === 'gameover' || this.sim.finalSpurtTriggered || this.cheerBoostTimer > 0;
      const cheerSpeed = excited ? 9.2 : 3.4;
      const cheerAmp = this.phase === 'gameover' ? 0.36 : excited ? 0.28 : 0.08;
      for (let i = 0; i < this.spectatorSpecs.length; i++) {
        const sp = this.spectatorSpecs[i];
        const hop = Math.abs(Math.sin(this.animTimeSec * cheerSpeed + sp.phase)) * cheerAmp;
        const sway = excited ? Math.sin(this.animTimeSec * 4.5 + sp.phase) * 0.14 : 0;
        _dummyQuat.setFromAxisAngle(_dummyPos.set(0, 0, 1), sway);
        _dummyPos.set(sp.x, sp.y + hop, sp.z);
        _dummyScale.set(1, sp.baseScaleY, 1);
        _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
        this.spectatorMesh.setMatrixAt(i, _dummyMatrix);
      }
      this.spectatorMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.podiumCrowdBodyMesh && this.podiumCrowdHeadMesh) {
      const isPodium = this.phase === 'gameover';
      const cheerSpeed = isPodium ? 10.2 : 2.6;
      const cheerAmp = isPodium ? 0.44 : 0.05;
      for (let i = 0; i < this.podiumCrowdSpecs.length; i++) {
        const sp = this.podiumCrowdSpecs[i];
        const hop = Math.abs(Math.sin(this.animTimeSec * cheerSpeed + sp.phase)) * cheerAmp;
        const sway = isPodium ? Math.sin(this.animTimeSec * 5.2 + sp.phase) * 0.12 : 0;
        _dummyQuat.setFromAxisAngle(_dummyPos.set(0, 1, 0), sp.rotY + sway);
        _dummyScale.set(sp.scale, sp.scale, sp.scale);

        _dummyPos.set(sp.x, sp.y + 0.47 * sp.scale + hop, sp.z);
        _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
        this.podiumCrowdBodyMesh.setMatrixAt(i, _dummyMatrix);

        _dummyPos.set(sp.x, sp.y + 1.12 * sp.scale + hop, sp.z);
        _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
        this.podiumCrowdHeadMesh.setMatrixAt(i, _dummyMatrix);
      }
      this.podiumCrowdBodyMesh.instanceMatrix.needsUpdate = true;
      this.podiumCrowdHeadMesh.instanceMatrix.needsUpdate = true;
    }

    this.updateParticles(rawDt);
    this.updateCameraAndSun(rawDt);

    // Throttled HUD updates (~12Hz)
    if (nowMs - this.lastHudPushMs >= 80) {
      this.lastHudPushMs = nowMs;
      this.pushHudSnapshot(false);
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  }

  private updateCameraAndSun(dt: number): void {
    const dampAlpha = 1 - Math.exp(-4.8 * dt);

    if (this.phase === 'title') {
      // Dynamic orbit around the starting line pack
      const angle = this.animTimeSec * 0.28;
      _camTargetPos.set(Math.sin(angle) * 14, 5.2 + Math.sin(angle * 0.5) * 0.8, 9.5 + Math.cos(angle) * 4.5);
      _camTargetLook.set(0, 1.3, -6);
      this.camera.position.lerp(_camTargetPos, dampAlpha);
      _camCurrentLook.lerp(_camTargetLook, dampAlpha);
      this.camera.lookAt(_camCurrentLook);
      this.sunLight.position.set(28, 42, 24);
      this.sunLight.target.position.set(0, 0, -8);
      return;
    }

    if (this.phase === 'countdown') {
      // Lock into broadcast starting gate angle directly behind the crouched runners
      _camTargetPos.set(4.8, 6.4, 11.2);
      _camTargetLook.set(0, 1.25, -3.5);
      this.camera.position.lerp(_camTargetPos, dampAlpha);
      _camCurrentLook.lerp(_camTargetLook, dampAlpha);
      this.camera.lookAt(_camCurrentLook);
      this.sunLight.position.set(28, 42, 22);
      this.sunLight.target.position.set(0, 0, 0);
      return;
    }

    if (this.phase === 'gameover') {
      // Sweep to 3D Victory Podium framed cleanly in left/center-left viewport beside Results table
      const sway = Math.sin(this.animTimeSec * 0.45) * 0.9;
      const isNarrow = (this.container.clientWidth || window.innerWidth) < 1024;
      const offsetX = isNarrow ? 0 : 2.6;
      _camTargetPos.set(offsetX + sway, 4.45, -TRACK_LENGTH_METERS - 4.0);
      _camTargetLook.set(offsetX, 3.15, -TRACK_LENGTH_METERS - 24);
      this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-3.0 * dt));
      _camCurrentLook.lerp(_camTargetLook, 1 - Math.exp(-3.4 * dt));
      this.camera.lookAt(_camCurrentLook);
      this.sunLight.position.set(18, 36, -TRACK_LENGTH_METERS - 8);
      this.sunLight.target.position.set(0, 0, -TRACK_LENGTH_METERS - 24);
      return;
    }

    // Playing phase: check if focused on a specific runner
    const focused =
      this.focusedRunnerId !== null
        ? this.sim.runners.find((r) => r.id === this.focusedRunnerId) ?? null
        : null;

    if (focused) {
      // Intimate close-up broadcast chase camera right behind selected runner
      _camTargetPos.set(focused.laneX + 0.85, 1.95, -focused.distance + 3.0);
      _camTargetLook.set(focused.laneX, 1.25, -focused.distance - 1.8);
      const focusAlpha = 1 - Math.exp(-6.4 * dt);
      this.camera.position.lerp(_camTargetPos, focusAlpha);
      _camCurrentLook.lerp(_camTargetLook, focusAlpha);
      this.camera.lookAt(_camCurrentLook);

      this.sunLight.position.set(focused.laneX + 24, 38, -focused.distance + 20);
      this.sunLight.target.position.set(focused.laneX, 0, -focused.distance);
      return;
    }

    // Default Broadcast Mode: Frame Top 1–10 Lead Pack cleanly in center
    const sorted = [...this.sim.runners].sort((a, b) => a.rank - b.rank);
    const activePack = sorted.filter((r) => r.finishTime === null).slice(0, 10);
    const targetGroup = activePack.length > 0 ? activePack : sorted.slice(0, 10);

    let sumDist = 0;
    let sumX = 0;
    let minDist = Infinity;
    let maxDist = -Infinity;
    for (const r of targetGroup) {
      sumDist += r.distance;
      sumX += r.laneX;
      if (r.distance < minDist) minDist = r.distance;
      if (r.distance > maxDist) maxDist = r.distance;
    }
    const avgDist = sumDist / Math.max(1, targetGroup.length);
    const avgX = sumX / Math.max(1, targetGroup.length);
    const packSpread = Math.min(18, Math.max(4, maxDist - minDist));

    // Elevated quarter-back broadcast angle framing lead 10 runners
    _camTargetPos.set(
      avgX * 0.35 + 4.8,
      6.4 + packSpread * 0.24,
      -avgDist + 11.2 + packSpread * 0.48,
    );
    _camTargetLook.set(avgX * 0.45, 1.25, -avgDist - 3.5);

    this.camera.position.lerp(_camTargetPos, dampAlpha);
    _camCurrentLook.lerp(_camTargetLook, dampAlpha);
    this.camera.lookAt(_camCurrentLook);

    // Keep shadow frustum anchored on the active pack
    this.sunLight.position.set(28, 42, -avgDist + 22);
    this.sunLight.target.position.set(0, 0, -avgDist);
  }

  private pushHudSnapshot(immediate: boolean): void {
    if (immediate) {
      this.lastHudPushMs = performance.now();
    }
    const sorted = [...this.sim.runners].sort((a, b) => a.rank - b.rank);
    const focusedRunner =
      this.focusedRunnerId !== null
        ? this.sim.runners.find((r) => r.id === this.focusedRunnerId) ?? null
        : null;

    this.onHudUpdate({
      elapsedTime: this.sim.elapsedTime,
      top10: sorted.slice(0, 10),
      allRunners: sorted,
      leaderDistance: sorted[0]?.distance ?? 0,
      finishedCount: this.sim.finishedCount,
      firstFinished: this.sim.firstFinisherId !== null,
      finalSpurtActive: this.sim.finalSpurtTriggered,
      allFinished: this.sim.allFinished,
      focusedRunner,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.runnerRigs.forEach((rig) => disposeRunnerRig(rig));
    this.runnerRigs.clear();

    this.sceneDisposables.geometries.forEach((g) => g.dispose());
    this.sceneDisposables.materials.forEach((m) => m.dispose());
    this.sceneDisposables.textures.forEach((t) => t.dispose());

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
