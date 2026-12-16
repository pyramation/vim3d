/**
 * The plants `geo:plant` knows by name. Each is a definition a scene could have written itself: a skeleton
 * (an L-system), stems and leaves, over a few numbers. Lengths are in scene units. `about` says what the plant
 * is; nothing reads it but the catalogue.
 */
export const plantKinds: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  // A branching tree: a leader that carries on up, throwing a pair of forking boughs at each step.
  tree: {
    about: 'A branching tree: a leader that carries on up, throwing a pair of forking boughs at each step, in leaf to the tips.',
    params: {
      height: { default: 6, min: 0.5, max: 40 }, spread: { default: 4.5, min: 0.3, max: 30 },
      age: { default: 6, min: 2, max: 7 }, thickness: { default: 0.2, min: 0.01, max: 2 },
    },
    derive: { lean: 'clamp(30 + spread/height*30, 25, 70)', leaf: 'clamp(height*0.045, 0.03, 0.5)' },
    skeleton: {
      axiom: '^(90)!(${thickness})F(1.6)/(40)A(${age})',
      rules: [
        'A(n) ? n > 1 = !(n*${thickness*0.85/age})F(n*0.1)F(0.4)[&(${lean})~(10)B(n-1)]/(137.5)[&(${lean})~(10)B(n-1)]/(137.5)~(6)A(n-1)',
        'A(n) ? n <= 1 = T',
        'B(n) ? n > 1 = !(n*${thickness*0.5/age})F(n*0.08)F(0.42)[+(62)L]/(137.5)[+(62)L]F(0.2)[+(30)~(14)B(n-1)]/(80)[-(30)~(14)B(n-1)]^(10)L',
        'B(n) ? n <= 1 = T',
        'T = !(${thickness*0.06})F(0.3)[+(55)L]/(72)[+(55)L]/(72)[+(55)L]/(72)[+(55)L]/(72)[+(55)L]F(0.12)[+(35)L][-(35)L]L',
      ],
      generations: 14, angle: 25, step: 1, gravity: 0.6, sag: 40,
    },
    stems: { radius: 1, exponent: 2.3, tip: 'thickness*0.05', sides: 10, color: '#6a5540', barkColor: '#3a2c20', bark: 0.22, ridges: 7, flare: 0.6,
      thinColor: '#4f5a2c', thin: 'thickness*0.09' },
    leaves: { L: { length: 'leaf', width: 'leaf*0.5', arch: 30, fold: 0.25, shape: 'ovate', color: '#2f6b2a',
      tipColor: '#4f8a34', ribColor: '#7fa04a', veins: 4, vary: { length: 0.25, arch: 0.5, twist: 25, shade: 0.2 } } },
  },
  // An oak: a broad crown grown by competing for space, on a short thick trunk.
  oak: {
    about: 'An oak: a broad crown on a short thick trunk. The crown is grown by its twigs competing for space, so no two are alike and none is even.',
    params: {
      height: { default: 8, min: 1, max: 40 }, spread: { default: 9, min: 1, max: 40 },
      age: { default: 6, min: 2, max: 8 }, thickness: { default: 0.38, min: 0.02, max: 3 },
    },
    derive: { leaf: 'clamp(height*0.05, 0.03, 0.6)' },
    skeleton: { crown: { shape: 'round', trunk: 0.22, points: 'age*350', step: 'height*0.022', lift: -0.05 }, sag: 14 },
    stems: { radius: 1, exponent: 2.4, tip: 'thickness*0.035', sides: 10, color: '#6a5a48', barkColor: '#2e2620', bark: 0.3,
      ridges: 12, flare: 0.7, thinColor: '#55602c', thin: 'thickness*0.07' },
    leaves: { L: { length: 'leaf', width: 'leaf*0.55', arch: 25, fold: 0.2, shape: 'ovate', segments: 3,
      color: '#2f6b2a', tipColor: '#4f8a34', veins: 5, vary: { length: 0.3, arch: 0.5, twist: 30, shade: 0.25 } } },
  },
  // A conifer: one straight leader with whorls of drooping boughs, shorter toward the top.
  conifer: {
    about: 'A conifer: one straight leader with whorls of drooping boughs, shorter toward the top, in needles.',
    params: {
      height: { default: 8, min: 0.5, max: 50 }, spread: { default: 3, min: 0.2, max: 20 },
      age: { default: 9, min: 3, max: 10 }, thickness: { default: 0.16, min: 0.01, max: 2 },
    },
    derive: { rise: 'height*0.86/(age+1)', bough: 'spread*0.5/age', needle: 'clamp(spread*0.07, 0.03, 0.5)' },
    skeleton: {
      axiom: '^(90)!(${thickness})F(${height*0.14})A(${age})',
      rules: [
        'A(n) ? n > 0 = !(n*${thickness*0.9/age})F(${rise})[&(104)~(9)W(n)]/(60)[&(104)~(9)W(n)]/(60)[&(104)~(9)W(n)]/(60)[&(104)~(9)W(n)]/(60)[&(104)~(9)W(n)]/(60)[&(104)~(9)W(n)]/(37)A(n-1)',
        'A(n) ? n <= 0 = !(${thickness*0.08})F(${rise})N(0.6)',
        'W(n) = !(${thickness*0.16})G(n)',
        'G(n) ? n > 0 = F(${bough})[+(52)H][-(52)H]&(4)G(n-2)',
        'G(n) ? n <= 0 = F(${bough*0.5})[+(40)N][-(40)N]N',
        'H = F(${bough*0.55})[+(45)N][-(45)N]F(${bough*0.3})N',
      ],
      generations: 16, angle: 25, step: 1,
    },
    stems: { radius: 1, sides: 8, color: '#5a4532', barkColor: '#33261b', bark: 0.2, pattern: 'plates', flare: 0.4,
      thinColor: '#3f4a2a', thin: 'thickness*0.2' },
    leaves: { N: { length: 'needle*2.2', width: 'needle*0.9', arch: 12, fold: 0.5, venation: 'parallel', veins: 3, shape: 'sword', segments: 2,
      color: '#1f4a2c', tipColor: '#2f6a3a', vary: { length: 0.3, twist: 30, shade: 0.25 } } },
  },
  // A palm: a bare trunk with a crown of fronds, each a rib that arches over with leaflets down both sides.
  palm: {
    about: 'A palm: a bare trunk with a crown of fronds, each a rib that arches over with leaflets down both sides.',
    params: {
      height: { default: 7, min: 0.4, max: 30 }, spread: { default: 4.5, min: 0.3, max: 16 },
      age: { default: 14, min: 4, max: 16 }, thickness: { default: 0.16, min: 0.01, max: 1 },
    },
    derive: { trunk: 'height*0.72', pairs: 12, seg: 'spread*0.56/pairs', leaflet: 'spread*0.2' },
    skeleton: {
      axiom: '^(90)!(${thickness*1.25})F(${trunk*0.1})!(${thickness})F(${trunk*0.8})!(${thickness*1.1})F(${trunk*0.1})C(${age})',
      rules: [
        // Two fronds a generation, and two pairs of leaflets, to stay inside the limit on generations.
        'C(n) ? n > 0 = [&(8)&(n*5)~(8)!(${thickness*0.14})R(${pairs})]/(137.5)[&(3)&(n*5)~(8)!(${thickness*0.14})R(${pairs})]/(137.5)C(n-2)',
        'C(n) ? n <= 0 = [!(${thickness*0.14})R(${pairs})]',
        'R(n) ? n > 0 = F(${seg})&(${96/pairs})[+(62)P][-(62)P]F(${seg})&(${96/pairs})[+(62)P][-(62)P]R(n-2)',
        'R(n) ? n <= 0 = P',
      ],
      generations: 16, angle: 25, step: 1,
    },
    stems: { radius: 1, sides: 10, color: '#8a7a64', barkColor: '#5a4c3c', bark: 0.12, pattern: 'bands', ridges: 6, flare: 0.5,
      thinColor: '#5f7a34', thin: 'thickness*0.3' },
    leaves: { P: { length: 'leaflet', width: 'leaflet*0.16', arch: 38, fold: 0.5, venation: 'parallel', veins: 3, shape: 'sword', segments: 3,
      color: '#3f7a2f', tipColor: '#5f9a3a', vary: { length: 0.2, arch: 0.4, twist: 12, shade: 0.18 } } },
  },
  // A shrub: several stems from the ground, forking low, leafy all the way up.
  shrub: {
    about: 'A shrub: several stems from the ground, forking low, leafy all the way up.',
    params: {
      height: { default: 1.4, min: 0.1, max: 6 }, spread: { default: 1.6, min: 0.1, max: 8 },
      age: { default: 4, min: 1, max: 6 }, thickness: { default: 0.03, min: 0.003, max: 0.4 },
    },
    derive: { seg: 'height*0.36', lean: 'clamp(spread/height*30, 12, 55)', leaf: 'clamp(height*0.16, 0.02, 0.4)' },
    skeleton: {
      axiom: '^(90)[&(${lean})S(${age})]/(72)[&(${lean})S(${age})]/(72)[&(${lean})S(${age})]/(72)[&(${lean})S(${age})]/(72)[&(${lean})S(${age})]',
      rules: [
        'S(n) ? n > 0 = !(n*${thickness/age})~(14)F(n*${seg/age})[+(38)L]/(137.5)[+(38)L][&(32)S(n-1)]/(120)^(14)S(n-1)',
        'S(n) ? n <= 0 = L',
      ],
      generations: 7, angle: 25, step: 1,
    },
    stems: { radius: 1, sides: 5, color: '#5a4a34', thinColor: '#55692f', thin: 'thickness*0.45' },
    leaves: { L: { length: 'leaf', width: 'leaf*0.42', arch: 25, fold: 0.3, shape: 'lance', color: '#33702c',
      tipColor: '#5a9438', vary: { length: 0.3, arch: 0.5, twist: 30, shade: 0.22 } } },
  },
  // A weeping tree: boughs that reach out, then long thin withes that hang under their own weight.
  willow: {
    about: 'A weeping tree: boughs that reach out, then long thin withes that hang under their own weight.',
    params: {
      height: { default: 8, min: 1, max: 30 }, spread: { default: 8, min: 0.5, max: 30 },
      age: { default: 5, min: 3, max: 6 }, thickness: { default: 0.3, min: 0.02, max: 2 },
    },
    derive: { lean: 'clamp(34 + spread/height*24, 30, 70)', leaf: 'clamp(height*0.035, 0.03, 0.4)' },
    skeleton: {
      axiom: '^(90)!(${thickness})F(1.5)/(30)A(${age})',
      rules: [
        'A(n) ? n > 1 = !(n*${thickness*0.8/age})F(n*0.12)F(0.35)[&(${lean})~(12)B(n-1)]/(137.5)[&(${lean})~(12)B(n-1)]/(137.5)~(6)A(n-1)',
        'A(n) ? n <= 1 = [&(40)W(10)]/(120)[&(40)W(10)]/(120)[&(40)W(10)]',
        'B(n) ? n > 1 = !(n*${thickness*0.45/age})F(n*0.1)F(0.4)[&(30)W(12)]/(90)[+(32)~(14)B(n-1)]/(80)[-(32)~(14)B(n-1)]',
        'B(n) ? n <= 1 = [W(12)]/(120)[&(30)W(10)]',
        'W(n) ? n > 0 = !(${thickness*0.03})F(0.2)[+(40)L]/(180)F(0.2)[+(40)L]/(47)W(n-2)',
        'W(n) ? n <= 0 = L',
      ],
      generations: 16, angle: 25, step: 1, gravity: 13,
    },
    stems: { radius: 1, sides: 10, color: '#6b5a44', barkColor: '#3b3024', bark: 0.25, ridges: 8, flare: 0.7,
      thinColor: '#8a8f3a', thin: 'thickness*0.05' },
    leaves: { L: { length: 'leaf', width: 'leaf*0.16', arch: 25, fold: 0.3, venation: 'parallel', veins: 3, shape: 'lance', segments: 3, color: '#5f8a34',
      tipColor: '#8aa84a', vary: { length: 0.3, arch: 0.6, twist: 30, shade: 0.2 } } },
  },
  // A tree in flower: the branching tree, with blossom at every shoot and only a few young leaves.
  blossom: {
    about: 'A tree in flower: the branching tree, with blossom at every shoot and only a few young leaves.',
    params: {
      height: { default: 5, min: 0.5, max: 20 }, spread: { default: 5, min: 0.3, max: 20 },
      age: { default: 6, min: 2, max: 7 }, thickness: { default: 0.16, min: 0.01, max: 1.5 },
    },
    derive: { lean: 'clamp(34 + spread/height*30, 28, 72)', leaf: 'clamp(height*0.04, 0.02, 0.4)' },
    skeleton: {
      axiom: '^(90)!(${thickness})F(1.2)/(40)A(${age})',
      rules: [
        'A(n) ? n > 1 = !(n*${thickness*0.85/age})F(n*0.1)F(0.4)[&(${lean})~(10)B(n-1)]/(137.5)[&(${lean})~(10)B(n-1)]/(137.5)~(6)A(n-1)',
        'A(n) ? n <= 1 = T',
        'B(n) ? n > 1 = !(n*${thickness*0.5/age})F(n*0.08)F(0.42)[+(62)X]/(137.5)[+(62)X]F(0.2)[+(30)~(14)B(n-1)]/(80)[-(30)~(14)B(n-1)]^(10)X',
        'B(n) ? n <= 1 = T',
        'T = !(${thickness*0.06})F(0.3)[+(55)X]/(72)[+(55)L]/(72)[+(55)X]/(72)[+(55)X]/(72)[+(55)X]F(0.12)[+(35)X][-(35)L]X',
      ],
      generations: 14, angle: 25, step: 1, gravity: 0.5, sag: 30,
    },
    stems: { radius: 1, exponent: 2.3, tip: 'thickness*0.05', sides: 9, color: '#5a4038', barkColor: '#2f2220', bark: 0.18, ridges: 0, pattern: 'smooth', flare: 0.5,
      thinColor: '#6a4a3a', thin: 'thickness*0.09' },
    leaves: {
      L: { length: 'leaf', width: 'leaf*0.45', arch: 25, shape: 'ovate', color: '#6a9a3a', tipColor: '#9a7a3a',
        vary: { length: 0.3, twist: 25, shade: 0.2 } },
      X: { type: 'geo:flower', petals: 5, length: 'leaf*0.55', width: 'leaf*0.42', open: 62, curl: 18, center: 'leaf*0.1',
        color: '#f7c9d6', tipColor: '#fbe6ec', centerColor: '#c0506a' },
    },
  },
  // A fruit tree: a short trunk, a round leafy head, and fruit hanging in it.
  citrus: {
    about: 'A fruit tree: a short trunk, a round leafy head, and fruit hanging in it.',
    params: {
      height: { default: 3, min: 0.3, max: 10 }, spread: { default: 2.6, min: 0.2, max: 10 },
      age: { default: 5, min: 2, max: 6 }, thickness: { default: 0.09, min: 0.008, max: 0.8 },
    },
    derive: { leaf: 'clamp(height*0.055, 0.02, 0.3)', fruit: 'clamp(height*0.03, 0.015, 0.14)' },
    skeleton: {
      axiom: '^(90)!(${thickness})F(1)/(20)[&(38)S(${age})]/(120)[&(38)S(${age})]/(120)[&(38)S(${age})]/(60)[&(8)S(${age})]',
      rules: [
        'S(n) ? n > 0 = !(n*${thickness*0.55/age})~(14)F(n*0.07)F(0.2)[+(48)L]/(137.5)[+(48)L]/(137.5)[+(60)Q][&(34)S(n-1)]/(120)^(16)S(n-1) : 0.35',
        'S(n) ? n > 0 = !(n*${thickness*0.55/age})~(14)F(n*0.07)F(0.2)[+(48)L]/(137.5)[+(48)L][&(34)S(n-1)]/(120)^(16)S(n-1) : 0.65',
        'S(n) ? n <= 0 = [+(40)L]/(120)[+(40)L]/(120)[+(40)L]L',
      ],
      generations: 8, angle: 25, step: 1, sag: 30,
    },
    stems: { radius: 1, exponent: 2.3, tip: 'thickness*0.06', sides: 8, color: '#6a5a44', barkColor: '#40352a', bark: 0.15, flare: 0.4,
      thinColor: '#55692f', thin: 'thickness*0.2' },
    leaves: {
      L: { length: 'leaf', width: 'leaf*0.5', arch: 22, fold: 0.3, shape: 'ovate', color: '#24602a', tipColor: '#3f8a38',
        ribColor: '#6a9a4a', vary: { length: 0.25, arch: 0.5, twist: 25, shade: 0.2 } },
      Q: { type: 'geo:fruit', size: 'fruit', stalk: 'fruit*0.2', color: '#f08a1c', tipColor: '#e0a030' },
    },
  },
  // A flowering herb: a few leafy stalks from the ground that reach for the light, each ending in a flower.
  flower: {
    about: 'A flowering herb: a few leafy stalks from the ground that reach for the light, each ending in a flower.',
    params: {
      height: { default: 0.7, min: 0.05, max: 3 }, spread: { default: 0.5, min: 0.04, max: 2 },
      age: { default: 4, min: 1, max: 9 }, thickness: { default: 0.008, min: 0.001, max: 0.06 },
    },
    derive: { lean: 'clamp(spread/height*40, 6, 50)', leaf: 'height*0.24', head: 'clamp(height*0.11, 0.01, 0.3)' },
    skeleton: {
      axiom: '^(90)S(${age})',
      rules: [
        'S(n) ? n > 0 = [&(${lean})~(12)!(${thickness})G(6)]/(137.5)S(n-1)',
        'G(n) ? n > 1 = F(0.2)[+(52)L(n)]/(137.5)~(7)G(n-1)',
        'G(n) ? n <= 1 = F(0.25)&(24)X',
      ],
      generations: 16, angle: 25, step: 1, gravity: -5,
    },
    stems: { radius: 1, sides: 5, color: '#4f7a34' },
    leaves: {
      L: { length: 'leaf*0.22', width: 'leaf*0.3', arch: 40, fold: 0.25, shape: 'lance', color: '#3a7a30', tipColor: '#5a9a3a',
        ribColor: '#7fae5a', vary: { length: 0.2, arch: 0.4, twist: 20, shade: 0.15 } },
      X: { type: 'geo:flower', petals: 13, length: 'head', width: 'head*0.3', open: 78, curl: 22, layers: 2, center: 'head*0.42',
        shape: 'strap', color: '#f6f2e6', tipColor: '#ffffff', centerColor: '#e8b020' },
    },
  },
  // Grass: a tuft of blades from one point, each arching over.
  grass: {
    about: 'Grass: a tuft of blades from one point, each arching over.',
    params: {
      height: { default: 0.45, min: 0.03, max: 3 }, spread: { default: 0.5, min: 0.03, max: 3 },
      age: { default: 30, min: 6, max: 45 }, thickness: { default: 0.012, min: 0.002, max: 0.08 },
    },
    derive: { lean: 'clamp(spread/height*22, 4, 40)' },
    fit: false,
    skeleton: {
      axiom: '^(90)C(${age})',
      rules: [
        'C(n) ? n > 0 = [&(3)&(n*${lean/age})~(25)B][/(137.5)&(n*${lean/age})~(25)B(0.8)][/(275)&(6)&(n*${lean/age})~(25)B(0.65)]/(52.5)C(n-3)',
      ],
      generations: 16, angle: 25, step: 1,
    },
    leaves: { B: { length: 'height*1.15', width: 'thickness', arch: 55, fold: 0.6, venation: 'parallel', veins: 3, shape: 'needle', segments: 6, color: '#3f7a2c',
      tipColor: '#9aa84a', vary: { length: 0.3, arch: 0.6, twist: 40, shade: 0.2 } } },
  },
  // A tropical foliage plant: long stalks from the ground, each holding one big split leaf.
  tropical: {
    about: 'A tropical foliage plant: long stalks from the ground, each holding one big split leaf.',
    params: {
      height: { default: 1.4, min: 0.1, max: 5 }, spread: { default: 1.6, min: 0.1, max: 6 },
      age: { default: 8, min: 3, max: 12 }, thickness: { default: 0.014, min: 0.002, max: 0.1 },
    },
    derive: { leaf: 'clamp(spread*0.36, 0.03, 1.4)' },
    skeleton: {
      axiom: '^(90)C(${age})',
      rules: [
        'C(n) ? n > 0 = [&(6)&(n*6)~(10)!(${thickness})F(0.5)&(8)F(0.5)&(8)!(${thickness*0.7})F(0.4)&(38)M]/(137.5)C(n-1)',
      ],
      generations: 14, angle: 25, step: 1, gravity: 2,
    },
    stems: { radius: 1, sides: 6, color: '#4f7a34' },
    leaves: { M: { length: 'leaf', width: 'leaf*0.9', arch: 28, fold: 0.18, shape: 'heart', lobes: 4, lobeDepth: 0.7, holes: 0.5, wave: 0.03,
      color: '#2f7a3a', tipColor: '#3f8f40', ribColor: '#a8cc6a', veins: 5, vary: { length: 0.25, arch: 0.4, twist: 14, shade: 0.15 } } },
  },
  // Bamboo: a clump of jointed canes, bare below and leafy above, that lean a little under their own weight.
  bamboo: {
    about: 'Bamboo: a clump of jointed canes, bare below and leafy above, that lean a little under their own weight.',
    params: {
      height: { default: 5, min: 0.3, max: 20 }, spread: { default: 1.8, min: 0.1, max: 8 },
      age: { default: 5, min: 1, max: 6 }, thickness: { default: 0.035, min: 0.003, max: 0.15 },
    },
    derive: { leaf: 'clamp(height*0.05, 0.03, 0.3)' },
    skeleton: {
      axiom: 'S(${age})',
      rules: [
        'S(n) ? n > 0 = [+(n*137.5)f(n*${0.9/age})^(90)~(5)!(${thickness})J(4)]S(n-1)',
        'J(n) ? n > 0 = F(1)!(${thickness*1.3})F(0.04)!(${thickness})F(1)!(${thickness*1.3})F(0.04)!(${thickness})J(n-2)',
        'J(n) ? n <= 0 = K(5)',
        'K(n) ? n > 0 = F(0.9)!(${thickness*1.3})F(0.04)!(n*${thickness*0.19})[/(n*97)&(58)~(25)T]/(180)[/(n*97)&(52)~(25)T]K(n-1)',
        'K(n) ? n <= 0 = T',
        'T = !(${thickness*0.12})F(0.35)[+(40)L]/(140)[+(40)L]/(140)[+(40)L]F(0.25)[+(30)L]/(180)[+(30)L]L',
      ],
      generations: 16, angle: 25, step: 1, gravity: 2.5,
    },
    stems: { radius: 1, sides: 8, color: '#8aa23a', thinColor: '#6f8a34', thin: 'thickness*0.3' },
    leaves: { L: { length: 'leaf', width: 'leaf*0.16', arch: 28, fold: 0.35, venation: 'parallel', veins: 3, shape: 'lance', segments: 3, color: '#4f8a30',
      tipColor: '#86a84a', vary: { length: 0.3, arch: 0.6, twist: 30, shade: 0.2 } } },
  },
};
