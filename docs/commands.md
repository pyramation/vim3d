# Scene commands

See the [Vim3D specification](SPEC.md) for scene syntax and command behavior.

## Scene imports

`import PATH as NAME` loads a scene as an independent, namespaced instance.
For example, `import buildings/hall.vim3d as east` makes `/obj/east` the
current transform root and mounts imported nodes under `east` in their
respective contexts. Import the same file under another alias to place it
again. Paths are relative to the file containing the import, and imports
cannot run in timed events. See [Scene imports](SPEC.md#scene-imports).
