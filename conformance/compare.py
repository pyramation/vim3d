"""Compare a conformance run with conformance/expected: text exactly, JSON numbers to 1e-6.

    python3 conformance/compare.py EXPECTED GOT [NATIVE_LEGACY]
"""
import json
import math
import os
import sys


def same(a, b, path):
    if isinstance(a, bool) or isinstance(b, bool) or not isinstance(a, (int, float)) or not isinstance(b, (int, float)):
        if type(a) is not type(b):
            return f"{path}: {a!r} is not {b!r}"
    if isinstance(a, dict):
        if a.keys() != b.keys():
            return f"{path}: keys {sorted(a)} are not {sorted(b)}"
        for k in a:
            d = same(a[k], b[k], f"{path}.{k}")
            if d:
                return d
    elif isinstance(a, list):
        if len(a) != len(b):
            return f"{path}: {len(a)} items, not {len(b)}"
        for i, (x, y) in enumerate(zip(a, b)):
            d = same(x, y, f"{path}[{i}]")
            if d:
                return d
    elif isinstance(a, (int, float)) and not isinstance(a, bool):
        if not math.isclose(a, b, rel_tol=1e-6, abs_tol=1e-6):
            return f"{path}: {a} is not {b}"
    elif a != b:
        return f"{path}: {a!r} is not {b!r}"
    return None


def main(expected, got, native_legacy=None):
    failed = 0
    legacy = 0
    names = sorted({os.path.relpath(os.path.join(d, f), root)
                    for root in (expected, got) for d, _, fs in os.walk(root) for f in fs})
    for name in names:
        e, g = os.path.join(expected, name), os.path.join(got, name)
        if not os.path.exists(e) or not os.path.exists(g):
            print(f"FAIL {name}: only {'got' if os.path.exists(g) else 'expected'}")
            failed += 1
            continue
        if name.endswith(".json"):
            problem = same(json.load(open(e)), json.load(open(g)), name)
        else:
            actual = open(g).read()
            problem = None if open(e).read() == actual else f"{name} differs"
            fallback = os.path.join(native_legacy, name) if native_legacy else None
            if problem and fallback and os.path.isfile(fallback) and open(fallback).read() == actual:
                print(f"LEGACY {name}: matches previous native output")
                legacy += 1
                continue
        if problem:
            print(f"FAIL {problem}")
            failed += 1
    print(f"{len(names) - failed - legacy} of {len(names)} conform")
    if legacy:
        print(f"{legacy} known native deviations")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
