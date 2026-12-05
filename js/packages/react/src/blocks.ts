import { fromStorageGraph, type CompileOptions, type StorageGraph } from '@vim3d/core';
import { createElement, Fragment, useMemo, useState } from 'react';

import { Vim3DViewer } from './viewer.js';

const dimensionSchema = { anyOf: [{ type: 'number' }, { type: 'string' }] };
const presentation = [
  { name: 'width', schema: dimensionSchema },
  { name: 'height', schema: dimensionSchema },
  { name: 'playing', type: 'boolean' },
  { name: 'loop', type: 'boolean' },
  { name: 'frame', type: 'number' },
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
    });
    return createElement(Fragment, null, viewer, frameDiagnostics?.result === result
      ? createElement('div', { role: 'alert' }, frameDiagnostics.message)
      : null);
  }

  return { 'vim3d:Scene': SceneBlock, 'scene:*': SceneBlock };
}

export const blockRegistry = createBlockRegistry();
