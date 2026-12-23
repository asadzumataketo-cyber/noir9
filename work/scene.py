import bpy as b, math as m, random as r, os
from mathutils import Vector
r.seed(32)
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene
def mat(name,col,met=0,rough=.38,glow=0):
 a=b.data.materials.new(name);a.use_nodes=True;p=a.node_tree.nodes.get('Principled BSDF').inputs
 c=tuple((i/255)**2.2 for i in bytes.fromhex(col))+(1,)
 p['Base Color'].default_value=c;p['Metallic'].default_value=met;p['Roughness'].default_value=rough
 if glow:p['Emission Color'].default_value=c;p['Emission Strength'].default_value=glow
 return a
gold=mat('Champagne','e5a94b',.84,.24);lit=mat('amber','ffb447',.3,.26,3);white=mat('lamp','ffe2a3',0,.25,6)
black=mat('onyx','1a1926',.3);fur=mat('obsidian','30303e',.4);velvet=mat('velvet','651331');satin=mat('satin','401029',.34)
wall=mat('night','101322');glass=mat('glass','172039',.48);ivory=mat('ivory','eedbc2');nose=mat('nose','0c0c14',.4)
def obj(a,loc,scale,rot=(0,0,0)):
 o=b.context.object;o.location=loc;o.scale=scale;o.rotation_euler=rot;o.data.materials.append(a);return o
def box(a,x,y,z,w,d,h,rot=0):
 b.ops.mesh.primitive_cube_add();return obj(a,(x,y,z),(w,d,h),(0,rot,0))
def ball(a,x,y,z,w,d,h,k=2,rot=0):
 b.ops.mesh.primitive_ico_sphere_add(subdivisions=k);return obj(a,(x,y,z),(w,d,h),(0,rot,0))
def poly(a,pts):
 mesh=b.data.meshes.new('facet');mesh.from_pydata(pts,[],[list(range(len(pts)))]);o=b.data.objects.new('facet',mesh);s.collection.objects.link(o);mesh.materials.append(a)
def line(a,pts,t=.018):
 cu=b.data.curves.new('inlay','CURVE');cu.dimensions='3D';cu.bevel_depth=t;cu.bevel_resolution=2;sp=cu.splines.new('POLY');sp.points.add(len(pts)-1)
 for p,v in zip(sp.points,pts):p.co=(*v,1)
 o=b.data.objects.new('inlay',cu);s.collection.objects.link(o);cu.materials.append(a)
box(wall,0,7,3,8,.1,7)
for j in range(17):
 x=j*.62-5;z=r.uniform(2,5)
 box(glass,x,6,z-3,.28,.2,3)
 for k in range(9):
  if r.random()<.7:box(r.choice([lit,gold,ivory]),x+r.choice([-.15,0,.15]),5.7,z-k*.31,.036,.02,.059)
for rad in [2.1,2.19,2.54,2.62,2.95]:
 line(lit if rad==2.19 else gold,[(rad*m.cos(i*.031416),4,3.34+rad*m.sin(i*.031416)) for i in range(201)],.023)
for i in range(39):
 a=i*m.pi/38
 line(gold,[(j*m.cos(a),4,3.34+j*m.sin(a)) for j in [2.2,2.54]],.016)
for f in [-1,1]:
 for j in range(8):
  box(black,f*(3+j*.26),3,3,.12,.22,5);box(gold,f*(3+j*.26),2.76,3,.016,.03,5)
 for j in range(6):ball(velvet,f*(4.15+j*.24),2,4,.24,.38,6,3,-f*.19)
 for j in range(7):
  x=f*(3.46+j*.126);h=1.27-abs(j-3)*.19
  line(gold,[(x,1,8),(x,1,4.2)],.012)
  box(lit,x,1,4.2,.05,.05,h*.5);box(white,x,.935,4.23,.013,.02,h*.43)
  ball(gold,x,1,4.2-h*.5,.073,.09,.15)
 for z in [3.9,4.6]:box(gold,f*3.84,.88,z,.52,.07,.04)
 ball(velvet,f*3,1,.35,3,.8,1.2,3)
 line(gold,[(f*x,.14,1.49-.04*(x-3)**2) for x in range(6)],.028)
# tuxedo
ball(satin,0,0,.5,1.98,.86,1.87,3)
ball(black,0,0,2,.64,.61,1.14)
for f in [-1,1]:
 def P(a,*pts):poly(a,[(f*x,y,z) for x,y,z in pts])
 def L(a,*pts,t=.018):line(a,[(f*x,y,z) for x,y,z in pts],t)
 ball(velvet,f*1.72,0,.54,.57,.7,1.25,2,-f*.52)
 P(ivory,(0,-.9,.2),(.63,-.91,2.38),(0,-.91,2.4))
 P(black,(0,-.95,.13),(1.32,-.91,1.97),(.56,-.95,2.35))
 L(gold,(0,-.98,.13),(1.32,-.97,1.97),(.56,-.97,2.35),t=.03)
 ball(nose,.26*f,-1.04,1.94,.33,.18,.24,1)
 # ears
 A=(.34,-.37,4.22);B=(1.08,-.17,5.91);C=(1.02,-.49,3.56);D=(.85,-.82,4.42)
 P(black,A,B,D);P(fur,B,C,D);P(black,A,C,D)
 P(satin,(.59,-.74,4.34),(1.02,-.39,5.54),(.88,-.82,4.12))
 L(gold,A,B,C,t=.032)
 for k in range(3):L(gold,(.86,-.53,5.15-k*.11),(1.07,-.53,5.05-k*.11),t=.034)
ball(gold,0,-1.21,1.94,.144,.09,.144)
ball(fur,0,0,3.56,1.13,1,1.23)
for f in [-1,1]:
 A=(0,-1.11,3.68);B=(1.15,-.57,3.99);C=(.94,-.7,3.12);D=(.25,-1.24,2.63);E=(.53,-1.07,3.26)
 P(nose,A,B,E);P(black,B,C,E);P(fur,C,D,E);P(black,D,A,E)
 P(lit,(.21,-1.14,3.5),(.81,-1.14,3.72),(.58,-1.14,3.46),(.35,-1.14,3.42))
 P(nose,(.44,-1.16,3.63),(.56,-1.16,3.65),(.5,-1.16,3.42))
 L(gold,(0,-1.17,3.59),(.98,-1.18,3.97),(1.12,-.66,4.1),t=.042)
 L(gold,(.21,-1.17,3.42),(.52,-1.16,3.31),(.95,-1.14,3.6),(.84,-1.14,3.23),(.34,-1.31,2.68))
 P(fur,(0,-1.53,2.79),A,(.42,-1.25,2.88))
 P(black,(0,-1.53,2.79),(.42,-1.25,2.88),(.24,-1.29,2.47),(0,-1.3,2.33))
 L(gold,(.11,-1.57,2.59),(.39,-1.31,2.7))
 L(gold,(0,-1.04,4.43),(.2,-1.06,4.12),(0,-1.16,3.79))
 ball(gold,f*1.01,-.83,3.06,.07,.08,.24,1)
ball(nose,0,-1.54,2.81,.28,.19,.17,1)
ball(lit,0,-1.12,4.12,.084,.08,.16,1)
def light(loc,p,c,size,tar=(0,0,3)):
 b.ops.object.light_add(type='AREA',location=loc);o=b.context.object;o.data.energy=p;o.data.color=c;o.data.shape='DISK';o.data.size=size;o.rotation_euler=(Vector(tar)-o.location).to_track_quat('-Z','Y').to_euler()
light((-4,-5,7),770,(1,.74,.45),4);light((3,-4,4),440,(.55,.68,1),3);light((0,2,6),1150,(1,.4,.09),3)
for f in [-1,1]:light((f*3.8,.5,4),180,(1,.42,.13),2,(f*4,3,3))
b.ops.object.camera_add(location=(0,-16,3.5),rotation=(m.pi/2,0,0));s.camera=b.context.object;s.camera.data.type='ORTHO';s.camera.data.ortho_scale=10
s.render.engine='CYCLES';s.cycles.samples=8;s.cycles.max_bounces=3;s.cycles.use_denoising=True
s.render.resolution_x=1200;s.render.resolution_y=840;s.render.resolution_percentage=100
s.render.image_settings.file_format='JPEG';s.render.image_settings.quality=94;s.render.filepath=os.path.abspath('work/club.jpg')
b.ops.wm.save_as_mainfile(filepath=os.path.abspath('outputs/Noir.blend'))
b.ops.render.render(write_still=True)
