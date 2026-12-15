"""python3 -m unittest discover -s python/tests   (from the repository root)"""
import json
import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "python"))

from vim3d_builder import SceneBuilder, format_number  # noqa: E402

CASES = ROOT / "conformance" / "builder"


class Builder(unittest.TestCase):
    def test_writes_the_shared_cases_exactly(self):
        cases = sorted(CASES.glob("*.json"))
        self.assertTrue(cases)
        for case in cases:
            spec = json.loads(case.read_text())
            scene = SceneBuilder(**spec.get("options", {}))
            for call, args in spec["calls"]:
                getattr(scene, call)(**args)
            self.assertEqual(scene.text(), case.with_suffix(".vim3d").read_text(), case.name)

    def test_numbers(self):
        for value, text in [(0, "0"), (-0.0, "0"), (-0.0004, "0"), (0.0005, "0.001"), (-0.0005, "-0.001"), (1.0005, "1.001"),
                            (2.5, "2.5"), (-12.340, "-12.34"), (1e-9, "0"), (1234567.891, "1234567.891"), (3, "3")]:
            self.assertEqual(format_number(value), text)
        self.assertEqual(format_number(2.5, 0), "3")
        self.assertEqual(format_number(0.125, 2), "0.13")
        with self.assertRaises(ValueError):
            format_number(float("nan"))

    def test_refuses_what_would_not_compile(self):
        scene = SceneBuilder().box(name="a", size=(1, 1, 1))
        for bad in (
            lambda: scene.box(name="a", size=(1, 1, 1)),
            lambda: scene.box(name="two words", size=(1, 1, 1)),
            lambda: scene.box(name="b", size=(1, 1, 1), tags=["Wall"]),
            lambda: scene.box(name="c", size=(1, 1, 1), material={"colour": (1, 0, 0)}),
            lambda: scene.extrude(name="d", footprint=[(0, 0), (1, 0)], height=1),
            lambda: scene.extrude(name="e", footprint=[(0, 0), (1, 0), (1, 1)], height=0),
            lambda: scene.mesh(name="f", positions=[0, 0, 0, 1, 0, 0, 0, 1, 0], indices=[0, 1, 3]),
            lambda: scene.mesh(name="g", positions=[0, 0]),
        ):
            with self.assertRaises(ValueError):
                bad()


if __name__ == "__main__":
    unittest.main()
