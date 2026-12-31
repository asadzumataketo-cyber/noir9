import json,struct,numpy as np
S='/home/claude/noir9/work/noir-club.glb';O='/home/claude/noir9/work/art/noir-club-seat.glb'
d=open(S,'rb').read();n=struct.unpack('<I',d[12:16])[0];J=json.loads(d[20:20+n]);B=d[28+n:]
K=json.load(open('keep.json'))['out'];T={5123:np.uint16,5125:np.uint32,5126:np.float32};C={'SCALAR':1,'VEC3':3}
def acc(i):
    a=J['accessors'][i];v=J['bufferViews'][a['bufferView']];t=T[a['componentType']];c=C[a['type']];w=np.dtype(t).itemsize*c;st=v.get('byteStride') or w;o=v.get('byteOffset',0)+a.get('byteOffset',0)
    return np.ndarray((a['count'],c),t,B,o,(st,np.dtype(t).itemsize)).copy()
out=b'';AC=[];BV=[];pr=[]
def put(x,typ,ct,tgt,mm=False):
    global out
    BV.append({'buffer':0,'byteOffset':len(out),'byteLength':x.nbytes,'target':tgt});a={'bufferView':len(BV)-1,'componentType':ct,'count':len(x) if typ!='SCALAR' else x.size,'type':typ}
    if mm:a['min']=x.min(0).tolist();a['max']=x.max(0).tolist()
    out+=x.tobytes();out+=b'\0'*(-len(out)%4);AC.append(a);return len(AC)-1
new=[]
for p,k in zip(J['meshes'][0]['primitives'],K):
    ix=acc(p['indices']).reshape(-1,3);assert J['materials'][p['material']]['name']==k['name'] and len(ix)==k['n']
    ix=ix[k['keep']];u,inv=np.unique(ix,return_inverse=True);at={}
    for q,i in p['attributes'].items():at[q]=put(acc(i)[u],'VEC3',5126,34962,q=='POSITION')
    big=len(u)>65535;new.append({**p,'attributes':at,'indices':put(inv.reshape(-1).astype(np.uint32 if big else np.uint16),'SCALAR',5125 if big else 5123,34963)})
J['meshes'][0]['primitives']=new;J['accessors']=AC;J['bufferViews']=BV;J['buffers']=[{'byteLength':len(out)}]
j=json.dumps(J,separators=(',',':'),ensure_ascii=False).encode();j+=b' '*(-len(j)%4)
open(O,'wb').write(struct.pack('<III',0x46546C67,2,28+len(j)+len(out))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(out),0x4E4942)+out)
print(len(d),'->',28+len(j)+len(out),'頂点',sum(AC[p['attributes']['POSITION']]['count'] for p in new))
