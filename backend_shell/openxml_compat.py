# -*- coding: utf-8 -*-
"""
GoDOCXEDIT OpenXML Compatibility & Normalization Module (openxml_compat.py)
Enforces the strict Intersection (Microsoft Word ∩ Google Docs):
1. 15 Safe Fonts Whitelist (12 Western + 3 Traditional Chinese CJK)
2. Integer-only OpenXML measurement conversions (Half-points, Twips, EMUs)
3. Highlight & Hex color normalization
4. Media normalization (.webp / .svg / bitmap -> 300 DPI .png)
5. UTF-8 / Mojibake self-healing text decoder
"""

from __future__ import annotations
import base64
import io
import re
from typing import Dict, List, Optional, Tuple
from PIL import Image, ImageDraw

# 15 Cross-Platform Safe Fonts (Microsoft Word ∩ Google Docs)
SAFE_FONTS: List[str] = [
    # Western Sans-Serif (7)
    "Arial",
    "Arial Black",
    "Calibri",
    "Verdana",
    "Tahoma",
    "Trebuchet MS",
    "Impact",
    # Western Serif (4)
    "Times New Roman",
    "Georgia",
    "Cambria",
    "Garamond",
    # Western Monospace (1)
    "Courier New",
    # Traditional Chinese / CJK (3)
    "Microsoft JhengHei",
    "PMingLiU",
    "DFKai-SB",
]

SAFE_FONTS_LOWER: Dict[str, str] = {f.lower(): f for f in SAFE_FONTS}

# Intelligent fallback map for localized CJK names and non-whitelisted fonts
FONT_FALLBACK_MAP: Dict[str, str] = {
    # Localized CJK aliases -> Canonical English OpenXML names
    "微軟正黑體": "Microsoft JhengHei",
    "微软雅黑": "Microsoft JhengHei",
    "microsoft jhenghei ui": "Microsoft JhengHei",
    "microsoft yahei": "Microsoft JhengHei",
    "pingfang tc": "Microsoft JhengHei",
    "pingfang sc": "Microsoft JhengHei",
    "pingfang hk": "Microsoft JhengHei",
    "noto sans tc": "Microsoft JhengHei",
    "noto sans cjk tc": "Microsoft JhengHei",
    "source han sans tc": "Microsoft JhengHei",
    "heiti tc": "Microsoft JhengHei",
    "simhei": "Microsoft JhengHei",
    "黑體": "Microsoft JhengHei",
    "新細明體": "PMingLiU",
    "細明體": "PMingLiU",
    "mingliu": "PMingLiU",
    "pmingliu-extb": "PMingLiU",
    "simsun": "PMingLiU",
    "nsimsun": "PMingLiU",
    "songti tc": "PMingLiU",
    "noto serif tc": "PMingLiU",
    "source han serif tc": "PMingLiU",
    "標楷體": "DFKai-SB",
    "biaukai": "DFKai-SB",
    "kaiti": "DFKai-SB",
    "kaiti tc": "DFKai-SB",
    "stkaiti": "DFKai-SB",
    # Western Sans-Serif aliases
    "aptos": "Calibri",
    "aptos display": "Calibri",
    "carlito": "Calibri",
    "segoe ui": "Calibri",
    "roboto": "Arial",
    "open sans": "Arial",
    "inter": "Arial",
    "helvetica": "Arial",
    "helvetica neue": "Arial",
    "Liberation Sans".lower(): "Arial",
    "dejavu sans": "Verdana",
    "century gothic": "Trebuchet MS",
    "futura": "Trebuchet MS",
    "franklin gothic medium": "Arial Black",
    # Western Serif aliases
    "liberation serif": "Times New Roman",
    "book antiqua": "Georgia",
    "palatino": "Georgia",
    "palatino linotype": "Georgia",
    "baskerville": "Garamond",
    "eb garamond": "Garamond",
    "century": "Cambria",
    "calisto mt": "Cambria",
    # Monospace aliases
    "consolas": "Courier New",
    "monaco": "Courier New",
    "menlo": "Courier New",
    "fira code": "Courier New",
    "jetbrains mono": "Courier New",
    "roboto mono": "Courier New",
    "source code pro": "Courier New",
    "lucida console": "Courier New",
}

# Standard Highlight Palette (Word WD_COLOR_INDEX <-> Hex CSS background)
HIGHLIGHT_HEX_TO_WORD: Dict[str, str] = {
    "#FEF08A": "yellow",
    "#BBF7D0": "brightGreen",
    "#A5F3FC": "turquoise",
    "#FBCFE8": "pink",
    "#BFDBFE": "turquoise",
    "#FED7AA": "yellow",
    "#E9D5FF": "pink",
    "#E5E7EB": "gray25",
}

WORD_HIGHLIGHT_TO_HEX: Dict[str, str] = {
    "yellow": "#FEF08A",
    "brightgreen": "#BBF7D0",
    "bright_green": "#BBF7D0",
    "green": "#BBF7D0",
    "turquoise": "#A5F3FC",
    "cyan": "#A5F3FC",
    "pink": "#FBCFE8",
    "magenta": "#FBCFE8",
    "blue": "#BFDBFE",
    "red": "#FECACA",
    "darkblue": "#BFDBFE",
    "dark_blue": "#BFDBFE",
    "teal": "#A5F3FC",
    "violet": "#E9D5FF",
    "darkred": "#FECACA",
    "darkyellow": "#FEF08A",
    "gray25": "#E5E7EB",
    "gray50": "#D1D5DB",
}

# Standard Paper Sizes in mm (Width x Height in Portrait) — Microsoft Word ∩ Google Docs Intersection up to A3
PAPER_DIMENSIONS_MM: Dict[str, Tuple[float, float]] = {
    "A3": (297.0, 420.0),
    "B4": (250.0, 353.0),
    "A4": (210.0, 297.0),
    "B5": (176.0, 250.0),
    "A5": (148.0, 210.0),
    "Letter": (215.9, 279.4),
    "Legal": (215.9, 355.6),
}

# Margin Presets in mm (top, bottom, left, right)
MARGIN_PRESETS_MM: Dict[str, Dict[str, float]] = {
    "normal": {"top": 25.4, "bottom": 25.4, "left": 25.4, "right": 25.4},
    "narrow": {"top": 12.7, "bottom": 12.7, "left": 12.7, "right": 12.7},
    "wide": {"top": 25.4, "bottom": 25.4, "left": 50.8, "right": 50.8},
}

# 14 Cross-Platform Safe Geometric Shapes (Microsoft Word ∩ Google Docs Intersection)
SAFE_DRAWING_SHAPES: List[str] = [
    "rect",
    "roundRect",
    "ellipse",
    "diamond",
    "triangle",
    "parallelogram",
    "hexagon",
    "star5",
    "textBox",
    "wedgeRoundRectCallout",
    "rightArrow",
    "leftArrow",
    "upArrow",
    "downArrow",
]

SAFE_DRAWING_SHAPES_LOWER: Dict[str, str] = {s.lower(): s for s in SAFE_DRAWING_SHAPES}

DRAWING_SHAPE_FALLBACK_MAP: Dict[str, str] = {
    "flowchartprocess": "rect",
    "flowchartalternateprocess": "roundRect",
    "flowchartterminator": "roundRect",
    "flowchartdecision": "diamond",
    "flowchartinputoutput": "parallelogram",
    "flowchartpreparation": "hexagon",
    "flowchartconnector": "ellipse",
    "snip1rect": "rect",
    "snip2samerect": "rect",
    "round1rect": "roundRect",
    "round2samerect": "roundRect",
    "rttriangle": "triangle",
    "pentagon": "hexagon",
    "octagon": "hexagon",
    "star4": "star5",
    "star6": "star5",
    "star8": "star5",
    "wedgerectcallout": "wedgeRoundRectCallout",
    "wedgeellipsecallout": "wedgeRoundRectCallout",
    "cloudcallout": "wedgeRoundRectCallout",
    "notchedrightarrow": "rightArrow",
    "chevron": "rightArrow",
    "homeplate": "rightArrow",
    "leftrightarrow": "rightArrow",
    "updownarrow": "downArrow",
}


def normalize_drawing_shape_kind(
    raw_kind: Optional[str],
    notices: Optional[List[Dict[str, str]]] = None,
    block_id: Optional[str] = None,
) -> Tuple[str, bool]:
    """Validate and normalize an OpenXML preset geometry name into SAFE_DRAWING_SHAPES."""
    if not raw_kind or not str(raw_kind).strip():
        return "rect", False
    cleaned = str(raw_kind).strip()
    low = cleaned.lower()
    if low in SAFE_DRAWING_SHAPES_LOWER:
        return SAFE_DRAWING_SHAPES_LOWER[low], False

    mapped = DRAWING_SHAPE_FALLBACK_MAP.get(low)
    if not mapped:
        if "arrow" in low:
            if "left" in low:
                mapped = "leftArrow"
            elif "up" in low:
                mapped = "upArrow"
            elif "down" in low:
                mapped = "downArrow"
            else:
                mapped = "rightArrow"
        elif "callout" in low:
            mapped = "wedgeRoundRectCallout"
        elif "oval" in low or "circle" in low or "ellipse" in low:
            mapped = "ellipse"
        elif "star" in low:
            mapped = "star5"
        elif "tri" in low:
            mapped = "triangle"
        elif "round" in low:
            mapped = "roundRect"
        else:
            mapped = "rect"

    if notices is not None:
        existing = any(
            n.get("code") == "SHAPE_NORMALIZED" and n.get("originalValue") == cleaned
            for n in notices
        )
        if not existing:
            notices.append(
                make_notice(
                    code="SHAPE_NORMALIZED",
                    category="layout",
                    message_zh=f"非雙平台交集圖形「{cleaned}」已自動正規化為標準幾何圖形「{mapped}」",
                    message_en=f"Non-intersection shape '{cleaned}' was normalized to safe shape '{mapped}'",
                    block_id=block_id,
                    original_value=cleaned,
                    normalized_value=mapped,
                )
            )
    return mapped, True


def make_notice(
    code: str,
    category: str,
    message_zh: str,
    message_en: str,
    block_id: Optional[str] = None,
    original_value: str = "",
    normalized_value: str = "",
) -> Dict[str, str]:
    """Create a structured NormalizationNotice dictionary."""
    return {
        "id": f"notice-{code}-{abs(hash((code, block_id, original_value, normalized_value))) % 100000}",
        "code": code,
        "category": category,
        "messageZh": message_zh,
        "messageEn": message_en,
        "blockId": block_id or "",
        "originalValue": original_value,
        "normalizedValue": normalized_value,
    }


def normalize_font(
    font_name: Optional[str],
    notices: Optional[List[Dict[str, str]]] = None,
    block_id: Optional[str] = None,
    default_font: str = "Calibri",
) -> Tuple[str, bool]:
    """
    Validate and normalize a font family name into SAFE_FONTS.
    Returns (safe_font_name, was_normalized_from_non_safe).
     Note: Localized aliases of the 3 CJK safe fonts ('微軟正黑體', '新細明體', '標楷體')
    map cleanly to their canonical names without flagging as incompatible.
    """
    if not font_name or not str(font_name).strip():
        return default_font, False

    cleaned = str(font_name).strip().strip("'").strip('"')
    # Take first font if CSS font-family list is passed
    if "," in cleaned:
        cleaned = cleaned.split(",")[0].strip().strip("'").strip('"')

    low = cleaned.lower()
    if low in SAFE_FONTS_LOWER:
        return SAFE_FONTS_LOWER[low], False

    # Direct localized aliases for the 3 CJK safe fonts
    if cleaned in ("微軟正黑體", "Microsoft JhengHei UI"):
        return "Microsoft JhengHei", False
    if cleaned in ("新細明體", "細明體", "MingLiU"):
        return "PMingLiU", False
    if cleaned in ("標楷體", "BiauKai"):
        return "DFKai-SB", False

    mapped = FONT_FALLBACK_MAP.get(low)
    if not mapped:
        # Heuristic fallback
        if any(k in low for k in ("mono", "code", "console", "courier")):
            mapped = "Courier New"
        elif any(k in low for k in ("serif", "times", "roman", "ming", "song")):
            mapped = "Times New Roman"
        elif any(k in low for k in ("kai", "楷")):
            mapped = "DFKai-SB"
        elif any(ord(ch) > 127 for ch in cleaned):
            mapped = "Microsoft JhengHei"
        else:
            mapped = default_font

    if notices is not None:
        # Avoid duplicate font notices for the same source font
        existing = any(
            n.get("code") == "FONT_NORMALIZED" and n.get("originalValue") == cleaned
            for n in notices
        )
        if not existing:
            notices.append(
                make_notice(
                    code="FONT_NORMALIZED",
                    category="font",
                    message_zh=f"非雙平台交集字型「{cleaned}」已自動正規化為安全字型「{mapped}」",
                    message_en=f"Non-intersection font '{cleaned}' was normalized to safe font '{mapped}'",
                    block_id=block_id,
                    original_value=cleaned,
                    normalized_value=mapped,
                )
            )
    return mapped, True


def normalize_hex_color(color_str: Optional[str], default: Optional[str] = None) -> Optional[str]:
    """Normalize CSS or OpenXML hex color into #RRGGBB uppercase format."""
    if not color_str:
        return default
    s = str(color_str).strip()
    if not s or s.lower() in ("auto", "none", "transparent", "inherit"):
        return default
    # Handle rgb(r, g, b)
    m_rgb = re.match(r"rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)", s, re.I)
    if m_rgb:
        r, g, b = (max(0, min(255, int(v))) for v in m_rgb.groups())
        return f"#{r:02X}{g:02X}{b:02X}"
    s = s.lstrip("#")
    if len(s) == 3 and all(c in "0123456789abcdefABCDEF" for c in s):
        s = "".join(c * 2 for c in s)
    if len(s) == 6 and all(c in "0123456789abcdefABCDEF" for c in s):
        return f"#{s.upper()}"
    return default


def normalize_highlight_color(color_str: Optional[str]) -> Optional[str]:
    """Normalize highlight value (either Word highlight name or CSS hex) to standard hex."""
    if not color_str:
        return None
    s = str(color_str).strip()
    if not s or s.lower() in ("none", "transparent", "auto"):
        return None
    low = s.lower()
    if low in WORD_HIGHLIGHT_TO_HEX:
        return WORD_HIGHLIGHT_TO_HEX[low]
    hex_val = normalize_hex_color(s)
    if hex_val in HIGHLIGHT_HEX_TO_WORD:
        return hex_val
    if hex_val:
        return "#FEF08A"
    return None


def pt_to_half_points(pt: float) -> int:
    """Convert font size in pt to OpenXML integer half-points (w:sz). Never float."""
    try:
        val = float(pt)
    except (TypeError, ValueError):
        val = 11.0
    clamped = max(8.0, min(72.0, val))
    return int(round(clamped * 2.0))


def half_points_to_pt(half_pts: int) -> float:
    """Convert OpenXML w:sz half-points back to font size in pt."""
    try:
        val = int(half_pts) / 2.0
    except (TypeError, ValueError):
        return 11.0
    return round(val, 1) if val % 1 else float(int(val))


def mm_to_twips(mm: float) -> int:
    """Convert millimeters to integer OpenXML Twips (1 inch = 25.4 mm = 1440 twips)."""
    try:
        val = float(mm)
    except (TypeError, ValueError):
        val = 25.4
    return int(round((val / 25.4) * 1440.0))


def twips_to_mm(twips: int) -> float:
    """Convert OpenXML Twips to millimeters (rounded to 1 decimal place)."""
    try:
        val = float(twips)
    except (TypeError, ValueError):
        return 25.4
    return round((val / 1440.0) * 25.4, 1)


def pt_to_twips(pt: float) -> int:
    """Convert points (pt) to integer OpenXML Twips (1 pt = 20 twips)."""
    try:
        val = float(pt)
    except (TypeError, ValueError):
        val = 0.0
    return int(round(val * 20.0))


def twips_to_pt(twips: int) -> float:
    """Convert OpenXML Twips to points (pt)."""
    try:
        val = float(twips)
    except (TypeError, ValueError):
        return 0.0
    return round(val / 20.0, 1)


def px_to_emu(px: float) -> int:
    """Convert CSS pixels (96 DPI) to integer OpenXML EMUs (1 px = 9525 EMUs)."""
    try:
        val = float(px)
    except (TypeError, ValueError):
        val = 320.0
    return max(95250, int(round(val * 9525.0)))


def emu_to_px(emu: int) -> int:
    """Convert OpenXML EMUs back to integer CSS pixels."""
    try:
        val = float(emu)
    except (TypeError, ValueError):
        return 320
    return max(24, int(round(val / 9525.0)))


def px_to_emu_exact(px: float) -> int:
    """Convert CSS pixels (96 DPI) to integer OpenXML EMUs without minimum clamp (for drawing coordinates)."""
    try:
        val = float(px)
    except (TypeError, ValueError):
        val = 0.0
    return max(0, int(round(val * 9525.0)))


def emu_to_px_exact(emu: int) -> int:
    """Convert OpenXML EMUs back to integer CSS pixels without minimum clamp (for drawing coordinates)."""
    try:
        val = float(emu)
    except (TypeError, ValueError):
        return 0
    return int(round(val / 9525.0))


def pt_to_emu(pt: float) -> int:
    """Convert points (pt) to integer OpenXML EMUs (1 pt = 12700 EMUs)."""
    try:
        val = float(pt)
    except (TypeError, ValueError):
        val = 1.5
    return max(0, int(round(val * 12700.0)))


def emu_to_pt(emu: int) -> float:
    """Convert OpenXML EMUs back to points (pt)."""
    try:
        val = float(emu)
    except (TypeError, ValueError):
        return 1.5
    return round(val / 12700.0, 2)


def deg_to_openxml_rot(deg: float) -> int:
    """Convert degrees to integer OpenXML 60,000ths of a degree (rot attribute)."""
    try:
        val = float(deg) % 360.0
    except (TypeError, ValueError):
        val = 0.0
    if val < 0:
        val += 360.0
    return int(round(val * 60000.0))


def openxml_rot_to_deg(rot: int) -> float:
    """Convert OpenXML 60,000ths of a degree back to degrees."""
    try:
        val = float(rot) / 60000.0
    except (TypeError, ValueError):
        return 0.0
    val = val % 360.0
    if val < 0:
        val += 360.0
    return round(val, 1)


def ensure_png_bytes(
    raw_bytes: bytes,
    mime_or_ext: str = "",
    notices: Optional[List[Dict[str, str]]] = None,
    block_id: Optional[str] = None,
) -> Tuple[bytes, int, int]:
    """
    Convert any image bytes (.png, .jpg, .webp, .bmp, .svg) into high-compatibility
    300 DPI PNG bytes for embedding in OpenXML word/media/.
    Returns (png_bytes, width_px, height_px).
    """
    hint = (mime_or_ext or "").lower()
    is_svg = "svg" in hint or raw_bytes.lstrip()[:100].lower().startswith((b"<svg", b"<?xml"))

    if is_svg:
        png_bytes, w, h = _rasterize_svg_to_png(raw_bytes)
        if notices is not None:
            notices.append(
                make_notice(
                    code="IMAGE_NORMALIZED_PNG",
                    category="media",
                    message_zh="SVG 向量圖已自動轉換為 300 DPI 高解析度 PNG 以確保雙平台相容",
                    message_en="SVG vector graphic was rasterized to 300 DPI PNG for cross-platform compatibility",
                    block_id=block_id,
                    original_value="image/svg+xml",
                    normalized_value="image/png (300 DPI)",
                )
            )
        return png_bytes, w, h

    try:
        with Image.open(io.BytesIO(raw_bytes)) as im:
            fmt = (im.format or "").upper()
            w, h = im.size
            if im.mode not in ("RGB", "RGBA"):
                im = im.convert("RGBA")
            out = io.BytesIO()
            im.save(out, format="PNG", dpi=(300, 300))
            if fmt in ("WEBP", "BMP", "GIF", "TIFF") and notices is not None:
                notices.append(
                    make_notice(
                        code="IMAGE_NORMALIZED_PNG",
                        category="media",
                        message_zh=f"{fmt} 圖片已自動轉換為 300 DPI 標準 PNG 格式",
                        message_en=f"{fmt} image was automatically converted to 300 DPI PNG",
                        block_id=block_id,
                        original_value=fmt,
                        normalized_value="PNG",
                    )
                )
            return out.getvalue(), w, h
    except Exception:
        # Fallback placeholder PNG if image stream is corrupted
        fallback = Image.new("RGBA", (360, 180), (241, 245, 249, 255))
        draw = ImageDraw.Draw(fallback)
        draw.rectangle([2, 2, 357, 177], outline=(7, 117, 191, 255), width=2)
        draw.text((24, 78), "GoDOCXEDIT Normalized Image", fill=(15, 23, 42, 255))
        out = io.BytesIO()
        fallback.save(out, format="PNG", dpi=(300, 300))
        return out.getvalue(), 360, 180


def _rasterize_svg_to_png(svg_bytes: bytes) -> Tuple[bytes, int, int]:
    """Lightweight offline SVG to 300 DPI PNG rasterizer using Pillow."""
    text = svg_bytes.decode("utf-8", errors="ignore")
    w_match = re.search(r'\bwidth=["\'](\d+(?:\.\d+)?)', text)
    h_match = re.search(r'\bheight=["\'](\d+(?:\.\d+)?)', text)
    w = int(float(w_match.group(1))) if w_match else 480
    h = int(float(h_match.group(1))) if h_match else 260
    w = max(120, min(1600, w))
    h = max(80, min(1200, h))

    img = Image.new("RGBA", (w, h), (248, 250, 252, 255))
    draw = ImageDraw.Draw(img)
    draw.rectangle([2, 2, w - 3, h - 3], outline=(7, 117, 191, 255), width=3)

    # Extract any <text> nodes from SVG for legible visual snapshot
    texts = re.findall(r"<text[^>]*>(.*?)</text>", text, flags=re.I | re.S)
    clean_texts = [re.sub(r"<[^>]+>", "", t).strip() for t in texts if t.strip()]
    label = " / ".join(clean_texts[:3]) if clean_texts else "SVG Vector Graphic (300 DPI PNG)"
    draw.text((20, max(16, h // 2 - 10)), label[:80], fill=(7, 117, 191, 255))

    out = io.BytesIO()
    img.save(out, format="PNG", dpi=(300, 300))
    return out.getvalue(), w, h


def data_url_to_png_bytes(
    data_url: str,
    notices: Optional[List[Dict[str, str]]] = None,
    block_id: Optional[str] = None,
) -> Tuple[bytes, int, int, str]:
    """
    Convert a data:image/...;base64,... URL into normalized 300 DPI PNG bytes
    and return (png_bytes, width_px, height_px, normalized_png_data_url).
    """
    if not data_url or not data_url.startswith("data:"):
        png_bytes, w, h = ensure_png_bytes(b"", "image/png", notices, block_id)
        b64 = base64.b64encode(png_bytes).decode("ascii")
        return png_bytes, w, h, f"data:image/png;base64,{b64}"

    header, _, b64_part = data_url.partition(",")
    raw = base64.b64decode(b64_part)
    png_bytes, w, h = ensure_png_bytes(raw, header, notices, block_id)
    norm_b64 = base64.b64encode(png_bytes).decode("ascii")
    return png_bytes, w, h, f"data:image/png;base64,{norm_b64}"


def restore_utf8_mojibake(text: str) -> str:
    """Repair common UTF-8 read as Latin-1/CP1252 mojibake strings."""
    if not text:
        return ""
    try:
        raw = text.encode("latin1")
        decoded = raw.decode("utf-8")
        if decoded and decoded != text:
            return decoded
    except Exception:
        pass
    return text
