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

/** The files a scene, OBJ or MTL file refers to, as written (they may hold `$i` or a define's `$PARAM`). */
export function references(text, path = '') {
  const refs = [];
  const obj = path.endsWith('.obj');
  for (const line of text.split(/\r?\n/)) {
    let w = words(line);
    if (obj) {
      if (w[0] === 'mtllib') refs.push(...w.slice(1));
      continue;
    }
    while (w[0] === 'at' && w.length > 2) w = w.slice(2);
    const [cmd, ...args] = w;
    if (FILE_COMMANDS.has(cmd) && args[0]) refs.push(args[0]);
    else if (cmd === 'load' && args[0] === 'channel' && args[1]) refs.push(args[1]);
    else if (cmd === 'load' && args.length === 1) refs.push(args[0]);
    else if (cmd === 'poly' && args[0] === 'group' && (args[1] === 'texture' || args[1] === 'material') && args[4]) refs.push(args[4]);
  }
  return refs;
}

export const normalize = (path) => path.replace(/^(\.\/|\/)+/, '');

/** The bundled files a reference can mean: itself, or with `$i` / `$PARAM` matched against the index. */
export function resolve(ref, index) {
  const path = normalize(ref);
  if (!path.includes('$')) return [path];
  if (!index) return [];
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('^' + path.split(/\$[A-Za-z_]\w*/).map(escape).join('[^/]*') + '$');
  return [...index].filter((file) => re.test(file));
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
    if (index && !index.has(path)) return [];
    let res;
    try {
      res = await fetchFn(new URL(path, base));
    } catch {
      return [];
    }
    if (!res.ok) return [];
    const bytes = new Uint8Array(await res.arrayBuffer());
    files.set(path, bytes);
    if (fs) write(path, bytes);
    return scanned(path) ? references(new TextDecoder().decode(bytes), path) : [];
  };

  return {
    files,
    /** Fetches these files and what they refer to, including through includes and OBJ material libraries. */
    async preload(refs) {
      const index = await ready;
      const visited = new Set();
      let queue = refs;
      while (queue.length) {
        const paths = [...new Set(queue.flatMap((ref) => resolve(ref, index)))].filter((p) => !visited.has(p));
        paths.forEach((p) => visited.add(p));
        queue = (await Promise.all(paths.map((p) => {
          if (!fetched.has(p)) fetched.set(p, fetchOne(p, index));
          return fetched.get(p);
        }))).flat();
      }
    },
    /** Writes what has been fetched into `FS`, and every later fetch as it arrives. */
    attach(FS) {
      fs = FS;
      for (const [path, bytes] of files) write(path, bytes);
    }
  };
}
