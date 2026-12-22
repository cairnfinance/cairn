# Draws the stone ledge of the shelf page: one strip that repeats sideways without a seam. python art/ledge.py <out.webp> [preview.png]
import sys
import numpy as np
from PIL import Image

W, SS = 2400, int(sys.argv[3]) if len(sys.argv) > 3 else 2                       # width of one repeat in picture pixels (shown at half size), and supersampling
TOP, FRONT, BELOW = 46, 112, 34       # picture pixels: the top you look down on, the front, and room for its shadow
H = TOP + FRONT + BELOW
w, h = W * SS, H * SS
rng = np.random.default_rng(11)

def noise(short, long, stretch=1., rows=1024, power=1.6):
    """Smooth random relief between two wavelengths (in picture pixels). It repeats in both directions."""
    fx = np.fft.fftfreq(w, 1 / SS) ; fy = np.fft.fftfreq(rows, 1 / SS) * stretch
    f = np.hypot(fx[None], fy[:, None]); f[0, 0] = 1
    amp = f ** -power * np.exp(-(f * short) ** 2) * (1 - np.exp(-(f * long) ** 2))
    n = np.fft.ifft2(np.fft.fft2(rng.standard_normal((rows, w))) * amp).real
    return (n - n.mean()) / n.std()

def line(short, long):
    f = np.abs(np.fft.fftfreq(w, 1 / SS)); f[0] = 1
    n = np.fft.ifft(np.fft.fft(rng.standard_normal(w)) * f ** -1.4 * np.exp(-(f * short) ** 2) * (1 - np.exp(-(f * long) ** 2))).real
    return (n - n.mean()) / n.std()

smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

chip = np.clip(line(10, 200) - 1.15, 0, None) * 7                                   # a few places where the edge has broken off
edge = TOP + line(34, 700) * 1.6 + line(9, 60) * .35 + chip
back = 7 + line(30, 500) * 2.2 + line(6, 60) * .7
foot = TOP + FRONT + line(46, 700) * 2.6 + line(14, 90) * .8

y = (np.arange(h) + .5)[:, None] / SS
t = y - edge[None]
lip = 8.5 + np.minimum(chip, 8)[None]
turn = smooth(-lip * .75, lip, t) * np.pi / 2                                       # 0 on the top, a quarter turn on the front
under = smooth(-20, 2, y - foot[None]) * 1.15                                       # the front rolls in at its foot
s = np.where(t < 0, t / .36, t)                                                      # we look down at a low angle, so the top is squeezed

big, mid, fine, layer = noise(46, 260, power=2.2), noise(14, 70, power=2), noise(1.8, 8), noise(12, 80, stretch=5, power=2)
relief = big * 2.3 + mid * .62 + fine * .05
front = smooth(0, 14, t)
rows = relief.shape[0]
at = np.clip(((s + 200) * SS).astype(int), 0, rows - 1); cols = np.broadcast_to(np.arange(w), at.shape)
gx, gs = np.gradient(relief, axis=1) * SS, np.gradient(relief, axis=0) * SS
bx, bs = gx[at, cols], gs[at, cols] + front * np.gradient(layer * 1.5, axis=0)[at, cols] * SS

ny, nz = np.cos(turn), np.sin(turn)
ny, nz = np.where(under > 0, -np.sin(under) * nz + np.cos(under) * ny, ny), np.where(under > 0, np.cos(under) * nz, nz)
N = np.stack([-bx, ny + bs * nz, nz - bs * ny]); N /= np.linalg.norm(N, axis=0)
L = np.array([.60, .56, .57]); L /= np.linalg.norm(L)
sun = np.clip(np.tensordot(L, N, 1), 0, None)
rim = np.clip(np.tensordot(np.array([.45, .75, -.48]), N, 1), 0, None) ** 3         # the low sun behind it catches the top

tint = (big[at, cols] * .012 + layer[at, cols] * .024 * (.3 + .7 * front) + fine[at, cols] * .010)[..., None]
warm = np.array([1., .945, .905]); cool = np.array([.93, .92, .97])
albedo = .90 * (warm + (cool - warm) * smooth(-1.4, 1.4, mid[at, cols])[..., None] * .55) * (1 + tint)
pits = smooth(2.1, 2.9, noise(2.2, 14)[at, cols])[..., None]
albedo = albedo * (1 - .30 * pits)
sky = np.array([.66, .60, .74]) * (.5 + .5 * N[1])[..., None] * .62
ground = np.array([.86, .66, .58]) * (.5 - .5 * N[1])[..., None] * .34
light = np.array([1.06, .87, .70]) * sun[..., None] * .92 + np.array([1., .78, .58]) * rim[..., None] * .34 + sky + ground
shade = 1 - .16 * smooth(2, 30, t) * smooth(80, 20, t)                               # a little darker right under the lip
colour = albedo * light * shade[..., None] * (1 + .16 * np.exp(-((t + 1) / 3.2) ** 2))[..., None]   # worn smooth and bright along the edge
colour = colour / (1 + colour * .10)                                                 # keeps the brightest parts from going flat white
colour = np.clip(colour, 0, 1) ** (1 / 1.55)

solid = smooth(-.8, .8, y - back[None]) * smooth(.9, -.9, y - foot[None])
fall = np.exp(-np.clip(y - foot[None] + 6, 0, None) / 11.) * .34 * smooth(0, -9, y - (H - 1))      # its shadow on the hill
alpha = solid + (1 - solid) * np.where(y > TOP + 20, fall, 0)
rgb = (colour * solid[..., None] + np.array([.24, .15, .30]) * (alpha - solid)[..., None]) / np.maximum(alpha, 1e-4)[..., None]

px = np.concatenate([rgb * alpha[..., None], alpha[..., None]], 2).reshape(H, SS, W, SS, 4).mean((1, 3))
px[..., :3] /= np.maximum(px[..., 3:], 1e-4)
out = Image.fromarray((np.clip(px, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA')
out.save(sys.argv[1], quality=82, alpha_quality=90, method=6)
print(out.size, 'mean front colour', (px[TOP + 30:TOP + 90, :, :3].mean((0, 1)) * 255).round())
if len(sys.argv) > 2:
    twice = Image.new('RGB', (1600, H + 60), (242, 214, 205)); twice.paste(out, (-1600, 30), out); twice.paste(out, (800, 30), out); twice.save(sys.argv[2])
