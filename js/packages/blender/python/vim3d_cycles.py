"""Build and render a Vim3D render scene (from @vim3d/blender) with Blender Cycles.

blender --background --factory-startup --python vim3d_cycles.py -- scene.json out.png '{"width":1280,...}'

Vim3D is Y-up (+X east, +Y up, -Z north); Blender is Z-up, so (x, y, z) -> (x, -z, y).
Light units follow SPEC-2 Lighting; three.js and Cycles both reflect albedo * E / pi:
  directional: Sun strength = E (W/m^2)
  point, spot: power = 4 pi I (W), I radiant intensity
  area:        power = pi L w h (W), L radiance
Environment fill (ambient, hemisphere, sky) is not world light: each material adds
albedo * fill(n) / pi as emission, times 1 - strength * (1 - AO(radius)) when AO is on,
so it is occluded only as the spec says and direct lights trace shadows and bounces.
"""
import json
import math
import sys

import bpy
from mathutils import Matrix, Vector


def axis(v):
    return Vector((v[0], -v[2], v[1]))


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


def mean(c):
    return (c[0] + c[1] + c[2]) / 3


def material(data, fill, ao):
    mat = bpy.data.materials.new(data["name"])
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    out = nodes["Material Output"]
    color = (*data["color"], 1.0)
    bsdf.inputs["Base Color"].default_value = color
    shine = data.get("shininess", 0)
    bsdf.inputs["Roughness"].default_value = min(1.0, math.sqrt(2.0 / (shine + 2.0)))
    bsdf.inputs["Specular IOR Level"].default_value = min(1.0, mean(data.get("specular", (0, 0, 0))))
    bsdf.inputs["Alpha"].default_value = data.get("opacity", 1.0)
    if data.get("emission"):
        bsdf.inputs["Emission Color"].default_value = (*data["emission"], 1.0)
        bsdf.inputs["Emission Strength"].default_value = 1.0
    c0, c1 = fill["c0"], fill["c1"]
    if max(*c0, *[a + b for a, b in zip(c0, c1)]) <= 0:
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
    alpha = data.get("opacity", 1.0) / math.pi
    sky.inputs["A"].default_value = (*[v * alpha for v in c0], 1.0)
    sky.inputs["B"].default_value = (*[(a + b) * alpha for a, b in zip(c0, c1)], 1.0)
    albedo = nodes.new("ShaderNodeMix")
    albedo.data_type = "RGBA"
    albedo.blend_type = "MULTIPLY"
    albedo.inputs["Factor"].default_value = 1.0
    links.new(sky.outputs["Result"], albedo.inputs["A"])
    albedo.inputs["B"].default_value = color
    radiance = albedo.outputs["Result"]
    if ao:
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
        links.new(radiance, shade.inputs["A"])
        links.new(factor.outputs[0], shade.inputs["B"])
        radiance = shade.outputs["Result"]
    emission = nodes.new("ShaderNodeEmission")
    links.new(radiance, emission.inputs["Color"])
    total = nodes.new("ShaderNodeAddShader")
    links.new(bsdf.outputs[0], total.inputs[0])
    links.new(emission.outputs[0], total.inputs[1])
    links.new(total.outputs[0], out.inputs["Surface"])
    return mat


def mesh(data, fill, ao):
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
    me.materials.append(material(data, fill, ao))
    obj = bpy.data.objects.new(data["name"], me)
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


def camera(data, width, height):
    cam = bpy.data.cameras.new("camera")
    cam.sensor_fit = "VERTICAL"
    cam.angle_y = math.radians(data["fovy"])
    cam.clip_start, cam.clip_end = data["znear"], data["zfar"]
    obj = bpy.data.objects.new("camera", cam)
    bpy.context.scene.collection.objects.link(obj)
    place(obj, data["position"], data["direction"], data["up"])
    bpy.context.scene.camera = obj


def world(background):
    w = bpy.data.worlds.new("vim3d")
    bpy.context.scene.world = w
    w.use_nodes = True
    nodes, links = w.node_tree.nodes, w.node_tree.links
    bg = nodes["Background"]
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
    seen = nodes.new("ShaderNodeMath")
    seen.operation = "MULTIPLY"
    links.new(path.outputs["Is Camera Ray"], seen.inputs[0])
    seen.inputs[1].default_value = 1.0
    links.new(gradient.outputs["Result"], bg.inputs["Color"])
    links.new(seen.outputs[0], bg.inputs["Strength"])
    w.cycles.sampling_method = "NONE"


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    scene_file, output = args[0], args[1]
    settings = json.loads(args[2]) if len(args) > 2 else {}
    with open(scene_file) as f:
        data = json.load(f)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = settings.get("samples", 128)
    scene.cycles.use_denoising = settings.get("denoise", True)
    scene.render.resolution_x = settings.get("width", 1280)
    scene.render.resolution_y = settings.get("height", 720)
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = output
    scene.render.use_file_extension = False
    ao = data.get("ambientOcclusion")
    world(data["background"])
    for m in data["meshes"]:
        mesh(m, data["fill"], ao)
    for l in data["lights"]:
        light(l)
    if data.get("camera"):
        camera(data["camera"], scene.render.resolution_x, scene.render.resolution_y)
    else:
        raise SystemExit("vim3d-blender: the scene has no camera")
    bpy.ops.render.render(write_still=True)


main()
