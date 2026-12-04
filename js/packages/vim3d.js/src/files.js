/**
 * Which files a scene needs, so a page fetches only those instead of every
 * bundled scene, model, texture and channel.
 */

/** A line's words as vim3d reads them: a leading `:` dropped, "quotes" kept whole, `#` starting a word ends the line. */
export function words(line) {
  const out = [];
  const re = /"([^"]*)"|(\S+)/g;
  const text = line.replace(/^\s*:/, '');
  let m;
  while ((m = re.exec(text))) {
    if (m[1] === undefined && m[2].startsWith('#')) break;
    out.push(m[1] ?? m[2]);
  }
  return out;
}

const FILE_COMMANDS = new Set(['include', 'file', 'o', 'open', 'texture']);

/** The files one command line reads, as written. */
function lineReferences(w) {
  while (w[0] === 'at' && w.length > 2) w = w.slice(2);
  const [cmd, ...args] = w;
  if (FILE_COMMANDS.has(cmd) && args[0]) return [args[0]];
  if (cmd === 'load' && args[0] === 'channel' && args[1]) return [args[1]];
  if (cmd === 'load' && args.length === 1) return [args[0]];
  if (cmd === 'poly' && args[0] === 'group' && (args[1] === 'texture' || args[1] === 'material') && args[4]) return [args[4]];
  return [];
}

/** The files a scene, OBJ or MTL file refers to, without expanding `include`, `repeat` or `define`. */
export function references(text, path = '') {
  const refs = [];
  for (const line of text.split(/\r?\n/)) {
    const w = words(line);
    if (path.endsWith('.obj')) {
      if (w[0] === 'mtllib') refs.push(...w.slice(1));
    } else if (!path.endsWith('.mtl')) refs.push(...lineReferences(w));
  }
  return refs;
}

/** A path from the files folder: no leading `/`, `.` and `..` worked out. */
export function normalize(path) {
  const parts = [];
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/');
}

const folderOf = (path) => path.slice(0, path.lastIndexOf('/') + 1);

const closing = (lines, at) => {
  let open = 1;
  for (let i = at + 1; i < lines.length; i++) {
    const first = words(lines[i].text)[0];
    if (first === 'repeat' || first === 'begin' || first === 'define') open++;
    else if (first === 'end' && --open === 0) return i;
  }
  return lines.length;
};

/**
 * The files a scene reads once expanded as vim3d expands it (`Scene.cpp`):
 * `include` from the including file's folder, `$i` in a `repeat`, `$PARAM` in a
 * `define`'s body. `read(path)` gives an included file's text, or null.
 */
export async function sceneReferences(text, path, read, defines = new Map()) {
  const refs = [];
  const calling = [];
  let depth = 0;

  const expand = async (lines, version, index) => {
    for (let at = 0; at < lines.length; at++) {
      const line = { ...lines[at] };
      if (index !== undefined) line.text = line.text.split('$i').join(index);
      const w = words(line.text);
      const first = w[0];
      if (version >= 2 && first === 'include') {
        if (w.length !== 2 || depth > 16) continue;
        const included = w[1].startsWith('/') ? normalize(w[1]) : normalize(folderOf(line.file) + w[1]);
        const body = await read(included);
        if (body == null) continue;
        depth++;
        await expandFile(body, included);
        depth--;
      } else if (version >= 2 && first === 'repeat') {
        const close = closing(lines, at);
        const times = w.length === 2 && /^\d+$/.test(w[1]) ? Number(w[1]) : 0;
        for (let i = 0; i < times; i++) await expand(lines.slice(at + 1, close), version, String(i));
        at = close;
      } else if (version >= 2 && first === 'define') {
        const close = closing(lines, at);
        // every body a name has had, since which one the engine holds when a call runs can turn on timing (at N load ...)
        if (w.length >= 2) {
          const made = { params: w.slice(2), body: lines.slice(at + 1, close) };
          const key = JSON.stringify([made.params, made.body.map((b) => [folderOf(b.file), b.text])]);
          const bodies = defines.get(w[1]) || [];
          if (!bodies.some((d) => d.key === key)) bodies.push({ ...made, key });
          defines.set(w[1], bodies);
        }
        at = close;
      } else if (first && defines.has(first)) {
        if (calling.includes(first)) continue;
        calling.push(first);
        for (const d of defines.get(first)) {
          if (w.length - 1 !== d.params.length) continue;
          const order = d.params.map((_, k) => k).sort((x, y) => d.params[y].length - d.params[x].length);
          const body = d.body.map((b) => {
            let t = b.text;
            for (const k of order) {
              const arg = w[k + 1].includes(' ') ? `"${w[k + 1]}"` : w[k + 1];
              t = t.split('$' + d.params[k]).join(arg);
            }
            return { ...b, text: t };
          });
          await expand(body, version);
        }
        calling.pop();
      } else {
        if (first !== 'include') refs.push(...lineReferences(w));
      }
    }
  };

  const expandFile = async (body, file) => {
    const lines = body.split(/\r?\n/).map((t) => ({ text: t, file }));
    const v = lines.find((l) => words(l.text).length);
    const vw = v ? words(v.text) : [];
    const version = vw[0] === 'vim3d' && vw[1] === '2' ? 2 : 1;
    await expand(vw[0] === 'vim3d' ? lines.slice(lines.indexOf(v) + 1) : lines, version);
  };

  await expandFile(text, path);
  return refs.map(normalize);
}

const scanned = (path) => !/\.[^/.]+$/.test(path) || /\.(vim3d|obj)$/i.test(path);

/**
 * Fetches files from `base` (a URL ending in `/`) along with everything they
 * refer to, and writes them into an Emscripten file system once one is attached.
 * `base/index.json`, when there is one, lists what exists there, so nothing
 * missing is asked for.
 */
export function createLoader(base, fetchFn = globalThis.fetch) {
  const files = new Map();
  const fetched = new Map();
  let fs = null;
  const ready = fetchFn(new URL('index.json', base))
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null)
    .then((list) => (Array.isArray(list) ? new Set(list) : null));

  const write = (path, bytes) => {
    const dir = path.slice(0, path.lastIndexOf('/'));
    if (dir) fs.mkdirTree('/' + dir);
    fs.writeFile('/' + path, bytes);
  };

  const fetchOne = async (path, index) => {
    if (index && !index.has(path)) return null;
    let res;
    try {
      res = await fetchFn(new URL(path, base));
    } catch {
      return null;
    }
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    files.set(path, bytes);
    if (fs) write(path, bytes);
    return bytes;
  };
  const get = (path, index) => {
    if (!fetched.has(path)) fetched.set(path, fetchOne(path, index));
    return fetched.get(path);
  };
  const decode = (bytes) => new TextDecoder().decode(bytes);
  const isScene = (path) => scanned(path) && !path.endsWith('.obj');

  const known = (defines) => [...defines.values()].reduce((n, bodies) => n + bodies.length, 0);

  // a scene's defines carry on into the scenes it loads, in the order it loads them;
  // a scene is read again when defines have been added since it was last read, up to 8 times so load cycles end
  const visit = async (path, index, visited, text, defines = new Map()) => {
    const seen = visited.get(path);
    if (seen && (seen.known === known(defines) || seen.reads >= 8)) return;
    visited.set(path, { known: known(defines), reads: (seen ? seen.reads : 0) + 1 });
    if (text === undefined) {
      const bytes = await get(path, index);
      if (!bytes || !scanned(path)) return;
      text = decode(bytes);
    }
    const read = async (p) => {
      const bytes = await get(p, index);
      return bytes && decode(bytes);
    };
    const refs = path.endsWith('.obj') ? references(text, path).map(normalize) : await sceneReferences(text, path, read, defines);
    refs.forEach((ref) => get(ref, index));
    await Promise.all([
      ...refs.filter((ref) => !isScene(ref)).map((ref) => visit(ref, index, visited)),
      (async () => {
        for (const ref of refs.filter(isScene)) await visit(ref, index, visited, undefined, defines);
      })()
    ]);
  };

  return {
    files,
    /** Fetches these files and what they refer to, including through includes and OBJ material libraries. */
    /** `defines`: the defines the engine holds already, which these scenes may use; theirs are added to it. */
    async preload(paths, defines) {
      const index = await ready;
      const visited = new Map();
      await Promise.all(paths.map((p) => visit(normalize(p), index, visited, undefined, defines)));
    },
    /** Fetches what scene text not yet in a file refers to; `path` is where it will be written. */
    async preloadScene(text, path, defines) {
      await visit(normalize(path), await ready, new Map(), text, defines);
    },
    /** Writes what has been fetched into `FS`, and every later fetch as it arrives. */
    attach(FS) {
      fs = FS;
      for (const [path, bytes] of files) write(path, bytes);
    }
  };
}
