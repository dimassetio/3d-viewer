"""spiral_book_stand_A1.3mf -> versi 2 buku + dovetail rail stackable.
Hanya numpy. Usage: python make_stackable.py in.3mf out.3mf"""
import sys, re, zipfile, numpy as np

SRC, DST = sys.argv[1], sys.argv[2]
zin = zipfile.ZipFile(SRC)
xml = zin.read('3D/3dmodel.model').decode()
V0 = np.array(re.findall(r'<vertex x="([-\d.e]+)" y="([-\d.e]+)" z="([-\d.e]+)"', xml), float)
T0 = np.array(re.findall(r'<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"', xml), int)

# frame: t = sumbu heliks, p = tegak lurus sumbu (horizontal), z
C = V0[:, :2].mean(0)
AX = np.array([-0.65234616, -0.75792116]); PP = np.array([-AX[1], AX[0]])
P0 = np.c_[(V0[:, :2] - C) @ AX, (V0[:, :2] - C) @ PP, V0[:, 2]]

ZC = 60.0                        # bidang potong horizontal di kaki heliks (tabung tegak lurus bidang ini)
W1 = (-95, -45); W2 = (-30, 20)  # jendela t sekitar dua seam (kaki kiri)


def inwin(t, p, w):
    return (w[0] <= t <= w[1]) and p < 0


# ---- 1. belah segitiga yang melintasi z=ZC di dekat seam
verts = [tuple(v) for v in P0]
cache = {}


def cutv(i, j):
    k = (min(i, j), max(i, j))
    if k not in cache:
        a, b = np.array(verts[i]), np.array(verts[j])
        s = (ZC - a[2]) / (b[2] - a[2]); q = a + s * (b - a); q[2] = ZC
        verts.append(tuple(q)); cache[k] = len(verts) - 1
    return cache[k]


def edge_cut(i, j):
    a, b = P0[i], P0[j]
    if (a[2] - ZC) * (b[2] - ZC) >= 0:
        return False
    m = (a + b) / 2
    return inwin(m[0], m[1], W1) or inwin(m[0], m[1], W2)


tris = []
for a, b, c in T0:
    ids = [a, b, c]; cut = [edge_cut(ids[k], ids[(k + 1) % 3]) for k in range(3)]
    if not any(cut):
        tris.append((a, b, c)); continue
    assert sum(cut) == 2, 'seam memotong 1 sisi saja'
    k = [i for i in range(3) if not cut[i]][0]       # sisi tak terpotong = (k,k+1); titik tunggal = k+2
    s, u, w = ids[(k + 2) % 3], ids[k], ids[(k + 1) % 3]
    e1, e2 = cutv(s, u), cutv(w, s)
    tris += [(s, e1, e2), (e1, u, w), (e1, w, e2)]
V = np.array(verts); T = np.array(tris)
print('verts', len(V), 'tris', len(T), 'cut verts', len(cache))

# ---- 2. pilih bagian yang dipertahankan
cen = V[T].mean(1)


def before1(c):
    return (c[2] >= ZC) if inwin(c[0], c[1], W1) else (c[0] < -68)


def after2(c):
    return (c[2] < ZC) if inwin(c[0], c[1], W2) else (c[0] > -3)


K1 = np.array([before1(c) for c in cen]); K2 = np.array([after2(c) for c in cen]) & ~K1
print('K1', K1.sum(), 'K2', K2.sum(), 'dibuang', (~K1 & ~K2).sum())

cut1 = np.array([V[n] for n in cache.values() if inwin(V[n][0], V[n][1], W1)])
cut2 = np.array([V[n] for n in cache.values() if inwin(V[n][0], V[n][1], W2)])
d = cut1[:, :2].mean(0) - cut2[:, :2].mean(0)
print('geser bagian kanan', d)

# ---- 3. rakit: K1 apa adanya, K2 digeser (vertex disalin)
Vout = []; Tout = []; m1 = {}; m2 = {}


def add(m, i, shift):
    if i not in m:
        v = V[i].copy(); v[:2] += shift; Vout.append(v); m[i] = len(Vout) - 1
    return m[i]


for t in T[K1]:
    Tout.append([add(m1, i, 0) for i in t])
for t in T[K2]:
    Tout.append([add(m2, i, d) for i in t])
Vout = np.array(Vout); Tout = np.array(Tout)


# ---- 4. jahit dua loop batas di z=ZC
def boundary_loops(Tn):
    he = set()
    for t in Tn:
        for k in range(3):
            he.add((t[k], t[(k + 1) % 3]))
    bd = {}
    for (a, b) in he:
        if (b, a) not in he:
            assert a not in bd, 'batas non-manifold'
            bd[a] = b
    loops = []; seen = set()
    for s in bd:
        if s in seen:
            continue
        l = [s]; seen.add(s); n = bd[s]
        while n != s:
            l.append(n); seen.add(n); n = bd[n]
        loops.append(l)
    return loops


loops = boundary_loops(Tout)
print('loop batas:', [len(l) for l in loops])
assert len(loops) == 2, loops
ctr = np.vstack([Vout[l][:, :2] for l in loops]).mean(0)


def ang(l):
    q = Vout[l][:, :2] - ctr
    return np.arctan2(q[:, 1], q[:, 0])


def ordered(l):
    a = np.unwrap(ang(l))
    if a[-1] < a[0]:
        l = l[::-1]
    a = ang(l) % (2 * np.pi); i0 = int(np.argmin(a))
    return l[i0:] + l[:i0]


LA, LB = (ordered(l) for l in loops)
aA = np.unwrap(ang(LA)) % (2 * np.pi); aA = np.unwrap(ang(LA)); aA = aA - aA[0]
a0 = ang(LA)[0]
# LB: mulai dari sudut terdekat a0
j0 = int(np.argmin(np.abs((ang(LB) - a0 + np.pi) % (2 * np.pi) - np.pi)))
LB = LB[j0:] + LB[:j0]
aB = np.unwrap(ang(LB)); aB = aB - aB[0] + ((ang(LB)[0] - a0 + np.pi) % (2 * np.pi) - np.pi)
nA, nB = len(LA), len(LB); i = j = 0; strip = []
while i < nA or j < nB:
    nxtA = aA[i + 1] if i + 1 < nA else 2 * np.pi + aA[0]
    nxtB = aB[j + 1] if j + 1 < nB else 2 * np.pi + aB[0]
    if i < nA and (j >= nB or nxtA <= nxtB):
        strip.append((LA[i], LA[(i + 1) % nA], LB[j % nB])); i += 1
    else:
        strip.append((LB[j], LA[i % nA], LB[(j + 1) % nB])); j += 1
he = set((t[k], t[(k + 1) % 3]) for t in Tout for k in range(3))


def ok(tt):
    return sum((tt[(k + 1) % 3], tt[k]) in he for k in range(3))


good = sum(ok(t) for t in strip); flip = sum(ok(t[::-1]) for t in strip)
strip = [t if good >= flip else t[::-1] for t in strip]
Tout = np.vstack([Tout, np.array(strip)])
print('strip', len(strip), 'sisa loop batas:', [len(l) for l in boundary_loops(Tout)])

# ---- 5. end plate + dovetail rail (profil di bidang t-p, ekstrusi sepanjang z)
tmin, tmax = Vout[:, 0].min(), Vout[:, 0].max()
zmax = Vout[:, 2].max()
PW = 66.0; TH = 9.0; EMB = 5.0; RAILP = (-45.0, 45.0)
TONG_H, B0, B1 = 4.0, 5.0, 7.0          # tongue: tinggi, setengah lebar pangkal / ujung
CLR, GDEP = 0.3, 4.4                    # clearance per sisi, kedalaman alur


def earclip(poly):
    idx = list(range(len(poly))); out = []

    def cross(a, b, c):
        return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

    def inside(p, a, b, c):
        return cross(a, b, p) >= -1e-9 and cross(b, c, p) >= -1e-9 and cross(c, a, p) >= -1e-9

    while len(idx) > 3:
        for k in range(len(idx)):
            i0, i1, i2 = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            a, b, c = poly[i0], poly[i1], poly[i2]
            if cross(a, b, c) <= 1e-12:
                continue
            if any(inside(poly[q], a, b, c) for q in idx if q not in (i0, i1, i2)):
                continue
            out.append((i0, i1, i2)); idx.pop(k); break
        else:
            raise RuntimeError('earclip gagal')
    out.append(tuple(idx)); return out


def prism(poly, z0, z1):                  # poly CCW di (t,p)
    n = len(poly)
    vs = [(x, y, z0) for x, y in poly] + [(x, y, z1) for x, y in poly]; ts = []
    for a, b, c in earclip(poly):
        ts.append((a, c, b))              # alas (normal -z)
        ts.append((a + n, b + n, c + n))  # atas (normal +z)
    for i in range(n):
        j = (i + 1) % n; ts += [(i, j, j + n), (i, j + n, i + n)]
    return np.array(vs), np.array(ts)


def male_poly(tf):                        # tf = muka +t pelat, tongue menonjol ke +t
    pts = []
    for p in RAILP:
        pts += [(tf, p - B0), (tf + TONG_H, p - B1), (tf + TONG_H, p + B1), (tf, p + B0)]
    return [(tf - TH, -PW), (tf, -PW)] + pts + [(tf, PW), (tf - TH, PW)]


def female_poly(tf):                      # tf = muka -t pelat, alur masuk ke +t
    h0 = B0 + CLR; h1 = h0 + (B1 - B0) / TONG_H * GDEP
    pts = []
    for p in reversed(RAILP):
        pts += [(tf, p + h0), (tf + GDEP, p + h1), (tf + GDEP, p - h1), (tf, p - h0)]
    return [(tf, -PW), (tf + TH, -PW), (tf + TH, PW), (tf, PW)] + pts


t_end = tmax + (TH - EMB)               # muka +t pelat ujung kanan (tongue)
t_beg = tmin - (TH - EMB)               # muka -t pelat ujung kiri (alur)
parts = [Vout]; tparts = [Tout]; off = len(Vout)
for poly in (male_poly(t_end), female_poly(t_beg)):
    v, ts = prism(poly, 0.0, zmax)
    parts.append(v); tparts.append(ts + off); off += len(v)
Vf = np.vstack(parts); Tf = np.vstack(tparts)

# ---- 6. kembali ke XY, taruh di tengah bed A1 (128,128)
XY = C + Vf[:, :1] * AX + Vf[:, 1:2] * PP
mn, mx = XY.min(0), XY.max(0); XY += np.array([128, 128]) - (mn + mx) / 2
Vw = np.c_[XY, Vf[:, 2]]
print('ukuran', Vw.max(0) - Vw.min(0), 'min', Vw.min(0), 'max', Vw.max(0))
print('panjang unit sepanjang sumbu', t_end + TONG_H - t_beg)

head = xml[:xml.index('<vertices>')]; tail = xml[xml.index('</triangles>'):]
body = '<vertices>' + ''.join('<vertex x="%.4f" y="%.4f" z="%.4f"/>' % tuple(v) for v in Vw) + \
       '</vertices><triangles>' + ''.join('<triangle v1="%d" v2="%d" v3="%d"/>' % tuple(t) for t in Tf)
zout = zipfile.ZipFile(DST, 'w', zipfile.ZIP_DEFLATED)
for it in zin.infolist():
    zout.writestr(it, (head + body + tail).encode() if it.filename == '3D/3dmodel.model' else zin.read(it.filename))
zout.close()
np.save(DST + '.V.npy', Vw); np.save(DST + '.T.npy', Tf)
