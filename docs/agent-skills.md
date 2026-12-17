# Agent skills

Vim3D has one repository skill: [`vim3d-scenes`](../.agents/skills/vim3d-scenes/SKILL.md).
Use it when an agent needs to create or edit a scene, inspect existing
examples, or produce and verify frames. It holds the rules from
[SPEC.md](SPEC.md) that most often go wrong, and a loop for checking what a
scene draws, since version 1 of the format does not stop on a mistake. In a client that loads project skills,
select `vim3d-scenes`; otherwise point the agent directly at its `SKILL.md`.

The agent writes the same plain-text commands a person can enter in the Vim3D
window. Vim3D then executes them from the scene file. For example, ask:
“Create a scene with a sphere moving sideways, record it at 320×240, and show me
the first, middle, and last frames.” The agent can start from
[`scenes/record-demo`](../scenes/record-demo), set a fresh output directory,
run the binary under Xvfb if necessary, and validate the files before
reporting them.

The skill documents how to drive the existing executable; it does not install
a separate agent runtime or add an API. See the [scene format](scenes.md) and
[recorder guide](recording.md) for the underlying interface.
