import bpy as b,math as m,os
from mathutils import Vector
s=b.context.scene
s.frame_start=1;s.frame_end=144;s.render.fps=24
def material(name,color,metal=0):
 a=b.data.materials.new(name);a.diffuse_color=(*color,1);a.metallic=metal;a.roughness=.34;return a
gold=material('Brass',(.72,.39,.07),.76)
felt=material('Bottle green',(.006,.106,.069))
dark=material('Ebony',(.017,.009,.012))
light=material('Bone',(.96,.9,.71))
red=material('Claret',(.56,.018,.044))
def disk(x,y,z,r,d,mat):
 b.ops.mesh.primitive_cylinder_add(vertices=64,radius=r,depth=d,location=(x,y,z));o=b.context.object;o.data.materials.append(mat);return o
for z,r,depth,mat in [(.51,4.3,.42,dark),(.736,4.19,.048,gold),(.785,4.02,.06,felt)]:
 o=disk(0,-5,z,r,depth,mat);o.scale.x=1.42
for i in range(2):
 for k in range(7):
  o=disk(i*.62-1.5,-3,.87+k*.095,.29,.09,[red,dark][i]);o.name='Chip'
  end=o.location.copy()
  for f,loc in [(1,(-3.7+i*.63,-5,.87+k*.095)),(45+i*15+k*2,(-3.7+i*.63,-5,.87+k*.095)),(53+i*15+k*2,(-2.2+i*.62,-4,1.74+k*.095)),(62+i*15+k*2,end),(144,end)]:
   o.location=loc;o.keyframe_insert(data_path='location',frame=f)
  rim=disk(0,0,.048,.204,.006,gold);rim.parent=o
  inner=disk(0,0,.052,.18,.007,[red,dark][i]);inner.parent=o
for i,rank in enumerate(['10','J','Q','K','A']):
 b.ops.mesh.primitive_cube_add();o=b.context.object;o.name='Royal '+rank;o.dimensions=(.92,1.32,.033)
 b.ops.object.transform_apply(location=False,rotation=False,scale=True)
 o.data.materials.append(light);mod=o.modifiers.new('Bevel','BEVEL');mod.width=.015;mod.segments=4
 b.ops.object.text_add(location=(0,.24,.021));t=b.context.object;t.data.body=rank;t.data.align_x='CENTER';t.data.align_y='CENTER';t.data.size=.43;t.data.materials.append(dark);t.parent=o
 pts=[(0,.24),(-.075,.15),(-.17,.06),(-.195,-.016),(-.17,-.096),(-.105,-.122),(-.05,-.107),(-.019,-.07),(-.036,-.16),(-.08,-.20),(.08,-.20),(.036,-.16),(.019,-.07),(.05,-.107),(.105,-.122),(.17,-.096),(.195,-.016),(.17,.06),(.075,.15)]
 mesh=b.data.meshes.new('Spade');mesh.from_pydata([(x,y-.23,.023) for x,y in pts],[],[list(range(len(pts)))]);sp=b.data.objects.new('Spade',mesh);s.collection.objects.link(sp);mesh.materials.append(dark);sp.parent=o
 for f,loc,rot in [(1,(1.5,-1.9,.9+i*.04),m.pi),(10+i*5,(1.5,-1.9,.9+i*.04),m.pi),(18+i*5,((i-2)*.7,-3.4,1.84),1.35),(27+i*5,((i-2)*1.05,-4.67,.84),0),(88+i*3,((i-2)*1.05,-4.67,.84),0),(96+i*3,((i-2)*1.05,-4.67,1.11),0),(107+i*3,((i-2)*1.05,-4.67,.84),0),(144,((i-2)*1.05,-4.67,.84),0)]:
  o.location=loc;o.rotation_euler.y=rot;o.keyframe_insert(data_path='location',frame=f);o.keyframe_insert(data_path='rotation_euler',frame=f)
for k in range(1,146,4):
 o=b.data.objects['Mask'];o.rotation_euler.z=.24*m.sin(k/23);o.rotation_euler.x=.07*m.sin(k/13);o.location.z=2.37+.035*m.sin(k/16)
 o.keyframe_insert(data_path='rotation_euler',frame=k);o.keyframe_insert(data_path='location',frame=k)
 o=b.data.objects['Jacket'];o.scale.z=.18+.0026*m.sin(k/16);o.keyframe_insert(data_path='scale',frame=k)
def aim(o,v):o.rotation_euler=(Vector(v)-o.location).to_track_quat('-Z','Y').to_euler()
for loc,p,c in [((-4,-5,7),840,(1,.74,.46)),((4,-5,6),650,(.56,.74,1)),((0,2,6),990,(1,.4,.14))]:
 b.ops.object.light_add(type='AREA',location=loc);o=b.context.object;o.data.energy=p;o.data.color=c;o.data.size=4;aim(o,(0,0,2.4))
b.ops.object.camera_add();s.camera=o=b.context.object;o.data.lens=30
for k,v,target in [(1,(-1.25,-12,5.2),(0,-1,2.9)),(58,(0,-12.4,7.8),(0,-2.4,2.4)),(103,(1.24,-10,8),(0,-3.3,1.45)),(144,(.2,-12.5,6.7),(0,-1.8,2.55))]:
 o.location=v;aim(o,target);o.keyframe_insert(data_path='location',frame=k);o.keyframe_insert(data_path='rotation_euler',frame=k)
s.frame_set(58);s.render.engine='CYCLES';s.cycles.samples=4;s.cycles.use_denoising=True
s.render.resolution_x=960;s.render.resolution_y=540;s.render.resolution_percentage=100
s.render.filepath='//preview.png'
b.context.preferences.filepaths.save_version=0
b.ops.wm.save_as_mainfile(filepath=os.path.abspath('outputs/NOIR9-Animation.blend'))
s.render.filepath=os.path.abspath('work/animation.png');b.ops.render.render(write_still=True)

