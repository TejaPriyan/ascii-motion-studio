"""Generates test media: stills in four formats, three video containers, and broken files.

Usage: python3 -I tests/make-fixtures.py <output dir>
Requires Pillow, numpy and ffmpeg.
"""
import pathlib
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw

out = pathlib.Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)


def portrait(width=900, height=1200):
    y, x = np.mgrid[0:height, 0:width].astype(np.float32)
    rgb = np.zeros((height, width, 3), np.float32)
    rgb[...] = (6, 8, 14)
    glow = np.clip(1 - np.hypot(x - width * 0.2, y - height * 0.2) / width, 0, 1)
    rgb += glow[..., None] * np.array([60, 30, 120])
    image = Image.fromarray(rgb.clip(0, 255).astype(np.uint8))
    d = ImageDraw.Draw(image)
    d.ellipse([width * 0.12, height * 0.76, width * 0.88, height * 1.12], fill=(30, 170, 200))
    d.rectangle([width * 0.42, height * 0.6, width * 0.58, height * 0.8], fill=(150, 80, 70))
    d.ellipse([width * 0.23, height * 0.14, width * 0.77, height * 0.7], fill=(214, 130, 96))
    d.ellipse([width * 0.3, height * 0.2, width * 0.58, height * 0.48], fill=(244, 180, 140))
    for cx in (0.39, 0.61):
        d.ellipse([width * (cx - 0.055), height * 0.36, width * (cx + 0.055), height * 0.39], fill=(20, 12, 16))
    d.arc([width * 0.39, height * 0.45, width * 0.61, height * 0.56], 20, 160, fill=(150, 30, 60), width=18)
    d.pieslice([width * 0.2, height * 0.08, width * 0.8, height * 0.45], 180, 360, fill=(60, 24, 40))
    return image


still = portrait()
still.save(out / "portrait.png")
still.save(out / "portrait.jpg", quality=92)
still.save(out / "portrait.webp", quality=90)
still.save(out / "portrait.bmp")
alpha = still.convert("RGBA")
alpha.putalpha(Image.fromarray((np.hypot(*np.mgrid[-600:600, -450:450].astype(np.float32)) < 520).astype(np.uint8) * 255))
alpha.save(out / "cutout.png")
portrait(3600, 4800).save(out / "huge.jpg", quality=85)

# Video: the white bar's left edge sits at 20 + frame * 10, so any exported
# frame reveals which source frame it came from.
W, H, FPS, FRAMES = 640, 360, 30, 60


def video_frame(i):
    img = Image.new("RGB", (W, H), (8, 10, 18))
    d = ImageDraw.Draw(img)
    for k, color in enumerate([(230, 50, 70), (60, 200, 110), (60, 110, 240)]):
        d.rectangle([30 + k * 90, 30, 100 + k * 90, 100], fill=color)
    cx = 320 + int(180 * np.sin(i / FRAMES * 2 * np.pi))
    d.ellipse([cx - 70, 110, cx + 70, 250], fill=(240, 190, 80))
    d.rectangle([20 + i * 10, 270, 36 + i * 10, 350], fill=(255, 255, 255))
    return img


raw = b"".join(video_frame(i).tobytes() for i in range(FRAMES))


def encode(name, *args, audio=True):
    command = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
               "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-"]
    if audio:
        command += ["-f", "lavfi", "-i", f"sine=frequency=440:sample_rate=48000:duration={FRAMES / FPS}"]
    command += [*args, str(out / name)]
    subprocess.run(command, input=raw, check=True)


h264 = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-g", "15", "-crf", "18"]
encode("clip.mp4", *h264, "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart")
encode("clip.mov", *h264, "-c:a", "aac", "-b:a", "128k")
encode("clip.webm", "-c:v", "libvpx-vp9", "-b:v", "1M", "-g", "30", "-c:a", "libopus", "-b:a", "96k")
encode("silent.mp4", *h264, audio=False)
encode("mpeg4.mp4", "-c:v", "mpeg4", audio=False)  # a codec browsers can't decode

rng = np.random.default_rng(7)
(out / "corrupt.mp4").write_bytes(rng.integers(0, 256, 40000, dtype=np.uint8).tobytes())
(out / "corrupt.png").write_bytes(b"\x89PNG\r\n\x1a\n" + rng.integers(0, 256, 5000, dtype=np.uint8).tobytes())
(out / "notes.pdf").write_bytes(b"%PDF-1.4\n%%EOF\n")
(out / "empty.jpg").write_bytes(b"")
print("fixtures:", ", ".join(sorted(p.name for p in out.iterdir())))
