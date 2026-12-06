/** What the keyboard means right now; Escape returns to `normal` from every mode. */
export type Vim3DMode = 'normal' | 'command' | 'fly' | 'select' | 'move' | 'rotate' | 'insert';
/** `vi` is the original Vim3D keyboard; `game` keeps WASD flying in normal mode. */
export type Vim3DKeymapPreset = 'vi' | 'game';

/** One hotkey: `keys` are `KeyboardEvent.key` values, `command` is the palette line it equals. */
export interface Vim3DKeyBinding {
  readonly id: string;
  readonly keys: readonly string[];
  readonly label: string;
  readonly command?: string;
  /** Needs an `onEdit` host (the Constructive Desktop pane); disabled in the player. */
  readonly editing?: boolean;
}

const COMMON: readonly Vim3DKeyBinding[] = [
  { id: 'palette.open', keys: [':'], label: 'command palette' },
  { id: 'mode.normal', keys: ['Escape'], label: 'leave any mode' },
  { id: 'keys.show', keys: ['?'], label: 'this key sheet', command: 'keys' },
  { id: 'timeline.toggle', keys: [' '], label: 'play / pause', command: 'timeline play' },
  { id: 'timeline.previous', keys: ['ArrowLeft'], label: 'previous frame' },
  { id: 'timeline.next', keys: ['ArrowRight'], label: 'next frame' },
  { id: 'camera.zoomIn', keys: ['='], label: 'zoom in' },
  { id: 'camera.zoomOut', keys: ['-'], label: 'zoom out' },
  { id: 'screenshot', keys: ['9'], label: 'screenshot', command: 'screenshot' },
];

export const VI_KEYMAP: readonly Vim3DKeyBinding[] = [
  ...COMMON,
  { id: 'select.previous', keys: ['j'], label: 'previous object' },
  { id: 'select.next', keys: ['k'], label: 'next object' },
  { id: 'select.mode', keys: ['*'], label: 'select mode (click picks)' },
  { id: 'view.frame', keys: ['f'], label: 'frame selection or scene', command: 'frame' },
  { id: 'camera.reset', keys: ['h'], label: 'reset camera', command: 'reset' },
  { id: 'camera.top', keys: ['2'], label: 'top view', command: 'camera top' },
  { id: 'camera.lock', keys: ['c'], label: 'lock camera' },
  { id: 'camera.resetUp', keys: ['`'], label: 'camera up = +Y' },
  { id: 'fly.toggle', keys: ['g'], label: 'fly mode (WASD, QE, Shift)' },
  { id: 'display.wireframe', keys: ['w'], label: 'wireframe', command: 'display wireframe' },
  { id: 'display.smooth', keys: ['s'], label: 'smooth / flat shading' },
  { id: 'display.points', keys: ['p'], label: 'points' },
  { id: 'display.lights', keys: ['a'], label: 'lighting on / off', command: 'display lights' },
  { id: 'display.lightGizmos', keys: ['n'], label: 'show lights' },
  { id: 'display.textures', keys: ['t'], label: 'textures', command: 'display texture' },
  { id: 'display.axis', keys: ['7'], label: 'axis', command: 'display axis' },
  { id: 'display.grid', keys: ['o'], label: 'grid' },
  { id: 'display.default', keys: ['0'], label: 'default display', command: 'display default' },
  { id: 'drag.zoom', keys: ['x'], label: 'left drag zooms' },
  { id: 'drag.pan', keys: ['z'], label: 'left drag pans' },
  { id: 'edit.move', keys: ['m'], label: 'move mode (arrows nudge)', editing: true },
  { id: 'edit.rotate', keys: ['r'], label: 'rotate mode (arrows nudge)', editing: true },
  { id: 'edit.insert', keys: ['i'], label: 'insert mode', editing: true },
  { id: 'edit.undo', keys: ['u'], label: 'undo', editing: true },
  { id: 'edit.redo', keys: ['v'], label: 'redo', editing: true },
];

export const GAME_KEYMAP: readonly Vim3DKeyBinding[] = [
  ...COMMON,
  { id: 'view.frame', keys: ['f', 'F'], label: 'frame selection or scene', command: 'frame' },
  { id: 'camera.reset', keys: ['r', 'R'], label: 'reset camera', command: 'reset' },
];

/** `keymap` with each id in `keys` rebound (`[]` unbinds it). */
export function rebindKeymap(keymap: readonly Vim3DKeyBinding[],
  keys: Readonly<Record<string, readonly string[]>> = {}): readonly Vim3DKeyBinding[] {
  return keymap.map(binding => binding.id in keys ? { ...binding, keys: keys[binding.id] } : binding);
}
