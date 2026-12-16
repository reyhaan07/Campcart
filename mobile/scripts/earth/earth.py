"""CampCart Earth: Blender (bpy) scene, rendered as a seamless rotating loop of RGBA frames."""
import bpy, math, sys, os  # noqa: E401
TEX = os.environ.get("TEX", "/tmp/tex/package/example/img/")  # three-globe example/img (NASA textures)
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
FRAMES = int(os.environ.get("FRAMES", "360"))
START = int(os.environ.get("START", "1")); END = int(os.environ.get("END", str(FRAMES)))
RES = int(os.environ.get("RES", "640")); SAMPLES = int(os.environ.get("SAMPLES", "16"))
OUT = os.environ.get("OUT", "/tmp/blend/frames/f_")

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"
sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
sc.cycles.max_bounces = 1; sc.cycles.use_adaptive_sampling = True; sc.cycles.adaptive_threshold = 0.05; sc.render.use_persistent_data = True
sc.render.resolution_x = sc.render.resolution_y = RES
sc.render.film_transparent = True
sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"
sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"
sc.frame_start, sc.frame_end = 1, FRAMES
w = bpy.data.worlds.new("w"); w.use_nodes = True; w.node_tree.nodes["Background"].inputs[1].default_value = 0.0; sc.world = w

def img(name, non_color=False):
    i = bpy.data.images.load(TEX + name)
    if non_color: i.colorspace_settings.name = "Non-Color"
    return i

# --- tilt rig + planet
tilt = bpy.data.objects.new("tilt", None); sc.collection.objects.link(tilt)
tilt.rotation_euler = (math.radians(23.4), 0, math.radians(-12))
bpy.ops.mesh.primitive_uv_sphere_add(segments=192, ring_count=96, radius=1.0)
earth = bpy.context.active_object; earth.name = "earth"; bpy.ops.object.shade_smooth(); earth.parent = tilt

SUN_DIR = (0.93, -0.12, 0.34)  # towards the sun (world space): right, slightly in front, above
m = bpy.data.materials.new("earth"); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; L = nt.links
for n in list(N): N.remove(n)
out = N.new("ShaderNodeOutputMaterial"); bsdf = N.new("ShaderNodeBsdfPrincipled")
uv = N.new("ShaderNodeTexCoord")
day = N.new("ShaderNodeTexImage"); day.image = img("earth-blue-marble.jpg")
night = N.new("ShaderNodeTexImage"); night.image = bpy.data.images.load(os.environ.get("LIGHTS", "/tmp/blend/city-lights.png")); night.image.colorspace_settings.name = "Non-Color"  # lights only (deserts removed)
water = N.new("ShaderNodeTexImage"); water.image = img("earth-water.png", True)
topo = N.new("ShaderNodeTexImage"); topo.image = img("earth-topology.png", True)
for t in (day, night, water, topo): L.new(uv.outputs["UV"], t.inputs["Vector"])
# richer, slightly darker oceans
hsv = N.new("ShaderNodeHueSaturation"); hsv.inputs["Saturation"].default_value = 1.15; hsv.inputs["Value"].default_value = 0.95
L.new(day.outputs["Color"], hsv.inputs["Color"]); L.new(hsv.outputs["Color"], bsdf.inputs["Base Color"])
# shiny water, matte land
rough = N.new("ShaderNodeMapRange"); rough.inputs[3].default_value = 0.92; rough.inputs[4].default_value = 0.5
L.new(water.outputs["Color"], rough.inputs[0]); L.new(rough.outputs[0], bsdf.inputs["Roughness"])
bump = N.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.25; bump.inputs["Distance"].default_value = 0.02
L.new(topo.outputs["Color"], bump.inputs["Height"]); L.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
# city lights only on the night side: dot(world normal, sun direction)
geo = N.new("ShaderNodeNewGeometry")
dot = N.new("ShaderNodeVectorMath"); dot.operation = "DOT_PRODUCT"; dot.inputs[1].default_value = SUN_DIR
L.new(geo.outputs["Normal"], dot.inputs[0])
nightmask = N.new("ShaderNodeMapRange"); nightmask.inputs[1].default_value = 0.05; nightmask.inputs[2].default_value = -0.2
nightmask.inputs[3].default_value = 0.0; nightmask.inputs[4].default_value = 1.0
L.new(dot.outputs["Value"], nightmask.inputs[0])
lights = N.new("ShaderNodeMath"); lights.operation = "MULTIPLY"
gamma = N.new("ShaderNodeMapRange"); gamma.inputs[1].default_value = 0.0; gamma.inputs[2].default_value = 0.8  # only real city lights
bw = N.new("ShaderNodeRGBToBW"); L.new(night.outputs["Color"], bw.inputs[0]); L.new(bw.outputs[0], gamma.inputs[0])
tint = N.new("ShaderNodeMix"); tint.data_type = "RGBA"; tint.blend_type = "MULTIPLY"; tint.inputs[0].default_value = 1.0
tint.inputs[7].default_value = (1.0, 0.7, 0.32, 1)
L.new(gamma.outputs[0], tint.inputs[6])
L.new(tint.outputs[2], bsdf.inputs["Emission Color"])
L.new(nightmask.outputs[0], lights.inputs[0]); lights.inputs[1].default_value = 6.0
L.new(lights.outputs[0], bsdf.inputs["Emission Strength"])
bsdf.inputs["Specular IOR Level"].default_value = 0.22
L.new(bsdf.outputs[0], out.inputs[0]); earth.data.materials.append(m)

# --- clouds: procedural fractal noise on a slightly larger shell, turning with the planet
bpy.ops.mesh.primitive_uv_sphere_add(segments=160, ring_count=80, radius=1.006)
cl = bpy.context.active_object; cl.name = "clouds"; bpy.ops.object.shade_smooth(); cl.parent = earth
cm = bpy.data.materials.new("clouds"); cn = cm.node_tree if cm.node_tree else None
cm.use_nodes = True; cn = cm.node_tree; CN = cn.nodes; CL = cn.links
for n in list(CN): CN.remove(n)
cout = CN.new("ShaderNodeOutputMaterial"); cmix = CN.new("ShaderNodeMixShader")
ctr = CN.new("ShaderNodeBsdfTransparent"); cdf = CN.new("ShaderNodeBsdfDiffuse"); cdf.inputs["Color"].default_value = (0.95, 0.96, 1.0, 1)
ctc = CN.new("ShaderNodeTexCoord"); cmap = CN.new("ShaderNodeMapping"); cmap.inputs["Scale"].default_value = (1.0, 1.0, 1.6)
CL.new(ctc.outputs["Object"], cmap.inputs["Vector"])
warp = CN.new("ShaderNodeTexNoise"); warp.inputs["Scale"].default_value = 1.6; warp.inputs["Detail"].default_value = 3
CL.new(cmap.outputs["Vector"], warp.inputs["Vector"])
wadd = CN.new("ShaderNodeVectorMath"); wadd.operation = "MULTIPLY_ADD"; wadd.inputs[1].default_value = (0.9, 0.9, 0.9)
CL.new(warp.outputs["Color"], wadd.inputs[0]); CL.new(cmap.outputs["Vector"], wadd.inputs[2])
cnoise = CN.new("ShaderNodeTexNoise"); cnoise.inputs["Scale"].default_value = 3.2; cnoise.inputs["Detail"].default_value = 10
cnoise.inputs["Roughness"].default_value = 0.62
CL.new(wadd.outputs[0], cnoise.inputs["Vector"])
ramp = CN.new("ShaderNodeValToRGB"); ramp.color_ramp.elements[0].position = 0.55; ramp.color_ramp.elements[1].position = 0.76
CL.new(cnoise.outputs["Fac"], ramp.inputs["Fac"])
cfac = CN.new("ShaderNodeMath"); cfac.operation = "MULTIPLY"; cfac.inputs[1].default_value = 0.85
CL.new(ramp.outputs["Color"], cfac.inputs[0]); CL.new(cfac.outputs[0], cmix.inputs[0])
CL.new(ctr.outputs[0], cmix.inputs[1]); CL.new(cdf.outputs[0], cmix.inputs[2]); CL.new(cmix.outputs[0], cout.inputs[0])
cl.data.materials.append(cm)
cl.visible_shadow = False

# --- atmosphere: thin glowing shell, brighter on the sunlit limb
bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, radius=1.035)
atm = bpy.context.active_object; atm.name = "atmosphere"; bpy.ops.object.shade_smooth()
am = bpy.data.materials.new("atm"); am.use_nodes = True; an = am.node_tree; AN = an.nodes; AL = an.links
for n in list(AN): AN.remove(n)
aout = AN.new("ShaderNodeOutputMaterial"); add = AN.new("ShaderNodeAddShader"); tr = AN.new("ShaderNodeBsdfTransparent")
em = AN.new("ShaderNodeEmission"); em.inputs["Color"].default_value = (0.32, 0.55, 1.0, 1)
lw = AN.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.35
pw = AN.new("ShaderNodeMath"); pw.operation = "POWER"; pw.inputs[1].default_value = 3.0
AL.new(lw.outputs["Facing"], pw.inputs[0])
ageo = AN.new("ShaderNodeNewGeometry"); adot = AN.new("ShaderNodeVectorMath"); adot.operation = "DOT_PRODUCT"; adot.inputs[1].default_value = SUN_DIR
AL.new(ageo.outputs["Normal"], adot.inputs[0])
day_side = AN.new("ShaderNodeMapRange"); day_side.inputs[1].default_value = -0.35; day_side.inputs[2].default_value = 0.6
day_side.inputs[3].default_value = 0.015; day_side.inputs[4].default_value = 1.0
AL.new(adot.outputs["Value"], day_side.inputs[0])
k = AN.new("ShaderNodeMath"); k.operation = "MULTIPLY"; AL.new(pw.outputs[0], k.inputs[0]); AL.new(day_side.outputs[0], k.inputs[1])
k2 = AN.new("ShaderNodeMath"); k2.operation = "MULTIPLY"; k2.inputs[1].default_value = 4.0; AL.new(k.outputs[0], k2.inputs[0])
AL.new(k2.outputs[0], em.inputs["Strength"])
AL.new(tr.outputs[0], add.inputs[0]); AL.new(em.outputs[0], add.inputs[1]); AL.new(add.outputs[0], aout.inputs[0])
am.blend_method = "BLEND" if hasattr(am, "blend_method") else None
atm.data.materials.append(am)
# the glow is only for the camera: it must not light the planet or the clouds
atm.visible_diffuse = atm.visible_glossy = atm.visible_transmission = atm.visible_shadow = atm.visible_volume_scatter = False

# --- sun
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sc.collection.objects.link(sun)
sun.data.energy = 4.2; sun.data.angle = math.radians(1.0); sun.data.color = (1.0, 0.97, 0.92)
import mathutils
sun.rotation_euler = mathutils.Vector(SUN_DIR).to_track_quat("Z", "Y").to_euler()

# --- camera
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 85; cam.location = (0, -5.9, 0); cam.rotation_euler = (math.radians(90), 0, 0)

# --- seamless spin: exactly one turn over FRAMES (frame FRAMES+1 == frame 1)
earth.rotation_mode = "XYZ"
earth.rotation_euler = (0, 0, 0); earth.keyframe_insert("rotation_euler", index=2, frame=1)
earth.rotation_euler = (0, 0, math.radians(360)); earth.keyframe_insert("rotation_euler", index=2, frame=FRAMES + 1)
for fc in earth.animation_data.action.layers[0].strips[0].channelbag(earth.animation_data.action.slots[0]).fcurves if hasattr(earth.animation_data.action, "layers") else earth.animation_data.action.fcurves:
    for kp in fc.keyframe_points: kp.interpolation = "LINEAR"

os.makedirs(os.path.dirname(OUT), exist_ok=True)
for f in range(START, END + 1):
    sc.frame_set(f); sc.render.filepath = f"{OUT}{f:04d}.png"
    bpy.ops.render.render(write_still=True)
print("rendered", START, END)
