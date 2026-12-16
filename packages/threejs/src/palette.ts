import { type Camera, Euler, type Mesh, type MeshPhongMaterial, Quaternion, Vector3 } from 'three';

import { VIM3D_COMMANDS } from './command-table.js';
import type { Vim3DEditResult, Vim3DViewControls } from './controls.js';

/** A row of the native command table (cpp/src/Commands.cpp), as `vim3d --commands-json` prints it. */
export interface Vim3DCommandRow {
  readonly name: string;
  readonly aliases: readonly string[];
  readonly signature: string;
  /** The kind of current object the command needs, if any. */
  readonly needs: string;
  /** Recorded to the scene's history: a modeling command, run through the host's `edit`. */
  readonly edits: boolean;
  readonly output: boolean;
  readonly summary: string;
}

/** One palette row: a scene command, a viewer command or a hotkey action. */
export interface Vim3DPaletteEntry {
  readonly name: string;
  readonly aliases: readonly string[];
  readonly args: string;
  readonly description: string;
  readonly key?: string;
  readonly kind: 'command' | 'viewer' | 'action';
  readonly enabled: boolean;
  /** Why the entry is disabled. */
  readonly reason?: string;
}

export interface Vim3DPaletteResult {
  readonly ok: boolean;
  readonly error?: string;
  /** Text to show, e.g. `ls` or `pinfo`. */
  readonly output?: readonly string[];
}

/** Runs a modeling command line against the host's scene graph. */
export type Vim3DPaletteEdit = (line: string, selection?: string) =>
  Vim3DEditResult | void | Promise<Vim3DEditResult | void>;

export interface Vim3DCommandPaletteOptions {
  readonly controls: Vim3DViewControls;
  /** Enables modeling commands (add, m, rotate, …); without it they are listed but disabled. */
  readonly edit?: Vim3DPaletteEdit;
  /** Persists the history; `null` keeps it in memory. Defaults to `localStorage` when there is one. */
  readonly history?: Pick<Storage, 'getItem' | 'setItem'> | null;
  readonly historyKey?: string;
}

const VIEWER: readonly Omit<Vim3DPaletteEntry, 'enabled' | 'kind'>[] = [
  { name: 'frame', aliases: [], args: '[NAME]', description: 'frames NAME, the selection or the scene' },
  { name: 'reset', aliases: [], args: '', description: 'back to the scene camera' },
  { name: 'ls', aliases: [], args: '', description: 'lists the objects' },
  { name: 'pinfo', aliases: ['info'], args: '[NAME]', description: 'shows the attributes of NAME or the selection' },
  { name: 'hide', aliases: [], args: 'NAME', description: 'hides NAME in this view' },
  { name: 'show', aliases: [], args: 'NAME', description: 'shows NAME again' },
  { name: 'graph', aliases: [], args: '[NAME]', description: 'opens the node graph' },
  { name: 'screenshot', aliases: [], args: '', description: 'saves a PNG of the view' },
  { name: 'keys', aliases: ['help'], args: '', description: 'shows the key sheet' },
];
/** Table commands the viewer runs itself, and the subcommands it understands. */
const RUNS = new Set(['view', 'display', 'camera', 's', 'timeline']);
const MAX_HISTORY = 200;

function words(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

function score(entry: Vim3DPaletteEntry, query: string): number {
  if (!query) return 1;
  const q = query.toLowerCase();
  const names = [entry.name, ...entry.aliases].map(name => name.toLowerCase());
  if (names.includes(q)) return 6;
  if (names.some(name => name.startsWith(q))) return 5;
  if (names.some(name => name.includes(q))) return 3;
  const name = entry.name.toLowerCase();
  let at = 0;
  for (const c of q) if ((at = name.indexOf(c, at) + 1) === 0) break;
  if (at) return 2;
  return entry.description.toLowerCase().includes(q) ? 1 : 0;
}

function commonPrefix(values: readonly string[]): string {
  if (!values.length) return '';
  let prefix = values[0];
  for (const value of values) while (!value.startsWith(prefix)) prefix = prefix.slice(0, -1);
  return prefix;
}

/** Top-level `|` alternatives of a signature, each as tokens with brackets and repeats stripped. */
function alternatives(signature: string): string[][] {
  const out: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i < signature.length; i++) {
    const c = signature[i];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === '|' && depth === 0) {
      out.push(signature.slice(start, i));
      start = i + 1;
    }
  }
  out.push(signature.slice(start));
  return out.map((alt): string[] => [...(alt.replace(/\{[^}]*\}/g, ' ').replace(/[[\]]/g, ' ').match(/\([^)]*\)\*?|\S+/g) ?? [])]);
}

/**
 * The `:` command palette over the native command table, viewer commands and hotkeys, with fuzzy
 * filtering, Tab completion and a persisted history. It is headless: {@link mountVim3DOverlay} draws it.
 */
export class Vim3DCommandPalette {
  private readonly controls: Vim3DViewControls;
  private readonly edit?: Vim3DPaletteEdit;
  private readonly storage?: Pick<Storage, 'getItem' | 'setItem'>;
  private readonly historyKey: string;
  private lines: string[];

  constructor(options: Vim3DCommandPaletteOptions) {
    this.controls = options.controls;
    this.edit = options.edit;
    this.historyKey = options.historyKey ?? 'vim3d.history';
    let storage: Pick<Storage, 'getItem' | 'setItem'> | undefined;
    try { storage = options.history === null ? undefined : options.history ?? globalThis.localStorage; } catch { storage = undefined; }
    this.storage = storage;
    let saved: unknown;
    try { saved = JSON.parse(this.storage?.getItem(this.historyKey) ?? '[]'); } catch { saved = []; }
    this.lines = Array.isArray(saved) ? saved.filter((line): line is string => typeof line === 'string') : [];
  }

  /** Past command lines, oldest first. */
  get history(): readonly string[] {
    return this.lines;
  }

  /** Every entry: the command table, viewer commands, then hotkey actions. */
  entries(): Vim3DPaletteEntry[] {
    const keys = new Map(this.controls.keymap.filter(binding => binding.command)
      .map(binding => [binding.command!.split(' ')[0], binding.keys[0]]));
    const table = VIM3D_COMMANDS.map((row): Vim3DPaletteEntry => {
      const enabled = RUNS.has(row.name) || (row.edits && !!this.edit) || (row.name === 'quit');
      return { name: row.name, aliases: row.aliases, args: row.signature, description: row.summary, kind: 'command',
        key: keys.get(row.name), enabled,
        ...(!enabled && { reason: row.edits ? 'edits the scene: open it in the Vim3D editor' : 'native vim3d only' }) };
    });
    const viewer = VIEWER.map((row): Vim3DPaletteEntry => ({ ...row, kind: 'viewer', key: keys.get(row.name), enabled: true }));
    const actions = this.controls.keymap.map((binding): Vim3DPaletteEntry => {
      const enabled = this.controls.canRun(binding.id);
      return { name: binding.id, aliases: [], args: '', description: binding.label, key: binding.keys[0],
        kind: 'action', enabled, ...(!enabled && { reason: 'edits the scene: open it in the Vim3D editor' }) };
    });
    return [...table, ...viewer, ...actions];
  }

  /** Entries matching the line's first word, best first; once a known command has arguments, just that command. */
  filter(text: string): Vim3DPaletteEntry[] {
    const [first = ''] = words(text);
    const entries = this.entries();
    if (/\s/.test(text.trimStart()) && first) {
      const exact = entries.filter(entry => entry.name === first || entry.aliases.includes(first));
      if (exact.length) return exact;
    }
    return entries.map(entry => [entry, score(entry, first)] as const).filter(([, value]) => value > 0)
      .sort((a, b) => b[1] - a[1] || +b[0].enabled - +a[0].enabled).map(([entry]) => entry);
  }

  /** Words that could come next at the end of `text`. */
  suggestions(text: string): string[] {
    const parts = text.split(/\s+/);
    const partial = parts.pop() ?? '';
    const typed = parts.filter(Boolean);
    if (!typed.length) {
      const entries = this.entries().filter(entry => entry.kind !== 'action' || partial.includes('.'));
      return [...new Set(entries.map(entry => [entry.name, ...entry.aliases].find(name => name.startsWith(partial)))
        .filter((name): name is string => !!name))].sort();
    }
    const entry = this.entries().find(row => row.name === typed[0] || row.aliases.includes(typed[0]));
    if (!entry) return [];
    const index = typed.length - 1;
    const out = new Set<string>();
    const names = this.controls.objects().map(path => path.replace(/^\/obj\//, ''));
    for (const alt of alternatives(entry.args)) {
      const options = (token: string): string[] => token === 'NAME' ? names
        : token === 'CAMERA' ? this.controls.cameras().map(path => path.replace(/^\/obj\//, ''))
          : token.startsWith('(') ? token.replace(/[()*]/g, '').split('|') : /^[a-z]+$/.test(token) ? [token] : [];
      if (typed.slice(1).every((word, i) => {
        const token = alt[i];
        if (!token) return false;
        const choices = options(token);
        return !choices.length || choices.includes(word);
      })) for (const option of alt[index] ? options(alt[index]) : []) if (option.startsWith(partial)) out.add(option);
    }
    return [...out];
  }

  /** `text` completed as far as it is unambiguous (Tab). */
  complete(text: string): string {
    const options = this.suggestions(text);
    if (!options.length) return text;
    const head = text.slice(0, text.length - (text.split(/\s+/).pop() ?? '').length);
    return options.length === 1 ? `${head}${options[0]} ` : `${head}${commonPrefix(options)}`;
  }

  /** The history line `steps` back from the newest (1 is the last line run). */
  recall(steps: number): string | undefined {
    return steps > 0 ? this.lines[this.lines.length - steps] : undefined;
  }

  /** Runs a command line or action id and records it in the history. */
  async run(text: string): Promise<Vim3DPaletteResult> {
    const line = text.trim().replace(/^:/, '');
    if (!line) return { ok: true };
    this.lines = [...this.lines.filter(entry => entry !== line), line].slice(-MAX_HISTORY);
    try { this.storage?.setItem(this.historyKey, JSON.stringify(this.lines)); } catch { /* storage full or blocked */ }
    const result = await this.execute(line);
    if (!result.ok) this.controls.emit('message', { text: result.error ?? 'failed', error: true });
    return result;
  }

  /** Attribute lines for `path`, as `pinfo` shows them. */
  attributes(path: string): string[] {
    const object = this.controls.player.adapter.getObject(path);
    if (!object) return [`${path}: no such object`];
    const fixed = (values: readonly number[]) => values.map(value => +value.toFixed(3)).join(' ');
    const material = (object as Mesh).material as MeshPhongMaterial | undefined;
    if (object.matrixAutoUpdate) object.updateMatrix();
    const position = new Vector3(), quaternion = new Quaternion(), scale = new Vector3();
    object.matrix.decompose(position, quaternion, scale);
    const rotation = new Euler().setFromQuaternion(quaternion);
    return [
      `name      ${path}`,
      `type      ${(object as Camera).isCamera ? 'camera' : (object as { isLight?: boolean }).isLight ? 'light' : object.type.toLowerCase()}`,
      `position  ${fixed(position.toArray())}`,
      `rotation  ${fixed([rotation.x, rotation.y, rotation.z].map(r => r * 180 / Math.PI))}`,
      `scale     ${fixed(scale.toArray())}`,
      `visible   ${object.visible && !this.controls.display.state.hidden.includes(path)}`,
      ...material?.color ? [`diffuse   ${fixed(material.color.toArray())}`] : [],
      `children  ${object.children.filter(child => child.name.startsWith('/obj/')).length}`,
    ];
  }

  private resolve(name: string | undefined): string | undefined {
    if (!name) return this.controls.getSelection();
    const path = name.startsWith('/') ? name : `/obj/${name}`;
    return this.controls.objects().includes(path) ? path : undefined;
  }

  private async execute(line: string): Promise<Vim3DPaletteResult> {
    const [command, ...args] = words(line);
    const controls = this.controls;
    const entry = this.entries().find(row => row.name === command || row.aliases.includes(command));
    if (!entry) return { ok: false, error: `not a command: ${command}` };
    if (!entry.enabled) return { ok: false, error: `${entry.name}: ${entry.reason}` };
    const ok = (value: boolean, error: string): Vim3DPaletteResult => value ? { ok: true } : { ok: false, error };
    if (entry.kind === 'action') return ok(controls.runAction(entry.name), `${entry.name} did nothing`);
    const named = (): Vim3DPaletteResult | string => {
      const path = this.resolve(args[0]);
      return path ?? { ok: false, error: args[0] ? `no object ${args[0]}` : `${entry.name}: nothing selected` };
    };
    switch (entry.name) {
    case 'quit': return ok(controls.setMode('normal'), '');
    case 'frame': {
      if (!args[0]) return ok(controls.runAction('view.frame'), 'nothing to frame');
      const path = named();
      if (typeof path !== 'string') return path;
      controls.frame(path);
      return { ok: true };
    }
    case 'reset': return ok(controls.runAction('camera.reset'), '');
    case 'ls': return { ok: true, output: controls.objects() };
    case 'pinfo': {
      const path = named();
      return typeof path === 'string' ? { ok: true, output: this.attributes(path) } : path;
    }
    case 'hide': case 'show': {
      const path = named();
      if (typeof path !== 'string') return path;
      controls.display.setHidden(path, entry.name === 'hide');
      controls.setDisplay({});
      return { ok: true };
    }
    case 'graph': controls.emit('open-graph', { path: this.resolve(args[0]) }); return { ok: true };
    case 'screenshot': return ok(controls.runAction('screenshot'), 'this renderer cannot take screenshots');
    case 'keys': return ok(controls.runAction('keys.show'), '');
    case 's': {
      const path = this.resolve(args[0]);
      if (!path) return { ok: false, error: `no object ${args[0] ?? ''}`.trim() };
      controls.select(path);
      return { ok: true };
    }
    case 'timeline': {
      const player = controls.player;
      if (args[0] === 'play') player.play();
      else if (args[0] === 'stop') player.pause();
      else if (args[0] === 'set' && Number.isInteger(+args[1])) { player.pause(); player.seek(+args[1]); }
      else return { ok: false, error: 'timeline (play|stop) | set INT' };
      return { ok: true };
    }
    case 'camera': {
      const alias: Record<string, string> = { r: 'right', l: 'left', b: 'back', f: 'front' };
      const view = alias[args[0]] ?? args[0];
      if (view === 'distance') return ok(controls.runAction('view.frame'), '');
      if (args[0] === 'lookat' && args.length === 4 && args.slice(1).every(arg => Number.isFinite(+arg))) {
        const view = controls.getView() ?? (controls.frameScene(), controls.getView());
        if (!view) return { ok: false, error: 'no camera' };
        controls.setView({ ...view, target: [+args[1], +args[2], +args[3]] });
        return { ok: true };
      }
      return ok(controls.setAxisView(view ?? ''), `camera: ${entry.args}`);
    }
    case 'view': {
      if (args[0] === 'cam' || args[0] === 'camera') {
        const path = this.resolve(args[1]);
        return ok(!!path && controls.lookThrough(path), `no camera ${args[1] ?? ''}`.trim());
      }
      if (args[0] === 'model') return ok(true, '');
      return { ok: false, error: `view ${args[0] ?? ''}: native vim3d only`.trim() };
    }
    case 'display': {
      const toggles: Record<string, string> = { wireframe: 'display.wireframe', axis: 'display.axis',
        texture: 'display.textures', lights: 'display.lights', default: 'display.default', select: 'select.mode' };
      if (args[0] === 'none') {
        controls.setDisplay({ axis: false, grid: false, lightGizmos: false });
        return { ok: true };
      }
      const id = toggles[args[0]];
      return id ? ok(controls.runAction(id), '') : { ok: false, error: `display ${args[0] ?? ''}: native vim3d only`.trim() };
    }
    default: {
      const result = await this.edit!(line, controls.getSelection());
      return result && !result.ok ? { ok: false, error: result.error ?? `${command} failed` } : { ok: true };
    }
    }
  }
}
