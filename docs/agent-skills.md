# Agent skills

Vim3D has two repository skills. Use
[`vim3d-scenes`](../.agents/skills/vim3d-scenes/SKILL.md) when an agent
needs to create or edit a scene, inspect existing
examples, or produce and verify frames. It holds the rules from
[SPEC.md](SPEC.md) that most often go wrong, and a loop for checking what a
scene draws, since version 1 of the format does not stop on a mistake. In a client that loads project skills,
select `vim3d-scenes`; otherwise point the agent directly at its `SKILL.md`.

Use [`vim3d-city-gis`](../.agents/skills/vim3d-city-gis/SKILL.md) for a
Spec 2 city app that fetches terrain and vector data at runtime. The
[San Francisco guide](sf-city.md) covers setup, live layers, the interactive
Three.js viewer, and rendering a bounded view with Blender Cycles.

The agent writes the same plain-text commands a person can enter in the Vim3D
window. Vim3D then executes them from the scene file. For example, ask:
“Create a scene with a sphere moving sideways, record it at 320×240, and show me
the first, middle, and last frames.” The agent can start from
[`scenes/record-demo`](../scenes/record-demo), set a fresh output directory,
run the binary under Xvfb if necessary, and validate the files before
reporting them.

The scene skill documents how to drive the existing executable; it does not install
a separate agent runtime or add an API. See the [scene format](scenes.md) and
[recorder guide](recording.md) for the underlying interface.
