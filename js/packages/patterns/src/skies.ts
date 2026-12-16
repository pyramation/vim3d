import { type SkyDefinition, type SkyKinds, skyKinds } from './sky-kinds.js';

const number = (value: number): string => String(+value.toFixed(6));

/**
 * A sky written out as the scene lines that make it: `world` settings for the sun, the light of the sky and the
 * air, then a `geo:clouds` node and an object for each layer of cloud. It is a whole file, to be included.
 */
export function skyScene(name: string, sky: SkyDefinition): string {
  const { sun = 1, light = 1, haze, clouds = [] } = sky;
  let text = `vim3d 2
# ${name}: ${sky.about ?? 'a sky.'}
world sky on
world sky lighting on
world sun on
world sun intensity ${number(sun)}
world sky intensity ${number(light)}
world haze density ${number(haze?.density ?? 0)}
world haze height ${number(haze?.height ?? 0)}
world haze color ${(haze?.color ?? [1, 1, 1]).map(number).join(' ')}
`;
  clouds.forEach((layer, index) => {
    const { kind, colors, ...settings } = layer, node = clouds.length > 1 ? `sky-${name}-${index + 1}` : `sky-${name}`;
    text += `
node /geo/${node} geo:clouds
set kind ${kind}
${Object.entries(settings).map(([key, value]) => `set ${key} ${number(value as number)}\n`).join('')}${colors ? `set colors ${JSON.stringify(colors)}\n` : ''}add geo
name ${node}
connect /geo/${node}/geometry /obj/${node}/geometry
`;
  });
  return text;
}

/** The file a sky is included by: `skies/NAME.vim3d`. */
export const skyFile = (name: string): string => `skies/${name}.vim3d`;

type Read<T> = (file: string) => T | string | null;

/**
 * Lets a scene include a sky by name. Wraps the function a host reads a scene's files with: a file it does not
 * have, named `skies/NAME.vim3d` in any folder, is the sky of that name. A file the host does have comes first, so
 * a scene can keep its own copy of a sky and change it.
 */
export function withSkies<T>(read?: (file: string) => T | null, kinds: SkyKinds = skyKinds): Read<T> {
  return file => {
    const found = read?.(file) ?? null;
    if (found !== null) return found;
    const match = /(?:^|\/)skies\/([^/]+)\.vim3d$/.exec(file);
    return match && Object.hasOwn(kinds, match[1]) ? skyScene(match[1], kinds[match[1]]) : null;
  };
}
