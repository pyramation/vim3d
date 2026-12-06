import type { Vim3DViewControls } from './controls.js';
import type { Vim3DCommandPalette, Vim3DPaletteEntry } from './palette.js';

export interface Vim3DOverlayOptions {
  /** Shows the mode line; default true. */
  readonly modeLine?: boolean;
  /** Most palette rows listed; default 8. */
  readonly rows?: number;
}

export interface Vim3DOverlay {
  /** Opens the palette with `text` already typed. */
  openPalette(text?: string): void;
  /** Closes the palette, menu, key sheet and info panel. */
  close(): void;
  /** Removes every element and listener the overlay added. */
  dispose(): void;
}

const STYLE = `
.vim3d-overlay{position:absolute;inset:0;pointer-events:none;font:12px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;color:#e8e8e8}
.vim3d-overlay>*{pointer-events:auto}
.vim3d-mode{position:absolute;left:8px;bottom:6px;padding:2px 6px;background:#000a;border-radius:3px;pointer-events:none}
.vim3d-mode .vim3d-error{color:#ff8080}
.vim3d-palette,.vim3d-panel{position:absolute;left:8px;right:8px;bottom:30px;max-width:640px;background:#111e;border:1px solid #444;border-radius:4px}
.vim3d-palette input{box-sizing:border-box;width:100%;padding:6px 8px;background:transparent;border:0;border-bottom:1px solid #444;color:inherit;font:inherit;outline:none}
.vim3d-row{display:flex;gap:8px;padding:2px 8px;cursor:pointer;white-space:nowrap;overflow:hidden}
.vim3d-row.vim3d-active{background:#2f4f7f}
.vim3d-row.vim3d-disabled{opacity:.45}
.vim3d-row .vim3d-args,.vim3d-row .vim3d-desc{opacity:.7;overflow:hidden;text-overflow:ellipsis}
.vim3d-row .vim3d-key{margin-left:auto;opacity:.8}
.vim3d-panel{padding:6px 8px;max-height:60%;overflow:auto;white-space:pre}
.vim3d-menu{position:absolute;min-width:160px;background:#111e;border:1px solid #444;border-radius:4px;padding:2px 0}
`;

const MOUSE = [
  ['left drag', 'orbit'], ['middle / Shift+left drag', 'pan'], ['wheel', 'zoom (speed while flying)'],
  ['right drag + WASD/QE', 'fly; Shift is faster'], ['right click', 'object menu'],
];

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function keyName(key: string | undefined): string {
  return key === ' ' ? 'Space' : key?.replace(/^Arrow/, '') ?? '';
}

/**
 * Draws the mode line, `:` palette, right-click menu, `?` key sheet and info panel over `host`
 * (which should be positioned, e.g. `position: relative`). Used by `vim3d-cli view` and `@vim3d/react`.
 */
export function mountVim3DOverlay(host: HTMLElement, controls: Vim3DViewControls, palette: Vim3DCommandPalette,
  options: Vim3DOverlayOptions = {}): Vim3DOverlay {
  const root = element('div', 'vim3d-overlay');
  const style = element('style', '', STYLE);
  const mode = element('div', 'vim3d-mode');
  const box = element('div', 'vim3d-palette');
  const input = element('input', '');
  const list = element('div', '');
  const panel = element('div', 'vim3d-panel');
  const menu = element('div', 'vim3d-menu');
  input.spellcheck = false;
  input.setAttribute('aria-label', 'Vim3D command');
  box.append(input, list);
  root.append(style, mode, box, panel, menu);
  if (options.modeLine === false) mode.hidden = true;
  box.hidden = panel.hidden = menu.hidden = true;
  host.append(root);
  const rows = options.rows ?? 8;
  let active = 0, recall = 0, message: { text: string; error?: boolean } | undefined, shown: Vim3DPaletteEntry[] = [];

  const drawMode = () => {
    mode.textContent = '';
    const name = `-- ${controls.mode.toUpperCase()} -- `;
    mode.append(`${name}${controls.getSelection() ?? ''}`);
    if (message) mode.append(element('span', message.error ? 'vim3d-error' : '', ` ${message.text}`));
    mode.hidden = options.modeLine === false || !mode.textContent;
  };
  const drawList = () => {
    shown = palette.filter(input.value).slice(0, rows);
    active = Math.min(active, Math.max(shown.length - 1, 0));
    list.replaceChildren(...shown.map((entry, i) => {
      const row = element('div', `vim3d-row${i === active ? ' vim3d-active' : ''}${entry.enabled ? '' : ' vim3d-disabled'}`);
      row.title = entry.reason ?? entry.description;
      row.append(element('span', '', entry.name), element('span', 'vim3d-args', entry.args),
        element('span', 'vim3d-desc', entry.description), element('span', 'vim3d-key', keyName(entry.key)));
      row.addEventListener('mousedown', event => {
        event.preventDefault();
        input.value = entry.args ? `${entry.name} ` : entry.name;
        if (!entry.args) void submit(); else drawList();
      });
      return row;
    }));
  };
  const showPanel = (lines: readonly string[]) => {
    panel.textContent = lines.join('\n');
    panel.hidden = !lines.length;
  };
  const closeMenu = () => { menu.hidden = true; };
  let refocus: HTMLElement | undefined;
  const submit = async () => {
    const text = input.value.trim() ? input.value : shown[active] && !shown[active].args ? shown[active].name : '';
    if (controls.mode === 'command') controls.setMode('normal');
    const result = await palette.run(text);
    if (result.output) showPanel(result.output);
  };

  const onInputKey = (event: KeyboardEvent) => {
    event.stopPropagation();
    const ctrl = event.ctrlKey && !event.metaKey && !event.altKey;
    if (event.key === 'Escape') controls.setMode('normal');
    else if (event.key === 'Enter') void submit();
    else if (event.key === 'Tab') input.value = palette.complete(input.value);
    else if ((event.key === 'ArrowUp' || (ctrl && event.key === 'p')) && (!input.value || recall)) {
      const line = palette.recall(recall + 1);
      if (line !== undefined) input.value = palette.recall(++recall)!;
    } else if ((event.key === 'ArrowDown' || (ctrl && event.key === 'n')) && recall) {
      recall--;
      input.value = palette.recall(recall) ?? '';
    } else if (event.key === 'ArrowUp' || (ctrl && event.key === 'p')) active = Math.max(active - 1, 0);
    else if (event.key === 'ArrowDown' || (ctrl && event.key === 'n')) active = Math.min(active + 1, shown.length - 1);
    else return;
    event.preventDefault();
    drawList();
  };
  const onInput = () => {
    recall = 0;
    active = 0;
    drawList();
  };
  const onPointer = (event: Event) => {
    if (!menu.contains(event.target as Node)) closeMenu();
  };
  input.addEventListener('keydown', onInputKey);
  input.addEventListener('input', onInput);
  input.addEventListener('blur', () => { if (controls.mode === 'command') controls.setMode('normal'); });
  document.addEventListener('pointerdown', onPointer, true);

  const offs = [
    controls.on('mode', ({ mode: next }) => {
      message = undefined;
      if (next === 'normal') { closeMenu(); panel.hidden = true; }
      drawMode();
    }),
    controls.on('selection', drawMode),
    controls.on('message', next => { message = next; drawMode(); }),
    controls.on('palette', ({ open, text }) => {
      if (!open && box.contains(document.activeElement)) refocus?.focus({ preventScroll: true });
      box.hidden = !open;
      if (!open) return;
      refocus = document.activeElement instanceof HTMLElement && !box.contains(document.activeElement)
        ? document.activeElement : undefined;
      closeMenu();
      input.value = text;
      active = recall = 0;
      drawList();
      input.focus({ preventScroll: true });
    }),
    controls.on('keys', ({ open }) => {
      if (!open) {
        closeMenu();
        showPanel([]);
        return;
      }
      const lines = [...controls.keymap.filter(binding => binding.keys.length).map(binding =>
        `${binding.keys.map(keyName).join(' ').padEnd(10)} ${binding.label}${controls.canRun(binding.id) ? '' : ' (editor)'}`),
      '', ...MOUSE.map(([gesture, what]) => `${gesture.padEnd(22)} ${what}`)];
      showPanel(panel.hidden || !panel.textContent?.startsWith(lines[0]) ? lines : []);
    }),
    controls.on('menu', ({ path, clientX, clientY }) => {
      const rect = host.getBoundingClientRect();
      menu.replaceChildren(...controls.menuItems(path).map(item => {
        const row = element('div', `vim3d-row${item.enabled ? '' : ' vim3d-disabled'}`, item.label);
        row.addEventListener('click', () => {
          closeMenu();
          if (!item.enabled) return;
          if (item.id === 'object.attributes' && path) showPanel(palette.attributes(path));
          else controls.runAction(item.id, path);
        });
        return row;
      }));
      menu.style.left = `${clientX - rect.left}px`;
      menu.style.top = `${clientY - rect.top}px`;
      menu.hidden = false;
    }),
  ];
  drawMode();

  return {
    openPalette(text = '') {
      if (controls.setMode('command') && text) { input.value = text; drawList(); }
    },
    close() {
      if (controls.mode === 'command') controls.setMode('normal');
      box.hidden = panel.hidden = true;
      closeMenu();
    },
    dispose() {
      for (const off of offs) off();
      document.removeEventListener('pointerdown', onPointer, true);
      root.remove();
    },
  };
}
