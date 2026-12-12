"""Blender background converter for an animated FBX on the Y Bot skeleton."""
import bpy,sys,os,json,math
from mathutils import Matrix
from pathlib import Path
src,dst=sys.argv[sys.argv.index('--')+1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=os.path.abspath(src),automatic_bone_orientation=False)
scene=bpy.context.scene
rig=next(o for o in scene.objects if o.type=='ARMATURE')
action=rig.animation_data.action if rig.animation_data else None
if not action: raise ValueError('FBX has no active action. Export one baked clip on Y Bot.')
first,last=map(round,action.frame_range)
if last-first<3:raise ValueError('No movement clip. Use a baked animation on Y Bot.')
fps=scene.render.fps/scene.render.fps_base
if last-first>fps*180:raise ValueError('Max 180 seconds')
bones=list(rig.pose.bones)
# Blender Z-up to glTF Y-up, metres. Each joint deforms vertices in bind space.
basis=Matrix.Rotation(-math.pi/2,4,'X')
bind=[(basis@rig.matrix_world@b.bone.matrix_local).inverted() for b in bones]
frames=[]
for frame in range(first,last+1):
 scene.frame_set(frame)
 row=[]
 for b,inv in zip(bones,bind):
  M=basis@rig.matrix_world@b.matrix@inv
  q=M.to_quaternion().normalized()
  row.extend(round(x,6) for x in (q.x,q.y,q.z,q.w,*M.translation))
 frames.append(row)
if max(abs(a-b) for row in frames for a,b in zip(row,frames[0]))<.001:raise ValueError('Static clip')
Path(dst).write_text(json.dumps(dict(format='ATLAS1',fps=fps,names=[b.name.split(':')[-1] for b in bones],frames=frames),separators=(',',':')))
print('Motion saved',dst,len(frames))
