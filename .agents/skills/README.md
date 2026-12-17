# Vim3D agent skills

Install these generic skills unchanged. They are independent of any city's
datasets and can be used on their own or together.

| Skill | Use it for |
| --- | --- |
| [`vim3d-scenes`](vim3d-scenes/SKILL.md) | Author, animate, check and export Vim3D scenes. |
| [`vim3d-public-data`](vim3d-public-data/SKILL.md) | Catalog public endpoints and choose bounded readers for geometry, GeoJSON, elevation and other data. |
| [`vim3d-city-gis`](vim3d-city-gis/SKILL.md) | Build a Vim3D city view from those layers, preview it in Three.js, and bake a Cycles render. |

## Install in another repository

Run from the downstream repository root and select the skills and agents
you want:

~~~sh
npx skills add vim3d/vim3d
~~~

Or, for an agent that reads `.agents/skills/`, copy the skill directories
from a Vim3D checkout. For a first install:

~~~sh
vim3d_src="$(mktemp -d)"
git clone --depth 1 git@github.com:vim3d/vim3d.git "$vim3d_src/vim3d"
mkdir -p .agents/skills
for skill in vim3d-scenes vim3d-public-data vim3d-city-gis; do
  cp -R "$vim3d_src/vim3d/.agents/skills/$skill" .agents/skills/
done
~~~

Copy whole directories, not just the skill text. The skills link to upstream
reference docs so a downstream repository does not need a copy of Vim3D's
docs or examples just to use them. Installing the instructions does not
install any Vim3D binaries or JavaScript packages.

## Add city-specific knowledge beside them

Give the local skill its own name, such as
`.agents/skills/example-city-data/SKILL.md`. Use it to describe **where and
how to get this city's data**, not how the Vim3D pipeline works:

- Keep a source catalog with canonical public endpoints or tile templates,
  metadata and credit links, and the geometry, ID and attribute fields.
- Record the starting bbox, coverage, CRS, coordinate order, units and
  elevation datum, plus provider quirks such as pagination, CORS or nulls.
- Refer the agent to `vim3d-public-data` for bounded loading policies and to
  `vim3d-city-gis` for projection, nodes, preview and bake. Keep the local
  catalog and any references inside the local skill directory.
- Commit references and adapters, not downloads or generated scene data.
  Update the installed Vim3D skills independently of the local one.

The [San Francisco walkthrough](https://github.com/san-francisco-data/vim3d-sf-starter/blob/main/docs/sf-city.md) shows this pattern
with real sources. It is a worked example, not an installable SF skill.
