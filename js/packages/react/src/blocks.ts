import { type CompileOptions, fromStorageGraph, type StorageGraph } from '@vim3d/core';
import { createElement, Fragment, useMemo, useState } from 'react';
import { Color } from 'three';

import { Vim3DViewer, type Vim3DViewerControls } from './viewer.js';

const controlNames = ['orbit', 'pan', 'zoom', 'fly', 'frame', 'reset'] as const;
const dimensionSchema = { anyOf: [{ type: 'number' }, { type: 'string' }] };
const presentation = [
  { name: 'width', schema: dimensionSchema },
  { name: 'height', schema: dimensionSchema },
  { name: 'playing', type: 'boolean' },
  { name: 'loop', type: 'boolean' },
  { name: 'frame', type: 'number' },
  { name: 'camera', type: 'string' },
  { name: 'backgroundColor', schema: { anyOf: [
    { type: 'string' },
    { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
  ] } },
  { name: 'controls', schema: { anyOf: [
    { type: 'boolean' },
    { type: 'object', additionalProperties: false, properties: {
      ...Object.fromEntries(controlNames.map(name => [name, { type: 'boolean' }])),
      bindings: { type: 'object' },
    } },
  ] } },
];

export const blockDefinitions = [{
  context: 'web',
  category: 'vim3d',
  name: 'Scene',
  props: [{ name: 'scene', type: 'object', required: true }, ...presentation],
}];

function isDefinition(value: unknown): value is { graph?: StorageGraph } {
  return typeof value === 'object' && value !== null;
}

function dimension(value: unknown) {
  return typeof value === 'string' || typeof value === 'number' ? value : undefined;
}

function controls(value: unknown): boolean | Vim3DViewerControls | undefined {
  if (typeof value === 'boolean') return value;
  if (!isDefinition(value)) return undefined;
  const record = value as Record<string, unknown>;
  return {
    ...Object.fromEntries(controlNames.filter(name => typeof record[name] === 'boolean').map(name => [name, record[name]])),
    ...(isDefinition(record.bindings) && { bindings: record.bindings as Vim3DViewerControls['bindings'] }),
  };
}

function backgroundColor(value: unknown) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.length === 3 && value.every(channel => typeof channel === 'number')) {
    return '#' + new Color(value[0], value[1], value[2]).getHexString();
  }
}

export function createBlockRegistry({ contexts }: Pick<CompileOptions, 'contexts'> = {}) {
  function SceneBlock({ props }: { props: Record<string, unknown> }) {
    const graph = isDefinition(props.definition) && props.definition.graph !== undefined
      ? props.definition.graph
      : props.scene as StorageGraph | undefined;
    const result = useMemo(() => graph === undefined ? undefined : fromStorageGraph(graph, { contexts }), [graph]);
    const [failure, setFailure] = useState<{ result: typeof result; message: string }>();
    const [frameDiagnostics, setFrameDiagnostics] = useState<{ result: typeof result; message: string }>();

    if (!result) return createElement('div', { role: 'alert' }, 'Vim3D scene storage is missing.');
    if ('diagnostics' in result) {
      return createElement('div', { role: 'alert' }, result.diagnostics.map(diagnostic => diagnostic.message).join('; '));
    }
    if (failure?.result === result) {
      return createElement('div', { role: 'alert' }, failure.message);
    }
    const viewer = createElement(Vim3DViewer, {
      compiledScene: result.value,
      onError: error => setFailure({ result, message: error.message }),
      onDiagnostics: diagnostics => setFrameDiagnostics({ result, message: diagnostics.map(({ message }) => message).join('; ') }),
      onFrame: () => setFrameDiagnostics(undefined),
      width: dimension(props.width),
      height: dimension(props.height),
      playing: typeof props.playing === 'boolean' ? props.playing : undefined,
      loop: typeof props.loop === 'boolean' ? props.loop : undefined,
      frame: typeof props.frame === 'number' ? props.frame : undefined,
      camera: typeof props.camera === 'string' ? props.camera : undefined,
      backgroundColor: backgroundColor(props.backgroundColor),
      controls: controls(props.controls),
    });
    return createElement(Fragment, null, viewer, frameDiagnostics?.result === result
      ? createElement('div', { role: 'alert' }, frameDiagnostics.message)
      : null);
  }

  return { 'vim3d:Scene': SceneBlock, 'scene:*': SceneBlock };
}

export const blockRegistry = createBlockRegistry();
