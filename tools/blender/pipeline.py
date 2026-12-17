"""Shared headless export and four-view contact sheets for the game."""
import bpy, sys, math, os
from pathlib import Path
from mathutils import Vector, Matrix


def begin():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30


def finish(name, animated=False):
    args = sys.argv[sys.argv.index('--')+1:]
    out = Path(args[args.index('--out')+1]).resolve()
    out.parent.mkdir(exist_ok=True, parents=True)
    scene = bpy.context.scene
    scene.frame_set(1)
    bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', export_yup=True,
        export_apply=False, export_animations=animated, export_animation_mode='ACTIONS',
        export_force_sampling=True, export_frame_range=False, export_all_vertex_colors=True,
        export_vertex_color='ACTIVE')
    if '--no-preview' in args:
        return
    sources = list(scene.objects)
    roots = [o for o in sources if not o.parent and '_LOD' not in o.name]
    if animated:
        roots = [o for o in sources if o.type=='MESH' and '_LOD' not in o.name]
    for o in sources:
        o.hide_render=True
    scene.render.engine='CYCLES' if os.getenv('USE_CYCLES') else 'BLENDER_EEVEE_NEXT'
    scene.cycles.samples=4
    scene.eevee.taa_render_samples=5
    scene.render.resolution_x=1120
    scene.render.resolution_y=280
    scene.render.resolution_percentage=100
    scene.world=bpy.data.worlds.new('Studio')
    scene.world.color=(.105,.126,.15)
    def aim(obj):
        obj.rotation_euler=(-obj.location).to_track_quat('-Z','Y').to_euler()
    for pos,energy,tint in [((-4,-5,8),2.8,(1,.89,.78)),((4,2,4),3,(.66,.83,1)),((4,-3,1),.9,(1,.88,.76))]:
        bpy.ops.object.light_add(type='SUN', location=pos)
        light=bpy.context.object
        light.data.energy=energy
        light.data.color=tint
        light.data.use_shadow=False
        aim(light)
    bpy.ops.object.camera_add(location=(0,-25,0))
    cam=scene.camera=bpy.context.object
    aim(cam)
    cam.data.type='ORTHO'
    cam.data.ortho_scale=4
    preview=Path('docs/asset-previews').resolve()
    preview.mkdir(exist_ok=True,parents=True)
    bpy.context.view_layer.update()
    graph=bpy.context.evaluated_depsgraph_get()
    for root in roots:
        meshes=[o for o in [root,*root.children_recursive] if o.type=='MESH' and '_LOD' not in o.name]
        if not meshes: continue
        data=[]
        for obj in meshes:
            geo=bpy.data.meshes.new_from_object(obj.evaluated_get(graph),depsgraph=graph)
            geo.transform(obj.matrix_world)
            data.append(geo)
        pts=[v.co for geo in data for v in geo.vertices]
        low=Vector(map(min,zip(*pts)))
        high=Vector(map(max,zip(*pts)))
        mid=(low+high)*.5
        scale=.88/max((high-low).length,.001)
        shown=[]
        for i,angle in enumerate([0,58,148,238] if animated else [25,115,205,295]):
            mat=(Matrix.Translation((i-1.5,0,0)) @ Matrix.Scale(scale,4)
                @ Matrix.Rotation(-.14 if animated else -.32,4,'X')
                @ Matrix.Rotation(math.radians(angle),4,'Z') @ Matrix.Translation(-mid))
            for geo in data:
                copy=bpy.data.objects.new('Preview',geo)
                scene.collection.objects.link(copy)
                copy.matrix_world=mat
                shown.append(copy)
        scene.render.filepath=str(preview/(root.name+'.png'))
        bpy.ops.render.render(write_still=True)
        for obj in shown:
            bpy.data.objects.remove(obj,do_unlink=True)
        for geo in data:
            bpy.data.meshes.remove(geo)
