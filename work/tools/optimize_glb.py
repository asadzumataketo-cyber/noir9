#!/usr/bin/env python3
"""
glTF 2.0 / GLB clean repacker & garbage collector (pure Python, standard glTF 2.0).

Removes unreachable nodes, unused meshes, dead accessors, dead bufferViews,
unused materials/textures/images, and repacks the binary chunk tightly with
4-byte alignment while preserving skins, animations, morph targets, and extensions.
"""

import copy
import json
import os
import struct
import sys


def load_glb(path):
    with open(path, 'rb') as f:
        magic, ver, length = struct.unpack('<III', f.read(12))
        if magic != 0x46546C67:
            raise ValueError(f'Not a GLB file: {path}')
        c0_len, c0_type = struct.unpack('<II', f.read(8))
        gltf = json.loads(f.read(c0_len).decode('utf-8'))
        bin_data = bytearray()
        if f.tell() < length:
            c1_len, c1_type = struct.unpack('<II', f.read(8))
            bin_data = bytearray(f.read(c1_len))
    return gltf, bin_data


def save_glb(path, gltf, bin_data):
    while len(bin_data) % 4 != 0:
        bin_data.append(0)
    if gltf.get('buffers'):
        gltf['buffers'][0]['byteLength'] = len(bin_data)
    json_bytes = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    while len(json_bytes) % 4 != 0:
        json_bytes += b' '
    has_bin = len(bin_data) > 0
    total_len = 12 + 8 + len(json_bytes) + (8 + len(bin_data) if has_bin else 0)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total_len))
        f.write(struct.pack('<II', len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        if has_bin:
            f.write(struct.pack('<II', len(bin_data), 0x004E4942))
            f.write(bin_data)


def _walk_texture_refs(obj, fn):
    """Recursively find all textureInfo dicts containing 'index' inside a material."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k.endswith('Texture') and isinstance(v, dict) and 'index' in v:
                v['index'] = fn(v['index'])
            else:
                _walk_texture_refs(v, fn)
    elif isinstance(obj, list):
        for item in obj:
            _walk_texture_refs(item, fn)


def compact_glb(gltf, bin_data):
    """Return (new_gltf, new_bin) containing only scene-reachable resources."""
    g = copy.deepcopy(gltf)
    nodes = g.get('nodes', [])
    meshes = g.get('meshes', [])
    skins = g.get('skins', [])
    anims = g.get('animations', [])
    mats = g.get('materials', [])
    texs = g.get('textures', [])
    imgs = g.get('images', [])
    samps = g.get('samplers', [])
    accs = g.get('accessors', [])
    bvs = g.get('bufferViews', [])
    cams = g.get('cameras', [])

    # 1. Reachable nodes from scenes (+ skin joints/skeletons + animation targets)
    used_nodes = set()
    stack = []
    for sc in g.get('scenes', []):
        stack.extend(sc.get('nodes', []))
    while stack:
        ni = stack.pop()
        if ni in used_nodes:
            continue
        used_nodes.add(ni)
        n = nodes[ni]
        stack.extend(n.get('children', []))
        if 'skin' in n:
            sk = skins[n['skin']]
            if 'skeleton' in sk:
                stack.append(sk['skeleton'])
            stack.extend(sk.get('joints', []))

    # Also keep nodes targeted by animations if any
    for a in anims:
        for ch in a.get('channels', []):
            tgt = ch.get('target', {})
            if 'node' in tgt:
                used_nodes.add(tgt['node'])

    node_order = sorted(used_nodes)
    node_map = {old: new for new, old in enumerate(node_order)}

    # 2. Reachable meshes, skins, cameras
    used_meshes = set()
    used_skins = set()
    used_cams = set()
    for ni in node_order:
        n = nodes[ni]
        if 'mesh' in n:
            used_meshes.add(n['mesh'])
        if 'skin' in n:
            used_skins.add(n['skin'])
        if 'camera' in n:
            used_cams.add(n['camera'])

    mesh_order = sorted(used_meshes)
    mesh_map = {old: new for new, old in enumerate(mesh_order)}
    skin_order = sorted(used_skins)
    skin_map = {old: new for new, old in enumerate(skin_order)}
    cam_order = sorted(used_cams)
    cam_map = {old: new for new, old in enumerate(cam_order)}

    # 3. Reachable materials & accessors
    used_mats = set()
    used_accs = set()
    for mi in mesh_order:
        for p in meshes[mi].get('primitives', []):
            if 'material' in p:
                used_mats.add(p['material'])
            if 'indices' in p:
                used_accs.add(p['indices'])
            for ai in p.get('attributes', {}).values():
                used_accs.add(ai)
            for tgt in p.get('targets', []):
                for ai in tgt.values():
                    used_accs.add(ai)
    for si in skin_order:
        if 'inverseBindMatrices' in skins[si]:
            used_accs.add(skins[si]['inverseBindMatrices'])
    for a in anims:
        for sp in a.get('samplers', []):
            used_accs.add(sp['input'])
            used_accs.add(sp['output'])

    mat_order = sorted(used_mats)
    mat_map = {old: new for new, old in enumerate(mat_order)}

    # 4. Reachable textures, images, samplers
    used_texs = set()
    for mi in mat_order:
        _walk_texture_refs(mats[mi], lambda ti: (used_texs.add(ti), ti)[1])
    tex_order = sorted(used_texs)
    tex_map = {old: new for new, old in enumerate(tex_order)}

    used_imgs = set()
    used_samps = set()
    for ti in tex_order:
        t = texs[ti]
        if 'source' in t:
            used_imgs.add(t['source'])
        if 'sampler' in t:
            used_samps.add(t['sampler'])
    img_order = sorted(used_imgs)
    img_map = {old: new for new, old in enumerate(img_order)}
    samp_order = sorted(used_samps)
    samp_map = {old: new for new, old in enumerate(samp_order)}

    # 5. Reachable bufferViews
    acc_order = sorted(used_accs)
    acc_map = {old: new for new, old in enumerate(acc_order)}
    used_bvs = set()
    for ai in acc_order:
        a = accs[ai]
        if 'bufferView' in a:
            used_bvs.add(a['bufferView'])
        if 'sparse' in a:
            used_bvs.add(a['sparse']['indices']['bufferView'])
            used_bvs.add(a['sparse']['values']['bufferView'])
    for ii in img_order:
        if 'bufferView' in imgs[ii]:
            used_bvs.add(imgs[ii]['bufferView'])
    bv_order = sorted(used_bvs)
    bv_map = {old: new for new, old in enumerate(bv_order)}

    # 6. Repack binary chunk
    new_bin = bytearray()
    new_bvs = []
    for old_bvi in bv_order:
        bv = copy.deepcopy(bvs[old_bvi])
        while len(new_bin) % 4 != 0:
            new_bin.append(0)
        old_off = bv.get('byteOffset', 0)
        blen = bv['byteLength']
        bv['byteOffset'] = len(new_bin)
        new_bin.extend(bin_data[old_off:old_off + blen])
        new_bvs.append(bv)

    # 7. Remap all indices
    for sc in g.get('scenes', []):
        if 'nodes' in sc:
            sc['nodes'] = [node_map[i] for i in sc['nodes'] if i in node_map]

    new_nodes = []
    for ni in node_order:
        n = copy.deepcopy(nodes[ni])
        if 'children' in n:
            n['children'] = [node_map[c] for c in n['children'] if c in node_map]
        if 'mesh' in n:
            n['mesh'] = mesh_map[n['mesh']]
        if 'skin' in n:
            n['skin'] = skin_map[n['skin']]
        if 'camera' in n:
            n['camera'] = cam_map[n['camera']]
        new_nodes.append(n)

    new_meshes = []
    for mi in mesh_order:
        m = copy.deepcopy(meshes[mi])
        for p in m.get('primitives', []):
            if 'material' in p:
                p['material'] = mat_map[p['material']]
            if 'indices' in p:
                p['indices'] = acc_map[p['indices']]
            for k, v in list(p.get('attributes', {}).items()):
                p['attributes'][k] = acc_map[v]
            for tgt in p.get('targets', []):
                for k, v in list(tgt.items()):
                    tgt[k] = acc_map[v]
        new_meshes.append(m)

    new_skins = []
    for si in skin_order:
        sk = copy.deepcopy(skins[si])
        if 'inverseBindMatrices' in sk:
            sk['inverseBindMatrices'] = acc_map[sk['inverseBindMatrices']]
        if 'skeleton' in sk:
            sk['skeleton'] = node_map[sk['skeleton']]
        if 'joints' in sk:
            sk['joints'] = [node_map[j] for j in sk['joints']]
        new_skins.append(sk)

    for a in anims:
        for ch in a.get('channels', []):
            if 'node' in ch.get('target', {}):
                ch['target']['node'] = node_map[ch['target']['node']]
        for sp in a.get('samplers', []):
            sp['input'] = acc_map[sp['input']]
            sp['output'] = acc_map[sp['output']]

    new_mats = []
    for mi in mat_order:
        m = copy.deepcopy(mats[mi])
        _walk_texture_refs(m, lambda ti: tex_map[ti])
        new_mats.append(m)

    new_texs = []
    for ti in tex_order:
        t = copy.deepcopy(texs[ti])
        if 'source' in t:
            t['source'] = img_map[t['source']]
        if 'sampler' in t:
            t['sampler'] = samp_map[t['sampler']]
        new_texs.append(t)

    new_imgs = []
    for ii in img_order:
        im = copy.deepcopy(imgs[ii])
        if 'bufferView' in im:
            im['bufferView'] = bv_map[im['bufferView']]
        new_imgs.append(im)

    new_samps = [copy.deepcopy(samps[i]) for i in samp_order]

    new_accs = []
    for ai in acc_order:
        a = copy.deepcopy(accs[ai])
        if 'bufferView' in a:
            a['bufferView'] = bv_map[a['bufferView']]
        if 'sparse' in a:
            a['sparse']['indices']['bufferView'] = bv_map[a['sparse']['indices']['bufferView']]
            a['sparse']['values']['bufferView'] = bv_map[a['sparse']['values']['bufferView']]
        new_accs.append(a)

    new_cams = [copy.deepcopy(cams[i]) for i in cam_order]

    # Assign back (omit empty arrays per glTF 2.0 spec)
    def set_or_del(key, val):
        if val:
            g[key] = val
        elif key in g:
            del g[key]

    set_or_del('nodes', new_nodes)
    set_or_del('meshes', new_meshes)
    set_or_del('skins', new_skins)
    set_or_del('materials', new_mats)
    set_or_del('textures', new_texs)
    set_or_del('images', new_imgs)
    set_or_del('samplers', new_samps)
    set_or_del('accessors', new_accs)
    set_or_del('bufferViews', new_bvs)
    set_or_del('cameras', new_cams)
    if new_bin:
        g['buffers'] = [{'byteLength': len(new_bin)}]
    elif 'buffers' in g:
        del g['buffers']

    return g, new_bin


def compact_file(path):
    before = os.path.getsize(path)
    gltf, bin_data = load_glb(path)
    new_gltf, new_bin = compact_glb(gltf, bin_data)
    save_glb(path, new_gltf, new_bin)
    after = os.path.getsize(path)
    return before, after


if __name__ == '__main__':
    for p in sys.argv[1:]:
        b, a = compact_file(p)
        diff = (1.0 - a / b) * 100.0 if b else 0.0
        print(f'{p}: {b/1024:.1f}KB -> {a/1024:.1f}KB ({diff:+.1f}%)')
