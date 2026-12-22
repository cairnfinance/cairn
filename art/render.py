"""Renders the pictures of the site on the graphics card. art/build.sh has the commands for the finished ones.

    python art/render.py creatures/xlm.glsl --out public/art/xlm --layers 1 2 --size 900x1260 --spp 400
    python art/render.py creatures/xlm.glsl --out some/preview --png          (quick look at the whole picture)

Layers: 0 the whole picture, 1 the creature alone with a see-through background, 2 the scene alone with its shadow.
Setup: python -m venv --system-site-packages art/.venv, then art/.venv/Scripts/pip install moderngl numpy. Needs ffmpeg.
"""
import argparse
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

# On laptops with two graphics chips this asks Windows for the NVIDIA one. It must be set before OpenGL loads.
if "SHIM_MCCOMPAT" not in os.environ:
    os.environ["SHIM_MCCOMPAT"] = "0x800000001"
    sys.exit(subprocess.run([sys.executable, *sys.argv]).returncode)

import moderngl  # noqa: E402
import numpy as np  # noqa: E402

HERE = Path(__file__).parent
VERTEX = "#version 430 core\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}"
NAMES = {0: "", 1: "-creature", 2: "-scene"}


def program(gl, source):
    source = "#version 430 core\n" + source
    try:
        return gl.program(vertex_shader=VERTEX, fragment_shader=source)
    except moderngl.Error as e:
        lines = source.split("\n")
        spots = dict.fromkeys(int(n) for n in re.findall(r"\b0\((\d+)\)", str(e)))
        sys.exit(str(e)[:1800] + "\n" + "\n".join(f"{n}: {lines[n - 1]}" for n in list(spots)[:8]))


def put(prog, **values):
    for name, value in values.items():
        if name in prog:
            prog[name].value = value


def take_turn():
    """At most three renders at once, however many people start one, so the computer stays usable."""
    import msvcrt  # shortcut: Windows only, use fcntl.flock when someone renders on another system
    while True:
        for n in range(3):
            f = open(Path(tempfile.gettempdir()) / f"cairn-art-{n}.lock", "w")
            try:
                msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
                return f
            except OSError:
                f.close()
        time.sleep(1)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("source")
    a.add_argument("--out", required=True)
    a.add_argument("--layers", type=int, nargs="+", default=[0])
    a.add_argument("--size", default="500x700")
    a.add_argument("--spp", type=int, default=64)
    a.add_argument("--bloom", type=float, default=0.55)
    a.add_argument("--exposure", type=float, default=1.0)
    a.add_argument("--quality", type=int, default=90)
    a.add_argument("--define", nargs="*", default=[], help="NAME=VALUE pairs placed before the creature file")
    a.add_argument("--png", action="store_true")
    a.add_argument("--trim", action="store_true", help="cut the picture to the shape itself")
    o = a.parse_args()
    w, h = map(int, o.size.split("x"))
    turn = take_turn()  # noqa: F841 - held until this script ends
    gl = moderngl.create_standalone_context(require=430)
    defines = "".join("#define " + d.replace("=", " ", 1) + "\n" for d in o.define)
    read = lambda name: (HERE / name).read_text(encoding="utf8")
    started = time.time()
    trace = program(gl, defines + read("lib.glsl") + "\n" + read(o.source) + "\n" + read("tracer.glsl"))
    finish = program(gl, read("develop.glsl"))
    print(f"{o.source}: {gl.info['GL_RENDERER']}, shaders ready in {time.time() - started:.1f}s", flush=True)
    empty = gl.vertex_array(trace, [])
    last = gl.vertex_array(finish, [])
    for layer in o.layers:
        started = time.time()
        pair = [gl.texture((w, h), 4, dtype="f4") for _ in range(2)]
        frames = [gl.framebuffer([t]) for t in pair]
        put(trace, uRes=(w, h), uLayer=layer, uPrev=0)
        for i in range(o.spp):
            frames[(i + 1) % 2].use()
            pair[i % 2].use(0)
            put(trace, uFrame=i)
            empty.render(moderngl.TRIANGLES, vertices=3)
            gl.finish()  # wait for every pass, or Windows resets a busy graphics card
        image = gl.texture((w, h), 4, dtype="f1")
        target = gl.framebuffer([image])
        target.use()
        pair[o.spp % 2].use(0)
        put(finish, uSum=0, uN=float(o.spp), uRes=(w, h), uLayer=layer, uBloom=o.bloom, uExposure=o.exposure)
        last.render(moderngl.TRIANGLES, vertices=3)
        pixels = np.frombuffer(image.read(), np.uint8).reshape(h, w, 4)[::-1]
        if o.trim:
            rows, cols = np.where(pixels[..., 3] > 100)
            pixels = pixels[rows.min():rows.max() + 1, cols.min():cols.max() + 1]
        path = Path(o.out + NAMES[layer] + (".png" if o.png else ".webp"))
        path.parent.mkdir(parents=True, exist_ok=True)
        codec = [] if o.png else ["-c:v", "libwebp", "-quality", str(o.quality), "-compression_level", "6"]
        shape = ["-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{pixels.shape[1]}x{pixels.shape[0]}", "-i", "-"]
        flat = [] if layer == 1 else ["-pix_fmt", "rgb24" if o.png else "yuv420p"]
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *shape, *codec, *flat, str(path)], input=pixels.tobytes(), check=True)
        for thing in (*frames, *pair, target, image):
            thing.release()
        print(f"  {path.name}: {o.spp} passes in {time.time() - started:.1f}s, {path.stat().st_size // 1024} KB", flush=True)


main()
