// A package of this project's own: one node, geo:crate, with two kinds.
// Use it with: vim3d view own/crates.vim3d --use own/crates.mjs
//
// The module imports nothing. It is given Vim3D's kit, which is what every asset package is written with, so the
// same file runs in the tool and in the browser. Save it while `vim3d view` is open and the picture changes.
export default function crates(base, { kit }) {
  const { made, partNodeTypes, setUp, withNodes } = kit;

  // Kinds are data: a scene asks for one by name, or lays a definition over one.
  const kinds = {
    small: { about: 'A small crate.', numbers: { size: 0.4 } },
    large: { about: 'A large crate with its lid off.', numbers: { size: 0.9 }, choices: { lid: 'open' } },
  };
  const colors = { color: '#9a7b4f', band: '#5d4a30' };

  function crate(props, node) {
    const { read, tone, pick, mesh } = setUp(props, node, kinds, colors, 'invalid-crate');
    const size = read('size', 0.1, 5), open = pick('lid', ['shut', 'open']) === 'open', half = size / 2, rim = size * 0.06;
    mesh.box([-half, 0, -half], [half, size, half], tone('color'), false, open ? 't' : '');
    // A band round the top and one round the bottom.
    for (const y of [0, size - rim * 2]) {
      mesh.box([-half - rim, y, -half - rim], [half + rim, y + rim * 2, -half], tone('band'));
      mesh.box([-half - rim, y, half], [half + rim, y + rim * 2, half + rim], tone('band'));
      mesh.box([-half - rim, y, -half], [-half, y + rim * 2, half], tone('band'));
      mesh.box([half, y, -half], [half + rim, y + rim * 2, half], tone('band'));
    }
    return made(mesh);
  }

  return withNodes(base, partNodeTypes([{
    type: 'geo:crate', group: 'boxes', about: 'A wooden crate, standing on the ground about the origin.',
    kinds, choices: { lid: ['shut', 'open'] }, colors,
    make: (props, node) => ({ geometry: crate(props, node) }),
  }]));
}
