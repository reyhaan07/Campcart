import numpy as np
from PIL import Image, ImageFilter, ImageDraw
W, H = 720, 1280
rng = np.random.default_rng(11)
img = np.zeros((H, W, 3), np.float32)
# base gradient
y = np.linspace(0, 1, H)[:, None, None]
img += np.array([3, 3, 10]) / 255 * (1 - y) + np.array([5, 4, 14]) / 255 * y
def blob(cx, cy, rx, ry, color, a, ang=0):
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    c, s = np.cos(ang), np.sin(ang)
    dx, dy = (xx - cx) * c + (yy - cy) * s, -(xx - cx) * s + (yy - cy) * c
    g = np.exp(-((dx / rx) ** 2 + (dy / ry) ** 2))
    return g[..., None] * np.array(color) / 255 * a
# faint violet / blue nebula wisps
img += blob(560, 170, 330, 90, (124, 92, 255), 0.22, -0.35)
img += blob(150, 330, 300, 70, (80, 90, 255), 0.13, 0.25)
img += blob(420, 1080, 420, 120, (140, 90, 255), 0.16, -0.12)
img += blob(360, 640, 300, 300, (70, 120, 255), 0.10)           # halo behind the planet
# texture the nebula with noise
n = rng.random((H // 8, W // 8)).astype(np.float32)
n = np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC).filter(ImageFilter.GaussianBlur(18))).astype(np.float32) / 255
img *= (0.75 + 0.5 * n[..., None])
# stars
star = Image.new("L", (W, H)); d = ImageDraw.Draw(star)
for _ in range(1400):
    x, yv = rng.random() * W, rng.random() * H
    b = rng.random() ** 3
    r = 0.4 + b * 1.3
    d.ellipse((x - r, yv - r, x + r, yv + r), fill=int(60 + 195 * b))
st = np.asarray(star.filter(ImageFilter.GaussianBlur(0.6))).astype(np.float32) / 255
tint = np.where(rng.random((H, W, 1)) > 0.7, np.array([0.8, 0.88, 1.0]), np.array([1.0, 0.97, 0.92]))
img += st[..., None] * tint
# a few bright stars with soft glow
glow = Image.new("L", (W, H)); gd = ImageDraw.Draw(glow)
for x, yv in [(90, 150), (640, 90), (600, 300), (60, 470), (660, 1180), (40, 1050)]:
    gd.ellipse((x - 3, yv - 3, x + 3, yv + 3), fill=255)
g = (np.asarray(glow.filter(ImageFilter.GaussianBlur(2.2))).astype(np.float32) / 255 * 1.4 + np.asarray(glow.filter(ImageFilter.GaussianBlur(9))).astype(np.float32) / 255 * 0.35)
img += g[..., None] * np.array([0.85, 0.9, 1.0])
Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save("plate.png")
# bottom shade for UI legibility (applied over planet + plate when compositing)
yy = np.linspace(0, 1, H)
a = np.clip((yy - 0.6) / 0.22, 0, 1) ** 1.3 * 0.82
shade = np.zeros((H, W, 4), np.uint8); shade[..., :3] = (5, 5, 14); shade[..., 3] = (a[:, None] * 255).astype(np.uint8)
Image.fromarray(shade, "RGBA").save("shade.png")
