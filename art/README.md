# The pictures

Every picture on the site is original and made from code. A small light tracer runs on the graphics card and turns a text file into a picture.

| File | What it makes |
| --- | --- |
| `creatures/<asset>.glsl` | the stone of one asset, and the place behind the cards where it is the biggest share |
| `scenes/geode.glsl` | the stone you crack, in five states |
| `scenes/hill.glsl` | the hill at five hours of the day, wide and tall |
| `scenes/menhir.glsl` | the seven carved stones of the night circle, lit and unlit |
| `ledge.py` | the ledge under the cards you hold |
| `lib.glsl`, `tracer.glsl`, `develop.glsl` | the shared kit: noise and stone shapes, camera and light, glow and colour |
| `render.py` | runs all of it, the options are at the top of the file |
| `build.sh` | renders every finished picture into `public/` |

Setup once: `python -m venv --system-site-packages art/.venv && art/.venv/Scripts/pip install moderngl numpy pillow`. It also needs ffmpeg.

```bash
art/build.sh stones                                                        # one group of pictures, or no name for all of them
art/.venv/Scripts/python art/render.py creatures/xlm.glsl --png --out <scratch>/xlm --layers 2 --size 400x560 --spp 24 --define PLAIN=1
```

A preview takes about ten seconds, nearly all of it building the shader. Put previews in a scratch folder, never in `public/`.

## The look

- **A stone tells you the asset before you read it.** One strong colour story each: two main colours and one accent. The set has to look varied when
  eight of them lie in one stack.
- **No logos in the stones, no flags, no currency signs.** The coin on top is a separate picture in `public/art/coins`.
- **The place is a real scene** with a foreground, a middle and a far distance, at a clear time of day.
- **Quiet where the text goes.** The top 12% of a card holds the name and the lower third holds the numbers, so nothing busy happens there.

The files in `creatures/` were first drawn with a little figure on top of the stone. The cards show only the stone and the place, so the build
passes `PLAIN=1`, which leaves the figure out.

## Good to know before you change one

- Keep `d` honest: if you bend or displace a shape, multiply its distance by about .7, or you will see holes and stripes.
- `glow(colour)` gives off light, and values above about 1.5 bloom. `metal = 1.` is for metal. `glass = 1.` with a `tint` is for clear water or ice.
- Repeat things (grass, stones, flowers) with a grid and `hash33`, never with long loops. Very long shaders take minutes to build.
- Look at the picture at full size and at 150 pixels wide. Is anything floating, clipped, striped, noisy or blown out to white?
