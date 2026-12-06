import { compileScene, evaluateFrame, type Result } from '@vim3d/core';
import { Mesh, Raycaster, Vector3 } from 'three';

import { createExtrudeGeometry, Vim3DThreeScene } from '../dist/index.js';
import { type OpeningLayout, planOpenings } from '../dist/openings.js';

const layout: OpeningLayout = {
  floors: 3, floor_height: 3, width: 0.85, height: 1.5, sill: 0.8, spacing: 2.5, margin: 0.1, depth: 0.3,
  min_facet_width: 1.1, mode: 'cut',
};
const footprint = [[-4, -2.5], [4, -2.5], [4, 2.5], [1.7, 2.5], [0.9, 3.3], [-0.9, 3.3], [-1.7, 2.5], [-4, 2.5]];

test('centers the same number of openings on each facet per floor, including both bay angles', () => {
  const mesh = new Mesh(createExtrudeGeometry(footprint, 9));
  const windows = planOpenings(mesh, layout);
  const key = (normal: Vector3) => JSON.stringify(normal.toArray().map(v => Math.round(v * 100)));
  const byNormalAndFloor = new Map<string, number>();
  for (const { normal, position } of windows) {
    const floor = Math.round((position.y - layout.sill - layout.height / 2) / layout.floor_height);
    const id = key(normal) + '/' + floor;
    byNormalAndFloor.set(id, (byNormalAndFloor.get(id) ?? 0) + 1);
  }
  expect(windows).toHaveLength(36);
  for (let floor = 0; floor < 3; floor++) {
    expect(byNormalAndFloor.get('[0,0,-100]/' + floor)).toBe(3);
    expect(byNormalAndFloor.get('[0,0,100]/' + floor)).toBe(3);
    expect(byNormalAndFloor.get('[100,0,0]/' + floor)).toBe(2);
    expect(byNormalAndFloor.get('[-100,0,0]/' + floor)).toBe(2);
    expect(byNormalAndFloor.get('[71,0,71]/' + floor)).toBe(1);
    expect(byNormalAndFloor.get('[-71,0,71]/' + floor)).toBe(1);
  }
  const back = windows.filter(window => window.normal.z === -1 && window.position.y < 3);
  expect(back.map(window => window.position.x).sort((a, b) => a - b)).toEqual([-2.5, 0, 2.5]);
  expect(planOpenings(mesh, { ...layout, min_facet_width: 1.2 })).toHaveLength(30);
  expect(planOpenings(mesh, layout)).toEqual(windows);
  mesh.geometry.dispose();
});

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

test.each(['cut', 'inset'])('renders automatic and explicit openings together in %s mode', mode => {
  const text = [
    'node /geo/wall geo:extrude', 'set footprint [[-3,-0.3],[3,-0.3],[3,0.3],[-3,0.3]]', 'set height 3',
    'node /geo/manual geo:box', 'set width 0.8', 'set height 1.2', 'set depth 1.2',
    'node /geo/move geo:transform', 'connect /geo/manual/geometry /geo/move/geometry',
    'expr /geo/move/tx "-2.2"', 'expr /geo/move/ty "1.55"',
    'node /geo/windows geo:openings', 'set spacing 8', 'set margin 0.5', `set mode ${mode}`,
    'connect /geo/wall/geometry /geo/windows/base', 'connect /geo/move/geometry /geo/windows/cutters',
    'add geo', 'name building', 'connect /geo/windows/geometry /obj/building/geometry',
  ].join('\n');
  const scene = value(compileScene({ path: 'memory', text }));
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const building = adapter.getObject('/obj/building');
  expect(building.children).toHaveLength(1);
  const hits = (x: number, y: number) => new Raycaster(new Vector3(x, y, 5), new Vector3(0, 0, -1)).intersectObject(building, true);
  if (mode === 'cut') expect(hits(0, 1.55)).toHaveLength(0);
  else expect(hits(0, 1.55)[0]?.point.z).toBeCloseTo(0.15);
  expect(hits(-2.2, 1.55)).toHaveLength(0);
  expect(hits(0, 2.6)[0]?.point.z).toBeCloseTo(0.3);
  const mesh = building.children[0];
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 1)));
  expect(building.children[0]).toBe(mesh);
  adapter.dispose();
});

test('cuts both storeys of a setback stack and keeps its bottom and intact walls', () => {
  const text = [
    'node /geo/mass geo:stack', 'set footprint [[-3,-0.6],[3,-0.6],[3,0.6],[-3,0.6]]',
    'set storeys [{"height":3},{"height":3,"inset":0.15}]',
    'node /geo/windows geo:openings', 'set floors 2', 'set spacing 8', 'set margin 0.5',
    'connect /geo/mass/geometry /geo/windows/base',
    'add geo', 'name building', 'connect /geo/windows/geometry /obj/building/geometry',
  ].join('\n');
  const scene = value(compileScene({ path: 'memory', text }));
  const adapter = new Vim3DThreeScene();
  adapter.applyFrameSnapshot(value(evaluateFrame(scene, 0)));
  const building = adapter.getObject('/obj/building');
  expect(building.children).toHaveLength(1);
  const hits = (x: number, y: number) => new Raycaster(new Vector3(x, y, 5), new Vector3(0, 0, -1)).intersectObject(building, true);
  expect(hits(0, 1.55)).toHaveLength(0);
  expect(hits(0, 4.55)).toHaveLength(0);
  expect(hits(2, 1.55)[0]?.point.z).toBeCloseTo(0.6);
  expect(hits(2, 4.55)[0]?.point.z).toBeCloseTo(0.45);
  const underside = new Raycaster(new Vector3(0, -1, 0), new Vector3(0, 1, 0)).intersectObject(building, true);
  expect(underside[0]?.point.y).toBeCloseTo(0);
  adapter.dispose();
});
