export interface MountOptions {
  /** Scene to load at start, a path under `files` (`scenes/`, `objects/`, `textures/`, `Channels/`). Default `scenes/tutorial`; `null` starts empty. */
  scene?: string | null;
  /** URL of the folder the scene files are fetched from. Default: the package's `files/`, next to the module. */
  files?: string;
  /** More files to fetch before starting, for commands you will run later (`file objects/sphere.obj`, ...). */
  preload?: string[];
  /** Used instead of `fetch` to get the scene files. */
  fetch?: (url: URL) => Promise<Response>;
  print?: (text: string) => void;
  printErr?: (text: string) => void;
  /** Where to fetch `vim3d-wasm.wasm` from; defaults to next to the module. */
  locateFile?: (path: string, prefix: string) => string;
  /** Whether a key event goes to vim3d. Default: only while the canvas has focus. */
  keyboardTarget?: (event: KeyboardEvent) => boolean;
  /** Follow the canvas's CSS size. Default true. */
  autoResize?: boolean;
}

export interface Vim3d {
  /** The Emscripten module (FS, ccall, ...). */
  module: any;
  resize(width?: number, height?: number): void;
  /** Runs one vim3d command line, as typed after `:`. Files it names must be fetched first (`preload`). */
  command(line: string): void;
  /** Fetches files, and what they refer to, into the module's file system. */
  preload(paths: string[]): Promise<void>;
  /** Fetches a scene and its files, then loads it. */
  load(path: string): Promise<void>;
  /** Fetches the files scene text refers to, writes it to the file system and loads it. */
  loadScene(text: string, path?: string): Promise<void>;
  unmount(): void;
}

export interface Loader {
  files: Map<string, Uint8Array>;
  /** `defines`: the engine's defines so far, used and added to by these scenes. */
  preload(paths: string[], defines?: Map<string, unknown>): Promise<void>;
  preloadScene(text: string, path: string, defines?: Map<string, unknown>): Promise<void>;
  attach(FS: any): void;
}

export function mount(canvas: HTMLCanvasElement, options?: MountOptions): Promise<Vim3d>;
/** The files a scene (or, with a `.obj` path, an OBJ file) refers to, as written. */
export function references(text: string, path?: string): string[];
/** The files a scene reads once `include`, `repeat` and `define` are expanded; `read` gives an included file's text. */
export function sceneReferences(text: string, path: string, read: (path: string) => Promise<string | null>): Promise<string[]>;
export function createLoader(base: URL | string, fetch?: (url: URL) => Promise<Response>): Loader;
export function createVim3dModule(moduleArgs?: Record<string, unknown>): Promise<any>;
export default mount;
