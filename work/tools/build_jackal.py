#!/usr/bin/env python3
"""
NOIR 9 — High-detail Jackal (Anubis) mask generator & GLB updater.

Generates a newly sculpted ~10,000-triangle lacquer jackal mask with:
  - Sculpted cranium, brow ridge, cheekbones, elongated tapered muzzle, and jawline
  - Tall upright sculpted Anubis ears (lacquer outer shell, velvet inner concha, metallic rim)
  - Raised Art-Deco metallic trim (eye bezels, center ridge crest, cheekbone contour,
    perimeter collar rim, and brushed-metal nose cap)
  - Recessed dark eye sockets with sharp slit lenses

Updates:
  1. work/noir-dealer.glb        (replaces Mask shell + upgrades lacquer/metal/velvet PBR materials)
  2. work/avatars/mask_jackal.glb     (~10k tris, preserves 65-bone Head skinning & atlas UVs + clearcoat)
  3. work/avatars/mask_jackal_lod.glb (~2.9k tris LOD, preserves Head skinning & NOIR_Atlas UVs)
"""

import json
import math
import os
import struct
import sys

# ---------------------------------------------------------------------------
# Vector math helpers (pure Python, no external deps required)
# ---------------------------------------------------------------------------

def v_add(a, b): return (a[0]+b[0], a[1]+b[1], a[2]+b[2])
def v_sub(a, b): return (a[0]-b[0], a[1]-b[1], a[2]-b[2])
def v_mul(a, s): return (a[0]*s, a[1]*s, a[2]*s)
def v_dot(a, b): return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]
def v_cross(a, b):
    return (
        a[1]*b[2] - a[2]*b[1],
        a[2]*b[0] - a[0]*b[2],
        a[0]*b[1] - a[1]*b[0],
    )
def v_len(a): return math.sqrt(a[0]*a[0] + a[1]*a[1] + a[2]*a[2])
def v_norm(a):
    l = v_len(a)
    return (a[0]/l, a[1]/l, a[2]/l) if l > 1e-12 else (0.0, 1.0, 0.0)

def clamp(x, lo=0.0, hi=1.0):
    return lo if x < lo else (hi if x > hi else x)

def smoothstep(e0, e1, x):
    t = clamp((x - e0) / (e1 - e0)) if e1 != e0 else 0.0
    return t * t * (3.0 - 2.0 * t)

def gauss(x, mu, sigma):
    d = (x - mu) / sigma
    return math.exp(-0.5 * d * d)


# ---------------------------------------------------------------------------
# Mesh container
# ---------------------------------------------------------------------------

class SubMesh:
    """Triangle mesh for one semantic material group."""
    def __init__(self, role):
        self.role = role  # 'lacquer', 'metal', 'velvet', 'eye', 'nose'
        self.positions = []
        self.normals = []
        self.uvs = []
        self.indices = []

    def add_mesh(self, pos, idx, uvs=None, smooth=True):
        base = len(self.positions)
        self.positions.extend(pos)
        if uvs is not None:
            self.uvs.extend(uvs)
        else:
            self.uvs.extend([(0.5, 0.5)] * len(pos))
        # Compute normals for this chunk
        n_verts = len(pos)
        norms = [[0.0, 0.0, 0.0] for _ in range(n_verts)]
        for i in range(0, len(idx), 3):
            a, b, c = idx[i], idx[i+1], idx[i+2]
            pa, pb, pc = pos[a], pos[b], pos[c]
            fn = v_cross(v_sub(pb, pa), v_sub(pc, pa))
            for k in (a, b, c):
                norms[k][0] += fn[0]
                norms[k][1] += fn[1]
                norms[k][2] += fn[2]
        for k in range(n_verts):
            self.normals.append(v_norm(norms[k]))
        self.indices.extend(base + i for i in idx)

    def tri_count(self):
        return len(self.indices) // 3


# ---------------------------------------------------------------------------
# Parametric Jackal Head / Mask Geometry (Canonical Space)
#
# Canonical coordinates closely match noir-dealer.glb Mask shell local space:
#   X: [-1.18, +1.18] (width)
#   Y: [-0.98, +1.80] (chin -0.98, eyes ~0.00, crown ~0.85, ear tips +1.80)
#   Z: [-0.98, +1.85] (back of head -0.98, eyes +1.08, nose tip +1.85)
# ---------------------------------------------------------------------------

def eval_head_surface(u, v):
    """
    Evaluate a point (x, y, z) on the sculpted jackal head/mask shell.
    u in [0, 1] -> longitude around Y/Z (0 = front center, 0.5 = back center, 1 = front center)
    v in [0, 1] -> latitude from top crown (0) to chin/neck base (1)
    Wait: better parameterization for a long-snouted jackal!
    Use spherical angles (theta, phi) where:
      phi   in [0, pi]: 0 = nose tip (+Z), pi = back of cranium (-Z)
      theta in [0, 2*pi]: 0 = top (+Y), pi/2 = right (+X), pi = bottom (-Y), 3pi/2 = left (-X)
    Parameterizing along the front-to-back axis (+Z -> -Z) gives dense,
    clean quad loops along the muzzle, eyes, cheekbones, and cranium!
    """
    phi = v * math.pi  # 0 = nose tip (+Z), pi = back of head (-Z)
    theta = u * 2.0 * math.pi  # 0 = top, pi/2 = +X, pi = bottom, 3pi/2 = -X

    s_phi = math.sin(phi)
    c_phi = math.cos(phi)
    s_th = math.sin(theta)  # +1 right, -1 left
    c_th = math.cos(theta)  # +1 top, -1 bottom
    ax = abs(s_th)

    # Base ellipsoid centered at origin, elongated along +Z for snout
    # Front half (c_phi > 0) extends into sculpted jackal snout
    front = smoothstep(-0.15, 0.35, c_phi)
    snout_t = smoothstep(0.28, 0.96, c_phi)  # 0 at brow/cheeks, 1 at nose tip

    # Base radii
    rx = 0.96
    ry_top = 0.88
    ry_bot = 0.92
    rz_front = 1.82
    rz_back = 0.96

    # Taper width & height along the muzzle
    # Cranium is fuller; muzzle tapers cleanly like an Egyptian jackal sculpture
    muzzle_w = 1.0 - 0.68 * (snout_t ** 1.15)
    muzzle_h = 1.0 - 0.62 * (snout_t ** 1.10)

    # Slight pinch just before the cheek/muzzle transition (canine bridge)
    bridge_pinch = 1.0 - 0.14 * gauss(c_phi, 0.62, 0.16) * (0.4 + 0.6 * ax)

    # Cheekbone flare (zygomatic ridge) around c_phi ~ 0.18..0.42, mid-low angle
    cheek_flare = 0.24 * gauss(c_phi, 0.26, 0.18) * gauss(c_th, -0.18, 0.34) * (ax ** 1.2)

    # Jaw narrowing at the bottom chin
    jaw_taper = 1.0 - 0.36 * smoothstep(-0.15, -0.95, c_th) * smoothstep(-0.2, 0.6, c_phi)

    x_rad = rx * muzzle_w * bridge_pinch * jaw_taper + cheek_flare

    # Vertical radius (top vs bottom)
    ry = ry_top if c_th >= 0 else ry_bot
    y_rad = ry * muzzle_h

    # Base coordinates
    x = s_phi * s_th * x_rad
    y = s_phi * c_th * y_rad
    z = c_phi * (rz_front if c_phi >= 0 else rz_back)

    # Anubis / Jackal profile: distinct forehead dome -> subtle nasal stop -> sleek forward muzzle
    # Forehead fullness around c_phi ~ 0.25..0.52 on top
    forehead = 0.14 * gauss(c_phi, 0.36, 0.16) * smoothstep(0.15, 0.85, c_th)
    y += forehead
    z += forehead * 0.35

    # Nasal stop (subtle architectural dip between brow and muzzle bridge)
    stop_dip = 0.10 * gauss(c_phi, 0.62, 0.10) * smoothstep(0.10, 0.90, c_th)
    y -= stop_dip

    # Muzzle drops gracefully then extends forward cleanly
    y -= 0.34 * (snout_t ** 1.20) + 0.06 * smoothstep(0.65, 1.0, c_phi)

    # Slight vertical sleekness on upper muzzle so it reads as sculpted jackal, not rounded fox
    muzzle_flat = 0.06 * smoothstep(0.60, 0.92, c_phi) * smoothstep(0.35, 0.95, c_th)
    y -= muzzle_flat * (1.0 - 0.6 * gauss(s_th, 0.0, 0.22))

    # Forehead & brow ridge (sharp architectural crest above the eyes)
    brow = 0.16 * gauss(c_phi, 0.48, 0.10) * gauss(c_th, 0.46, 0.22) * (0.35 + 0.65 * smoothstep(0.05, 0.65, ax))
    z += brow * 0.85
    y += brow * 0.45

    # Sharp center nasal bridge ridge (Art-Deco crest along top midline of snout)
    ridge = 0.075 * gauss(s_th, 0.0, 0.14) * smoothstep(0.25, 0.55, c_phi) * smoothstep(0.99, 0.82, c_phi) * smoothstep(0.2, 0.85, c_th)
    y += ridge * 0.85
    z += ridge * 0.35

    # Eye socket recesses (slightly higher & more forward-facing under the brow)
    eye_depth = gauss(c_phi, 0.53, 0.09) * gauss(c_th, 0.24, 0.13) * smoothstep(0.40, 0.80, ax)
    z -= 0.15 * eye_depth
    x -= math.copysign(0.07 * eye_depth, s_th)

    # Subtle faceted Art-Deco cheek plane sculpting (flatten slightly under cheekbones)
    hollow = gauss(c_phi, 0.38, 0.16) * gauss(c_th, -0.45, 0.22) * smoothstep(0.35, 0.85, ax)
    x -= math.copysign(0.085 * hollow, s_th)

    # Chin definition & mouth seam indentation
    mouth_seam = gauss(c_th, -0.58, 0.09) * smoothstep(0.48, 0.88, c_phi)
    y += 0.032 * mouth_seam
    z -= 0.025 * mouth_seam

    # Crown crest (subtle vertical ridge over the top of the skull)
    crown_ridge = 0.05 * gauss(s_th, 0.0, 0.16) * gauss(c_phi, 0.05, 0.38) * smoothstep(0.5, 0.95, c_th)
    y += crown_ridge

    # Slightly flatten the very tip of the snout for the nose cap
    tip_flat = smoothstep(0.95, 1.0, c_phi)
    z -= 0.04 * tip_flat

    # Neck/collar cut-in at back-bottom so it sits cleanly over the collar
    neck_cut = smoothstep(-0.35, -0.88, c_th) * smoothstep(0.1, -0.55, c_phi)
    y += 0.18 * neck_cut

    return (x, y, z)


def build_grid_mesh(fn, nu, nv, wrap_u=True, close_poles=True, flip=False):
    """
    Build a triangle mesh from a parametric surface fn(u, v).
    If close_poles=True, v=0 and v=1 collapse to single pole vertices.
    """
    pos = []
    idx = []

    def add_tri(a, b, c):
        if flip:
            idx.extend([a, c, b])
        else:
            idx.extend([a, b, c])

    if close_poles:
        # Pole 0 (v=0)
        p0 = fn(0.0, 0.0)
        pos.append(p0)
        # Interior rings j = 1..nv-1
        for j in range(1, nv):
            v = j / nv
            for i in range(nu):
                u = i / nu
                pos.append(fn(u, v))
        # Pole 1 (v=1)
        p1 = fn(0.0, 1.0)
        pos.append(p1)
        pole1 = len(pos) - 1

        # Top cap (v=0)
        for i in range(nu):
            ni = (i + 1) % nu
            add_tri(0, 1 + ni, 1 + i)

        # Middle bands
        for j in range(nv - 2):
            r0 = 1 + j * nu
            r1 = 1 + (j + 1) * nu
            for i in range(nu):
                ni = (i + 1) % nu
                a, b = r0 + i, r0 + ni
                c, d = r1 + i, r1 + ni
                add_tri(a, b, c)
                add_tri(b, d, c)

        # Bottom cap (v=1)
        last_r = 1 + (nv - 2) * nu
        for i in range(nu):
            ni = (i + 1) % nu
            add_tri(last_r + i, last_r + ni, pole1)
    else:
        cols = nu if wrap_u else nu + 1
        for j in range(nv + 1):
            v = j / nv
            for i in range(cols):
                u = i / nu
                pos.append(fn(u, v))
        for j in range(nv):
            for i in range(nu):
                ni = (i + 1) % nu if wrap_u else i + 1
                a = j * cols + i
                b = j * cols + ni
                c = (j + 1) * cols + i
                d = (j + 1) * cols + ni
                add_tri(a, b, c)
                add_tri(b, d, c)

    return pos, idx


def build_tube(points, radii, radial_segs=8, closed=False, cap_ends=True):
    """
    Sweep a smooth circular/diamond cross-section tube along a 3D polyline.
    points: list of (x, y, z)
    radii: float or list of floats per point (or list of (rx, ry) pairs)
    """
    n = len(points)
    if isinstance(radii, (int, float)):
        r_list = [(radii, radii)] * n
    elif isinstance(radii[0], (int, float)):
        r_list = [(r, r) for r in radii]
    else:
        r_list = radii

    # Compute Frenet-like smooth parallel transport frames
    tangents = []
    for i in range(n):
        if closed:
            p_prev = points[(i - 1) % n]
            p_next = points[(i + 1) % n]
        else:
            p_prev = points[max(0, i - 1)]
            p_next = points[min(n - 1, i + 1)]
        tangents.append(v_norm(v_sub(p_next, p_prev)))

    # Initial normal
    t0 = tangents[0]
    ref = (0.0, 1.0, 0.0) if abs(t0[1]) < 0.9 else (1.0, 0.0, 0.0)
    b0 = v_norm(v_cross(t0, ref))
    n0 = v_norm(v_cross(b0, t0))

    frames = [(n0, b0)]
    for i in range(1, n):
        ti = tangents[i]
        prev_n, prev_b = frames[-1]
        # Project prev_n orthogonal to ti
        d = v_dot(prev_n, ti)
        ni = v_sub(prev_n, v_mul(ti, d))
        if v_len(ni) < 1e-6:
            ref = (0.0, 1.0, 0.0) if abs(ti[1]) < 0.9 else (1.0, 0.0, 0.0)
            ni = v_cross(ti, ref)
        ni = v_norm(ni)
        bi = v_norm(v_cross(ti, ni))
        frames.append((ni, bi))

    pos = []
    idx = []
    for i in range(n):
        p = points[i]
        ni, bi = frames[i]
        rx, ry = r_list[i]
        for s in range(radial_segs):
            ang = 2.0 * math.pi * s / radial_segs
            ca, sa = math.cos(ang), math.sin(ang)
            off = v_add(v_mul(ni, ca * rx), v_mul(bi, sa * ry))
            pos.append(v_add(p, off))

    seg_count = n if closed else n - 1
    for i in range(seg_count):
        ni_ring = (i + 1) % n
        r0 = i * radial_segs
        r1 = ni_ring * radial_segs
        for s in range(radial_segs):
            ns = (s + 1) % radial_segs
            a, b = r0 + s, r0 + ns
            c, d = r1 + s, r1 + ns
            idx.extend([a, b, c, b, d, c])

    if not closed and cap_ends:
        # Start cap
        c0 = len(pos)
        pos.append(points[0])
        for s in range(radial_segs):
            ns = (s + 1) % radial_segs
            idx.extend([c0, ns, s])
        # End cap
        c1 = len(pos)
        pos.append(points[-1])
        last_r = (n - 1) * radial_segs
        for s in range(radial_segs):
            ns = (s + 1) % radial_segs
            idx.extend([c1, last_r + s, last_r + ns])

    return pos, idx


def build_ear(side, nu_ear, nv_ear, rim_segs):
    """
    Build one sculpted Anubis ear (side = +1 right, -1 left).
    Returns (outer_lacquer_pos_idx, inner_velvet_pos_idx, rim_metal_pos_idx).
    The ear rises tall and sleek from the crown/temple, angled slightly outward and forward,
    with a recessed inner concha and a raised metallic rim tracing the silhouette.
    """
    def ear_frame(t):
        """Spine from base (t=0) to sharp tip (t=1)."""
        # Root sits cleanly on cranium, tip reaches y ~ 1.80, x ~ +/-0.92
        x = side * (0.44 + 0.46 * (t ** 1.08) + 0.04 * math.sin(t * math.pi))
        y = 0.56 + 1.24 * (t ** 0.96)
        z = -0.02 + 0.30 * (t ** 1.15) - 0.06 * math.sin(t * math.pi)
        return (x, y, z)

    def ear_width(t):
        # Broad sculpted base, tapers smoothly to a sharp elegant point
        base_sw = 0.31 * (1.0 - t) ** 0.72 * (0.72 + 0.45 * math.sin(min(1.0, t * 1.35) * math.pi))
        return max(0.012, base_sw)

    def ear_depth(t):
        return max(0.010, 0.16 * ((1.0 - t) ** 0.85) + 0.025 * (1.0 - t))

    # Orientation basis for ear cross-section:
    # lateral axis (along width, tilted ~25 deg outward so ear faces slightly forward-outward)
    ang = side * 0.42
    lat = (math.cos(ang), 0.0, -math.sin(ang))  # width direction across ear
    fwd = (math.sin(ang), -0.10, math.cos(ang))  # front (+Z) of ear
    fwd = v_norm(fwd)

    # Outer lacquer shell: wraps the back and sides of the ear (angle a in [-0.15*pi, 1.15*pi] on back)
    # Use a closed C-section for outer shell, and recessed front surface for inner velvet
    def outer_fn(u, v):
        t = v
        c = ear_frame(t)
        w = ear_width(t)
        d = ear_depth(t)
        # u in [0, 1] sweeps from inner edge -> back -> outer edge
        a = u * math.pi  # 0 = inner edge, pi/2 = back spine, pi = outer edge
        lx = math.cos(a) * w
        # Back curves smoothly behind the spine (-fwd)
        lz = -math.sin(a) * d * (1.0 + 0.25 * (1.0 - abs(math.cos(a))))
        # Slight ridge along back spine
        lz -= 0.022 * gauss(u, 0.5, 0.15) * (1.0 - t)
        return v_add(v_add(c, v_mul(lat, lx)), v_mul(fwd, lz))

    def inner_fn(u, v):
        t = v
        c = ear_frame(t)
        w = ear_width(t) * 0.88
        d = ear_depth(t)
        # u in [0, 1] sweeps across the front concave concha
        a = (1.0 - u) * math.pi  # reversed winding so normals face +fwd
        lx = math.cos(a) * w
        # Concave dish recessed into the ear
        scoop = math.sin(a)
        lz = -d * 0.55 * (scoop ** 1.15) * smoothstep(0.0, 0.18, t) * smoothstep(1.0, 0.78, t) + 0.025 * (1.0 - scoop)
        return v_add(v_add(c, v_mul(lat, lx)), v_mul(fwd, lz))

    outer_pos, outer_idx = build_grid_mesh(outer_fn, nu_ear, nv_ear, wrap_u=False, close_poles=False)
    inner_pos, inner_idx = build_grid_mesh(inner_fn, max(6, nu_ear - 2), nv_ear, wrap_u=False, close_poles=False)

    # Metallic rim tracing the full front silhouette of the ear:
    # goes up the inner edge (u=0, t: 0->1) and down the outer edge (u=1, t: 1->0)
    rim_pts = []
    rim_rad = []
    steps = nv_ear + 2
    for k in range(steps + 1):
        t = k / steps
        p = outer_fn(0.0, t)
        p = v_add(p, v_mul(fwd, 0.028))
        rim_pts.append(p)
        rim_rad.append(0.026 * (1.0 - 0.55 * t))
    for k in range(1, steps + 1):
        t = 1.0 - k / steps
        p = outer_fn(1.0, t)
        p = v_add(p, v_mul(fwd, 0.028))
        rim_pts.append(p)
        rim_rad.append(0.026 * (1.0 - 0.55 * t))

    rim_pos, rim_idx = build_tube(rim_pts, rim_rad, radial_segs=rim_segs, closed=False, cap_ends=True)

    # If side == -1, mirroring flips handedness? Wait: lat/fwd already have det=+1?
    # Check det(lat, up, fwd): lat=(cos,0,-sin), fwd=(sin,0,cos) -> det = cos^2 + sin^2 = +1 for both sides!
    # So winding is consistent for both +1 and -1!
    return (outer_pos, outer_idx), (inner_pos, inner_idx), (rim_pos, rim_idx)


def build_eye(side, segs_u, segs_v, rim_segs):
    """
    Build one sculpted eye assembly:
      - Dark recessed socket backing (velvet/jet)
      - Sharp almond/slit luminous eye lens (eye)
      - Egyptian / Art-Deco metallic eyeliner bezel extending toward the temple (metal)
    """
    # Eye sits on the angled cheek/brow surface around x ~ side*0.47, y ~ 0.01, z ~ 1.12
    # Define an almond curve in local eye coordinates, then project onto head surface + small offset
    def eye_ring_pt(a, scale_x=1.0, scale_y=1.0, offset_n=0.0):
        # a in [0, 2*pi]: 0 = outer corner (temple), pi = inner corner (nose bridge)
        # Almond shape with sharp inner and outer corners
        ca = math.cos(a)
        sa = math.sin(a)
        # Slight upward slant toward outer corner (fierce jackal gaze)
        lx = ca * 0.22 * scale_x
        ly = (sa * (0.062 * (1.0 - 0.35 * ca * ca)) + 0.028 * ca) * scale_y

        # Map onto canonical head angular coords around eye center (slightly higher & more forward)
        v_c = 0.312 - lx * 0.105 - ly * 0.085
        th_c = (0.5 * math.pi - 0.26) - ly * 0.58 + lx * 0.46
        if side < 0:
            th_c = 2.0 * math.pi - th_c
        u_c = (th_c / (2.0 * math.pi)) % 1.0
        p = eval_head_surface(u_c, clamp(v_c, 0.05, 0.95))
        # Outward normal approximation from head center
        n_out = v_norm((p[0] * 0.9, p[1] * 0.7, p[2] * 0.55))
        return v_add(p, v_mul(n_out, offset_n))

    # 1) Luminous slit eye lens (domed almond patch)
    eye_pos = []
    eye_idx = []
    center_p = eye_ring_pt(0.0, 0.0, 0.0, offset_n=0.036)
    eye_pos.append(center_p)
    rings = segs_v
    for r in range(1, rings + 1):
        t = r / rings
        bulge = 0.036 * math.cos(t * math.pi * 0.5) + 0.008
        for i in range(segs_u):
            a = 2.0 * math.pi * i / segs_u
            eye_pos.append(eye_ring_pt(a, scale_x=t * 0.92, scale_y=t * 0.85, offset_n=bulge))
    # Cap center
    for i in range(segs_u):
        ni = (i + 1) % segs_u
        if side > 0:
            eye_idx.extend([0, 1 + ni, 1 + i])
        else:
            eye_idx.extend([0, 1 + i, 1 + ni])
    for r in range(rings - 1):
        r0 = 1 + r * segs_u
        r1 = 1 + (r + 1) * segs_u
        for i in range(segs_u):
            ni = (i + 1) % segs_u
            a, b, c, d = r0 + i, r0 + ni, r1 + i, r1 + ni
            if side > 0:
                eye_idx.extend([a, b, c, b, d, c])
            else:
                eye_idx.extend([a, c, b, b, c, d])

    # 2) Dark recessed socket collar just behind the lens
    sock_pos = []
    sock_idx = []
    for r, (sx, sy, off) in enumerate([(0.70, 0.65, -0.005), (1.16, 1.18, 0.012)]):
        for i in range(segs_u):
            a = 2.0 * math.pi * i / segs_u
            sock_pos.append(eye_ring_pt(a, scale_x=sx, scale_y=sy, offset_n=off))
    for i in range(segs_u):
        ni = (i + 1) % segs_u
        a, b, c, d = i, ni, segs_u + i, segs_u + ni
        if side > 0:
            sock_idx.extend([a, b, c, b, d, c])
        else:
            sock_idx.extend([a, c, b, b, c, d])

    # 3) Metallic bezel around the eye + Horus-style Art-Deco tail sweeping toward temple
    bezel_pts = [eye_ring_pt(2.0 * math.pi * i / segs_u, scale_x=1.12, scale_y=1.15, offset_n=0.022) for i in range(segs_u)]
    bezel_rad = [0.022 + 0.008 * abs(math.sin(2.0 * math.pi * i / segs_u)) for i in range(segs_u)]
    bez_pos, bez_idx = build_tube(bezel_pts, bezel_rad, radial_segs=rim_segs, closed=True)

    # Swept temple eyeliner wing extending backward from outer corner (a=0)
    wing_pts = []
    wing_rad = []
    w_steps = max(7, segs_u // 2)
    for k in range(w_steps + 1):
        t = k / w_steps
        v_c = 0.289 + 0.145 * t
        th_c = (0.5 * math.pi - 0.17) - 0.08 * t + 0.04 * math.sin(t * math.pi)
        if side < 0:
            th_c = 2.0 * math.pi - th_c
        u_c = (th_c / (2.0 * math.pi)) % 1.0
        p = eval_head_surface(u_c, v_c)
        n_out = v_norm((p[0], p[1] * 0.7, p[2] * 0.6))
        wing_pts.append(v_add(p, v_mul(n_out, 0.022)))
        wing_rad.append(0.024 * (1.0 - 0.68 * t))
    w_pos, w_idx = build_tube(wing_pts, wing_rad, radial_segs=rim_segs, closed=False, cap_ends=True)

    # Merge bezel + wing
    m_pos = bez_pos + w_pos
    m_idx = bez_idx + [len(bez_pos) + i for i in w_idx]
    return (eye_pos, eye_idx), (sock_pos, sock_idx), (m_pos, m_idx)


def build_metal_trims(tier='full'):
    """
    Build the raised metallic Art-Deco trims that define the jackal mask:
      - Center nasal & forehead crest ridge
      - Brow V-chevron framing the forehead
      - Cheekbone contour lines (left & right)
      - Mask perimeter collar rim (framing the lower jaw & cheeks)
      - Sculpted metallic nose cap at the snout tip
    Returns (metal_chunks, nose_chunks).
    """
    cfg = {
        'full': (6, 24, 20, 34, 18, 9),
        'seat': (5, 16, 14, 24, 14, 6),
        'lod':  (4, 10,  9, 18, 10, 5),
    }[tier]
    rim_segs, n_ridge, n_cheek, n_perim, nu_nose, nv_nose = cfg

    metal_chunks = []

    # 1) Center nasal ridge from crown/forehead down to nose tip (u=0, v: 0.44 -> 0.04)
    ridge_pts = []
    ridge_rad = []
    for k in range(n_ridge + 1):
        t = k / n_ridge
        v = 0.44 * (1.0 - t) + 0.045 * t
        p = eval_head_surface(0.0, v)
        p = (p[0], p[1] + 0.020, p[2] + 0.018)
        ridge_pts.append(p)
        # Slightly wider at forehead diamond, sleek along nose bridge
        r = 0.026 + 0.016 * gauss(t, 0.12, 0.08) - 0.008 * t
        ridge_rad.append((r * 0.75, r * 1.15))
    metal_chunks.append(build_tube(ridge_pts, ridge_rad, radial_segs=rim_segs, closed=False, cap_ends=True))

    # 2) Brow V-chevron & Cheekbone contour trims (left & right)
    for side in (-1, 1):
        # Brow chevron from forehead center out toward ear base
        brow_pts = []
        brow_rad = []
        nb = max(6, n_cheek // 2)
        for k in range(nb + 1):
            t = k / nb
            v = 0.36 + 0.08 * t
            th = (0.04 + 0.42 * t) * math.pi * 0.5
            if side < 0:
                th = 2.0 * math.pi - th
            u = (th / (2.0 * math.pi)) % 1.0
            p = eval_head_surface(u, v)
            n_out = v_norm((p[0], p[1], p[2] * 0.7))
            brow_pts.append(v_add(p, v_mul(n_out, 0.020)))
            brow_rad.append(0.024 * (1.0 - 0.45 * t))
        metal_chunks.append(build_tube(brow_pts, brow_rad, radial_segs=rim_segs, closed=False, cap_ends=True))

        # Cheekbone Art-Deco contour from temple forward toward muzzle side
        cheek_pts = []
        cheek_rad = []
        for k in range(n_cheek + 1):
            t = k / n_cheek
            v = 0.48 - 0.36 * t
            th = 0.56 * math.pi + 0.10 * math.sin(t * math.pi)
            if side < 0:
                th = 2.0 * math.pi - th
            u = (th / (2.0 * math.pi)) % 1.0
            p = eval_head_surface(u, v)
            n_out = v_norm((p[0], p[1] * 0.6, p[2] * 0.55))
            cheek_pts.append(v_add(p, v_mul(n_out, 0.020)))
            cheek_rad.append(0.022 * (0.65 + 0.35 * math.sin(t * math.pi)))
        metal_chunks.append(build_tube(cheek_pts, cheek_rad, radial_segs=rim_segs, closed=False, cap_ends=True))

        # Jawline rim from chin sweeping back under the cheek
        jaw_pts = []
        jaw_rad = []
        for k in range(n_cheek + 1):
            t = k / n_cheek
            v = 0.14 + 0.46 * t
            th = 0.88 * math.pi - 0.24 * (t ** 1.2)
            if side < 0:
                th = 2.0 * math.pi - th
            u = (th / (2.0 * math.pi)) % 1.0
            p = eval_head_surface(u, v)
            n_out = v_norm((p[0], p[1] * 0.8, p[2] * 0.5))
            jaw_pts.append(v_add(p, v_mul(n_out, 0.022)))
            jaw_rad.append(0.026 * (1.0 - 0.30 * t))
        metal_chunks.append(build_tube(jaw_pts, jaw_rad, radial_segs=rim_segs, closed=False, cap_ends=True))

    # 3) Back/Collar perimeter rim loop around the mask opening
    perim_pts = []
    perim_rad = []
    for k in range(n_perim):
        t = k / n_perim
        th = t * 2.0 * math.pi
        # Sits cleanly around the rear-lower circumference
        v = 0.64 - 0.10 * math.cos(th)
        u = t
        p = eval_head_surface(u, v)
        n_out = v_norm((p[0], p[1], p[2]))
        perim_pts.append(v_add(p, v_mul(n_out, 0.018)))
        perim_rad.append(0.024)
    metal_chunks.append(build_tube(perim_pts, perim_rad, radial_segs=rim_segs, closed=True))

    # 4) Sculpted brushed-metal nose cap at the snout tip
    def nose_fn(u, v):
        # Covers the very tip v in [0, 0.095] with a crisp beveled step
        vv = v * 0.095
        p = eval_head_surface(u, vv)
        # Slightly raised metallic cap
        bump = 0.024 * (1.0 - 0.35 * (v ** 3))
        n_out = v_norm((p[0] * 1.1, (p[1] + 0.42) * 1.1, max(0.2, p[2] - 1.2)))
        return v_add(p, v_mul(n_out, bump))
    nose_mesh = build_grid_mesh(nose_fn, nu_nose, nv_nose, wrap_u=True, close_poles=True)

    return metal_chunks, [nose_mesh]


def generate_jackal_mask(lod=False, tier=None):
    """
    Generate the complete jackal mask in canonical coordinates.
    Returns dict of role -> SubMesh:
      'lacquer', 'velvet', 'metal', 'eye', 'nose'
    Target triangle counts:
      full: ~10,200 triangles (dealer & dressing room)
      seat:  ~5,200 triangles (seated table high-detail)
      lod:   ~2,760 triangles (table LOD)
    """
    if tier is None:
        tier = 'lod' if lod else 'full'
    meshes = {r: SubMesh(r) for r in ('lacquer', 'velvet', 'metal', 'eye', 'nose')}

    cfg = {
        'full': (68, 34, 14, 16, 6, 16, 4),
        'seat': (48, 24, 10, 12, 5, 12, 3),
        'lod':  (32, 16,  6,  8, 4,  8, 2),
    }[tier]
    nu_head, nv_head, nu_ear, nv_ear, rim_segs, eye_u, eye_v = cfg

    # 1. Main Lacquer Head Shell
    h_pos, h_idx = build_grid_mesh(eval_head_surface, nu_head, nv_head, wrap_u=True, close_poles=True)
    meshes['lacquer'].add_mesh(h_pos, h_idx)

    # 2. Sculpted Anubis Ears (left & right)
    for side in (-1, 1):
        (o_p, o_i), (i_p, i_i), (r_p, r_i) = build_ear(side, nu_ear, nv_ear, rim_segs)
        meshes['lacquer'].add_mesh(o_p, o_i)
        meshes['velvet'].add_mesh(i_p, i_i)
        meshes['metal'].add_mesh(r_p, r_i)

    # 3. Eyes (left & right)
    for side in (-1, 1):
        (e_p, e_i), (s_p, s_i), (m_p, m_i) = build_eye(side, eye_u, eye_v, rim_segs)
        meshes['eye'].add_mesh(e_p, e_i)
        meshes['velvet'].add_mesh(s_p, s_i)
        meshes['metal'].add_mesh(m_p, m_i)

    # 4. Raised Metallic Art-Deco Trims & Nose Cap
    metal_chunks, nose_chunks = build_metal_trims(tier=tier)
    for mp, mi in metal_chunks:
        meshes['metal'].add_mesh(mp, mi)
    for np_, ni_ in nose_chunks:
        meshes['nose'].add_mesh(np_, ni_)

    return meshes


# ---------------------------------------------------------------------------
# Coordinate transforms & UV helpers
# ---------------------------------------------------------------------------

def transform_submesh(sm, scale_xyz, offset_xyz):
    """Return a new SubMesh with scaled/translated positions and properly scaled normals."""
    out = SubMesh(sm.role)
    sx, sy, sz = scale_xyz
    ox, oy, oz = offset_xyz
    out.positions = [(p[0]*sx + ox, p[1]*sy + oy, p[2]*sz + oz) for p in sm.positions]
    # Inverse-transpose for normals
    isx, isy, isz = 1.0/sx, 1.0/sy, 1.0/sz
    out.normals = [v_norm((n[0]*isx, n[1]*isy, n[2]*isz)) for n in sm.normals]
    out.uvs = list(sm.uvs)
    out.indices = list(sm.indices)
    return out


def assign_atlas_uvs(sm, u_range, v_range):
    """
    Map positions onto a tile (u_range, v_range) in NOIR_Atlas using spherical/planar projection
    so subtle woven/lacquer/metal micro-variation in the atlas tile is preserved without seams.
    """
    u0, u1 = u_range
    v0, v1 = v_range
    if not sm.positions:
        return
    xs = [p[0] for p in sm.positions]
    ys = [p[1] for p in sm.positions]
    zs = [p[2] for p in sm.positions]
    xmin, xmax = min(xs), max(xs)
    ymin, ymax = min(ys), max(ys)
    zmin, zmax = min(zs), max(zs)
    dx = max(1e-6, xmax - xmin)
    dy = max(1e-6, ymax - ymin)
    dz = max(1e-6, zmax - zmin)
    uvs = []
    for x, y, z in sm.positions:
        fu = 0.5 * ((x - xmin) / dx) + 0.5 * ((z - zmin) / dz)
        fv = (y - ymin) / dy
        uvs.append((u0 + fu * (u1 - u0), v0 + fv * (v1 - v0)))
    sm.uvs = uvs


# ---------------------------------------------------------------------------
# GLB low-level read/write helpers
# ---------------------------------------------------------------------------

def load_glb(path):
    with open(path, 'rb') as f:
        magic, ver, length = struct.unpack('<III', f.read(12))
        assert magic == 0x46546C67, f'Not a GLB file: {path}'
        c0_len, c0_type = struct.unpack('<II', f.read(8))
        gltf = json.loads(f.read(c0_len).decode('utf-8'))
        c1_len, c1_type = struct.unpack('<II', f.read(8))
        bin_data = bytearray(f.read(c1_len))
    return gltf, bin_data


def save_glb(path, gltf, bin_data):
    # Ensure buffer byteLength matches bin_data
    while len(bin_data) % 4 != 0:
        bin_data.append(0)
    gltf['buffers'][0]['byteLength'] = len(bin_data)
    json_bytes = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    while len(json_bytes) % 4 != 0:
        json_bytes += b' '
    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_data)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total_len))
        f.write(struct.pack('<II', len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack('<II', len(bin_data), 0x004E4942))
        f.write(bin_data)


def append_buffer_view(gltf, bin_data, raw_bytes, target=None):
    while len(bin_data) % 4 != 0:
        bin_data.append(0)
    offset = len(bin_data)
    bin_data.extend(raw_bytes)
    bv = {'buffer': 0, 'byteOffset': offset, 'byteLength': len(raw_bytes)}
    if target is not None:
        bv['target'] = target
    idx = len(gltf['bufferViews'])
    gltf['bufferViews'].append(bv)
    return idx


def append_accessor(gltf, bin_data, fmt, comp_type, acc_type, data, target=None, minmax=False):
    raw = bytearray()
    packer = struct.Struct('<' + fmt)
    for item in data:
        if isinstance(item, tuple):
            raw.extend(packer.pack(*item))
        else:
            raw.extend(packer.pack(item))
    bv_idx = append_buffer_view(gltf, bin_data, raw, target=target)
    acc = {
        'bufferView': bv_idx,
        'componentType': comp_type,
        'count': len(data),
        'type': acc_type,
    }
    if minmax and data:
        if isinstance(data[0], tuple):
            k = len(data[0])
            acc['min'] = [min(d[i] for d in data) for i in range(k)]
            acc['max'] = [max(d[i] for d in data) for i in range(k)]
        else:
            acc['min'] = [min(data)]
            acc['max'] = [max(data)]
    idx = len(gltf['accessors'])
    gltf['accessors'].append(acc)
    return idx


def build_primitive(gltf, bin_data, sm, material_idx, include_uv=False, head_joint=None):
    pos_acc = append_accessor(gltf, bin_data, 'fff', 5126, 'VEC3', sm.positions, target=34962, minmax=True)
    nrm_acc = append_accessor(gltf, bin_data, 'fff', 5126, 'VEC3', sm.normals, target=34962)
    attrs = {'POSITION': pos_acc, 'NORMAL': nrm_acc}

    if include_uv:
        uv_acc = append_accessor(gltf, bin_data, 'ff', 5126, 'VEC2', sm.uvs, target=34962)
        attrs['TEXCOORD_0'] = uv_acc

    if head_joint is not None:
        n = len(sm.positions)
        j_acc = append_accessor(gltf, bin_data, 'BBBB', 5121, 'VEC4', [(head_joint, 0, 0, 0)] * n, target=34962)
        w_acc = append_accessor(gltf, bin_data, 'ffff', 5126, 'VEC4', [(1.0, 0.0, 0.0, 0.0)] * n, target=34962)
        attrs['JOINTS_0'] = j_acc
        attrs['WEIGHTS_0'] = w_acc

    max_i = max(sm.indices) if sm.indices else 0
    if max_i < 65536:
        idx_acc = append_accessor(gltf, bin_data, 'H', 5123, 'SCALAR', sm.indices, target=34963)
    else:
        idx_acc = append_accessor(gltf, bin_data, 'I', 5125, 'SCALAR', sm.indices, target=34963)

    return {
        'attributes': attrs,
        'indices': idx_acc,
        'material': material_idx,
        'mode': 4,
    }


def add_extension_used(gltf, ext_name):
    exts = gltf.setdefault('extensionsUsed', [])
    if ext_name not in exts:
        exts.append(ext_name)


# ---------------------------------------------------------------------------
# 1) Update work/noir-dealer.glb
# ---------------------------------------------------------------------------

def update_noir_dealer(src_path, dst_path, canon_meshes):
    gltf, bin_data = load_glb(src_path)

    # Map material names -> indices
    mat_idx = {m['name']: i for i, m in enumerate(gltf['materials'])}

    # Upgrade PBR materials for Lacquer, Metal Trim, and Velvet Outfit!
    add_extension_used(gltf, 'KHR_materials_clearcoat')
    add_extension_used(gltf, 'KHR_materials_sheen')

    # Lacquer (Onyx): deep urushi black lacquer with glossy clearcoat
    if 'Onyx' in mat_idx:
        m = gltf['materials'][mat_idx['Onyx']]
        m['pbrMetallicRoughness']['baseColorFactor'] = [0.009, 0.010, 0.015, 1.0]
        m['pbrMetallicRoughness']['metallicFactor'] = 0.08
        m['pbrMetallicRoughness']['roughnessFactor'] = 0.16
        m.setdefault('extensions', {})['KHR_materials_clearcoat'] = {
            'clearcoatFactor': 1.0,
            'clearcoatRoughnessFactor': 0.05,
        }

    # Metal Trim (Gilt & Brushed brass): refined champagne gold & warm brushed brass
    if 'Gilt' in mat_idx:
        m = gltf['materials'][mat_idx['Gilt']]
        m['pbrMetallicRoughness']['baseColorFactor'] = [0.88, 0.62, 0.24, 1.0]
        m['pbrMetallicRoughness']['metallicFactor'] = 0.90
        m['pbrMetallicRoughness']['roughnessFactor'] = 0.20

    if 'Brushed brass' in mat_idx:
        m = gltf['materials'][mat_idx['Brushed brass']]
        m['pbrMetallicRoughness']['baseColorFactor'] = [0.72, 0.46, 0.18, 1.0]
        m['pbrMetallicRoughness']['metallicFactor'] = 0.88
        m['pbrMetallicRoughness']['roughnessFactor'] = 0.25

    # Velvet Outfit & Inner Ear (Midnight, Silk, Ink, Velvet 0..3)
    velvet_specs = {
        'Midnight': ([0.022, 0.026, 0.055, 1.0], [0.16, 0.20, 0.34], 0.56, 0.84),
        'Silk':     ([0.125, 0.016, 0.028, 1.0], [0.42, 0.10, 0.14], 0.52, 0.78),
        'Ink':      ([0.008, 0.010, 0.018, 1.0], [0.10, 0.11, 0.16], 0.60, 0.86),
        'Velvet 0': ([0.16, 0.016, 0.026, 1.0],  [0.45, 0.10, 0.13], 0.55, 0.86),
        'Velvet 1': ([0.012, 0.072, 0.076, 1.0], [0.12, 0.30, 0.32], 0.55, 0.86),
        'Velvet 2': ([0.036, 0.042, 0.075, 1.0], [0.18, 0.20, 0.34], 0.55, 0.86),
        'Velvet 3': ([0.125, 0.078, 0.036, 1.0], [0.36, 0.24, 0.14], 0.55, 0.86),
    }
    for name, (base, sheen_col, sheen_r, rough) in velvet_specs.items():
        if name in mat_idx:
            m = gltf['materials'][mat_idx[name]]
            m['pbrMetallicRoughness']['baseColorFactor'] = base
            m['pbrMetallicRoughness']['metallicFactor'] = 0.0
            m['pbrMetallicRoughness']['roughnessFactor'] = rough
            m.setdefault('extensions', {})['KHR_materials_sheen'] = {
                'sheenColorFactor': sheen_col,
                'sheenRoughnessFactor': sheen_r,
            }

    # Luminous Eye (Alabaster): warm amber-gold glow
    if 'Alabaster' in mat_idx:
        m = gltf['materials'][mat_idx['Alabaster']]
        m['pbrMetallicRoughness']['baseColorFactor'] = [1.0, 0.64, 0.24, 1.0]
        m['pbrMetallicRoughness']['metallicFactor'] = 0.15
        m['pbrMetallicRoughness']['roughnessFactor'] = 0.18
        m['emissiveFactor'] = [0.65, 0.36, 0.10]

    # Build new primitives for mesh[1] (Mask shell, Sphere.020)
    # Canonical coordinates already match Mask shell local space!
    role_to_mat = {
        'lacquer': mat_idx['Onyx'],
        'velvet':  mat_idx['Silk'],
        'metal':   mat_idx['Gilt'],
        'eye':     mat_idx['Alabaster'],
        'nose':    mat_idx['Brushed brass'],
    }
    new_prims = []
    tot_tris = 0
    for role in ('lacquer', 'velvet', 'metal', 'eye', 'nose'):
        sm = canon_meshes[role]
        if sm.tri_count() == 0:
            continue
        new_prims.append(build_primitive(gltf, bin_data, sm, role_to_mat[role], include_uv=False, head_joint=None))
        tot_tris += sm.tri_count()

    # Replace the mesh used by node 'Mask shell'
    mask_mesh_idx = 1
    for n in gltf.get('nodes', []):
        if n.get('name') == 'Mask shell' and 'mesh' in n:
            mask_mesh_idx = n['mesh']
            break
    gltf['meshes'][mask_mesh_idx]['primitives'] = new_prims
    gltf['meshes'][mask_mesh_idx]['name'] = 'JackalMask_HiRes'

    from optimize_glb import compact_glb
    gltf, bin_data = compact_glb(gltf, bin_data)
    save_glb(dst_path, gltf, bin_data)
    return tot_tris


# ---------------------------------------------------------------------------
# 2) Update work/avatars/mask_jackal.glb, mask_jackal_seat.glb, mask_jackal_lod.glb
# ---------------------------------------------------------------------------

# Existing NOIR_Atlas UV tiles observed from original mask_jackal.glb:
ATLAS_TILES = {
    'lacquer': ((0.078, 0.116), (0.028, 0.062)),  # Black enamel
    'velvet':  ((0.478, 0.518), (0.226, 0.264)),  # Jet
    'metal':   ((0.676, 0.718), (0.025, 0.064)),  # Champagne
    'nose':    ((0.676, 0.718), (0.025, 0.064)),  # Champagne
    'eye':     ((0.681, 0.709), (0.249, 0.254)),  # Pale gold
}

def fit_canonical_to_avatar(canon_meshes):
    """
    Transform canonical jackal mask to match exact bounding box of work/avatars/mask_jackal.glb:
      target X: [-0.1178, +0.1178] (size 0.2356)
      target Y: [+1.1350, +1.4985] (size 0.3635)
      target Z: [-0.1040, +0.1933] (size 0.2973)
    """
    all_pts = [p for sm in canon_meshes.values() for p in sm.positions]
    xmin, xmax = min(p[0] for p in all_pts), max(p[0] for p in all_pts)
    ymin, ymax = min(p[1] for p in all_pts), max(p[1] for p in all_pts)
    zmin, zmax = min(p[2] for p in all_pts), max(p[2] for p in all_pts)

    sx = 0.2356 / (xmax - xmin)
    sy = 0.3635 / (ymax - ymin)
    sz = 0.2973 / (zmax - zmin)
    ox = 0.0
    oy = 1.1350 - ymin * sy
    oz = -0.1040 - zmin * sz

    out = {}
    for role, sm in canon_meshes.items():
        t_sm = transform_submesh(sm, (sx, sy, sz), (ox, oy, oz))
        assign_atlas_uvs(t_sm, *ATLAS_TILES[role])
        out[role] = t_sm
    return out


def update_avatar_mask(src_path, dst_path, canon_meshes, is_lod=False):
    gltf, bin_data = load_glb(src_path)
    avatar_meshes = fit_canonical_to_avatar(canon_meshes)

    mat_idx = {m['name']: i for i, m in enumerate(gltf['materials'])}
    # Find mixamorig:Head joint index in skin[0]
    head_joint = 5
    if 'skins' in gltf and gltf['skins']:
        for ji, node_i in enumerate(gltf['skins'][0]['joints']):
            if gltf['nodes'][node_i].get('name', '').endswith('Head'):
                head_joint = ji
                break

    if not is_lod:
        # Upgrade materials on high-res dressing room / lounge version
        add_extension_used(gltf, 'KHR_materials_clearcoat')
        add_extension_used(gltf, 'KHR_materials_sheen')
        if 'Black enamel' in mat_idx:
            m = gltf['materials'][mat_idx['Black enamel']]
            m['pbrMetallicRoughness']['roughnessFactor'] = 0.22
            m.setdefault('extensions', {})['KHR_materials_clearcoat'] = {
                'clearcoatFactor': 0.95,
                'clearcoatRoughnessFactor': 0.06,
            }
        if 'Jet' in mat_idx:
            m = gltf['materials'][mat_idx['Jet']]
            m['pbrMetallicRoughness']['roughnessFactor'] = 0.88
            m.setdefault('extensions', {})['KHR_materials_sheen'] = {
                'sheenColorFactor': [0.16, 0.14, 0.18],
                'sheenRoughnessFactor': 0.58,
            }
        if 'Champagne' in mat_idx:
            m = gltf['materials'][mat_idx['Champagne']]
            m['pbrMetallicRoughness']['metallicFactor'] = 0.95
            m['pbrMetallicRoughness']['roughnessFactor'] = 0.24
        if 'Pale gold' in mat_idx:
            m = gltf['materials'][mat_idx['Pale gold']]
            m['emissiveFactor'] = [0.22, 0.17, 0.08]

        role_to_mat = {
            'lacquer': mat_idx['Black enamel'],
            'velvet':  mat_idx['Jet'],
            'metal':   mat_idx['Champagne'],
            'nose':    mat_idx['Champagne'],
            'eye':     mat_idx['Pale gold'],
        }
    else:
        atlas_i = mat_idx['NOIR_Atlas']
        role_to_mat = {r: atlas_i for r in ('lacquer', 'velvet', 'metal', 'nose', 'eye')}

    new_prims = []
    tot_tris = 0
    for role in ('metal', 'lacquer', 'velvet', 'nose', 'eye'):
        sm = avatar_meshes[role]
        if sm.tri_count() == 0:
            continue
        new_prims.append(build_primitive(gltf, bin_data, sm, role_to_mat[role], include_uv=True, head_joint=head_joint))
        tot_tris += sm.tri_count()

    gltf['meshes'][0]['primitives'] = new_prims
    from optimize_glb import compact_glb
    gltf, bin_data = compact_glb(gltf, bin_data)
    save_glb(dst_path, gltf, bin_data)
    return tot_tris


def main():
    tools_dir = os.path.dirname(os.path.abspath(__file__))
    if tools_dir not in sys.path:
        sys.path.insert(0, tools_dir)
    root = os.path.dirname(os.path.dirname(tools_dir))
    os.chdir(root)

    hi_meshes = generate_jackal_mask(tier='full')
    seat_meshes = generate_jackal_mask(tier='seat')
    lod_meshes = generate_jackal_mask(tier='lod')

    for label, ms in [('full', hi_meshes), ('seat', seat_meshes), ('lod', lod_meshes)]:
        print(f'Generated canonical {label} jackal mask: {sum(sm.tri_count() for sm in ms.values())} tris')

    dealer_tris = update_noir_dealer('work/noir-dealer.glb', 'work/noir-dealer.glb', hi_meshes)
    avatar_hi_tris = update_avatar_mask('work/avatars/mask_jackal.glb', 'work/avatars/mask_jackal.glb', hi_meshes, is_lod=False)
    avatar_seat_tris = update_avatar_mask('work/avatars/mask_jackal_seat.glb', 'work/avatars/mask_jackal_seat.glb', seat_meshes, is_lod=True)
    avatar_lod_tris = update_avatar_mask('work/avatars/mask_jackal_lod.glb', 'work/avatars/mask_jackal_lod.glb', lod_meshes, is_lod=True)

    print(f'\nUpdated & compacted GLB files:')
    print(f'  work/noir-dealer.glb            (Mask): {dealer_tris} tris')
    print(f'  work/avatars/mask_jackal.glb          : {avatar_hi_tris} tris')
    print(f'  work/avatars/mask_jackal_seat.glb     : {avatar_seat_tris} tris')
    print(f'  work/avatars/mask_jackal_lod.glb      : {avatar_lod_tris} tris')


if __name__ == '__main__':
    main()
