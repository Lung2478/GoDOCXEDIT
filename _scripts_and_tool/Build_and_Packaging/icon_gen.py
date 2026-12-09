# -*- coding: utf-8 -*-
"""
Generates the GoDOCXEDIT brand icon (icon.ico and icon.png)
featuring the "DX" logo centered inside a simple framed box
with the primary Antigravity Highlight Blue (#0775BF) background,
matching GoMDEDIT (gomdedit.ico) 1:1.
"""

from __future__ import annotations
import os
from PIL import Image, ImageDraw, ImageFont


def generate_icons(output_dir: str) -> str:
    os.makedirs(output_dir, exist_ok=True)
    # Render at 4x supersampled resolution (1024x1024) for crisp anti-aliased edges
    scale = 4
    size = 256 * scale
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Simple framed box with primary Antigravity Highlight Blue background (#0775BF)
    # and clean dark architectural border (#27272a), matching GoMDEDIT's ME icon
    pad = 12 * scale
    border_width = 6 * scale
    draw.rounded_rectangle(
        [pad, pad, size - pad, size - pad],
        radius=44 * scale,
        fill=(7, 117, 191, 255),
        outline=(39, 39, 42, 255),
        width=border_width,
    )

    # Clean sans-serif font for "DX" logo (matching GoMDEDIT "ME")
    font_dx = None
    for font_name in ["segoeui.ttf", "arial.ttf", "calibri.ttf", "segoeuib.ttf"]:
        try:
            font_dx = ImageFont.truetype(font_name, 122 * scale)
            break
        except Exception:
            continue

    if font_dx:
        bbox = draw.textbbox((0, 0), "DX", font=font_dx)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]
        tx = (size - tw) // 2 - bbox[0]
        ty = (size - th) // 2 - bbox[1]
        draw.text((tx, ty), "DX", fill=(255, 255, 255, 255), font=font_dx)
    else:
        draw.text((64 * scale, 88 * scale), "DX", fill=(255, 255, 255, 255))

    resample_filter = getattr(Image, "Resampling", Image).LANCZOS
    final_img = img.resize((256, 256), resample=resample_filter)

    png_path = os.path.join(output_dir, "icon.png")
    ico_path = os.path.join(output_dir, "icon.ico")
    final_img.save(png_path, format="PNG")
    final_img.save(
        ico_path,
        format="ICO",
        sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)],
    )

    # Also save godocxedit.ico / godocxedit.png in backend_shell/ for family consistency
    backend_dir = os.path.dirname(output_dir.rstrip("\\/"))
    if os.path.basename(backend_dir) == "backend_shell":
        final_img.save(os.path.join(backend_dir, "godocxedit.png"), format="PNG")
        final_img.save(
            os.path.join(backend_dir, "godocxedit.ico"),
            format="ICO",
            sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)],
        )

    print(f"[OK] Generated brand icons: {png_path} & {ico_path}")
    return ico_path


if __name__ == "__main__":
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    assets_dir = os.path.join(root, "backend_shell", "assets")
    generate_icons(assets_dir)
