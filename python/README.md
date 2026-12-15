# vim3d-builder (Python)

Write Vim3D scene files from Python. One module, no dependencies, Python 3.9 or later.

```sh
pip install "git+https://github.com/pyramation/vim3d.git#subdirectory=python"
```

```python
from vim3d_builder import SceneBuilder

scene = SceneBuilder()
scene.raw("world sky on\nworld sun on")
scene.box(name="post", size=(0.3, 2.4, 0.3), at=(1, 1.2, 4), material={"diffuse": (0.6, 0.6, 0.6), "roughness": 0.85})
scene.extrude(name="slab", footprint=[(0, 0), (8, 0), (8, 5), (0, 5)], height=0.3, base=2.7, tags=["floor"])
scene.extrude(name="wall-fill", footprint=[(0, 0), (8, 0), (8, 0.2), (0, 0.2)], height=2.7, tags=["section"], hidden=True)
scene.camera(name="Front", position=(4, 2, 14), lookat=(4, 1.5, 0), fovy=40)
scene.write("house.vim3d")
```

Then `npx vim3d-cli check house.vim3d` and `npx vim3d-cli view house.vim3d`.

The calls are `box`, `extrude`, `mesh`, `camera`, `instance`, `include`, `raw`, `comment`, `text` and `write`, with
the same argument names as the TypeScript package [`@vim3d/builder`](../js/packages/builder/README.md), whose README
describes each. Both write the same text, digit for digit; `conformance/builder/` holds the cases both are tested
against.

Tests, from the repository root: `python3 -m unittest discover -s python/tests`.
