"""Makes the GIF and its still picture from the frames of render.mjs. Needs Python with Pillow.

    python docs/assets/source/encode.py <frames directory> <output directory>

Every frame after the first holds only what has changed, and everything else is transparent. That keeps the file small.
"""

import glob
import sys

from PIL import Image, ImageChops

frames_dir, out = sys.argv[1:3]
COLORS = 127
TRANSPARENT = 127
FRAME_MS = 70
START = 28
STILL = 55  # Both views side by side, before anything is asked.

frames = [Image.open(name).convert("RGB") for name in sorted(glob.glob(f"{frames_dir}/frame-*.png"))]
still = frames[STILL]
# The loop begins with something to see, because some readers show only the first frame.
frames = frames[START:] + frames[:START]
width, height = frames[0].size

# One set of colours for all frames, taken from a few of them, so that nothing flickers.
samples = frames[:: len(frames) // 12]
strip = Image.new("RGB", (width, height * len(samples)))
for index, frame in enumerate(samples):
    strip.paste(frame, (0, index * height))
palette = strip.quantize(COLORS, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)

indexed = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
first = indexed[0].copy()
parts = [first]
for before, now in zip(indexed, indexed[1:]):
    same = ImageChops.difference(before.convert("L"), now.convert("L"))
    changed = ImageChops.difference(before.convert("RGB"), now.convert("RGB")).convert("L")
    mask = ImageChops.lighter(same, changed).point(lambda value: 0 if value else 255)
    part = now.copy()
    part.paste(TRANSPARENT, mask=mask)
    parts.append(part)

first.save(
    f"{out}/same-data-different-worlds.gif",
    save_all=True,
    append_images=parts[1:],
    duration=FRAME_MS,
    loop=0,
    transparency=TRANSPARENT,
    disposal=1,
    optimize=False,
)
still.save(f"{out}/same-data-different-worlds.png", optimize=True)
