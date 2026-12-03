import sys, numpy as np
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d.art3d import Poly3DCollection
V = np.load(sys.argv[1]); T = np.load(sys.argv[2]); tri = V[T]
n = np.cross(tri[:, 1]-tri[:, 0], tri[:, 2]-tri[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True)+1e-12
sh = np.clip(n @ np.array([.4, -.5, .75]), 0, 1)*.7+.3
fig = plt.figure(figsize=(14, 7))
for i, (e, a) in enumerate([(25, -55), (90, -90)]):
    ax = fig.add_subplot(1, 2, i+1, projection='3d')
    ax.add_collection3d(Poly3DCollection(tri, facecolors=np.outer(sh, [.3, .6, .9]), linewidths=0))
    c = (V.max(0)+V.min(0))/2; r = (V.max(0)-V.min(0)).max()/2
    ax.set_xlim(c[0]-r, c[0]+r); ax.set_ylim(c[1]-r, c[1]+r); ax.set_zlim(c[2]-r, c[2]+r)
    ax.view_init(e, a); ax.set_box_aspect((1, 1, 1))
plt.savefig(sys.argv[3], dpi=80, bbox_inches='tight')
