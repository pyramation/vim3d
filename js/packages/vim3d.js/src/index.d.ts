export interface MountOptions {
  /** Scene file inside the bundled file system (scenes/, objects/, textures/, Channels/). Default `scenes/tutorial`. */
  scene?: string | null;
  print?: (text: string) => void;
  printErr?: (text: string) => void;
  /** Where to fetch `vim3d-wasm.wasm` and `vim3d-wasm.data` from; defaults to next to the module. */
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
  /** Runs one vim3d command line, as typed after `:`. */
  command(line: string): void;
  /** Loads a scene file from the module's file system. */
  load(path: string): void;
  /** Writes scene text to the file system and loads it. */
  loadScene(text: string, path?: string): void;
  unmount(): void;
}

export function mount(canvas: HTMLCanvasElement, options?: MountOptions): Promise<Vim3d>;
export function createVim3dModule(moduleArgs?: Record<string, unknown>): Promise<any>;
export default mount;
