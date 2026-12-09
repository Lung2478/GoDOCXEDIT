# -*- coding: utf-8 -*-
r"""
GoDOCXEDIT Bidirectional Document Engine (docx_engine.py)
Handles lossless round-trip serialization between the canonical DocumentModel AST and:
- .docx (OpenXML WordprocessingML via python-docx + lxml)
- .odt  (OpenDocument Text ZIP/XML)
- .rtf  (Rich Text Format with Unicode \uN escapes)
- .html (Standalone offline HTML5 with print CSS)
- .md   (GitHub-flavored Markdown)
- .txt  (UTF-8 Plain Text)
"""

from __future__ import annotations
import base64
import html as html_lib
import io
import json
import os
import re
import uuid
import zipfile
from typing import Any, Dict, List, Optional, Tuple

import docx
from docx import Document
from docx.enum.section import WD_ORIENT, WD_SECTION
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, nsmap, qn
from docx.shared import Emu, Pt, RGBColor, Twips
from lxml import etree

nsmap["v"] = "urn:schemas-microsoft-com:vml"
nsmap["o"] = "urn:schemas-microsoft-com:office:office"
nsmap["mc"] = "http://schemas.openxmlformats.org/markup-compatibility/2006"
nsmap["wpg"] = "http://schemas.microsoft.com/office/word/2010/wordprocessingGroup"
nsmap["wps"] = "http://schemas.microsoft.com/office/word/2010/wordprocessingShape"
nsmap["wp14"] = "http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing"

from .openxml_compat import (
    MARGIN_PRESETS_MM,
    PAPER_DIMENSIONS_MM,
    SAFE_DRAWING_SHAPES,
    SAFE_FONTS,
    data_url_to_png_bytes,
    deg_to_openxml_rot,
    emu_to_pt,
    emu_to_px,
    emu_to_px_exact,
    ensure_png_bytes,
    half_points_to_pt,
    make_notice,
    mm_to_twips,
    normalize_drawing_shape_kind,
    normalize_font,
    normalize_hex_color,
    normalize_highlight_color,
    openxml_rot_to_deg,
    pt_to_emu,
    pt_to_half_points,
    pt_to_twips,
    px_to_emu,
    px_to_emu_exact,
    restore_utf8_mojibake,
    twips_to_mm,
    twips_to_pt,
)

OXML_NS = {
    "w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "wp": "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing",
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "pic": "http://schemas.openxmlformats.org/drawingml/2006/picture",
    "w14": "http://schemas.microsoft.com/office/word/2010/wordml",
    "v": "urn:schemas-microsoft-com:vml",
    "o": "urn:schemas-microsoft-com:office:office",
    "mc": "http://schemas.openxmlformats.org/markup-compatibility/2006",
    "wpg": "http://schemas.microsoft.com/office/word/2010/wordprocessingGroup",
    "wps": "http://schemas.microsoft.com/office/word/2010/wordprocessingShape",
    "wp14": "http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing",
}


def oxml_xpath(el: Any, expr: str) -> List[Any]:
    """Safe XPath helper across python-docx BaseOxmlElement and standard lxml _Element."""
    try:
        return el.xpath(expr)
    except TypeError:
        return el.xpath(expr, namespaces=OXML_NS)
    except Exception:
        try:
            return etree.ElementBase.xpath(el, expr, namespaces=OXML_NS)
        except Exception:
            return []


def _new_id(prefix: str = "blk") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def default_watermark_config() -> Dict[str, Any]:
    return {
        "type": "none",
        "text": "機密 CONFIDENTIAL",
        "fontFamily": "Microsoft JhengHei",
        "fontSizePt": 54,
        "color": "#94A3B8",
        "opacity": 0.28,
        "layout": "diagonal",
        "imageDataUrl": None,
        "imageScale": 100,
    }


def default_page_setup() -> Dict[str, Any]:
    return {
        "paperSize": "A4",
        "orientation": "portrait",
        "marginPreset": "normal",
        "marginsMm": {"top": 25.4, "bottom": 25.4, "left": 25.4, "right": 25.4},
        "columns": 1,
        "viewMode": "paged",
        "differentFirstPage": False,
        "headerText": "GoDOCXEDIT | Microsoft Word & Google Docs Compatible Document",
        "footerText": "Confidential & Cross-Platform Verified (.docx)",
        "firstPageHeaderText": "",
        "firstPageFooterText": "",
        "showPageNumbers": True,
        "pageNumberAlign": "right",
        "watermark": default_watermark_config(),
    }


def create_empty_document_model(title: str = "Untitled.docx") -> Dict[str, Any]:
    return {
        "id": _new_id("doc"),
        "title": title,
        "pageSetup": default_page_setup(),
        "blocks": [
            {
                "id": _new_id("p"),
                "type": "paragraph",
                "style": "Title",
                "align": "left",
                "lineSpacing": 1.15,
                "spaceBeforePt": 0,
                "spaceAfterPt": 12,
                "leftIndentPt": 0,
                "firstLineIndentPt": 0,
                "listType": "none",
                "checked": False,
                "blockquote": False,
                "runs": [
                    {
                        "text": "文件主標題 / Document Title",
                        "fontFamily": "Microsoft JhengHei",
                        "fontSizePt": 24,
                        "bold": True,
                        "italic": False,
                        "underline": False,
                        "strike": False,
                        "superscript": False,
                        "subscript": False,
                        "color": "#0775BF",
                        "highlight": None,
                        "link": None,
                    }
                ],
            },
            {
                "id": _new_id("p"),
                "type": "paragraph",
                "style": "Normal",
                "align": "left",
                "lineSpacing": 1.5,
                "spaceBeforePt": 0,
                "spaceAfterPt": 8,
                "leftIndentPt": 0,
                "firstLineIndentPt": 0,
                "listType": "none",
                "checked": False,
                "blockquote": False,
                "runs": [
                    {
                        "text": "請在此開始輸入內容。本文件採用 Microsoft Word 與 Google Docs 100% 交集相容格式。",
                        "fontFamily": "Microsoft JhengHei",
                        "fontSizePt": 11,
                        "bold": False,
                        "italic": False,
                        "underline": False,
                        "strike": False,
                        "superscript": False,
                        "subscript": False,
                        "color": "#1E293B",
                        "highlight": None,
                        "link": None,
                    }
                ],
            },
        ],
        "notices": [],
        "wasNormalizedOnImport": False,
    }


# ============================================================================
# Four-Slot <w:rFonts> Binding & XML Helpers
# ============================================================================

def apply_run_rfonts(run: Any, font_name: str) -> None:
    """
    Explicitly bind w:ascii, w:hAnsi, w:eastAsia, and w:cs on <w:rPr><w:rFonts/>
    so mixed Western and Traditional Chinese (CJK) text never falls back silently.
    """
    safe_font, _ = normalize_font(font_name, default_font="Calibri")
    run.font.name = safe_font
    rPr = run._r.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.insert(0, rFonts)
    rFonts.set(qn("w:ascii"), safe_font)
    rFonts.set(qn("w:hAnsi"), safe_font)
    rFonts.set(qn("w:eastAsia"), safe_font)
    rFonts.set(qn("w:cs"), safe_font)
    # Remove theme font attributes that could override explicit font selection in Word
    for attr in ("w:asciiTheme", "w:hAnsiTheme", "w:eastAsiaTheme", "w:cstheme"):
        if qn(attr) in rFonts.attrib:
            del rFonts.attrib[qn(attr)]


def _set_run_font_size_half_pts(run: Any, pt: float) -> None:
    """Set integer half-points on both w:sz and w:szCs."""
    half_pts = pt_to_half_points(pt)
    rPr = run._r.get_or_add_rPr()
    for tag in ("w:sz", "w:szCs"):
        el = rPr.find(qn(tag))
        if el is None:
            el = OxmlElement(tag)
            rPr.append(el)
        el.set(qn("w:val"), str(half_pts))


def _set_run_shading_highlight(run: Any, hex_color: Optional[str]) -> None:
    """Apply cross-platform background shading to a run for highlight compatibility."""
    if not hex_color:
        return
    norm = normalize_hex_color(hex_color)
    if not norm:
        return
    rPr = run._r.get_or_add_rPr()
    shd = rPr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        rPr.append(shd)
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), norm.lstrip("#"))


def _set_cell_background(cell: Any, hex_color: Optional[str]) -> None:
    norm = normalize_hex_color(hex_color)
    if not norm:
        return
    tcPr = cell._tc.get_or_add_tcPr()
    shd = tcPr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tcPr.append(shd)
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), norm.lstrip("#"))


def _set_cell_borders(
    cell: Any,
    color_hex: str = "#CBD5E1",
    sz_eighths: int = 6,
    left_sz_eighths: Optional[int] = None,
    left_color_hex: Optional[str] = None,
) -> None:
    norm_color = (normalize_hex_color(color_hex, "#CBD5E1") or "#CBD5E1").lstrip("#")
    norm_left_color = (normalize_hex_color(left_color_hex, f"#{norm_color}") or f"#{norm_color}").lstrip("#")
    tcPr = cell._tc.get_or_add_tcPr()
    tcBorders = tcPr.find(qn("w:tcBorders"))
    if tcBorders is None:
        tcBorders = OxmlElement("w:tcBorders")
        tcPr.append(tcBorders)
    for edge in ("top", "left", "bottom", "right"):
        edge_el = tcBorders.find(qn(f"w:{edge}"))
        if edge_el is None:
            edge_el = OxmlElement(f"w:{edge}")
            tcBorders.append(edge_el)
        edge_el.set(qn("w:val"), "single")
        if edge == "left" and left_sz_eighths is not None:
            edge_el.set(qn("w:sz"), str(int(left_sz_eighths)))
            edge_el.set(qn("w:color"), norm_left_color)
        else:
            edge_el.set(qn("w:sz"), str(int(sz_eighths)))
            edge_el.set(qn("w:color"), norm_color)
        edge_el.set(qn("w:space"), "0")


def _set_cell_margins(cell: Any, top_twips: int = 120, bottom_twips: int = 120, left_twips: int = 180, right_twips: int = 180) -> None:
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = tcPr.find(qn("w:tcMar"))
    if tcMar is None:
        tcMar = OxmlElement("w:tcMar")
        tcPr.append(tcMar)
    for side, val in (("top", top_twips), ("bottom", bottom_twips), ("left", left_twips), ("right", right_twips)):
        el = tcMar.find(qn(f"w:{side}"))
        if el is None:
            el = OxmlElement(f"w:{side}")
            tcMar.append(el)
        el.set(qn("w:w"), str(int(val)))
        el.set(qn("w:type"), "dxa")


def _set_paragraph_blockquote_style(p: Any) -> None:
    pPr = p._p.get_or_add_pPr()
    pBdr = pPr.find(qn("w:pBdr"))
    if pBdr is None:
        pBdr = OxmlElement("w:pBdr")
        pPr.append(pBdr)
    left = OxmlElement("w:left")
    left.set(qn("w:val"), "single")
    left.set(qn("w:sz"), "24")
    left.set(qn("w:space"), "10")
    left.set(qn("w:color"), "0775BF")
    pBdr.append(left)

    shd = pPr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        pPr.append(shd)
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), "F0F7FF")


def _set_paragraph_hr_border(p: Any) -> None:
    pPr = p._p.get_or_add_pPr()
    pBdr = pPr.find(qn("w:pBdr"))
    if pBdr is None:
        pBdr = OxmlElement("w:pBdr")
        pPr.append(pBdr)
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "12")
    bottom.set(qn("w:space"), "1")
    bottom.set(qn("w:color"), "94A3B8")
    pBdr.append(bottom)


def _apply_openxml_paragraph_spacing(
    p: Any,
    line_spacing: float = 1.5,
    space_before_pt: float = 0.0,
    space_after_pt: float = 6.0,
) -> None:
    """
    Write explicit integer OpenXML <w:spacing w:before="..." w:after="..." w:line="..." w:lineRule="auto"/>
    so both Microsoft Word and Google Docs render identical relative line height and paragraph spacing.
    """
    clamped_ls = round(max(1.0, min(3.0, float(line_spacing or 1.5))), 2)
    clamped_before = max(0.0, min(72.0, float(space_before_pt if space_before_pt is not None else 0.0)))
    clamped_after = max(0.0, min(72.0, float(space_after_pt if space_after_pt is not None else 0.0)))

    before_twips = pt_to_twips(clamped_before)
    after_twips = pt_to_twips(clamped_after)
    line_auto_units = int(round(clamped_ls * 240.0))

    pPr = p._p.get_or_add_pPr()
    spacing = pPr.find(qn("w:spacing"))
    if spacing is None:
        spacing = OxmlElement("w:spacing")
        pPr.append(spacing)

    spacing.set(qn("w:before"), str(int(before_twips)))
    spacing.set(qn("w:after"), str(int(after_twips)))
    spacing.set(qn("w:line"), str(int(line_auto_units)))
    spacing.set(qn("w:lineRule"), "auto")

    # Remove Word-only line-unit attributes that can cause drift in Google Docs
    for extra_attr in ("w:beforeLines", "w:afterLines", "w:beforeAutospacing", "w:afterAutospacing"):
        if qn(extra_attr) in spacing.attrib:
            del spacing.attrib[qn(extra_attr)]


def _extract_openxml_paragraph_spacing(
    p_el: Any,
    default_font_pt: float = 11.0,
    default_line_spacing: float = 1.5,
    default_before_pt: float = 0.0,
    default_after_pt: float = 6.0,
) -> Tuple[float, float, float]:
    """
    Extract (lineSpacing, spaceBeforePt, spaceAfterPt) from <w:pPr><w:spacing/>.
    If an external document uses exact/atLeast Twips line height, normalize it to a safe multiplier (1.0 ~ 3.0).
    """
    before_list = oxml_xpath(p_el, "./w:pPr/w:spacing/@w:before")
    after_list = oxml_xpath(p_el, "./w:pPr/w:spacing/@w:after")
    line_list = oxml_xpath(p_el, "./w:pPr/w:spacing/@w:line")
    rule_list = oxml_xpath(p_el, "./w:pPr/w:spacing/@w:lineRule")

    space_before_pt = (
        twips_to_pt(int(before_list[0]))
        if before_list and str(before_list[0]).lstrip("-").isdigit()
        else default_before_pt
    )
    space_after_pt = (
        twips_to_pt(int(after_list[0]))
        if after_list and str(after_list[0]).lstrip("-").isdigit()
        else default_after_pt
    )
    space_before_pt = round(max(0.0, min(72.0, space_before_pt)), 1)
    space_after_pt = round(max(0.0, min(72.0, space_after_pt)), 1)

    line_spacing = default_line_spacing
    if line_list and str(line_list[0]).lstrip("-").isdigit():
        raw_line = int(line_list[0])
        rule = str(rule_list[0]).lower() if rule_list else "auto"
        if rule in ("exact", "atleast") and raw_line > 0:
            line_pt = twips_to_pt(raw_line)
            base_pt = max(8.0, float(default_font_pt or 11.0) * 1.2)
            line_spacing = round(max(1.0, min(3.0, line_pt / base_pt)), 2)
        elif raw_line > 0:
            line_spacing = round(max(1.0, min(3.0, raw_line / 240.0)), 2)

    return line_spacing, space_before_pt, space_after_pt


# ============================================================================
# Save DocumentModel AST -> .docx (OpenXML WordprocessingML)
# ============================================================================

STYLE_DEFAULT_SIZES: Dict[str, float] = {
    "Title": 24.0,
    "Subtitle": 14.0,
    "Heading 1": 18.0,
    "Heading 2": 15.0,
    "Heading 3": 13.0,
    "Heading 4": 11.5,
    "Normal": 11.0,
}

ALIGN_MAP_TO_DOCX = {
    "left": WD_ALIGN_PARAGRAPH.LEFT,
    "center": WD_ALIGN_PARAGRAPH.CENTER,
    "right": WD_ALIGN_PARAGRAPH.RIGHT,
    "justify": WD_ALIGN_PARAGRAPH.JUSTIFY,
}

ALIGN_MAP_FROM_DOCX = {
    WD_ALIGN_PARAGRAPH.LEFT: "left",
    WD_ALIGN_PARAGRAPH.CENTER: "center",
    WD_ALIGN_PARAGRAPH.RIGHT: "right",
    WD_ALIGN_PARAGRAPH.JUSTIFY: "justify",
}


def _set_oxml_rpr_four_slot_fonts(
    rpr_el: Any,
    latin_font: str,
    cjk_font: Optional[str] = None,
) -> None:
    """Write explicit 4-slot <w:rFonts> on an OpenXML <w:rPr> element and strip *Theme attributes."""
    safe_lat, _ = normalize_font(latin_font, default_font="Calibri")
    safe_cjk, _ = normalize_font(cjk_font or safe_lat, default_font="Microsoft JhengHei")
    rFonts = rpr_el.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rpr_el.insert(0, rFonts)
    for theme_attr in ("w:asciiTheme", "w:hAnsiTheme", "w:eastAsiaTheme", "w:cstheme", "w:hint"):
        if qn(theme_attr) in rFonts.attrib:
            del rFonts.attrib[qn(theme_attr)]
    rFonts.set(qn("w:ascii"), safe_lat)
    rFonts.set(qn("w:hAnsi"), safe_lat)
    rFonts.set(qn("w:eastAsia"), safe_cjk)
    rFonts.set(qn("w:cs"), safe_lat)


def _detect_dominant_doc_typography(doc_model: Dict[str, Any]) -> Tuple[str, str, float]:
    """Infer dominant (cjk_font, latin_font, normal_pt) from DocumentModel blocks for clean styles.xml defaults."""
    cjk_counts: Dict[str, int] = {}
    latin_counts: Dict[str, int] = {}
    pt_counts: Dict[float, int] = {}
    cjk_set = {"Microsoft JhengHei", "PMingLiU", "DFKai-SB"}

    for block in (doc_model.get("blocks") or [])[:400]:
        if not isinstance(block, dict) or block.get("type") != "paragraph":
            continue
        is_normal = block.get("style", "Normal") == "Normal"
        for run in block.get("runs") or []:
            txt = str(run.get("text") or "")
            if not txt.strip():
                continue
            ff = str(run.get("fontFamily") or "").strip()
            if ff in cjk_set:
                cjk_counts[ff] = cjk_counts.get(ff, 0) + len(txt)
            elif ff:
                latin_counts[ff] = latin_counts.get(ff, 0) + len(txt)
            if is_normal and run.get("fontSizePt"):
                pt_val = float(run.get("fontSizePt"))
                pt_counts[pt_val] = pt_counts.get(pt_val, 0) + len(txt)

    dom_cjk = max(cjk_counts.items(), key=lambda kv: kv[1])[0] if cjk_counts else "Microsoft JhengHei"
    dom_lat = max(latin_counts.items(), key=lambda kv: kv[1])[0] if latin_counts else dom_cjk
    dom_pt = max(pt_counts.items(), key=lambda kv: kv[1])[0] if pt_counts else 11.0
    return dom_cjk, dom_lat, dom_pt


def _ensure_paragraph_style_in_xml(
    styles_el: Any,
    style_id: str,
    style_name: str,
    *,
    cjk_font: str,
    latin_font: str,
    font_pt: float,
    bold: bool = False,
    space_before_twips: int = 20,
    space_after_twips: int = 20,
    left_indent_twips: int = 0,
    right_dot_tab_twips: Optional[int] = None,
) -> None:
    """Create or update a paragraph style in word/styles.xml with clean 4-slot safe fonts and optional dot-leader tab."""
    existing = oxml_xpath(styles_el, f"./w:style[@w:styleId='{style_id}']")
    if existing:
        st_el = existing[0]
        for child in list(st_el):
            ctag = etree.QName(child).localname
            if ctag in ("pPr", "rPr"):
                st_el.remove(child)
    else:
        st_el = OxmlElement("w:style")
        st_el.set(qn("w:type"), "paragraph")
        st_el.set(qn("w:styleId"), style_id)
        name_el = OxmlElement("w:name")
        name_el.set(qn("w:val"), style_name)
        st_el.append(name_el)
        based_on = OxmlElement("w:basedOn")
        based_on.set(qn("w:val"), "Normal")
        st_el.append(based_on)
        styles_el.append(st_el)

    pPr = OxmlElement("w:pPr")
    sp = OxmlElement("w:spacing")
    sp.set(qn("w:before"), str(int(round(space_before_twips))))
    sp.set(qn("w:after"), str(int(round(space_after_twips))))
    sp.set(qn("w:line"), "276")
    sp.set(qn("w:lineRule"), "auto")
    pPr.append(sp)
    if left_indent_twips > 0:
        ind = OxmlElement("w:ind")
        ind.set(qn("w:left"), str(int(round(left_indent_twips))))
        pPr.append(ind)
    if right_dot_tab_twips and right_dot_tab_twips > 0:
        tabs = OxmlElement("w:tabs")
        tab = OxmlElement("w:tab")
        tab.set(qn("w:val"), "right")
        tab.set(qn("w:leader"), "dot")
        tab.set(qn("w:pos"), str(int(round(right_dot_tab_twips))))
        tabs.append(tab)
        pPr.append(tabs)
    st_el.append(pPr)

    rPr = OxmlElement("w:rPr")
    _set_oxml_rpr_four_slot_fonts(rPr, latin_font, cjk_font)
    half_pts = str(pt_to_half_points(font_pt))
    sz = OxmlElement("w:sz")
    sz.set(qn("w:val"), half_pts)
    szCs = OxmlElement("w:szCs")
    szCs.set(qn("w:val"), half_pts)
    rPr.append(sz)
    rPr.append(szCs)
    if bold:
        rPr.append(OxmlElement("w:b"))
    st_el.append(rPr)


def _normalize_document_styles(document: Any, doc_model: Dict[str, Any], usable_w_twips: int) -> None:
    """
    Strip residual Word *Theme font references from word/styles.xml (docDefaults & built-in styles),
    bind explicit 4-slot SAFE_FONTS, and ensure native TOC/Hyperlink styles exist for MS Word & Google Docs.
    """
    try:
        styles_el = document.styles.element
    except Exception:
        return

    dom_cjk, dom_lat, dom_pt = _detect_dominant_doc_typography(doc_model)
    half_pts = str(pt_to_half_points(dom_pt))

    # 1. Normalize <w:docDefaults>
    doc_defaults = styles_el.find(qn("w:docDefaults"))
    if doc_defaults is None:
        doc_defaults = OxmlElement("w:docDefaults")
        styles_el.insert(0, doc_defaults)

    rpr_def = doc_defaults.find(qn("w:rPrDefault"))
    if rpr_def is None:
        rpr_def = OxmlElement("w:rPrDefault")
        doc_defaults.append(rpr_def)
    rpr = rpr_def.find(qn("w:rPr"))
    if rpr is None:
        rpr = OxmlElement("w:rPr")
        rpr_def.append(rpr)
    _set_oxml_rpr_four_slot_fonts(rpr, dom_lat, dom_cjk)
    for sz_tag in ("w:sz", "w:szCs"):
        el = rpr.find(qn(sz_tag))
        if el is None:
            el = OxmlElement(sz_tag)
            rpr.append(el)
        el.set(qn("w:val"), half_pts)

    ppr_def = doc_defaults.find(qn("w:pPrDefault"))
    if ppr_def is None:
        ppr_def = OxmlElement("w:pPrDefault")
        doc_defaults.append(ppr_def)
    ppr = ppr_def.find(qn("w:pPr"))
    if ppr is None:
        ppr = OxmlElement("w:pPr")
        ppr_def.append(ppr)
    sp = ppr.find(qn("w:spacing"))
    if sp is None:
        sp = OxmlElement("w:spacing")
        ppr.append(sp)
    sp.set(qn("w:before"), "0")
    sp.set(qn("w:after"), "0")
    sp.set(qn("w:line"), "276")
    sp.set(qn("w:lineRule"), "auto")

    # 2. Strip all *Theme font attributes from every existing <w:style>
    for st_el in oxml_xpath(styles_el, "./w:style"):
        for rf in oxml_xpath(st_el, ".//w:rFonts"):
            has_theme = any(
                qn(a) in rf.attrib
                for a in ("w:asciiTheme", "w:hAnsiTheme", "w:eastAsiaTheme", "w:cstheme")
            )
            if has_theme:
                for theme_attr in ("w:asciiTheme", "w:hAnsiTheme", "w:eastAsiaTheme", "w:cstheme", "w:hint"):
                    if qn(theme_attr) in rf.attrib:
                        del rf.attrib[qn(theme_attr)]
                rf.set(qn("w:ascii"), dom_lat)
                rf.set(qn("w:hAnsi"), dom_lat)
                rf.set(qn("w:eastAsia"), dom_cjk)
                rf.set(qn("w:cs"), dom_lat)

    # 3. Ensure native TOCHeading and TOC1..TOC4 styles exist with right-aligned dot-leader tabs
    _ensure_paragraph_style_in_xml(
        styles_el,
        "TOCHeading",
        "TOC Heading",
        cjk_font=dom_cjk,
        latin_font=dom_lat,
        font_pt=12.0,
        bold=False,
        space_before_twips=120,
        space_after_twips=80,
    )
    for lvl in range(1, 5):
        _ensure_paragraph_style_in_xml(
            styles_el,
            f"TOC{lvl}",
            f"toc {lvl}",
            cjk_font=dom_cjk,
            latin_font=dom_lat,
            font_pt=10.5 if lvl == 1 else 10.0,
            bold=False,
            space_before_twips=20,
            space_after_twips=20,
            left_indent_twips=pt_to_twips((lvl - 1) * 14.0),
            right_dot_tab_twips=usable_w_twips,
        )

    # 4. Ensure clean Hyperlink character style exists (prevents Word/Docs theme fallback on TOC links)
    if not oxml_xpath(styles_el, "./w:style[@w:styleId='Hyperlink']"):
        hl_st = OxmlElement("w:style")
        hl_st.set(qn("w:type"), "character")
        hl_st.set(qn("w:styleId"), "Hyperlink")
        hl_name = OxmlElement("w:name")
        hl_name.set(qn("w:val"), "Hyperlink")
        hl_st.append(hl_name)
        hl_rpr = OxmlElement("w:rPr")
        _set_oxml_rpr_four_slot_fonts(hl_rpr, dom_lat, dom_cjk)
        hl_st.append(hl_rpr)
        styles_el.append(hl_st)


def save_docx_bytes(doc_model: Dict[str, Any]) -> bytes:
    """Serialize a canonical DocumentModel dictionary into standard .docx bytes."""
    document = Document()
    # Remove default initial empty paragraph created by python-docx
    if document.paragraphs:
        p0 = document.paragraphs[0]._element
        p0.getparent().remove(p0)

    page_setup = doc_model.get("pageSetup") or default_page_setup()
    _apply_page_setup_to_section(document, page_setup)

    sec0 = document.sections[0]
    usable_w_twips = max(
        2880,
        int(
            (sec0.page_width.twips if sec0.page_width else 11906)
            - (sec0.left_margin.twips if sec0.left_margin else 1440)
            - (sec0.right_margin.twips if sec0.right_margin else 1440)
        ),
    )
    _normalize_document_styles(document, doc_model, usable_w_twips)

    # Store GoDOCXEDIT viewMode & metadata in core_properties.comments so it round-trips
    view_mode = page_setup.get("viewMode", "paged")
    show_page_numbers = bool(page_setup.get("showPageNumbers", False))
    page_num_align = page_setup.get("pageNumberAlign", "right")
    wm = page_setup.get("watermark") or default_watermark_config()
    wm_type = wm.get("type", "none")
    wm_opacity = float(wm.get("opacity", 0.28) or 0.28)
    wm_scale = int(round(float(wm.get("imageScale", 100) or 100)))
    wm_layout = wm.get("layout", "diagonal")
    sp_defaults = page_setup.get("styleSpacingDefaults")
    sp_compact = ""
    if sp_defaults and isinstance(sp_defaults, dict):
        key_to_short = {
            "Title": "T",
            "Subtitle": "S",
            "Heading 1": "H1",
            "Heading 2": "H2",
            "Heading 3": "H3",
            "Heading 4": "H4",
            "Normal": "N",
            "callout": "C",
            "table": "B",
        }
        sp_parts: List[str] = []
        for k, v in sp_defaults.items():
            if k in key_to_short and isinstance(v, dict):
                ls = float(v.get("lineSpacing", 1.5))
                sb = float(v.get("spaceBeforePt", 0.0))
                sa = float(v.get("spaceAfterPt", 6.0))
                sp_parts.append(f"{key_to_short[k]}:{ls:g}:{sb:g}:{sa:g}")
        sp_compact = ",".join(sp_parts)
    document.core_properties.comments = (
        f"GoDOCXEDIT:viewMode={view_mode};showPageNumbers={int(show_page_numbers)};"
        f"pageNumberAlign={page_num_align};wmType={wm_type};wmOpacity={wm_opacity:.2f};"
        f"wmScale={wm_scale};wmLayout={wm_layout};spDefaults={sp_compact}"
    )[:254]

    blocks: List[Dict[str, Any]] = doc_model.get("blocks") or []
    ordered_counter = 0
    bookmark_id_counter = [100]

    # Pre-assign deterministic bookmark anchors for headings when document contains a TOC
    has_toc_block = any(isinstance(b, dict) and b.get("type") == "toc" for b in blocks)
    heading_anchor_map: Dict[int, str] = {}
    if has_toc_block:
        h_seq = 0
        for b in blocks:
            if isinstance(b, dict) and b.get("type") == "paragraph" and str(b.get("style", "")).startswith("Heading "):
                h_seq += 1
                existing_bm = str(b.get("bookmarkId") or "").strip()
                heading_anchor_map[id(b)] = existing_bm or f"_TocGoDocx{h_seq:05d}"

    for block in blocks:
        btype = block.get("type", "paragraph")
        if btype == "paragraph":
            list_type = block.get("listType", "none")
            if list_type == "ordered":
                ordered_counter += 1
            else:
                ordered_counter = 0
            extra_anchor = heading_anchor_map.get(id(block))
            _write_paragraph_block(
                document,
                block,
                ordered_counter,
                bookmark_counter=bookmark_id_counter,
                extra_bookmark_id=extra_anchor,
            )
        else:
            ordered_counter = 0
            if btype == "table":
                _write_table_block(document, block)
            elif btype == "callout":
                _write_callout_block(document, block)
            elif btype == "image":
                _write_image_block(document, block)
            elif btype == "drawing":
                _write_drawing_block(document, block)
            elif btype == "toc":
                _write_toc_block(
                    document,
                    block,
                    blocks,
                    heading_anchor_map=heading_anchor_map,
                    usable_w_twips=usable_w_twips,
                )
            elif btype == "hr":
                p = document.add_paragraph()
                _set_paragraph_hr_border(p)
            elif btype == "page_break":
                p = document.add_paragraph()
                r = p.add_run()
                br = OxmlElement("w:br")
                br.set(qn("w:type"), "page")
                r._r.append(br)
            elif btype == "section_break":
                next_orient = block.get("nextOrientation", "portrait")
                if next_orient not in ("portrait", "landscape"):
                    next_orient = "portrait"
                new_sec = document.add_section(WD_SECTION.NEW_PAGE)
                _apply_page_setup_to_section_obj(new_sec, page_setup, orientation_override=next_orient)

    # Ensure at least one paragraph exists in body for valid WordprocessingML
    if not document.paragraphs and not document.tables:
        p = document.add_paragraph()
        r = p.add_run("")
        apply_run_rfonts(r, "Calibri")

    buf = io.BytesIO()
    document.save(buf)
    return buf.getvalue()


def save_docx_file(doc_model: Dict[str, Any], file_path: str) -> None:
    """Atomically write DocumentModel to a .docx file on disk via .tmp + os.replace."""
    data = save_docx_bytes(doc_model)
    parent = os.path.dirname(os.path.abspath(file_path))
    if parent and not os.path.exists(parent):
        os.makedirs(parent, exist_ok=True)
    tmp_path = f"{file_path}.godocxedit.tmp"
    with open(tmp_path, "wb") as f:
        f.write(data)
    os.replace(tmp_path, file_path)


def _apply_page_setup_to_section(document: Any, page_setup: Dict[str, Any]) -> None:
    _apply_page_setup_to_section_obj(document.sections[0], page_setup)


def _apply_page_setup_to_section_obj(
    section: Any,
    page_setup: Dict[str, Any],
    orientation_override: Optional[str] = None,
) -> None:
    paper_size = page_setup.get("paperSize", "A4")
    if paper_size not in PAPER_DIMENSIONS_MM:
        paper_size = "A4"
    w_mm, h_mm = PAPER_DIMENSIONS_MM[paper_size]
    orientation = orientation_override or page_setup.get("orientation", "portrait")

    if orientation == "landscape":
        section.orientation = WD_ORIENT.LANDSCAPE
        section.page_width = Twips(mm_to_twips(max(w_mm, h_mm)))
        section.page_height = Twips(mm_to_twips(min(w_mm, h_mm)))
    else:
        section.orientation = WD_ORIENT.PORTRAIT
        section.page_width = Twips(mm_to_twips(min(w_mm, h_mm)))
        section.page_height = Twips(mm_to_twips(max(w_mm, h_mm)))

    margins = page_setup.get("marginsMm") or MARGIN_PRESETS_MM["normal"]
    section.top_margin = Twips(mm_to_twips(margins.get("top", 25.4)))
    section.bottom_margin = Twips(mm_to_twips(margins.get("bottom", 25.4)))
    section.left_margin = Twips(mm_to_twips(margins.get("left", 25.4)))
    section.right_margin = Twips(mm_to_twips(margins.get("right", 25.4)))

    # Multi-column layout (<w:cols w:num="1|2|3" w:space="720"/>)
    cols_num = int(page_setup.get("columns", 1) or 1)
    cols_num = max(1, min(3, cols_num))
    sectPr = section._sectPr
    cols_el = sectPr.find(qn("w:cols"))
    if cols_el is None:
        cols_el = OxmlElement("w:cols")
        sectPr.append(cols_el)
    cols_el.set(qn("w:num"), str(cols_num))
    cols_el.set(qn("w:space"), "720")

    # Header & Footer + Different First Page (<w:titlePg/>)
    diff_first = bool(page_setup.get("differentFirstPage", False))
    section.different_first_page_header_footer = diff_first

    header_text = str(page_setup.get("headerText") or "").strip()
    footer_text = str(page_setup.get("footerText") or "").strip()
    show_page_nums = bool(page_setup.get("showPageNumbers", False))
    page_num_align = page_setup.get("pageNumberAlign", "right")
    watermark = page_setup.get("watermark") or default_watermark_config()
    has_watermark = isinstance(watermark, dict) and watermark.get("type") in ("text", "image")
    header_logo_url = str(page_setup.get("headerLogoDataUrl") or "").strip()
    header_logo_w = page_setup.get("headerLogoWidthPx")
    header_logo_h = page_setup.get("headerLogoHeightPx")

    if header_text or header_logo_url or has_watermark:
        _populate_header_footer(
            section.header,
            header_text,
            align="left",
            logo_data_url=header_logo_url or None,
            logo_w_px=int(header_logo_w) if header_logo_w else None,
            logo_h_px=int(header_logo_h) if header_logo_h else None,
        )
        _append_watermark_to_header(section.header, watermark)

    if footer_text or show_page_nums:
        _populate_header_footer(
            section.footer,
            footer_text,
            align=page_num_align,
            include_page_field=show_page_nums,
        )

    if diff_first:
        first_h = str(page_setup.get("firstPageHeaderText") or "").strip()
        first_f = str(page_setup.get("firstPageFooterText") or "").strip()
        if first_h or has_watermark:
            _populate_header_footer(section.first_page_header, first_h, align="left")
            _append_watermark_to_header(section.first_page_header, watermark)
        if first_f:
            _populate_header_footer(section.first_page_footer, first_f, align=page_num_align)


def _append_oxml_page_field(paragraph: Any, font_family: str = "Microsoft JhengHei", font_pt: float = 9.5) -> None:
    """Append a standard OpenXML dynamic PAGE field (compatible with both MS Word and Google Docs)."""
    def _styled_run(txt: Optional[str] = None) -> Any:
        r = paragraph.add_run(txt or "")
        apply_run_rfonts(r, font_family)
        _set_run_font_size_half_pts(r, font_pt)
        r.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)
        return r

    r_begin = _styled_run()
    fc_begin = OxmlElement("w:fldChar")
    fc_begin.set(qn("w:fldCharType"), "begin")
    r_begin._r.append(fc_begin)

    r_instr = _styled_run()
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "
    r_instr._r.append(instr)

    r_sep = _styled_run()
    fc_sep = OxmlElement("w:fldChar")
    fc_sep.set(qn("w:fldCharType"), "separate")
    r_sep._r.append(fc_sep)

    _styled_run("1")

    r_end = _styled_run()
    fc_end = OxmlElement("w:fldChar")
    fc_end.set(qn("w:fldCharType"), "end")
    r_end._r.append(fc_end)


def _populate_header_footer(
    hf_container: Any,
    text: str,
    align: str = "left",
    logo_data_url: Optional[str] = None,
    logo_w_px: Optional[int] = None,
    logo_h_px: Optional[int] = None,
    include_page_field: bool = False,
) -> None:
    if not hf_container.paragraphs:
        p = hf_container.add_paragraph()
    else:
        p = hf_container.paragraphs[0]
        p.text = ""
        for extra_p in list(hf_container.paragraphs[1:]):
            extra_p._element.getparent().remove(extra_p._element)
    p.alignment = ALIGN_MAP_TO_DOCX.get(align, WD_ALIGN_PARAGRAPH.LEFT)

    if logo_data_url:
        try:
            png_bytes, nat_w, nat_h, _ = data_url_to_png_bytes(logo_data_url)
            w_px = logo_w_px or min(160, nat_w)
            h_px = logo_h_px or max(20, int(round(w_px * (nat_h / max(1, nat_w)))))
            r_logo = p.add_run()
            r_logo.add_picture(
                io.BytesIO(png_bytes),
                width=Emu(px_to_emu(w_px)),
                height=Emu(px_to_emu(h_px)),
            )
            if text:
                p.add_run("  ")
        except Exception:
            pass

    last_p = p
    if text:
        lines = text.split("\n")
        for idx, ln in enumerate(lines):
            target_p = p if idx == 0 else hf_container.add_paragraph()
            if idx > 0:
                target_p.alignment = ALIGN_MAP_TO_DOCX.get(align, WD_ALIGN_PARAGRAPH.LEFT)
            r = target_p.add_run(ln)
            apply_run_rfonts(r, "Microsoft JhengHei")
            _set_run_font_size_half_pts(r, 9.5)
            r.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)
            last_p = target_p

    if include_page_field:
        if text:
            r_sp = last_p.add_run("    ")
            apply_run_rfonts(r_sp, "Microsoft JhengHei")
            _set_run_font_size_half_pts(r_sp, 9.5)
        _append_oxml_page_field(last_p)


def _append_watermark_to_header(hf_container: Any, watermark: Dict[str, Any]) -> None:
    """
    Append an OpenXML watermark shape inside the section header paragraph so both
    Microsoft Word and Google Docs render it centered behind document body text on every page.
    """
    if not watermark or not isinstance(watermark, dict):
        return
    wm_type = str(watermark.get("type") or "none")
    if wm_type not in ("text", "image"):
        return

    if not hf_container.paragraphs:
        p = hf_container.add_paragraph()
    else:
        p = hf_container.paragraphs[0]

    if wm_type == "text":
        wm_text = str(watermark.get("text") or "").strip()
        if not wm_text:
            return
        safe_font, _ = normalize_font(
            str(watermark.get("fontFamily") or "Microsoft JhengHei"),
            default_font="Microsoft JhengHei",
        )
        font_pt = int(round(max(20.0, min(140.0, float(watermark.get("fontSizePt", 54) or 54)))))
        color_hex = normalize_hex_color(watermark.get("color"), "#94A3B8") or "#94A3B8"
        opacity = max(0.08, min(0.90, float(watermark.get("opacity", 0.28) or 0.28)))
        layout = str(watermark.get("layout") or "diagonal")
        rot_style = "rotation:315;" if layout == "diagonal" else ""
        width_pt = max(320, min(520, int(round(font_pt * max(4.0, len(wm_text) * 0.85)))))
        height_pt = max(72, int(round(font_pt * 1.65)))

        escaped_text = html_lib.escape(wm_text, quote=True)
        escaped_font = html_lib.escape(safe_font, quote=True)
        pict_xml = (
            f'<w:pict xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
            f'xmlns:v="urn:schemas-microsoft-com:vml" '
            f'xmlns:o="urn:schemas-microsoft-com:office:office">'
            f'<v:shapetype id="_x0000_t136" coordsize="21600,21600" o:spt="136" adj="10800" '
            f'path="m@7,l@8,m@5,21600l@6,21600e">'
            f'<v:textpath on="t" fitshape="t"/>'
            f'</v:shapetype>'
            f'<v:shape id="PowerPlusWaterMarkObject1" o:spid="_x0000_s2049" type="#_x0000_t136" '
            f'style="position:absolute;margin-left:0;margin-top:0;width:{width_pt}pt;height:{height_pt}pt;{rot_style}'
            f'z-index:-251657216;mso-position-horizontal:center;mso-position-horizontal-relative:margin;'
            f'mso-position-vertical:center;mso-position-vertical-relative:margin" '
            f'o:allowincell="f" fillcolor="{color_hex}" stroked="f">'
            f'<v:fill opacity="{opacity:.2f}"/>'
            f'<v:textpath style="font-family:&quot;{escaped_font}&quot;;font-size:{font_pt}pt" string="{escaped_text}"/>'
            f'</v:shape>'
            f'</w:pict>'
        )
        run = p.add_run()
        run._r.append(parse_xml(pict_xml))

    elif wm_type == "image":
        data_url = str(watermark.get("imageDataUrl") or "").strip()
        if not data_url:
            return
        try:
            png_bytes, nat_w, nat_h, _ = data_url_to_png_bytes(data_url)
            scale_pct = max(25, min(250, int(round(float(watermark.get("imageScale", 100) or 100)))))
            opacity = max(0.08, min(0.90, float(watermark.get("opacity", 0.22) or 0.22)))
            base_w_pt = 260
            w_pt = max(60, int(round(base_w_pt * (scale_pct / 100.0))))
            h_pt = max(40, int(round(w_pt * (nat_h / max(1, nat_w)))))

            res = hf_container.part.get_or_add_image(io.BytesIO(png_bytes))
            r_id = res[0] if isinstance(res[0], str) else res[1]

            pict_xml = (
                f'<w:pict xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
                f'xmlns:v="urn:schemas-microsoft-com:vml" '
                f'xmlns:o="urn:schemas-microsoft-com:office:office" '
                f'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                f'<v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75" o:preferrelative="t" '
                f'path="m@4@5l@4@11@9@11@9@5xe" filled="f" stroked="f">'
                f'<v:stroke joinstyle="miter"/>'
                f'<v:path o:extrusionok="f" gradientshapeok="t" o:connecttype="rect"/>'
                f'<o:lock v:ext="edit" aspectratio="t"/>'
                f'</v:shapetype>'
                f'<v:shape id="WordPictureWatermark1" o:spid="_x0000_s2050" type="#_x0000_t75" '
                f'style="position:absolute;margin-left:0;margin-top:0;width:{w_pt}pt;height:{h_pt}pt;'
                f'z-index:-251656192;mso-wrap-edited:f;mso-position-horizontal:center;'
                f'mso-position-horizontal-relative:margin;mso-position-vertical:center;'
                f'mso-position-vertical-relative:margin" o:allowincell="f">'
                f'<v:imagedata r:id="{r_id}" o:title="GoDOCXEDIT_WM_IMG:{scale_pct}:{opacity:.2f}" '
                f'gain="19661f" blacklevel="22938f"/>'
                f'</v:shape>'
                f'</w:pict>'
            )
            run = p.add_run()
            run._r.append(parse_xml(pict_xml))
        except Exception:
            pass


def _write_paragraph_block(
    document: Any,
    block: Dict[str, Any],
    ordered_index: int = 1,
    bookmark_counter: Optional[List[int]] = None,
    extra_bookmark_id: Optional[str] = None,
) -> None:
    style_name = block.get("style", "Normal")
    valid_styles = ("Normal", "Title", "Subtitle", "Heading 1", "Heading 2", "Heading 3", "Heading 4")
    if style_name not in valid_styles:
        style_name = "Normal"

    p = document.add_paragraph()
    try:
        p.style = document.styles[style_name]
    except KeyError:
        p.style = document.styles["Normal"]

    align = block.get("align", "left")
    p.alignment = ALIGN_MAP_TO_DOCX.get(align, WD_ALIGN_PARAGRAPH.LEFT)

    pf = p.paragraph_format
    line_spacing = float(block.get("lineSpacing", 1.5) or 1.5)
    space_before = float(block.get("spaceBeforePt", 0) if block.get("spaceBeforePt") is not None else 0.0)
    space_after = float(block.get("spaceAfterPt", 6) if block.get("spaceAfterPt") is not None else 6.0)
    _apply_openxml_paragraph_spacing(p, line_spacing, space_before, space_after)

    left_indent = max(0.0, float(block.get("leftIndentPt", 0) or 0))
    right_indent = max(0.0, float(block.get("rightIndentPt", 0) or 0))
    first_indent = float(block.get("firstLineIndentPt", 0) or 0)

    list_type = block.get("listType", "none")
    checked = bool(block.get("checked", False))
    is_blockquote = bool(block.get("blockquote", False))

    if is_blockquote:
        left_indent = max(left_indent, 18.0)
        _set_paragraph_blockquote_style(p)
    elif list_type in ("bullet", "ordered", "checklist"):
        left_indent = max(left_indent, 18.0)

    if first_indent < 0:
        first_indent = -min(abs(first_indent), left_indent)

    if left_indent > 0.01 or right_indent > 0.01 or abs(first_indent) > 0.01:
        pPr = p._p.get_or_add_pPr()
        for old_ind in list(pPr.findall(qn("w:ind"))):
            pPr.remove(old_ind)
        ind_el = OxmlElement("w:ind")
        if left_indent > 0.01:
            ind_el.set(qn("w:left"), str(pt_to_twips(left_indent)))
        if right_indent > 0.01:
            ind_el.set(qn("w:right"), str(pt_to_twips(right_indent)))
        if first_indent > 0.01:
            ind_el.set(qn("w:firstLine"), str(pt_to_twips(first_indent)))
        elif first_indent < -0.01:
            ind_el.set(qn("w:hanging"), str(pt_to_twips(abs(first_indent))))
        pPr.append(ind_el)

    runs: List[Dict[str, Any]] = block.get("runs") or []
    default_pt = STYLE_DEFAULT_SIZES.get(style_name, 11.0)

    # Write list prefix run for universal Word & Google Docs compatibility
    if list_type == "bullet":
        prefix_run = p.add_run("• ")
        apply_run_rfonts(prefix_run, runs[0].get("fontFamily", "Microsoft JhengHei") if runs else "Microsoft JhengHei")
        _set_run_font_size_half_pts(prefix_run, runs[0].get("fontSizePt", default_pt) if runs else default_pt)
    elif list_type == "ordered":
        prefix_run = p.add_run(f"{max(1, ordered_index)}. ")
        apply_run_rfonts(prefix_run, runs[0].get("fontFamily", "Microsoft JhengHei") if runs else "Microsoft JhengHei")
        _set_run_font_size_half_pts(prefix_run, runs[0].get("fontSizePt", default_pt) if runs else default_pt)
    elif list_type == "checklist":
        mark = "[x] " if checked else "[ ] "
        prefix_run = p.add_run(mark)
        apply_run_rfonts(prefix_run, "Courier New")
        _set_run_font_size_half_pts(prefix_run, runs[0].get("fontSizePt", default_pt) if runs else default_pt)
        prefix_run.bold = True

    if not runs:
        r = p.add_run("")
        apply_run_rfonts(r, "Microsoft JhengHei")
        _set_run_font_size_half_pts(r, default_pt)
        return

    # Preserve ALL bookmarks on this paragraph (e.g. multiple _Toc... anchors) with unique integer IDs
    raw_bm_list: List[str] = []
    for candidate in list(block.get("bookmarkIds") or []) + [block.get("bookmarkId"), extra_bookmark_id]:
        bm_name = str(candidate or "").strip()
        if bm_name and bm_name not in raw_bm_list:
            raw_bm_list.append(bm_name)

    emitted_bm_ids: List[str] = []
    for bm_name in raw_bm_list:
        if bookmark_counter is not None:
            bookmark_counter[0] += 1
            bm_num_id = str(bookmark_counter[0])
        else:
            bm_num_id = str(abs(hash(bm_name)) % 900000 + 100)
        bm_start = OxmlElement("w:bookmarkStart")
        bm_start.set(qn("w:id"), bm_num_id)
        bm_start.set(qn("w:name"), bm_name)
        p._p.append(bm_start)
        emitted_bm_ids.append(bm_num_id)

    for r_data in runs:
        text = str(r_data.get("text") or "")
        link = r_data.get("link")
        if link:
            text_to_write = f"{text} ({link})" if link not in text else text
        else:
            text_to_write = text

        r = p.add_run(text_to_write)
        font_family, _ = normalize_font(r_data.get("fontFamily"), default_font="Microsoft JhengHei")
        apply_run_rfonts(r, font_family)

        pt_size = float(r_data.get("fontSizePt") or default_pt)
        _set_run_font_size_half_pts(r, pt_size)

        is_run_bold = bool(r_data.get("bold", style_name in ("Title", "Heading 1", "Heading 2", "Heading 3")))
        if is_run_bold:
            r.bold = True
        elif style_name in ("Title", "Heading 1", "Heading 2", "Heading 3", "Heading 4"):
            r.bold = False
        if bool(r_data.get("italic", False)):
            r.italic = True
        if bool(r_data.get("underline", bool(link))):
            r.underline = True
        if bool(r_data.get("strike", False)):
            r.font.strike = True
        if bool(r_data.get("superscript", False)):
            r.font.superscript = True
        if bool(r_data.get("subscript", False)):
            r.font.subscript = True

        hex_color = normalize_hex_color(r_data.get("color"))
        is_auto_color = bool(r_data.get("colorAuto")) and hex_color in (None, "#000000")
        if hex_color and not is_auto_color:
            raw_hex = hex_color.lstrip("#")
            r.font.color.rgb = RGBColor(int(raw_hex[0:2], 16), int(raw_hex[2:4], 16), int(raw_hex[4:6], 16))

        highlight = normalize_highlight_color(r_data.get("highlight"))
        if highlight:
            _set_run_shading_highlight(r, highlight)

    for bm_num_id in reversed(emitted_bm_ids):
        bm_end = OxmlElement("w:bookmarkEnd")
        bm_end.set(qn("w:id"), bm_num_id)
        p._p.append(bm_end)


def _populate_oxml_table(container: Any, block: Dict[str, Any], is_nested: bool = False) -> None:
    """
    Serialize a TableBlock (including colWidths, colSpan/gridSpan, rowSpan/vMerge,
    vAlign, per-cell borders, and recursive nested subTables) into `container` (Document or _Cell).
    """
    rows_data: List[List[Dict[str, Any]]] = block.get("rows") or []
    if not rows_data:
        return
    num_rows = len(rows_data)
    col_widths_pt: List[Any] = block.get("colWidths") or []
    row_heights_pt: List[Any] = block.get("rowHeightsPt") or []

    # Compute logical grid column count
    max_grid_cols = len(col_widths_pt) if col_widths_pt else 0
    for r in rows_data:
        r_span_sum = sum(max(1, int(c.get("colSpan") or 1)) for c in r)
        if r_span_sum > max_grid_cols:
            max_grid_cols = r_span_sum
    if max_grid_cols < 1:
        max_grid_cols = 1

    # Check whether this table uses horizontal merges (variable cells per row)
    has_complex_spans = any(
        len(r) != max_grid_cols
        or any(
            int(c.get("colSpan") or 1) > 1
            or int(c.get("rowSpan") or 1) > 1
            or bool(c.get("merged"))
            for c in r
        )
        for r in rows_data
    )

    # Create a 1x1 shell table and build exact <w:tblGrid> and <w:tr>/<w:tc> elements when complex
    table = container.add_table(rows=num_rows, cols=max_grid_cols if not has_complex_spans else 1)
    border_color = normalize_hex_color(block.get("borderColor"), "#CBD5E1") or "#CBD5E1"
    border_width_pt = float(block.get("borderWidthPt", 1.0) or 1.0)
    sz_eighths = max(4, min(36, int(round(border_width_pt * 8.0))))
    header_row = bool(block.get("headerRow", not is_nested))
    tbl_ls = round(max(1.0, min(3.0, float(block.get("lineSpacing", 1.35) or 1.35))), 2)
    tbl_before = max(0.0, min(72.0, float(block.get("spaceBeforePt", 4.0) if block.get("spaceBeforePt") is not None else 4.0)))
    tbl_after = max(0.0, min(72.0, float(block.get("spaceAfterPt", 8.0) if block.get("spaceAfterPt") is not None else 8.0)))

    tbl_el = table._tbl
    tblPr = tbl_el.tblPr
    if not is_nested:
        tblCaption = OxmlElement("w:tblCaption")
        tblCaption.set(
            qn("w:val"),
            f"GoDOCXEDIT_TABLE:{tbl_ls:.2f}:{int(round(tbl_before))}:{int(round(tbl_after))}",
        )
        tblPr.append(tblCaption)

    # Write explicit <w:tblGrid> from colWidths
    if col_widths_pt:
        old_grid = tbl_el.find(qn("w:tblGrid"))
        new_grid = OxmlElement("w:tblGrid")
        for w_pt in col_widths_pt:
            gc = OxmlElement("w:gridCol")
            gc.set(qn("w:w"), str(max(120, pt_to_twips(float(w_pt or 48.0)))))
            new_grid.append(gc)
        if old_grid is not None:
            tbl_el.replace(old_grid, new_grid)
        else:
            tbl_el.insert(1, new_grid)

    # Precompute vertical merge state per (r_idx, grid_col): 'restart' or 'continue'
    vmerge_map: Dict[Tuple[int, int], str] = {}
    for r_idx, row_cells in enumerate(rows_data):
        g_col = 0
        for c_data in row_cells:
            c_span = max(1, int(c_data.get("colSpan") or 1))
            r_span = max(1, int(c_data.get("rowSpan") or 1))
            if not c_data.get("merged") and r_span > 1:
                vmerge_map[(r_idx, g_col)] = "restart"
                for k in range(1, r_span):
                    if r_idx + k < num_rows:
                        vmerge_map[(r_idx + k, g_col)] = "continue"
            elif c_data.get("merged"):
                if (r_idx, g_col) not in vmerge_map:
                    vmerge_map[(r_idx, g_col)] = "continue"
            g_col += c_span

    is_dense = max_grid_cols >= 10 or is_nested

    for r_idx, row_cells in enumerate(rows_data):
        tr_el = table.rows[r_idx]._tr
        # Set row height if specified
        if r_idx < len(row_heights_pt) and row_heights_pt[r_idx]:
            trPr = tr_el.get_or_add_trPr()
            trH = trPr.find(qn("w:trHeight"))
            if trH is None:
                trH = OxmlElement("w:trHeight")
                trPr.append(trH)
            trH.set(qn("w:val"), str(max(200, pt_to_twips(float(row_heights_pt[r_idx])))))

        if has_complex_spans:
            # Ensure exact number of <w:tc> elements in this row matching row_cells
            existing_tcs = list(tr_el.findall(qn("w:tc")))
            while len(existing_tcs) < len(row_cells):
                new_tc = OxmlElement("w:tc")
                new_tc.append(OxmlElement("w:p"))
                tr_el.append(new_tc)
                existing_tcs.append(new_tc)
            while len(existing_tcs) > len(row_cells):
                rem = existing_tcs.pop()
                tr_el.remove(rem)

        from docx.table import _Cell

        g_col = 0
        tcs_in_row = list(tr_el.findall(qn("w:tc")))
        for c_idx, cell_data in enumerate(row_cells):
            if c_idx >= len(tcs_in_row):
                break
            tc_el = tcs_in_row[c_idx]
            cell = _Cell(tc_el, table)
            tcPr = tc_el.get_or_add_tcPr()

            c_span = max(1, int(cell_data.get("colSpan") or 1))
            if c_span > 1:
                gs = tcPr.find(qn("w:gridSpan"))
                if gs is None:
                    gs = OxmlElement("w:gridSpan")
                    tcPr.append(gs)
                gs.set(qn("w:val"), str(c_span))

            vm_state = vmerge_map.get((r_idx, g_col))
            if vm_state:
                vm = tcPr.find(qn("w:vMerge"))
                if vm is None:
                    vm = OxmlElement("w:vMerge")
                    tcPr.append(vm)
                if vm_state == "restart":
                    vm.set(qn("w:val"), "restart")
                elif qn("w:val") in vm.attrib:
                    del vm.attrib[qn("w:val")]

            if col_widths_pt and g_col < len(col_widths_pt):
                span_w_pt = sum(
                    float(col_widths_pt[min(len(col_widths_pt) - 1, g_col + k)] or 48.0)
                    for k in range(c_span)
                )
                tcW = tcPr.find(qn("w:tcW"))
                if tcW is None:
                    tcW = OxmlElement("w:tcW")
                    tcPr.insert(0, tcW)
                tcW.set(qn("w:w"), str(max(120, pt_to_twips(span_w_pt))))
                tcW.set(qn("w:type"), "dxa")

            v_align = cell_data.get("vAlign")
            if v_align in ("top", "center", "middle", "bottom"):
                va = tcPr.find(qn("w:vAlign"))
                if va is None:
                    va = OxmlElement("w:vAlign")
                    tcPr.append(va)
                va.set(qn("w:val"), "center" if v_align == "middle" else v_align)

            bg = cell_data.get("backgroundColor")
            if not bg and header_row and r_idx == 0 and not has_complex_spans:
                bg = "#EBF5FF"
            if bg:
                _set_cell_background(cell, bg)

            _set_cell_borders(cell, color_hex=border_color, sz_eighths=sz_eighths)
            cell_bdrs = cell_data.get("borders")
            if isinstance(cell_bdrs, dict):
                tcBorders = tcPr.find(qn("w:tcBorders"))
                if tcBorders is not None:
                    for edge in ("top", "left", "bottom", "right"):
                        edge_val = cell_bdrs.get(edge)
                        if edge_val in ("none", "nil", "dashed", "dotted", "double", "single"):
                            edge_el = tcBorders.find(qn(f"w:{edge}"))
                            if edge_el is not None:
                                edge_el.set(qn("w:val"), edge_val)

            if is_dense:
                _set_cell_margins(cell, 30, 30, 60, 60)
            else:
                _set_cell_margins(cell, 100, 100, 140, 140)

            p = cell.paragraphs[0]
            cell_align = cell_data.get("align", "left")
            p.alignment = ALIGN_MAP_TO_DOCX.get(cell_align, WD_ALIGN_PARAGRAPH.LEFT)
            _apply_openxml_paragraph_spacing(p, tbl_ls, 0.0, 0.0)

            text = "" if vm_state == "continue" else str(cell_data.get("text") or "")
            run = p.add_run(text)
            font_family, _ = normalize_font(cell_data.get("fontFamily"), default_font="Microsoft JhengHei")
            apply_run_rfonts(run, font_family)
            _set_run_font_size_half_pts(run, float(cell_data.get("fontSizePt", 9.0 if is_dense else 10.5) or 10.5))
            run.bold = bool(cell_data.get("bold", header_row and r_idx == 0 and not has_complex_spans))
            text_color = normalize_hex_color(cell_data.get("color"), "#0F172A")
            if text_color:
                rh = text_color.lstrip("#")
                run.font.color.rgb = RGBColor(int(rh[0:2], 16), int(rh[2:4], 16), int(rh[4:6], 16))

            # Serialize nested sub-tables (<w:tc><w:tbl>)
            sub_tables = cell_data.get("subTables") or []
            if sub_tables and vm_state != "continue":
                for sub_tbl in sub_tables:
                    if isinstance(sub_tbl, dict):
                        _populate_oxml_table(cell, sub_tbl, is_nested=True)

            g_col += c_span


def _write_table_block(document: Any, block: Dict[str, Any]) -> None:
    _populate_oxml_table(document, block, is_nested=False)


def _write_callout_block(document: Any, block: Dict[str, Any]) -> None:
    """
    Serialize a Callout / Code Block as a 1x1 bordered and shaded table (<w:tbl>)
    so both Microsoft Word and Google Docs preserve its exact box and accent border.
    """
    variant = block.get("variant", "info")
    palette = {
        "info": ("#F0F7FF", "#0775BF", "Microsoft JhengHei"),
        "warning": ("#FFFBEB", "#D97706", "Microsoft JhengHei"),
        "success": ("#ECFDF5", "#059669", "Microsoft JhengHei"),
        "code": ("#F8FAFC", "#334155", "Courier New"),
    }
    default_bg, default_border, default_font = palette.get(variant, palette["info"])
    bg_color = normalize_hex_color(block.get("backgroundColor"), default_bg) or default_bg
    border_color = normalize_hex_color(block.get("borderColor"), default_border) or default_border
    title = str(block.get("title") or "").strip()
    text = str(block.get("text") or "")
    cal_ls = round(max(1.0, min(3.0, float(block.get("lineSpacing", 1.5) or 1.5))), 2)
    cal_before = max(0.0, min(72.0, float(block.get("spaceBeforePt", 4.0) if block.get("spaceBeforePt") is not None else 4.0)))
    cal_after = max(0.0, min(72.0, float(block.get("spaceAfterPt", 8.0) if block.get("spaceAfterPt") is not None else 8.0)))

    table = document.add_table(rows=1, cols=1)
    # Tag the table XML with a custom attribute on tblPr/tblCaption so GoDOCXEDIT recognizes it on re-import
    tblPr = table._tbl.tblPr
    tblCaption = OxmlElement("w:tblCaption")
    tblCaption.set(
        qn("w:val"),
        f"GoDOCXEDIT_CALLOUT:{variant}:{cal_ls:.2f}:{int(round(cal_before))}:{int(round(cal_after))}",
    )
    tblPr.append(tblCaption)

    cell = table.cell(0, 0)
    _set_cell_background(cell, bg_color)
    _set_cell_borders(cell, color_hex="#CBD5E1", sz_eighths=6, left_sz_eighths=32, left_color_hex=border_color)
    _set_cell_margins(cell, 160, 160, 220, 220)

    p = cell.paragraphs[0]
    _apply_openxml_paragraph_spacing(p, cal_ls, 0.0, 3.0 if title else 0.0)

    if title:
        r_title = p.add_run(title)
        apply_run_rfonts(r_title, "Microsoft JhengHei")
        _set_run_font_size_half_pts(r_title, 11.0)
        r_title.bold = True
        bh = border_color.lstrip("#")
        r_title.font.color.rgb = RGBColor(int(bh[0:2], 16), int(bh[2:4], 16), int(bh[4:6], 16))
        p_body = cell.add_paragraph()
    else:
        p_body = p

    _apply_openxml_paragraph_spacing(p_body, cal_ls, 0.0, 0.0)
    r_body = p_body.add_run(text)
    font_family, _ = normalize_font(block.get("fontFamily"), default_font=default_font)
    apply_run_rfonts(r_body, font_family)
    _set_run_font_size_half_pts(r_body, 10.0 if variant == "code" else 10.5)
    r_body.font.color.rgb = RGBColor(0x1E, 0x29, 0x3B)


def _write_image_block(document: Any, block: Dict[str, Any]) -> None:
    data_url = str(block.get("dataUrl") or "")
    png_bytes, nat_w, nat_h, _ = data_url_to_png_bytes(data_url)
    width_px = int(block.get("widthPx") or min(520, nat_w))
    height_px = int(block.get("heightPx") or max(60, int(round(width_px * (nat_h / max(1, nat_w))))))

    p = document.add_paragraph()
    align = block.get("align", "center")
    p.alignment = ALIGN_MAP_TO_DOCX.get(align, WD_ALIGN_PARAGRAPH.CENTER)
    run = p.add_run()
    run.add_picture(
        io.BytesIO(png_bytes),
        width=Emu(px_to_emu(width_px)),
        height=Emu(px_to_emu(height_px)),
    )
    caption = str(block.get("caption") or "").strip()
    if caption:
        p_cap = document.add_paragraph()
        p_cap.alignment = ALIGN_MAP_TO_DOCX.get(align, WD_ALIGN_PARAGRAPH.CENTER)
        r_cap = p_cap.add_run(caption)
        apply_run_rfonts(r_cap, "Microsoft JhengHei")
        _set_run_font_size_half_pts(r_cap, 9.5)
        r_cap.italic = True
        r_cap.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)


_DRAWING_ID_SEQ = 5000


def _next_drawing_id() -> int:
    global _DRAWING_ID_SEQ
    _DRAWING_ID_SEQ += 1
    return _DRAWING_ID_SEQ


_DASH_TO_OXML: Dict[str, str] = {
    "solid": "solid",
    "dashed": "dash",
    "dotted": "sysDot",
}

_OXML_TO_DASH: Dict[str, str] = {
    "solid": "solid",
    "dash": "dashed",
    "lgdash": "dashed",
    "sysdash": "dashed",
    "dashdot": "dashed",
    "dot": "dotted",
    "sysdot": "dotted",
}

_ARROW_TO_OXML: Dict[str, str] = {
    "none": "none",
    "triangle": "triangle",
    "open": "arrow",
    "dot": "oval",
}

_OXML_TO_ARROW: Dict[str, str] = {
    "none": "none",
    "triangle": "triangle",
    "stealth": "triangle",
    "arrow": "open",
    "oval": "dot",
    "diamond": "triangle",
}

_ARROW_TO_VML: Dict[str, str] = {
    "none": "none",
    "triangle": "block",
    "open": "open",
    "dot": "oval",
}

_DASH_TO_VML: Dict[str, str] = {
    "solid": "solid",
    "dashed": "dash",
    "dotted": "dot",
}

_CJK_CHAR_RE = re.compile(r"[\u2e80-\u9fff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef]")


def _build_txbx_paragraphs_xml(
    text: str,
    cjk_font: str,
    latin_font: Optional[str],
    font_size_pt: float,
    bold: bool,
    italic: bool,
    color_hex: str,
    align: str,
) -> str:
    """Build valid <w:txbxContent> inner <w:p> XML with 4-slot <w:rFonts> and dual-script splitting."""
    jc_map = {"left": "left", "center": "center", "right": "right", "justify": "both"}
    jc_val = jc_map.get(align or "center", "center")
    sz_hp = str(pt_to_half_points(font_size_pt))
    clr_val = (normalize_hex_color(color_hex, "#1E293B") or "#1E293B").lstrip("#")
    safe_cjk, _ = normalize_font(cjk_font, default_font="Microsoft JhengHei")
    safe_lat = safe_cjk
    if latin_font:
        safe_lat, _ = normalize_font(latin_font, default_font=safe_cjk)

    b_xml = "<w:b/><w:bCs/>" if bold else ""
    i_xml = "<w:i/><w:iCs/>" if italic else ""

    lines = str(text or "").split("\n")
    p_xml_parts: List[str] = []
    for ln in lines:
        run_parts: List[str] = []
        if not ln:
            f_esc = html_lib.escape(safe_cjk)
            run_parts.append(
                f'<w:r><w:rPr>'
                f'<w:rFonts w:ascii="{f_esc}" w:hAnsi="{f_esc}" w:eastAsia="{f_esc}" w:cs="{f_esc}"/>'
                f'{b_xml}{i_xml}<w:color w:val="{clr_val}"/><w:sz w:val="{sz_hp}"/><w:szCs w:val="{sz_hp}"/>'
                f'</w:rPr><w:t></w:t></w:r>'
            )
        elif safe_cjk != safe_lat:
            seg_txt = ""
            seg_cjk: Optional[bool] = None
            for idx_c, ch in enumerate(ln):
                if ch in (" ", "\t"):
                    is_c = seg_cjk if seg_cjk is not None else bool(_CJK_CHAR_RE.match(ln[idx_c + 1 : idx_c + 2] or ""))
                else:
                    is_c = bool(_CJK_CHAR_RE.match(ch))
                if seg_cjk is None or is_c == seg_cjk:
                    seg_txt += ch
                    seg_cjk = is_c
                else:
                    ff = html_lib.escape(safe_cjk if seg_cjk else safe_lat)
                    t_esc = html_lib.escape(seg_txt)
                    run_parts.append(
                        f'<w:r><w:rPr>'
                        f'<w:rFonts w:ascii="{ff}" w:hAnsi="{ff}" w:eastAsia="{ff}" w:cs="{ff}"/>'
                        f'{b_xml}{i_xml}<w:color w:val="{clr_val}"/><w:sz w:val="{sz_hp}"/><w:szCs w:val="{sz_hp}"/>'
                        f'</w:rPr><w:t xml:space="preserve">{t_esc}</w:t></w:r>'
                    )
                    seg_txt = ch
                    seg_cjk = is_c
            if seg_txt:
                ff = html_lib.escape(safe_cjk if seg_cjk else safe_lat)
                t_esc = html_lib.escape(seg_txt)
                run_parts.append(
                    f'<w:r><w:rPr>'
                    f'<w:rFonts w:ascii="{ff}" w:hAnsi="{ff}" w:eastAsia="{ff}" w:cs="{ff}"/>'
                    f'{b_xml}{i_xml}<w:color w:val="{clr_val}"/><w:sz w:val="{sz_hp}"/><w:szCs w:val="{sz_hp}"/>'
                    f'</w:rPr><w:t xml:space="preserve">{t_esc}</w:t></w:r>'
                )
        else:
            f_esc = html_lib.escape(safe_cjk)
            t_esc = html_lib.escape(ln)
            run_parts.append(
                f'<w:r><w:rPr>'
                f'<w:rFonts w:ascii="{f_esc}" w:hAnsi="{f_esc}" w:eastAsia="{f_esc}" w:cs="{f_esc}"/>'
                f'{b_xml}{i_xml}<w:color w:val="{clr_val}"/><w:sz w:val="{sz_hp}"/><w:szCs w:val="{sz_hp}"/>'
                f'</w:rPr><w:t xml:space="preserve">{t_esc}</w:t></w:r>'
            )
        p_xml_parts.append(
            f'<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="264" w:lineRule="auto"/>'
            f'<w:jc w:val="{jc_val}"/></w:pPr>{"".join(run_parts)}</w:p>'
        )
    return "".join(p_xml_parts)


def _compute_elbow_vml_points(x1: int, y1: int, x2: int, y2: int) -> str:
    dx = abs(x2 - x1)
    dy = abs(y2 - y1)
    if dx >= dy:
        mx = int(round((x1 + x2) / 2.0))
        return f"{x1},{y1} {mx},{y1} {mx},{y2} {x2},{y2}"
    my = int(round((y1 + y2) / 2.0))
    return f"{x1},{y1} {x1},{my} {x2},{my} {x2},{y2}"


def _write_drawing_block(document: Any, block: Dict[str, Any]) -> None:
    """
    Serialize an inline DrawingBlock (14 geometric shapes + 4 connector/arrow types)
    as a native OpenXML DrawingML WordprocessingGroup (<wpg:wgp> + <wps:wsp>) inside
    <mc:AlternateContent><mc:Choice Requires="wpg"> with a geometrically equivalent
    VML <mc:Fallback><w:pict><v:group> for 100% Microsoft Word ∩ Google Docs compatibility.
    """
    canvas_w_px = max(120, int(round(float(block.get("widthPx") or 560))))
    canvas_h_px = max(80, int(round(float(block.get("heightPx") or 300))))
    canvas_w_emu = px_to_emu_exact(canvas_w_px)
    canvas_h_emu = px_to_emu_exact(canvas_h_px)
    canvas_w_pt = round(canvas_w_px * 0.75, 1)
    canvas_h_pt = round(canvas_h_px * 0.75, 1)

    align = str(block.get("align") or "center")
    bg_color_raw = str(block.get("backgroundColor") or "transparent").strip()
    bdr_color_raw = str(block.get("borderColor") or "transparent").strip()
    bg_hex = normalize_hex_color(bg_color_raw) if bg_color_raw.lower() not in ("", "none", "transparent") else None
    bdr_hex = normalize_hex_color(bdr_color_raw) if bdr_color_raw.lower() not in ("", "none", "transparent") else None
    caption = str(block.get("caption") or "").strip()

    shapes: List[Dict[str, Any]] = block.get("shapes") or []
    connectors: List[Dict[str, Any]] = block.get("connectors") or []

    # Compact lossless metadata for magnetic snap bindings and canvas styling
    meta_payload = {
        "v": 1,
        "w": canvas_w_px,
        "h": canvas_h_px,
        "align": align,
        "bg": bg_color_raw,
        "bdr": bdr_color_raw,
        "caption": caption,
        "shapes": [
            {
                "id": str(s.get("id") or ""),
                "kind": str(s.get("kind") or "rect"),
                "latinFontFamily": s.get("latinFontFamily"),
            }
            for s in shapes
        ],
        "connectors": [
            {
                "id": str(c.get("id") or ""),
                "routing": str(c.get("routing") or "straight"),
                "fromShapeId": c.get("fromShapeId"),
                "fromPort": c.get("fromPort"),
                "toShapeId": c.get("toShapeId"),
                "toPort": c.get("toPort"),
                "startArrow": str(c.get("startArrow") or "none"),
                "endArrow": str(c.get("endArrow") or "none"),
                "label": str(c.get("label") or ""),
                "labelFontFamily": c.get("labelFontFamily") or "Microsoft JhengHei",
                "labelFontSizePt": float(c.get("labelFontSizePt") or 9.5),
                "labelColor": c.get("labelColor") or "#1E293B",
            }
            for c in connectors
        ],
    }
    meta_b64 = base64.urlsafe_b64encode(
        json.dumps(meta_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    ).decode("ascii")
    descr_str = html_lib.escape(f"GoDOCXEDIT_DRAWING:{meta_b64}")

    doc_pr_id = _next_drawing_id()
    wsp_xml_list: List[str] = []
    vml_xml_list: List[str] = []

    # 1. Full-canvas bounding background rectangle so Word & Google Docs preserve exact canvas box
    bg_id = _next_drawing_id()
    bg_fill_xml = f'<a:solidFill><a:srgbClr val="{bg_hex.lstrip("#")}"/></a:solidFill>' if bg_hex else "<a:noFill/>"
    bg_ln_xml = (
        f'<a:ln w="{pt_to_emu(1.0)}"><a:solidFill><a:srgbClr val="{bdr_hex.lstrip("#")}"/></a:solidFill></a:ln>'
        if bdr_hex
        else '<a:ln w="0"><a:noFill/></a:ln>'
    )
    wsp_xml_list.append(
        f'<wps:wsp>'
        f'<wps:cNvPr id="{bg_id}" name="GoDOCXEDIT_CANVAS_BG"/>'
        f'<wps:cNvSpPr/>'
        f'<wps:spPr>'
        f'<a:xfrm><a:off x="0" y="0"/><a:ext cx="{canvas_w_emu}" cy="{canvas_h_emu}"/></a:xfrm>'
        f'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'
        f'{bg_fill_xml}{bg_ln_xml}'
        f'</wps:spPr>'
        f'<wps:bodyPr/>'
        f'</wps:wsp>'
    )
    vml_bg_fill = f'fillcolor="{bg_hex}" filled="t"' if bg_hex else 'filled="f"'
    vml_bg_stroke = f'strokecolor="{bdr_hex}" stroked="t" strokeweight="1pt"' if bdr_hex else 'stroked="f"'
    vml_xml_list.append(
        f'<v:rect style="position:absolute;left:0;top:0;width:{canvas_w_px};height:{canvas_h_px}" '
        f'{vml_bg_fill} {vml_bg_stroke}/>'
    )

    # 2. Geometric shapes (<wps:wsp> + VML fallback)
    valign_map = {"top": "t", "center": "ctr", "middle": "ctr", "bottom": "b"}
    for sh in shapes:
        sh_id_str = str(sh.get("id") or _new_id("sh"))
        sh_kind, _ = normalize_drawing_shape_kind(str(sh.get("kind") or "rect"))
        oxml_prst = "rect" if sh_kind == "textBox" else sh_kind
        x_px = int(round(float(sh.get("x") or 0)))
        y_px = int(round(float(sh.get("y") or 0)))
        w_px = max(12, int(round(float(sh.get("width") or 120))))
        h_px = max(12, int(round(float(sh.get("height") or 60))))
        rot_deg = float(sh.get("rotation") or 0.0)
        rot_attr = f' rot="{deg_to_openxml_rot(rot_deg)}"' if abs(rot_deg) > 0.05 else ""

        fill_raw = str(sh.get("fillColor") or ("transparent" if sh_kind == "textBox" else "#EBF5FF")).strip()
        fill_hex = normalize_hex_color(fill_raw) if fill_raw.lower() not in ("", "none", "transparent") else None
        stroke_raw = str(sh.get("strokeColor") or ("transparent" if sh_kind == "textBox" else "#0775BF")).strip()
        stroke_hex = normalize_hex_color(stroke_raw) if stroke_raw.lower() not in ("", "none", "transparent") else None
        stroke_w_pt = float(sh.get("strokeWidthPt") if sh.get("strokeWidthPt") is not None else (0.0 if sh_kind == "textBox" else 1.5))
        dash_key = str(sh.get("strokeDash") or "solid").lower()
        oxml_dash = _DASH_TO_OXML.get(dash_key, "solid")

        fill_xml = f'<a:solidFill><a:srgbClr val="{fill_hex.lstrip("#")}"/></a:solidFill>' if fill_hex else "<a:noFill/>"
        if stroke_hex and stroke_w_pt > 0:
            ln_xml = (
                f'<a:ln w="{pt_to_emu(stroke_w_pt)}">'
                f'<a:solidFill><a:srgbClr val="{stroke_hex.lstrip("#")}"/></a:solidFill>'
                f'<a:prstDash val="{oxml_dash}"/>'
                f'</a:ln>'
            )
        else:
            ln_xml = '<a:ln w="0"><a:noFill/></a:ln>'

        sh_text = str(sh.get("text") or "")
        sh_font = str(sh.get("fontFamily") or "Microsoft JhengHei")
        sh_latin = sh.get("latinFontFamily")
        sh_fs = float(sh.get("fontSizePt") or 11.0)
        sh_bold = bool(sh.get("bold", False))
        sh_italic = bool(sh.get("italic", False))
        sh_tcolor = str(sh.get("textColor") or "#1E293B")
        sh_talign = str(sh.get("textAlign") or "center")
        sh_valign = valign_map.get(str(sh.get("vAlign") or "center"), "ctr")

        txbx_xml = ""
        if sh_text or sh_kind == "textBox":
            p_inner = _build_txbx_paragraphs_xml(
                sh_text, sh_font, sh_latin, sh_fs, sh_bold, sh_italic, sh_tcolor, sh_talign
            )
            txbx_xml = f'<wps:txbx><w:txbxContent>{p_inner}</w:txbxContent></wps:txbx>'

        cnv_sp_pr = '<wps:cNvSpPr txBox="1"/>' if sh_kind == "textBox" else "<wps:cNvSpPr/>"
        wsp_num_id = _next_drawing_id()
        safe_name = html_lib.escape(f"GoDOCXEDIT_SHAPE:{sh_id_str}:{sh_kind}")

        wsp_xml_list.append(
            f'<wps:wsp>'
            f'<wps:cNvPr id="{wsp_num_id}" name="{safe_name}"/>'
            f'{cnv_sp_pr}'
            f'<wps:spPr>'
            f'<a:xfrm{rot_attr}>'
            f'<a:off x="{px_to_emu_exact(x_px)}" y="{px_to_emu_exact(y_px)}"/>'
            f'<a:ext cx="{px_to_emu_exact(w_px)}" cy="{px_to_emu_exact(h_px)}"/>'
            f'</a:xfrm>'
            f'<a:prstGeom prst="{oxml_prst}"><a:avLst/></a:prstGeom>'
            f'{fill_xml}{ln_xml}'
            f'</wps:spPr>'
            f'{txbx_xml}'
            f'<wps:bodyPr rot="0" vert="horz" wrap="square" lIns="45720" tIns="22860" rIns="45720" bIns="22860" anchor="{sh_valign}" anchorCtr="0"><a:noAutofit/></wps:bodyPr>'
            f'</wps:wsp>'
        )

        # VML Fallback shape
        vml_tag = "v:oval" if sh_kind == "ellipse" else ("v:roundrect" if sh_kind == "roundRect" else "v:rect")
        vml_rot = f"rotation:{int(round(rot_deg))};" if abs(rot_deg) > 0.05 else ""
        vml_fill = f'fillcolor="{fill_hex}" filled="t"' if fill_hex else 'filled="f"'
        vml_stroke = (
            f'strokecolor="{stroke_hex}" stroked="t" strokeweight="{stroke_w_pt:g}pt"'
            if (stroke_hex and stroke_w_pt > 0)
            else 'stroked="f"'
        )
        vml_tb = ""
        if sh_text:
            vml_p = _build_txbx_paragraphs_xml(
                sh_text, sh_font, sh_latin, sh_fs, sh_bold, sh_italic, sh_tcolor, sh_talign
            )
            vml_tb = f'<v:textbox inset="4pt,2pt,4pt,2pt"><w:txbxContent>{vml_p}</w:txbxContent></v:textbox>'
        vml_dash_el = f'<v:stroke dashstyle="{_DASH_TO_VML.get(dash_key, "solid")}"/>' if (stroke_hex and stroke_w_pt > 0) else ""
        vml_xml_list.append(
            f'<{vml_tag} style="position:absolute;left:{x_px};top:{y_px};width:{w_px};height:{h_px};{vml_rot}" '
            f'{vml_fill} {vml_stroke}>{vml_dash_el}{vml_tb}</{vml_tag}>'
        )

    # 3. Connectors & Arrows (<wps:wsp prst="line|bentConnector3"> + optional midpoint label <wps:wsp>)
    for conn in connectors:
        c_id_str = str(conn.get("id") or _new_id("conn"))
        routing = str(conn.get("routing") or "straight")
        x1 = int(round(float(conn.get("x1") or 0)))
        y1 = int(round(float(conn.get("y1") or 0)))
        x2 = int(round(float(conn.get("x2") or 100)))
        y2 = int(round(float(conn.get("y2") or 0)))

        min_x = min(x1, x2)
        min_y = min(y1, y2)
        dx = abs(x2 - x1)
        dy = abs(y2 - y1)
        if dx == 0 and dy == 0:
            dx = 24
        flip_attrs = ""
        if x2 < x1:
            flip_attrs += ' flipH="1"'
        if y2 < y1:
            flip_attrs += ' flipV="1"'

        c_stroke_hex = normalize_hex_color(str(conn.get("strokeColor") or "#0775BF"), "#0775BF") or "#0775BF"
        c_stroke_w_pt = max(0.5, float(conn.get("strokeWidthPt") or 2.0))
        c_dash = str(conn.get("strokeDash") or "solid").lower()
        c_oxml_dash = _DASH_TO_OXML.get(c_dash, "solid")
        s_arrow = _ARROW_TO_OXML.get(str(conn.get("startArrow") or "none").lower(), "none")
        e_arrow = _ARROW_TO_OXML.get(str(conn.get("endArrow") or "none").lower(), "none")

        head_xml = f'<a:headEnd type="{s_arrow}" w="med" len="med"/>' if s_arrow != "none" else ""
        tail_xml = f'<a:tailEnd type="{e_arrow}" w="med" len="med"/>' if e_arrow != "none" else ""

        if routing == "elbow" and dx > 0 and dy > 0:
            prst_xml = '<a:prstGeom prst="bentConnector3"><a:avLst><a:gd name="adj1" fmla="val 50000"/></a:avLst></a:prstGeom>'
        else:
            prst_xml = '<a:prstGeom prst="line"><a:avLst/></a:prstGeom>'

        conn_num_id = _next_drawing_id()
        safe_cname = html_lib.escape(f"GoDOCXEDIT_CONN:{c_id_str}:{routing}")
        wsp_xml_list.append(
            f'<wps:wsp>'
            f'<wps:cNvPr id="{conn_num_id}" name="{safe_cname}"/>'
            f'<wps:cNvSpPr/>'
            f'<wps:spPr>'
            f'<a:xfrm{flip_attrs}>'
            f'<a:off x="{px_to_emu_exact(min_x)}" y="{px_to_emu_exact(min_y)}"/>'
            f'<a:ext cx="{px_to_emu_exact(dx)}" cy="{px_to_emu_exact(dy)}"/>'
            f'</a:xfrm>'
            f'{prst_xml}'
            f'<a:ln w="{pt_to_emu(c_stroke_w_pt)}">'
            f'<a:solidFill><a:srgbClr val="{c_stroke_hex.lstrip("#")}"/></a:solidFill>'
            f'<a:prstDash val="{c_oxml_dash}"/>'
            f'{head_xml}{tail_xml}'
            f'</a:ln>'
            f'</wps:spPr>'
            f'<wps:bodyPr/>'
            f'</wps:wsp>'
        )

        # VML fallback line/polyline
        vml_sa = _ARROW_TO_VML.get(str(conn.get("startArrow") or "none").lower(), "none")
        vml_ea = _ARROW_TO_VML.get(str(conn.get("endArrow") or "none").lower(), "none")
        vml_st_attrs = f'dashstyle="{_DASH_TO_VML.get(c_dash, "solid")}"'
        if vml_sa != "none":
            vml_st_attrs += f' startarrow="{vml_sa}"'
        if vml_ea != "none":
            vml_st_attrs += f' endarrow="{vml_ea}"'
        if routing == "elbow" and dx > 0 and dy > 0:
            pts = _compute_elbow_vml_points(x1, y1, x2, y2)
            vml_xml_list.append(
                f'<v:polyline points="{pts}" filled="f" strokecolor="{c_stroke_hex}" strokeweight="{c_stroke_w_pt:g}pt">'
                f'<v:stroke {vml_st_attrs}/></v:polyline>'
            )
        else:
            vml_xml_list.append(
                f'<v:line from="{x1},{y1}" to="{x2},{y2}" strokecolor="{c_stroke_hex}" strokeweight="{c_stroke_w_pt:g}pt">'
                f'<v:stroke {vml_st_attrs}/></v:line>'
            )

        # Optional connector midpoint label as a clean white pill textbox
        c_label = str(conn.get("label") or "").strip()
        if c_label:
            lbl_w = max(48, min(180, len(c_label) * 14 + 18))
            lbl_h = 22
            mx = int(round((x1 + x2) / 2.0 - lbl_w / 2.0))
            my = int(round((y1 + y2) / 2.0 - lbl_h / 2.0))
            mx = max(0, min(canvas_w_px - lbl_w, mx))
            my = max(0, min(canvas_h_px - lbl_h, my))
            lbl_font = str(conn.get("labelFontFamily") or "Microsoft JhengHei")
            lbl_fs = float(conn.get("labelFontSizePt") or 9.5)
            lbl_clr = str(conn.get("labelColor") or "#1E293B")
            lbl_p = _build_txbx_paragraphs_xml(c_label, lbl_font, None, lbl_fs, False, False, lbl_clr, "center")
            lbl_num_id = _next_drawing_id()
            safe_lname = html_lib.escape(f"GoDOCXEDIT_CONN_LABEL:{c_id_str}")
            wsp_xml_list.append(
                f'<wps:wsp>'
                f'<wps:cNvPr id="{lbl_num_id}" name="{safe_lname}"/>'
                f'<wps:cNvSpPr txBox="1"/>'
                f'<wps:spPr>'
                f'<a:xfrm><a:off x="{px_to_emu_exact(mx)}" y="{px_to_emu_exact(my)}"/><a:ext cx="{px_to_emu_exact(lbl_w)}" cy="{px_to_emu_exact(lbl_h)}"/></a:xfrm>'
                f'<a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom>'
                f'<a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>'
                f'<a:ln w="0"><a:noFill/></a:ln>'
                f'</wps:spPr>'
                f'<wps:txbx><w:txbxContent>{lbl_p}</w:txbxContent></wps:txbx>'
                f'<wps:bodyPr rot="0" vert="horz" wrap="none" lIns="18288" tIns="9144" rIns="18288" bIns="9144" anchor="ctr" anchorCtr="0"><a:noAutofit/></wps:bodyPr>'
                f'</wps:wsp>'
            )

    # Assemble <mc:AlternateContent> with DrawingML Choice + VML Fallback
    alt_xml = (
        f'<mc:AlternateContent '
        f'xmlns:mc="{OXML_NS["mc"]}" '
        f'xmlns:w="{OXML_NS["w"]}" '
        f'xmlns:wp="{OXML_NS["wp"]}" '
        f'xmlns:a="{OXML_NS["a"]}" '
        f'xmlns:wpg="{OXML_NS["wpg"]}" '
        f'xmlns:wps="{OXML_NS["wps"]}" '
        f'xmlns:v="{OXML_NS["v"]}" '
        f'xmlns:o="{OXML_NS["o"]}">'
        f'<mc:Choice Requires="wpg">'
        f'<w:drawing>'
        f'<wp:inline distT="0" distB="0" distL="0" distR="0">'
        f'<wp:extent cx="{canvas_w_emu}" cy="{canvas_h_emu}"/>'
        f'<wp:effectExtent l="0" t="0" r="0" b="0"/>'
        f'<wp:docPr id="{doc_pr_id}" name="GoDOCXEDIT Drawing {doc_pr_id}" descr="{descr_str}"/>'
        f'<wp:cNvGraphicFramePr/>'
        f'<a:graphic>'
        f'<a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup">'
        f'<wpg:wgp>'
        f'<wpg:cNvGrpSpPr/>'
        f'<wpg:grpSpPr>'
        f'<a:xfrm>'
        f'<a:off x="0" y="0"/>'
        f'<a:ext cx="{canvas_w_emu}" cy="{canvas_h_emu}"/>'
        f'<a:chOff x="0" y="0"/>'
        f'<a:chExt cx="{canvas_w_emu}" cy="{canvas_h_emu}"/>'
        f'</a:xfrm>'
        f'</wpg:grpSpPr>'
        f'{"".join(wsp_xml_list)}'
        f'</wpg:wgp>'
        f'</a:graphicData>'
        f'</a:graphic>'
        f'</wp:inline>'
        f'</w:drawing>'
        f'</mc:Choice>'
        f'<mc:Fallback>'
        f'<w:pict>'
        f'<v:group id="GoDOCXEDIT_VML_{doc_pr_id}" '
        f'style="width:{canvas_w_pt:g}pt;height:{canvas_h_pt:g}pt" '
        f'coordorigin="0,0" coordsize="{canvas_w_px},{canvas_h_px}">'
        f'{"".join(vml_xml_list)}'
        f'</v:group>'
        f'</w:pict>'
        f'</mc:Fallback>'
        f'</mc:AlternateContent>'
    )

    p = document.add_paragraph()
    p.alignment = ALIGN_MAP_TO_DOCX.get(align, WD_ALIGN_PARAGRAPH.CENTER)
    sp_before = float(block.get("spaceBeforePt") if block.get("spaceBeforePt") is not None else 6.0)
    sp_after = float(block.get("spaceAfterPt") if block.get("spaceAfterPt") is not None else 8.0)
    _apply_openxml_paragraph_spacing(p, 1.15, sp_before, sp_after)
    r = p.add_run()
    r._r.append(parse_xml(alt_xml))

    if caption:
        p_cap = document.add_paragraph()
        p_cap.alignment = ALIGN_MAP_TO_DOCX.get(align, WD_ALIGN_PARAGRAPH.CENTER)
        r_cap = p_cap.add_run(caption)
        apply_run_rfonts(r_cap, "Microsoft JhengHei")
        _set_run_font_size_half_pts(r_cap, 9.5)
        r_cap.italic = True
        r_cap.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)


def _build_oxml_toc_run(
    text: Optional[str] = None,
    *,
    font_family: str = "Microsoft JhengHei",
    font_pt: float = 10.5,
    bold: bool = False,
    color_hex: Optional[str] = None,
    color_auto: bool = True,
    fld_char_type: Optional[str] = None,
    instr_text: Optional[str] = None,
    is_tab: bool = False,
) -> Any:
    """Construct a clean OpenXML <w:r> element for native TOC fields and hyperlink entries."""
    r_el = OxmlElement("w:r")
    rPr = OxmlElement("w:rPr")
    safe_font, _ = normalize_font(font_family, default_font="Microsoft JhengHei")
    _set_oxml_rpr_four_slot_fonts(rPr, safe_font, safe_font)
    half_pts = str(pt_to_half_points(font_pt))
    sz = OxmlElement("w:sz")
    sz.set(qn("w:val"), half_pts)
    szCs = OxmlElement("w:szCs")
    szCs.set(qn("w:val"), half_pts)
    rPr.append(sz)
    rPr.append(szCs)
    if bold:
        rPr.append(OxmlElement("w:b"))
    norm_clr = normalize_hex_color(color_hex)
    if norm_clr and not (color_auto and norm_clr == "#000000"):
        clr = OxmlElement("w:color")
        clr.set(qn("w:val"), norm_clr.lstrip("#"))
        rPr.append(clr)
    r_el.append(rPr)

    if fld_char_type:
        fc = OxmlElement("w:fldChar")
        fc.set(qn("w:fldCharType"), fld_char_type)
        r_el.append(fc)
    elif instr_text is not None:
        it = OxmlElement("w:instrText")
        it.set(qn("xml:space"), "preserve")
        it.text = instr_text
        r_el.append(it)
    elif is_tab:
        r_el.append(OxmlElement("w:tab"))
    elif text is not None:
        t_el = OxmlElement("w:t")
        if text.startswith(" ") or text.endswith(" "):
            t_el.set(qn("xml:space"), "preserve")
        t_el.text = text
        r_el.append(t_el)
    return r_el


def _write_toc_block(
    document: Any,
    block: Dict[str, Any],
    all_blocks: List[Dict[str, Any]],
    heading_anchor_map: Optional[Dict[int, str]] = None,
    usable_w_twips: int = 9026,
) -> None:
    """
    Serialize a TocBlock as a genuine native WordprocessingML Table of Contents
    (TOCHeading + TOC1..4 paragraphs + TOC field code + <w:hyperlink w:anchor> + PAGEREF)
    for 100% interactive compatibility in both Microsoft Word and Google Docs.
    """
    title = str(block.get("title") or "文件目錄 / Table of Contents")
    toc_mode = str(block.get("mode") or ("imported" if block.get("entries") else "dynamic"))
    entries = block.get("entries") or []

    # 1. TOC Heading paragraph (styled as native Word TOCHeading)
    p_title = document.add_paragraph()
    pPr_t = p_title._p.get_or_add_pPr()
    pStyle_t = OxmlElement("w:pStyle")
    pStyle_t.set(qn("w:val"), "TOCHeading")
    pPr_t.insert(0, pStyle_t)

    title_align = str(block.get("titleAlign") or "left")
    p_title.alignment = ALIGN_MAP_TO_DOCX.get(title_align, WD_ALIGN_PARAGRAPH.LEFT)
    _apply_openxml_paragraph_spacing(p_title, 1.15, 6.0, 4.0)

    title_font = str(block.get("titleFontFamily") or "Microsoft JhengHei")
    title_pt = float(block.get("titleFontSizePt") or 12.0)
    title_bold = bool(block.get("titleBold")) if "titleBold" in block else (toc_mode != "imported")
    title_color = block.get("titleColor") if "titleColor" in block else ("#0775BF" if toc_mode != "imported" else "#000000")
    title_color_auto = bool(block.get("titleColorAuto", toc_mode == "imported"))

    r0 = p_title.add_run(title)
    safe_title_font, _ = normalize_font(title_font, default_font="Microsoft JhengHei")
    apply_run_rfonts(r0, safe_title_font)
    _set_run_font_size_half_pts(r0, title_pt)
    if title_bold:
        r0.bold = True
    norm_t_clr = normalize_hex_color(title_color)
    if norm_t_clr and not (title_color_auto and norm_t_clr == "#000000"):
        raw_hex = norm_t_clr.lstrip("#")
        r0.font.color.rgb = RGBColor(int(raw_hex[0:2], 16), int(raw_hex[2:4], 16), int(raw_hex[4:6], 16))

    # 2. Resolve TOC entries (imported preserved entries vs dynamic H1~H4 scan)
    resolved_entries: List[Dict[str, Any]] = []
    if toc_mode == "imported" and entries:
        for entry in entries:
            e_text = str(entry.get("text") or "").strip()
            if not e_text:
                continue
            resolved_entries.append(
                {
                    "text": e_text,
                    "pageNumber": str(entry.get("pageNumber") or "").strip(),
                    "level": max(1, min(4, int(entry.get("level") or 1))),
                    "anchor": str(entry.get("anchor") or "").strip() or None,
                    "fontFamily": entry.get("fontFamily") or block.get("entryFontFamily") or safe_title_font,
                    "fontSizePt": float(entry.get("fontSizePt") or block.get("entryFontSizePt") or (10.5 if int(entry.get("level") or 1) == 1 else 10.0)),
                    "bold": bool(entry.get("bold", False)),
                    "color": entry.get("color"),
                    "colorAuto": bool(entry.get("colorAuto", True)),
                }
            )
    else:
        headings = [
            b for b in all_blocks
            if isinstance(b, dict) and b.get("type") == "paragraph" and str(b.get("style", "")).startswith("Heading ")
        ]
        for h in headings:
            style = str(h.get("style", "Heading 1"))
            level = int(style[-1]) if style[-1].isdigit() else 1
            text = "".join(str(r.get("text") or "") for r in (h.get("runs") or [])).strip()
            if not text:
                continue
            anchor = str(h.get("bookmarkId") or "").strip() or (heading_anchor_map.get(id(h)) if heading_anchor_map else None)
            resolved_entries.append(
                {
                    "text": text,
                    "pageNumber": "",
                    "level": max(1, min(4, level)),
                    "anchor": anchor,
                    "fontFamily": "Microsoft JhengHei",
                    "fontSizePt": 10.5 if level == 1 else 10.0,
                    "bold": level == 1,
                    "color": None,
                    "colorAuto": True,
                }
            )

    max_lvl = max((e["level"] for e in resolved_entries), default=3)
    toc_depth = 4 if max_lvl >= 4 else 3
    toc_instr = f' TOC \\o "1-{toc_depth}" \\h \\z \\u '

    # 3. Empty dynamic TOC fallback (still emits valid TOC field so Word/Google Docs & round-trip recognize it)
    if not resolved_entries:
        p_empty = document.add_paragraph()
        pPr_e = p_empty._p.get_or_add_pPr()
        pStyle_e = OxmlElement("w:pStyle")
        pStyle_e.set(qn("w:val"), "TOC1")
        pPr_e.insert(0, pStyle_e)
        p_empty._p.append(_build_oxml_toc_run(fld_char_type="begin", font_pt=10.0))
        p_empty._p.append(_build_oxml_toc_run(instr_text=toc_instr, font_pt=10.0))
        p_empty._p.append(_build_oxml_toc_run(fld_char_type="separate", font_pt=10.0))
        p_empty._p.append(
            _build_oxml_toc_run(
                "(尚無 H1~H4 標題段落 / No Heading 1-4 paragraphs found)",
                font_family="Microsoft JhengHei",
                font_pt=10.0,
            )
        )
        p_empty._p.append(_build_oxml_toc_run(fld_char_type="end", font_pt=10.0))
        return

    # 4. Write native TOC1..TOC4 paragraphs wrapped in a standard TOC field with clickable hyperlinks & PAGEREF
    for idx, entry in enumerate(resolved_entries):
        e_lvl = entry["level"]
        e_text = entry["text"]
        e_page = entry["pageNumber"]
        e_anchor = entry["anchor"]
        e_font = str(entry.get("fontFamily") or "Microsoft JhengHei")
        e_pt = float(entry.get("fontSizePt") or (10.5 if e_lvl == 1 else 10.0))
        e_bold = bool(entry.get("bold", False))
        e_clr = entry.get("color")
        e_clr_auto = bool(entry.get("colorAuto", True))

        p_item = document.add_paragraph()
        pPr = p_item._p.get_or_add_pPr()
        pStyle = OxmlElement("w:pStyle")
        pStyle.set(qn("w:val"), f"TOC{e_lvl}")
        pPr.insert(0, pStyle)

        _apply_openxml_paragraph_spacing(p_item, 1.15, 1.0, 1.0)
        if e_lvl > 1:
            p_item.paragraph_format.left_indent = Twips(pt_to_twips((e_lvl - 1) * 14.0))

        # Explicit right-aligned dot-leader tab stop matching printable width
        tabs_el = OxmlElement("w:tabs")
        tab_el = OxmlElement("w:tab")
        tab_el.set(qn("w:val"), "right")
        tab_el.set(qn("w:leader"), "dot")
        tab_el.set(qn("w:pos"), str(int(round(usable_w_twips))))
        tabs_el.append(tab_el)
        pPr.append(tabs_el)

        # Open outer TOC field on the first entry
        if idx == 0:
            p_item._p.append(_build_oxml_toc_run(fld_char_type="begin", font_family=e_font, font_pt=e_pt))
            p_item._p.append(_build_oxml_toc_run(instr_text=toc_instr, font_family=e_font, font_pt=e_pt))
            p_item._p.append(_build_oxml_toc_run(fld_char_type="separate", font_family=e_font, font_pt=e_pt))

        if e_anchor:
            hl_el = OxmlElement("w:hyperlink")
            hl_el.set(qn("w:anchor"), e_anchor)
            hl_el.set(qn("w:history"), "1")
            hl_el.append(
                _build_oxml_toc_run(
                    e_text,
                    font_family=e_font,
                    font_pt=e_pt,
                    bold=e_bold,
                    color_hex=e_clr,
                    color_auto=e_clr_auto,
                )
            )
            if e_page or toc_mode == "dynamic":
                hl_el.append(_build_oxml_toc_run(is_tab=True, font_family=e_font, font_pt=e_pt))
                hl_el.append(_build_oxml_toc_run(fld_char_type="begin", font_family=e_font, font_pt=e_pt))
                hl_el.append(
                    _build_oxml_toc_run(
                        instr_text=f" PAGEREF {e_anchor} \\h ",
                        font_family=e_font,
                        font_pt=e_pt,
                    )
                )
                hl_el.append(_build_oxml_toc_run(fld_char_type="separate", font_family=e_font, font_pt=e_pt))
                hl_el.append(
                    _build_oxml_toc_run(
                        e_page or "1",
                        font_family=e_font,
                        font_pt=e_pt,
                        bold=e_bold,
                        color_hex=e_clr,
                        color_auto=e_clr_auto,
                    )
                )
                hl_el.append(_build_oxml_toc_run(fld_char_type="end", font_family=e_font, font_pt=e_pt))
            p_item._p.append(hl_el)
        else:
            p_item._p.append(
                _build_oxml_toc_run(
                    e_text,
                    font_family=e_font,
                    font_pt=e_pt,
                    bold=e_bold,
                    color_hex=e_clr,
                    color_auto=e_clr_auto,
                )
            )
            if e_page:
                p_item._p.append(_build_oxml_toc_run(is_tab=True, font_family=e_font, font_pt=e_pt))
                p_item._p.append(
                    _build_oxml_toc_run(
                        e_page,
                        font_family=e_font,
                        font_pt=e_pt,
                        bold=e_bold,
                        color_hex=e_clr,
                        color_auto=e_clr_auto,
                    )
                )

        # Close outer TOC field on the last entry
        if idx == len(resolved_entries) - 1:
            p_item._p.append(_build_oxml_toc_run(fld_char_type="end", font_family=e_font, font_pt=e_pt))


# ============================================================================
# Load .docx (OpenXML WordprocessingML) -> DocumentModel AST
# ============================================================================

def _get_section_orientation(section: Any) -> str:
    w_mm = twips_to_mm(section.page_width.twips) if section.page_width else 210.0
    h_mm = twips_to_mm(section.page_height.twips) if section.page_height else 297.0
    if section.orientation == WD_ORIENT.LANDSCAPE or w_mm > h_mm:
        return "landscape"
    return "portrait"


def _strip_alternate_content_fallbacks(root_el: Any) -> None:
    """Remove <mc:Fallback> inside <mc:AlternateContent> so modern <mc:Choice> and VML <mc:Fallback> are not double-counted."""
    mc_ns = "http://schemas.openxmlformats.org/markup-compatibility/2006"
    for alt in list(root_el.iter(f"{{{mc_ns}}}AlternateContent")):
        choices = list(alt.findall(f"{{{mc_ns}}}Choice"))
        if choices:
            for fb in list(alt.findall(f"{{{mc_ns}}}Fallback")):
                alt.remove(fb)


def _build_style_map(document: Any) -> Dict[str, Dict[str, Any]]:
    """Build a map of styleId -> {name, mapped_style, outline_lvl, has_num_pr, jc, font_pt, font_ea, bold, line_spacing, space_before_pt, space_after_pt, is_toc, toc_level}."""
    style_info: Dict[str, Dict[str, Any]] = {}
    try:
        styles_el = document.styles.element
    except Exception:
        return style_info

    dd_ea_vals = oxml_xpath(styles_el, "./w:docDefaults/w:rPrDefault/w:rPr/w:rFonts/@w:eastAsia")
    dd_font_ea = dd_ea_vals[0] if dd_ea_vals else None
    dd_sz_vals = oxml_xpath(styles_el, "./w:docDefaults/w:rPrDefault/w:rPr/w:sz/@w:val")
    dd_font_pt = half_points_to_pt(int(dd_sz_vals[0])) if dd_sz_vals and str(dd_sz_vals[0]).isdigit() else None

    dd_after_vals = oxml_xpath(styles_el, "./w:docDefaults/w:pPrDefault/w:pPr/w:spacing/@w:after")
    dd_after_pt = twips_to_pt(int(dd_after_vals[0])) if dd_after_vals and str(dd_after_vals[0]).lstrip("-").isdigit() else 0.0
    dd_before_vals = oxml_xpath(styles_el, "./w:docDefaults/w:pPrDefault/w:pPr/w:spacing/@w:before")
    dd_before_pt = twips_to_pt(int(dd_before_vals[0])) if dd_before_vals and str(dd_before_vals[0]).lstrip("-").isdigit() else 0.0
    dd_line_vals = oxml_xpath(styles_el, "./w:docDefaults/w:pPrDefault/w:pPr/w:spacing/@w:line")
    dd_line_spacing = round(max(1.0, min(3.0, int(dd_line_vals[0]) / 240.0)), 2) if dd_line_vals and str(dd_line_vals[0]).isdigit() else 1.15

    for s_el in oxml_xpath(styles_el, "./w:style"):
        s_id = s_el.get(qn("w:styleId")) or ""
        if not s_id:
            continue
        s_type = s_el.get(qn("w:type")) or "paragraph"
        is_default_style = s_el.get(qn("w:default")) in ("1", "true")
        names = oxml_xpath(s_el, "./w:name/@w:val")
        s_name = (names[0] if names else s_id).strip()
        s_name_lower = s_name.lower()

        ol_vals = oxml_xpath(s_el, "./w:pPr/w:outlineLvl/@w:val")
        outline_lvl: Optional[int] = None
        if ol_vals and str(ol_vals[0]).isdigit():
            outline_lvl = int(ol_vals[0])

        has_num_pr = bool(oxml_xpath(s_el, "./w:pPr/w:numPr/w:numId"))
        jc_vals = oxml_xpath(s_el, "./w:pPr/w:jc/@w:val")
        jc = jc_vals[0] if jc_vals else None
        sz_vals = oxml_xpath(s_el, "./w:rPr/w:sz/@w:val")
        font_pt = half_points_to_pt(int(sz_vals[0])) if sz_vals and str(sz_vals[0]).isdigit() else dd_font_pt
        s_ea_vals = oxml_xpath(s_el, "./w:rPr/w:rFonts/@w:eastAsia")
        font_ea = s_ea_vals[0] if s_ea_vals else dd_font_ea
        is_bold = bool(oxml_xpath(s_el, "./w:rPr/w:b[not(@w:val='0' or @w:val='false')]"))

        s_line, s_before, s_after = _extract_openxml_paragraph_spacing(
            s_el,
            default_font_pt=float(font_pt or 11.0),
            default_line_spacing=dd_line_spacing,
            default_before_pt=dd_before_pt,
            default_after_pt=dd_after_pt,
        )

        is_toc = False
        toc_level = 1
        m_toc = re.match(r"^toc\s*(\d+)?$", s_name_lower)
        if s_name_lower in ("toc heading", "目錄標題") or s_id.lower() == "tocheading":
            is_toc = True
            toc_level = 0
        elif m_toc or s_name_lower.startswith("toc "):
            is_toc = True
            if m_toc and m_toc.group(1):
                toc_level = max(1, min(4, int(m_toc.group(1))))

        mapped_style = "Normal"
        if s_name_lower in ("heading 1", "heading1", "標題 1", "标题 1"):
            mapped_style = "Heading 1"
        elif s_name_lower in ("heading 2", "heading2", "標題 2", "标题 2"):
            mapped_style = "Heading 2"
        elif s_name_lower in ("heading 3", "heading3", "標題 3", "标题 3"):
            mapped_style = "Heading 3"
        elif s_name_lower in ("heading 4", "heading4", "標題 4", "标题 4"):
            mapped_style = "Heading 4"
        elif s_name_lower in ("subtitle", "副標題", "副标题"):
            mapped_style = "Subtitle"
        elif s_name_lower in ("title", "標題", "标题"):
            # If Title has outlineLvl=0 or numPr (like chapter headings in Chinese novels), map to Heading 1 so it populates Outline & TOC
            if outline_lvl is not None and 0 <= outline_lvl <= 3:
                mapped_style = f"Heading {outline_lvl + 1}"
            elif has_num_pr:
                mapped_style = "Heading 1"
            else:
                mapped_style = "Title"
        elif outline_lvl is not None and 0 <= outline_lvl <= 3 and not is_toc:
            mapped_style = f"Heading {outline_lvl + 1}"

        entry = {
            "styleId": s_id,
            "name": s_name,
            "mapped_style": mapped_style,
            "outline_lvl": outline_lvl,
            "has_num_pr": has_num_pr,
            "jc": jc,
            "font_pt": font_pt,
            "font_ea": font_ea,
            "bold": is_bold,
            "line_spacing": s_line,
            "space_before_pt": s_before,
            "space_after_pt": s_after,
            "is_toc": is_toc,
            "toc_level": toc_level,
        }
        style_info[s_id] = entry
        if s_type == "paragraph" and (is_default_style or s_name_lower in ("normal", "內文", "正文")):
            style_info.setdefault("Normal", entry)
    return style_info


def _is_toc_paragraph(p_el: Any, style_info_map: Dict[str, Dict[str, Any]]) -> bool:
    style_vals = oxml_xpath(p_el, "./w:pPr/w:pStyle/@w:val")
    s_id = style_vals[0] if style_vals else ""
    s_meta = style_info_map.get(s_id, {})
    if s_meta.get("is_toc"):
        return True
    instr_texts = "".join(oxml_xpath(p_el, ".//w:instrText/text()")).upper()
    if "TOC " in instr_texts or "PAGEREF _TOC" in instr_texts:
        return True
    anchors = oxml_xpath(p_el, "./w:hyperlink/@w:anchor")
    if anchors and str(anchors[0]).startswith("_Toc"):
        return True
    return False


def _parse_toc_entry_paragraph(p_el: Any, style_info_map: Dict[str, Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    style_vals = oxml_xpath(p_el, "./w:pPr/w:pStyle/@w:val")
    s_id = style_vals[0] if style_vals else ""
    s_meta = style_info_map.get(s_id, {})
    raw_lvl = s_meta.get("toc_level")
    level = int(raw_lvl) if raw_lvl is not None else 1
    if level == 0:
        return None

    anchors = oxml_xpath(p_el, ".//w:hyperlink/@w:anchor")
    anchor = str(anchors[0]) if anchors else None
    if not anchor:
        instr_all = "".join(oxml_xpath(p_el, ".//w:instrText/text()"))
        m_ref = re.search(r"PAGEREF\s+(_Toc\w+)", instr_all, re.I)
        if m_ref:
            anchor = m_ref.group(1)

    # Walk all <w:r> inside p_el (including inside <w:hyperlink>) to split title vs page number around tabs/PAGEREF
    segments: List[str] = []
    cur_seg: List[str] = []
    first_font: Optional[str] = None
    first_pt: Optional[float] = None
    first_bold: Optional[bool] = None
    first_color: Optional[str] = None
    first_color_auto: bool = True

    for r_el in oxml_xpath(p_el, ".//w:r"):
        if oxml_xpath(r_el, "./w:fldChar") or oxml_xpath(r_el, "./w:instrText"):
            if cur_seg:
                segments.append("".join(cur_seg))
                cur_seg = []
            continue
        r_txt_chunks: List[str] = []
        for child in r_el.iterchildren():
            ctag = etree.QName(child).localname
            if ctag == "tab":
                if cur_seg:
                    segments.append("".join(cur_seg))
                    cur_seg = []
            elif ctag == "t" and child.text:
                cur_seg.append(child.text)
                r_txt_chunks.append(child.text)
        if first_font is None and "".join(r_txt_chunks).strip():
            f_ea = oxml_xpath(r_el, "./w:rPr/w:rFonts/@w:eastAsia")
            f_ascii = oxml_xpath(r_el, "./w:rPr/w:rFonts/@w:ascii")
            raw_f = (f_ea[0] if f_ea else None) or (f_ascii[0] if f_ascii else None) or s_meta.get("font_ea")
            if raw_f:
                first_font, _ = normalize_font(raw_f, default_font="Microsoft JhengHei")
            sz_vals = oxml_xpath(r_el, "./w:rPr/w:sz/@w:val")
            if sz_vals and str(sz_vals[0]).isdigit():
                first_pt = half_points_to_pt(int(sz_vals[0]))
            elif s_meta.get("font_pt"):
                first_pt = float(s_meta["font_pt"])
            r_b = oxml_xpath(r_el, "./w:rPr/w:b")
            if r_b:
                first_bold = bool(oxml_xpath(r_el, "./w:rPr/w:b[not(@w:val='0' or @w:val='false')]"))
            else:
                first_bold = bool(s_meta.get("bold", False))
            clr_vals = oxml_xpath(r_el, "./w:rPr/w:color/@w:val")
            raw_c = clr_vals[0] if clr_vals else None
            if raw_c and str(raw_c).strip().lower() not in ("auto", "none", "transparent", "inherit"):
                first_color = normalize_hex_color(raw_c)
                first_color_auto = False
            else:
                first_color = "#000000"
                first_color_auto = True

    if cur_seg:
        segments.append("".join(cur_seg))

    clean_segs = [s.strip() for s in segments if s.strip()]
    if not clean_segs:
        return None

    page_num = ""
    if len(clean_segs) >= 2 and re.match(r"^[\dIVXLCDMivxlcdm\-]+$", clean_segs[-1]):
        page_num = clean_segs[-1]
        title_parts = clean_segs[:-1]
    else:
        title_parts = clean_segs

    entry_text = " ".join(title_parts).strip()
    # Clean trailing dot leaders if embedded as literal dots
    m_dots = re.match(r"^(.*?)\s*[\.…]{3,}\s*(\d+)?$", entry_text)
    if m_dots:
        entry_text = m_dots.group(1).strip()
        if m_dots.group(2) and not page_num:
            page_num = m_dots.group(2)

    if not entry_text:
        return None

    res: Dict[str, Any] = {
        "text": entry_text,
        "pageNumber": page_num,
        "level": max(1, min(4, level)),
        "anchor": anchor,
    }
    if first_font:
        res["fontFamily"] = first_font
    if first_pt is not None:
        res["fontSizePt"] = first_pt
    if first_bold is not None:
        res["bold"] = first_bold
    if first_color is not None:
        res["color"] = first_color
        res["colorAuto"] = first_color_auto
    return res


def load_docx_bytes(raw_bytes: bytes, title: str = "Document.docx") -> Dict[str, Any]:
    """Parse a .docx byte stream into a normalized DocumentModel AST with Compatibility Notices."""
    document = Document(io.BytesIO(raw_bytes))
    notices: List[Dict[str, str]] = []
    is_godocxedit_doc = "GoDOCXEDIT:" in str(document.core_properties.comments or "")

    _strip_alternate_content_fallbacks(document.element.body)
    for sec in document.sections:
        try:
            sectPr = sec._sectPr
            if oxml_xpath(sectPr, "./w:headerReference") and sec.header and sec.header.paragraphs:
                h_root = sec.header.paragraphs[0]._p.getparent()
                if h_root is not None:
                    _strip_alternate_content_fallbacks(h_root)
            if oxml_xpath(sectPr, "./w:footerReference") and sec.footer and sec.footer.paragraphs:
                f_root = sec.footer.paragraphs[0]._p.getparent()
                if f_root is not None:
                    _strip_alternate_content_fallbacks(f_root)
        except Exception:
            pass

    page_setup = _extract_page_setup(document)
    style_info_map = _build_style_map(document)
    style_num_counters: Dict[str, int] = {}

    blocks: List[Dict[str, Any]] = []
    body = document.element.body
    sec_idx = 0

    # For external documents (not created by GoDOCXEDIT), audit theme font references and partial <w:rFonts> slots
    if not is_godocxedit_doc:
        theme_rfonts = oxml_xpath(
            body,
            ".//w:rPr/w:rFonts[@w:asciiTheme or @w:eastAsiaTheme or @w:hAnsiTheme or @w:cstheme]",
        )
        if theme_rfonts:
            notices.append(
                make_notice(
                    code="THEME_FONT_RESOLVED",
                    category="font",
                    message_zh=f"偵測到 {len(theme_rfonts)} 處 Word 佈景主題字型參照，已自動解析為明確四重安全字型",
                    message_en=f"Detected {len(theme_rfonts)} Word theme font references; resolved to explicit 4-slot safe fonts",
                    original_value="Theme Font (minorHAnsi/majorHAnsi)",
                    normalized_value="Explicit 4-Slot SAFE_FONTS",
                )
            )
        partial_rfonts_count = 0
        for rf_el in oxml_xpath(body, ".//w:rPr/w:rFonts"):
            has_explicit = any(
                qn(a) in rf_el.attrib for a in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs")
            )
            if has_explicit and not all(
                qn(a) in rf_el.attrib for a in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs")
            ):
                partial_rfonts_count += 1
        if partial_rfonts_count > 0:
            notices.append(
                make_notice(
                    code="RFONTS_SLOTS_COMPLETED",
                    category="font",
                    message_zh=f"偵測到 {partial_rfonts_count} 處不完整字型槽位（缺少東亞或複雜腳本綁定），已自動補齊四重安全字型綁定以防止跨平台跳字",
                    message_en=f"Detected {partial_rfonts_count} partial <w:rFonts> slots; completed all 4 font slots for cross-platform fidelity",
                    original_value="Partial <w:rFonts>",
                    normalized_value="4-Slot <w:rFonts>",
                )
            )

    # Flatten top-level body children while unwrapping <w:sdt><w:sdtContent> containers (used by Word TOCs)
    body_children: List[Any] = []
    for child in body.iterchildren():
        tag = etree.QName(child).localname
        if tag == "sdt":
            sdt_items = oxml_xpath(child, "./w:sdtContent/*")
            body_children.extend(sdt_items)
        else:
            body_children.append(child)

    idx = 0
    while idx < len(body_children):
        child = body_children[idx]
        tag = etree.QName(child).localname
        if tag == "p":
            # Detect native Word / Google Docs Table of Contents paragraph sequence
            if _is_toc_paragraph(child, style_info_map):
                toc_entries: List[Dict[str, Any]] = []
                toc_title = "文件目錄 / Table of Contents"
                toc_title_meta: Dict[str, Any] = {}
                toc_saw_placeholder = False

                # Check if previous block was a short "目錄" / "Table of Contents" heading paragraph
                if blocks and blocks[-1].get("type") == "paragraph":
                    prev_blk = blocks[-1]
                    prev_runs = prev_blk.get("runs") or []
                    prev_txt = "".join(str(r.get("text") or "") for r in prev_runs).strip()
                    if prev_txt in ("目錄", "目录", "Table of Contents", "CONTENTS", "Contents"):
                        toc_title = prev_txt
                        r_first = prev_runs[0] if prev_runs else {}
                        toc_title_meta = {
                            "titleAlign": prev_blk.get("align", "left"),
                            "titleFontFamily": r_first.get("fontFamily", "Microsoft JhengHei"),
                            "titleFontSizePt": r_first.get("fontSizePt", 12.0),
                            "titleBold": bool(r_first.get("bold", False)),
                            "titleColor": r_first.get("color", "#000000"),
                            "titleColorAuto": bool(r_first.get("colorAuto", True)),
                        }
                        blocks.pop()
                while idx < len(body_children):
                    cur_el = body_children[idx]
                    if etree.QName(cur_el).localname != "p":
                        break
                    if _is_toc_paragraph(cur_el, style_info_map):
                        entry = _parse_toc_entry_paragraph(cur_el, style_info_map)
                        if entry:
                            if entry["text"].startswith("(尚無 H1~H4 標題段落"):
                                toc_saw_placeholder = True
                            else:
                                toc_entries.append(entry)
                        else:
                            raw_t = "".join(oxml_xpath(cur_el, ".//w:t/text()")).strip()
                            if raw_t:
                                toc_title = raw_t
                                # Extract TOC Heading paragraph formatting
                                jc_t = oxml_xpath(cur_el, "./w:pPr/w:jc/@w:val")
                                first_r = oxml_xpath(cur_el, "./w:r")
                                r0_el = first_r[0] if first_r else None
                                if r0_el is not None:
                                    t_ea = oxml_xpath(r0_el, "./w:rPr/w:rFonts/@w:eastAsia")
                                    t_asc = oxml_xpath(r0_el, "./w:rPr/w:rFonts/@w:ascii")
                                    t_font, _ = normalize_font(
                                        (t_ea[0] if t_ea else None) or (t_asc[0] if t_asc else None),
                                        default_font="Microsoft JhengHei",
                                    )
                                    t_sz = oxml_xpath(r0_el, "./w:rPr/w:sz/@w:val")
                                    t_pt = half_points_to_pt(int(t_sz[0])) if t_sz and str(t_sz[0]).isdigit() else 12.0
                                    t_bold = bool(oxml_xpath(r0_el, "./w:rPr/w:b[not(@w:val='0' or @w:val='false')]"))
                                    t_clr = oxml_xpath(r0_el, "./w:rPr/w:color/@w:val")
                                    raw_tc = t_clr[0] if t_clr else None
                                    if raw_tc and str(raw_tc).strip().lower() not in ("auto", "none", "transparent", "inherit"):
                                        tc_hex = normalize_hex_color(raw_tc, "#000000") or "#000000"
                                        tc_auto = False
                                    else:
                                        tc_hex = "#000000"
                                        tc_auto = True
                                    toc_title_meta = {
                                        "titleAlign": str(jc_t[0]) if jc_t and str(jc_t[0]) in ("left", "center", "right") else "left",
                                        "titleFontFamily": t_font,
                                        "titleFontSizePt": t_pt,
                                        "titleBold": t_bold,
                                        "titleColor": tc_hex,
                                        "titleColorAuto": tc_auto,
                                    }
                        idx += 1
                        continue
                    # Also skip empty field-end paragraphs immediately following TOC
                    raw_t = "".join(oxml_xpath(cur_el, ".//w:t/text()")).strip()
                    has_fld = bool(oxml_xpath(cur_el, ".//w:fldChar"))
                    if not raw_t and has_fld:
                        idx += 1
                        continue
                    break

                if toc_entries or toc_saw_placeholder or toc_title_meta:
                    toc_block: Dict[str, Any] = {
                        "id": _new_id("toc"),
                        "type": "toc",
                        "title": toc_title,
                        "mode": "imported" if toc_entries else "dynamic",
                        "entries": toc_entries,
                    }
                    toc_block.update(toc_title_meta)
                    blocks.append(toc_block)
                continue

            has_sect_pr = len(oxml_xpath(child, "./w:pPr/w:sectPr")) > 0
            has_text = "".join(oxml_xpath(child, ".//w:t/text()")).strip()
            has_blip = len(oxml_xpath(child, ".//a:blip")) > 0
            has_drawing = len(oxml_xpath(child, ".//wpg:wgp | .//wps:wsp")) > 0
            has_page_br = len(oxml_xpath(child, './/w:br[@w:type="page"]')) > 0

            if not has_sect_pr or has_text or has_blip or has_drawing or has_page_br:
                parsed_blocks = _parse_paragraph_element(
                    child,
                    document,
                    notices,
                    style_info_map=style_info_map,
                    style_num_counters=style_num_counters,
                )
                blocks.extend(parsed_blocks)
                # Avoid duplicating the companion caption paragraph written after a DrawingBlock
                if (
                    parsed_blocks
                    and parsed_blocks[-1].get("type") == "drawing"
                    and str(parsed_blocks[-1].get("caption") or "").strip()
                    and not has_sect_pr
                    and idx + 1 < len(body_children)
                    and etree.QName(body_children[idx + 1]).localname == "p"
                ):
                    next_txt = "".join(oxml_xpath(body_children[idx + 1], ".//w:t/text()")).strip()
                    if next_txt == str(parsed_blocks[-1].get("caption") or "").strip():
                        idx += 1

            if has_sect_pr:
                next_orient = page_setup.get("orientation", "portrait")
                if sec_idx + 1 < len(document.sections):
                    next_orient = _get_section_orientation(document.sections[sec_idx + 1])
                blocks.append(
                    {
                        "id": _new_id("sb"),
                        "type": "section_break",
                        "nextOrientation": next_orient,
                    }
                )
                sec_idx += 1
        elif tag == "tbl":
            tbl_block = _parse_table_element(child, document, notices, style_info_map=style_info_map)
            if tbl_block:
                blocks.append(tbl_block)
        idx += 1

    # Align primary bookmarkId on paragraphs with any TOC hyperlink anchor when multiple bookmarks exist
    toc_anchor_set = {
        str(e.get("anchor"))
        for b in blocks
        if isinstance(b, dict) and b.get("type") == "toc"
        for e in (b.get("entries") or [])
        if isinstance(e, dict) and e.get("anchor")
    }
    if toc_anchor_set:
        for b in blocks:
            if isinstance(b, dict) and b.get("type") == "paragraph":
                bm_list = b.get("bookmarkIds") or []
                for bm in bm_list:
                    if bm in toc_anchor_set:
                        b["bookmarkId"] = bm
                        break

    if not blocks:
        blocks.append(
            {
                "id": _new_id("p"),
                "type": "paragraph",
                "style": "Normal",
                "align": "left",
                "lineSpacing": 1.5,
                "spaceBeforePt": 0,
                "spaceAfterPt": 8,
                "leftIndentPt": 0,
                "firstLineIndentPt": 0,
                "listType": "none",
                "checked": False,
                "blockquote": False,
                "runs": [
                    {
                        "text": "",
                        "fontFamily": "Microsoft JhengHei",
                        "fontSizePt": 11,
                        "bold": False,
                        "italic": False,
                        "underline": False,
                        "strike": False,
                        "superscript": False,
                        "subscript": False,
                        "color": "#1E293B",
                        "highlight": None,
                        "link": None,
                    }
                ],
            }
        )

    return {
        "id": _new_id("doc"),
        "title": title,
        "pageSetup": page_setup,
        "blocks": blocks,
        "notices": notices,
        "wasNormalizedOnImport": len(notices) > 0,
    }


def _read_file_bytes_shared(file_path: str) -> bytes:
    """Read file bytes even when another app (such as MS Word) holds a write handle on Windows."""
    try:
        with open(file_path, "rb") as f:
            return f.read()
    except PermissionError:
        if os.name != "nt":
            raise
        import ctypes
        from ctypes import wintypes

        GENERIC_READ = 0x80000000
        FILE_SHARE_ALL = 0x00000001 | 0x00000002 | 0x00000004  # READ | WRITE | DELETE
        OPEN_EXISTING = 3
        FILE_ATTRIBUTE_NORMAL = 0x80
        INVALID_HANDLE_VALUE = ctypes.c_void_p(-1).value

        kernel32 = ctypes.windll.kernel32
        handle = kernel32.CreateFileW(
            ctypes.c_wchar_p(os.path.abspath(file_path)),
            GENERIC_READ,
            FILE_SHARE_ALL,
            None,
            OPEN_EXISTING,
            FILE_ATTRIBUTE_NORMAL,
            None,
        )
        if handle == INVALID_HANDLE_VALUE or handle is None:
            raise
        try:
            chunks: List[bytes] = []
            buf = ctypes.create_string_buffer(65536)
            bytes_read = wintypes.DWORD(0)
            while True:
                ok = kernel32.ReadFile(handle, buf, len(buf), ctypes.byref(bytes_read), None)
                if not ok or bytes_read.value == 0:
                    break
                chunks.append(buf.raw[: bytes_read.value])
            return b"".join(chunks)
        finally:
            kernel32.CloseHandle(handle)


def load_docx_file(file_path: str) -> Dict[str, Any]:
    raw = _read_file_bytes_shared(file_path)
    return load_docx_bytes(raw, title=os.path.basename(file_path))


def _extract_hf_plain_text_and_page_flag(hf_container: Any) -> Tuple[str, bool]:
    """
    Extract plain text from a header/footer container while excluding dynamic PAGE/NUMPAGES field
    cached result runs, and return (clean_text, has_page_number_field).
    """
    if not hf_container or not hf_container.paragraphs:
        return "", False
    has_page_num = False
    lines: List[str] = []
    for p in hf_container.paragraphs:
        p_el = p._p
        if oxml_xpath(p_el, ".//w:fldSimple[contains(@w:instr, 'PAGE')]"):
            has_page_num = True
        in_field = False
        field_is_page = False
        in_result = False
        buf: List[str] = []
        for child in p_el.iterchildren():
            ctag = etree.QName(child).localname
            if ctag == "fldSimple":
                instr_attr = str(child.get(qn("w:instr")) or "").upper()
                if "PAGE" in instr_attr:
                    has_page_num = True
                else:
                    buf.append("".join(oxml_xpath(child, ".//w:t/text()")))
                continue
            if ctag != "r":
                continue
            fcs = oxml_xpath(child, "./w:fldChar/@w:fldCharType")
            instrs = oxml_xpath(child, "./w:instrText/text()")
            if fcs:
                ftype = str(fcs[0]).lower()
                if ftype == "begin":
                    in_field = True
                    field_is_page = False
                    in_result = False
                elif ftype == "separate":
                    in_result = True
                elif ftype == "end":
                    in_field = False
                    field_is_page = False
                    in_result = False
                continue
            if instrs:
                instr_str = "".join(instrs).upper()
                if "PAGE" in instr_str:
                    has_page_num = True
                    field_is_page = True
                continue
            if in_field and (not in_result or field_is_page):
                continue
            t_txt = "".join(oxml_xpath(child, "./w:t/text()"))
            if t_txt:
                buf.append(t_txt)
        line_str = "".join(buf).strip()
        if "[Page]" in line_str:
            has_page_num = True
            line_str = line_str.replace("[Page]", "").strip()
        if line_str:
            lines.append(line_str)
    return "\n".join(lines), has_page_num


def _extract_page_setup(document: Any) -> Dict[str, Any]:
    ps = default_page_setup()
    # External documents start with empty header/footer and showPageNumbers=False unless actually present in the file
    ps["headerText"] = ""
    ps["footerText"] = ""
    ps["firstPageHeaderText"] = ""
    ps["firstPageFooterText"] = ""
    ps["showPageNumbers"] = False
    if not document.sections:
        return ps
    section = document.sections[0]
    w_mm = twips_to_mm(section.page_width.twips) if section.page_width else 210.0
    h_mm = twips_to_mm(section.page_height.twips) if section.page_height else 297.0

    if w_mm > h_mm:
        ps["orientation"] = "landscape"
        short_side, long_side = h_mm, w_mm
    else:
        ps["orientation"] = "portrait"
        short_side, long_side = w_mm, h_mm

    best_paper = "A4"
    best_diff = float("inf")
    for p_name, (pw, ph) in PAPER_DIMENSIONS_MM.items():
        diff = abs(short_side - pw) + abs(long_side - ph)
        if diff < best_diff:
            best_diff = diff
            best_paper = p_name
    ps["paperSize"] = best_paper

    top_mm = twips_to_mm(section.top_margin.twips) if section.top_margin else 25.4
    bottom_mm = twips_to_mm(section.bottom_margin.twips) if section.bottom_margin else 25.4
    left_mm = twips_to_mm(section.left_margin.twips) if section.left_margin else 25.4
    right_mm = twips_to_mm(section.right_margin.twips) if section.right_margin else 25.4
    ps["marginsMm"] = {"top": top_mm, "bottom": bottom_mm, "left": left_mm, "right": right_mm}

    if abs(left_mm - 12.7) < 2.0 and abs(top_mm - 12.7) < 2.0:
        ps["marginPreset"] = "narrow"
    elif abs(left_mm - 50.8) < 3.0:
        ps["marginPreset"] = "wide"
    elif abs(left_mm - 25.4) < 2.0 and abs(top_mm - 25.4) < 2.0:
        ps["marginPreset"] = "normal"
    else:
        ps["marginPreset"] = "custom"

    sectPr = section._sectPr
    cols_el = sectPr.find(qn("w:cols"))
    if cols_el is not None:
        try:
            c_num = int(cols_el.get(qn("w:num"), "1"))
            ps["columns"] = max(1, min(3, c_num))
        except ValueError:
            ps["columns"] = 1

    ps["differentFirstPage"] = bool(section.different_first_page_header_footer)
    has_hdr_ref = bool(oxml_xpath(sectPr, "./w:headerReference"))
    has_ftr_ref = bool(oxml_xpath(sectPr, "./w:footerReference"))

    try:
        if has_hdr_ref and section.header and section.header.paragraphs:
            hdr_lines = [p.text.strip() for p in section.header.paragraphs if p.text and p.text.strip()]
            ps["headerText"] = "\n".join(hdr_lines)
            hdr_el = section.header.paragraphs[0]._p.getparent()
            if hdr_el is None:
                hdr_el = section.header.paragraphs[0]._p
            inline_blips = oxml_xpath(hdr_el, ".//wp:inline//a:blip")
            if inline_blips:
                r_embed = inline_blips[0].get(qn("r:embed"))
                if r_embed and r_embed in section.header.part.related_parts:
                    img_part = section.header.part.related_parts[r_embed]
                    png_bytes, nat_w, nat_h = ensure_png_bytes(
                        img_part.blob,
                        getattr(img_part, "content_type", ""),
                        [],
                    )
                    extents = oxml_xpath(hdr_el, ".//wp:inline/wp:extent")
                    if extents:
                        cx = extents[0].get("cx")
                        cy = extents[0].get("cy")
                        w_px = emu_to_px(int(cx)) if cx else nat_w
                        h_px = emu_to_px(int(cy)) if cy else nat_h
                    else:
                        w_px, h_px = nat_w, nat_h
                    b64 = base64.b64encode(png_bytes).decode("ascii")
                    ps["headerLogoDataUrl"] = f"data:image/png;base64,{b64}"
                    ps["headerLogoWidthPx"] = w_px
                    ps["headerLogoHeightPx"] = h_px
        if has_ftr_ref and section.footer and section.footer.paragraphs:
            f_txt, has_page_field = _extract_hf_plain_text_and_page_flag(section.footer)
            if has_page_field:
                ps["showPageNumbers"] = True
            ps["footerText"] = f_txt
        if ps["differentFirstPage"]:
            if has_hdr_ref and section.first_page_header and section.first_page_header.paragraphs:
                fh_lines = [p.text.strip() for p in section.first_page_header.paragraphs if p.text and p.text.strip()]
                ps["firstPageHeaderText"] = "\n".join(fh_lines)
            if has_ftr_ref and section.first_page_footer and section.first_page_footer.paragraphs:
                ff_txt, _ = _extract_hf_plain_text_and_page_flag(section.first_page_footer)
                ps["firstPageFooterText"] = ff_txt
    except Exception:
        pass

    comments = str(document.core_properties.comments or "")
    if "GoDOCXEDIT:" in comments:
        m_view = re.search(r"viewMode=(paged|pageless)", comments)
        if m_view:
            ps["viewMode"] = m_view.group(1)
        m_pn = re.search(r"showPageNumbers=(0|1)", comments)
        if m_pn:
            ps["showPageNumbers"] = m_pn.group(1) == "1"
        m_pa = re.search(r"pageNumberAlign=(left|center|right)", comments)
        if m_pa:
            ps["pageNumberAlign"] = m_pa.group(1)
        m_sp = re.search(r"spDefaults=([^;]+)", comments)
        if m_sp and m_sp.group(1):
            raw_sp = m_sp.group(1).strip()
            short_to_key = {
                "T": "Title",
                "S": "Subtitle",
                "H1": "Heading 1",
                "H2": "Heading 2",
                "H3": "Heading 3",
                "H4": "Heading 4",
                "N": "Normal",
                "C": "callout",
                "B": "table",
            }
            if ":" in raw_sp:
                parsed_sp: Dict[str, Dict[str, float]] = {}
                for item in raw_sp.split(","):
                    parts = item.split(":")
                    if len(parts) == 4 and parts[0] in short_to_key:
                        try:
                            parsed_sp[short_to_key[parts[0]]] = {
                                "lineSpacing": float(parts[1]),
                                "spaceBeforePt": float(parts[2]),
                                "spaceAfterPt": float(parts[3]),
                            }
                        except ValueError:
                            pass
                if parsed_sp:
                    ps["styleSpacingDefaults"] = parsed_sp
            else:
                try:
                    decoded = base64.urlsafe_b64decode(raw_sp.encode("ascii")).decode("utf-8")
                    parsed_b64 = json.loads(decoded)
                    if isinstance(parsed_b64, dict):
                        ps["styleSpacingDefaults"] = parsed_b64
                except Exception:
                    pass

    ps["watermark"] = _extract_watermark_from_section(section, comments)

    return ps


def _extract_watermark_from_section(section: Any, comments: str = "") -> Dict[str, Any]:
    wm = default_watermark_config()
    if not section.header or not section.header.paragraphs:
        return wm
    hdr_el = section.header.paragraphs[0]._p.getparent()
    if hdr_el is None:
        hdr_el = section.header.paragraphs[0]._p

    vml_ns = "urn:schemas-microsoft-com:vml"
    off_ns = "urn:schemas-microsoft-com:office:office"
    rel_ns = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"

    # 1. Check for VML Text Watermark (<v:shape ...><v:textpath string="..."/></v:shape>)
    for tp in hdr_el.iter(f"{{{vml_ns}}}textpath"):
        wm_text = tp.get("string") or ""
        if wm_text.strip():
            wm["type"] = "text"
            wm["text"] = wm_text
            tp_style = tp.get("style") or ""
            m_ff = re.search(r'font-family:\s*["\']?([^;"\']+)["\']?', tp_style, re.I)
            if m_ff:
                safe_f, _ = normalize_font(m_ff.group(1).strip(), default_font="Microsoft JhengHei")
                wm["fontFamily"] = safe_f
            m_fs = re.search(r"font-size:\s*([\d.]+)pt", tp_style, re.I)
            if m_fs:
                wm["fontSizePt"] = int(round(float(m_fs.group(1))))

            shape_el = tp.getparent()
            if shape_el is not None:
                fc = shape_el.get("fillcolor")
                if fc:
                    wm["color"] = normalize_hex_color(fc, "#94A3B8") or "#94A3B8"
                sh_style = shape_el.get("style") or ""
                if "rotation:315" in sh_style or "rotation:-45" in sh_style:
                    wm["layout"] = "diagonal"
                else:
                    wm["layout"] = "horizontal"
                fills = list(shape_el.iter(f"{{{vml_ns}}}fill"))
                if fills:
                    op_str = fills[0].get("opacity") or ""
                    if op_str:
                        try:
                            if op_str.endswith("f"):
                                wm["opacity"] = round(max(0.08, min(0.90, float(op_str[:-1]) / 65536.0)), 2)
                            else:
                                wm["opacity"] = round(max(0.08, min(0.90, float(op_str))), 2)
                        except ValueError:
                            pass
            return wm

    # 2. Check for VML Image Watermark (<v:shape ...><v:imagedata r:id="..."/></v:shape>)
    for imd in hdr_el.iter(f"{{{vml_ns}}}imagedata"):
        r_id = imd.get(f"{{{rel_ns}}}id") or imd.get("id")
        if r_id and r_id in section.header.part.related_parts:
            img_part = section.header.part.related_parts[r_id]
            png_bytes, _, _ = ensure_png_bytes(
                img_part.blob,
                getattr(img_part, "content_type", ""),
                [],
            )
            b64 = base64.b64encode(png_bytes).decode("ascii")
            wm["type"] = "image"
            wm["imageDataUrl"] = f"data:image/png;base64,{b64}"
            wm["opacity"] = 0.22
            title_meta = imd.get(f"{{{off_ns}}}title") or imd.get("title") or ""
            if title_meta.startswith("GoDOCXEDIT_WM_IMG:"):
                parts = title_meta.split(":")
                if len(parts) >= 3:
                    try:
                        wm["imageScale"] = int(parts[1])
                        wm["opacity"] = float(parts[2])
                    except ValueError:
                        pass
            return wm

    # 3. Also check DrawingML behindDoc="1" anchored header images (e.g. Google Docs image watermark)
    try:
        anchored_blips = oxml_xpath(hdr_el, './/wp:anchor[@behindDoc="1"]//a:blip')
        if anchored_blips:
            r_embed = anchored_blips[0].get(f"{{{rel_ns}}}embed")
            if r_embed and r_embed in section.header.part.related_parts:
                img_part = section.header.part.related_parts[r_embed]
                png_bytes, _, _ = ensure_png_bytes(
                    img_part.blob,
                    getattr(img_part, "content_type", ""),
                    [],
                )
                b64 = base64.b64encode(png_bytes).decode("ascii")
                wm["type"] = "image"
                wm["imageDataUrl"] = f"data:image/png;base64,{b64}"
                wm["opacity"] = 0.22
                return wm
    except Exception:
        pass

    return wm


_CONNECTOR_PRSTS = {
    "line",
    "straightconnector1",
    "bentconnector2",
    "bentconnector3",
    "bentconnector4",
    "bentconnector5",
    "curvedconnector2",
    "curvedconnector3",
}


def _parse_wsp_text_props(wsp_el: Any, notices: List[Dict[str, str]], block_id: str) -> Dict[str, Any]:
    """Extract plain text and primary text formatting from a <wps:wsp>'s <wps:txbx>."""
    p_els = oxml_xpath(wsp_el, "./wps:txbx/w:txbxContent/w:p")
    lines: List[str] = []
    first_font_cjk = "Microsoft JhengHei"
    first_font_lat: Optional[str] = None
    first_size_pt = 11.0
    first_bold = False
    first_italic = False
    first_color = "#1E293B"
    first_align = "center"
    got_props = False

    for p_el in p_els:
        if not got_props:
            jc_vals = oxml_xpath(p_el, "./w:pPr/w:jc/@w:val")
            if jc_vals:
                jc = str(jc_vals[0]).lower()
                first_align = "justify" if jc in ("both", "justify") else (jc if jc in ("left", "center", "right") else "center")
        line_chunks: List[str] = []
        for r_el in oxml_xpath(p_el, "./w:r"):
            t_txt = "".join(oxml_xpath(r_el, "./w:t/text()"))
            line_chunks.append(t_txt)
            if t_txt:
                f_ea = oxml_xpath(r_el, "./w:rPr/w:rFonts/@w:eastAsia")
                f_ascii = oxml_xpath(r_el, "./w:rPr/w:rFonts/@w:ascii")
                has_cjk = bool(_CJK_CHAR_RE.search(t_txt))
                if not got_props:
                    raw_f = (f_ea[0] if f_ea else None) or (f_ascii[0] if f_ascii else None) or "Microsoft JhengHei"
                    safe_f, _ = normalize_font(raw_f, notices=notices, block_id=block_id, default_font="Microsoft JhengHei")
                    if has_cjk:
                        first_font_cjk = safe_f
                    else:
                        first_font_lat = safe_f
                        if f_ea:
                            first_font_cjk, _ = normalize_font(f_ea[0], notices=notices, block_id=block_id, default_font="Microsoft JhengHei")
                    sz_vals = oxml_xpath(r_el, "./w:rPr/w:sz/@w:val")
                    if sz_vals and str(sz_vals[0]).isdigit():
                        first_size_pt = half_points_to_pt(int(sz_vals[0]))
                    first_bold = bool(oxml_xpath(r_el, "./w:rPr/w:b[not(@w:val='0' or @w:val='false')]"))
                    first_italic = bool(oxml_xpath(r_el, "./w:rPr/w:i[not(@w:val='0' or @w:val='false')]"))
                    clr_vals = oxml_xpath(r_el, "./w:rPr/w:color/@w:val")
                    if clr_vals:
                        first_color = normalize_hex_color(clr_vals[0], "#1E293B") or "#1E293B"
                    got_props = True
                elif not has_cjk and first_font_lat is None and f_ascii:
                    safe_lat, _ = normalize_font(f_ascii[0], notices=notices, block_id=block_id, default_font=first_font_cjk)
                    if safe_lat != first_font_cjk:
                        first_font_lat = safe_lat
        lines.append("".join(line_chunks))

    body_pr = oxml_xpath(wsp_el, "./wps:bodyPr")
    valign = "center"
    if body_pr:
        anc = str(body_pr[0].get("anchor") or "ctr").lower()
        valign = "top" if anc == "t" else ("bottom" if anc == "b" else "center")

    return {
        "text": "\n".join(lines),
        "fontFamily": first_font_cjk,
        "latinFontFamily": first_font_lat if (first_font_lat and first_font_lat != first_font_cjk) else None,
        "fontSizePt": first_size_pt,
        "bold": first_bold,
        "italic": first_italic,
        "textColor": first_color,
        "textAlign": first_align,
        "vAlign": valign,
    }


def _parse_single_wsp_item(
    wsp_el: Any,
    ch_off_x: int,
    ch_off_y: int,
    scale_x: float,
    scale_y: float,
    notices: List[Dict[str, str]],
    block_id: str,
    shape_meta_by_id: Dict[str, Dict[str, Any]],
    conn_meta_by_id: Dict[str, Dict[str, Any]],
) -> Tuple[str, Optional[Dict[str, Any]]]:
    """
    Parse one <wps:wsp> element into ('bg' | 'conn_label' | 'connector' | 'shape', payload).
    """
    cnv_pr = oxml_xpath(wsp_el, "./wps:cNvPr")
    raw_name = str(cnv_pr[0].get("name") or "") if cnv_pr else ""

    sp_pr = oxml_xpath(wsp_el, "./wps:spPr")
    if not sp_pr:
        return ("skip", None)
    sp_pr_el = sp_pr[0]

    # Check unsupported 3D / glow / gradient effects and log Compatibility Notice
    if oxml_xpath(sp_pr_el, "./a:effectLst/a:glow | ./a:scene3d | ./a:sp3d | ./a:gradFill"):
        notices.append(
            make_notice(
                code="DRAWING_EFFECT_NORMALIZED",
                category="effect",
                message_zh="圖形中的 Word 專屬 3D／漸層／發光特效已自動正規化為雙平台相容之純色樣式",
                message_en="Unsupported 3D/gradient/glow shape effect was normalized to cross-platform solid fill",
                block_id=block_id,
                original_value="DrawingML 3D/Effect",
                normalized_value="Solid Fill",
            )
        )

    # Extract transform
    xfrm_list = oxml_xpath(sp_pr_el, "./a:xfrm")
    off_x, off_y, ext_cx, ext_cy = 0, 0, 1143000, 571500
    rot_deg = 0.0
    flip_h = False
    flip_v = False
    if xfrm_list:
        xfrm = xfrm_list[0]
        if xfrm.get("rot") and str(xfrm.get("rot")).lstrip("-").isdigit():
            rot_deg = openxml_rot_to_deg(int(xfrm.get("rot")))
        flip_h = str(xfrm.get("flipH") or "0") in ("1", "true")
        flip_v = str(xfrm.get("flipV") or "0") in ("1", "true")
        off_list = oxml_xpath(xfrm, "./a:off")
        ext_list = oxml_xpath(xfrm, "./a:ext")
        if off_list:
            off_x = int(off_list[0].get("x") or 0)
            off_y = int(off_list[0].get("y") or 0)
        if ext_list:
            ext_cx = int(ext_list[0].get("cx") or 0)
            ext_cy = int(ext_list[0].get("cy") or 0)

    x_px = emu_to_px_exact((off_x - ch_off_x) * scale_x)
    y_px = emu_to_px_exact((off_y - ch_off_y) * scale_y)
    w_px = emu_to_px_exact(ext_cx * scale_x)
    h_px = emu_to_px_exact(ext_cy * scale_y)

    # Fill
    fill_color = "transparent"
    if not oxml_xpath(sp_pr_el, "./a:noFill"):
        srgb = oxml_xpath(sp_pr_el, "./a:solidFill/a:srgbClr/@val")
        if srgb:
            fill_color = normalize_hex_color(srgb[0], "#EBF5FF") or "#EBF5FF"
        elif oxml_xpath(sp_pr_el, "./a:solidFill/a:schemeClr"):
            fill_color = "#EBF5FF"

    # Stroke / Line
    stroke_color = "transparent"
    stroke_w_pt = 0.0
    stroke_dash = "solid"
    start_arrow = "none"
    end_arrow = "none"
    ln_list = oxml_xpath(sp_pr_el, "./a:ln")
    if ln_list:
        ln_el = ln_list[0]
        if not oxml_xpath(ln_el, "./a:noFill"):
            w_attr = ln_el.get("w")
            stroke_w_pt = emu_to_pt(int(w_attr)) if (w_attr and str(w_attr).isdigit()) else 1.5
            if stroke_w_pt <= 0:
                stroke_w_pt = 1.5
            ln_srgb = oxml_xpath(ln_el, "./a:solidFill/a:srgbClr/@val")
            stroke_color = normalize_hex_color(ln_srgb[0], "#0775BF") if ln_srgb else "#0775BF"
            dash_vals = oxml_xpath(ln_el, "./a:prstDash/@val")
            if dash_vals:
                stroke_dash = _OXML_TO_DASH.get(str(dash_vals[0]).lower(), "solid")
            he_vals = oxml_xpath(ln_el, "./a:headEnd/@type")
            if he_vals:
                start_arrow = _OXML_TO_ARROW.get(str(he_vals[0]).lower(), "none")
            te_vals = oxml_xpath(ln_el, "./a:tailEnd/@type")
            if te_vals:
                end_arrow = _OXML_TO_ARROW.get(str(te_vals[0]).lower(), "none")

    # Handle Canvas Background marker
    if raw_name == "GoDOCXEDIT_CANVAS_BG":
        return ("bg", {"backgroundColor": fill_color, "borderColor": stroke_color if stroke_w_pt > 0 else "transparent"})

    # Handle Connector Midpoint Label marker
    if raw_name.startswith("GoDOCXEDIT_CONN_LABEL:"):
        target_cid = raw_name.split(":", 1)[1]
        tp = _parse_wsp_text_props(wsp_el, notices, block_id)
        return (
            "conn_label",
            {
                "connectorId": target_cid,
                "label": tp["text"].strip(),
                "labelFontFamily": tp["fontFamily"],
                "labelFontSizePt": tp["fontSizePt"],
                "labelColor": tp["textColor"],
            },
        )

    prst_vals = oxml_xpath(sp_pr_el, "./a:prstGeom/@prst")
    raw_prst = str(prst_vals[0]) if prst_vals else "rect"
    raw_prst_low = raw_prst.lower()

    # Connector / Line detection
    if raw_name.startswith("GoDOCXEDIT_CONN:") or raw_prst_low in _CONNECTOR_PRSTS:
        parts = raw_name.split(":") if raw_name.startswith("GoDOCXEDIT_CONN:") else []
        cid = parts[1] if len(parts) >= 2 and parts[1] else _new_id("conn")
        c_meta = conn_meta_by_id.get(cid, {})
        routing = c_meta.get("routing") or (
            "elbow" if ("bent" in raw_prst_low or (len(parts) >= 3 and parts[2] == "elbow")) else "straight"
        )
        x1 = x_px + w_px if flip_h else x_px
        x2 = x_px if flip_h else x_px + w_px
        y1 = y_px + h_px if flip_v else y_px
        y2 = y_px if flip_v else y_px + h_px

        return (
            "connector",
            {
                "id": cid,
                "routing": routing,
                "x1": x1,
                "y1": y1,
                "x2": x2,
                "y2": y2,
                "fromShapeId": c_meta.get("fromShapeId"),
                "fromPort": c_meta.get("fromPort"),
                "toShapeId": c_meta.get("toShapeId"),
                "toPort": c_meta.get("toPort"),
                "strokeColor": stroke_color if stroke_color != "transparent" else "#0775BF",
                "strokeWidthPt": max(1.0, stroke_w_pt if stroke_w_pt > 0 else 2.0),
                "strokeDash": stroke_dash,
                "startArrow": start_arrow,
                "endArrow": end_arrow,
                "label": c_meta.get("label") or "",
                "labelFontFamily": c_meta.get("labelFontFamily") or "Microsoft JhengHei",
                "labelFontSizePt": float(c_meta.get("labelFontSizePt") or 9.5),
                "labelColor": c_meta.get("labelColor") or "#1E293B",
            },
        )

    # Geometric Shape / TextBox
    parts = raw_name.split(":") if raw_name.startswith("GoDOCXEDIT_SHAPE:") else []
    sid = parts[1] if len(parts) >= 2 and parts[1] else _new_id("sh")
    s_meta = shape_meta_by_id.get(sid, {})

    cnv_sp = oxml_xpath(wsp_el, "./wps:cNvSpPr")
    is_txbox = bool(cnv_sp and str(cnv_sp[0].get("txBox") or "0") in ("1", "true"))
    if s_meta.get("kind") in SAFE_DRAWING_SHAPES:
        kind = str(s_meta["kind"])
    elif len(parts) >= 3 and parts[2] in SAFE_DRAWING_SHAPES:
        kind = parts[2]
    elif is_txbox and raw_prst_low == "rect":
        kind = "textBox"
    else:
        kind, _ = normalize_drawing_shape_kind(raw_prst, notices=notices, block_id=block_id)

    tp = _parse_wsp_text_props(wsp_el, notices, block_id)
    lat_font = tp.get("latinFontFamily") or s_meta.get("latinFontFamily")
    if lat_font:
        lat_font, _ = normalize_font(lat_font, notices=notices, block_id=block_id, default_font=tp["fontFamily"])
        if lat_font == tp["fontFamily"]:
            lat_font = None

    return (
        "shape",
        {
            "id": sid,
            "kind": kind,
            "x": max(0, x_px),
            "y": max(0, y_px),
            "width": max(16, w_px),
            "height": max(16, h_px),
            "rotation": rot_deg,
            "fillColor": fill_color,
            "strokeColor": stroke_color,
            "strokeWidthPt": stroke_w_pt,
            "strokeDash": stroke_dash,
            "text": tp["text"],
            "fontFamily": tp["fontFamily"],
            "latinFontFamily": lat_font,
            "fontSizePt": tp["fontSizePt"],
            "bold": tp["bold"],
            "italic": tp["italic"],
            "textColor": tp["textColor"],
            "textAlign": tp["textAlign"],
            "vAlign": tp["vAlign"],
        },
    )


def _parse_drawing_group_element(
    p_el: Any,
    wgp_el: Any,
    notices: List[Dict[str, str]],
) -> Dict[str, Any]:
    """Parse a WordprocessingGroup (<wpg:wgp>) into a canonical DrawingBlock, merging live XML edits with GoDOCXEDIT connector metadata."""
    block_id = _new_id("drw")

    # Decode optional GoDOCXEDIT_DRAWING metadata from <wp:docPr descr="...">
    meta: Dict[str, Any] = {}
    doc_prs = oxml_xpath(p_el, ".//wp:docPr/@descr")
    for d_str in doc_prs:
        s = str(d_str or "")
        if s.startswith("GoDOCXEDIT_DRAWING:"):
            try:
                raw_json = base64.urlsafe_b64decode(s.split(":", 1)[1].encode("ascii")).decode("utf-8")
                parsed = json.loads(raw_json)
                if isinstance(parsed, dict):
                    meta = parsed
            except Exception:
                pass
            break

    shape_meta_by_id = {str(s.get("id")): s for s in (meta.get("shapes") or []) if isinstance(s, dict) and s.get("id")}
    conn_meta_by_id = {str(c.get("id")): c for c in (meta.get("connectors") or []) if isinstance(c, dict) and c.get("id")}

    # Determine canvas dimensions & group coordinate scaling
    extents = oxml_xpath(p_el, ".//wp:extent")
    canvas_w_emu = int(extents[0].get("cx") or 5334000) if extents else px_to_emu_exact(560)
    canvas_h_emu = int(extents[0].get("cy") or 2857500) if extents else px_to_emu_exact(300)

    grp_xfrm = oxml_xpath(wgp_el, "./wpg:grpSpPr/a:xfrm")
    ch_off_x, ch_off_y = 0, 0
    scale_x, scale_y = 1.0, 1.0
    if grp_xfrm:
        xf = grp_xfrm[0]
        g_ext = oxml_xpath(xf, "./a:ext")
        ch_off = oxml_xpath(xf, "./a:chOff")
        ch_ext = oxml_xpath(xf, "./a:chExt")
        ext_cx = int(g_ext[0].get("cx") or canvas_w_emu) if g_ext else canvas_w_emu
        ext_cy = int(g_ext[0].get("cy") or canvas_h_emu) if g_ext else canvas_h_emu
        if ch_off:
            ch_off_x = int(ch_off[0].get("x") or 0)
            ch_off_y = int(ch_off[0].get("y") or 0)
        if ch_ext:
            ch_cx = int(ch_ext[0].get("cx") or ext_cx)
            ch_cy = int(ch_ext[0].get("cy") or ext_cy)
            if ch_cx > 0:
                scale_x = ext_cx / float(ch_cx)
            if ch_cy > 0:
                scale_y = ext_cy / float(ch_cy)

    canvas_w_px = max(120, emu_to_px_exact(canvas_w_emu))
    canvas_h_px = max(80, emu_to_px_exact(canvas_h_emu))

    bg_color = str(meta.get("bg") or "transparent")
    bdr_color = str(meta.get("bdr") or "transparent")
    shapes: List[Dict[str, Any]] = []
    connectors: List[Dict[str, Any]] = []
    conn_labels: Dict[str, Dict[str, Any]] = {}

    for wsp_el in oxml_xpath(wgp_el, "./wps:wsp"):
        kind_tag, payload = _parse_single_wsp_item(
            wsp_el, ch_off_x, ch_off_y, scale_x, scale_y, notices, block_id, shape_meta_by_id, conn_meta_by_id
        )
        if not payload:
            continue
        if kind_tag == "bg":
            bg_color = payload["backgroundColor"]
            bdr_color = payload["borderColor"]
        elif kind_tag == "conn_label":
            conn_labels[payload["connectorId"]] = payload
        elif kind_tag == "connector":
            connectors.append(payload)
        elif kind_tag == "shape":
            shapes.append(payload)

    # Merge live-edited connector midpoint labels
    for c in connectors:
        lbl_data = conn_labels.get(c["id"])
        if lbl_data:
            c["label"] = lbl_data["label"]
            c["labelFontFamily"] = lbl_data["labelFontFamily"]
            c["labelFontSizePt"] = lbl_data["labelFontSizePt"]
            c["labelColor"] = lbl_data["labelColor"]

    jc_vals = oxml_xpath(p_el, "./w:pPr/w:jc/@w:val")
    align = str(meta.get("align") or (jc_vals[0] if jc_vals else "center"))
    if align not in ("left", "center", "right"):
        align = "center"

    return {
        "id": block_id,
        "type": "drawing",
        "widthPx": canvas_w_px,
        "heightPx": canvas_h_px,
        "align": align,
        "backgroundColor": bg_color,
        "borderColor": bdr_color,
        "caption": str(meta.get("caption") or ""),
        "shapes": shapes,
        "connectors": connectors,
        "spaceBeforePt": 6.0,
        "spaceAfterPt": 8.0,
    }


def _parse_standalone_shape_element(
    p_el: Any,
    wsp_els: List[Any],
    notices: List[Dict[str, str]],
) -> Optional[Dict[str, Any]]:
    """Wrap one or more external standalone <wps:wsp> elements in a paragraph into an inline DrawingBlock."""
    block_id = _new_id("drw")
    if oxml_xpath(p_el, ".//wp:anchor"):
        notices.append(
            make_notice(
                code="FLOATING_SHAPE_NORMALIZED",
                category="layout",
                message_zh="浮動圖形已自動轉換為雙平台交集相容之嵌入式繪圖畫布區塊",
                message_en="Floating shape was normalized to a cross-platform inline drawing canvas",
                block_id=block_id,
                original_value="wp:anchor",
                normalized_value="wp:inline",
            )
        )

    shapes: List[Dict[str, Any]] = []
    connectors: List[Dict[str, Any]] = []
    max_w, max_h = 200, 100
    offset_x = 16
    for wsp_el in wsp_els:
        kind_tag, payload = _parse_single_wsp_item(wsp_el, 0, 0, 1.0, 1.0, notices, block_id, {}, {})
        if not payload:
            continue
        if kind_tag == "shape":
            payload["x"] = offset_x
            payload["y"] = 16
            offset_x += int(payload["width"]) + 20
            max_w = max(max_w, payload["x"] + int(payload["width"]) + 16)
            max_h = max(max_h, payload["y"] + int(payload["height"]) + 16)
            shapes.append(payload)
        elif kind_tag == "connector":
            max_w = max(max_w, max(int(payload["x1"]), int(payload["x2"])) + 20)
            max_h = max(max_h, max(int(payload["y1"]), int(payload["y2"])) + 20)
            connectors.append(payload)

    if not shapes and not connectors:
        return None

    jc_vals = oxml_xpath(p_el, "./w:pPr/w:jc/@w:val")
    align = str(jc_vals[0]) if jc_vals and str(jc_vals[0]) in ("left", "center", "right") else "center"
    return {
        "id": block_id,
        "type": "drawing",
        "widthPx": min(600, max(180, max_w)),
        "heightPx": min(520, max(90, max_h)),
        "align": align,
        "backgroundColor": "transparent",
        "borderColor": "transparent",
        "caption": "",
        "shapes": shapes,
        "connectors": connectors,
        "spaceBeforePt": 6.0,
        "spaceAfterPt": 8.0,
    }


def _parse_paragraph_element(
    p_el: Any,
    document: Any,
    notices: List[Dict[str, str]],
    style_info_map: Optional[Dict[str, Dict[str, Any]]] = None,
    style_num_counters: Optional[Dict[str, int]] = None,
) -> List[Dict[str, Any]]:
    block_id = _new_id("p")
    result_blocks: List[Dict[str, Any]] = []

    # 1. Check for page break (<w:br w:type="page"/>)
    page_breaks = oxml_xpath(p_el, './/w:br[@w:type="page"]')
    has_text = "".join(oxml_xpath(p_el, ".//w:t/text()")).strip()
    if page_breaks:
        result_blocks.append({"id": _new_id("pb"), "type": "page_break"})
        if not has_text and not oxml_xpath(p_el, ".//a:blip") and not oxml_xpath(p_el, ".//wpg:wgp") and not oxml_xpath(p_el, ".//wps:wsp"):
            return result_blocks

    # Extract bookmark anchor if present (e.g. _Toc227404347 for TOC click-to-jump)
    bm_names = [
        str(n)
        for n in oxml_xpath(p_el, "./w:bookmarkStart/@w:name")
        if str(n) and not str(n).startswith("_GoBack")
    ]
    bookmark_id = bm_names[0] if bm_names else None

    # 1.5 Check for OpenXML DrawingML WordprocessingGroup (<wpg:wgp>) or standalone shapes (<wps:wsp>)
    wgp_els = oxml_xpath(p_el, ".//wpg:wgp")
    if wgp_els:
        for wgp_el in wgp_els:
            result_blocks.append(_parse_drawing_group_element(p_el, wgp_el, notices))
        direct_text = "".join(oxml_xpath(p_el, "./w:r/w:t/text()")).strip()
        if not direct_text:
            return result_blocks
    else:
        wsp_els = oxml_xpath(p_el, ".//w:drawing//wps:wsp")
        if wsp_els:
            drw_blk = _parse_standalone_shape_element(p_el, wsp_els, notices)
            if drw_blk:
                result_blocks.append(drw_blk)
                direct_text = "".join(oxml_xpath(p_el, "./w:r/w:t/text()")).strip()
                if not direct_text:
                    return result_blocks

    # 2. Check for embedded drawing / inline image (<a:blip r:embed="..."/>)
    blips = oxml_xpath(p_el, ".//a:blip")
    if blips:
        r_embed = blips[0].get(qn("r:embed"))
        if r_embed and r_embed in document.part.related_parts:
            image_part = document.part.related_parts[r_embed]
            png_bytes, nat_w, nat_h = ensure_png_bytes(
                image_part.blob,
                getattr(image_part, "content_type", ""),
                notices,
                block_id,
            )
            extents = oxml_xpath(p_el, ".//wp:extent")
            if extents:
                cx = extents[0].get("cx")
                cy = extents[0].get("cy")
                w_px = emu_to_px(int(cx)) if cx else nat_w
                h_px = emu_to_px(int(cy)) if cy else nat_h
            else:
                w_px, h_px = nat_w, nat_h

            # Detect if original was floating wp:anchor and normalize to inline
            if oxml_xpath(p_el, ".//wp:anchor"):
                notices.append(
                    make_notice(
                        code="FLOATING_IMAGE_NORMALIZED",
                        category="layout",
                        message_zh="浮動繞圖圖片已自動轉換為雙平台相容之行內圖片",
                        message_en="Floating image was normalized to cross-platform inline image",
                        block_id=block_id,
                        original_value="wp:anchor",
                        normalized_value="wp:inline",
                    )
                )

            b64 = base64.b64encode(png_bytes).decode("ascii")
            result_blocks.append(
                {
                    "id": _new_id("img"),
                    "type": "image",
                    "dataUrl": f"data:image/png;base64,{b64}",
                    "widthPx": w_px,
                    "heightPx": h_px,
                    "align": "center",
                    "caption": has_text,
                }
            )
            return result_blocks

    # 3. Check for Horizontal Rule paragraph border
    bottom_bdr = oxml_xpath(p_el, "./w:pPr/w:pBdr/w:bottom")
    if bottom_bdr and not has_text:
        result_blocks.append({"id": _new_id("hr"), "type": "hr"})
        return result_blocks

    # 4. Determine paragraph style & formatting (using both direct name map and word/styles.xml metadata)
    style_val_list = oxml_xpath(p_el, "./w:pPr/w:pStyle/@w:val")
    raw_style = style_val_list[0] if style_val_list else "Normal"
    style_map = {
        "Title": "Title",
        "Subtitle": "Subtitle",
        "Heading1": "Heading 1",
        "Heading 1": "Heading 1",
        "Heading2": "Heading 2",
        "Heading 2": "Heading 2",
        "Heading3": "Heading 3",
        "Heading 3": "Heading 3",
        "Heading4": "Heading 4",
        "Heading 4": "Heading 4",
    }
    s_meta = (style_info_map or {}).get(raw_style, {})
    style_name = style_map.get(raw_style) or s_meta.get("mapped_style") or "Normal"

    # Also check paragraph-level <w:outlineLvl>
    p_ol_vals = oxml_xpath(p_el, "./w:pPr/w:outlineLvl/@w:val")
    if style_name == "Normal" and p_ol_vals and str(p_ol_vals[0]).isdigit():
        ol_num = int(p_ol_vals[0])
        if 0 <= ol_num <= 3:
            style_name = f"Heading {ol_num + 1}"

    jc_list = oxml_xpath(p_el, "./w:pPr/w:jc/@w:val")
    jc_val = jc_list[0] if jc_list else (s_meta.get("jc") or "left")
    if jc_val in ("distribute", "thaiDistribute"):
        notices.append(
            make_notice(
                code="ALIGN_DISTRIBUTE_NORMALIZED",
                category="layout",
                message_zh="Word 專屬分散對齊已自動正規化為雙平台支援之左右對齊 (Justify)",
                message_en="Distributed alignment was normalized to cross-platform Justify",
                block_id=block_id,
                original_value=jc_val,
                normalized_value="justify",
            )
        )
        align = "justify"
    elif jc_val in ("both", "justify"):
        align = "justify"
    elif jc_val in ("center", "right"):
        align = jc_val
    else:
        align = "left"

    # Blockquote detection (left border on paragraph)
    left_bdr = oxml_xpath(p_el, "./w:pPr/w:pBdr/w:left")
    is_blockquote = bool(left_bdr)

    # Indentation & Spacing (supports left, right, firstLine, and negative hanging indent)
    left_ind_list = oxml_xpath(p_el, "./w:pPr/w:ind/@w:left") or oxml_xpath(p_el, "./w:pPr/w:ind/@w:start")
    right_ind_list = oxml_xpath(p_el, "./w:pPr/w:ind/@w:right") or oxml_xpath(p_el, "./w:pPr/w:ind/@w:end")
    first_ind_list = oxml_xpath(p_el, "./w:pPr/w:ind/@w:firstLine")
    hanging_ind_list = oxml_xpath(p_el, "./w:pPr/w:ind/@w:hanging")
    left_indent_pt = (
        max(0.0, round(twips_to_pt(int(left_ind_list[0])), 2))
        if left_ind_list and str(left_ind_list[0]).lstrip("-").isdigit()
        else 0.0
    )
    right_indent_pt = (
        max(0.0, round(twips_to_pt(int(right_ind_list[0])), 2))
        if right_ind_list and str(right_ind_list[0]).lstrip("-").isdigit()
        else 0.0
    )
    if first_ind_list and str(first_ind_list[0]).lstrip("-").isdigit():
        first_indent_pt = round(twips_to_pt(int(first_ind_list[0])), 2)
    elif hanging_ind_list and str(hanging_ind_list[0]).lstrip("-").isdigit():
        first_indent_pt = -abs(round(twips_to_pt(int(hanging_ind_list[0])), 2))
    else:
        first_indent_pt = 0.0

    default_pt = float(s_meta.get("font_pt") or STYLE_DEFAULT_SIZES.get(style_name, 11.0))
    if raw_style in (style_info_map or {}):
        default_bold = bool(s_meta.get("bold", False))
    else:
        default_bold = bool(style_name in ("Title", "Heading 1", "Heading 2"))
    style_line_spacing = float(s_meta.get("line_spacing") if s_meta.get("line_spacing") is not None else 1.5)
    style_before_pt = float(s_meta.get("space_before_pt") if s_meta.get("space_before_pt") is not None else 0.0)
    style_after_pt = float(s_meta.get("space_after_pt") if s_meta.get("space_after_pt") is not None else 6.0)
    line_spacing, space_before_pt, space_after_pt = _extract_openxml_paragraph_spacing(
        p_el,
        default_font_pt=default_pt,
        default_line_spacing=style_line_spacing,
        default_before_pt=style_before_pt,
        default_after_pt=style_after_pt,
    )

    # Check for Word-only w14 text effects and strip/log them
    if oxml_xpath(p_el, ".//w14:glow | .//w14:reflection | .//w14:shadow | .//w14:textOutline"):
        notices.append(
            make_notice(
                code="PROPRIETARY_EFFECT_STRIPPED",
                category="effect",
                message_zh="已移除 Google Docs 不支援之 Word 專屬文字特效",
                message_en="Stripped Word-exclusive text effect unsupported by Google Docs",
                block_id=block_id,
                original_value="w14:textEffect",
                normalized_value="Standard Text Run",
            )
        )

    # Parse runs (including runs inside <w:hyperlink> and DrawingML textboxes <w:txbxContent>)
    runs: List[Dict[str, Any]] = []
    r_containers: List[Tuple[Any, Optional[str]]] = []
    for child in p_el.iterchildren():
        ctag = etree.QName(child).localname
        if ctag == "r":
            r_containers.append((child, None))
        elif ctag == "hyperlink":
            r_id = child.get(qn("r:id"))
            anchor = child.get(qn("w:anchor"))
            link_url: Optional[str] = None
            if r_id and r_id in document.part.rels:
                link_url = document.part.rels[r_id].target_ref
            elif anchor:
                link_url = f"#{anchor}"
            for sub_r in oxml_xpath(child, "./w:r"):
                r_containers.append((sub_r, link_url))

    for r_el, link_url in r_containers:
        if oxml_xpath(r_el, "./w:fldChar") or oxml_xpath(r_el, "./w:instrText"):
            continue
        t_parts: List[str] = []
        for sub in r_el.iterchildren():
            stag = etree.QName(sub).localname
            if stag == "t" and sub.text:
                t_parts.append(sub.text)
            elif stag == "tab":
                t_parts.append("    ")
            elif stag == "br" and sub.get(qn("w:type")) not in ("page", "column"):
                t_parts.append("\n")
        # Also extract text from DrawingML textboxes (<w:txbxContent>) inside this run if no direct <w:t>
        if not t_parts:
            txbx_texts = [
                "".join(oxml_xpath(tp, ".//w:t/text()")).strip()
                for tp in oxml_xpath(r_el, ".//w:txbxContent//w:p")
            ]
            txbx_filtered = [t for t in txbx_texts if t]
            if txbx_filtered:
                t_parts.append(" [" + " / ".join(txbx_filtered) + "] ")

        txt = "".join(t_parts)
        if not txt:
            continue

        # Extract font from w:eastAsia, w:ascii, or w:hAnsi, inheriting style/docDefaults eastAsia for CJK runs
        f_ea = oxml_xpath(r_el, "./w:rPr/w:rFonts/@w:eastAsia")
        p_f_ea = oxml_xpath(p_el, "./w:pPr/w:rPr/w:rFonts/@w:eastAsia")
        f_ascii = oxml_xpath(r_el, "./w:rPr/w:rFonts/@w:ascii")
        f_hansi = oxml_xpath(r_el, "./w:rPr/w:rFonts/@w:hAnsi")
        has_cjk = bool(re.search(r"[\u3000-\u9fff\uf900-\ufaff\uff00-\uffef]", txt))
        style_font_ea = s_meta.get("font_ea")
        if f_ea:
            raw_font = f_ea[0]
        elif has_cjk and (p_f_ea or style_font_ea):
            raw_font = (p_f_ea[0] if p_f_ea else None) or style_font_ea
        else:
            raw_font = (f_ascii[0] if f_ascii else None) or (f_hansi[0] if f_hansi else None) or style_font_ea or "Microsoft JhengHei"
        safe_font, _ = normalize_font(raw_font, notices=notices, block_id=block_id, default_font="Microsoft JhengHei")

        sz_vals = oxml_xpath(r_el, "./w:rPr/w:sz/@w:val")
        font_pt = half_points_to_pt(int(sz_vals[0])) if sz_vals and str(sz_vals[0]).isdigit() else default_pt

        r_b_explicit = oxml_xpath(r_el, "./w:rPr/w:b")
        if r_b_explicit:
            is_bold = bool(oxml_xpath(r_el, "./w:rPr/w:b[not(@w:val='0' or @w:val='false')]"))
        else:
            is_bold = default_bold
        is_italic = bool(oxml_xpath(r_el, "./w:rPr/w:i[not(@w:val='0' or @w:val='false')]"))
        is_underline = bool(oxml_xpath(r_el, "./w:rPr/w:u[not(@w:val='none')]"))
        is_strike = bool(oxml_xpath(r_el, "./w:rPr/w:strike[not(@w:val='0' or @w:val='false')]"))

        vert_vals = oxml_xpath(r_el, "./w:rPr/w:vertAlign/@w:val")
        is_sup = bool(vert_vals and vert_vals[0] == "superscript")
        is_sub = bool(vert_vals and vert_vals[0] == "subscript")

        color_vals = oxml_xpath(r_el, "./w:rPr/w:color/@w:val")
        raw_clr = color_vals[0] if color_vals else None
        if raw_clr and str(raw_clr).strip().lower() not in ("auto", "none", "transparent", "inherit"):
            hex_color = normalize_hex_color(raw_clr, "#000000") or "#000000"
            color_auto = False
        else:
            hex_color = "#000000"
            color_auto = True

        shd_vals = oxml_xpath(r_el, "./w:rPr/w:shd/@w:fill")
        hl_vals = oxml_xpath(r_el, "./w:rPr/w:highlight/@w:val")
        highlight = normalize_highlight_color((shd_vals[0] if shd_vals else None) or (hl_vals[0] if hl_vals else None))

        # If a single <w:r> explicitly specifies distinct w:eastAsia and w:ascii/w:hAnsi fonts
        # and contains mixed CJK + Latin characters, split into script-specific runs so both MS Word and Google Docs preserve both fonts
        explicit_latin_raw = (f_ascii[0] if f_ascii else None) or (f_hansi[0] if f_hansi else None)
        if f_ea and explicit_latin_raw and f_ea[0] != explicit_latin_raw and has_cjk and re.search(r"[\x21-\x7e]", txt):
            safe_cjk_font, _ = normalize_font(f_ea[0], notices=notices, block_id=block_id, default_font="Microsoft JhengHei")
            safe_latin_font, _ = normalize_font(explicit_latin_raw, notices=notices, block_id=block_id, default_font="Calibri")
            if safe_cjk_font != safe_latin_font:
                seg_text = ""
                seg_is_cjk: Optional[bool] = None
                cjk_char_re = re.compile(r"[\u2e80-\u9fff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef]")
                for idx_c, ch in enumerate(txt):
                    if ch in (" ", "\t", "\n"):
                        ch_cjk = seg_is_cjk if seg_is_cjk is not None else bool(cjk_char_re.match(txt[idx_c + 1 : idx_c + 2] or ""))
                    else:
                        ch_cjk = bool(cjk_char_re.match(ch))
                    if seg_is_cjk is None or ch_cjk == seg_is_cjk:
                        seg_text += ch
                        seg_is_cjk = ch_cjk
                    else:
                        seg_run: Dict[str, Any] = {
                            "text": seg_text,
                            "fontFamily": safe_cjk_font if seg_is_cjk else safe_latin_font,
                            "fontSizePt": font_pt,
                            "bold": is_bold,
                            "italic": is_italic,
                            "underline": is_underline,
                            "strike": is_strike,
                            "superscript": is_sup,
                            "subscript": is_sub,
                            "color": hex_color,
                            "highlight": highlight,
                            "link": link_url,
                        }
                        if color_auto:
                            seg_run["colorAuto"] = True
                        runs.append(seg_run)
                        seg_text = ch
                        seg_is_cjk = ch_cjk
                if seg_text:
                    seg_run_last: Dict[str, Any] = {
                        "text": seg_text,
                        "fontFamily": safe_cjk_font if seg_is_cjk else safe_latin_font,
                        "fontSizePt": font_pt,
                        "bold": is_bold,
                        "italic": is_italic,
                        "underline": is_underline,
                        "strike": is_strike,
                        "superscript": is_sup,
                        "subscript": is_sub,
                        "color": hex_color,
                        "highlight": highlight,
                        "link": link_url,
                    }
                    if color_auto:
                        seg_run_last["colorAuto"] = True
                    runs.append(seg_run_last)
                continue

        run_obj: Dict[str, Any] = {
            "text": txt,
            "fontFamily": safe_font,
            "fontSizePt": font_pt,
            "bold": is_bold,
            "italic": is_italic,
            "underline": is_underline,
            "strike": is_strike,
            "superscript": is_sup,
            "subscript": is_sub,
            "color": hex_color,
            "highlight": highlight,
            "link": link_url,
        }
        if color_auto:
            run_obj["colorAuto"] = True
        runs.append(run_obj)

    # Auto-number headings whose style definition includes <w:numPr> (such as localized chapter heading styles)
    if s_meta.get("has_num_pr") and style_name.startswith("Heading ") and runs and style_num_counters is not None:
        first_txt_check = runs[0]["text"].strip()
        if first_txt_check and not re.match(r"^\d+[\.\、\s]", first_txt_check):
            cnt = style_num_counters.get(raw_style, 0) + 1
            style_num_counters[raw_style] = cnt
            runs[0]["text"] = f"{cnt}. {runs[0]['text']}"

    # Detect list prefix or <w:numPr>
    list_type = "none"
    checked = False
    if runs:
        first_txt = runs[0]["text"]
        if first_txt.startswith("[x] ") or first_txt.startswith("[X] "):
            list_type = "checklist"
            checked = True
            runs[0]["text"] = first_txt[4:]
        elif first_txt.startswith("[ ] "):
            list_type = "checklist"
            checked = False
            runs[0]["text"] = first_txt[4:]
        elif first_txt.startswith("• "):
            list_type = "bullet"
            runs[0]["text"] = first_txt[2:]
        elif style_name == "Normal":
            m_ord = re.match(r"^(\d+)\.\s+", first_txt)
            if m_ord:
                list_type = "ordered"
                runs[0]["text"] = first_txt[m_ord.end():]
        runs = [r for r in runs if r["text"] != ""]

    if list_type == "none" and oxml_xpath(p_el, "./w:pPr/w:numPr") and not style_name.startswith("Heading "):
        list_type = "bullet"

    if not runs:
        runs = [
            {
                "text": "",
                "fontFamily": "Microsoft JhengHei",
                "fontSizePt": default_pt,
                "bold": default_bold,
                "italic": False,
                "underline": False,
                "strike": False,
                "superscript": False,
                "subscript": False,
                "color": "#1E293B",
                "highlight": None,
                "link": None,
            }
        ]

    resolved_left_pt = (
        0.0 if (is_blockquote or list_type != "none") and left_indent_pt <= 18.5 else left_indent_pt
    )
    resolved_first_pt = (
        max(-resolved_left_pt, first_indent_pt) if first_indent_pt < 0 else first_indent_pt
    )

    para_block: Dict[str, Any] = {
        "id": block_id,
        "type": "paragraph",
        "style": style_name,
        "align": align,
        "lineSpacing": line_spacing,
        "spaceBeforePt": space_before_pt,
        "spaceAfterPt": space_after_pt,
        "leftIndentPt": resolved_left_pt,
        "rightIndentPt": right_indent_pt,
        "firstLineIndentPt": resolved_first_pt,
        "listType": list_type,
        "checked": checked,
        "blockquote": is_blockquote,
        "runs": runs,
    }
    if bookmark_id:
        para_block["bookmarkId"] = bookmark_id
    if len(bm_names) > 1:
        para_block["bookmarkIds"] = bm_names

    result_blocks.append(para_block)
    return result_blocks


def _parse_table_element(
    tbl_el: Any,
    document: Any,
    notices: List[Dict[str, str]],
    style_info_map: Optional[Dict[str, Dict[str, Any]]] = None,
    nesting_depth: int = 0,
) -> Optional[Dict[str, Any]]:
    block_id = _new_id("tbl")
    captions = oxml_xpath(tbl_el, "./w:tblPr/w:tblCaption/@w:val")
    caption_tag = captions[0] if captions else ""

    if caption_tag.startswith("GoDOCXEDIT_TOC"):
        p_texts = ["".join(oxml_xpath(p, ".//w:t/text()")).strip() for p in oxml_xpath(tbl_el, ".//w:p")]
        title = p_texts[0] if p_texts else "文件目錄 / Table of Contents"
        toc_mode = "imported" if ":imported" in caption_tag else "dynamic"
        toc_entries: List[Dict[str, Any]] = []
        descs = oxml_xpath(tbl_el, "./w:tblPr/w:tblDescription/@w:val")
        if descs and descs[0]:
            try:
                decoded = base64.urlsafe_b64decode(descs[0].encode("ascii")).decode("utf-8")
                parsed_entries = json.loads(decoded)
                if isinstance(parsed_entries, list):
                    toc_entries = parsed_entries
            except Exception:
                pass
        return {
            "id": _new_id("toc"),
            "type": "toc",
            "title": title,
            "mode": toc_mode,
            "entries": toc_entries,
        }

    if caption_tag.startswith("GoDOCXEDIT_CALLOUT:"):
        tag_parts = caption_tag.split(":")
        variant = tag_parts[1] if len(tag_parts) >= 2 and tag_parts[1] else "info"
        cal_ls = 1.5
        cal_before = 4.0
        cal_after = 8.0
        if len(tag_parts) >= 5:
            try:
                cal_ls = round(max(1.0, min(3.0, float(tag_parts[2]))), 2)
                cal_before = round(max(0.0, min(72.0, float(tag_parts[3]))), 1)
                cal_after = round(max(0.0, min(72.0, float(tag_parts[4]))), 1)
            except ValueError:
                pass
        paragraphs = oxml_xpath(tbl_el, ".//w:p")
        if paragraphs and len(tag_parts) < 5:
            cal_ls, _, _ = _extract_openxml_paragraph_spacing(paragraphs[-1], default_font_pt=10.5, default_line_spacing=1.5)
        p_texts = ["".join(oxml_xpath(p, ".//w:t/text()")) for p in paragraphs]
        if len(p_texts) >= 2:
            title = p_texts[0].strip()
            body_text = "\n".join(p_texts[1:])
        else:
            title = ""
            body_text = p_texts[0] if p_texts else ""
        shd_fills = oxml_xpath(tbl_el, ".//w:tcPr/w:shd/@w:fill")
        bg_color = normalize_hex_color(shd_fills[0] if shd_fills else None, "#F0F7FF")
        left_colors = oxml_xpath(tbl_el, ".//w:tcPr/w:tcBorders/w:left/@w:color")
        border_color = normalize_hex_color(left_colors[0] if left_colors else None, "#0775BF")
        return {
            "id": _new_id("cal"),
            "type": "callout",
            "variant": variant,
            "title": title,
            "text": body_text,
            "fontFamily": "Courier New" if variant == "code" else "Microsoft JhengHei",
            "backgroundColor": bg_color,
            "borderColor": border_color,
            "lineSpacing": cal_ls,
            "spaceBeforePt": cal_before,
            "spaceAfterPt": cal_after,
        }

    tr_elements = oxml_xpath(tbl_el, "./w:tr")
    if not tr_elements:
        return None

    # Extract <w:tblGrid><w:gridCol w:w="..."/></w:tblGrid> column widths in Twips -> Pt
    grid_col_vals = oxml_xpath(tbl_el, "./w:tblGrid/w:gridCol/@w:w")
    col_widths_pt: List[float] = []
    for gw in grid_col_vals:
        if str(gw).lstrip("-").isdigit():
            col_widths_pt.append(round(twips_to_pt(int(gw)), 1))

    tbl_ls = 1.2 if len(col_widths_pt) > 8 else 1.35
    tbl_before = 2.0 if len(col_widths_pt) > 8 else 4.0
    tbl_after = 4.0 if len(col_widths_pt) > 8 else 8.0
    if caption_tag.startswith("GoDOCXEDIT_TABLE:"):
        t_parts = caption_tag.split(":")
        if len(t_parts) >= 4:
            try:
                tbl_ls = round(max(1.0, min(3.0, float(t_parts[1]))), 2)
                tbl_before = round(max(0.0, min(72.0, float(t_parts[2]))), 1)
                tbl_after = round(max(0.0, min(72.0, float(t_parts[3]))), 1)
            except ValueError:
                pass
    else:
        first_cell_p = oxml_xpath(tbl_el, "./w:tr/w:tc/w:p")
        if first_cell_p:
            tbl_ls, _, _ = _extract_openxml_paragraph_spacing(first_cell_p[0], default_font_pt=10.0, default_line_spacing=tbl_ls)

    rows: List[List[Dict[str, Any]]] = []
    row_heights_pt: List[Optional[float]] = []
    # Track active vertical merges by grid column index: grid_col -> (origin_row_idx, origin_cell_dict, col_span)
    active_vmerges: Dict[int, Tuple[int, Dict[str, Any], int]] = {}

    for r_idx, tr_el in enumerate(tr_elements):
        tr_h_vals = oxml_xpath(tr_el, "./w:trPr/w:trHeight/@w:val")
        if tr_h_vals and str(tr_h_vals[0]).isdigit():
            row_heights_pt.append(round(twips_to_pt(int(tr_h_vals[0])), 1))
        else:
            row_heights_pt.append(None)

        tc_elements = oxml_xpath(tr_el, "./w:tc")
        row_cells: List[Dict[str, Any]] = []
        grid_col_cursor = 0

        for tc_el in tc_elements:
            # 1. Horizontal merge (<w:gridSpan w:val="..."/>)
            gs_vals = oxml_xpath(tc_el, "./w:tcPr/w:gridSpan/@w:val")
            col_span = int(gs_vals[0]) if gs_vals and str(gs_vals[0]).isdigit() else 1
            col_span = max(1, col_span)

            # 2. Vertical merge (<w:vMerge w:val="restart"/> or <w:vMerge/>)
            vm_els = oxml_xpath(tc_el, "./w:tcPr/w:vMerge")
            vmerge_state: Optional[str] = None
            if vm_els:
                vm_val = vm_els[0].get(qn("w:val"))
                if vm_val == "restart":
                    vmerge_state = "restart"
                else:
                    vmerge_state = "continue"

            # Direct paragraphs only (./w:p) so nested table text is not duplicated into parent cell text
            cell_p_texts: List[str] = []
            for p in oxml_xpath(tc_el, "./w:p"):
                p_txt = "".join(oxml_xpath(p, ".//w:t/text()"))
                cell_p_texts.append(p_txt)
            text = "\n".join(cell_p_texts).strip("\n") if len(cell_p_texts) > 1 else (cell_p_texts[0] if cell_p_texts else "")

            # Nested sub-tables (./w:tbl)
            sub_tables: List[Dict[str, Any]] = []
            if nesting_depth < 2:
                for sub_tbl_el in oxml_xpath(tc_el, "./w:tbl"):
                    parsed_sub = _parse_table_element(
                        sub_tbl_el,
                        document,
                        notices,
                        style_info_map=style_info_map,
                        nesting_depth=nesting_depth + 1,
                    )
                    if parsed_sub and parsed_sub.get("type") == "table":
                        sub_tables.append(parsed_sub)

            shd_vals = oxml_xpath(tc_el, "./w:tcPr/w:shd/@w:fill")
            bg = normalize_hex_color(shd_vals[0] if shd_vals else None)
            f_ea = oxml_xpath(tc_el, "./w:p//w:rPr/w:rFonts/@w:eastAsia")
            f_ascii = oxml_xpath(tc_el, "./w:p//w:rPr/w:rFonts/@w:ascii")
            raw_font = (f_ea[0] if f_ea else None) or (f_ascii[0] if f_ascii else None) or "Microsoft JhengHei"
            safe_font, _ = normalize_font(raw_font, notices=notices, block_id=block_id, default_font="Microsoft JhengHei")

            sz_vals = oxml_xpath(tc_el, "./w:p//w:rPr/w:sz/@w:val")
            default_cell_pt = 9.0 if len(col_widths_pt) > 12 else 10.5
            font_pt = half_points_to_pt(int(sz_vals[0])) if sz_vals and str(sz_vals[0]).isdigit() else default_cell_pt

            is_bold = bool(oxml_xpath(tc_el, "./w:p//w:rPr/w:b[not(@w:val='0' or @w:val='false')]"))
            color_vals = oxml_xpath(tc_el, "./w:p//w:rPr/w:color/@w:val")
            cell_color = normalize_hex_color(color_vals[0] if color_vals else None, "#0F172A") or "#0F172A"

            jc_vals = oxml_xpath(tc_el, "./w:p/w:pPr/w:jc/@w:val")
            cell_align = jc_vals[0] if jc_vals and jc_vals[0] in ("left", "center", "right") else "left"

            va_vals = oxml_xpath(tc_el, "./w:tcPr/w:vAlign/@w:val")
            raw_va = va_vals[0] if va_vals else "center"
            v_align = "bottom" if raw_va == "bottom" else ("top" if raw_va == "top" else "center")

            # Per-cell border overrides (e.g., none / double / thick borders in forms)
            tc_borders: Dict[str, str] = {}
            for side in ("top", "bottom", "left", "right"):
                b_el_list = oxml_xpath(tc_el, f"./w:tcPr/w:tcBorders/w:{side}")
                if b_el_list:
                    b_el = b_el_list[0]
                    b_val = b_el.get(qn("w:val")) or "single"
                    if b_val in ("nil", "none"):
                        tc_borders[side] = "none"
                    else:
                        b_sz = b_el.get(qn("w:sz"))
                        b_col = normalize_hex_color(b_el.get(qn("w:color")), "#64748B") or "#64748B"
                        px_w = max(1.0, round(int(b_sz) / 8.0, 1)) if b_sz and str(b_sz).isdigit() else 1.0
                        css_style = "double" if b_val == "double" else ("dashed" if "dash" in b_val else ("dotted" if "dot" in b_val else "solid"))
                        if css_style == "double":
                            px_w = max(3.0, px_w)
                        tc_borders[side] = f"{px_w}px {css_style} {b_col}"

            cell_dict: Dict[str, Any] = {
                "text": text,
                "backgroundColor": bg,
                "fontFamily": safe_font,
                "fontSizePt": font_pt,
                "bold": is_bold,
                "color": cell_color,
                "align": cell_align,
                "vAlign": v_align,
                "colSpan": col_span,
                "rowSpan": 1,
                "merged": False,
            }
            if tc_borders:
                cell_dict["borders"] = tc_borders
            if sub_tables:
                cell_dict["subTables"] = sub_tables

            if vmerge_state == "restart":
                active_vmerges[grid_col_cursor] = (r_idx, cell_dict, col_span)
            elif vmerge_state == "continue":
                origin = active_vmerges.get(grid_col_cursor)
                if origin is not None:
                    origin_r_idx, origin_cell, _ = origin
                    origin_cell["rowSpan"] = int(origin_cell.get("rowSpan", 1)) + 1
                    cell_dict["merged"] = True
                else:
                    # Fallback if a Word table has <w:vMerge/> without an explicit w:val="restart" on the row directly above
                    if r_idx > 0 and rows:
                        prev_row = rows[-1]
                        acc_c = 0
                        for prev_cell in prev_row:
                            if acc_c == grid_col_cursor:
                                prev_cell["rowSpan"] = int(prev_cell.get("rowSpan", 1)) + 1
                                active_vmerges[grid_col_cursor] = (r_idx - 1, prev_cell, col_span)
                                cell_dict["merged"] = True
                                break
                            acc_c += int(prev_cell.get("colSpan", 1))
            else:
                if grid_col_cursor in active_vmerges:
                    del active_vmerges[grid_col_cursor]

            row_cells.append(cell_dict)
            grid_col_cursor += col_span

        if row_cells:
            rows.append(row_cells)

    tbl_result: Dict[str, Any] = {
        "id": block_id,
        "type": "table",
        "rows": rows,
        "headerRow": len(col_widths_pt) <= 8,
        "borderColor": "#CBD5E1",
        "borderWidthPt": 1.0,
        "lineSpacing": tbl_ls,
        "spaceBeforePt": tbl_before,
        "spaceAfterPt": tbl_after,
    }
    if col_widths_pt:
        tbl_result["colWidths"] = col_widths_pt
    if any(h is not None for h in row_heights_pt):
        tbl_result["rowHeightsPt"] = [h if h is not None else 0.0 for h in row_heights_pt]
    return tbl_result


# ============================================================================
# Multi-Format Exporters & Importers (.odt, .rtf, .html, .md, .txt)
# ============================================================================

def _summarize_drawing_block_text(block: Dict[str, Any]) -> str:
    cap = str(block.get("caption") or "").strip()
    sh_texts = [
        str(s.get("text") or "").strip().replace("\n", " ")
        for s in (block.get("shapes") or [])
        if str(s.get("text") or "").strip()
    ]
    header = f"[繪圖畫布 / Drawing: {cap}]" if cap else "[繪圖畫布 / Drawing]"
    if sh_texts:
        return f"{header} " + " -> ".join(sh_texts)
    return header


def _render_drawing_block_to_svg(block: Dict[str, Any]) -> str:
    """Render a DrawingBlock into standalone inline SVG for HTML export."""
    w = max(120, int(round(float(block.get("widthPx") or 560))))
    h = max(80, int(round(float(block.get("heightPx") or 300))))
    bg = str(block.get("backgroundColor") or "transparent")
    bdr = str(block.get("borderColor") or "transparent")
    shapes = block.get("shapes") or []
    connectors = block.get("connectors") or []

    parts: List[str] = []
    if bg and bg.lower() not in ("none", "transparent"):
        parts.append(f'<rect x="0" y="0" width="{w}" height="{h}" fill="{html_lib.escape(bg)}" />')
    if bdr and bdr.lower() not in ("none", "transparent"):
        parts.append(f'<rect x="0.5" y="0.5" width="{w-1}" height="{h-1}" fill="none" stroke="{html_lib.escape(bdr)}" stroke-width="1" />')

    def _dash_attr(d: str) -> str:
        if d == "dashed":
            return ' stroke-dasharray="6,4"'
        if d == "dotted":
            return ' stroke-dasharray="2,3"'
        return ""

    for sh in shapes:
        sx = float(sh.get("x") or 0)
        sy = float(sh.get("y") or 0)
        sw = max(12.0, float(sh.get("width") or 120))
        sh_h = max(12.0, float(sh.get("height") or 60))
        rot = float(sh.get("rotation") or 0.0)
        cx = sx + sw / 2.0
        cy = sy + sh_h / 2.0
        tf = f' transform="rotate({rot:g} {cx:g} {cy:g})"' if abs(rot) > 0.05 else ""
        kind = str(sh.get("kind") or "rect")
        fill = html_lib.escape(str(sh.get("fillColor") or "none"))
        if fill.lower() == "transparent":
            fill = "none"
        stroke = html_lib.escape(str(sh.get("strokeColor") or "none"))
        sw_pt = float(sh.get("strokeWidthPt") if sh.get("strokeWidthPt") is not None else 1.5)
        if stroke.lower() == "transparent" or sw_pt <= 0:
            stroke = "none"
        sw_px = round(sw_pt * 1.333, 2)
        da = _dash_attr(str(sh.get("strokeDash") or "solid"))

        if kind == "ellipse":
            geom = f'<ellipse cx="{cx:g}" cy="{cy:g}" rx="{sw/2:g}" ry="{sh_h/2:g}" fill="{fill}" stroke="{stroke}" stroke-width="{sw_px}"{da}/>'
        elif kind == "roundRect":
            rx = min(14.0, sw * 0.16, sh_h * 0.25)
            geom = f'<rect x="{sx:g}" y="{sy:g}" width="{sw:g}" height="{sh_h:g}" rx="{rx:g}" fill="{fill}" stroke="{stroke}" stroke-width="{sw_px}"{da}/>'
        elif kind == "diamond":
            pts = f"{cx:g},{sy:g} {sx+sw:g},{cy:g} {cx:g},{sy+sh_h:g} {sx:g},{cy:g}"
            geom = f'<polygon points="{pts}" fill="{fill}" stroke="{stroke}" stroke-width="{sw_px}"{da}/>'
        elif kind == "triangle":
            pts = f"{cx:g},{sy:g} {sx+sw:g},{sy+sh_h:g} {sx:g},{sy+sh_h:g}"
            geom = f'<polygon points="{pts}" fill="{fill}" stroke="{stroke}" stroke-width="{sw_px}"{da}/>'
        elif kind == "parallelogram":
            sk = sw * 0.18
            pts = f"{sx+sk:g},{sy:g} {sx+sw:g},{sy:g} {sx+sw-sk:g},{sy+sh_h:g} {sx:g},{sy+sh_h:g}"
            geom = f'<polygon points="{pts}" fill="{fill}" stroke="{stroke}" stroke-width="{sw_px}"{da}/>'
        elif kind == "hexagon":
            sk = sw * 0.2
            pts = f"{sx+sk:g},{sy:g} {sx+sw-sk:g},{sy:g} {sx+sw:g},{cy:g} {sx+sw-sk:g},{sy+sh_h:g} {sx+sk:g},{sy+sh_h:g} {sx:g},{cy:g}"
            geom = f'<polygon points="{pts}" fill="{fill}" stroke="{stroke}" stroke-width="{sw_px}"{da}/>'
        else:
            geom = f'<rect x="{sx:g}" y="{sy:g}" width="{sw:g}" height="{sh_h:g}" fill="{fill}" stroke="{stroke}" stroke-width="{sw_px}"{da}/>'

        txt = html_lib.escape(str(sh.get("text") or ""))
        t_el = ""
        if txt:
            ff = html_lib.escape(str(sh.get("fontFamily") or "Microsoft JhengHei"))
            fs = float(sh.get("fontSizePt") or 11.0)
            tc = html_lib.escape(str(sh.get("textColor") or "#1E293B"))
            fw = "700" if sh.get("bold") else "400"
            t_el = f'<text x="{cx:g}" y="{cy:g}" text-anchor="middle" dominant-baseline="central" font-family="\'{ff}\',sans-serif" font-size="{fs:g}pt" font-weight="{fw}" fill="{tc}">{txt}</text>'
        parts.append(f"<g{tf}>{geom}{t_el}</g>")

    for c in connectors:
        x1 = float(c.get("x1") or 0)
        y1 = float(c.get("y1") or 0)
        x2 = float(c.get("x2") or 100)
        y2 = float(c.get("y2") or 0)
        sc = html_lib.escape(str(c.get("strokeColor") or "#0775BF"))
        sw_px = round(max(1.0, float(c.get("strokeWidthPt") or 2.0)) * 1.333, 2)
        da = _dash_attr(str(c.get("strokeDash") or "solid"))
        routing = str(c.get("routing") or "straight")
        if routing == "elbow" and abs(x2 - x1) > 1 and abs(y2 - y1) > 1:
            pts = _compute_elbow_vml_points(int(round(x1)), int(round(y1)), int(round(x2)), int(round(y2)))
            parts.append(f'<polyline points="{pts}" fill="none" stroke="{sc}" stroke-width="{sw_px}"{da}/>')
        else:
            parts.append(f'<line x1="{x1:g}" y1="{y1:g}" x2="{x2:g}" y2="{y2:g}" stroke="{sc}" stroke-width="{sw_px}"{da}/>')
        lbl = html_lib.escape(str(c.get("label") or "").strip())
        if lbl:
            mx = (x1 + x2) / 2.0
            my = (y1 + y2) / 2.0
            parts.append(
                f'<text x="{mx:g}" y="{my - 4:g}" text-anchor="middle" font-size="9.5pt" fill="#1E293B">{lbl}</text>'
            )

    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" style="max-width:100%;height:auto;">{"".join(parts)}</svg>'


def export_to_markdown(doc_model: Dict[str, Any]) -> str:
    lines: List[str] = []
    blocks = doc_model.get("blocks") or []
    ordered_idx = 0

    for block in blocks:
        btype = block.get("type", "paragraph")
        if btype == "paragraph":
            style = block.get("style", "Normal")
            text = _runs_to_markdown(block.get("runs") or [])
            list_type = block.get("listType", "none")
            if list_type == "ordered":
                ordered_idx += 1
            else:
                ordered_idx = 0

            if style == "Title":
                lines.append(f"# {text}")
            elif style == "Subtitle":
                lines.append(f"*{text}*")
            elif style == "Heading 1":
                lines.append(f"# {text}")
            elif style == "Heading 2":
                lines.append(f"## {text}")
            elif style == "Heading 3":
                lines.append(f"### {text}")
            elif style == "Heading 4":
                lines.append(f"#### {text}")
            elif block.get("blockquote"):
                lines.append(f"> {text}")
            elif list_type == "bullet":
                lines.append(f"- {text}")
            elif list_type == "ordered":
                lines.append(f"{ordered_idx}. {text}")
            elif list_type == "checklist":
                mark = "x" if block.get("checked") else " "
                lines.append(f"- [{mark}] {text}")
            else:
                lines.append(text)
            lines.append("")
        elif btype == "table":
            rows = block.get("rows") or []
            if rows:
                num_cols = max((len(r) for r in rows), default=1)
                for r_idx, row in enumerate(rows):
                    cells = [str(row[c].get("text", "") if c < len(row) else "").replace("\n", " ") for c in range(num_cols)]
                    lines.append("| " + " | ".join(cells) + " |")
                    if r_idx == 0:
                        lines.append("| " + " | ".join(["---"] * num_cols) + " |")
                lines.append("")
        elif btype == "callout":
            variant = block.get("variant", "info")
            title = str(block.get("title") or "").strip()
            body = str(block.get("text") or "")
            if variant == "code":
                lines.append("```")
                lines.append(body)
                lines.append("```")
            else:
                if title:
                    lines.append(f"> **{title}**")
                for ln in body.splitlines() or [""]:
                    lines.append(f"> {ln}")
            lines.append("")
        elif btype == "toc":
            lines.append(f"## {block.get('title', 'Table of Contents')}")
            for b in blocks:
                if b.get("type") == "paragraph" and str(b.get("style", "")).startswith("Heading "):
                    lvl = int(str(b.get("style"))[-1])
                    htxt = "".join(str(r.get("text") or "") for r in (b.get("runs") or [])).strip()
                    lines.append(f"{'  ' * (lvl - 1)}- {htxt}")
            lines.append("")
        elif btype == "hr":
            lines.append("---")
            lines.append("")
        elif btype == "drawing":
            lines.append(f"> {_summarize_drawing_block_text(block)}")
            lines.append("")
        elif btype == "page_break":
            lines.append("<!-- PAGE_BREAK -->")
            lines.append("")
        elif btype == "section_break":
            next_orient = block.get("nextOrientation", "portrait")
            lines.append(f"<!-- SECTION_BREAK:{next_orient} -->")
            lines.append("")
    return "\n".join(lines).strip() + "\n"


def _runs_to_markdown(runs: List[Dict[str, Any]]) -> str:
    parts: List[str] = []
    for r in runs:
        t = str(r.get("text") or "")
        if not t:
            continue
        if r.get("bold") and r.get("italic"):
            t = f"***{t}***"
        elif r.get("bold"):
            t = f"**{t}**"
        elif r.get("italic"):
            t = f"*{t}*"
        if r.get("strike"):
            t = f"~~{t}~~"
        if r.get("link"):
            t = f"[{t}]({r['link']})"
        parts.append(t)
    return "".join(parts)


def import_from_markdown(md_text: str, title: str = "Document.md") -> Dict[str, Any]:
    text = restore_utf8_mojibake(md_text).replace("\r\n", "\n")
    model = create_empty_document_model(title=title)
    blocks: List[Dict[str, Any]] = []
    lines = text.split("\n")
    i = 0
    while i < len(lines):
        line = lines[i]
        stripped = line.strip()
        if not stripped:
            i += 1
            continue
        if stripped in ("---", "***", "___"):
            blocks.append({"id": _new_id("hr"), "type": "hr"})
            i += 1
            continue
        if stripped == "<!-- PAGE_BREAK -->":
            blocks.append({"id": _new_id("pb"), "type": "page_break"})
            i += 1
            continue
        if stripped.startswith("<!-- SECTION_BREAK"):
            next_orient = "landscape" if "landscape" in stripped else "portrait"
            blocks.append({"id": _new_id("sb"), "type": "section_break", "nextOrientation": next_orient})
            i += 1
            continue
        if stripped.startswith("```"):
            code_lines: List[str] = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                code_lines.append(lines[i])
                i += 1
            i += 1
            blocks.append(
                {
                    "id": _new_id("cal"),
                    "type": "callout",
                    "variant": "code",
                    "title": "Code Block",
                    "text": "\n".join(code_lines),
                    "fontFamily": "Courier New",
                    "backgroundColor": "#F8FAFC",
                    "borderColor": "#334155",
                }
            )
            continue
        if stripped.startswith("|") and stripped.endswith("|"):
            table_rows: List[List[Dict[str, Any]]] = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                row_line = lines[i].strip().strip("|")
                cells = [c.strip() for c in row_line.split("|")]
                if not all(re.match(r"^:?-+:?$", c) for c in cells if c):
                    table_rows.append(
                        [
                            {
                                "text": c,
                                "backgroundColor": "#EBF5FF" if len(table_rows) == 0 else None,
                                "fontFamily": "Microsoft JhengHei",
                                "fontSizePt": 10.5,
                                "bold": len(table_rows) == 0,
                                "color": "#0F172A",
                                "align": "left",
                            }
                            for c in cells
                        ]
                    )
                i += 1
            if table_rows:
                blocks.append(
                    {
                        "id": _new_id("tbl"),
                        "type": "table",
                        "rows": table_rows,
                        "headerRow": True,
                        "borderColor": "#CBD5E1",
                        "borderWidthPt": 1.0,
                    }
                )
            continue

        style = "Normal"
        list_type = "none"
        checked = False
        blockquote = False
        content = stripped

        if stripped.startswith("#### "):
            style = "Heading 4"
            content = stripped[5:].strip()
        elif stripped.startswith("### "):
            style = "Heading 3"
            content = stripped[4:].strip()
        elif stripped.startswith("## "):
            style = "Heading 2"
            content = stripped[3:].strip()
        elif stripped.startswith("# "):
            style = "Heading 1"
            content = stripped[2:].strip()
        elif stripped.startswith("> "):
            blockquote = True
            content = stripped[2:].strip()
        elif stripped.startswith("- [x] ") or stripped.startswith("- [X] "):
            list_type = "checklist"
            checked = True
            content = stripped[6:].strip()
        elif stripped.startswith("- [ ] "):
            list_type = "checklist"
            checked = False
            content = stripped[6:].strip()
        elif stripped.startswith("- ") or stripped.startswith("* "):
            list_type = "bullet"
            content = stripped[2:].strip()
        else:
            m_ord = re.match(r"^(\d+)\.\s+(.*)$", stripped)
            if m_ord:
                list_type = "ordered"
                content = m_ord.group(2).strip()

        clean_content = re.sub(r"\*\*(.*?)\*\*", r"\1", content)
        is_bold = ("**" in content) or style.startswith("Heading ")
        blocks.append(
            {
                "id": _new_id("p"),
                "type": "paragraph",
                "style": style,
                "align": "left",
                "lineSpacing": 1.5,
                "spaceBeforePt": 6 if style.startswith("Heading ") else 0,
                "spaceAfterPt": 8,
                "leftIndentPt": 0,
                "firstLineIndentPt": 0,
                "listType": list_type,
                "checked": checked,
                "blockquote": blockquote,
                "runs": [
                    {
                        "text": clean_content,
                        "fontFamily": "Microsoft JhengHei",
                        "fontSizePt": STYLE_DEFAULT_SIZES.get(style, 11.0),
                        "bold": is_bold,
                        "italic": False,
                        "underline": False,
                        "strike": False,
                        "superscript": False,
                        "subscript": False,
                        "color": "#1E293B",
                        "highlight": None,
                        "link": None,
                    }
                ],
            }
        )
        i += 1

    model["blocks"] = blocks or model["blocks"]
    return model


def export_to_plain_text(doc_model: Dict[str, Any]) -> str:
    out: List[str] = []
    for block in doc_model.get("blocks") or []:
        btype = block.get("type", "paragraph")
        if btype == "paragraph":
            txt = "".join(str(r.get("text") or "") for r in (block.get("runs") or []))
            out.append(txt)
        elif btype == "table":
            for row in block.get("rows") or []:
                out.append("\t".join(str(c.get("text") or "") for c in row))
        elif btype == "callout":
            title = str(block.get("title") or "").strip()
            body = str(block.get("text") or "")
            out.append(f"[{title}] {body}" if title else body)
        elif btype == "hr":
            out.append("-" * 40)
        elif btype == "drawing":
            out.append(_summarize_drawing_block_text(block))
    return "\n\n".join(out).strip() + "\n"


def import_from_plain_text(txt: str, title: str = "Document.txt") -> Dict[str, Any]:
    clean = restore_utf8_mojibake(txt).replace("\r\n", "\n")
    model = create_empty_document_model(title=title)
    paragraphs = [p for p in clean.split("\n") if p.strip() or len(clean.split("\n")) == 1]
    blocks: List[Dict[str, Any]] = []
    for line in paragraphs:
        blocks.append(
            {
                "id": _new_id("p"),
                "type": "paragraph",
                "style": "Normal",
                "align": "left",
                "lineSpacing": 1.5,
                "spaceBeforePt": 0,
                "spaceAfterPt": 8,
                "leftIndentPt": 0,
                "firstLineIndentPt": 0,
                "listType": "none",
                "checked": False,
                "blockquote": False,
                "runs": [
                    {
                        "text": line,
                        "fontFamily": "Microsoft JhengHei",
                        "fontSizePt": 11,
                        "bold": False,
                        "italic": False,
                        "underline": False,
                        "strike": False,
                        "superscript": False,
                        "subscript": False,
                        "color": "#1E293B",
                        "highlight": None,
                        "link": None,
                    }
                ],
            }
        )
    model["blocks"] = blocks or model["blocks"]
    return model


def export_to_html(doc_model: Dict[str, Any]) -> str:
    ps = doc_model.get("pageSetup") or default_page_setup()
    cols = int(ps.get("columns", 1) or 1)
    body_parts: List[str] = []
    blocks = doc_model.get("blocks") or []

    for b in blocks:
        btype = b.get("type", "paragraph")
        if btype == "paragraph":
            style = b.get("style", "Normal")
            tag_map = {
                "Title": "h1",
                "Subtitle": "h2",
                "Heading 1": "h1",
                "Heading 2": "h2",
                "Heading 3": "h3",
                "Heading 4": "h4",
                "Normal": "p",
            }
            tag = tag_map.get(style, "p")
            if b.get("blockquote"):
                tag = "blockquote"
            align = b.get("align", "left")
            runs_html: List[str] = []
            for r in b.get("runs") or []:
                t = html_lib.escape(str(r.get("text") or ""))
                ff = html_lib.escape(str(r.get("fontFamily") or "Microsoft JhengHei"))
                fs = float(r.get("fontSizePt") or 11.0)
                col = html_lib.escape(str(r.get("color") or "#1E293B"))
                hl = r.get("highlight")
                css = f"font-family:'{ff}',sans-serif;font-size:{fs}pt;color:{col};"
                if r.get("bold"):
                    css += "font-weight:700;"
                if r.get("italic"):
                    css += "font-style:italic;"
                if r.get("underline"):
                    css += "text-decoration:underline;"
                if r.get("strike"):
                    css += "text-decoration:line-through;"
                if hl:
                    css += f"background-color:{html_lib.escape(str(hl))};"
                inner = f"<span style=\"{css}\">{t}</span>"
                if r.get("superscript"):
                    inner = f"<sup>{inner}</sup>"
                elif r.get("subscript"):
                    inner = f"<sub>{inner}</sub>"
                runs_html.append(inner)
            prefix = ""
            if b.get("listType") == "bullet":
                prefix = "• "
            elif b.get("listType") == "checklist":
                prefix = "[x] " if b.get("checked") else "[ ] "
            body_parts.append(
                f"<{tag} data-style=\"{style}\" style=\"text-align:{align};margin:6pt 0;\">{prefix}{''.join(runs_html)}</{tag}>"
            )
        elif btype == "table":
            rows_html: List[str] = []
            for r_idx, row in enumerate(b.get("rows") or []):
                cells_html: List[str] = []
                for c in row:
                    if c.get("merged"):
                        continue
                    bg = c.get("backgroundColor") or ("#EBF5FF" if (r_idx == 0 and b.get("headerRow", True)) else "#FFFFFF")
                    txt = html_lib.escape(str(c.get("text") or ""))
                    fw = "700" if c.get("bold") or (r_idx == 0 and b.get("headerRow", True)) else "400"
                    cs = int(c.get("colSpan", 1) or 1)
                    rs = int(c.get("rowSpan", 1) or 1)
                    span_attrs = (f" colspan=\"{cs}\"" if cs > 1 else "") + (f" rowspan=\"{rs}\"" if rs > 1 else "")
                    cells_html.append(
                        f"<td{span_attrs} style=\"border:1px solid #CBD5E1;padding:6px 8px;background:{bg};font-weight:{fw};\">{txt}</td>"
                    )
                rows_html.append(f"<tr>{''.join(cells_html)}</tr>")
            body_parts.append(
                f"<table style=\"border-collapse:collapse;width:100%;margin:12pt 0;\">{''.join(rows_html)}</table>"
            )
        elif btype == "callout":
            bg = b.get("backgroundColor") or "#F0F7FF"
            bdr = b.get("borderColor") or "#0775BF"
            title = html_lib.escape(str(b.get("title") or ""))
            txt = html_lib.escape(str(b.get("text") or ""))
            ff = "Courier New" if b.get("variant") == "code" else "Microsoft JhengHei"
            t_html = f"<div style=\"font-weight:700;color:{bdr};margin-bottom:4px;\">{title}</div>" if title else ""
            body_parts.append(
                f"<div data-callout=\"{b.get('variant', 'info')}\" style=\"background:{bg};border-left:4px solid {bdr};padding:12px 16px;margin:10pt 0;font-family:'{ff}',monospace;white-space:pre-wrap;\">{t_html}{txt}</div>"
            )
        elif btype == "image":
            src = html_lib.escape(str(b.get("dataUrl") or ""))
            w = int(b.get("widthPx") or 400)
            cap = html_lib.escape(str(b.get("caption") or ""))
            body_parts.append(
                f"<figure style=\"text-align:{b.get('align', 'center')};margin:12pt 0;\"><img src=\"{src}\" width=\"{w}\" alt=\"{cap}\"/><figcaption style=\"font-size:9.5pt;color:#64748B;\">{cap}</figcaption></figure>"
            )
        elif btype == "drawing":
            svg_html = _render_drawing_block_to_svg(b)
            cap = html_lib.escape(str(b.get("caption") or ""))
            cap_html = f"<figcaption style=\"font-size:9.5pt;color:#64748B;\">{cap}</figcaption>" if cap else ""
            body_parts.append(
                f"<figure style=\"text-align:{b.get('align', 'center')};margin:12pt 0;\">{svg_html}{cap_html}</figure>"
            )
        elif btype == "toc":
            body_parts.append(
                f"<div data-toc=\"true\" style=\"background:#F8FAFC;border-left:4px solid #0775BF;padding:12px 16px;margin:10pt 0;\"><strong>{html_lib.escape(str(b.get('title') or 'Table of Contents'))}</strong></div>"
            )
        elif btype == "hr":
            body_parts.append("<hr style=\"border:none;border-top:1px solid #94A3B8;margin:12pt 0;\"/>")
        elif btype == "page_break":
            body_parts.append("<div style=\"page-break-after:always;border-bottom:1px dashed #CBD5E1;margin:16pt 0;\"></div>")

    title_esc = html_lib.escape(str(doc_model.get("title") or "GoDOCXEDIT Document"))
    paper_size = ps.get("paperSize", "A4")
    if paper_size not in PAPER_DIMENSIONS_MM:
        paper_size = "A4"
    pw_mm, ph_mm = PAPER_DIMENSIONS_MM[paper_size]
    orient = ps.get("orientation", "portrait")
    body_max_w_mm = max(pw_mm, ph_mm) if orient == "landscape" else min(pw_mm, ph_mm)
    return f"""<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8"/>
<title>{title_esc}</title>
<style>
  @page {{ size: {paper_size} {orient}; margin: 20mm; }}
  body {{ font-family: 'Microsoft JhengHei', 'Calibri', sans-serif; color: #1E293B; max-width: {body_max_w_mm}mm; margin: 24px auto; padding: 24px; line-height: 1.5; column-count: {cols}; column-gap: 24px; }}
  blockquote {{ border-left: 4px solid #0775BF; background: #F0F7FF; margin: 8pt 0; padding: 8px 14px; }}
</style>
</head>
<body>
{''.join(body_parts)}
</body>
</html>
"""


def import_from_html(html_text: str, title: str = "Document.html") -> Dict[str, Any]:
    clean = restore_utf8_mojibake(html_text)
    notices: List[Dict[str, str]] = []
    model = create_empty_document_model(title=title)
    blocks: List[Dict[str, Any]] = []

    try:
        parser = etree.HTMLParser()
        tree = etree.fromstring(clean.encode("utf-8"), parser=parser)
        body = tree.find(".//body")
        nodes = list(body) if body is not None else []
    except Exception:
        nodes = []

    for el in nodes:
        if not isinstance(el.tag, str):
            continue
        tag = el.tag.lower()
        if tag == "hr":
            blocks.append({"id": _new_id("hr"), "type": "hr"})
        elif tag == "table":
            rows: List[List[Dict[str, Any]]] = []
            for tr in el.findall(".//tr"):
                row_cells: List[Dict[str, Any]] = []
                for td in tr.findall("./td") + tr.findall("./th"):
                    txt = "".join(td.itertext()).strip()
                    row_cells.append(
                        {
                            "text": txt,
                            "backgroundColor": "#EBF5FF" if td.tag.lower() == "th" else None,
                            "fontFamily": "Microsoft JhengHei",
                            "fontSizePt": 10.5,
                            "bold": td.tag.lower() == "th",
                            "color": "#0F172A",
                            "align": "left",
                        }
                    )
                if row_cells:
                    rows.append(row_cells)
            if rows:
                blocks.append(
                    {
                        "id": _new_id("tbl"),
                        "type": "table",
                        "rows": rows,
                        "headerRow": True,
                        "borderColor": "#CBD5E1",
                        "borderWidthPt": 1.0,
                    }
                )
        elif tag == "div" and el.get("data-callout"):
            txt = "".join(el.itertext()).strip()
            blocks.append(
                {
                    "id": _new_id("cal"),
                    "type": "callout",
                    "variant": el.get("data-callout", "info"),
                    "title": "",
                    "text": txt,
                    "fontFamily": "Microsoft JhengHei",
                    "backgroundColor": "#F0F7FF",
                    "borderColor": "#0775BF",
                }
            )
        else:
            txt = "".join(el.itertext()).strip()
            if not txt:
                continue
            style_map = {
                "h1": el.get("data-style") or "Heading 1",
                "h2": el.get("data-style") or "Heading 2",
                "h3": "Heading 3",
                "h4": "Heading 4",
            }
            style = style_map.get(tag, "Normal")
            font_name = "Microsoft JhengHei"
            for span in el.findall(".//span"):
                st = span.get("style", "")
                m_ff = re.search(r"font-family\s*:\s*([^;]+)", st, re.I)
                if m_ff:
                    font_name, _ = normalize_font(m_ff.group(1), notices=notices)
                    break
            blocks.append(
                {
                    "id": _new_id("p"),
                    "type": "paragraph",
                    "style": style,
                    "align": "left",
                    "lineSpacing": 1.5,
                    "spaceBeforePt": 0,
                    "spaceAfterPt": 8,
                    "leftIndentPt": 0,
                    "firstLineIndentPt": 0,
                    "listType": "none",
                    "checked": False,
                    "blockquote": tag == "blockquote",
                    "runs": [
                        {
                            "text": txt,
                            "fontFamily": font_name,
                            "fontSizePt": STYLE_DEFAULT_SIZES.get(style, 11.0),
                            "bold": tag in ("h1", "h2", "h3"),
                            "italic": False,
                            "underline": False,
                            "strike": False,
                            "superscript": False,
                            "subscript": False,
                            "color": "#1E293B",
                            "highlight": None,
                            "link": None,
                        }
                    ],
                }
            )

    if blocks:
        model["blocks"] = blocks
    model["notices"] = notices
    model["wasNormalizedOnImport"] = len(notices) > 0
    return model


def _rtf_escape_unicode(text: str) -> str:
    out: List[str] = []
    for ch in text:
        code = ord(ch)
        if ch in ("\\", "{", "}"):
            out.append(f"\\{ch}")
        elif ch == "\n":
            out.append("\\line ")
        elif 32 <= code <= 126:
            out.append(ch)
        else:
            signed = code if code < 32768 else code - 65536
            out.append(f"\\u{signed}?")
    return "".join(out)


def export_to_rtf(doc_model: Dict[str, Any]) -> str:
    font_tbl = "".join(f"{{\\f{idx}\\fnil {fn};}}" for idx, fn in enumerate(SAFE_FONTS))
    lines = [f"{{\\rtf1\\ansi\\deff0{{\\fonttbl{font_tbl}}}\\uc1"]
    for b in doc_model.get("blocks") or []:
        btype = b.get("type", "paragraph")
        if btype == "paragraph":
            runs_rtf: List[str] = []
            for r in b.get("runs") or []:
                fn = r.get("fontFamily", "Microsoft JhengHei")
                f_idx = SAFE_FONTS.index(fn) if fn in SAFE_FONTS else 0
                half_pts = pt_to_half_points(float(r.get("fontSizePt") or 11.0))
                b_flag = "\\b" if r.get("bold") else ""
                i_flag = "\\i" if r.get("italic") else ""
                u_flag = "\\ul" if r.get("underline") else ""
                esc = _rtf_escape_unicode(str(r.get("text") or ""))
                runs_rtf.append(f"{{\\f{f_idx}\\fs{half_pts}{b_flag}{i_flag}{u_flag} {esc}}}")
            lines.append(f"\\pard {''.join(runs_rtf)}\\par")
        elif btype == "callout":
            esc = _rtf_escape_unicode(str(b.get("text") or ""))
            lines.append(f"\\pard {{\\f0\\fs21 {esc}}}\\par")
        elif btype == "table":
            for row in b.get("rows") or []:
                row_txt = " | ".join(_rtf_escape_unicode(str(c.get("text") or "")) for c in row)
                lines.append(f"\\pard {{\\f0\\fs21 {row_txt}}}\\par")
        elif btype == "drawing":
            esc = _rtf_escape_unicode(_summarize_drawing_block_text(b))
            lines.append(f"\\pard {{\\f0\\fs21 {esc}}}\\par")
    lines.append("}")
    return "\n".join(lines)


def import_from_rtf(rtf_text: str, title: str = "Document.rtf") -> Dict[str, Any]:
    # Decode \uN? sequences and extract paragraphs by \par
    def _replace_u(match: re.Match) -> str:
        val = int(match.group(1))
        if val < 0:
            val += 65536
        return chr(val)

    decoded = re.sub(r"\\u(-?\d+)\??", _replace_u, rtf_text)
    decoded = decoded.replace("\\line ", "\n")
    raw_paras = decoded.split("\\par")
    clean_paras: List[str] = []
    for rp in raw_paras:
        no_ctrl = re.sub(r"\{\\fonttbl.*?\}", "", rp, flags=re.S)
        no_ctrl = re.sub(r"\\[a-zA-Z]+\-?\d*\s?", "", no_ctrl)
        no_ctrl = no_ctrl.replace("{", "").replace("}", "").strip()
        if no_ctrl:
            clean_paras.append(no_ctrl)
    return import_from_plain_text("\n".join(clean_paras), title=title)


def export_to_odt_bytes(doc_model: Dict[str, Any]) -> bytes:
    """Create a valid OpenDocument Text (.odt) ZIP package compatible with Word & Google Docs."""
    ODF_TEXT_NS = "urn:oasis:names:tc:opendocument:xmlns:text:1.0"
    ODF_OFFICE_NS = "urn:oasis:names:tc:opendocument:xmlns:office:1.0"
    ODF_TABLE_NS = "urn:oasis:names:tc:opendocument:xmlns:table:1.0"

    body_xml_parts: List[str] = []
    for b in doc_model.get("blocks") or []:
        btype = b.get("type", "paragraph")
        if btype == "paragraph":
            txt = html_lib.escape("".join(str(r.get("text") or "") for r in (b.get("runs") or [])))
            style = b.get("style", "Normal")
            if style.startswith("Heading "):
                lvl = style[-1]
                body_xml_parts.append(f'<text:h text:outline-level="{lvl}">{txt}</text:h>')
            else:
                body_xml_parts.append(f"<text:p>{txt}</text:p>")
        elif btype == "callout":
            title = html_lib.escape(str(b.get("title") or ""))
            txt = html_lib.escape(str(b.get("text") or ""))
            full = f"[{title}] {txt}" if title else txt
            body_xml_parts.append(f"<text:p>{full}</text:p>")
        elif btype == "table":
            rows_xml: List[str] = []
            for row in b.get("rows") or []:
                cells_xml = "".join(
                    f"<table:table-cell><text:p>{html_lib.escape(str(c.get('text') or ''))}</text:p></table:table-cell>"
                    for c in row
                )
                rows_xml.append(f"<table:table-row>{cells_xml}</table:table-row>")
            body_xml_parts.append(f"<table:table>{''.join(rows_xml)}</table:table>")
        elif btype == "drawing":
            body_xml_parts.append(f"<text:p>{html_lib.escape(_summarize_drawing_block_text(b))}</text:p>")

    content_xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<office:document-content
  xmlns:office="{ODF_OFFICE_NS}"
  xmlns:text="{ODF_TEXT_NS}"
  xmlns:table="{ODF_TABLE_NS}"
  office:version="1.2">
  <office:body>
    <office:text>
      {''.join(body_xml_parts)}
    </office:text>
  </office:body>
</office:document-content>"""

    manifest_xml = """<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
  <manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
</manifest:manifest>"""

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("mimetype", "application/vnd.oasis.opendocument.text", compress_type=zipfile.ZIP_STORED)
        zf.writestr("content.xml", content_xml.encode("utf-8"))
        zf.writestr("META-INF/manifest.xml", manifest_xml.encode("utf-8"))
    return buf.getvalue()


def import_from_odt_bytes(raw_bytes: bytes, title: str = "Document.odt") -> Dict[str, Any]:
    model = create_empty_document_model(title=title)
    blocks: List[Dict[str, Any]] = []
    with zipfile.ZipFile(io.BytesIO(raw_bytes), "r") as zf:
        xml_bytes = zf.read("content.xml")
    root = etree.fromstring(xml_bytes)
    ns = {
        "office": "urn:oasis:names:tc:opendocument:xmlns:office:1.0",
        "text": "urn:oasis:names:tc:opendocument:xmlns:text:1.0",
        "table": "urn:oasis:names:tc:opendocument:xmlns:table:1.0",
    }
    text_body = root.find(".//office:text", namespaces=ns)
    if text_body is not None:
        for child in text_body:
            local = etree.QName(child).localname
            if local in ("p", "h"):
                lvl = child.get(f"{{{ns['text']}}}outline-level")
                style = f"Heading {lvl}" if local == "h" and lvl in ("1", "2", "3", "4") else "Normal"
                txt = "".join(child.itertext())
                blocks.append(
                    {
                        "id": _new_id("p"),
                        "type": "paragraph",
                        "style": style,
                        "align": "left",
                        "lineSpacing": 1.5,
                        "spaceBeforePt": 0,
                        "spaceAfterPt": 8,
                        "leftIndentPt": 0,
                        "firstLineIndentPt": 0,
                        "listType": "none",
                        "checked": False,
                        "blockquote": False,
                        "runs": [
                            {
                                "text": txt,
                                "fontFamily": "Microsoft JhengHei",
                                "fontSizePt": STYLE_DEFAULT_SIZES.get(style, 11.0),
                                "bold": style.startswith("Heading "),
                                "italic": False,
                                "underline": False,
                                "strike": False,
                                "superscript": False,
                                "subscript": False,
                                "color": "#1E293B",
                                "highlight": None,
                                "link": None,
                            }
                        ],
                    }
                )
            elif local == "table":
                rows: List[List[Dict[str, Any]]] = []
                for tr in child.findall("./table:table-row", namespaces=ns):
                    row_cells: List[Dict[str, Any]] = []
                    for tc in tr.findall("./table:table-cell", namespaces=ns):
                        txt = "".join(tc.itertext())
                        row_cells.append(
                            {
                                "text": txt,
                                "backgroundColor": "#EBF5FF" if len(rows) == 0 else None,
                                "fontFamily": "Microsoft JhengHei",
                                "fontSizePt": 10.5,
                                "bold": len(rows) == 0,
                                "color": "#0F172A",
                                "align": "left",
                            }
                        )
                    if row_cells:
                        rows.append(row_cells)
                if rows:
                    blocks.append(
                        {
                            "id": _new_id("tbl"),
                            "type": "table",
                            "rows": rows,
                            "headerRow": True,
                            "borderColor": "#CBD5E1",
                            "borderWidthPt": 1.0,
                        }
                    )
    if blocks:
        model["blocks"] = blocks
    return model


# ============================================================================
# Quick Start Manual Documents (Quick_Start_Manual_zh-TW.docx & Quick_Start_Manual_en.docx)
# ============================================================================

from .manual_builder import (
    MANUAL_FILENAME_EN,
    MANUAL_FILENAME_ZH,
    build_quick_start_manual_model,
    ensure_manual_images,
    get_manual_filename,
)


def ensure_quick_start_manual_docx(
    target_path: str,
    lang: str = "zh-TW",
    overwrite: bool = False,
) -> Dict[str, Any]:
    """Create Quick_Start_Manual_zh-TW.docx or Quick_Start_Manual_en.docx on disk if missing (or when overwrite=True)."""
    model = build_quick_start_manual_model(lang=lang)
    if overwrite or not os.path.exists(target_path):
        try:
            save_docx_file(model, target_path)
        except PermissionError:
            pass
    return model


def ensure_all_quick_start_manuals(root_dir: str, overwrite: bool = False) -> Dict[str, str]:
    """Ensure both Traditional Chinese and English Quick Start Manual .docx files exist in root_dir."""
    os.makedirs(root_dir, exist_ok=True)
    zh_path = os.path.join(root_dir, MANUAL_FILENAME_ZH)
    en_path = os.path.join(root_dir, MANUAL_FILENAME_EN)
    ensure_quick_start_manual_docx(zh_path, lang="zh-TW", overwrite=overwrite)
    ensure_quick_start_manual_docx(en_path, lang="en", overwrite=overwrite)
    return {"zh-TW": zh_path, "en": en_path}


def build_welcome_document_model(lang: str = "zh-TW") -> Dict[str, Any]:
    """Backward-compatible alias delegating to the comprehensive Quick Start Manual builder."""
    return build_quick_start_manual_model(lang=lang)


def ensure_welcome_docx(target_path: str, overwrite: bool = False) -> Dict[str, Any]:
    """Backward-compatible helper writing the Quick Start Manual (detecting language by filename)."""
    fname = os.path.basename(target_path).lower()
    lang = "en" if ("_en." in fname or fname.endswith("_en.docx")) else "zh-TW"
    return ensure_quick_start_manual_docx(target_path, lang=lang, overwrite=overwrite)
