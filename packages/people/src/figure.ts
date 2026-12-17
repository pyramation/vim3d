import {
  applyMat4, chamferedRectRing, facetedBox, facetedDome, facetedPrism, loftRings, type M4, mat4FromTRS, mat4Identity, mat4Multiply, mat4RotateY, mat4Translate,
  type P, regularRing, type Solid,
} from '@vim3d/kit';

/**
 * A person as low-poly solids: a skeleton of thirteen joints turned by a pose, and each part of the body, the
 * clothes and what is carried lofted about its joint. Each solid has a slot, which is the colour it is drawn in.
 * The figure faces +z with its left toward +x.
 */

/** The turns of a pose: each joint's turn about x, y and z, in degrees. Less than 0 about x swings a limb forward. */
export type Pose = Readonly<Record<string, readonly number[]>>;
export const joints = ['pelvis', 'torso', 'head', 'shoulderL', 'elbowL', 'shoulderR', 'elbowR', 'hipL', 'kneeL', 'ankleL', 'hipR', 'kneeR', 'ankleR'] as const;

/** What a figure is built from. */
export interface Figure {
  /** Its height, and how its shoulders, the depth of its chest, its limbs and its head are scaled. */
  readonly build: { readonly heightM: number; readonly shoulderScale: number; readonly torsoDepthScale: number; readonly limbScale: number; readonly headScale: number };
  readonly pose: Pose;
  readonly outerwear: string;
  readonly hair: string;
  readonly hat: string;
  readonly backpack: string;
  readonly accessory: string;
  readonly sunglasses: boolean;
}
type Add = (slot: string, mesh: Solid) => void;
type Dims = Readonly<Record<string, number>>;

function jointMatrix(parent: M4, offset: P, rot: P): M4 {
  return mat4Multiply(parent, mat4FromTRS({ translate: offset, rotate: rot }));
}

function angularFaceRing(rx: number, rz: number, { jawPinch = 0, cheekOut = 0, browPush = 0, offsetZ = 0 }: { jawPinch?: number; cheekOut?: number; browPush?: number; offsetZ?: number } = {}): P[] {
  // 10-vertex symmetric angular PS2 head ring (+X -> +Z -> -X -> -Z)
  const frontZ = rz + browPush + offsetZ;
  const cheekX = rx * (0.86 + cheekOut);
  const cheekZ = rz * 0.78 + offsetZ;
  const sideX = rx * (1 - jawPinch * 0.25);
  const backZ = -rz * 0.94 + offsetZ;
  return [
    [sideX, offsetZ + rz * 0.12],
    [cheekX, cheekZ],
    [rx * (0.34 - jawPinch * 0.12), frontZ * 0.97],
    [0, frontZ],
    [-rx * (0.34 - jawPinch * 0.12), frontZ * 0.97],
    [-cheekX, cheekZ],
    [-sideX, offsetZ + rz * 0.12],
    [-rx * 0.78, backZ * 0.82],
    [0, backZ],
    [rx * 0.78, backZ * 0.82],
  ];
}

function buildHeadGeometry(addPart: Add, headM: M4, headW: number, headH: number, headD: number, spec: Figure): void {
  // Sculpted angular early-2000s PS2 head (chin, sharp jaw, cheekbones, eye socket recess, brow ridge)
  const rw = headW * 0.5;
  const rd = headD * 0.5;
  const headMesh = loftRings([
    { y: 0, ring: angularFaceRing(rw * 0.54, rd * 0.64, { jawPinch: 0.45, offsetZ: rd * 0.22 }) },
    { y: headH * 0.18, ring: angularFaceRing(rw * 0.84, rd * 0.88, { jawPinch: 0.2, offsetZ: rd * 0.12 }) },
    { y: headH * 0.44, ring: angularFaceRing(rw * 0.98, rd * 0.98, { cheekOut: 0.08, offsetZ: rd * 0.05 }) },
    { y: headH * 0.58, ring: angularFaceRing(rw * 0.96, rd * 0.96, { browPush: -rd * 0.04, offsetZ: rd * 0.02 }) },
    { y: headH * 0.72, ring: angularFaceRing(rw * 0.96, rd * 1.0, { browPush: rd * 0.08, offsetZ: rd * 0.04 }) },
    { y: headH * 0.9, ring: angularFaceRing(rw * 0.86, rd * 0.92, { offsetZ: -rd * 0.02 }) },
    { y: headH, ring: angularFaceRing(rw * 0.48, rd * 0.52, { offsetZ: -rd * 0.04 }) },
  ]);
  addPart('face', applyMat4(headMesh, headM));

  // Crisp low-poly nose ridge protruding on +Z
  const nose = loftRings([
    { y: headH * 0.37, ring: chamferedRectRing(headW * 0.072, headD * 0.115, 0.24, 0, headD * 0.53) },
    { y: headH * 0.56, ring: chamferedRectRing(headW * 0.045, headD * 0.052, 0.24, 0, headD * 0.49) },
  ]);
  addPart('skin', applyMat4(nose, headM));

  // Ears
  for (const side of [-1, 1]) {
    const ear = facetedBox(headW * 0.09, headH * 0.21, headD * 0.14, { chamfer: 0.22 });
    addPart('skin', applyMat4(ear, mat4Multiply(headM, mat4Translate(side * headW * 0.5, headH * 0.48, -headD * 0.02))));
  }

  // A face: brows, eyes (behind glasses none are made) and a mouth, each a small block set into the skin.
  for (const side of [-1, 1]) {
    const brow = facetedBox(headW * 0.2, headH * 0.028, headD * 0.05);
    addPart('hair', applyMat4(brow, mat4Multiply(headM, mat4FromTRS({ translate: [side * headW * 0.2, headH * 0.6, headD * 0.5], rotate: [0, side * -14, side * 5] }))));
    if (spec.sunglasses) continue;
    const eye = facetedBox(headW * 0.1, headH * 0.05, headD * 0.04);
    addPart('eye', applyMat4(eye, mat4Multiply(headM, mat4FromTRS({ translate: [side * headW * 0.2, headH * 0.515, headD * 0.485], rotate: [0, side * -14, 0] }))));
  }
  addPart('lip', applyMat4(facetedBox(headW * 0.3, headH * 0.022, headD * 0.04), mat4Multiply(headM, mat4Translate(0, headH * 0.24, headD * 0.485))));

  // Wrap-around sunglasses at the height of the eyes
  if (spec.sunglasses) {
    for (const side of [-1, 1]) {
      const lens = facetedBox(headW * 0.36, headH * 0.145, headD * 0.085, { chamfer: 0.24 });
      addPart('eye', applyMat4(lens, mat4Multiply(headM, mat4FromTRS({
        translate: [side * headW * 0.21, headH * 0.505, headD * 0.525], rotate: [0, side * -10, 0],
      }))));
      const arm = facetedBox(headW * 0.048, headH * 0.045, headD * 0.52);
      addPart('eye', applyMat4(arm, mat4Multiply(headM, mat4Translate(side * headW * 0.48, headH * 0.51, headD * 0.24))));
    }
    const bridge = facetedBox(headW * 0.14, headH * 0.042, headD * 0.055);
    addPart('eye', applyMat4(bridge, mat4Multiply(headM, mat4Translate(0, headH * 0.52, headD * 0.535))));
  }
}

function buildHairAndHat(addPart: Add, headM: M4, headW: number, headH: number, headD: number, spec: Figure): void {
  const hasHat = spec.hat !== 'none';
  const rx = headW * 0.54;
  const rz = headD * 0.55;

  // Hair base (tucked slightly lower/tighter when wearing a hat to avoid clipping)
  if (spec.hair === 'afro' && !hasHat) {
    const afro = facetedDome(headW * 0.72, headH * 0.58, headD * 0.72, {
      sides: 8, bands: 4, endPitch: Math.PI * 0.68, phaseDeg: 22.5,
    });
    addPart('hair', applyMat4(afro, mat4Multiply(headM, mat4Translate(0, headH * 0.62, -headD * 0.06))));
  } else {
    // Crown & back hair cap (tucked tighter under hats so hair never pokes through)
    const capScale = hasHat ? 0.92 : 1.0;
    const topY = hasHat ? headH * 0.78 : headH * 1.07;
    const cap = loftRings([
      { y: headH * 0.42, ring: chamferedRectRing(rx * 0.96 * capScale, rz * 0.96 * capScale, 0.28, 0, -headD * 0.08) },
      { y: headH * 0.72, ring: chamferedRectRing(rx * 1.03 * capScale, rz * 1.03 * capScale, 0.28, 0, -headD * 0.04) },
      { y: topY, ring: chamferedRectRing(rx * 0.68 * capScale, rz * 0.7 * capScale, 0.34, 0, -headD * 0.03) },
    ]);
    addPart('hair', applyMat4(cap, headM));

    if (!hasHat && spec.hair === 'short') {
      const bangs = facetedBox(headW * 0.84, headH * 0.16, headD * 0.22, { chamfer: 0.22 });
      addPart('hair', applyMat4(bangs, mat4Multiply(headM, mat4FromTRS({
        translate: [0, headH * 0.85, headD * 0.42], rotate: [-12, 0, 4],
      }))));
    }

    if (spec.hair === 'bob' || spec.hair === 'long') {
      const drop = spec.hair === 'long' ? headH * 0.72 : headH * 0.26;
      const backCurtain = loftRings([
        { y: headH * 0.24 - drop, ring: chamferedRectRing(rx * 0.92, headD * 0.22, 0.25, 0, -headD * 0.44) },
        { y: headH * 0.62, ring: chamferedRectRing(rx * 1.02, headD * 0.28, 0.25, 0, -headD * 0.36) },
      ]);
      addPart('hair', applyMat4(backCurtain, headM));
      for (const side of [-1, 1]) {
        const lock = loftRings([
          { y: headH * 0.26 - drop * 0.8, ring: chamferedRectRing(headW * 0.14, headD * 0.22, 0.25, side * headW * 0.48, -headD * 0.08) },
          { y: headH * 0.72, ring: chamferedRectRing(headW * 0.16, headD * 0.28, 0.25, side * headW * 0.48, -headD * 0.06) },
        ]);
        addPart('hair', applyMat4(lock, headM));
      }
    }

    if (spec.hair === 'ponytail') {
      const tie = facetedPrism(headW * 0.13, headW * 0.13, headW * 0.13, headW * 0.13, headH * 0.08, { sides: 6 });
      addPart('accent', applyMat4(tie, mat4Multiply(headM, mat4FromTRS({
        translate: [0, headH * 0.56, -headD * 0.58], rotate: [-70, 0, 0],
      }))));
      const tail = loftRings([
        { y: -headH * 0.52, ring: regularRing(headW * 0.11, headW * 0.11, 6) },
        { y: -headH * 0.18, ring: regularRing(headW * 0.2, headW * 0.18, 6) },
        { y: 0, ring: regularRing(headW * 0.12, headW * 0.12, 6) },
      ]);
      addPart('hair', applyMat4(tail, mat4Multiply(headM, mat4FromTRS({
        translate: [0, headH * 0.56, -headD * 0.62], rotate: [26, 0, 0],
      }))));
    }
  }

  // Headwear
  if (spec.hat === 'beanie') {
    const hatM = mat4Multiply(headM, mat4FromTRS({ translate: [0, headH * 0.72, -headD * 0.05], rotate: [-12, 0, 0] }));
    const cuff = loftRings([
      { y: -headH * 0.04, ring: chamferedRectRing(headW * 0.57, headD * 0.58, 0.3) },
      { y: headH * 0.14, ring: chamferedRectRing(headW * 0.58, headD * 0.59, 0.3) },
    ]);
    const crown = loftRings([
      { y: headH * 0.12, ring: regularRing(headW * 0.54, headD * 0.55, 8, 22.5) },
      { y: headH * 0.36, ring: regularRing(headW * 0.44, headD * 0.45, 8, 22.5) },
      { y: headH * 0.52, ring: regularRing(headW * 0.18, headD * 0.18, 8, 22.5) },
    ]);
    addPart('hat', applyMat4(cuff, hatM));
    addPart('hat', applyMat4(crown, hatM));
  } else if (spec.hat === 'cap' || spec.hat === 'cap-backwards') {
    const dir = spec.hat === 'cap-backwards' ? -1 : 1;
    const hatM = mat4Multiply(headM, mat4FromTRS({ translate: [0, headH * 0.65, headD * 0.02], rotate: [dir * -3, 0, 0] }));
    const crown = loftRings([
      { y: 0, ring: chamferedRectRing(headW * 0.57, headD * 0.6, 0.28) },
      { y: headH * 0.22, ring: chamferedRectRing(headW * 0.56, headD * 0.59, 0.32) },
      { y: headH * 0.38, ring: regularRing(headW * 0.44, headD * 0.46, 8, 22.5) },
      { y: headH * 0.46, ring: regularRing(headW * 0.16, headD * 0.16, 8, 22.5) },
    ]);
    addPart('hat', applyMat4(crown, hatM));
    const brim = facetedBox(headW * 1.0, headH * 0.06, headD * 0.64, { chamfer: 0.28 });
    addPart('hat', applyMat4(brim, mat4Multiply(hatM, mat4FromTRS({
      translate: [0, headH * 0.04, dir * headD * 0.64], rotate: [dir * 8, 0, 0],
    }))));
    const button = facetedBox(headW * 0.12, headH * 0.06, headW * 0.12);
    addPart('accent', applyMat4(button, mat4Multiply(hatM, mat4Translate(0, headH * 0.46, 0))));
  } else if (spec.hat === 'bucket') {
    const hatM = mat4Multiply(headM, mat4Translate(0, headH * 0.72, 0));
    const crown = loftRings([
      { y: 0, ring: regularRing(headW * 0.58, headD * 0.59, 8, 22.5) },
      { y: headH * 0.34, ring: regularRing(headW * 0.48, headD * 0.49, 8, 22.5) },
    ]);
    const brim = loftRings([
      { y: -headH * 0.1, ring: regularRing(headW * 0.84, headD * 0.85, 8, 22.5) },
      { y: headH * 0.02, ring: regularRing(headW * 0.58, headD * 0.59, 8, 22.5) },
    ]);
    addPart('hat', applyMat4(crown, hatM));
    addPart('hat', applyMat4(brim, hatM));
    const band = loftRings([
      { y: headH * 0.02, ring: regularRing(headW * 0.59, headD * 0.6, 8, 22.5) },
      { y: headH * 0.09, ring: regularRing(headW * 0.57, headD * 0.58, 8, 22.5) },
    ]);
    addPart('accent', applyMat4(band, hatM));
  } else if (spec.hat === 'helmet') {
    const hatM = mat4Multiply(headM, mat4FromTRS({ translate: [0, headH * 0.68, -headD * 0.03], rotate: [-4, 0, 0] }));
    const shell = loftRings([
      { y: 0, ring: chamferedRectRing(headW * 0.62, headD * 0.68, 0.32, 0, -headD * 0.05) },
      { y: headH * 0.22, ring: chamferedRectRing(headW * 0.64, headD * 0.72, 0.32, 0, -headD * 0.08) },
      { y: headH * 0.44, ring: chamferedRectRing(headW * 0.46, headD * 0.52, 0.34, 0, -headD * 0.05) },
      { y: headH * 0.52, ring: chamferedRectRing(headW * 0.22, headD * 0.26, 0.36) },
    ]);
    addPart('hat', applyMat4(shell, hatM));
    const visor = facetedBox(headW * 0.86, headH * 0.05, headD * 0.34, { chamfer: 0.26 });
    addPart('accent', applyMat4(visor, mat4Multiply(hatM, mat4FromTRS({
      translate: [0, headH * 0.05, headD * 0.58], rotate: [10, 0, 0],
    }))));
  }
}

function buildTorsoAndOuterwear(addPart: Add, torsoM: M4, pelvisM: M4, dims: Dims, spec: Figure): void {
  const { torsoH, shoulderHalfW, waistHalfW, torsoD, pelvisH, hipHalfW } = dims;

  // Pelvis block (pants)
  const pelvisMesh = loftRings([
    { y: -pelvisH * 0.5, ring: chamferedRectRing(hipHalfW * 0.96, torsoD * 0.48, 0.26) },
    { y: pelvisH * 0.5, ring: chamferedRectRing(waistHalfW * 1.02, torsoD * 0.46, 0.26) },
  ]);
  addPart('pants', applyMat4(pelvisMesh, pelvisM));

  if (spec.outerwear === 'hoodie') {
    const body = loftRings([
      { y: -torsoH * 0.14, ring: chamferedRectRing(waistHalfW * 1.18, torsoD * 0.58, 0.28) },
      { y: torsoH * 0.2, ring: chamferedRectRing(waistHalfW * 1.13, torsoD * 0.56, 0.28) },
      { y: torsoH * 0.82, ring: chamferedRectRing(shoulderHalfW * 1.02, torsoD * 0.56, 0.3) },
      { y: torsoH * 0.95, ring: chamferedRectRing(shoulderHalfW * 0.82, torsoD * 0.48, 0.34) },
      { y: torsoH * 1.03, ring: chamferedRectRing(shoulderHalfW * 0.54, torsoD * 0.38, 0.36) },
    ]);
    addPart('outerwear', applyMat4(body, torsoM));
    // Kangaroo pocket
    const pocket = facetedBox(waistHalfW * 1.45, torsoH * 0.32, torsoD * 0.18, { chamfer: 0.24 });
    addPart('outerwear', applyMat4(pocket, mat4Multiply(torsoM, mat4Translate(0, torsoH * 0.14, torsoD * 0.52))));
    // Sculpted resting hood at back of neck
    const hood = loftRings([
      { y: torsoH * 0.72, ring: chamferedRectRing(shoulderHalfW * 0.56, torsoD * 0.34, 0.3, 0, -torsoD * 0.46) },
      { y: torsoH * 1.08, ring: chamferedRectRing(shoulderHalfW * 0.46, torsoD * 0.3, 0.3, 0, -torsoD * 0.32) },
    ]);
    addPart('outerwear', applyMat4(hood, torsoM));
    // Drawstrings
    for (const side of [-1, 1]) {
      const cord = facetedBox(torsoD * 0.055, torsoH * 0.3, torsoD * 0.05);
      addPart('accent', applyMat4(cord, mat4Multiply(torsoM, mat4Translate(side * shoulderHalfW * 0.2, torsoH * 0.72, torsoD * 0.58))));
    }
  } else if (spec.outerwear === 'jacket' || spec.outerwear === 'coat') {
    const isCoat = spec.outerwear === 'coat';
    const hemY = isCoat ? -torsoH * 0.52 : -torsoH * 0.1;
    const hemFlare = isCoat ? 1.18 : 1.02;
    // Inner shirt core visible down the front opening
    const inner = loftRings([
      { y: -torsoH * 0.08, ring: chamferedRectRing(waistHalfW * 0.96, torsoD * 0.47, 0.26) },
      { y: torsoH * 0.86, ring: chamferedRectRing(shoulderHalfW * 0.88, torsoD * 0.49, 0.28) },
      { y: torsoH * 1.02, ring: chamferedRectRing(shoulderHalfW * 0.56, torsoD * 0.38, 0.34) },
    ]);
    addPart('shirt', applyMat4(inner, torsoM));

    // Left & right jacket panels + sloped trapezius back wrap
    const backShell = loftRings([
      { y: hemY, ring: chamferedRectRing(waistHalfW * 1.18 * hemFlare, torsoD * 0.38 * hemFlare, 0.28, 0, -torsoD * (isCoat ? 0.28 : 0.22)) },
      { y: torsoH * 0.82, ring: chamferedRectRing(shoulderHalfW * 1.02, torsoD * 0.38, 0.3, 0, -torsoD * 0.2) },
      { y: torsoH * 0.96, ring: chamferedRectRing(shoulderHalfW * 0.82, torsoD * 0.34, 0.34, 0, -torsoD * 0.16) },
      { y: torsoH * 1.03, ring: chamferedRectRing(shoulderHalfW * 0.56, torsoD * 0.28, 0.36, 0, -torsoD * 0.12) },
    ]);
    addPart('outerwear', applyMat4(backShell, torsoM));

    for (const side of [-1, 1]) {
      const panelW = shoulderHalfW * 0.68;
      const panel = loftRings([
        { y: hemY, ring: chamferedRectRing(panelW * 0.52 * hemFlare, torsoD * 0.34 * hemFlare, 0.2, side * (waistHalfW * 0.76 * hemFlare), torsoD * (isCoat ? 0.34 : 0.24)) },
        { y: torsoH * 0.88, ring: chamferedRectRing(panelW * 0.54, torsoD * 0.34, 0.2, side * (shoulderHalfW * 0.66), torsoD * 0.24) },
        { y: torsoH, ring: chamferedRectRing(panelW * 0.48, torsoD * 0.3, 0.2, side * (shoulderHalfW * 0.58), torsoD * 0.2) },
      ]);
      addPart('outerwear', applyMat4(panel, torsoM));
      // Lapel / collar accent
      const lapel = facetedBox(shoulderHalfW * 0.24, torsoH * 0.28, torsoD * 0.12, { chamfer: 0.2 });
      addPart('accent', applyMat4(lapel, mat4Multiply(torsoM, mat4FromTRS({
        translate: [side * shoulderHalfW * 0.34, torsoH * 0.86, torsoD * 0.54], rotate: [0, 0, side * -14],
      }))));
    }
    // Upturned collar at back of neck
    const collar = loftRings([
      { y: torsoH * 0.94, ring: chamferedRectRing(shoulderHalfW * 0.52, torsoD * 0.36, 0.28, 0, -torsoD * 0.14) },
      { y: torsoH * 1.12, ring: chamferedRectRing(shoulderHalfW * 0.56, torsoD * 0.4, 0.28, 0, -torsoD * 0.16) },
    ]);
    addPart('outerwear', applyMat4(collar, torsoM));
  } else if (spec.outerwear === 'puffer') {
    // Inner long-sleeve shirt base
    const inner = loftRings([
      { y: -torsoH * 0.06, ring: chamferedRectRing(waistHalfW * 0.98, torsoD * 0.48, 0.24) },
      { y: torsoH * 0.95, ring: chamferedRectRing(shoulderHalfW * 0.92, torsoD * 0.5, 0.24) },
    ]);
    addPart('shirt', applyMat4(inner, torsoM));
    // 3 quilted horizontal puffer baffles
    for (let b = 0; b < 3; b++) {
      const y0 = torsoH * (0.0 + b * 0.32);
      const yMid = y0 + torsoH * 0.16;
      const y1 = y0 + torsoH * 0.31;
      const t = b / 2;
      const w = waistHalfW * (1.16 * (1 - t) + 1.06 * t) + (shoulderHalfW - waistHalfW) * t;
      const d = torsoD * 0.64;
      const baffle = loftRings([
        { y: y0, ring: chamferedRectRing(w * 0.92, d * 0.86, 0.28) },
        { y: yMid, ring: chamferedRectRing(w * 1.04, d, 0.28) },
        { y: y1, ring: chamferedRectRing(w * 0.94, d * 0.88, 0.28) },
      ]);
      addPart('outerwear', applyMat4(baffle, torsoM));
    }
    // High puffer collar
    const collar = loftRings([
      { y: torsoH * 0.94, ring: chamferedRectRing(shoulderHalfW * 0.54, torsoD * 0.46, 0.3) },
      { y: torsoH * 1.12, ring: chamferedRectRing(shoulderHalfW * 0.56, torsoD * 0.48, 0.3) },
    ]);
    addPart('outerwear', applyMat4(collar, torsoM));
  } else {
    // Clean tee
    const tee = loftRings([
      { y: -torsoH * 0.08, ring: chamferedRectRing(waistHalfW * 1.05, torsoD * 0.5, 0.26) },
      { y: torsoH * 0.88, ring: chamferedRectRing(shoulderHalfW * 0.98, torsoD * 0.52, 0.26) },
      { y: torsoH, ring: chamferedRectRing(shoulderHalfW * 0.8, torsoD * 0.44, 0.28) },
    ]);
    addPart('outerwear', applyMat4(tee, torsoM));
  }
}

function buildBackpack(addPart: Add, torsoM: M4, dims: Dims, spec: Figure): void {
  if (spec.backpack === 'none') return;
  const { torsoH, shoulderHalfW, torsoD } = dims;

  if (spec.backpack === 'daypack' || spec.backpack === 'courier') {
    const isCourier = spec.backpack === 'courier';
    const packW = shoulderHalfW * (isCourier ? 1.48 : 1.38);
    const packH = torsoH * (isCourier ? 1.06 : 0.82);
    const packD = torsoD * (isCourier ? 0.72 : 0.64);
    const packBaseY = torsoH * (isCourier ? 0.1 : 0.14);

    const packBody = loftRings([
      { y: packBaseY, ring: chamferedRectRing(packW * 0.5, packD * 0.5, 0.26) },
      { y: packBaseY + packH * 0.72, ring: chamferedRectRing(packW * 0.48, packD * 0.46, 0.26) },
      { y: packBaseY + packH, ring: chamferedRectRing(packW * (isCourier ? 0.46 : 0.36), packD * (isCourier ? 0.38 : 0.34), 0.28) },
    ]);
    const packM = mat4Multiply(torsoM, mat4Translate(0, 0, -(torsoD * 0.56 + packD * 0.46)));
    addPart('pack', applyMat4(packBody, packM));

    if (isCourier) {
      // Roll-top flap & buckle stripe
      const flap = facetedBox(packW * 0.92, torsoH * 0.14, packD * 0.82, { chamfer: 0.22 });
      addPart('accent', applyMat4(flap, mat4Multiply(packM, mat4Translate(0, packBaseY + packH * 0.96, -packD * 0.05))));
    } else {
      // Front lower pouch
      const pouch = facetedBox(packW * 0.76, packH * 0.38, packD * 0.34, { chamfer: 0.24 });
      addPart('accent', applyMat4(pouch, mat4Multiply(packM, mat4Translate(0, packBaseY + packH * 0.24, -packD * 0.52))));
    }

    // Shoulder straps over the front
    for (const side of [-1, 1]) {
      const strapFront = facetedBox(shoulderHalfW * 0.18, torsoH * 0.74, torsoD * 0.08);
      addPart('pack', applyMat4(strapFront, mat4Multiply(torsoM, mat4Translate(side * shoulderHalfW * 0.62, torsoH * 0.56, torsoD * 0.56))));
      const strapTop = facetedBox(shoulderHalfW * 0.18, torsoH * 0.09, torsoD * 1.18);
      addPart('pack', applyMat4(strapTop, mat4Multiply(torsoM, mat4Translate(side * shoulderHalfW * 0.62, torsoH * 0.97, 0))));
    }
  } else if (spec.backpack === 'messenger') {
    // Diagonal cross-body strap
    const strap = facetedBox(shoulderHalfW * 0.2, torsoH * 1.38, torsoD * 1.18, { chamfer: 0.15 });
    addPart('pack', applyMat4(strap, mat4Multiply(torsoM, mat4FromTRS({
      translate: [0, torsoH * 0.44, 0], rotate: [0, 0, 32],
    }))));
    // Hip satchel on character's right (-X)
    const bag = facetedBox(torsoD * 0.46, torsoH * 0.58, torsoD * 1.18, { chamfer: 0.22 });
    addPart('pack', applyMat4(bag, mat4Multiply(torsoM, mat4FromTRS({
      translate: [-(shoulderHalfW * 0.98 + torsoD * 0.16), -torsoH * 0.08, -torsoD * 0.08], rotate: [0, 0, -6],
    }))));
    const flap = facetedBox(torsoD * 0.5, torsoH * 0.22, torsoD * 1.2, { chamfer: 0.2 });
    addPart('accent', applyMat4(flap, mat4Multiply(torsoM, mat4FromTRS({
      translate: [-(shoulderHalfW * 0.98 + torsoD * 0.18), torsoH * 0.12, -torsoD * 0.08], rotate: [0, 0, -6],
    }))));
  }
}

function buildSkateboard(addPart: Add, boardM: M4, H: number): void {
  const deckLen = 0.46 * H; // ~81 cm
  const deckW = 0.125 * H; // ~22 cm
  const deckThick = 0.011 * H;
  const wheelR = 0.019 * H;
  const wheelW = 0.016 * H;
  const truckH = 0.026 * H;
  const wheelY = wheelR;
  const deckY = wheelY + truckH;

  // Flat deck center (along Z in board local space: +Z nose, -Z tail)
  const centerDeck = facetedBox(deckW, deckThick, deckLen * 0.64, { chamfer: 0.18 });
  addPart('accessory', applyMat4(centerDeck, mat4Multiply(boardM, mat4Translate(0, deckY, 0))));
  const grip = facetedBox(deckW * 0.94, deckThick * 0.35, deckLen * 0.62, { chamfer: 0.18 });
  addPart('grip', applyMat4(grip, mat4Multiply(boardM, mat4Translate(0, deckY + deckThick * 0.55, 0))));

  // Upturned nose & tail kicktails
  for (const dir of [-1, 1]) {
    const kickM = mat4Multiply(boardM, mat4FromTRS({
      translate: [0, deckY + deckThick * 0.5, dir * deckLen * 0.38],
      rotate: [dir * -18, 0, 0],
    }));
    const kick = facetedBox(deckW * 0.9, deckThick, deckLen * 0.22, { chamfer: 0.32 });
    addPart('accessory', applyMat4(kick, kickM));
    const kickGrip = facetedBox(deckW * 0.84, deckThick * 0.35, deckLen * 0.2, { chamfer: 0.32 });
    addPart('grip', applyMat4(kickGrip, mat4Multiply(kickM, mat4Translate(0, deckThick * 0.52, 0))));
  }

  // Two metallic trucks + 4 faceted wheels
  for (const dir of [-1, 1]) {
    const zTruck = dir * deckLen * 0.26;
    const baseplate = facetedBox(deckW * 0.38, truckH * 0.9, deckLen * 0.07);
    addPart('metal', applyMat4(baseplate, mat4Multiply(boardM, mat4Translate(0, deckY - truckH * 0.5, zTruck))));
    const axle = facetedBox(deckW * 0.96, wheelR * 0.45, wheelR * 0.45);
    addPart('metal', applyMat4(axle, mat4Multiply(boardM, mat4Translate(0, wheelY, zTruck))));
    for (const side of [-1, 1]) {
      const wheel = facetedPrism(wheelR, wheelR, wheelR, wheelR, wheelW, { sides: 6, origin: 'center' });
      const wheelM = mat4Multiply(boardM, mat4FromTRS({
        translate: [side * deckW * 0.44, wheelY, zTruck],
        rotate: [0, 0, 90],
      }));
      addPart('accessoryAccent', applyMat4(wheel, wheelM));
    }
  }
}

function buildCoffeeCup(addPart: Add, handM: M4, H: number): void {
  const cupH = 0.075 * H;
  const rBot = 0.017 * H;
  const rTop = 0.024 * H;
  // Held upright slightly forward of palm
  const cupM = mat4Multiply(handM, mat4FromTRS({
    translate: [0, -0.025 * H, 0.025 * H],
    rotate: [82, 0, 0],
  }));
  const body = facetedPrism(rBot, rBot, rTop, rTop, cupH, { sides: 8, origin: 'center' });
  addPart('accessory', applyMat4(body, cupM));
  const sleeve = facetedPrism(rBot * 1.12, rBot * 1.12, rTop * 0.94, rTop * 0.94, cupH * 0.44, { sides: 8, origin: 'center' });
  addPart('accessoryAccent', applyMat4(sleeve, mat4Multiply(cupM, mat4Translate(0, -cupH * 0.04, 0))));
  const lid = facetedPrism(rTop * 1.08, rTop * 1.08, rTop * 1.04, rTop * 1.04, cupH * 0.16, { sides: 8, origin: 'bottom' });
  addPart('accessory', applyMat4(lid, mat4Multiply(cupM, mat4Translate(0, cupH * 0.48, 0))));
}

function buildTote(addPart: Add, handM: M4, H: number): void {
  const bagW = 0.075 * H;
  const bagH = 0.21 * H;
  const bagD = 0.19 * H;
  const toteM = mat4Multiply(handM, mat4Translate(-0.02 * H, -0.14 * H, 0));
  const bag = facetedBox(bagW, bagH, bagD, { chamfer: 0.18 });
  addPart('accessory', applyMat4(bag, toteM));
  const stripe = facetedBox(bagW * 1.04, bagH * 0.22, bagD * 1.02, { chamfer: 0.18 });
  addPart('accessoryAccent', applyMat4(stripe, mat4Multiply(toteM, mat4Translate(0, bagH * 0.18, 0))));
  // Loop handles
  for (const dz of [-1, 1]) {
    const strap = facetedBox(bagW * 0.22, 0.095 * H, 0.014 * H);
    addPart('accessoryAccent', applyMat4(strap, mat4Multiply(toteM, mat4Translate(0, bagH * 0.68, dz * bagD * 0.26))));
  }
}

/**
 * Generates a complete, articulated PS2-era (early-2000s) low-poly character as Vim3D mesh descriptors.
 * Feet (or skateboard wheels) are automatically grounded cleanly at `baseY`.

/** The solids of a figure, each with its slot, standing with its lowest point at y = 0 (on its board, if it rides one). */
/** How high a figure's hips are when it stands: where it bends to sit, whatever its pose. */
export const hipHeight = (heightM: number): number => (0.062 + 0.228 + 0.232) * heightM;

export function figureSolids(spec: Figure): [string, Solid][] {
  const { build } = spec, rigged = false;
  const pose: Record<string, P> = Object.fromEntries(joints.map(joint => [joint, [...(spec.pose[joint] ?? [0, 0, 0])]]));
  const H = build.heightM;

  const dims = {
    H,
    footH: 0.062 * H,
    shinL: 0.228 * H,
    thighL: 0.232 * H,
    pelvisH: 0.078 * H,
    torsoH: 0.246 * H,
    neckH: 0.034 * H,
    headH: 0.12 * H * build.headScale,
    headW: 0.096 * H * build.headScale,
    headD: 0.104 * H * build.headScale,
    shoulderHalfW: 0.118 * H * build.shoulderScale,
    waistHalfW: 0.076 * H * build.shoulderScale,
    hipHalfW: 0.085 * H * build.shoulderScale,
    torsoD: 0.114 * H * build.torsoDepthScale,
    upperArmL: 0.166 * H,
    forearmL: 0.15 * H,
    handL: 0.06 * H,
    armR: 0.03 * H * build.limbScale,
    legR: 0.045 * H * build.limbScale,
  };

  // Compute skeleton joint hierarchy in character-local space (pelvis centered near hip height)
  const hipCenterY = dims.footH + dims.shinL + dims.thighL;
  const rootM = mat4Identity();
  const pelvisM = jointMatrix(rootM, [0, hipCenterY, 0], pose.pelvis);
  const torsoM = jointMatrix(pelvisM, [0, dims.pelvisH * 0.5, 0], pose.torso);
  const neckM = mat4Multiply(torsoM, mat4Translate(0, dims.torsoH, 0));
  const headM = jointMatrix(neckM, [0, dims.neckH, 0], pose.head);

  const buckets = new Map<string, { slot: string; part: string; list: Solid[] }>();
  const rig: Record<string, M4> = { body: rootM };
  let part = 'body';
  const addPart: Add = (slot, mesh) => {
    const key = rigged ? `${part}--${slot}` : slot;
    if (!buckets.has(key)) buckets.set(key, { slot, part, list: [] });
    buckets.get(key).list.push(mesh);
  };

  // Neck
  const neckMesh = facetedPrism(dims.headW * 0.24, dims.headD * 0.24, dims.headW * 0.22, dims.headD * 0.22, dims.neckH * 1.35, {
    sides: 6, origin: 'bottom',
  });
  addPart('skin', applyMat4(neckMesh, mat4Multiply(neckM, mat4Translate(0, -dims.neckH * 0.2, 0))));

  // Head, hair & hat
  buildHeadGeometry(addPart, headM, dims.headW, dims.headH, dims.headD, spec);
  buildHairAndHat(addPart, headM, dims.headW, dims.headH, dims.headD, spec);

  // Torso, outerwear & backpack
  buildTorsoAndOuterwear(addPart, torsoM, pelvisM, dims, spec);
  buildBackpack(addPart, torsoM, dims, spec);

  // Arms (left = +1/+X, right = -1/-X)
  const sleeveSlot = spec.outerwear === 'puffer' ? 'shirt' : 'outerwear';
  const shortSleeve = spec.outerwear === 'tee';
  const handMatrices: Record<string, M4> = {};

  for (const [sideName, sign, shRot, elRot] of [
    ['L', 1, pose.shoulderL, pose.elbowL],
    ['R', -1, pose.shoulderR, pose.elbowR],
  ] as [string, number, P, P][]) {
    const shM = jointMatrix(torsoM, [sign * (dims.shoulderHalfW + dims.armR * 0.45), dims.torsoH * 0.88, 0], shRot);
    part = `arm-${sideName.toLowerCase()}`;
    if (rigged) rig[part] = shM;
    const elM = jointMatrix(shM, [0, -dims.upperArmL, 0], elRot);
    const haM = mat4Multiply(elM, mat4Translate(0, -dims.forearmL, 0));
    handMatrices[sideName] = haM;

    // Sloped deltoid cap tucked seamlessly into shoulder joint for relaxed PS2 silhouette
    const upperR = dims.armR * (shortSleeve ? 1.0 : 1.14);
    const deltoid = facetedDome(upperR * 1.0, upperR * 0.65, upperR * 1.0, { sides: 6, bands: 2 });
    addPart(sleeveSlot, applyMat4(deltoid, mat4Multiply(shM, mat4Translate(0, -dims.armR * 0.08, 0))));
    if (shortSleeve) {
      const sleeve = facetedPrism(upperR * 1.12, upperR * 1.12, upperR * 1.22, upperR * 1.22, dims.upperArmL * 0.56, {
        sides: 6, origin: 'top',
      });
      addPart(sleeveSlot, applyMat4(sleeve, mat4Multiply(shM, mat4Translate(0, dims.armR * 0.35, 0))));
      const bareUpper = facetedPrism(dims.armR * 0.84, dims.armR * 0.84, dims.armR * 0.94, dims.armR * 0.94, dims.upperArmL * 0.56, {
        sides: 6, origin: 'top',
      });
      addPart('skin', applyMat4(bareUpper, mat4Multiply(shM, mat4Translate(0, -dims.upperArmL * 0.48, 0))));
    } else {
      const upper = facetedPrism(upperR * 0.9, upperR * 0.9, upperR * 1.08, upperR * 1.08, dims.upperArmL * 1.12, {
        sides: 6, origin: 'top',
      });
      addPart(sleeveSlot, applyMat4(upper, mat4Multiply(shM, mat4Translate(0, dims.armR * 0.35, 0))));
    }

    // Forearm (slightly overlapping elbow for continuous low-poly silhouette)
    const forearmSlot = shortSleeve ? 'skin' : sleeveSlot;
    const foreR = shortSleeve ? dims.armR * 0.8 : dims.armR * 0.98;
    const forearm = facetedPrism(foreR * 0.8, foreR * 0.8, foreR * 1.0, foreR * 1.0, dims.forearmL * 1.08, {
      sides: 6, origin: 'top',
    });
    addPart(forearmSlot, applyMat4(forearm, mat4Multiply(elM, mat4Translate(0, dims.armR * 0.25, 0))));

    // Sleeve cuff accent on long sleeves
    if (!shortSleeve) {
      const cuff = facetedPrism(foreR * 0.86, foreR * 0.86, foreR * 0.86, foreR * 0.86, dims.forearmL * 0.14, {
        sides: 6, origin: 'bottom',
      });
      addPart('accent', applyMat4(cuff, haM));
    }

    // Angular PS2 hand
    const hand = facetedBox(dims.armR * 1.2, dims.handL, dims.armR * 1.5, { origin: 'top', chamfer: 0.22 });
    addPart('skin', applyMat4(hand, haM));
  }

  // Legs (overlapping knee/hip seams + subtle Y2K baggy trouser cuff) & chunky sneakers/boots
  const footCenters: P[] = [];
  for (const [sign, hipRot, kneeRot, ankleRot] of [
    [1, pose.hipL, pose.kneeL, pose.ankleL],
    [-1, pose.hipR, pose.kneeR, pose.ankleR],
  ] as [number, P, P, P][]) {
    const hipM = jointMatrix(pelvisM, [sign * dims.hipHalfW * 0.62, -dims.pelvisH * 0.3, 0], hipRot);
    const kneeM = jointMatrix(hipM, [0, -dims.thighL, 0], kneeRot);
    const ankleM = jointMatrix(kneeM, [0, -dims.shinL, 0], ankleRot);

    const side = sign === 1 ? 'l' : 'r';
    part = `thigh-${side}`;
    if (rigged) rig[part] = hipM;
    const thigh = facetedPrism(dims.legR * 0.94, dims.legR * 0.96, dims.legR * 1.15, dims.legR * 1.16, dims.thighL * 1.12, {
      sides: 6, origin: 'top',
    });
    addPart('pants', applyMat4(thigh, mat4Multiply(hipM, mat4Translate(0, dims.legR * 0.4, 0))));

    // Relaxed Y2K baggy trouser flare at bottom of shin
    part = `shin-${side}`;
    if (rigged) rig[part] = kneeM;
    const shin = facetedPrism(dims.legR * 1.02, dims.legR * 1.06, dims.legR * 0.96, dims.legR * 0.98, dims.shinL * 1.1, {
      sides: 6, origin: 'top',
    });
    addPart('pants', applyMat4(shin, mat4Multiply(kneeM, mat4Translate(0, dims.legR * 0.4, 0))));

    // Shoe upper & sole
    const shoeW = dims.legR * 1.68;
    const shoeD = dims.legR * 3.15;
    const soleH = dims.footH * 0.34;
    const upperH = dims.footH * 0.66;
    const footOffsetZ = shoeD * 0.2;

    const soleM = mat4Multiply(ankleM, mat4Translate(0, -dims.footH, footOffsetZ));
    footCenters.push([soleM[12], soleM[13], soleM[14]]);
    const sole = facetedBox(shoeW, soleH, shoeD, { origin: 'bottom', chamfer: 0.2 });
    addPart('sole', applyMat4(sole, soleM));

    const upper = loftRings([
      { y: -dims.footH + soleH, ring: chamferedRectRing(shoeW * 0.48, shoeD * 0.48, 0.24, 0, footOffsetZ) },
      { y: -dims.footH + soleH + upperH * 0.58, ring: chamferedRectRing(shoeW * 0.44, shoeD * 0.42, 0.26, 0, footOffsetZ * 0.85) },
      { y: 0, ring: chamferedRectRing(dims.legR * 0.76, dims.legR * 0.82, 0.26, 0, 0) },
    ]);
    addPart('shoes', applyMat4(upper, ankleM));
  }

  // Hand / riding accessories
  part = spec.accessory === 'skateboard-carry' ? 'arm-l' : 'arm-r';
  if (spec.accessory === 'coffee-cup') {
    buildCoffeeCup(addPart, handMatrices.R, H);
  } else if (spec.accessory === 'tote') {
    buildTote(addPart, handMatrices.R, H);
  } else if (spec.accessory === 'skateboard-carry') {
    const carryM = mat4Multiply(handMatrices.L, mat4FromTRS({
      translate: [-0.032 * H, -0.035 * H, 0.01 * H],
      rotate: [14, 6, -82],
    }));
    buildSkateboard(addPart, carryM, H);
  }

  // The lowest point of the body stands on the ground, or on the deck of the board it rides.
  let minY = Infinity;
  for (const { list } of buckets.values()) for (const mesh of list) for (let i = 1; i < mesh.positions.length; i += 3) minY = Math.min(minY, mesh.positions[i]);
  const riding = spec.accessory === 'skateboard-ride', lift = mat4Translate(0, (riding ? (0.019 + 0.026 + 0.006) * H : 0) - minY, 0);
  const solids: [string, Solid][] = [];
  for (const { slot, list } of buckets.values()) for (const mesh of list) solids.push([slot, applyMat4(mesh, lift)]);
  if (riding) {
    // The board lies under both feet, turned the way they stand.
    const [fL, fR] = footCenters, turn = (Math.atan2(fL[0] - fR[0], fL[2] - fR[2]) * 180) / Math.PI;
    buildSkateboard((slot, mesh) => solids.push([slot, mesh]), mat4Multiply(mat4Translate((fL[0] + fR[0]) / 2, 0, (fL[2] + fR[2]) / 2), mat4RotateY(turn)), H);
  }
  return solids;
}
