import * as THREE from 'three';
import { UNIFORM_PALETTES } from '../game/constants';
import type { RunnerState } from '../game/raceEngine';
import { createJerseyBackTexture, drawNameplateCanvas } from './textures';

export interface RunnerRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftUpperArm: THREE.Group;
  leftForeArm: THREE.Group;
  rightUpperArm: THREE.Group;
  rightForeArm: THREE.Group;
  leftThigh: THREE.Group;
  leftShin: THREE.Group;
  rightThigh: THREE.Group;
  rightShin: THREE.Group;
  auraRing: THREE.Mesh;
  auraMat: THREE.MeshBasicMaterial;
  nameSprite: THREE.Sprite;
  nameCanvas: HTMLCanvasElement;
  nameTexture: THREE.CanvasTexture;
  lastRenderedRank: number;
  lastRenderedFocus: boolean;
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] };
}

// Shared primitive geometries across all 50 runners for high performance
const sharedGeo = {
  torso: new THREE.BoxGeometry(0.46, 0.56, 0.25),
  backPlate: new THREE.PlaneGeometry(0.44, 0.52),
  pelvis: new THREE.BoxGeometry(0.42, 0.22, 0.24),
  head: new THREE.SphereGeometry(0.175, 14, 12),
  neck: new THREE.CylinderGeometry(0.065, 0.075, 0.1, 10),
  upperArm: new THREE.CylinderGeometry(0.06, 0.052, 0.28, 10),
  foreArm: new THREE.CylinderGeometry(0.05, 0.042, 0.26, 10),
  hand: new THREE.SphereGeometry(0.048, 8, 8),
  thigh: new THREE.CylinderGeometry(0.088, 0.072, 0.38, 10),
  shin: new THREE.CylinderGeometry(0.068, 0.052, 0.38, 10),
  shoeUpper: new THREE.BoxGeometry(0.13, 0.09, 0.26),
  shoeSole: new THREE.BoxGeometry(0.14, 0.035, 0.28),
  shadowDisc: new THREE.CircleGeometry(0.46, 18),
  auraRing: new THREE.RingGeometry(0.38, 0.56, 24),
  hairShort: new THREE.SphereGeometry(0.184, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
  hairSpiky: new THREE.ConeGeometry(0.13, 0.2, 7),
  hairBob: new THREE.CylinderGeometry(0.185, 0.205, 0.22, 12),
  hairPonytail: new THREE.ConeGeometry(0.08, 0.26, 8),
  headband: new THREE.TorusGeometry(0.178, 0.025, 6, 16),
  eye: new THREE.SphereGeometry(0.022, 6, 6),
};

export function createRunnerRig(
  runner: RunnerState,
  shadowTexture: THREE.CanvasTexture,
  castShadow: boolean,
): RunnerRig {
  const palette = UNIFORM_PALETTES[runner.paletteIndex % UNIFORM_PALETTES.length];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const skinMat = new THREE.MeshStandardMaterial({
    color: runner.skinTone,
    roughness: 0.65,
    metalness: 0.02,
  });
  const jerseyMat = new THREE.MeshStandardMaterial({
    color: palette.jersey,
    roughness: 0.78,
    metalness: 0.05,
  });
  const shortsMat = new THREE.MeshStandardMaterial({
    color: palette.shorts,
    roughness: 0.82,
    metalness: 0.04,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: palette.shoes,
    roughness: 0.35,
    metalness: 0.12,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.5,
    metalness: 0.05,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: runner.hairColor,
    roughness: 0.55,
    metalness: 0.08,
  });

  const backTex = createJerseyBackTexture(runner.name, runner.bibNumber, palette);
  const backMat = new THREE.MeshStandardMaterial({
    map: backTex,
    roughness: 0.74,
    metalness: 0.04,
  });

  materials.push(skinMat, jerseyMat, shortsMat, shoeMat, soleMat, hairMat, backMat);
  textures.push(backTex);

  const root = new THREE.Group();

  // Contact shadow disc grounded at y = 0.018
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    depthWrite: false,
    opacity: 0.52,
  });
  materials.push(shadowMat);
  const shadowMesh = new THREE.Mesh(sharedGeo.shadowDisc, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.02;
  root.add(shadowMesh);

  // Booster / Spurt ground aura ring
  const auraMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  materials.push(auraMat);
  const auraRing = new THREE.Mesh(sharedGeo.auraRing, auraMat);
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.04;
  auraRing.visible = false;
  root.add(auraRing);

  // Hips root (y ~ 0.92m above ground)
  const hips = new THREE.Group();
  hips.position.y = 0.92;
  root.add(hips);

  const pelvisMesh = new THREE.Mesh(sharedGeo.pelvis, shortsMat);
  pelvisMesh.castShadow = castShadow;
  hips.add(pelvisMesh);

  // Torso pivot
  const torso = new THREE.Group();
  torso.position.y = 0.1;
  hips.add(torso);

  const torsoMesh = new THREE.Mesh(sharedGeo.torso, jerseyMat);
  torsoMesh.position.y = 0.28;
  torsoMesh.castShadow = castShadow;
  torso.add(torsoMesh);

  // Back nameplate & bib texture facing +Z (because camera trails behind runners looking toward -Z)
  const backPlane = new THREE.Mesh(sharedGeo.backPlate, backMat);
  backPlane.position.set(0, 0.28, 0.128);
  torso.add(backPlane);

  // Front bib texture facing -Z (visible when runners face camera on the podium)
  const frontPlane = new THREE.Mesh(sharedGeo.backPlate, backMat);
  frontPlane.position.set(0, 0.28, -0.128);
  frontPlane.rotation.y = Math.PI;
  torso.add(frontPlane);

  // Head & Neck
  const head = new THREE.Group();
  head.position.y = 0.58;
  torso.add(head);

  const neckMesh = new THREE.Mesh(sharedGeo.neck, skinMat);
  neckMesh.position.y = 0.04;
  head.add(neckMesh);

  const headMesh = new THREE.Mesh(sharedGeo.head, skinMat);
  headMesh.position.y = 0.21;
  headMesh.castShadow = castShadow;
  head.add(headMesh);

  // Simple crisp eyes on front (-Z face)
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#0f172a' });
  materials.push(eyeMat);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(sharedGeo.eye, eyeMat);
    eye.position.set(side * 0.055, 0.22, -0.16);
    head.add(eye);
  }

  // Distinct hairstyles (0..4)
  const hairStyle = runner.hairStyle % 5;
  const hairCap = new THREE.Mesh(sharedGeo.hairShort, hairMat);
  hairCap.position.y = 0.22;
  head.add(hairCap);

  if (hairStyle === 1) {
    const spike = new THREE.Mesh(sharedGeo.hairSpiky, hairMat);
    spike.position.set(0, 0.42, 0.02);
    spike.rotation.x = -0.2;
    head.add(spike);
  } else if (hairStyle === 2) {
    const bob = new THREE.Mesh(sharedGeo.hairBob, hairMat);
    bob.position.set(0, 0.2, 0.02);
    head.add(bob);
  } else if (hairStyle === 3) {
    const tail = new THREE.Mesh(sharedGeo.hairPonytail, hairMat);
    tail.position.set(0, 0.18, 0.21);
    tail.rotation.x = 0.9;
    head.add(tail);
  } else if (hairStyle === 4) {
    const bandMat = new THREE.MeshStandardMaterial({ color: palette.trim, roughness: 0.6 });
    materials.push(bandMat);
    const band = new THREE.Mesh(sharedGeo.headband, bandMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.27;
    head.add(band);
  }

  // Arms
  const buildArm = (side: -1 | 1) => {
    const upper = new THREE.Group();
    upper.position.set(side * 0.29, 0.52, 0);
    torso.add(upper);

    const upperMesh = new THREE.Mesh(sharedGeo.upperArm, skinMat);
    upperMesh.position.y = -0.14;
    upperMesh.castShadow = castShadow;
    upper.add(upperMesh);

    const fore = new THREE.Group();
    fore.position.y = -0.28;
    upper.add(fore);

    const foreMesh = new THREE.Mesh(sharedGeo.foreArm, skinMat);
    foreMesh.position.y = -0.13;
    foreMesh.castShadow = castShadow;
    fore.add(foreMesh);

    const handMesh = new THREE.Mesh(sharedGeo.hand, skinMat);
    handMesh.position.y = -0.26;
    fore.add(handMesh);

    return { upper, fore };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Legs
  const buildLeg = (side: -1 | 1) => {
    const thigh = new THREE.Group();
    thigh.position.set(side * 0.12, -0.05, 0);
    hips.add(thigh);

    const thighMesh = new THREE.Mesh(sharedGeo.thigh, shortsMat);
    thighMesh.position.y = -0.19;
    thighMesh.castShadow = castShadow;
    thigh.add(thighMesh);

    const shin = new THREE.Group();
    shin.position.y = -0.38;
    thigh.add(shin);

    const shinMesh = new THREE.Mesh(sharedGeo.shin, skinMat);
    shinMesh.position.y = -0.19;
    shinMesh.castShadow = castShadow;
    shin.add(shinMesh);

    // Running shoe (pointing toward -Z forward direction)
    const shoeGroup = new THREE.Group();
    shoeGroup.position.set(0, -0.39, -0.04);
    shin.add(shoeGroup);

    const upperShoe = new THREE.Mesh(sharedGeo.shoeUpper, shoeMat);
    upperShoe.position.y = 0.02;
    upperShoe.castShadow = castShadow;
    shoeGroup.add(upperShoe);

    const sole = new THREE.Mesh(sharedGeo.shoeSole, soleMat);
    sole.position.y = -0.03;
    shoeGroup.add(sole);

    return { thigh, shin };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Overhead billboard nameplate sprite
  const nameCanvas = document.createElement('canvas');
  nameCanvas.width = 256;
  nameCanvas.height = 64;
  drawNameplateCanvas(nameCanvas, runner.name, runner.rank, false);

  const nameTexture = new THREE.CanvasTexture(nameCanvas);
  nameTexture.colorSpace = THREE.SRGBColorSpace;
  textures.push(nameTexture);

  const spriteMat = new THREE.SpriteMaterial({
    map: nameTexture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  materials.push(spriteMat);

  const nameSprite = new THREE.Sprite(spriteMat);
  nameSprite.position.set(0, 2.24, 0);
  nameSprite.scale.set(1.22, 0.305, 1);
  root.add(nameSprite);

  return {
    root,
    hips,
    torso,
    head,
    leftUpperArm: leftArm.upper,
    leftForeArm: leftArm.fore,
    rightUpperArm: rightArm.upper,
    rightForeArm: rightArm.fore,
    leftThigh: leftLeg.thigh,
    leftShin: leftLeg.shin,
    rightThigh: rightLeg.thigh,
    rightShin: rightLeg.shin,
    auraRing,
    auraMat,
    nameSprite,
    nameCanvas,
    nameTexture,
    lastRenderedRank: runner.rank,
    lastRenderedFocus: false,
    disposables: { geometries, materials, textures },
  };
}

export function updateRunnerRig(
  rig: RunnerRig,
  runner: RunnerState,
  isFocused: boolean,
  isCelebrating: boolean,
  timeSec: number,
  hideNameplate = false,
): void {
  rig.nameSprite.visible = !hideNameplate;

  // Position on track unless positioned explicitly on the victory podium
  if (!isCelebrating) {
    rig.root.position.set(runner.laneX, 0, -runner.distance);
  }

  // Refresh overhead sprite only when rank or focus changes
  if (rig.lastRenderedRank !== runner.rank || rig.lastRenderedFocus !== isFocused) {
    rig.lastRenderedRank = runner.rank;
    rig.lastRenderedFocus = isFocused;
    drawNameplateCanvas(rig.nameCanvas, runner.name, runner.rank, isFocused);
    rig.nameTexture.needsUpdate = true;
    const scaleBoost = isFocused ? 1.32 : runner.rank <= 3 ? 1.15 : 0.92;
    rig.nameSprite.scale.set(1.32 * scaleBoost, 0.33 * scaleBoost, 1);
    rig.nameSprite.renderOrder = isFocused ? 50 : runner.rank <= 3 ? 25 : 5;
  }

  // Aura ring for booster / final spurt
  if (runner.state === 'boost' && !isCelebrating) {
    rig.auraRing.visible = true;
    rig.auraMat.color.setHex(0xfacc15);
    const pulse = 1 + Math.sin(timeSec * 12) * 0.14;
    rig.auraRing.scale.set(pulse, pulse, 1);
  } else if (runner.state === 'spurt' && !isCelebrating) {
    rig.auraRing.visible = true;
    rig.auraMat.color.setHex(0xef4444);
    const pulse = 1 + Math.sin(timeSec * 10) * 0.12;
    rig.auraRing.scale.set(pulse, pulse, 1);
  } else if (isFocused) {
    rig.auraRing.visible = true;
    rig.auraMat.color.setHex(0x38bdf8);
    rig.auraRing.scale.set(1.1, 1.1, 1);
  } else {
    rig.auraRing.visible = false;
  }

  if (isCelebrating) {
    // Podium waving/cheering animation
    const wave = Math.sin(timeSec * 7 + runner.id);
    rig.hips.position.y = 0.92 + Math.abs(wave) * 0.08;
    rig.hips.rotation.y = 0;
    rig.torso.rotation.x = 0;
    rig.head.rotation.x = -0.05;
    rig.leftUpperArm.rotation.x = -2.4 + wave * 0.35;
    rig.leftForeArm.rotation.x = -0.35;
    rig.rightUpperArm.rotation.x = -2.4 - wave * 0.35;
    rig.rightForeArm.rotation.x = -0.35;
    rig.leftThigh.rotation.x = 0;
    rig.leftShin.rotation.x = 0;
    rig.rightThigh.rotation.x = 0;
    rig.rightShin.rotation.x = 0;
    return;
  }

  const speedNorm = Math.min(1.4, runner.speed / 13.5);
  if (speedNorm < 0.05) {
    // Ready / idle crouch at starting line
    rig.hips.position.y = 0.88;
    rig.torso.rotation.x = 0.22;
    rig.leftUpperArm.rotation.x = -0.3;
    rig.leftForeArm.rotation.x = -0.9;
    rig.rightUpperArm.rotation.x = 0.3;
    rig.rightForeArm.rotation.x = -0.9;
    rig.leftThigh.rotation.x = 0.32;
    rig.leftShin.rotation.x = -0.5;
    rig.rightThigh.rotation.x = -0.25;
    rig.rightShin.rotation.x = -0.2;
    return;
  }

  // Dynamic running kinematics proportional to speed
  const p = runner.phase;
  const legSwing = Math.sin(p) * (0.65 + speedNorm * 0.42);
  const armSwing = Math.sin(p) * (0.75 + speedNorm * 0.45);
  const bounce = Math.abs(Math.sin(p)) * (0.06 + speedNorm * 0.06);

  rig.hips.position.y = 0.9 + bounce;
  rig.hips.rotation.y = Math.sin(p) * 0.08;
  rig.torso.rotation.x = 0.14 + speedNorm * 0.18;
  rig.head.rotation.x = -rig.torso.rotation.x * 0.65;

  // Arms swing opposite to legs
  rig.leftUpperArm.rotation.x = armSwing;
  rig.leftForeArm.rotation.x = -1.25 + Math.max(0, -armSwing) * 0.45;
  rig.rightUpperArm.rotation.x = -armSwing;
  rig.rightForeArm.rotation.x = -1.25 + Math.max(0, armSwing) * 0.45;

  // Thighs & knee bend on recovery
  rig.leftThigh.rotation.x = -legSwing;
  rig.leftShin.rotation.x = legSwing > 0 ? -0.95 * Math.sin(Math.min(1, legSwing)) : -0.15;

  rig.rightThigh.rotation.x = legSwing;
  rig.rightShin.rotation.x = -legSwing > 0 ? -0.95 * Math.sin(Math.min(1, -legSwing)) : -0.15;
}

export function disposeRunnerRig(rig: RunnerRig): void {
  rig.disposables.geometries.forEach((g) => g.dispose());
  rig.disposables.materials.forEach((m) => m.dispose());
  rig.disposables.textures.forEach((t) => t.dispose());
}
