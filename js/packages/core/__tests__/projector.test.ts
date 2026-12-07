import { applySceneCommand, compileScene, evaluateFrame, frameProjectors, fromStorageGraph, inspectProjector,
  type ProjectorMesh,   projectorRay, type Result,toStorageGraph } from '../dist/index.js';

function value<T>(result: Result<T>): T {
  if ('diagnostics' in result) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const scene = (text: string) => compileScene({ path: 'scene.vim3d', text }, { fps: 24 });

test('samples media and retains editable projector properties and source wires through storage', () => {
  const compiled = value(scene([
    'node /img/still img:image', 'set asset still.png',
    'node /img/movie img:video', 'set asset movie.mp4', 'set start 0.25',
    'node /img/frames img:sequence', 'set asset "frame-####.png"', 'set first 10', 'set count 4', 'set fps 12',
    'node /obj/projector obj:projector', 'set ty 2', 'set roll 90', 'set fovX 60',
    'expr /obj/projector/brightness "$T + 2"', 'connect /img/frames/media /obj/projector/source',
  ].join('\n')));
  const stored = toStorageGraph(compiled);
  const edit = value(applySceneCommand(stored, 'set fovX 70', '/obj/projector'));
  const loaded = value(fromStorageGraph(edit.graph));
  const snapshot = value(evaluateFrame(loaded, 4));
  const [projector] = frameProjectors(snapshot);
  expect(snapshot.contexts.img.map(node => node.outputs.media)).toEqual([
    { kind: 'sequence', asset: 'frame-0012.png', time: 2 / 12, frame: 12 },
    { kind: 'video', asset: 'movie.mp4', time: 4 / 24 + 0.25 },
    { kind: 'image', asset: 'still.png', time: 0 },
  ]);
  expect(projector).toMatchObject({ position: [0, 2, 0], fovX: 70, brightness: 2 + 4 / 24 });
  expect(projector.right[1]).toBeCloseTo(1);
  expect(projectorRay(projector, 0, 0)).toEqual(projector.direction);
  expect(frameProjectors(value(evaluateFrame(loaded, 100)))[0].source.frame).toBe(13);
  const rewire = value(applySceneCommand(edit.graph, 'connect /img/still/media /obj/projector/source'));
  expect(frameProjectors(value(evaluateFrame(value(fromStorageGraph(rewire.graph)), 4)))[0].source)
    .toEqual({ kind: 'image', asset: 'still.png', time: 0 });
});

test('rebases media declared in nested textual includes to the root scene', () => {
  const compiled = value(compileScene({ path: 'project/root.vim3d', text: [
    'include parts/scene.vim3d', 'node /obj/projector obj:projector', 'connect /img/frames/media /obj/projector/source',
  ].join('\n') }, { readFile: path => ({
    'project/parts/scene.vim3d': 'include media/setup.vim3d',
    'project/parts/media/setup.vim3d': [
      'node /img/frames img:sequence', 'set asset "../slides/frame-##.png"', 'set first 5',
      'node /img/video img:video', 'set asset clip.mp4',
      'node /img/still img:image', 'set asset https://example.org/still.png',
    ].join('\n'),
  })[path] ?? null }));
  const loaded = value(fromStorageGraph(toStorageGraph(compiled)));
  const snapshot = value(evaluateFrame(loaded, 0));
  expect(frameProjectors(snapshot)[0].source.asset).toBe('parts/slides/frame-05.png');
  expect(snapshot.contexts.img.map(node => node.outputs.media)).toContainEqual({
    kind: 'video', asset: 'parts/media/clip.mp4', time: 0,
  });
  expect(snapshot.contexts.img.map(node => node.outputs.media)).toContainEqual({
    kind: 'image', asset: 'https://example.org/still.png', time: 0,
  });
});

test('requires a media wire and rejects degenerate projector optics', () => {
  expect(scene('node /obj/projector obj:projector')).toMatchObject({ diagnostics: [{ code: 'missing-projector-source' }] });
  const compiled = value(scene([
    'node /img/media img:image', 'set asset still.png',
    'node /obj/projector obj:projector', 'set keystoneX 1', 'connect /img/media/media /obj/projector/source',
  ].join('\n')));
  expect(evaluateFrame(compiled, 0)).toMatchObject({ diagnostics: [{ code: 'invalid-projector' }] });
});

test('inspects the nearest surface per ray, including spill behind the target on unblocked rays', () => {
  const compiled = value(scene([
    'node /img/media img:image', 'set asset still.png',
    'node /obj/projector obj:projector', 'set fovX 60', 'set range 30',
    'connect /img/media/media /obj/projector/source',
  ].join('\n')));
  const [projector] = frameProjectors(value(evaluateFrame(compiled, 0)));
  const wall = (objectId: string, z: number, left: number, right: number): ProjectorMesh => ({
    objectId, vertices: [[left, -10, z], [right, -10, z], [right, 10, z], [left, 10, z]],
    triangles: [[0, 1, 2], [0, 2, 3]],
  });
  const result = inspectProjector({ projector, targetIds: ['facade'], columns: 3, rows: 1,
    meshes: [wall('facade', -10, -2, 2), wall('behind', -20, -20, 20), wall('foreground', -5, -4, -1)] });
  expect(result.rays.map(ray => [ray.classification, ray.hit?.objectId])).toEqual([
    ['obstruction', 'foreground'], ['on-target', 'facade'], ['overspray', 'behind'],
  ]);
  expect(result.onTarget).toEqual(['facade']);
  expect(result.overspray).toEqual(['behind']);
});
