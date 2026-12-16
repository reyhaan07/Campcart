# Rotating Earth background

`assets/earth-loop.mp4` (720×1280, 24 fps, 240 frames = exactly one turn, loops seamlessly) and
`assets/earth-poster.jpg` are rendered with Blender (Cycles) from NASA public-domain textures
(Blue Marble surface, Black Marble city lights, land/water and topology maps, as shipped in the
`three-globe` npm package's `example/img`).

```bash
pip install bpy                                  # Blender as a Python module
npm pack three-globe && tar xzf three-globe-*.tgz # textures in package/example/img
python city_lights.py package/example/img/earth-night.jpg /tmp/blend/city-lights.png
TEX=package/example/img/ RES=480 SAMPLES=8 FRAMES=240 python earth.py   # ~8 s/frame on 2 CPU cores
python plate.py                                  # star background + bottom shade (720×1280)
ffmpeg -framerate 24 -i plate.png -framerate 24 -i frames/f_%04d.png -framerate 24 -i shade.png \
  -filter_complex "[0]format=rgba,loop=-1:1,trim=duration=10[bg];[2]format=rgba,loop=-1:1,trim=duration=10[sh];[bg][1]overlay=120:400:shortest=1[e];[e][sh]overlay=0:0:shortest=1,format=yuv420p[v]" \
  -map "[v]" -t 10 -r 24 -c:v libx264 -crf 25 -profile:v main -movflags +faststart -an earth-loop.mp4
```

Scene: tilted planet (23.4°) with bump, shiny oceans, city lights only on the night side, procedural
clouds that turn with it, a camera-only atmosphere glow, and a sun from the right.
