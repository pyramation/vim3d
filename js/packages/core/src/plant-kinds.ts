/**
 * The plants `geo:plant` knows by name. Each is a definition a scene could have written itself: a skeleton
 * (an L-system), stems and leaves, over a few numbers. Lengths are in scene units.
 */
export const plantKinds: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  // A branching tree: a leader that carries on up, throwing a pair of forking boughs at each step.
  tree: {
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
      generations: 14, angle: 25, step: 1,
    },
    stems: { radius: 1, sides: 7, color: '#5b4632', thinColor: '#4f5a2c', thin: 'thickness*0.09' },
    leaves: { L: { length: 'leaf', width: 'leaf*0.5', arch: 30, fold: 0.25, shape: 'ovate', color: '#2f6b2a',
      tipColor: '#4f8a34', vary: { length: 0.25, arch: 0.5, twist: 25, shade: 0.2 } } },
  },
  // A conifer: one straight leader with whorls of drooping boughs, shorter toward the top.
  conifer: {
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
    stems: { radius: 1, sides: 6, color: '#4e3b2a', thinColor: '#3f4a2a', thin: 'thickness*0.2' },
    leaves: { N: { length: 'needle*2.2', width: 'needle*0.9', arch: 12, fold: 0.5, shape: 'sword', segments: 2,
      color: '#1f4a2c', tipColor: '#2f6a3a', vary: { length: 0.3, twist: 30, shade: 0.25 } } },
  },
  // A palm: a bare trunk with a crown of fronds, each a rib that arches over with leaflets down both sides.
  palm: {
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
    stems: { radius: 1, sides: 8, color: '#7a6a55', thinColor: '#5f7a34', thin: 'thickness*0.3' },
    leaves: { P: { length: 'leaflet', width: 'leaflet*0.16', arch: 38, fold: 0.5, shape: 'sword', segments: 3,
      color: '#3f7a2f', tipColor: '#5f9a3a', vary: { length: 0.2, arch: 0.4, twist: 12, shade: 0.18 } } },
  },
  // A shrub: several stems from the ground, forking low, leafy all the way up.
  shrub: {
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
};
