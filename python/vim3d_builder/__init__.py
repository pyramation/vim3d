"""Write Vim3D scene files from code.

A program that works out a scene (from a survey, a plan, a dataset) should hand Vim3D boxes and extrusions, not
triangles. This builder writes the compact Spec 2 commands for them, checks names as it goes, and formats numbers the
same way as its TypeScript twin (`@vim3d/builder`), so both produce the same text for the same calls.

    from vim3d_builder import SceneBuilder

    scene = SceneBuilder()
    scene.raw("world sky on")
    scene.box(name="post", size=(0.3, 2.4, 0.3), at=(1, 1.2, 4), material={"diffuse": (0.6, 0.6, 0.6)})
    scene.extrude(name="slab", footprint=[(0, 0), (8, 0), (8, 5), (0, 5)], height=0.3, base=2.7, tags=["floor"])
    scene.camera(name="Front", position=(4, 2, 14), lookat=(4, 1.5, 0), fovy=40)
    scene.write("house.vim3d")

No dependencies. Python 3.9 or later.
"""
from __future__ import annotations

import math
import re
from typing import Iterable, Mapping, Optional, Sequence

__all__ = ["SceneBuilder", "format_number"]
__version__ = "0.1.0"

_NAME = re.compile(r'^[^\s/"#]+$')
_TAG = re.compile(r"^[a-z][a-z\d_-]*$")


def format_number(value: float, precision: int = 3) -> str:
    """A number with at most `precision` decimal places and no trailing zeros. Halves round away from zero.

    The TypeScript builder does the same arithmetic, so both write the same digits.
    """
    value = float(value)
    if not math.isfinite(value):
        raise ValueError(f"Not a finite number: {value}")
    unit = 10 ** precision
    scaled = math.floor(abs(value) * unit + 0.5)
    if scaled == 0:
        return "0"
    whole, rest = divmod(scaled, unit)
    digits = str(rest).rjust(precision, "0").rstrip("0") if precision else ""
    return ("-" if value < 0 else "") + str(whole) + ("." + digits if digits else "")


def _quote(path: str) -> str:
    if '"' in path or "\n" in path:
        raise ValueError(f"A path cannot hold a quote or a line break: {path!r}")
    return f'"{path}"' if re.search(r"\s", path) else path


class SceneBuilder:
    """Collects scene text. Every call returns the builder, so calls chain."""

    def __init__(self, precision: int = 3):
        if not isinstance(precision, int) or not 0 <= precision <= 9:
            raise ValueError("precision must be a whole number from 0 to 9")
        self._precision = precision
        self._lines = ["vim3d 2"]
        self._names: set[str] = set()

    def comment(self, text: str) -> "SceneBuilder":
        """A `#` comment line for each line of `text`."""
        self._lines += ["# " + line if line else "#" for line in text.split("\n")]
        return self

    def raw(self, text: str) -> "SceneBuilder":
        """Scene text passed through as it is: world settings, lights, anything this builder has no call for."""
        self._lines += [*text.rstrip("\n").split("\n"), ""]
        return self

    def include(self, path: str) -> "SceneBuilder":
        """Textual include of another scene file: it shares this scene's names."""
        self._lines += ["include " + _quote(path), ""]
        return self

    def instance(self, *, path: str, name: str, at=None, rotate=None, scale=None) -> "SceneBuilder":
        """An independent copy of another scene file (`import PATH as NAME`), placed as one object."""
        self._claim(name)
        self._lines += [f"import {_quote(path)} as {name}", *self._placement(at, rotate, scale), ""]
        return self

    def box(self, *, name: str, size: Sequence[float], at=None, rotate=None, scale=None, material=None, tags=None,
            hidden: bool = False) -> "SceneBuilder":
        """A box `size` = (width x, height y, depth z), centred on its origin."""
        width, height, depth = size
        return self._solid(name, "geo:box", [f"set width {self._n(width)}", f"set height {self._n(height)}", f"set depth {self._n(depth)}"],
                           at, rotate, scale, material, tags, hidden)

    def extrude(self, *, name: str, footprint: Sequence[Sequence[float]], height: float, base: float = 0, at=None, rotate=None,
                scale=None, material=None, tags=None, hidden: bool = False) -> "SceneBuilder":
        """A footprint of at least three (x, z) points raised `height` from `base`. The ring is closed for you."""
        if len(footprint) < 3:
            raise ValueError(f"{name}: a footprint needs at least three points")
        if not height > 0:
            raise ValueError(f"{name}: height must be positive")
        ring = ", ".join(f"[{self._n(x)}, {self._n(z)}]" for x, z in footprint)
        props = [f"set footprint [{ring}]", f"set height {self._n(height)}"]
        if base:
            props.append(f"set base {self._n(base)}")
        return self._solid(name, "geo:extrude", props, at, rotate, scale, material, tags, hidden)

    def mesh(self, *, name: str, positions: Sequence[float], indices: Optional[Sequence[int]] = None,
             colors: Optional[Sequence[float]] = None, at=None, rotate=None, scale=None, material=None, tags=None,
             hidden: bool = False) -> "SceneBuilder":
        """Triangles: flat x, y, z per vertex; flat vertex numbers per triangle; optional flat r, g, b per vertex."""
        if len(positions) % 3:
            raise ValueError(f"{name}: positions come in threes")
        if indices is not None:
            if len(indices) % 3:
                raise ValueError(f"{name}: indices come in threes")
            count = len(positions) // 3
            if any(not isinstance(i, int) or isinstance(i, bool) or not 0 <= i < count for i in indices):
                raise ValueError(f"{name}: an index points at no vertex")
        if colors is not None and len(colors) != len(positions):
            raise ValueError(f"{name}: colors need one r, g, b per vertex")
        props = [f"set positions [{self._list(positions)}]"]
        if indices is not None:
            props.append("set indices [" + ", ".join(str(i) for i in indices) + "]")
        if colors is not None:
            props.append(f"set colors [{self._list(colors)}]")
        return self._solid(name, "geo:mesh", props, at, rotate, scale, material, tags, hidden)

    def camera(self, *, name: str, position: Sequence[float], lookat: Sequence[float], fovy: Optional[float] = None,
               znear: Optional[float] = None, zfar: Optional[float] = None) -> "SceneBuilder":
        self._claim(name)
        self._lines += ["add camera", "name " + name, "position " + self._vec(position), "camera lookat " + self._vec(lookat)]
        for key, value in (("fovy", fovy), ("znear", znear), ("zfar", zfar)):
            if value is not None:
                self._lines.append(f"{key} {self._n(value)}")
        self._lines.append("")
        return self

    def text(self) -> str:
        """The scene file's text."""
        return "\n".join(self._lines).rstrip("\n") + "\n"

    def write(self, path) -> None:
        with open(path, "w", encoding="utf-8", newline="\n") as out:
            out.write(self.text())

    def _solid(self, name, kind, props, at, rotate, scale, material: Optional[Mapping], tags: Optional[Iterable[str]], hidden) -> "SceneBuilder":
        self._claim(name)
        tags = list(tags or [])
        for tag in tags:
            if not _TAG.match(tag) or tag == "none":
                raise ValueError(f"{name}: not a tag: {tag!r}")
        material = dict(material or {})
        unknown = set(material) - {"diffuse", "roughness", "metalness", "emission", "transmission", "ior", "texture"}
        if unknown:
            raise ValueError(f"{name}: unknown material fields: {', '.join(sorted(unknown))}")
        lines = ["add geo", "name " + name, *self._placement(at, rotate, scale)]
        diffuse = material.get("diffuse")
        if diffuse is not None:
            lines.append("diffuse " + self._vec(list(diffuse) + ([1] if len(diffuse) == 3 else [])))
        for key in ("roughness", "metalness"):
            if material.get(key) is not None:
                lines.append(f"{key} {self._n(material[key])}")
        if material.get("emission") is not None:
            lines.append("emission " + self._vec(material["emission"]) + " 1")
        for key in ("transmission", "ior"):
            if material.get(key) is not None:
                lines.append(f"{key} {self._n(material[key])}")
        if material.get("texture") is not None:
            lines.append("texture " + _quote(material["texture"]))
        if tags:
            lines.append("tag " + " ".join(sorted(set(tags))))
        if hidden:
            lines.append("hide")
        self._lines += [*lines, f"node /geo/{name} {kind}", *props, f"connect /geo/{name}/geometry /obj/{name}/geometry", ""]
        return self

    def _placement(self, at, rotate, scale) -> list[str]:
        lines = []
        if at is not None:
            lines.append("position " + self._vec(at))
        if rotate is not None:
            if len(rotate) != 4:
                raise ValueError("rotate is (degrees, x, y, z)")
            lines.append("rotate " + self._vec(rotate))
        if scale is not None:
            lines.append("scale " + self._vec(scale))
        return lines

    def _claim(self, name: str) -> None:
        if not isinstance(name, str) or not _NAME.match(name):
            raise ValueError(f"Not a name (no spaces, slashes, quotes or #): {name!r}")
        if name in self._names:
            raise ValueError(f"Two objects are named {name}")
        self._names.add(name)

    def _vec(self, values) -> str:
        return " ".join(self._n(v) for v in values)

    def _list(self, values) -> str:
        return ", ".join(self._n(v) for v in values)

    def _n(self, value) -> str:
        return format_number(value, self._precision)
