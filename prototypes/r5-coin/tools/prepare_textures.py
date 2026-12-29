"""Bake the measured PNGs to a common 1024 px square without modifying the sources."""

from math import cos, radians, sin
from pathlib import Path

import numpy as np
from PIL import Image, PngImagePlugin
from scipy.ndimage import distance_transform_edt

PROTOTYPE = Path(__file__).resolve().parents[1]
SOURCE = PROTOTYPE.parents[1] / "images"
OUTPUT = PROTOTYPE / "textures"

# Coordinates in each source, with the origin at the top left. The centers
# balance the silhouette and bore centers. Angles align the bore's near straight edges.
ALIGNMENT = {
    "front": ((1025, 1003), -2.0, 1019),
    "back": ((1019, 1017), -2.1, 1019),
}


def prepare(side, center, angle_degrees, radius):
    image = Image.open(SOURCE / f"coin-{side}.png").convert("RGBA")
    rgba = np.asarray(image)
    # Pad the texture under both alpha contours to keep black/transparent pixels
    # out of filtered mip levels. The mesh creates the silhouette and opening.
    nearest = distance_transform_edt(
        rgba[:, :, 3] < 252, return_distances=False, return_indices=True
    )
    color = Image.fromarray(rgba[nearest[0], nearest[1], :3])
    working_size = 2048
    scale = 2 * radius / working_size
    angle = radians(angle_degrees)
    a, b = scale * cos(angle), -scale * sin(angle)
    c, d = -b, a
    half = working_size / 2
    affine = (a, b, center[0] - half * (a + b), c, d, center[1] - half * (c + d))
    # Edge replication protects the small area outside the original image bounds.
    extended = np.pad(np.asarray(color), ((96, 96), (96, 96), (0, 0)), mode="edge")
    padded = Image.fromarray(extended)
    affine = (affine[0], affine[1], affine[2] + 96, affine[3], affine[4], affine[5] + 96)
    square = padded.transform(
        (working_size, working_size), Image.Transform.AFFINE, affine, Image.Resampling.BICUBIC
    )
    png_info = PngImagePlugin.PngInfo()
    png_info.add(b"sRGB", b"\x00")
    square.resize((1024, 1024), Image.Resampling.LANCZOS).save(
        OUTPUT / f"coin-{side}.png", optimize=True, pnginfo=png_info
    )


if __name__ == "__main__":
    OUTPUT.mkdir(exist_ok=True)
    for name, calibration in ALIGNMENT.items():
        prepare(name, *calibration)
