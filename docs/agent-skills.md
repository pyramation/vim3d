# Agent skills

The [skill index](../.agents/skills/README.md) lists the generic Vim3D skills
and shows how to install them unchanged in another repository. In an agent
client that loads project skills, select a skill by name; otherwise point the
agent to its `SKILL.md`.

- [`vim3d-scenes`](../.agents/skills/vim3d-scenes/SKILL.md): author, animate,
  check and export scenes.
- [`vim3d-public-data`](../.agents/skills/vim3d-public-data/SKILL.md): catalog
  public sources and fetch only the data a view needs, without committing
  downloaded geometry, GeoJSON, elevation or other datasets.
- [`vim3d-city-gis`](../.agents/skills/vim3d-city-gis/SKILL.md): compose
  those layers in a Vim3D scene, preview in Three.js, and bake a view for Cycles.

Give a city repository its own skill for local endpoints, fields and quirks
beside the installed skills. The [San Francisco guide](https://github.com/san-francisco-data/vim3d-sf-starter/blob/main/docs/sf-city.md) is a
worked example; none of the generic skills requires its datasets.

With the scene skill, the agent writes the same plain-text commands a person
can enter in the Vim3D window. For example, ask:
“Create a scene with a sphere moving sideways, record it at 320×240, and show me
the first, middle, and last frames.” The agent can start from
[`scenes/record-demo`](../cpp/scenes/record-demo), set a fresh output directory,
run the binary under Xvfb if necessary, and validate the files before
reporting them.

Skills are instructions; they do not install a runtime or add an API.
See the [scene format](scenes.md) and
[recorder guide](recording.md) for the underlying interface.
