"""Build and render a Vim3D render scene (from @vim3d/blender) with Blender Cycles.

blender --background --factory-startup --python vim3d_cycles.py -- scene.json out.png '{"width":1280,...}'

Vim3D is Y-up (+X east, +Y up, -Z north); Blender is Z-up, so (x, y, z) -> (x, -z, y).
Light units follow SPEC.md Lighting; three.js and Cycles both reflect albedo * E / pi:
  directional: Sun strength = E (W/m^2)
  point, spot: power = 4 pi I (W), I radiant intensity
  area:        power = pi L w h (W), L radiance
Approximate fill (ambient, hemisphere, default sky) is not world light: each material adds
albedo * fill(n) / pi as emission, times 1 - strength * (1 - AO(radius)) when AO is on,
while physical sky lighting uses the same AO multiplier on base color as a contact tint.
Haze is a Principled Volume box around the scene: density * exp(-height / falloff)
per metre. Beams are camera-only additive shafts; in haze each also casts a narrow
spot that only the volume sees (so the air glows around it), and `light` beams let
that spot light and shadow surfaces too, at `beamPower` W/sr per unit intensity.
"""
import base64
import json
import math
import os
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from urllib.request import urlretrieve

import bpy
from mathutils import Matrix, Vector


def axis(v):
    return Vector((v[0], -v[2], v[1]))


AXES = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def places(data):
    """Where a mesh drawn at many places stands: a Blender-space matrix for each."""
    m = data.get("instances") or []
    turn = AXES.inverted()
    return [AXES @ Matrix([m[i + r:i + 16:4] for r in range(4)]) @ turn for i in range(0, len(m) - 15, 16)]


def basis(direction, up=(0.0, 1.0, 0.0)):
    """Rotation whose local -Z is `direction` and local +Y leans to `up` (Vim3D axes)."""
    z = -axis(direction).normalized()
    hint = axis(up)
    if abs(hint.normalized().dot(z)) > 1 - 1e-6:
        hint = Vector((0.0, 0.0, 1.0)) if abs(z.z) < 0.9 else Vector((0.0, 1.0, 0.0))
    x = hint.cross(z).normalized()
    y = z.cross(x)
    return Matrix((x, y, z)).transposed().to_4x4()


def place(obj, position, direction, up=(0.0, 1.0, 0.0)):
    obj.matrix_world = Matrix.Translation(axis(position)) @ basis(direction, up)


def vim3d_axis(v):
    return [v[0], v[2], -v[1]]


def closed(obj):
    """True when obj's mesh is watertight once coincident vertices are welded: every edge joins two faces."""
    mesh = obj.data
    if not mesh.polygons:
        return False
    key = [tuple(round(c, 5) for c in v.co) for v in mesh.vertices]
    uses = {}
    for poly in mesh.polygons:
        ring = [key[i] for i in poly.vertices]
        for a, b in zip(ring, ring[1:] + ring[:1]):
            edge = (a, b) if a < b else (b, a)
            uses[edge] = uses.get(edge, 0) + 1
    return all(n == 2 for n in uses.values())


def inside(obj, p):
    """True when world point p is behind the closest surface of obj's closed mesh."""
    local = obj.matrix_world.inverted() @ p
    box = [Vector(c) for c in obj.bound_box]
    if any(local[i] < min(c[i] for c in box) or local[i] > max(c[i] for c in box) for i in range(3)):
        return False
    ok, loc, normal, _ = obj.closest_point_on_mesh(local)
    return ok and normal.dot(loc - local) > 0


def exit_distance(obj, p, d, reach):
    inverse = obj.matrix_world.inverted()
    local, direction = inverse @ p, (inverse.to_3x3() @ d).normalized()
    hit, loc, normal, _ = obj.ray_cast(local, direction, distance=reach)
    if not hit or normal.dot(direction) <= 0:
        return None
    return (obj.matrix_world @ loc - p).length


def emerge(data, solids, reach=5.0):
    """Move a beam's origin out of the closed solids enclosing it (fixture heads, rigs)."""
    o, d = axis(data["origin"]), axis(data["direction"]).normalized()
    exits = [exit_distance(obj, o, d, reach) for obj in solids if inside(obj, o)]
    exits = [e for e in exits if e is not None]
    if not exits:
        return data
    t = max(exits) + 1e-3
    if t >= data["length"]:
        return data
    width = data["width"] + 2 * t * math.tan(math.radians(data["spread"]))
    return dict(data, origin=vim3d_axis(o + d * t), length=data["length"] - t, width=width)


def lens(data, settings):
    """The fixture's exit aperture, glowing in the beam colour."""
    radius = max(data["width"] / 2, settings.get("lensRadius", 0.05))
    bpy.ops.mesh.primitive_circle_add(vertices=24, radius=radius, fill_type="NGON")
    obj = bpy.context.active_object
    obj.name = data["name"] + ".lens"
    mat = bpy.data.materials.new(obj.name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.remove(nodes["Principled BSDF"])
    emission = nodes.new("ShaderNodeEmission")
    emission.inputs["Color"].default_value = (*data["color"], 1.0)
    emission.inputs["Strength"].default_value = data["intensity"] * settings.get("lensGlow", 20.0)
    mat.node_tree.links.new(emission.outputs[0], nodes["Material Output"].inputs["Surface"])
    obj.data.materials.append(mat)
    place(obj, data["origin"], data["direction"])
    ray_visibility(obj, surfaces=False, volume=False)


def mean(c):
    return (c[0] + c[1] + c[2]) / 3


_BUILTIN_SIZE = 64
_BUILTIN_NAMES = ("asphalt", "brick", "concrete", "grass", "stone", "water", "windows", "wood")
_BUILTIN_STRENGTH = {
    "asphalt": 0.6, "brick": 2.5, "concrete": 1.5, "grass": 0.8,
    "stone": 2.0, "water": 0.5, "windows": 3.0, "wood": 0.8,
}
_IMAGE_CACHE = {}
# The images the scene made itself: a texture whose asset is "image:N" is the one at N.
_SCENE_IMAGES = []


def _imul(a, b):
    return (a * b) & 0xFFFFFFFF


def _noise(x, y, seed):
    h = _imul((x * 374761393 + y * 668265263 + seed * 2147483647) & 0xFFFFFFFF, 1274126177)
    h = _imul((h ^ (h >> 13)) & 0xFFFFFFFF, 1103515245)
    return ((h ^ (h >> 16)) & 0xFFFFFFFF) / 4294967295.0


def _mix3(a, b, t):
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)


def _shade3(c, k):
    return (c[0] * k, c[1] * k, c[2] * k)


def _builtin_color(name, x, y):
    if name == "asphalt":
        return _shade3((70, 72, 76), 0.8 + 0.4 * _noise(x, y, 1))
    if name == "brick":
        row = y // 4
        offset = 4 if row % 2 else 0
        if y % 4 == 0 or (x + offset) % 8 == 0:
            return (196, 188, 172)
        brick = _mix3((150, 62, 45), (178, 88, 60), _noise((x + offset) // 8, row, 2))
        return _shade3(brick, 0.9 + 0.2 * _noise(x, y, 3))
    if name == "concrete":
        joint = -0.15 if (x % 32 == 0 or y % 32 == 0) else 0.0
        return _shade3((168, 166, 160), 0.88 + 0.2 * _noise(x, y, 4) + joint)
    if name == "grass":
        return _mix3((58, 112, 44), (96, 150, 60), _noise(x, y, 5))
    if name == "stone":
        if x % 16 == 0 or y % 16 == 0:
            return (90, 88, 84)
        cell = _noise(x // 16, y // 16, 6)
        return _shade3(_mix3((128, 126, 120), (160, 154, 144), cell), 0.9 + 0.15 * _noise(x, y, 7))
    if name == "water":
        t = 0.5 + 0.5 * math.sin((x + 2 * math.sin(y / 5.0)) / 3.0) * _noise(x >> 2, y >> 2, 8)
        return _mix3((28, 74, 120), (52, 112, 160), t)
    if name == "windows":
        px = x % 32
        if px < 5 or px > 26 or y < 14 or y > 54:
            return _shade3((186, 180, 168), 0.92 + 0.1 * _noise(x, y, 10))
        if _noise(x // 32, 0, 9) > 0.6:
            return (236, 210, 140)
        return _mix3((44, 66, 92), (92, 122, 150), (y - 14) / 40.0)
    t = 0.5 + 0.5 * math.sin(x / 2.0 + 3 * _noise(x >> 3, y >> 4, 11))
    return _shade3(_mix3((120, 78, 44), (156, 106, 62), t), 0.9 + 0.1 * _noise(x, y, 12))


def _builtin_height(name, x, y):
    if name == "asphalt":
        return _noise(x, y, 1)
    if name == "brick":
        offset = 4 if (y // 4) % 2 else 0
        return 0.0 if (y % 4 == 0 or (x + offset) % 8 == 0) else 0.85 + 0.15 * _noise(x, y, 3)
    if name == "concrete":
        return 0.2 if (x % 32 == 0 or y % 32 == 0) else 0.8 + 0.2 * _noise(x, y, 4)
    if name == "grass":
        return _noise(x, y, 5)
    if name == "stone":
        return 0.0 if (x % 16 == 0 or y % 16 == 0) else 0.7 + 0.3 * _noise(x // 16, y // 16, 6)
    if name == "water":
        return 0.5 + 0.5 * math.sin((x + 2 * math.sin(y / 5.0)) / 3.0)
    if name == "windows":
        px = x % 32
        return 1.0 if (px < 5 or px > 26 or y < 14 or y > 54) else 0.0
    return 0.5 + 0.5 * math.sin(x / 2.0 + 3 * _noise(x >> 3, y >> 4, 11))


def _builtin_image(name, normal):
    key = ("builtin_n" if normal else "builtin_c", name)
    if key in _IMAGE_CACHE:
        return _IMAGE_CACHE[key]
    if name not in _BUILTIN_NAMES:
        return None
    size = _BUILTIN_SIZE
    pixels = [0.0] * (size * size * 4)
    if normal:
        k = _BUILTIN_STRENGTH[name]
        for y in range(size):
            for x in range(size):
                dx = (_builtin_height(name, (x + 1) % size, y) - _builtin_height(name, (x - 1) % size, y)) * k
                dy = (_builtin_height(name, x, (y + 1) % size) - _builtin_height(name, x, (y - 1) % size)) * k
                length = math.hypot(dx, dy, 1.0)
                idx = (y * size + x) * 4
                pixels[idx] = (-dx / length) * 0.5 + 0.5
                pixels[idx + 1] = (-dy / length) * 0.5 + 0.5
                pixels[idx + 2] = (1.0 / length) * 0.5 + 0.5
                pixels[idx + 3] = 1.0
    else:
        for y in range(size):
            for x in range(size):
                r, g, b = _builtin_color(name, x, y)
                idx = (y * size + x) * 4
                pixels[idx] = max(0.0, min(1.0, r / 255.0))
                pixels[idx + 1] = max(0.0, min(1.0, g / 255.0))
                pixels[idx + 2] = max(0.0, min(1.0, b / 255.0))
                pixels[idx + 3] = 1.0
    img = bpy.data.images.new(f"builtin:{name}{'_normal' if normal else ''}", width=size, height=size, alpha=True)
    # The colour space first: Blender 5 clears the pixels of a made image when it is set after them.
    img.colorspace_settings.name = "Non-Color" if normal else "sRGB"
    img.pixels.foreach_set(pixels)
    img.pack()
    _IMAGE_CACHE[key] = img
    return img


def _scene_image(asset, colorspace):
    """An image a mesh carries: RGBA bytes, row by row from the bottom, as the viewer draws it."""
    key = (colorspace, asset)
    if key in _IMAGE_CACHE:
        return _IMAGE_CACHE[key]
    img = None
    try:
        spec = _SCENE_IMAGES[int(asset[len("image:"):])]
        width, height = spec["width"], spec["height"]
        raw = base64.b64decode(spec["data"])
        if len(raw) == width * height * 4:
            img = bpy.data.images.new(f"{asset}:{colorspace}", width=width, height=height, alpha=True)
            img.alpha_mode = "CHANNEL_PACKED"
            # The colour space first: Blender 5 clears the pixels of a made image when it is set after them.
            img.colorspace_settings.name = colorspace
            img.pixels.foreach_set([byte / 255.0 for byte in raw])
            img.pack()
    except (ValueError, IndexError, KeyError):
        img = None
    if img is None:
        print(f"vim3d-blender: scene image not found, skipping: {asset}")
    _IMAGE_CACHE[key] = img
    return img


def load_image(asset, colorspace, kind="color"):
    if asset.startswith("image:"):
        return _scene_image(asset, colorspace)
    if asset.startswith("builtin:"):
        if kind == "data":
            return None
        return _builtin_image(asset[len("builtin:"):], normal=(kind == "normal"))
    key = (colorspace, asset)
    if key in _IMAGE_CACHE:
        return _IMAGE_CACHE[key]
    if not os.path.isfile(asset):
        print(f"vim3d-blender: texture not found, skipping: {asset}")
        _IMAGE_CACHE[key] = None
        return None
    img = bpy.data.images.load(asset, check_existing=False)
    img.colorspace_settings.name = colorspace
    _IMAGE_CACHE[key] = img
    return img


def tex_node(nodes, links, spec, colorspace, kind="color"):
    img = load_image(spec["asset"], colorspace, kind)
    if img is None:
        return None
    coords = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    repeat = spec.get("repeat", (1.0, 1.0))
    mapping.inputs["Scale"].default_value = (repeat[0], repeat[1], 1.0)
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.extension = "REPEAT"
    links.new(coords.outputs["UV"], mapping.inputs["Vector"])
    links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
    return tex


def shade_with_ao(nodes, links, ao, source, color=None):
    occlusion = nodes.new("ShaderNodeAmbientOcclusion")
    occlusion.samples = 16
    occlusion.inputs["Distance"].default_value = ao["radius"]
    factor = nodes.new("ShaderNodeMath")
    factor.operation = "MULTIPLY_ADD"
    factor.inputs[1].default_value = ao["strength"]
    factor.inputs[2].default_value = 1.0 - ao["strength"]
    links.new(occlusion.outputs["AO"], factor.inputs[0])
    shade = nodes.new("ShaderNodeMix")
    shade.data_type = "RGBA"
    shade.blend_type = "MULTIPLY"
    shade.inputs["Factor"].default_value = 1.0
    if source is None:
        shade.inputs["A"].default_value = color
    else:
        links.new(source, shade.inputs["A"])
    links.new(factor.outputs[0], shade.inputs["B"])
    return shade.outputs["Result"]


def material(data, fill, ao, vertex_colors=False, physical_sky=False):
    mat = bpy.data.materials.new(data["name"])
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    out = nodes["Material Output"]
    color = (*data["color"], 1.0)
    is_pbr = any(k in data for k in ("roughness", "metalness", "transmission", "ior", "roughnessMap"))

    albedo_socket = None
    cutout = None
    if data.get("texture"):
        ctex = tex_node(nodes, links, data["texture"], "sRGB", "color")
        if ctex is not None and data["texture"].get("cutout"):
            # See-through where the image's alpha is under a half, as the viewer cuts it.
            cutout = nodes.new("ShaderNodeMath")
            cutout.operation = "GREATER_THAN"
            cutout.inputs[1].default_value = 0.5
            links.new(ctex.outputs["Alpha"], cutout.inputs[0])
        if ctex is not None:
            tinted = nodes.new("ShaderNodeMix")
            tinted.data_type = "RGBA"
            tinted.blend_type = "MULTIPLY"
            tinted.inputs["Factor"].default_value = 1.0
            links.new(ctex.outputs["Color"], tinted.inputs["A"])
            tinted.inputs["B"].default_value = color
            albedo_socket = tinted.outputs["Result"]
            links.new(albedo_socket, bsdf.inputs["Base Color"])
        else:
            bsdf.inputs["Base Color"].default_value = color
    else:
        bsdf.inputs["Base Color"].default_value = color

    if vertex_colors:
        attribute = nodes.new("ShaderNodeVertexColor")
        attribute.layer_name = "vim3d_color"
        tinted = nodes.new("ShaderNodeMix")
        tinted.data_type = "RGBA"
        tinted.blend_type = "MULTIPLY"
        tinted.inputs["Factor"].default_value = 1.0
        if albedo_socket is None:
            tinted.inputs["A"].default_value = color
        else:
            links.new(albedo_socket, tinted.inputs["A"])
        links.new(attribute.outputs["Color"], tinted.inputs["B"])
        albedo_socket = tinted.outputs["Result"]
        links.new(albedo_socket, bsdf.inputs["Base Color"])

    metalness = max(0.0, min(1.0, data.get("metalness", 0.0)))
    bsdf.inputs["Metallic"].default_value = metalness

    if "roughness" in data:
        roughness = max(0.0, min(1.0, data["roughness"]))
    elif data.get("roughnessMap"):
        roughness = 1.0
    else:
        shine = data.get("shininess", 0)
        roughness = min(1.0, math.sqrt(2.0 / (shine + 2.0)))

    if data.get("roughnessMap"):
        rtex = tex_node(nodes, links, data["roughnessMap"], "Non-Color", "data")
        if rtex is not None:
            rmul = nodes.new("ShaderNodeMath")
            rmul.operation = "MULTIPLY"
            rmul.use_clamp = True
            links.new(rtex.outputs["Color"], rmul.inputs[0])
            rmul.inputs[1].default_value = roughness
            links.new(rmul.outputs[0], bsdf.inputs["Roughness"])
        else:
            bsdf.inputs["Roughness"].default_value = roughness
    else:
        bsdf.inputs["Roughness"].default_value = roughness

    ior = max(1.0, data.get("ior", 1.5))
    bsdf.inputs["IOR"].default_value = ior
    transmission = max(0.0, min(1.0, data.get("transmission", 0.0)))
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    elif "Transmission" in bsdf.inputs:
        bsdf.inputs["Transmission"].default_value = transmission

    spec = data.get("specular", (0, 0, 0))
    if not (is_pbr and max(spec) <= 0):
        bsdf.inputs["Specular IOR Level"].default_value = min(1.0, mean(spec))

    bsdf.inputs["Alpha"].default_value = data.get("opacity", 1.0)
    if cutout is not None:
        solid = nodes.new("ShaderNodeMath")
        solid.operation = "MULTIPLY"
        links.new(cutout.outputs[0], solid.inputs[0])
        solid.inputs[1].default_value = data.get("opacity", 1.0)
        links.new(solid.outputs[0], bsdf.inputs["Alpha"])
    if data.get("emission"):
        bsdf.inputs["Emission Color"].default_value = (*data["emission"], 1.0)
        bsdf.inputs["Emission Strength"].default_value = 1.0

    ntex = None
    if data.get("normalMap"):
        ntex = tex_node(nodes, links, data["normalMap"], "Non-Color", "normal")
    elif data.get("texture") and data["texture"]["asset"].startswith("builtin:"):
        ntex = tex_node(nodes, links, data["texture"], "Non-Color", "normal")
    if ntex is not None:
        nmap = nodes.new("ShaderNodeNormalMap")
        nmap.space = "TANGENT"
        links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if physical_sky and ao and ao["strength"] > 0:
        contact_color = shade_with_ao(nodes, links, ao, albedo_socket, color)
        links.new(contact_color, bsdf.inputs["Base Color"])

    c0, c1 = fill["c0"], fill["c1"]
    diffuse_factor = (1.0 - metalness) * (1.0 - transmission)
    if diffuse_factor <= 0 or max(*c0, *[a + b for a, b in zip(c0, c1)]) <= 0:
        return mat
    geometry = nodes.new("ShaderNodeNewGeometry")
    split = nodes.new("ShaderNodeSeparateXYZ")
    links.new(geometry.outputs["Normal"], split.inputs[0])
    t = nodes.new("ShaderNodeMath")
    t.operation = "MULTIPLY_ADD"
    t.inputs[1].default_value = 0.5
    t.inputs[2].default_value = 0.5
    links.new(split.outputs["Z"], t.inputs[0])
    sky = nodes.new("ShaderNodeMix")
    sky.data_type = "RGBA"
    links.new(t.outputs[0], sky.inputs["Factor"])
    alpha = data.get("opacity", 1.0) * diffuse_factor / math.pi
    sky.inputs["A"].default_value = (*[v * alpha for v in c0], 1.0)
    sky.inputs["B"].default_value = (*[(a + b) * alpha for a, b in zip(c0, c1)], 1.0)
    albedo = nodes.new("ShaderNodeMix")
    albedo.data_type = "RGBA"
    albedo.blend_type = "MULTIPLY"
    albedo.inputs["Factor"].default_value = 1.0
    links.new(sky.outputs["Result"], albedo.inputs["A"])
    if albedo_socket is not None:
        links.new(albedo_socket, albedo.inputs["B"])
    else:
        albedo.inputs["B"].default_value = color
    radiance = albedo.outputs["Result"]
    if ao:
        radiance = shade_with_ao(nodes, links, ao, radiance)
    emission = nodes.new("ShaderNodeEmission")
    links.new(radiance, emission.inputs["Color"])
    total = nodes.new("ShaderNodeAddShader")
    links.new(bsdf.outputs[0], total.inputs[0])
    links.new(emission.outputs[0], total.inputs[1])
    links.new(total.outputs[0], out.inputs["Surface"])
    return mat


def srgb_to_linear(value):
    """A colour written as a screen shows it, as the light it is."""
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


def sky_mesh(data):
    """Cloud: drawn by its image alone, as solid as the image's alpha, seen by the camera and by nothing else."""
    p, idx, uvs = data["positions"], data["indices"], data.get("uvs")
    verts = [axis(p[i:i + 3]) for i in range(0, len(p), 3)]
    me = bpy.data.meshes.new(data["name"])
    me.from_pydata(verts, [], [idx[i:i + 3] for i in range(0, len(idx) - 2, 3)])
    if uvs and len(uvs) == 2 * len(verts):
        uv_layer = me.uv_layers.new(name="UVMap")
        for loop in me.loops:
            uv_layer.data[loop.index].uv = (uvs[2 * loop.vertex_index], uvs[2 * loop.vertex_index + 1])
    mat = bpy.data.materials.new(data["name"])
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.remove(nodes["Principled BSDF"])
    out = nodes["Material Output"]
    tex = tex_node(nodes, links, data["texture"], "sRGB", "color") if data.get("texture") else None
    if tex is None:
        return
    sky = data["sky"]
    # The viewer writes the image's own bytes times the light, and takes that as what the screen shows.
    light = [max(0.0, v) ** 2.2 for v in sky["light"]]
    lit = nodes.new("ShaderNodeMix")
    lit.data_type = "RGBA"
    lit.blend_type = "MULTIPLY"
    lit.inputs["Factor"].default_value = 1.0
    links.new(tex.outputs["Color"], lit.inputs["A"])
    lit.inputs["B"].default_value = (*light, 1.0)
    glow = nodes.new("ShaderNodeEmission")
    links.new(lit.outputs["Result"], glow.inputs["Color"])
    # It thins away toward the horizon: by how steeply the line of sight climbs.
    geometry = nodes.new("ShaderNodeNewGeometry")
    split = nodes.new("ShaderNodeSeparateXYZ")
    links.new(geometry.outputs["Incoming"], split.inputs[0])
    rise = nodes.new("ShaderNodeMath")
    rise.operation = "ABSOLUTE"
    links.new(split.outputs["Z"], rise.inputs[0])
    fade = nodes.new("ShaderNodeMapRange")
    fade.interpolation_type = "SMOOTHSTEP"
    fade.inputs["From Min"].default_value = 0.015
    fade.inputs["From Max"].default_value = 0.16
    links.new(rise.outputs[0], fade.inputs["Value"])
    solid = nodes.new("ShaderNodeMath")
    solid.operation = "MULTIPLY"
    links.new(tex.outputs["Alpha"], solid.inputs[0])
    links.new(fade.outputs["Result"], solid.inputs[1])
    horizon = sky.get("horizon")
    if horizon and horizon[3] > 0:
        # It thins not to nothing but to one colour, as solid as its fourth number: the layer seen far off.
        gone = nodes.new("ShaderNodeMath")
        gone.operation = "SUBTRACT"
        gone.inputs[0].default_value = 1.0
        links.new(fade.outputs["Result"], gone.inputs[1])
        far = nodes.new("ShaderNodeMath")
        far.operation = "MULTIPLY"
        links.new(gone.outputs[0], far.inputs[0])
        far.inputs[1].default_value = horizon[3]
        both = nodes.new("ShaderNodeMath")
        both.operation = "ADD"
        links.new(solid.outputs[0], both.inputs[0])
        links.new(far.outputs[0], both.inputs[1])
        share = nodes.new("ShaderNodeMath")
        share.operation = "DIVIDE"
        links.new(solid.outputs[0], share.inputs[0])
        links.new(both.outputs[0], share.inputs[1])
        blend = nodes.new("ShaderNodeMix")
        blend.data_type = "RGBA"
        links.new(share.outputs[0], blend.inputs["Factor"])
        blend.inputs["A"].default_value = (*[srgb_to_linear(v) for v in horizon[:3]], 1.0)
        links.new(tex.outputs["Color"], blend.inputs["B"])
        links.new(blend.outputs["Result"], lit.inputs["A"])
        solid = both
    whole = nodes.new("ShaderNodeMath")
    whole.operation = "MULTIPLY"
    links.new(solid.outputs[0], whole.inputs[0])
    whole.inputs[1].default_value = sky.get("opacity", 1.0)
    clear = nodes.new("ShaderNodeBsdfTransparent")
    mix = nodes.new("ShaderNodeMixShader")
    links.new(whole.outputs[0], mix.inputs["Fac"])
    links.new(clear.outputs[0], mix.inputs[1])
    links.new(glow.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], out.inputs["Surface"])
    me.materials.append(mat)
    obj = bpy.data.objects.new(data["name"], me)
    bpy.context.scene.collection.objects.link(obj)
    for ray in ("visible_diffuse", "visible_glossy", "visible_transmission", "visible_volume_scatter", "visible_shadow"):
        setattr(obj, ray, False)


def mesh(data, fill, ao, physical_sky):
    if data.get("sky"):
        return sky_mesh(data)
    p, n, idx = data["positions"], data.get("normals"), data["indices"]
    verts = [axis(p[i:i + 3]) for i in range(0, len(p), 3)]
    faces = [idx[i:i + 3] for i in range(0, len(idx) - 2, 3)]
    me = bpy.data.meshes.new(data["name"])
    me.from_pydata(verts, [], faces)
    me.validate(clean_customdata=False)
    for poly in me.polygons:
        poly.use_smooth = True
    if n and len(n) == len(p):
        me.normals_split_custom_set_from_vertices([axis(n[i:i + 3]).normalized() for i in range(0, len(n), 3)])
    uvs = data.get("uvs")
    if uvs and len(uvs) == 2 * len(verts):
        uv_layer = me.uv_layers.new(name="UVMap")
        for loop in me.loops:
            vi = loop.vertex_index
            uv_layer.data[loop.index].uv = (uvs[2 * vi], uvs[2 * vi + 1])
    colors = data.get("colors")
    vertex_colors = bool(colors and len(colors) == len(p))
    if vertex_colors:
        layer = me.color_attributes.new(name="vim3d_color", type="FLOAT_COLOR", domain="POINT")
        for i, vertex in enumerate(layer.data):
            vertex.color = (*colors[3 * i:3 * i + 3], 1.0)
    grouped = data.get("materials") and data.get("groups")
    materials = data["materials"] if grouped else [data]
    if grouped:
        for i, mat_data in enumerate(materials):
            named = dict(mat_data, name=data["name"] if i == 0 else f"{data['name']}#{i}")
            me.materials.append(material(named, fill, ao, vertex_colors, physical_sky))
        for group in data["groups"]:
            start = group["start"] // 3
            end = min(len(me.polygons), (group["start"] + group["count"]) // 3)
            mat_index = group["materialIndex"]
            for poly_idx in range(start, end):
                me.polygons[poly_idx].material_index = mat_index
    else:
        me.materials.append(material(data, fill, ao, vertex_colors, physical_sky))
    obj = bpy.data.objects.new(data["name"], me)
    bpy.context.scene.collection.objects.link(obj)
    if physical_sky and ao and ao["strength"] > 0 and all(mat.get("opacity", 1.0) <= 0 for mat in materials):
        obj.visible_shadow = False
    # Drawn at many places: the one mesh, an object at each.
    for i, place in enumerate(places(data)):
        if i:
            obj = obj.copy()
            bpy.context.scene.collection.objects.link(obj)
        obj.matrix_world = place


def line_material(data):
    mat = bpy.data.materials.new(data["name"])
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.remove(nodes["Principled BSDF"])
    emission = nodes.new("ShaderNodeEmission")
    color = tuple(a + b for a, b in zip(data["color"], data.get("emission", (0, 0, 0))))
    emission.inputs["Color"].default_value = (*color, 1.0)
    surface = emission.outputs[0]
    opacity = data.get("opacity", 1.0)
    if opacity < 1.0:
        transparent = nodes.new("ShaderNodeBsdfTransparent")
        mix = nodes.new("ShaderNodeMixShader")
        mix.inputs[0].default_value = opacity
        links.new(transparent.outputs[0], mix.inputs[1])
        links.new(surface, mix.inputs[2])
        surface = mix.outputs[0]
    links.new(surface, nodes["Material Output"].inputs["Surface"])
    return mat


def curve(data):
    cu = bpy.data.curves.new(data["name"], type="CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = data["radius"]
    cu.bevel_resolution = 3
    cu.use_fill_caps = True
    for path in data["splines"]:
        points = path["points"]
        spline = cu.splines.new("POLY")
        spline.points.add(len(points) - 1)
        for point, position in zip(spline.points, points):
            point.co = (*axis(position), 1.0)
        spline.use_cyclic_u = path["cyclic"]
        spline.use_smooth = True
    cu.materials.append(line_material(data))
    obj = bpy.data.objects.new(data["name"], cu)
    bpy.context.scene.collection.objects.link(obj)


def light(data):
    kind = {"point": "POINT", "spot": "SPOT", "directional": "SUN", "area": "AREA"}[data["kind"]]
    lamp = bpy.data.lights.new(data["name"], kind)
    lamp.color = data["color"]
    intensity = data["intensity"]
    shadow = data["shadow"]
    lamp.use_shadow = shadow["enabled"]
    if hasattr(lamp, "cycles") and hasattr(lamp.cycles, "cast_shadow"):
        lamp.cycles.cast_shadow = shadow["enabled"]
    if kind == "SUN":
        lamp.energy = intensity
        lamp.angle = math.radians(shadow["softness"])
    elif kind == "AREA":
        w, h = data["size"]
        lamp.shape = "RECTANGLE"
        lamp.size, lamp.size_y = w, h
        lamp.energy = math.pi * intensity * w * h
    else:
        lamp.energy = 4 * math.pi * intensity
        lamp.shadow_soft_size = shadow["softness"]
        if kind == "SPOT":
            lamp.spot_size = math.radians(2 * data["coneAngle"])
            lamp.spot_blend = data["penumbra"]
    obj = bpy.data.objects.new(data["name"], lamp)
    bpy.context.scene.collection.objects.link(obj)
    place(obj, data["position"], data["direction"], data.get("up", (0.0, 1.0, 0.0)))


def ray_visibility(obj, surfaces, volume=True, camera=True, shadow=None):
    obj.visible_camera = camera
    obj.visible_diffuse = obj.visible_glossy = obj.visible_transmission = surfaces
    obj.visible_volume_scatter = volume
    obj.visible_shadow = surfaces if shadow is None else shadow


def beam(data, haze, settings):
    segments = 16
    start = data["width"] / 2
    end = start + data["length"] * math.tan(math.radians(data["spread"]))
    verts, faces = [], []
    for i in range(segments):
        a = 2 * math.pi * i / segments
        verts.append((start * math.cos(a), start * math.sin(a), 0.0))
        verts.append((end * math.cos(a), end * math.sin(a), -data["length"]))
    for i in range(segments):
        j = (i + 1) % segments
        faces.append((2 * i, 2 * j, 2 * j + 1, 2 * i + 1))
    me = bpy.data.meshes.new(data["name"])
    me.from_pydata(verts, [], faces)
    mat = bpy.data.materials.new(data["name"])
    mat.use_nodes = True
    mat.blend_method = "BLEND"
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    out = nodes["Material Output"]
    nodes.remove(nodes["Principled BSDF"])
    coords = nodes.new("ShaderNodeTexCoord")
    split = nodes.new("ShaderNodeSeparateXYZ")
    links.new(coords.outputs["Object"], split.inputs[0])
    t = nodes.new("ShaderNodeMath")
    t.operation = "DIVIDE"
    t.inputs[1].default_value = -data["length"]
    links.new(split.outputs["Z"], t.inputs[0])
    fade = nodes.new("ShaderNodeMath")
    if haze:
        # Visibility follows the medium: how dense the haze is where the beam passes.
        position = nodes.new("ShaderNodeNewGeometry")
        height = nodes.new("ShaderNodeSeparateXYZ")
        links.new(position.outputs["Position"], height.inputs[0])
        fade = density_node(nodes, links, height.outputs["Z"], 1.0, haze["height"])
    else:
        fade.operation = "MULTIPLY_ADD"
        fade.use_clamp = True
        fade.inputs[1].default_value = -data["haze"]
        fade.inputs[2].default_value = 1.0
        links.new(t.outputs[0], fade.inputs[0])
    strength = nodes.new("ShaderNodeMath")
    strength.operation = "MULTIPLY"
    strength.inputs[1].default_value = data["intensity"] * settings.get("beamGlow", 1.0)
    links.new(fade.outputs[0], strength.inputs[0])
    emission = nodes.new("ShaderNodeEmission")
    emission.inputs["Color"].default_value = (*data["color"], 1.0)
    links.new(strength.outputs[0], emission.inputs["Strength"])
    clear = nodes.new("ShaderNodeBsdfTransparent")
    total = nodes.new("ShaderNodeAddShader")
    links.new(clear.outputs[0], total.inputs[0])
    links.new(emission.outputs[0], total.inputs[1])
    links.new(total.outputs[0], out.inputs["Surface"])
    me.materials.append(mat)
    obj = bpy.data.objects.new(data["name"], me)
    bpy.context.scene.collection.objects.link(obj)
    place(obj, data["origin"], data["direction"])
    ray_visibility(obj, surfaces=False, volume=False)
    if not (haze or data["light"]):
        return
    lamp = bpy.data.lights.new(data["name"] + ".light", "SPOT")
    lamp.color = data["color"]
    lamp.energy = 4 * math.pi * data["intensity"] * settings.get("beamPower", 1000.0)
    lamp.spot_size = max(math.radians(1.0), math.radians(2 * data["spread"]))
    lamp.spot_blend = 0.2
    lamp.shadow_soft_size = start
    # Rays at the cone edge travel length / cos(half-angle) to the shaft's end cap.
    cutoff(lamp, data["length"] / math.cos(lamp.spot_size / 2))
    spot = bpy.data.objects.new(lamp.name, lamp)
    bpy.context.scene.collection.objects.link(spot)
    place(spot, data["origin"], data["direction"])
    # A light whose shadow visibility is off is never sampled, so keep it on.
    ray_visibility(spot, surfaces=data["light"], volume=bool(haze), camera=False, shadow=True)


def cutoff(lamp, length):
    """Light only within `length` metres of the fixture, so the shaft and spill end with the beam."""
    lamp.use_nodes = True
    nodes, links = lamp.node_tree.nodes, lamp.node_tree.links
    path = nodes.new("ShaderNodeLightPath")
    within = nodes.new("ShaderNodeMath")
    within.operation = "LESS_THAN"
    within.inputs[1].default_value = length
    links.new(path.outputs["Ray Length"], within.inputs[0])
    links.new(within.outputs[0], nodes["Emission"].inputs["Strength"])


def projector_image(source):
    asset = source["asset"]
    if source["kind"] != "video" and urlsplit(asset).scheme not in ("https", "http"):
        return load_image(asset, "sRGB")
    with TemporaryDirectory(prefix="vim3d-media-") as directory:
        local = os.path.abspath(asset)
        if urlsplit(asset).scheme in ("https", "http"):
            local = str(Path(directory) / ("source" + Path(urlsplit(asset).path).suffix))
            urlretrieve(asset, local)
        if source["kind"] == "video":
            frame = str(Path(directory) / "frame.png")
            command = ["ffmpeg", "-nostdin", "-loglevel", "error", "-y"]
            output = ["-map", "0:v:0", "-frames:v", "1", "-threads", "1", frame]
            time = source["time"]
            time_base = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0",
                                                "-show_entries", "stream=time_base", "-of", "csv=p=0", local], text=True)
            num, den = map(int, time_base.strip().split("/"))
            # Allow time arithmetic at frame boundaries, then floor in exact PTS units.
            target_num, target_den = (time + 4 * math.ulp(time)).as_integer_ratio()
            end_pts = (target_num * den) // (target_den * num) + 1
            subprocess.run(command + ["-ss", str(time), "-noaccurate_seek", "-copyts", "-start_at_zero",
                                      "-i", local, "-vf", f"trim=end_pts={end_pts},reverse"] + output, check=True)
            if not os.path.isfile(frame):
                subprocess.run(command + ["-i", local] + output, check=True)
            local = frame
        image = bpy.data.images.load(local, check_existing=False)
        image.pack()
        return image


def projector(data):
    image = projector_image(data["source"])
    if image is None:
        return
    name = data["path"]
    lamp = bpy.data.lights.new(name, "SPOT")
    lamp.use_shadow = True
    lamp.shadow_soft_size = 0
    lamp.spot_blend = 0
    sx, sy = (math.tan(math.radians(data[f"fov{dim}"]) / 2) for dim in "XY")
    kx, ky = data["keystoneX"], data["keystoneY"]
    lamp.spot_size = 2 * math.atan2(math.hypot(sx, sy), 1 - abs(kx) - abs(ky))
    lamp.energy = 4 * math.pi * 1000 * data["brightness"]
    obj = bpy.data.objects.new(name, lamp)
    bpy.context.scene.collection.objects.link(obj)
    place(obj, data["position"], data["direction"], data["up"])

    lamp.use_nodes = True
    nodes, links = lamp.node_tree.nodes, lamp.node_tree.links

    def assign(socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            links.new(value, socket)
        else:
            socket.default_value = value

    def scalar(operation, a, b):
        node = nodes.new("ShaderNodeMath")
        node.operation = operation
        assign(node.inputs[0], a)
        assign(node.inputs[1], b)
        return node.outputs[0]

    incoming = nodes.new("ShaderNodeNewGeometry").outputs["Incoming"]

    def component(vector):
        node = nodes.new("ShaderNodeVectorMath")
        node.operation = "DOT_PRODUCT"
        links.new(incoming, node.inputs[0])
        node.inputs[1].default_value = axis(vector)
        return node.outputs["Value"]

    depth = component(data["direction"])
    x = scalar("DIVIDE", component(data["right"]), scalar("MULTIPLY", depth, sx))
    y = scalar("DIVIDE", component(data["up"]), scalar("MULTIPLY", depth, sy))
    w = scalar("SUBTRACT", 1, scalar("ADD", scalar("MULTIPLY", x, kx), scalar("MULTIPLY", y, ky)))
    uv = nodes.new("ShaderNodeCombineXYZ")
    for i, coordinate in enumerate((x, y)):
        assign(uv.inputs[i], scalar("ADD", 0.5, scalar("MULTIPLY", 0.5, scalar("DIVIDE", coordinate, w))))
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    tex.extension = "CLIP"
    links.new(uv.outputs[0], tex.inputs["Vector"])
    emission = nodes.get("Emission")
    links.new(tex.outputs["Color"], emission.inputs["Color"])
    length = nodes.new("ShaderNodeLightPath").outputs["Ray Length"]
    within = scalar("LESS_THAN", length, data["range"])
    strength = scalar("MULTIPLY", within, scalar("GREATER_THAN", w, 0))
    links.new(scalar("MULTIPLY", strength, tex.outputs["Alpha"]), emission.inputs["Strength"])


def density_node(nodes, links, z, density, falloff):
    """density * exp(-max(z, 0) / falloff), or density when falloff is 0."""
    if falloff <= 0:
        value = nodes.new("ShaderNodeValue")
        value.outputs[0].default_value = density
        return value
    above = nodes.new("ShaderNodeMath")
    above.operation = "MAXIMUM"
    above.inputs[1].default_value = 0.0
    links.new(z, above.inputs[0])
    scaled = nodes.new("ShaderNodeMath")
    scaled.operation = "MULTIPLY"
    scaled.inputs[1].default_value = -1.0 / falloff
    links.new(above.outputs[0], scaled.inputs[0])
    exp = nodes.new("ShaderNodeMath")
    exp.operation = "EXPONENT"
    links.new(scaled.outputs[0], exp.inputs[0])
    out = nodes.new("ShaderNodeMath")
    out.operation = "MULTIPLY"
    out.inputs[1].default_value = density
    links.new(exp.outputs[0], out.inputs[0])
    return out


def haze_volume(haze, lo, hi):
    me = bpy.data.meshes.new("haze")
    corners = [(x, y, z) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    me.from_pydata(corners, [], faces)
    mat = bpy.data.materials.new("haze")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.remove(nodes["Principled BSDF"])
    volume = nodes.new("ShaderNodeVolumePrincipled")
    volume.inputs["Color"].default_value = (*haze["color"], 1.0)
    volume.inputs["Anisotropy"].default_value = haze["anisotropy"]
    position = nodes.new("ShaderNodeNewGeometry")
    height = nodes.new("ShaderNodeSeparateXYZ")
    links.new(position.outputs["Position"], height.inputs[0])
    density = density_node(nodes, links, height.outputs["Z"], haze["density"], haze["height"])
    links.new(density.outputs[0], volume.inputs["Density"])
    links.new(volume.outputs[0], nodes["Material Output"].inputs["Volume"])
    # Blender 5 works this out for itself, and no longer has the setting.
    if hasattr(mat.cycles, "homogeneous_volume"):
        mat.cycles.homogeneous_volume = haze["height"] <= 0
    me.materials.append(mat)
    obj = bpy.data.objects.new("haze", me)
    bpy.context.scene.collection.objects.link(obj)


def bounds(data, reach):
    """Blender-space box around the camera's surroundings, at most `reach` metres from it."""
    eye = axis(data["camera"]["position"])
    points = [eye]
    for m in data["meshes"]:
        p = m["positions"]
        own = [axis(p[i:i + 3]) for i in range(0, len(p), 3)]
        if m.get("instances"):
            # The corners of its box, at each place it stands.
            lo, hi = [min(v[i] for v in own) for i in range(3)], [max(v[i] for v in own) for i in range(3)]
            corners = [Vector((x, y, z)) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]
            own = [place @ corner for place in places(m) for corner in corners]
        points += own
    for c in data.get("curves", []):
        for spline in c["splines"]:
            points += [axis(p) for p in spline["points"]]
    for b in data.get("beams", []):
        points.append(axis(b["origin"]))
        points.append(axis([o + d * b["length"] for o, d in zip(b["origin"], b["direction"])]))
    lo = Vector([max(min(p[i] for p in points), eye[i] - reach) - 1 for i in range(3)])
    hi = Vector([min(max(p[i] for p in points), eye[i] + reach) + 1 for i in range(3)])
    return lo, hi


def bloom(scene, amount):
    if not hasattr(scene, "node_tree"):
        print("vim3d: bloom needs the Blender 4.x compositor; skipped")
        return
    scene.use_nodes = True
    tree = scene.node_tree
    tree.nodes.clear()
    layers = tree.nodes.new("CompositorNodeRLayers")
    glare = tree.nodes.new("CompositorNodeGlare")
    glare.glare_type = "FOG_GLOW"
    glare.quality = "HIGH"
    glare.size = 8
    glare.threshold = 0.5
    glare.mix = max(-1.0, min(1.0, amount * 2 - 1))
    composite = tree.nodes.new("CompositorNodeComposite")
    tree.links.new(layers.outputs["Image"], glare.inputs["Image"])
    tree.links.new(glare.outputs["Image"], composite.inputs["Image"])


def camera(data, width, height):
    cam = bpy.data.cameras.new("camera")
    cam.sensor_fit = "VERTICAL"
    cam.angle_y = math.radians(data["fovy"])
    cam.clip_start, cam.clip_end = data["znear"], data["zfar"]
    obj = bpy.data.objects.new("camera", cam)
    bpy.context.scene.collection.objects.link(obj)
    place(obj, data["position"], data["direction"], data["up"])
    bpy.context.scene.camera = obj


def world(background, lighting_intensity, environment=None):
    w = bpy.data.worlds.new("vim3d")
    bpy.context.scene.world = w
    w.use_nodes = True
    nodes, links = w.node_tree.nodes, w.node_tree.links
    bg = nodes["Background"]
    if environment:
        physical_environment(w, environment, background)
        return
    coords = nodes.new("ShaderNodeTexCoord")
    split = nodes.new("ShaderNodeSeparateXYZ")
    links.new(coords.outputs["Generated"], split.inputs[0])
    up = nodes.new("ShaderNodeMath")
    up.operation = "MAXIMUM"
    up.inputs[1].default_value = 0.0
    links.new(split.outputs["Z"], up.inputs[0])
    gradient = nodes.new("ShaderNodeMix")
    gradient.data_type = "RGBA"
    links.new(up.outputs[0], gradient.inputs["Factor"])
    gradient.inputs["A"].default_value = (*background["horizon"], 1.0)
    gradient.inputs["B"].default_value = (*background["zenith"], 1.0)
    path = nodes.new("ShaderNodeLightPath")
    direct = nodes.new("ShaderNodeMath")
    direct.operation = "MAXIMUM"
    links.new(path.outputs["Is Camera Ray"], direct.inputs[0])
    links.new(path.outputs["Is Transmission Ray"], direct.inputs[1])
    seen = nodes.new("ShaderNodeMath")
    seen.operation = "MULTIPLY_ADD"
    links.new(direct.outputs[0], seen.inputs[0])
    seen.inputs[1].default_value = 1.0 - lighting_intensity
    seen.inputs[2].default_value = lighting_intensity
    links.new(gradient.outputs["Result"], bg.inputs["Color"])
    links.new(seen.outputs[0], bg.inputs["Strength"])
    w.cycles.sampling_method = "AUTOMATIC" if lighting_intensity > 0 else "NONE"


def physical_environment(world, environment, background):
    nodes, links = world.node_tree.nodes, world.node_tree.links
    intensity = environment["intensity"]
    if environment["kind"] == "hdr":
        tex = nodes.new("ShaderNodeTexEnvironment")
        asset = environment["asset"]
        if urlsplit(asset).scheme in ("https", "http"):
            with TemporaryDirectory(prefix="vim3d-hdri-") as directory:
                local = str(Path(directory) / ("environment" + Path(urlsplit(asset).path).suffix))
                urlretrieve(asset, local)
                tex.image = bpy.data.images.load(local)
                tex.image.pack()
        else:
            tex.image = bpy.data.images.load(os.path.abspath(asset))
        coords = nodes.new("ShaderNodeTexCoord")
        rotation = nodes.new("ShaderNodeVectorRotate")
        rotation.rotation_type = "Z_AXIS"
        rotation.inputs["Angle"].default_value = math.radians(environment["rotation"])
        links.new(coords.outputs["Generated"], rotation.inputs["Vector"])
        links.new(rotation.outputs["Vector"], tex.inputs["Vector"])
        color = tex.outputs["Color"]
    else:
        tex = nodes.new("ShaderNodeTexSky")
        sky_types = tex.bl_rna.properties["sky_type"].enum_items
        # Blender 5 calls the original Nishita model Single Scattering.
        tex.sky_type = "NISHITA" if "NISHITA" in sky_types.keys() else "SINGLE_SCATTERING"
        elevation = environment.get("sunElevation", environment["elevation"])
        azimuth = environment.get("sunAzimuth", environment["rotation"])
        tex.sun_elevation = math.radians(max(0, elevation))
        tex.sun_rotation = math.radians(azimuth % 360)
        tex.altitude = environment["altitude"]
        tex.air_density = environment["air"]
        if hasattr(tex, "aerosol_density"):
            tex.aerosol_density = environment["dust"]
        else:
            tex.dust_density = environment["dust"]
        tex.ozone_density = environment["ozone"]
        sun_intensity = environment.get("sunIntensity", 1)
        tex.sun_disc = sun_intensity > 0 and elevation >= 0
        tex.sun_intensity = sun_intensity
        fade = nodes.new("ShaderNodeVectorMath")
        fade.operation = "SCALE"
        fade.inputs["Scale"].default_value = environment.get("daylight", 1)
        links.new(tex.outputs["Color"], fade.inputs[0])
        color = fade.outputs["Vector"]
        if "ground" in environment:
            coords = nodes.new("ShaderNodeTexCoord")
            split = nodes.new("ShaderNodeSeparateXYZ")
            links.new(coords.outputs["Generated"], split.inputs[0])
            below = nodes.new("ShaderNodeMath")
            below.operation = "LESS_THAN"
            links.new(split.outputs["Z"], below.inputs[0])
            below.inputs[1].default_value = 0
            hemisphere = nodes.new("ShaderNodeMix")
            hemisphere.data_type = "RGBA"
            links.new(below.outputs[0], hemisphere.inputs["Factor"])
            links.new(color, hemisphere.inputs["A"])
            hemisphere.inputs["B"].default_value = (*environment["ground"], 1.0)
            color = hemisphere.outputs["Result"]
    bg = nodes["Background"]
    links.new(color, bg.inputs["Color"])
    bg.inputs["Strength"].default_value = intensity
    camera_bg = nodes.new("ShaderNodeBackground")
    if environment["visible"]:
        links.new(color, camera_bg.inputs["Color"])
    else:
        camera_bg.inputs["Color"].default_value = (*background["horizon"], 1)
    path = nodes.new("ShaderNodeLightPath")
    # Cycles includes the background emission event in Ray Depth, but not in Transmission Depth.
    background_depth = nodes.new("ShaderNodeMath")
    background_depth.operation = "ADD"
    background_depth.inputs[1].default_value = 1
    links.new(path.outputs["Transmission Depth"], background_depth.inputs[0])
    transmission_only = nodes.new("ShaderNodeMath")
    transmission_only.operation = "COMPARE"
    transmission_only.inputs[2].default_value = 0.1
    links.new(path.outputs["Ray Depth"], transmission_only.inputs[0])
    links.new(background_depth.outputs[0], transmission_only.inputs[1])
    through_glass = nodes.new("ShaderNodeMath")
    through_glass.operation = "MULTIPLY"
    links.new(transmission_only.outputs[0], through_glass.inputs[0])
    links.new(path.outputs["Is Transmission Ray"], through_glass.inputs[1])
    seen = nodes.new("ShaderNodeMath")
    seen.operation = "MAXIMUM"
    links.new(path.outputs["Is Camera Ray"], seen.inputs[0])
    links.new(through_glass.outputs[0], seen.inputs[1])
    mix = nodes.new("ShaderNodeMixShader")
    links.new(seen.outputs[0], mix.inputs[0])
    links.new(bg.outputs[0], mix.inputs[1])
    links.new(camera_bg.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], nodes["World Output"].inputs["Surface"])
    world.cycles.sampling_method = "AUTOMATIC" if intensity > 0 else "NONE"


def configure_path_tracing(cycles, settings):
    for field, (prop, default) in {
        "maxBounces": ("max_bounces", 12),
        "diffuseBounces": ("diffuse_bounces", 4),
        "glossyBounces": ("glossy_bounces", 4),
        "transmissionBounces": ("transmission_bounces", 12),
        "volumeBounces": ("volume_bounces", 2),
        "transparentBounces": ("transparent_max_bounces", 8),
        "clampDirect": ("sample_clamp_direct", 0),
        "clampIndirect": ("sample_clamp_indirect", 0),
    }.items():
        setattr(cycles, prop, settings.get(field, default))


def use_gpu(scene):
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.get_devices()
        gpus = [d for d in prefs.devices if d.type == kind]
        if gpus:
            for d in prefs.devices:
                d.use = d.type == kind
            scene.cycles.device = "GPU"
            print(f"vim3d-blender: rendering on {kind}: {', '.join(d.name for d in gpus)}")
            return
    print("vim3d-blender: no GPU found, rendering on CPU")


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    scene_file, output = args[0], args[1]
    settings = json.loads(args[2]) if len(args) > 2 else {}
    with open(scene_file) as f:
        data = json.load(f)
    _SCENE_IMAGES[:] = data.get("images", [])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    if settings.get("device") == "GPU":
        use_gpu(scene)
    scene.cycles.samples = settings.get("samples", 128)
    scene.cycles.use_denoising = settings.get("denoise", True)
    scene.render.resolution_x = settings.get("width", 1280)
    scene.render.resolution_y = settings.get("height", 720)
    scene.render.resolution_percentage = 100
    transform = settings.get("viewTransform", data.get("displayTransform", "standard"))
    scene.view_settings.view_transform = {"standard": "Standard", "agx": "AgX"}[transform]
    scene.view_settings.look = "None"
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = output
    scene.render.use_file_extension = False
    ao = data.get("ambientOcclusion")
    sky_lighting_intensity = data.get("skyLightingIntensity", 0.0)
    environment = data.get("environment")
    if environment or "pathTracing" in data:
        configure_path_tracing(scene.cycles, data.get("pathTracing", {}))
    physical_sky = bool(environment) or data.get("skyLighting", sky_lighting_intensity > 0)
    world(data["background"], sky_lighting_intensity, environment)
    for m in data["meshes"]:
        mesh(m, data["fill"], ao, physical_sky)
    for c in data.get("curves", []):
        curve(c)
    for l in data["lights"]:
        light(l)
    if not data.get("camera"):
        raise SystemExit("vim3d-blender: the scene has no camera")
    camera(data["camera"], scene.render.resolution_x, scene.render.resolution_y)
    haze = data.get("haze")
    solids = [obj for obj in scene.objects if obj.type == "MESH" and closed(obj)]
    beams = [emerge(b, solids) for b in data.get("beams", [])]
    for b in beams:
        beam(b, haze, settings)
        if settings.get("lensGlow", 20.0) > 0:
            lens(b, settings)
    for p in data.get("projectors", []):
        projector(p)
    if haze:
        haze_volume(haze, *bounds(data, settings.get("hazeReach", 3000.0)))
        scene.cycles.volume_step_rate = settings.get("volumeStepRate", 1.0)
        scene.cycles.volume_max_steps = settings.get("volumeMaxSteps", 1024)
    if settings.get("bloom", 0) > 0:
        bloom(scene, settings["bloom"])
    bpy.ops.render.render(write_still=True)


main()
