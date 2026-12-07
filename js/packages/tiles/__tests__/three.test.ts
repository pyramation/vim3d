import { compileScene, evaluateFrame, fromStorageGraph, toStorageGraph } from '@vim3d/core';
import type { FeatureCollection } from '@vim3d/geojson';
import {
  BatchedMesh, BoxGeometry, type Camera, Group, InstancedMesh, Mesh, MeshBasicMaterial,
  OrthographicCamera, PerspectiveCamera, Scene, ShaderMaterial, Sprite, SpriteMaterial, Texture, Vector2,
} from 'three';

import { TileBuilders, type TileBuilder } from '../dist/builders.js';
import { attachThreeQueryTiles, attachThreeTiles, attachTileBuilders, type ThreeTilePlayer } from '../dist/three.js';
import { geoJSONDecoder, type LoadedTile } from '../dist/index.js';

const url = 'https://example.com/acme/tileset.json';
const manifest = {
  version: 1,
  origin: { lat: 40, lon: -75, elevation: 0 },
  root: { id: 'root', url: 'root', bounds: [-2, -1, -7, 2, 1, -3], geometricError: 1, children: [
    { id: 'west', url: 'west', bounds: [-2, -1, -7, 0, 1, -3], geometricError: 0 },
    { id: 'east', url: 'east', bounds: [0, -1, -7, 2, 1, -3], geometricError: 0 },
  ] },
};

function mockScene(camera: Camera) {
  let hook: Parameters<ThreeTilePlayer['addRenderHook']>[0] | undefined;
  const removeBounds = jest.fn();
  const player: ThreeTilePlayer = {
    adapter: { scene: new Scene(), addBoundsObject: jest.fn(() => removeBounds), refitShadows: jest.fn() },
    renderer: { getSize: (target: Vector2) => target.set(400, 400) },
    getRenderCamera: () => camera,
    addRenderHook: value => {
      hook = value;
      return () => { hook = undefined; };
    },
    redraw: jest.fn(() => hook?.beforeRender()),
  };
  const pending = new Map<string, { signal: AbortSignal; finish(): void }>();
  const requests: string[] = [];
  const fetch: typeof globalThis.fetch = async (input, options) => {
    if (input === url) return Response.json(manifest);
    const id = String(input).split('/').pop()!;
    requests.push(id);
    return new Promise(resolve => pending.set(id, { signal: options.signal, finish: () => resolve(new Response(id)) }));
  };
  const disposal = new Map<string, jest.Mock>();
  const createGroup = jest.fn(({ tile }: LoadedTile<string>) => {
    const group = new Group();
    group.name = tile.id;
    const geometry = new BoxGeometry();
    const material = new MeshBasicMaterial();
    const dispose = jest.fn();
    geometry.addEventListener('dispose', dispose);
    material.addEventListener('dispose', dispose);
    disposal.set(tile.id, dispose);
    group.add(new Mesh(geometry, [material, material]), new Mesh(geometry, material));
    return group;
  });
  const rendered = () => player.adapter.scene.getObjectByName('@tiles')?.children.map(child => child.name);
  const finish = () => new Promise<void>(resolve => setImmediate(resolve));
  const deliver = async (...ids: string[]) => {
    for (const id of ids) pending.get(id).finish();
    await finish();
  };
  return { player, removeBounds, pending, requests, fetch, disposal, createGroup, rendered, finish, deliver,
    disposePlayer: () => hook?.dispose() };
}

const decode = (response: Response) => response.text();

const overlappingFeatures: FeatureCollection = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', id: 'shared', properties: {}, geometry: { type: 'Point', coordinates: [-75, 40] } }],
};

function featureGroup(features: FeatureCollection['features']) {
  const group = new Group();
  for (const feature of features) {
    const object = new Group();
    object.name = String(feature.id);
    group.add(object);
  }
  return group;
}

function renderedOwners(scene: Scene) {
  const owners: string[] = [];
  for (const root of scene.children) {
    for (const tile of root.children) {
      tile.traverse(object => { if (object.name === 'shared') owners.push(tile.name); });
    }
  }
  return owners;
}

test('builds a shared query feature once and transfers it to the remaining visible tile', async () => {
  const camera = new OrthographicCamera(-60_000, 60_000, 10_000, -10_000, 1, 200_000);
  camera.position.set(0, 10_000, -30_000);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, -30_000);
  const { player, rendered, finish } = mockScene(camera);
  const config = {
    kind: 'ogc-features', url: 'https://example.com/acme/items', bounds: [-76, 39, -74, 41],
    origin: manifest.origin, minZoom: 7, maxZoom: 8,
  };
  const build = jest.fn<ReturnType<TileBuilder>, Parameters<TileBuilder>>(async ({ features }) => featureGroup(features));
  const builders = new TileBuilders([{ type: 'geo:buildings', build }]);
  const scene = compileScene({ path: 'acme.vim3d', text: [
    'node /geo/source source:tiles', 'set config ' + JSON.stringify(config),
    'node /geo/buildings geo:buildings', 'connect /geo/source/source /geo/buildings/source',
  ].join('\n') }, { contexts: builders.contexts() });
  if ('diagnostics' in scene) throw new Error(JSON.stringify(scene.diagnostics));
  const fetch = jest.fn(async () => Response.json(overlappingFeatures));
  const dispose = attachTileBuilders(player, scene.value, builders, { fetch, cacheSize: 1 });
  await finish();
  expect(rendered().sort()).toEqual(['r2', 'r3']);
  expect(renderedOwners(player.adapter.scene)).toEqual(['r2']);
  expect(build.mock.calls.flatMap(([tile]) => tile.features)).toEqual(overlappingFeatures.features);

  camera.position.x = 65_000;
  player.redraw();
  await finish();
  expect(rendered()).toEqual(['r3']);
  expect(renderedOwners(player.adapter.scene)).toEqual(['r3']);
  expect(fetch).toHaveBeenCalledTimes(2);
  dispose();
});

test('shares one detail budget across the tiles and camera moves of a binding', async () => {
  const camera = new OrthographicCamera(-60_000, 60_000, 10_000, -10_000, 1, 200_000);
  camera.position.set(0, 10_000, -30_000);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, -30_000);
  const { player, rendered, finish } = mockScene(camera);
  const config = {
    kind: 'ogc-features', url: 'https://example.com/acme/items', bounds: [-76, 39, -74, 41],
    origin: manifest.origin, minZoom: 7, maxZoom: 8,
  };
  const detailed: Record<string, string[]> = {};
  const budgets = new Set<unknown>();
  const build: TileBuilder = ({ id, features }, { budget }) => {
    budgets.add(budget);
    detailed[id] = features.filter(feature => budget.allows(feature)).map(feature => String(feature.id));
    return featureGroup(features);
  };
  const builders = new TileBuilders([{ type: 'geo:buildings', build, props: [{ name: 'detailLimit', type: 'number' }],
    detailBudget: props => ({ limit: props.detailLimit as number }) }]);
  const scene = compileScene({ path: 'acme.vim3d', text: [
    'node /geo/source source:tiles', 'set config ' + JSON.stringify(config),
    'node /geo/buildings geo:buildings', 'set detailLimit 2',
    'connect /geo/source/source /geo/buildings/source',
  ].join('\n') }, { contexts: builders.contexts() });
  if ('diagnostics' in scene) throw new Error(JSON.stringify(scene.diagnostics));
  const point = (id: string) => ({ type: 'Feature', id, properties: {}, geometry: { type: 'Point', coordinates: [-75, 40] } });
  const fetch = jest.fn(async (input: URL) => Response.json({ type: 'FeatureCollection',
    features: input.searchParams.get('bbox').startsWith('-76') ? [point('a'), point('b')] : [point('c'), point('d')] }));
  const dispose = attachTileBuilders(player, scene.value, builders, { fetch, cacheSize: 0 });
  await finish();
  expect(rendered().sort()).toEqual(['r2', 'r3']);
  expect(budgets.size).toBe(1);
  expect(Object.values(detailed).flat().sort()).toEqual(['a', 'b']);

  camera.position.x = 65_000;
  player.redraw();
  await finish();
  camera.position.x = 0;
  player.redraw();
  await finish();
  expect(fetch.mock.calls.length).toBeGreaterThan(2);
  expect(budgets.size).toBe(1);
  expect(detailed).toEqual({ r2: ['a', 'b'], r3: [] });
  dispose();
});

test('transfers a shared manifest feature without re-fetching cached tiles', async () => {
  const camera = new OrthographicCamera(-3, 3, 3, -3, 0.1, 300);
  const { player, finish, rendered } = mockScene(camera);
  const fetch = jest.fn(async (input: RequestInfo | URL) => Response.json(input === url
    ? { ...manifest, root: { ...manifest.root, url: undefined } } : overlappingFeatures));
  const attachment = await attachThreeTiles(player, url, {
    fetch, decode: async response => await response.json() as FeatureCollection,
    createGroup({ tile, data }) {
      const group = featureGroup(data.features);
      group.name = tile.id;
      return group;
    },
  });
  await finish();
  expect(rendered().sort()).toEqual(['east', 'west']);
  expect(renderedOwners(player.adapter.scene)).toEqual(['west']);

  camera.left = -0.75;
  camera.right = 0.75;
  camera.position.x = 1.25;
  camera.updateProjectionMatrix();
  player.redraw();
  expect(renderedOwners(player.adapter.scene)).toEqual(['east']);

  camera.left = -3;
  camera.right = 3;
  camera.position.x = 0;
  camera.updateProjectionMatrix();
  player.redraw();
  expect(renderedOwners(player.adapter.scene)).toEqual(['west']);
  expect(fetch).toHaveBeenCalledTimes(3);
  attachment.dispose();
});

test('keeps distinct clipped manifest geometries with the same ID', async () => {
  const camera = new OrthographicCamera(-3, 3, 3, -3, 0.1, 300);
  const { player, finish } = mockScene(camera);
  const road = (coordinates: [number, number][]): FeatureCollection['features'][number] => ({
    type: 'Feature', id: 'road', properties: {}, geometry: { type: 'LineString', coordinates },
  });
  const west = road([[-75.001, 40], [-75, 40]]);
  const east = road([[-75, 40], [-74.999, 40]]);
  const [shared] = overlappingFeatures.features;
  const attachment = await attachThreeTiles(player, url, {
    fetch: async input => {
      if (input === url) return Response.json({ ...manifest, root: { ...manifest.root, url: undefined } });
      const features = String(input).endsWith('/west')
        ? [west, shared]
        : [east, { ...shared, geometry: { coordinates: [-75, 40], type: 'Point' } }];
      return Response.json({ type: 'FeatureCollection', features });
    },
    decode: async response => await response.json() as FeatureCollection,
    createGroup: () => new Group(),
  });
  await finish();
  expect(attachment.loader.visible.map(({ data }) => data.features)).toEqual([[west, shared], [east]]);
  attachment.dispose();
});

test('deduplicates manifest features whose tile budgets simplify the same geometry differently', async () => {
  const camera = new OrthographicCamera(-3, 3, 3, -3, 0.1, 300);
  const { player, finish } = mockScene(camera);
  const road: FeatureCollection['features'][number] = {
    type: 'Feature', id: 'road', properties: {},
    geometry: { type: 'LineString', coordinates: [[-75.001, 40], [-75, 40.001], [-74.999, 40]] },
  };
  const [point] = overlappingFeatures.features;
  const attachment = await attachThreeTiles(player, url, {
    fetch: async input => {
      if (input === url) return Response.json({ ...manifest, root: { ...manifest.root, url: undefined } });
      const features = String(input).endsWith('/west') ? [road] : [road, point];
      return Response.json({ type: 'FeatureCollection', features });
    },
    decode: geoJSONDecoder({ maxPositions: 3 }),
    createGroup: () => new Group(),
  });
  await finish();
  expect(attachment.loader.visible.map(({ data }) => data?.features)).toEqual([[road], [point]]);

  camera.left = -0.75;
  camera.right = 0.75;
  camera.position.x = 1.25;
  camera.updateProjectionMatrix();
  player.redraw();
  expect(attachment.loader.visible[0].data?.features).toEqual([{
    ...road, geometry: { type: 'LineString', coordinates: [[-75.001, 40], [-74.999, 40]] },
  }, point]);
  attachment.dispose();
});

test('round-trips streamed builders and mounts fixture features without changing static dataset evaluation', async () => {
  const source = 'https://example.com/acme/items';
  const origin = { lat: 40, lon: -75, elevation: 0 };
  const config = { kind: 'ogc-features', url: source, bounds: [-76, 39, -74, 41], origin, minZoom: 7, maxZoom: 8 };
  const build = jest.fn(async () => new Mesh(new BoxGeometry(), new MeshBasicMaterial()));
  const builders = new TileBuilders();
  builders.register('geo:buildings', build, [
    { name: 'facade', type: 'string', default: 'brick' },
    { name: 'detail', type: 'number' },
  ]);
  const contexts = builders.contexts([{
    name: 'geo', stage: 'geo', nodeTypes: [{
      type: 'geo:buildings', inputs: [], outputs: [{ name: 'count', type: 'number' }],
      props: [{ name: 'dataset', type: 'object' }, { name: 'height', type: 'number', default: 5 }],
      evaluate: ({ props }) => ({ count: props.dataset ? 1 : 0 }),
    }],
  }]);
  const scene = compileScene({ path: 'acme.vim3d', text: [
    'node /geo/source source:tiles', 'set config ' + JSON.stringify(config),
    'node /geo/streamed geo:buildings', 'set height 12', 'set detail 3',
    'node /geo/static geo:buildings', 'set dataset {"features":[]}',
    'connect /geo/source/source /geo/streamed/source',
  ].join('\n') }, { contexts });
  if ('diagnostics' in scene) throw new Error(JSON.stringify(scene.diagnostics));
  const restored = fromStorageGraph(toStorageGraph(scene.value), { contexts });
  if ('diagnostics' in restored) throw new Error(JSON.stringify(restored.diagnostics));
  const frame = evaluateFrame(restored.value, 0);
  if ('diagnostics' in frame) throw new Error(JSON.stringify(frame.diagnostics));
  expect(frame.value.contexts.geo).toContainEqual(expect.objectContaining({
    path: '/geo/static', outputs: { count: 1 },
  }));

  const camera = new OrthographicCamera(-15_000, 15_000, 10_000, -10_000, 1, 200_000);
  camera.position.set(-55_000, 10_000, -30_000);
  camera.up.set(0, 0, -1);
  camera.lookAt(-55_000, 0, -30_000);
  const { player, rendered, finish } = mockScene(camera);
  const feature = { type: 'Feature', id: 'acme/1', properties: {}, geometry: { type: 'Point', coordinates: [-75.5, 40.3] } };
  const fetch = jest.fn(async (_input: RequestInfo | URL) => Response.json({ type: 'FeatureCollection', features: [feature] }));
  const dispose = attachTileBuilders(player, restored.value, builders, { fetch });
  await finish();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(new URL(String(fetch.mock.calls[0][0])).searchParams.get('bbox')).toBe('-76,40,-75,41');
  expect(build).toHaveBeenCalledTimes(1);
  expect(build).toHaveBeenCalledWith({ id: 'r2', source, features: [feature] },
    { origin, props: { height: 12, facade: 'brick', detail: 3 } });
  expect(rendered()).toEqual(['r2']);
  expect(player.adapter.scene.getObjectByName('r2')?.children[0]).toBeInstanceOf(Mesh);
  dispose();
  expect(rendered()).toBeUndefined();
});

test('round-trips named builder sources and passes their cell features to one build', async () => {
  const build = jest.fn(() => new Group());
  const builders = new TileBuilders();
  builders.register('geo:difference', build, [], ['streets']);
  const contexts = builders.contexts();
  const config = {
    kind: 'ogc-features', url: 'https://example.com/acme/items', bounds: [-76, 39, -74, 41],
    origin: manifest.origin, minZoom: 7, maxZoom: 8,
  };
  const streets = { ...config, url: 'https://example.com/acme/streets' };
  const scene = compileScene({ path: 'acme.vim3d', text: [
    'node /geo/footprints source:tiles', 'set config ' + JSON.stringify(config),
    'node /geo/streets source:tiles', 'set config ' + JSON.stringify(streets),
    'node /geo/buildings geo:difference',
    'connect /geo/streets/source /geo/buildings/streets',
    'connect /geo/footprints/source /geo/buildings/source',
  ].join('\n') }, { contexts });
  if ('diagnostics' in scene) throw new Error(JSON.stringify(scene.diagnostics));
  const restored = fromStorageGraph(toStorageGraph(scene.value), { contexts });
  if ('diagnostics' in restored) throw new Error(JSON.stringify(restored.diagnostics));
  expect(builders.bindings(restored.value)).toEqual([{ config, sources: { streets }, build, props: {} }]);
  expect(evaluateFrame(restored.value, 0)).not.toHaveProperty('diagnostics');

  const camera = new OrthographicCamera(-15_000, 15_000, 10_000, -10_000, 1, 200_000);
  camera.position.set(-55_000, 10_000, -30_000);
  camera.up.set(0, 0, -1);
  camera.lookAt(-55_000, 0, -30_000);
  const { player, finish } = mockScene(camera);
  const [footprint] = overlappingFeatures.features;
  const street = { ...footprint, id: 'street' };
  const fetch = jest.fn(async (input: URL) => Response.json({
    type: 'FeatureCollection', features: [input.pathname.endsWith('/streets') ? street : footprint],
  }));
  const dispose = attachTileBuilders(player, restored.value, builders, { fetch });
  await finish();
  expect(fetch.mock.calls.map(([request]) => request.searchParams.get('bbox'))).toEqual([
    '-76,40,-75,41', '-76,40,-75,41',
  ]);
  expect(build).toHaveBeenCalledTimes(1);
  expect(build).toHaveBeenCalledWith({
    id: 'r2', source: config.url, features: [footprint], sources: { source: [footprint], streets: [street] },
  }, { origin: config.origin, props: {} });
  dispose();
});

test.each(['geo:extrude', 'geo:stack'])('streams %s with a footprint tile source and default base', type => {
  const builders = new TileBuilders([{ type, sourcePorts: ['footprint'], build: () => new Group() }]);
  const contexts = builders.contexts();
  const scene = compileScene({ path: 'acme.vim3d', text: [
    'node /geo/primary source:tiles', 'set config {}',
    'node /geo/footprints source:tiles', 'set config {}',
    'node /geo/buildings ' + type,
    ...(type === 'geo:stack' ? ['set storeys [{"height":4}]'] : []),
    'connect /geo/primary/source /geo/buildings/source',
    'connect /geo/footprints/source /geo/buildings/footprint',
  ].join('\n') }, { contexts });
  if ('diagnostics' in scene) throw new Error(JSON.stringify(scene.diagnostics));
  const restored = fromStorageGraph(toStorageGraph(scene.value), { contexts });
  if ('diagnostics' in restored) throw new Error(JSON.stringify(restored.diagnostics));
  const frame = evaluateFrame(restored.value, 0);
  if ('diagnostics' in frame) throw new Error(JSON.stringify(frame.diagnostics));
  expect(frame.value.contexts.geo).toContainEqual(expect.objectContaining({
    path: '/geo/buildings', props: expect.objectContaining({ base: 0 }), outputs: {},
  }));
});

test('evaluates ordinary object inputs wired to tile descriptors when not declared as streaming ports', () => {
  const builders = new TileBuilders([{ type: 'geo:buildings', build: () => new Group() }]);
  const contexts = builders.contexts([{
    name: 'geo', stage: 'geo', nodeTypes: [{
      type: 'geo:buildings', inputs: [{ name: 'metadata', type: 'object' }],
      outputs: [{ name: 'metadata', type: 'object' }], props: [],
      evaluate: ({ inputs }) => ({ metadata: inputs.metadata }),
    }],
  }]);
  const scene = compileScene({ path: 'acme.vim3d', text: [
    'node /geo/primary source:tiles', 'set config {}',
    'node /geo/metadata source:tiles', 'set config {"kind":"acme"}',
    'node /geo/buildings geo:buildings',
    'connect /geo/primary/source /geo/buildings/source',
    'connect /geo/metadata/source /geo/buildings/metadata',
  ].join('\n') }, { contexts });
  if ('diagnostics' in scene) throw new Error(JSON.stringify(scene.diagnostics));
  const frame = evaluateFrame(scene.value, 0);
  if ('diagnostics' in frame) throw new Error(JSON.stringify(frame.diagnostics));
  expect(frame.value.contexts.geo).toContainEqual(expect.objectContaining({
    path: '/geo/buildings', outputs: { metadata: { kind: 'acme' } },
  }));
});

test('replaces a custom builder’s legacy non-object source port', () => {
  const build = () => new Group();
  const builders = new TileBuilders([{ type: 'geo:buildings', build }]);
  const contexts = builders.contexts([{
    name: 'geo', stage: 'geo', nodeTypes: [{
      type: 'geo:buildings', inputs: [{ name: 'source', type: 'number' }],
      outputs: [], props: [], evaluate: () => ({}),
    }],
  }]);
  const scene = compileScene({ path: 'acme.vim3d', text: [
    'node /geo/primary source:tiles', 'set config {}',
    'node /geo/buildings geo:buildings', 'connect /geo/primary/source /geo/buildings/source',
  ].join('\n') }, { contexts });
  if ('diagnostics' in scene) throw new Error(JSON.stringify(scene.diagnostics));
  expect(builders.bindings(scene.value)).toEqual([{ config: {}, props: {}, build }]);
});

test('aborts query requests and releases an asynchronous group that resolves after disposal', async () => {
  const camera = new OrthographicCamera(-15_000, 15_000, 10_000, -10_000, 1, 200_000);
  camera.position.set(-55_000, 10_000, -30_000);
  camera.up.set(0, 0, -1);
  camera.lookAt(-55_000, 0, -30_000);
  const { player, rendered, finish } = mockScene(camera);
  const controller = new AbortController();
  const requests: AbortSignal[] = [];
  let complete: (group: Group) => void;
  attachThreeQueryTiles(player, {
    kind: 'ogc-features', url: 'https://example.com/acme/items', bounds: [-76, 39, -74, 41],
    origin: { lat: 40, lon: -75, elevation: 0 }, minZoom: 7, maxZoom: 8,
  }, {
    async *query(_, { signal }) {
      requests.push(signal);
      if (requests.length === 1) yield [];
      else await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }));
    },
  }, {
    signal: controller.signal,
    createGroup: () => new Promise(resolve => { complete = resolve; }),
  });
  await finish();
  camera.position.x = 55_000;
  player.redraw();
  await finish();
  expect(requests).toHaveLength(2);
  controller.abort();
  expect(requests[1].aborted).toBe(true);
  const geometry = new BoxGeometry();
  const freed = jest.fn();
  geometry.addEventListener('dispose', freed);
  const group = new Group();
  group.add(new Mesh(geometry));
  complete(group);
  await finish();
  expect(freed).toHaveBeenCalledTimes(1);
  expect(rendered()).toBeUndefined();
});

test('augments a built-in geo type for streaming without replacing its static geometry evaluator', () => {
  const build = jest.fn();
  const builders = new TileBuilders();
  builders.register('geo:box', build, [{ name: 'detail', type: 'number', default: 3 }]);
  const contexts = builders.contexts();
  const scene = compileScene({ path: 'acme.vim3d', text: [
    'node /geo/tiles source:tiles', 'set config {}',
    'node /geo/streamed geo:box', 'connect /geo/tiles/source /geo/streamed/source',
    'node /geo/static geo:box', 'set width 2',
  ].join('\n') }, { contexts });
  if ('diagnostics' in scene) throw new Error(JSON.stringify(scene.diagnostics));
  const restored = fromStorageGraph(toStorageGraph(scene.value), { contexts });
  if ('diagnostics' in restored) throw new Error(JSON.stringify(restored.diagnostics));
  expect(builders.bindings(restored.value)).toEqual([{
    build, config: {}, props: { width: 1, height: 1, depth: 1, detail: 3 },
  }]);
  const frame = evaluateFrame(restored.value, 0);
  if ('diagnostics' in frame) throw new Error(JSON.stringify(frame.diagnostics));
  expect(frame.value.contexts.geo).toContainEqual(expect.objectContaining({
    path: '/geo/static', outputs: { geometry: { primitive: 'box', args: [2, 1, 1] } },
  }));
});

test('requires tile-only props on wired custom builders but not on their static instances', () => {
  const builders = new TileBuilders();
  builders.register('geo:buildings', jest.fn(), [{ name: 'facade', type: 'string', required: true }]);
  const contexts = builders.contexts([{
    name: 'geo', stage: 'geo', nodeTypes: [{
      type: 'geo:buildings', inputs: [], outputs: [{ name: 'count', type: 'number' }],
      props: [{ name: 'dataset', type: 'object' }], evaluate: () => ({ count: 1 }),
    }],
  }]);
  const staticText = 'node /geo/static geo:buildings\nset dataset {}';
  const streamedText = [
    staticText, 'node /geo/tiles source:tiles', 'set config {}', 'node /geo/streamed geo:buildings',
    'connect /geo/tiles/source /geo/streamed/source',
  ].join('\n');
  const compile = (text: string) => {
    const scene = compileScene({ path: 'acme.vim3d', text }, { contexts });
    if ('diagnostics' in scene) throw new Error(JSON.stringify(scene.diagnostics));
    return scene.value;
  };
  expect(builders.bindings(compile(staticText))).toEqual([]);
  expect(() => builders.bindings(compile(streamedText))).toThrow('Missing required tile builder prop: geo:buildings/facade');
  expect(builders.bindings(compile(streamedText + '\nset facade "brick"'))).toEqual([
    expect.objectContaining({ props: { facade: 'brick' } }),
  ]);
});

test('keeps a streamed node’s static geometry when another node consumes it', () => {
  const builders = new TileBuilders();
  builders.register('geo:box', jest.fn());
  const contexts = builders.contexts();
  const scene = compileScene({ path: 'acme.vim3d', text: [
    'node /geo/tiles source:tiles', 'set config {}',
    'node /geo/streamed geo:box', 'connect /geo/tiles/source /geo/streamed/source',
    'node /geo/cutter geo:box', 'set width 2',
    'node /geo/difference geo:difference', 'connect /geo/streamed/geometry /geo/difference/base',
    'connect /geo/cutter/geometry /geo/difference/cutters',
    'node /geo/other geo:box', 'connect /geo/tiles/source /geo/other/source',
    'add geo', 'name visible-box', 'connect /geo/other/geometry /obj/visible-box/geometry',
  ].join('\n') }, { contexts });
  if ('diagnostics' in scene) throw new Error(JSON.stringify(scene.diagnostics));
  const restored = fromStorageGraph(toStorageGraph(scene.value), { contexts });
  if ('diagnostics' in restored) throw new Error(JSON.stringify(restored.diagnostics));
  const frame = evaluateFrame(restored.value, 0);
  if ('diagnostics' in frame) throw new Error(JSON.stringify(frame.diagnostics));
  const geometry = { primitive: 'box', args: [1, 1, 1] };
  expect(frame.value.contexts.geo).toContainEqual(expect.objectContaining({
    path: '/geo/difference',
    outputs: { geometry: { kind: 'difference', base: geometry, cutters: { primitive: 'box', args: [2, 1, 1] } } },
  }));
  expect(frame.value.objects).toContainEqual(expect.objectContaining({
    path: '/obj/visible-box', proceduralGeometry: geometry,
  }));
});

test('accepts perspective and orthographic cameras from another Three.js module instance', async () => {
  let other: typeof import('three');
  jest.isolateModules(() => { other = jest.requireActual('three'); });
  const perspective = new other.PerspectiveCamera(60, 1, 0.1, 300);
  perspective.position.z = 100;
  const orthographic = new other.OrthographicCamera(-4, 4, 4, -4, 0.1, 300);
  orthographic.zoom = 0.2;
  orthographic.updateProjectionMatrix();
  expect(perspective).not.toBeInstanceOf(PerspectiveCamera);
  expect(orthographic).not.toBeInstanceOf(OrthographicCamera);
  for (const camera of [perspective, orthographic]) {
    const mock = mockScene(camera);
    const attachment = await attachThreeTiles(mock.player, url, { decode, fetch: mock.fetch, createGroup: mock.createGroup });
    expect(mock.requests).toEqual(['root']);
    await mock.deliver('root');
    expect(mock.rendered()).toEqual(['root']);
    attachment.dispose();
  }
});

test('moves from coarse to detail on perspective redraw, disposes on cache eviction, and cleans up with the player', async () => {
  const camera = new PerspectiveCamera(60, 1, 0.1, 300);
  camera.position.z = 100;
  const mock = mockScene(camera);
  const attachment = await attachThreeTiles(mock.player, url, {
    decode, fetch: mock.fetch, createGroup: mock.createGroup, cacheSize: 2,
  });
  expect(mock.requests).toEqual(['root']);
  expect(mock.player.adapter.addBoundsObject).toHaveBeenCalledWith(mock.player.adapter.scene.children[0]);
  await mock.deliver('root');
  expect(mock.rendered()).toEqual(['root']);
  camera.position.z = 2;
  mock.player.redraw();
  await mock.finish();
  expect(mock.requests).toEqual(['root', 'west', 'east']);
  await mock.deliver('west');
  expect(mock.rendered()).toEqual(['root']);
  await mock.deliver('east');
  expect(mock.rendered()).toEqual(['west', 'east']);
  expect(mock.disposal.get('root')).toHaveBeenCalledTimes(2);
  expect(mock.disposal.get('west')).not.toHaveBeenCalled();
  expect(mock.player.redraw).toHaveBeenCalledTimes(4);
  expect(mock.player.adapter.refitShadows).toHaveBeenCalledTimes(2);
  mock.disposePlayer();
  expect(mock.player.adapter.scene.children).toEqual([]);
  expect(mock.removeBounds).toHaveBeenCalledTimes(1);
  expect(mock.disposal.get('west')).toHaveBeenCalledTimes(2);
  expect(mock.disposal.get('east')).toHaveBeenCalledTimes(2);
  expect(attachment.loader.visible).toEqual([]);
  expect(mock.player.redraw).toHaveBeenCalledTimes(4);
  attachment.dispose();
  expect(mock.disposal.get('east')).toHaveBeenCalledTimes(2);
});

test('orthographic zoom and pan cull tiles, keep cached groups reusable, and abort on explicit disposal', async () => {
  const camera = new OrthographicCamera(-4, 4, 4, -4, 0.1, 300);
  camera.zoom = 0.2;
  camera.updateProjectionMatrix();
  const mock = mockScene(camera);
  const attachment = await attachThreeTiles(mock.player, url, { decode, fetch: mock.fetch, createGroup: mock.createGroup });
  await mock.deliver('root');
  camera.zoom = 4;
  camera.position.x = -1.5;
  camera.updateProjectionMatrix();
  mock.player.redraw();
  await mock.finish();
  expect(mock.requests).toEqual(['root', 'west']);
  await mock.deliver('west');
  expect(mock.rendered()).toEqual(['west']);
  expect(mock.disposal.get('root')).not.toHaveBeenCalled();
  camera.zoom = 0.2;
  camera.updateProjectionMatrix();
  mock.player.redraw();
  await mock.finish();
  expect(mock.rendered()).toEqual(['root']);
  expect(mock.createGroup).toHaveBeenCalledTimes(2);
  camera.zoom = 4;
  camera.position.x = 1.5;
  camera.updateProjectionMatrix();
  mock.player.redraw();
  await mock.finish();
  expect(mock.requests).toEqual(['root', 'west', 'east']);
  attachment.dispose();
  expect(mock.pending.get('east').signal.aborted).toBe(true);
  await mock.deliver('east');
  expect(mock.createGroup).toHaveBeenCalledTimes(2);
  expect(mock.player.adapter.scene.children).toEqual([]);
});

test.each(['throw', 'reject'])('rebuilds a cached tile on revisit after createGroup %ss', async failure => {
  const camera = new OrthographicCamera(-4, 4, 4, -4, 0.1, 300);
  camera.zoom = 0.2;
  camera.updateProjectionMatrix();
  const mock = mockScene(camera);
  const error = new Error('Builder failed');
  const onError = jest.fn();
  const createGroup = jest.fn<Group | Promise<Group>, [LoadedTile<string>]>(mock.createGroup).mockImplementationOnce(() => {
    if (failure === 'throw') throw error;
    return Promise.reject(error);
  });
  const attachment = await attachThreeTiles(mock.player, url, { decode, fetch: mock.fetch, createGroup, onError });
  await mock.deliver('root');
  expect(onError).toHaveBeenCalledWith(error, expect.objectContaining({ id: 'root' }));
  expect(mock.rendered()).toEqual([]);
  camera.position.x = 100;
  mock.player.redraw();
  camera.position.x = 0;
  mock.player.redraw();
  await mock.finish();
  expect(mock.requests).toEqual(['root']);
  expect(createGroup).toHaveBeenCalledTimes(2);
  expect(mock.rendered()).toEqual(['root']);
  attachment.dispose();
});

test('disposing the exposed loader detaches the render hook and scene group once', async () => {
  const camera = new PerspectiveCamera(60, 1, 0.1, 300);
  camera.position.z = 100;
  const mock = mockScene(camera);
  const attachment = await attachThreeTiles(mock.player, url, { decode, fetch: mock.fetch, createGroup: mock.createGroup });
  await mock.deliver('root');
  expect(mock.rendered()).toEqual(['root']);
  attachment.loader.dispose();
  camera.position.z = 2;
  expect(() => mock.player.redraw()).not.toThrow();
  attachment.loader.dispose();
  attachment.dispose();
  expect(mock.removeBounds).toHaveBeenCalledTimes(1);
  expect(mock.player.adapter.scene.children).toEqual([]);
  expect(mock.disposal.get('root')).toHaveBeenCalledTimes(2);
});

test('eviction disposes sprite materials, textures and instance resources without disposing shared sprite geometry', async () => {
  const camera = new PerspectiveCamera(60, 1, 0.1, 300);
  camera.position.z = 100;
  const mock = mockScene(camera);
  const texture = new Texture();
  const sprite = new Sprite(new SpriteMaterial({ map: texture }));
  const instances = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 1);
  const batch = new BatchedMesh(1, 10, 10, new MeshBasicMaterial());
  const batchDispose = jest.spyOn(batch, 'dispose');
  const dispose = {
    texture: jest.fn(),
    spriteGeometry: jest.fn(),
    spriteMaterial: jest.fn(),
    instanceObject: jest.fn(),
    instanceGeometry: jest.fn(),
    instanceMaterial: jest.fn(),
    batchGeometry: jest.fn(),
    batchMaterial: jest.fn(),
  };
  texture.addEventListener('dispose', dispose.texture);
  sprite.geometry.addEventListener('dispose', dispose.spriteGeometry);
  sprite.material.addEventListener('dispose', dispose.spriteMaterial);
  instances.addEventListener('dispose', dispose.instanceObject);
  instances.geometry.addEventListener('dispose', dispose.instanceGeometry);
  instances.material.addEventListener('dispose', dispose.instanceMaterial);
  batch.geometry.addEventListener('dispose', dispose.batchGeometry);
  batch.material.addEventListener('dispose', dispose.batchMaterial);
  const attachment = await attachThreeTiles(mock.player, url, {
    decode, fetch: mock.fetch, cacheSize: 2,
    createGroup: ({ tile }) => tile.id === 'root' ? new Group().add(sprite, instances, batch) : new Group(),
  });
  await mock.deliver('root');
  camera.position.z = 2;
  mock.player.redraw();
  await mock.finish();
  await mock.deliver('west', 'east');
  expect(batchDispose).not.toHaveBeenCalled();
  for (const key of ['spriteMaterial', 'instanceObject', 'instanceGeometry', 'instanceMaterial', 'batchGeometry', 'batchMaterial'] as const) {
    expect(dispose[key]).toHaveBeenCalledTimes(1);
  }
  expect(dispose.spriteGeometry).not.toHaveBeenCalled();
  expect(dispose.texture).toHaveBeenCalledTimes(1);
  sprite.geometry.removeEventListener('dispose', dispose.spriteGeometry);
  attachment.dispose();
});

test('eviction preserves resources shared with a detached cached group until its removal', async () => {
  const camera = new OrthographicCamera(-4, 4, 4, -4, 0.1, 300);
  camera.zoom = 0.2;
  camera.updateProjectionMatrix();
  const mock = mockScene(camera);
  const geometry = new BoxGeometry();
  const texture = new Texture();
  const material = new MeshBasicMaterial();
  const shader = new ShaderMaterial({ uniforms: { labels: { value: [texture] } } });
  const labelMaterial = new MeshBasicMaterial({ map: texture });
  const labelGeometry = new BoxGeometry();
  const label = Object.assign(new Mesh(labelGeometry, labelMaterial), {
    dispose: jest.fn(() => {
      labelGeometry.dispose();
      labelMaterial.dispose();
      texture.dispose();
    }),
  });
  const disposeGeometry = jest.spyOn(geometry, 'dispose');
  const disposeTexture = jest.spyOn(texture, 'dispose');
  const disposeMaterial = jest.spyOn(material, 'dispose');
  const disposeLabelMaterial = jest.spyOn(labelMaterial, 'dispose');
  const disposeLabelGeometry = jest.spyOn(labelGeometry, 'dispose');
  const unique = new BoxGeometry();
  const disposeUnique = jest.spyOn(unique, 'dispose');
  const attachment = await attachThreeTiles(mock.player, url, {
    decode, fetch: mock.fetch, cacheSize: 2,
    createGroup: ({ tile }) => {
      const group = new Group();
      group.name = tile.id;
      if (tile.id === 'root') group.add(new Mesh(geometry, material), new Mesh(new BoxGeometry(), shader));
      if (tile.id === 'west') group.add(label, new Mesh(geometry, material), new Mesh(unique, material));
      return group;
    },
  });
  await mock.deliver('root');
  camera.zoom = 4;
  camera.position.x = -1.5;
  camera.updateProjectionMatrix();
  mock.player.redraw();
  await mock.finish();
  await mock.deliver('west');
  camera.position.x = 1.5;
  mock.player.redraw();
  await mock.finish();
  await mock.deliver('east');
  expect(mock.rendered()).toEqual(['east']);
  expect(disposeUnique).toHaveBeenCalledTimes(1);
  expect(label.dispose).not.toHaveBeenCalled();
  expect(disposeLabelMaterial).toHaveBeenCalledTimes(1);
  expect(disposeLabelGeometry).toHaveBeenCalledTimes(1);
  const shared = [disposeGeometry, disposeTexture, disposeMaterial];
  for (const dispose of shared) {
    expect(dispose).not.toHaveBeenCalled();
  }
  attachment.dispose();
  expect(label.dispose).not.toHaveBeenCalled();
  for (const dispose of shared) {
    expect(dispose).toHaveBeenCalledTimes(1);
  }
});

test('eviction immediately releases a batch that shares only its material', async () => {
  const camera = new PerspectiveCamera(60, 1, 0.1, 300);
  camera.position.z = 100;
  const mock = mockScene(camera);
  const material = new MeshBasicMaterial();
  const batch = new BatchedMesh(1, 10, 10, material);
  const disposeBatch = jest.spyOn(batch, 'dispose').mockImplementation(() => material.dispose());
  const batchTexture = (batch as unknown as { _matricesTexture: Texture })._matricesTexture;
  const disposeBatchTexture = jest.spyOn(batchTexture, 'dispose');
  const disposeGeometry = jest.spyOn(batch.geometry, 'dispose');
  const disposeMaterial = jest.spyOn(material, 'dispose');
  const attachment = await attachThreeTiles(mock.player, url, {
    decode, fetch: mock.fetch, cacheSize: 2,
    createGroup: ({ tile }) => new Group().add(tile.id === 'root' ? batch : new Mesh(new BoxGeometry(), material)),
  });
  await mock.deliver('root');
  camera.position.z = 2;
  mock.player.redraw();
  await mock.finish();
  await mock.deliver('west', 'east');
  expect(disposeBatch).not.toHaveBeenCalled();
  expect(disposeBatchTexture).toHaveBeenCalledTimes(1);
  expect(disposeGeometry).toHaveBeenCalledTimes(1);
  expect(disposeMaterial).not.toHaveBeenCalled();
  attachment.dispose();
  expect(disposeMaterial).toHaveBeenCalledTimes(1);
});

test('eviction does not invoke a bound texture disposer while another tile still uses the texture', async () => {
  const camera = new PerspectiveCamera(60, 1, 0.1, 300);
  camera.position.z = 100;
  const mock = mockScene(camera);
  const texture = new Texture();
  const release = jest.fn();
  texture.addEventListener('dispose', release);
  const label = Object.assign(new Mesh(new BoxGeometry(), new MeshBasicMaterial({ map: texture })), {
    dispose: texture.dispose.bind(texture),
  });
  const attachment = await attachThreeTiles(mock.player, url, {
    decode, fetch: mock.fetch, cacheSize: 2,
    createGroup: ({ tile }) => new Group().add(tile.id === 'root' ? label
      : new Mesh(new BoxGeometry(), new MeshBasicMaterial({ map: texture }))),
  });
  await mock.deliver('root');
  camera.position.z = 2;
  mock.player.redraw();
  await mock.finish();
  await mock.deliver('west', 'east');
  expect(release).not.toHaveBeenCalled();
  attachment.dispose();
  expect(release).toHaveBeenCalledTimes(1);
});

test('never calls a group disposer that can release resources of live groups', async () => {
  const camera = new PerspectiveCamera(60, 1, 0.1, 300);
  camera.position.z = 100;
  const mock = mockScene(camera);
  const texture = new Texture();
  const disposeTexture = jest.spyOn(texture, 'dispose');
  const instance = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial({ map: texture }), 1);
  const disposeInstance = jest.fn(() => texture.dispose());
  Object.assign(instance, { dispose: disposeInstance });
  const root = Object.assign(new Group().add(instance), { dispose: jest.fn(() => texture.dispose()) });
  const attachment = await attachThreeTiles(mock.player, url, {
    decode, fetch: mock.fetch, cacheSize: 2,
    createGroup: ({ tile }) => tile.id === 'root' ? root
      : new Group().add(new Mesh(new BoxGeometry(), new MeshBasicMaterial({ map: texture }))),
  });
  await mock.deliver('root');
  camera.position.z = 2;
  mock.player.redraw();
  await mock.finish();
  await mock.deliver('west', 'east');
  expect(root.dispose).not.toHaveBeenCalled();
  expect(disposeInstance).not.toHaveBeenCalled();
  expect(disposeTexture).not.toHaveBeenCalled();
  attachment.dispose();
  expect(disposeTexture).toHaveBeenCalledTimes(1);
});
