import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const registry = 'https://registry.npmjs.org';
const repository = 'https://github.com/pyramation/vim3d';
const root = fileURLToPath(new URL('.', import.meta.url));
const packagesDir = join(root, 'packages');

function command(tool, args, stdio = 'inherit') {
  return execFileSync(tool, args, { cwd: root, encoding: 'utf8', stdio });
}

function workspacePackages() {
  const packages = new Map();
  for (const dir of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const pkg = JSON.parse(readFileSync(join(packagesDir, dir.name, 'package.json'), 'utf8'));
    if (!pkg.private) packages.set(pkg.name, pkg);
  }
  return packages;
}

function workspaceDependencies(pkg, packages) {
  return [...new Set(['dependencies', 'optionalDependencies', 'peerDependencies'].flatMap(field =>
    Object.entries(pkg[field] ?? {})
      .filter(([, range]) => range.startsWith('workspace:'))
      .map(([name]) => {
        if (!packages.has(name)) throw new Error(`No publishable workspace dependency ${name} for ${pkg.name}`);
        return packages.get(name);
      })
  ))];
}

function publishOrder(selected, packages) {
  const ordered = new Set();
  const visiting = new Set();
  function visit(pkg) {
    if (ordered.has(pkg)) return;
    if (visiting.has(pkg)) throw new Error(`Circular workspace dependency at ${pkg.name}`);
    visiting.add(pkg);
    for (const dep of workspaceDependencies(pkg, packages)) {
      if (selected.has(dep)) visit(dep);
    }
    visiting.delete(pkg);
    ordered.add(pkg);
  }
  for (const pkg of selected) visit(pkg);
  return ordered;
}

const published = new Set();
async function isPublished(spec) {
  if (published.has(spec)) return true;
  const versionAt = spec.lastIndexOf('@');
  const name = encodeURIComponent(spec.slice(0, versionAt));
  const version = encodeURIComponent(spec.slice(versionAt + 1));
  const response = await fetch(`${registry}/${name}/${version}`);
  await response.body?.cancel();
  if (response.status === 404) return false;
  if (!response.ok) throw new Error(`npm registry returned HTTP ${response.status} for ${spec}`);
  published.add(spec);
  return true;
}

function spec(pkg) {
  return `${pkg.name}@${pkg.version}`;
}

function packAndPublish(pkg, dryRun) {
  const destination = mkdtempSync(join(tmpdir(), 'vim3d-npm-'));
  try {
    command('pnpm', ['--filter', pkg.name, '--fail-if-no-match', 'pack', '--pack-destination', destination]);
    const tarballs = readdirSync(destination).filter(file => file.endsWith('.tgz'));
    if (tarballs.length !== 1) throw new Error(`Expected one tarball for ${spec(pkg)}`);
    const tarball = join(destination, tarballs[0]);
    const manifest = JSON.parse(command('tar', ['-xOzf', tarball, 'package/package.json'], 'pipe'));
    if (manifest.name !== pkg.name || manifest.version !== pkg.version || manifest.repository?.url !== repository) {
      throw new Error(`Unexpected name, version or repository in tarball for ${spec(pkg)}`);
    }
    const args = ['publish', tarball, '--access', 'public', '--registry', registry];
    command('npm', [...args, ...(dryRun ? ['--dry-run', '--force'] : ['--provenance'])]);
  } finally {
    rmSync(destination, { recursive: true, force: true });
  }
}

async function main() {
  const { values: options } = parseArgs({
    options: {
      package: { type: 'string' },
      'from-tag': { type: 'string' },
      'dry-run': { type: 'boolean' },
    },
  });
  const packages = workspacePackages();
  let selected = new Set(packages.values());
  if (options['from-tag'] !== undefined) {
    const tagged = [...selected].find(pkg => spec(pkg) === options['from-tag']);
    if (!tagged) throw new Error(`Tag does not match a workspace name and version: ${options['from-tag']}`);
    selected = new Set([tagged]);
  } else if (options.package) {
    const pkg = packages.get(options.package);
    if (!pkg) throw new Error(`Unknown publishable workspace package: ${options.package}`);
    selected = new Set([pkg]);
  }

  for (const pkg of publishOrder(selected, packages)) {
    if (!options['dry-run']) {
      if (await isPublished(spec(pkg))) {
        console.log(`Skipping ${spec(pkg)}: already published`);
        continue;
      }
      for (const dep of workspaceDependencies(pkg, packages)) {
        if (!(await isPublished(spec(dep)))) {
          throw new Error(`Publish ${spec(dep)} before ${spec(pkg)}`);
        }
      }
    }
    packAndPublish(pkg, options['dry-run']);
    published.add(spec(pkg));
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
