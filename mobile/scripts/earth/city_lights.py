"""Lights-only night map: keeps city lights from NASA Black Marble, drops moonlit deserts (Sahara etc.)."""
import sys
import numpy as np
from PIL import Image, ImageFilter
src, dst = sys.argv[1], sys.argv[2]  # earth-night.jpg -> city-lights.png
im = Image.open(src).convert("L")
L = np.asarray(im).astype(np.float32) / 255
bg = np.asarray(im.filter(ImageFilter.GaussianBlur(10))).astype(np.float32) / 255
lights = np.maximum(np.clip((L - 0.255) / 0.16, 0, 1), np.clip((L - bg - 0.08) / 0.12, 0, 1) * np.clip((L - 0.15) / 0.1, 0, 1))
Image.fromarray((lights * 255).astype(np.uint8)).save(dst)
