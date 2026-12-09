# -*- coding: utf-8 -*-
"""
GoDOCXEDIT End-to-End Automated Verification Suite (test_suite.py)
Executes 15 rigorous tests verifying:
- 15 Safe Fonts <w:rFonts w:ascii w:hAnsi w:eastAsia w:cs> 4-slot binding
- Non-safe font normalization & localized CJK alias preservation
- OpenXML integer measurement enforcement (half-points, Twips, EMUs)
- Multi-column (<w:cols>), Page Setup (<w:pgSz>, <w:pgMar>), Header/Footer & <w:titlePg/>
- Native Table, 1x1 Shaded Callout/Code Block, TOC, HR, Page Break round-trip
- Image .svg / .webp -> 300 DPI .png normalization
- Multi-format bidirectional round-trip (.odt, .rtf, .html, .md, .txt)
- PyWebView file_types alphanumeric+space regex guardrail
- Non-Overwrite Protection on external normalized files
- Zero-Emoji & Offline Zero-CDN compliance
- Standalone Quick_Start_Manual_zh-TW.docx & Quick_Start_Manual_en.docx generation & API round-trip
"""

from __future__ import annotations
import base64
import io
import os
import re
import sys
import tempfile
import unittest
import zipfile

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

from backend_shell.api import GoDOCXEDITApi, IMAGE_FILE_TYPES, OPEN_FILE_TYPES, SAVE_FILE_TYPES
from backend_shell.docx_engine import (
    MANUAL_FILENAME_EN,
    MANUAL_FILENAME_ZH,
    create_empty_document_model,
    ensure_all_quick_start_manuals,
    ensure_welcome_docx,
    export_to_html,
    export_to_markdown,
    export_to_odt_bytes,
    export_to_plain_text,
    export_to_rtf,
    import_from_html,
    import_from_markdown,
    import_from_odt_bytes,
    import_from_plain_text,
    import_from_rtf,
    load_docx_bytes,
    load_docx_file,
    oxml_xpath,
    save_docx_bytes,
)
from backend_shell.openxml_compat import (
    SAFE_FONTS,
    ensure_png_bytes,
    mm_to_twips,
    normalize_font,
    pt_to_half_points,
    pt_to_twips,
    px_to_emu,
)


class GoDOCXEDITTestSuite(unittest.TestCase):
    def test_01_all_15_safe_fonts_four_slot_rfonts_roundtrip(self) -> None:
        """Verify all 15 SAFE_FONTS write <w:rFonts w:ascii w:hAnsi w:eastAsia w:cs> and round-trip."""
        self.assertEqual(len(SAFE_FONTS), 15)
        model = create_empty_document_model("FontTest.docx")
        model["blocks"] = []
        for idx, font_name in enumerate(SAFE_FONTS):
            model["blocks"].append(
                {
                    "id": f"p-{idx}",
                    "type": "paragraph",
                    "style": "Normal",
                    "align": "left",
                    "lineSpacing": 1.5,
                    "spaceBeforePt": 0,
                    "spaceAfterPt": 6,
                    "leftIndentPt": 0,
                    "firstLineIndentPt": 0,
                    "listType": "none",
                    "checked": False,
                    "blockquote": False,
                    "runs": [
                        {
                            "text": f"測試字型 Sample {font_name}",
                            "fontFamily": font_name,
                            "fontSizePt": 12,
                            "bold": True,
                            "italic": False,
                            "underline": False,
                            "strike": False,
                            "superscript": False,
                            "subscript": False,
                            "color": "#0775BF",
                            "highlight": "#FEF08A",
                            "link": None,
                        }
                    ],
                }
            )

        raw_docx = save_docx_bytes(model)
        doc_xml = Document(io.BytesIO(raw_docx))
        for p, expected_font in zip(doc_xml.paragraphs, SAFE_FONTS):
            rFonts_list = oxml_xpath(p._element, ".//w:rPr/w:rFonts")
            self.assertTrue(len(rFonts_list) > 0)
            rf = rFonts_list[0]
            self.assertEqual(rf.get(qn("w:ascii")), expected_font)
            self.assertEqual(rf.get(qn("w:hAnsi")), expected_font)
            self.assertEqual(rf.get(qn("w:eastAsia")), expected_font)
            self.assertEqual(rf.get(qn("w:cs")), expected_font)

        reloaded = load_docx_bytes(raw_docx)
        self.assertFalse(reloaded["wasNormalizedOnImport"])
        for blk, expected_font in zip(reloaded["blocks"], SAFE_FONTS):
            self.assertEqual(blk["runs"][0]["fontFamily"], expected_font)

    def test_02_non_safe_font_normalization_and_cjk_aliases(self) -> None:
        """Verify non-whitelisted fonts normalize with notices while CJK localized aliases pass cleanly."""
        notices = []
        f1, norm1 = normalize_font("微軟正黑體", notices=notices)
        self.assertEqual(f1, "Microsoft JhengHei")
        self.assertFalse(norm1)
        self.assertEqual(len(notices), 0)

        f2, norm2 = normalize_font("標楷體", notices=notices)
        self.assertEqual(f2, "DFKai-SB")
        self.assertFalse(norm2)

        f3, norm3 = normalize_font("JetBrains Mono", notices=notices)
        self.assertEqual(f3, "Courier New")
        self.assertTrue(norm3)
        self.assertEqual(len(notices), 1)
        self.assertEqual(notices[0]["code"], "FONT_NORMALIZED")

    def test_03_openxml_integer_measurement_rule(self) -> None:
        """Ensure all OpenXML measurement converters return strict Python int values."""
        self.assertIsInstance(pt_to_half_points(10.5), int)
        self.assertEqual(pt_to_half_points(10.5), 21)
        self.assertIsInstance(mm_to_twips(25.4), int)
        self.assertEqual(mm_to_twips(25.4), 1440)
        self.assertIsInstance(pt_to_twips(6.5), int)
        self.assertIsInstance(px_to_emu(320.7), int)

    def test_04_multi_column_and_page_geometry_roundtrip(self) -> None:
        """Verify A3~A5/B4~B5/Letter/Legal paper sizes, orientation, margins, and 3-column layout round-trip."""
        model = create_empty_document_model("Columns.docx")
        model["pageSetup"]["paperSize"] = "Letter"
        model["pageSetup"]["orientation"] = "landscape"
        model["pageSetup"]["marginPreset"] = "narrow"
        model["pageSetup"]["marginsMm"] = {"top": 12.7, "bottom": 12.7, "left": 12.7, "right": 12.7}
        model["pageSetup"]["columns"] = 3
        model["pageSetup"]["viewMode"] = "pageless"

        raw = save_docx_bytes(model)
        reloaded = load_docx_bytes(raw)
        ps = reloaded["pageSetup"]
        self.assertEqual(ps["paperSize"], "Letter")
        self.assertEqual(ps["orientation"], "landscape")
        self.assertEqual(ps["marginPreset"], "narrow")
        self.assertEqual(ps["columns"], 3)
        self.assertEqual(ps["viewMode"], "pageless")

        # Verify all 7 supported paper sizes up to A3 (A3, B4, A4, B5, A5, Letter, Legal) round-trip
        for paper_code in ("A3", "B4", "A4", "B5", "A5", "Letter", "Legal"):
            m_paper = create_empty_document_model(f"{paper_code}.docx")
            m_paper["pageSetup"]["paperSize"] = paper_code
            m_paper["pageSetup"]["orientation"] = "portrait"
            re_paper = load_docx_bytes(save_docx_bytes(m_paper))
            self.assertEqual(re_paper["pageSetup"]["paperSize"], paper_code)

    def test_05_headers_footers_and_different_first_page_roundtrip(self) -> None:
        """Verify Header, Footer, Page Numbers, and Different First Page (<w:titlePg/>)."""
        model = create_empty_document_model("HeaderFooter.docx")
        model["pageSetup"]["differentFirstPage"] = True
        model["pageSetup"]["headerText"] = "Standard Header"
        model["pageSetup"]["footerText"] = "Standard Footer"
        model["pageSetup"]["firstPageHeaderText"] = "Cover Page Header"
        model["pageSetup"]["firstPageFooterText"] = "Cover Page Footer"

        raw = save_docx_bytes(model)
        reloaded = load_docx_bytes(raw)
        ps = reloaded["pageSetup"]
        self.assertTrue(ps["differentFirstPage"])
        self.assertEqual(ps["headerText"], "Standard Header")
        self.assertEqual(ps["firstPageHeaderText"], "Cover Page Header")

    def test_06_table_and_shaded_callout_roundtrip(self) -> None:
        """Verify native Table and 1x1 Shaded Callout / Code blocks round-trip through .docx."""
        model = create_empty_document_model("Blocks.docx")
        model["blocks"].append(
            {
                "id": "cal-1",
                "type": "callout",
                "variant": "code",
                "title": "Sample Code",
                "text": "SELECT * FROM dataset.table;",
                "fontFamily": "Courier New",
                "backgroundColor": "#F8FAFC",
                "borderColor": "#334155",
            }
        )
        model["blocks"].append(
            {
                "id": "tbl-1",
                "type": "table",
                "headerRow": True,
                "borderColor": "#CBD5E1",
                "borderWidthPt": 1.0,
                "rows": [
                    [
                        {"text": "Col A", "backgroundColor": "#EBF5FF", "fontFamily": "Calibri", "fontSizePt": 11, "bold": True, "color": "#0775BF", "align": "left"},
                        {"text": "Col B", "backgroundColor": "#EBF5FF", "fontFamily": "Calibri", "fontSizePt": 11, "bold": True, "color": "#0775BF", "align": "right"},
                    ],
                    [
                        {"text": "Val 1", "backgroundColor": None, "fontFamily": "Calibri", "fontSizePt": 11, "bold": False, "color": "#0F172A", "align": "left"},
                        {"text": "Val 2", "backgroundColor": None, "fontFamily": "Calibri", "fontSizePt": 11, "bold": False, "color": "#0F172A", "align": "right"},
                    ],
                ],
            }
        )

        raw = save_docx_bytes(model)
        reloaded = load_docx_bytes(raw)
        types = [b["type"] for b in reloaded["blocks"]]
        self.assertIn("callout", types)
        self.assertIn("table", types)
        cal = [b for b in reloaded["blocks"] if b["type"] == "callout"][0]
        self.assertEqual(cal["variant"], "code")
        self.assertIn("SELECT * FROM", cal["text"])

    def test_07_toc_hr_and_page_break_roundtrip(self) -> None:
        """Verify TOC, HR, and Page Break blocks serialize and deserialize properly."""
        model = create_empty_document_model("Structure.docx")
        model["blocks"] = [
            {"id": "toc-1", "type": "toc", "title": "目錄 / TOC"},
            {
                "id": "h1",
                "type": "paragraph",
                "style": "Heading 1",
                "align": "left",
                "lineSpacing": 1.5,
                "spaceBeforePt": 6,
                "spaceAfterPt": 6,
                "leftIndentPt": 0,
                "firstLineIndentPt": 0,
                "listType": "none",
                "checked": False,
                "blockquote": False,
                "runs": [{"text": "第一章 緒論", "fontFamily": "Microsoft JhengHei", "fontSizePt": 18, "bold": True, "italic": False, "underline": False, "strike": False, "superscript": False, "subscript": False, "color": "#0775BF", "highlight": None, "link": None}],
            },
            {"id": "hr-1", "type": "hr"},
            {"id": "pb-1", "type": "page_break"},
        ]
        raw = save_docx_bytes(model)
        reloaded = load_docx_bytes(raw)
        types = [b["type"] for b in reloaded["blocks"]]
        self.assertEqual(types, ["toc", "paragraph", "hr", "page_break"])

    def test_08_svg_and_image_300_dpi_png_normalization(self) -> None:
        """Verify SVG vector stream is rasterized into 300 DPI PNG and embedded in .docx."""
        svg_raw = b'<svg width="300" height="120" xmlns="http://www.w3.org/2000/svg"><text x="20" y="60">GoDOCXEDIT Vector</text></svg>'
        notices = []
        png_bytes, w, h = ensure_png_bytes(svg_raw, "image/svg+xml", notices)
        self.assertTrue(png_bytes.startswith(b"\x89PNG"))
        self.assertEqual((w, h), (300, 120))
        self.assertEqual(len(notices), 1)

        b64 = base64.b64encode(png_bytes).decode("ascii")
        model = create_empty_document_model("ImageDoc.docx")
        model["blocks"].append(
            {
                "id": "img-1",
                "type": "image",
                "dataUrl": f"data:image/png;base64,{b64}",
                "widthPx": 300,
                "heightPx": 120,
                "align": "center",
                "caption": "Figure 1",
            }
        )
        raw_docx = save_docx_bytes(model)
        reloaded = load_docx_bytes(raw_docx)
        img_blocks = [b for b in reloaded["blocks"] if b["type"] == "image"]
        self.assertEqual(len(img_blocks), 1)
        self.assertTrue(img_blocks[0]["dataUrl"].startswith("data:image/png;base64,"))

    def test_09_odt_export_and_import_roundtrip(self) -> None:
        """Verify OpenDocument Text (.odt) export and import."""
        model = create_empty_document_model("Test.odt")
        odt_bytes = export_to_odt_bytes(model)
        self.assertTrue(len(odt_bytes) > 100)
        reloaded = import_from_odt_bytes(odt_bytes, title="Test.odt")
        self.assertTrue(len(reloaded["blocks"]) >= 2)

    def test_10_rtf_unicode_cjk_export_and_import_roundtrip(self) -> None:
        """Verify Rich Text Format (.rtf) CJK Unicode escape and import."""
        model = create_empty_document_model("Test.rtf")
        rtf_str = export_to_rtf(model)
        self.assertIn("{\\rtf1", rtf_str)
        reloaded = import_from_rtf(rtf_str, title="Test.rtf")
        full_txt = export_to_plain_text(reloaded)
        self.assertIn("Document Title", full_txt)

    def test_11_html_markdown_and_txt_roundtrip(self) -> None:
        """Verify HTML, Markdown, and Plain Text converters."""
        model = create_empty_document_model("Test.html")
        html_str = export_to_html(model)
        self.assertIn("<!DOCTYPE html>", html_str)
        from_html = import_from_html(html_str)
        self.assertTrue(len(from_html["blocks"]) >= 2)

        md_str = export_to_markdown(model)
        from_md = import_from_markdown(md_str)
        self.assertTrue(len(from_md["blocks"]) >= 2)

        txt_str = export_to_plain_text(model)
        from_txt = import_from_plain_text(txt_str)
        self.assertTrue(len(from_txt["blocks"]) >= 2)

    def test_12_pywebview_file_types_regex_guardrail(self) -> None:
        """Ensure all PyWebView file_types strings strictly obey the alphanumeric + space description rule."""
        pattern = re.compile(r"^([a-zA-Z0-9 ]+)\(\*\.[a-zA-Z0-9;*.*]+\)$")
        for group in (OPEN_FILE_TYPES, SAVE_FILE_TYPES, IMAGE_FILE_TYPES):
            for entry in group:
                self.assertRegex(entry, pattern, f"Invalid PyWebView file_types entry: {entry}")

    def test_13_external_proprietary_effect_and_non_overwrite_flag(self) -> None:
        """Simulate an external Word document with w14:glow & distribute alignment and verify normalization."""
        doc = Document()
        p = doc.add_paragraph()
        pPr = p._p.get_or_add_pPr()
        jc = OxmlElement("w:jc")
        jc.set(qn("w:val"), "distribute")
        pPr.append(jc)

        r = p.add_run("Proprietary Word Text")
        rPr = r._r.get_or_add_rPr()
        rFonts = OxmlElement("w:rFonts")
        rFonts.set(qn("w:ascii"), "Segoe UI")
        rPr.append(rFonts)
        glow = OxmlElement("w14:glow")
        rPr.append(glow)

        buf = io.BytesIO()
        doc.save(buf)

        loaded = load_docx_bytes(buf.getvalue(), title="External.docx")
        self.assertTrue(loaded["wasNormalizedOnImport"])
        codes = {n["code"] for n in loaded["notices"]}
        self.assertIn("ALIGN_DISTRIBUTE_NORMALIZED", codes)
        self.assertIn("FONT_NORMALIZED", codes)
        self.assertIn("PROPRIETARY_EFFECT_STRIPPED", codes)
        self.assertEqual(loaded["blocks"][-1]["align"], "justify")
        self.assertEqual(loaded["blocks"][-1]["runs"][0]["fontFamily"], "Calibri")

    def test_14_zero_emoji_and_offline_cdn_audit(self) -> None:
        """Verify zero Unicode emojis in code/docs and zero external HTTP/HTTPS font/script links in index.html."""
        emoji_re = re.compile(
            "["
            "\U0001F300-\U0001F64F"
            "\U0001F680-\U0001F6FF"
            "\U0001F900-\U0001F9FF"
            "\U0001FA70-\U0001FAFF"
            "]+",
            flags=re.UNICODE,
        )
        scan_dirs = [
            os.path.join(PROJECT_ROOT, "backend_shell"),
            os.path.join(PROJECT_ROOT, "frontend", "src"),
            os.path.join(PROJECT_ROOT, "interfaces"),
            os.path.join(PROJECT_ROOT, "docs"),
            os.path.join(PROJECT_ROOT, "public_repo"),
        ]
        for sdir in scan_dirs:
            if not os.path.isdir(sdir):
                continue
            for root, _, files in os.walk(sdir):
                for fn in files:
                    if fn.endswith((".py", ".ts", ".tsx", ".css", ".md", ".html", ".json", ".ps1", ".yml", ".yaml", ".txt")):
                        fpath = os.path.join(root, fn)
                        with open(fpath, "r", encoding="utf-8") as f:
                            content = f.read()
                        match = emoji_re.search(content)
                        self.assertIsNone(match, f"Forbidden emoji found in {fpath}")

        index_html_path = os.path.join(PROJECT_ROOT, "frontend", "index.html")
        with open(index_html_path, "r", encoding="utf-8") as f:
            html_content = f.read()
        html_no_xmlns = html_content.replace("http://www.w3.org/2000/svg", "")
        self.assertNotIn("http://", html_no_xmlns)
        self.assertNotIn("https://", html_no_xmlns)

    def test_15_welcome_docx_and_api_file_roundtrip(self) -> None:
        """Verify Quick_Start_Manual_zh-TW.docx & Quick_Start_Manual_en.docx generation, UI lang persistence, and GoDOCXEDITApi open workflow."""
        with tempfile.TemporaryDirectory() as tmpdir:
            paths = ensure_all_quick_start_manuals(tmpdir, overwrite=True)
            zh_path = paths["zh-TW"]
            en_path = paths["en"]
            self.assertTrue(os.path.isfile(zh_path))
            self.assertTrue(os.path.isfile(en_path))

            prefs_path = os.path.join(tmpdir, "preferences.json")
            api = GoDOCXEDITApi(initial_files=[], prefs_file=prefs_path)
            api._root_dir = tmpdir
            api._current_folder = tmpdir

            # Persist 'zh' and verify cold-start opens Traditional Chinese manual
            api.set_ui_lang("zh")
            state_zh = api.get_initial_state()
            self.assertEqual(state_zh["status"], "ok")
            self.assertEqual(state_zh["uiLang"], "zh")
            self.assertEqual(len(state_zh["tabs"]), 1)
            self.assertEqual(state_zh["tabs"][0]["fileName"], MANUAL_FILENAME_ZH)
            self.assertFalse(state_zh["tabs"][0]["wasNormalizedOnImport"])
            zh_blocks = state_zh["tabs"][0]["doc"]["blocks"]
            self.assertTrue(any(b.get("type") == "section_break" and b.get("nextOrientation") == "landscape" for b in zh_blocks))

            # Persist 'en' and verify cold-start automatically opens English manual
            api.set_ui_lang("en")
            state_en = api.get_initial_state()
            self.assertEqual(state_en["uiLang"], "en")
            self.assertEqual(state_en["tabs"][0]["fileName"], MANUAL_FILENAME_EN)

            # Verify open_quick_start_manual('en', clean=True) and auto-regeneration when missing
            os.remove(en_path)
            self.assertFalse(os.path.isfile(en_path))
            en_res = api.open_quick_start_manual("en", clean=True)
            self.assertEqual(en_res["status"], "ok")
            self.assertEqual(en_res["fileName"], MANUAL_FILENAME_EN)
            self.assertTrue(os.path.isfile(en_path))
            self.assertFalse(en_res["wasNormalizedOnImport"])

    def test_16_multi_run_inline_formatting_and_numbered_headings_roundtrip(self) -> None:
        """Verify inline multi-run (<w:r>) formatting and numbered Heading 1 preservation."""
        model = create_empty_document_model("MultiRun.docx")
        model["blocks"] = [
            {
                "id": "h1-num-1",
                "type": "paragraph",
                "style": "Heading 1",
                "align": "left",
                "lineSpacing": 1.5,
                "spaceBeforePt": 6,
                "spaceAfterPt": 8,
                "leftIndentPt": 0,
                "firstLineIndentPt": 0,
                "listType": "none",
                "checked": False,
                "blockquote": False,
                "runs": [
                    {
                        "text": "2. 15 款雙平台交集安全字型白名單 (15 Safe Fonts Matrix)",
                        "fontFamily": "Microsoft JhengHei",
                        "fontSizePt": 18,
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
                "id": "p-multi",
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
                        "text": "第一段文字，中間包含",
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
                    },
                    {
                        "text": "局部變色與螢光筆標示",
                        "fontFamily": "Microsoft JhengHei",
                        "fontSizePt": 11,
                        "bold": True,
                        "italic": False,
                        "underline": True,
                        "strike": False,
                        "superscript": False,
                        "subscript": False,
                        "color": "#DC2626",
                        "highlight": "#FEF08A",
                        "link": None,
                    },
                    {
                        "text": "以及結尾文字。",
                        "fontFamily": "Microsoft JhengHei",
                        "fontSizePt": 11,
                        "bold": False,
                        "italic": True,
                        "underline": False,
                        "strike": False,
                        "superscript": False,
                        "subscript": False,
                        "color": "#0775BF",
                        "highlight": None,
                        "link": None,
                    },
                ],
            },
        ]

        raw = save_docx_bytes(model)
        reloaded = load_docx_bytes(raw)
        h1_blk = reloaded["blocks"][0]
        self.assertEqual(h1_blk["style"], "Heading 1")
        self.assertEqual(h1_blk["listType"], "none")
        self.assertTrue(h1_blk["runs"][0]["text"].startswith("2. 15 款"))

        p_blk = reloaded["blocks"][1]
        self.assertEqual(len(p_blk["runs"]), 3)
        self.assertEqual(p_blk["runs"][0]["text"], "第一段文字，中間包含")
        self.assertEqual(p_blk["runs"][1]["text"], "局部變色與螢光筆標示")
        self.assertTrue(p_blk["runs"][1]["bold"])
        self.assertTrue(p_blk["runs"][1]["underline"])
        self.assertEqual(p_blk["runs"][1]["color"], "#DC2626")
        self.assertEqual(p_blk["runs"][1]["highlight"], "#FEF08A")
        self.assertEqual(p_blk["runs"][2]["text"], "以及結尾文字。")
        self.assertTrue(p_blk["runs"][2]["italic"])
        self.assertEqual(p_blk["runs"][2]["color"], "#0775BF")

    def test_17_multi_section_portrait_landscape_roundtrip(self) -> None:
        """Verify OpenXML multi-section (<w:sectPr>) mixed Portrait & Landscape round-trip."""
        model = create_empty_document_model("MultiSection_Test.docx")
        model["pageSetup"]["paperSize"] = "A4"
        model["pageSetup"]["orientation"] = "portrait"
        model["blocks"] = [
            {
                "id": "p_sec1",
                "type": "paragraph",
                "style": "Heading 1",
                "align": "left",
                "lineSpacing": 1.5,
                "spaceBeforePt": 6,
                "spaceAfterPt": 8,
                "leftIndentPt": 0,
                "firstLineIndentPt": 0,
                "listType": "none",
                "checked": False,
                "blockquote": False,
                "runs": [
                    {
                        "text": "第一節：A4 直向內容 (Section 1 Portrait)",
                        "fontFamily": "Microsoft JhengHei",
                        "fontSizePt": 18,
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
                "id": "sec_break_1",
                "type": "section_break",
                "nextOrientation": "landscape",
            },
            {
                "id": "p_sec2",
                "type": "paragraph",
                "style": "Heading 1",
                "align": "left",
                "lineSpacing": 1.5,
                "spaceBeforePt": 6,
                "spaceAfterPt": 8,
                "leftIndentPt": 0,
                "firstLineIndentPt": 0,
                "listType": "none",
                "checked": False,
                "blockquote": False,
                "runs": [
                    {
                        "text": "第二節：A4 橫向寬幅報表 (Section 2 Landscape)",
                        "fontFamily": "Microsoft JhengHei",
                        "fontSizePt": 18,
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
                "id": "sec_break_2",
                "type": "section_break",
                "nextOrientation": "portrait",
            },
            {
                "id": "p_sec3",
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
                        "text": "第三節：恢復 A4 直向結尾 (Section 3 Portrait)",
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
        ]

        raw = save_docx_bytes(model)
        reloaded = load_docx_bytes(raw)
        self.assertEqual(reloaded["pageSetup"]["orientation"], "portrait")
        sec_breaks = [b for b in reloaded["blocks"] if b["type"] == "section_break"]
        self.assertEqual(len(sec_breaks), 2)
        self.assertEqual(sec_breaks[0]["nextOrientation"], "landscape")
        self.assertEqual(sec_breaks[1]["nextOrientation"], "portrait")

        # Markdown round-trip
        md_text = export_to_markdown(model)
        self.assertIn("<!-- SECTION_BREAK:landscape -->", md_text)
        self.assertIn("<!-- SECTION_BREAK:portrait -->", md_text)
        md_reloaded = import_from_markdown(md_text)
        md_sec_breaks = [b for b in md_reloaded["blocks"] if b["type"] == "section_break"]
        self.assertEqual(len(md_sec_breaks), 2)
        self.assertEqual(md_sec_breaks[0]["nextOrientation"], "landscape")
        self.assertEqual(md_sec_breaks[1]["nextOrientation"], "portrait")

    def test_18_text_and_image_watermark_roundtrip(self) -> None:
        """Verify OpenXML Header Text Watermark (<v:textpath>) and Image Watermark (<v:imagedata>) round-trip."""
        # 1. Text Watermark round-trip
        model_txt = create_empty_document_model("TextWatermark_Test.docx")
        model_txt["pageSetup"]["watermark"] = {
            "type": "text",
            "text": "嚴禁複製 DO NOT COPY",
            "fontFamily": "Microsoft JhengHei",
            "fontSizePt": 72,
            "color": "#DC2626",
            "opacity": 0.32,
            "layout": "diagonal",
            "imageDataUrl": None,
            "imageScale": 100,
        }
        raw_txt = save_docx_bytes(model_txt)
        reloaded_txt = load_docx_bytes(raw_txt)
        wm_txt = reloaded_txt["pageSetup"].get("watermark") or {}
        self.assertEqual(wm_txt.get("type"), "text")
        self.assertEqual(wm_txt.get("text"), "嚴禁複製 DO NOT COPY")
        self.assertEqual(wm_txt.get("fontFamily"), "Microsoft JhengHei")
        self.assertEqual(wm_txt.get("fontSizePt"), 72)
        self.assertEqual(wm_txt.get("color"), "#DC2626")
        self.assertAlmostEqual(float(wm_txt.get("opacity", 0)), 0.32, places=2)
        self.assertEqual(wm_txt.get("layout"), "diagonal")

        # 2. Image Watermark round-trip
        svg_str = (
            '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60">'
            '<rect width="120" height="60" fill="#0775BF"/>'
            '</svg>'
        )
        svg_b64 = base64.b64encode(svg_str.encode("utf-8")).decode("ascii")
        model_img = create_empty_document_model("ImageWatermark_Test.docx")
        model_img["pageSetup"]["watermark"] = {
            "type": "image",
            "text": "機密 CONFIDENTIAL",
            "fontFamily": "Microsoft JhengHei",
            "fontSizePt": 54,
            "color": "#94A3B8",
            "opacity": 0.24,
            "layout": "diagonal",
            "imageDataUrl": f"data:image/svg+xml;base64,{svg_b64}",
            "imageScale": 150,
        }
        raw_img = save_docx_bytes(model_img)
        reloaded_img = load_docx_bytes(raw_img)
        wm_img = reloaded_img["pageSetup"].get("watermark") or {}
        self.assertEqual(wm_img.get("type"), "image")
        self.assertTrue(str(wm_img.get("imageDataUrl") or "").startswith("data:image/png;base64,"))
        self.assertEqual(wm_img.get("imageScale"), 150)
        self.assertAlmostEqual(float(wm_img.get("opacity", 0)), 0.24, places=2)

    def test_19_line_height_and_paragraph_spacing_by_style_roundtrip(self) -> None:
        """Verify OpenXML <w:spacing w:line w:lineRule='auto' w:before w:after> across styles, tables, and callouts."""
        model = create_empty_document_model("LineSpacing_Test.docx")
        model["pageSetup"]["styleSpacingDefaults"] = {
            "Heading 1": {"lineSpacing": 1.75, "spaceBeforePt": 16, "spaceAfterPt": 10},
            "Normal": {"lineSpacing": 1.25, "spaceBeforePt": 2, "spaceAfterPt": 8},
            "callout": {"lineSpacing": 1.65, "spaceBeforePt": 6, "spaceAfterPt": 12},
            "table": {"lineSpacing": 1.4, "spaceBeforePt": 8, "spaceAfterPt": 10},
        }
        model["blocks"] = [
            {
                "id": "p_h1",
                "type": "paragraph",
                "style": "Heading 1",
                "align": "left",
                "lineSpacing": 1.75,
                "spaceBeforePt": 16,
                "spaceAfterPt": 10,
                "leftIndentPt": 0,
                "firstLineIndentPt": 0,
                "listType": "none",
                "checked": False,
                "blockquote": False,
                "runs": [
                    {
                        "text": "第一章：標題行高與段距測試",
                        "fontFamily": "Microsoft JhengHei",
                        "fontSizePt": 18,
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
                "id": "p_norm",
                "type": "paragraph",
                "style": "Normal",
                "align": "left",
                "lineSpacing": 1.25,
                "spaceBeforePt": 2,
                "spaceAfterPt": 8,
                "leftIndentPt": 0,
                "firstLineIndentPt": 0,
                "listType": "none",
                "checked": False,
                "blockquote": False,
                "runs": [
                    {
                        "text": "一般內文維持 1.25 倍行高，完全不受標題行高變更影響。",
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
            {
                "id": "cal_1",
                "type": "callout",
                "variant": "info",
                "title": "提示框行高測試",
                "text": "提示框內文套用 1.65 倍行高。",
                "fontFamily": "Microsoft JhengHei",
                "backgroundColor": "#F0F7FF",
                "borderColor": "#0775BF",
                "lineSpacing": 1.65,
                "spaceBeforePt": 6,
                "spaceAfterPt": 12,
            },
            {
                "id": "tbl_1",
                "type": "table",
                "rows": [
                    [
                        {
                            "text": "表格儲存格 1.4 倍行高",
                            "backgroundColor": "#EBF5FF",
                            "fontFamily": "Microsoft JhengHei",
                            "fontSizePt": 10.5,
                            "bold": True,
                            "color": "#0F172A",
                            "align": "left",
                        }
                    ]
                ],
                "headerRow": True,
                "borderColor": "#CBD5E1",
                "borderWidthPt": 1.0,
                "lineSpacing": 1.4,
                "spaceBeforePt": 8,
                "spaceAfterPt": 10,
            },
        ]

        raw = save_docx_bytes(model)
        # Verify raw OpenXML integer attributes (1.75 * 240 = 420, 1.25 * 240 = 300)
        doc_obj = Document(io.BytesIO(raw))
        p0_spacing = doc_obj.paragraphs[0]._p.xpath('./w:pPr/w:spacing')[0]
        self.assertEqual(p0_spacing.get(qn("w:line")), "420")
        self.assertEqual(p0_spacing.get(qn("w:lineRule")), "auto")
        self.assertEqual(p0_spacing.get(qn("w:before")), "320")
        self.assertEqual(p0_spacing.get(qn("w:after")), "200")

        p1_spacing = doc_obj.paragraphs[1]._p.xpath('./w:pPr/w:spacing')[0]
        self.assertEqual(p1_spacing.get(qn("w:line")), "300")
        self.assertEqual(p1_spacing.get(qn("w:lineRule")), "auto")
        self.assertEqual(p1_spacing.get(qn("w:before")), "40")
        self.assertEqual(p1_spacing.get(qn("w:after")), "160")

        reloaded = load_docx_bytes(raw)
        sp_defs = reloaded["pageSetup"].get("styleSpacingDefaults") or {}
        self.assertEqual(sp_defs.get("Heading 1", {}).get("lineSpacing"), 1.75)
        self.assertEqual(sp_defs.get("Normal", {}).get("lineSpacing"), 1.25)

        b_h1 = reloaded["blocks"][0]
        self.assertAlmostEqual(float(b_h1["lineSpacing"]), 1.75, places=2)
        self.assertAlmostEqual(float(b_h1["spaceBeforePt"]), 16.0, places=1)
        self.assertAlmostEqual(float(b_h1["spaceAfterPt"]), 10.0, places=1)

        b_norm = reloaded["blocks"][1]
        self.assertAlmostEqual(float(b_norm["lineSpacing"]), 1.25, places=2)
        self.assertAlmostEqual(float(b_norm["spaceBeforePt"]), 2.0, places=1)
        self.assertAlmostEqual(float(b_norm["spaceAfterPt"]), 8.0, places=1)

        b_cal = reloaded["blocks"][2]
        self.assertAlmostEqual(float(b_cal["lineSpacing"]), 1.65, places=2)
        self.assertAlmostEqual(float(b_cal["spaceBeforePt"]), 6.0, places=1)
        self.assertAlmostEqual(float(b_cal["spaceAfterPt"]), 12.0, places=1)

        b_tbl = reloaded["blocks"][3]
        self.assertAlmostEqual(float(b_tbl["lineSpacing"]), 1.4, places=2)
        self.assertAlmostEqual(float(b_tbl["spaceBeforePt"]), 8.0, places=1)
        self.assertAlmostEqual(float(b_tbl["spaceAfterPt"]), 10.0, places=1)

    def test_20_complex_merged_table_nested_tbl_and_toc_import_roundtrip(self) -> None:
        """Verify OpenXML complex table (w:tblGrid, w:gridSpan, w:vMerge, nested w:tbl) and dual-track TOC round-trip."""
        model = create_empty_document_model("ComplexTableAndToc_Test.docx")
        model["blocks"] = [
            {
                "id": "toc_1",
                "type": "toc",
                "title": "目錄",
                "mode": "imported",
                "entries": [
                    {"text": "1. 第一章 系統架構總覽", "pageNumber": "4", "level": 1, "anchor": "_Toc227404347"},
                    {"text": "2. 第二章 模組職責說明", "pageNumber": "12", "level": 1, "anchor": "_Toc227404348"},
                ],
            },
            {
                "id": "p_ch1",
                "type": "paragraph",
                "style": "Heading 1",
                "align": "center",
                "lineSpacing": 1.5,
                "spaceBeforePt": 6,
                "spaceAfterPt": 8,
                "leftIndentPt": 0,
                "firstLineIndentPt": 0,
                "listType": "none",
                "checked": False,
                "blockquote": False,
                "bookmarkId": "_Toc227404347",
                "runs": [
                    {
                        "text": "1. 第一章 系統架構總覽",
                        "fontFamily": "Microsoft JhengHei",
                        "fontSizePt": 16,
                        "bold": True,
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
            {
                "id": "tbl_complex",
                "type": "table",
                "colWidths": [120.0, 150.0, 180.0],
                "rowHeightsPt": [28.0, 36.0],
                "headerRow": True,
                "borderColor": "#CBD5E1",
                "borderWidthPt": 1.0,
                "lineSpacing": 1.25,
                "spaceBeforePt": 4,
                "spaceAfterPt": 8,
                "rows": [
                    [
                        {
                            "text": "跨兩列分類標題",
                            "backgroundColor": "#EBF5FF",
                            "fontFamily": "Microsoft JhengHei",
                            "fontSizePt": 10.0,
                            "bold": True,
                            "color": "#0F172A",
                            "align": "center",
                            "vAlign": "center",
                            "colSpan": 1,
                            "rowSpan": 2,
                            "merged": False,
                        },
                        {
                            "text": "跨兩欄合併欄位 (colSpan=2)",
                            "backgroundColor": "#EBF5FF",
                            "fontFamily": "Microsoft JhengHei",
                            "fontSizePt": 10.0,
                            "bold": True,
                            "color": "#0F172A",
                            "align": "center",
                            "vAlign": "center",
                            "colSpan": 2,
                            "rowSpan": 1,
                            "merged": False,
                        },
                    ],
                    [
                        {
                            "text": "",
                            "backgroundColor": None,
                            "fontFamily": "Microsoft JhengHei",
                            "fontSizePt": 10.0,
                            "bold": False,
                            "color": "#0F172A",
                            "align": "left",
                            "vAlign": "center",
                            "colSpan": 1,
                            "rowSpan": 1,
                            "merged": True,
                        },
                        {
                            "text": "子欄位 A",
                            "backgroundColor": None,
                            "fontFamily": "Microsoft JhengHei",
                            "fontSizePt": 10.0,
                            "bold": False,
                            "color": "#0F172A",
                            "align": "left",
                            "vAlign": "top",
                            "colSpan": 1,
                            "rowSpan": 1,
                            "merged": False,
                        },
                        {
                            "text": "包含巢狀子表格之儲存格",
                            "backgroundColor": None,
                            "fontFamily": "Microsoft JhengHei",
                            "fontSizePt": 10.0,
                            "bold": False,
                            "color": "#0F172A",
                            "align": "left",
                            "vAlign": "bottom",
                            "colSpan": 1,
                            "rowSpan": 1,
                            "merged": False,
                            "subTables": [
                                {
                                    "id": "sub_tbl_1",
                                    "type": "table",
                                    "colWidths": [80.0, 80.0],
                                    "headerRow": False,
                                    "borderColor": "#CBD5E1",
                                    "borderWidthPt": 1.0,
                                    "rows": [
                                        [
                                            {
                                                "text": "月薪 Monthly",
                                                "backgroundColor": None,
                                                "fontFamily": "Microsoft JhengHei",
                                                "fontSizePt": 9.0,
                                                "bold": False,
                                                "color": "#0F172A",
                                                "align": "left",
                                            },
                                            {
                                                "text": "65,000",
                                                "backgroundColor": None,
                                                "fontFamily": "Microsoft JhengHei",
                                                "fontSizePt": 9.0,
                                                "bold": True,
                                                "color": "#0F172A",
                                                "align": "right",
                                            },
                                        ]
                                    ],
                                }
                            ],
                        },
                    ],
                ],
            },
        ]

        raw = save_docx_bytes(model)
        reloaded = load_docx_bytes(raw)

        toc_blk = reloaded["blocks"][0]
        self.assertEqual(toc_blk["type"], "toc")
        self.assertEqual(toc_blk.get("mode"), "imported")
        self.assertEqual(len(toc_blk.get("entries") or []), 2)
        self.assertEqual(toc_blk["entries"][0]["text"], "1. 第一章 系統架構總覽")
        self.assertEqual(toc_blk["entries"][0]["pageNumber"], "4")
        self.assertEqual(toc_blk["entries"][0]["anchor"], "_Toc227404347")

        h1_blk = reloaded["blocks"][1]
        self.assertEqual(h1_blk.get("bookmarkId"), "_Toc227404347")

        tbl_blk = reloaded["blocks"][2]
        self.assertEqual(tbl_blk["type"], "table")
        self.assertEqual(len(tbl_blk.get("colWidths") or []), 3)
        self.assertEqual(tbl_blk["rows"][0][0]["rowSpan"], 2)
        self.assertEqual(tbl_blk["rows"][0][1]["colSpan"], 2)
        self.assertTrue(tbl_blk["rows"][1][0]["merged"])
        self.assertEqual(tbl_blk["rows"][1][2]["vAlign"], "bottom")
        self.assertEqual(len(tbl_blk["rows"][1][2].get("subTables") or []), 1)
        self.assertEqual(tbl_blk["rows"][1][2]["subTables"][0]["rows"][0][1]["text"], "65,000")

        # Also verify generic loading of any sample .docx files in docs/Scratch if present
        scratch_dir = os.path.join(PROJECT_ROOT, "docs", "Scratch")
        if os.path.isdir(scratch_dir):
            for fname in os.listdir(scratch_dir):
                if fname.lower().endswith(".docx"):
                    fpath = os.path.join(scratch_dir, fname)
                    loaded_sample = load_docx_file(fpath)
                    self.assertIn("blocks", loaded_sample)
                    self.assertTrue(len(loaded_sample["blocks"]) > 0)

    def test_21_dual_script_cjk_latin_font_splitting_and_roundtrip(self) -> None:
        """Verify separate Chinese (CJK) and English (Latin/ASCII) font settings split cleanly and round-trip."""
        # 1. Test external Word single-<w:r> with distinct w:eastAsia and w:ascii splitting on import
        doc = Document()
        p = doc.add_paragraph()
        r = p.add_run("第一階段 Phase 1 專案計畫")
        rPr = r._r.get_or_add_rPr()
        rFonts = OxmlElement("w:rFonts")
        rFonts.set(qn("w:ascii"), "Times New Roman")
        rFonts.set(qn("w:hAnsi"), "Times New Roman")
        rFonts.set(qn("w:eastAsia"), "DFKai-SB")
        rPr.append(rFonts)

        buf = io.BytesIO()
        doc.save(buf)

        loaded = load_docx_bytes(buf.getvalue(), title="DualScript.docx")
        para_blk = loaded["blocks"][-1]
        self.assertEqual(para_blk["type"], "paragraph")
        self.assertEqual(len(para_blk["runs"]), 3)
        self.assertEqual(para_blk["runs"][0]["text"], "第一階段 ")
        self.assertEqual(para_blk["runs"][0]["fontFamily"], "DFKai-SB")
        self.assertEqual(para_blk["runs"][1]["text"], "Phase 1 ")
        self.assertEqual(para_blk["runs"][1]["fontFamily"], "Times New Roman")
        self.assertEqual(para_blk["runs"][2]["text"], "專案計畫")
        self.assertEqual(para_blk["runs"][2]["fontFamily"], "DFKai-SB")

        # 2. Verify saving and reloading preserves each script's 4-slot <w:rFonts> for MS Word & Google Docs
        saved_raw = save_docx_bytes(loaded)
        reloaded = load_docx_bytes(saved_raw)
        re_para = reloaded["blocks"][-1]
        self.assertEqual(len(re_para["runs"]), 3)
        self.assertEqual(re_para["runs"][0]["fontFamily"], "DFKai-SB")
        self.assertEqual(re_para["runs"][1]["fontFamily"], "Times New Roman")
        self.assertEqual(re_para["runs"][2]["fontFamily"], "DFKai-SB")

    def test_22_drawing_shapes_connectors_openxml_roundtrip(self) -> None:
        """Verify inline DrawingBlock (14 shapes + 4 connectors) OpenXML <wpg:wgp> + VML Fallback round-trip, external Word/Docs text edit merge, and third-party shape normalization."""
        model = create_empty_document_model("DrawingShapesAndArrows_Test.docx")
        model["blocks"] = [
            {
                "id": "drw_test_1",
                "type": "drawing",
                "widthPx": 560,
                "heightPx": 260,
                "align": "center",
                "backgroundColor": "#FFFFFF",
                "borderColor": "#CBD5E1",
                "caption": "圖 1：雙平台原生向量流程圖測試",
                "shapes": [
                    {
                        "id": "sh_1",
                        "kind": "roundRect",
                        "x": 24,
                        "y": 80,
                        "width": 130,
                        "height": 64,
                        "rotation": 0,
                        "fillColor": "#EBF5FF",
                        "strokeColor": "#0775BF",
                        "strokeWidthPt": 1.5,
                        "strokeDash": "solid",
                        "text": "1. 需求提案 Phase 1",
                        "fontFamily": "Microsoft JhengHei",
                        "latinFontFamily": "Calibri",
                        "fontSizePt": 10.5,
                        "bold": True,
                        "italic": False,
                        "textColor": "#1E293B",
                        "textAlign": "center",
                        "vAlign": "center",
                    },
                    {
                        "id": "sh_2",
                        "kind": "diamond",
                        "x": 210,
                        "y": 70,
                        "width": 130,
                        "height": 84,
                        "rotation": 15,
                        "fillColor": "#FEF3C7",
                        "strokeColor": "#D97706",
                        "strokeWidthPt": 2.0,
                        "strokeDash": "dashed",
                        "text": "2. 審核通過？",
                        "fontFamily": "Microsoft JhengHei",
                        "latinFontFamily": None,
                        "fontSizePt": 10.5,
                        "bold": True,
                        "italic": False,
                        "textColor": "#1E293B",
                        "textAlign": "center",
                        "vAlign": "center",
                    },
                    {
                        "id": "sh_3",
                        "kind": "rightArrow",
                        "x": 400,
                        "y": 84,
                        "width": 124,
                        "height": 56,
                        "rotation": 0,
                        "fillColor": "#DCFCE7",
                        "strokeColor": "#059669",
                        "strokeWidthPt": 1.5,
                        "strokeDash": "solid",
                        "text": "3. 執行",
                        "fontFamily": "DFKai-SB",
                        "latinFontFamily": "Times New Roman",
                        "fontSizePt": 11.0,
                        "bold": False,
                        "italic": False,
                        "textColor": "#0F172A",
                        "textAlign": "center",
                        "vAlign": "center",
                    },
                ],
                "connectors": [
                    {
                        "id": "conn_1",
                        "routing": "straight",
                        "x1": 154,
                        "y1": 112,
                        "x2": 210,
                        "y2": 112,
                        "fromShapeId": "sh_1",
                        "fromPort": "right",
                        "toShapeId": "sh_2",
                        "toPort": "left",
                        "strokeColor": "#0775BF",
                        "strokeWidthPt": 2.0,
                        "strokeDash": "solid",
                        "startArrow": "none",
                        "endArrow": "triangle",
                        "label": "",
                        "labelFontFamily": "Microsoft JhengHei",
                        "labelFontSizePt": 9.5,
                        "labelColor": "#1E293B",
                    },
                    {
                        "id": "conn_2",
                        "routing": "elbow",
                        "x1": 340,
                        "y1": 112,
                        "x2": 400,
                        "y2": 140,
                        "fromShapeId": "sh_2",
                        "fromPort": "right",
                        "toShapeId": "sh_3",
                        "toPort": "left",
                        "strokeColor": "#059669",
                        "strokeWidthPt": 2.0,
                        "strokeDash": "dashed",
                        "startArrow": "dot",
                        "endArrow": "triangle",
                        "label": "核准通過",
                        "labelFontFamily": "Microsoft JhengHei",
                        "labelFontSizePt": 9.5,
                        "labelColor": "#1E293B",
                    },
                ],
            }
        ]

        raw = save_docx_bytes(model)

        # 1. Verify raw OpenXML structure: DrawingML <wpg:wgp> + <wps:wsp> + VML Fallback + integer attributes + zero <a:cxnSp>
        with zipfile.ZipFile(io.BytesIO(raw), "r") as zf:
            doc_xml = zf.read("word/document.xml").decode("utf-8")
        self.assertIn("<wpg:wgp", doc_xml)
        self.assertIn("<wps:wsp", doc_xml)
        self.assertNotIn("cxnSp", doc_xml)
        self.assertIn('prst="bentConnector3"', doc_xml)
        self.assertIn('<a:tailEnd type="triangle"', doc_xml)
        self.assertIn('<a:headEnd type="oval"', doc_xml)
        self.assertIn("<v:group", doc_xml)
        self.assertIn('rot="900000"', doc_xml)  # 15 deg * 60000 = 900000 exact integer

        # 2. Simulate an external Word/Google Docs text edit inside sh_1's <wps:txbx>, then reload
        edited_xml = doc_xml.replace("需求提案", "需求提案外部修改")
        edited_buf = io.BytesIO()
        with zipfile.ZipFile(io.BytesIO(raw), "r") as z_in, zipfile.ZipFile(edited_buf, "w", zipfile.ZIP_DEFLATED) as z_out:
            for item in z_in.infolist():
                if item.filename == "word/document.xml":
                    z_out.writestr(item, edited_xml.encode("utf-8"))
                else:
                    z_out.writestr(item, z_in.read(item.filename))

        reloaded = load_docx_bytes(edited_buf.getvalue(), title="Edited.docx")
        drw_blocks = [b for b in reloaded["blocks"] if b["type"] == "drawing"]
        self.assertEqual(len(drw_blocks), 1)
        # Ensure caption was not duplicated as a stray trailing paragraph
        self.assertEqual(len(reloaded["blocks"]), 1)

        drw = drw_blocks[0]
        self.assertEqual(drw["caption"], "圖 1：雙平台原生向量流程圖測試")
        self.assertEqual(len(drw["shapes"]), 3)
        self.assertEqual(len(drw["connectors"]), 2)
        self.assertEqual(drw["shapes"][0]["text"], "1. 需求提案外部修改 Phase 1")
        self.assertEqual(drw["shapes"][1]["kind"], "diamond")
        self.assertAlmostEqual(float(drw["shapes"][1]["rotation"]), 15.0, places=1)
        self.assertEqual(drw["shapes"][2]["kind"], "rightArrow")
        self.assertEqual(drw["connectors"][1]["routing"], "elbow")
        self.assertEqual(drw["connectors"][1]["fromShapeId"], "sh_2")
        self.assertEqual(drw["connectors"][1]["toShapeId"], "sh_3")
        self.assertEqual(drw["connectors"][1]["startArrow"], "dot")
        self.assertEqual(drw["connectors"][1]["endArrow"], "triangle")
        self.assertEqual(drw["connectors"][1]["label"], "核准通過")

        # 3. Verify external third-party standalone <wps:wsp> with unsupported shape + glow effect normalizes cleanly
        ext_doc = Document()
        ext_p = ext_doc.add_paragraph()
        ext_r = ext_p.add_run()
        ext_shape_xml = (
            '<w:drawing xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
            'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" '
            'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
            'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">'
            '<wp:inline><wp:extent cx="1524000" cy="762000"/><wp:docPr id="999" name="ExtShape"/>'
            '<a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">'
            '<wps:wsp><wps:cNvPr id="1000" name="Star8"/><wps:cNvSpPr/>'
            '<wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1524000" cy="762000"/></a:xfrm>'
            '<a:prstGeom prst="star8"><a:avLst/></a:prstGeom>'
            '<a:solidFill><a:srgbClr val="FFEDD5"/></a:solidFill>'
            '<a:effectLst><a:glow rad="63500"/></a:effectLst>'
            '</wps:spPr>'
            '<wps:txbx><w:txbxContent><w:p><w:r><w:t>外部星形</w:t></w:r></w:p></w:txbxContent></wps:txbx>'
            '<wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing>'
        )
        from docx.oxml import parse_xml as _parse_xml
        ext_r._r.append(_parse_xml(ext_shape_xml))
        ext_buf = io.BytesIO()
        ext_doc.save(ext_buf)
        ext_loaded = load_docx_bytes(ext_buf.getvalue(), title="ExternalShape.docx")
        ext_drws = [b for b in ext_loaded["blocks"] if b["type"] == "drawing"]
        self.assertEqual(len(ext_drws), 1)
        self.assertEqual(ext_drws[0]["shapes"][0]["kind"], "star5")
        self.assertEqual(ext_drws[0]["shapes"][0]["text"], "外部星形")
        notice_codes = {n["code"] for n in ext_loaded["notices"]}
        self.assertIn("SHAPE_NORMALIZED", notice_codes)
        self.assertIn("DRAWING_EFFECT_NORMALIZED", notice_codes)

        # 4. Verify HTML/Markdown/Text/RTF/ODT export of DrawingBlock
        html_out = export_to_html(reloaded)
        self.assertIn("<svg", html_out)
        self.assertIn("核准通過", html_out)
        self.assertIn("圖 1", export_to_markdown(reloaded))
        self.assertIn("圖 1", export_to_plain_text(reloaded))
        self.assertTrue(len(export_to_rtf(reloaded)) > 20)
        self.assertTrue(len(export_to_odt_bytes(reloaded)) > 50)

    def test_23_headless_cli_convert_batch_audit_info_and_safety(self) -> None:
        """Verify Headless CLI info/audit/convert/batch subcommands, JSON reports, dual-script fonts, and non-overwrite guardrails."""
        import json as _json
        from backend_shell.cli_runner import is_cli_invocation, run_cli

        self.assertTrue(is_cli_invocation(["info", "--json"]))
        self.assertTrue(is_cli_invocation(["batch", "in", "--output", "out"]))
        self.assertFalse(is_cli_invocation([]))
        self.assertFalse(is_cli_invocation(["sample.docx"]))

        with tempfile.TemporaryDirectory() as tmpdir:
            src_dir = os.path.join(tmpdir, "legacy_input")
            sub_dir = os.path.join(src_dir, "dept_hr")
            out_dir = os.path.join(tmpdir, "clean_output")
            os.makedirs(sub_dir, exist_ok=True)

            # Create a legacy docx with a non-safe font (Comic Sans MS)
            legacy_doc = Document()
            p = legacy_doc.add_paragraph()
            r = p.add_run("企業舊檔測試 Legacy Report 2026")
            r.font.name = "Comic Sans MS"
            legacy_path = os.path.join(src_dir, "legacy_report.docx")
            legacy_doc.save(legacy_path)

            # Create a Markdown file in subfolder + a MS Word lock temp file that must be skipped
            md_path = os.path.join(sub_dir, "sop.md")
            with open(md_path, "w", encoding="utf-8") as f:
                f.write("# SOP Title\n\n標準作業程序內容 ABC 123\n")
            lock_path = os.path.join(src_dir, "~$legacy_report.docx")
            with open(lock_path, "wb") as f:
                f.write(b"fake-lock")

            # 1. info --json --report
            info_report = os.path.join(tmpdir, "info.json")
            rc_info = run_cli(["info", "--json", "--report", info_report])
            self.assertEqual(rc_info, 0)
            with open(info_report, "r", encoding="utf-8") as f:
                info_data = _json.load(f)
            self.assertEqual(info_data["app"], "GoDOCXEDIT")
            self.assertEqual(info_data["license"], "Apache-2.0")
            self.assertTrue(info_data["offline"])
            self.assertTrue(info_data["nonOverwriteGuardrail"])
            self.assertEqual(info_data["mcpCommand"], ["GoDOCXEDIT.exe", "mcp"])
            self.assertEqual(info_data["subcommands"], ["info", "audit", "convert", "batch", "mcp"])
            self.assertEqual(len(info_data["safeFonts"]["all"]), 15)

            # 1b. dry-run on convert does not write file
            dry_out = os.path.join(tmpdir, "dry_preview.docx")
            rc_dry = run_cli(["convert", legacy_path, "--output", dry_out, "--dry-run", "--json"])
            self.assertEqual(rc_dry, 0)
            self.assertFalse(os.path.exists(dry_out))

            # 2. audit directory (read-only)
            audit_report = os.path.join(tmpdir, "audit.json")
            rc_audit = run_cli(["audit", src_dir, "--json", "--report", audit_report])
            self.assertEqual(rc_audit, 0)
            with open(audit_report, "r", encoding="utf-8") as f:
                audit_data = _json.load(f)
            self.assertEqual(audit_data["summary"]["total"], 2)
            self.assertEqual(audit_data["summary"]["skipped"], 1)
            self.assertGreaterEqual(audit_data["summary"]["needsNormalization"], 1)

            # 3. convert single file with dual-script CJK + Latin fonts
            single_out = os.path.join(tmpdir, "converted_single.docx")
            conv_report = os.path.join(tmpdir, "convert.json")
            rc_conv = run_cli([
                "convert",
                legacy_path,
                "--output",
                single_out,
                "--cjk-font",
                "DFKai-SB",
                "--latin-font",
                "Times New Roman",
                "--json",
                "--report",
                conv_report,
            ])
            self.assertEqual(rc_conv, 0)
            self.assertTrue(os.path.isfile(single_out))
            reloaded_single = load_docx_file(single_out)
            runs = reloaded_single["blocks"][0]["runs"]
            fonts_used = {r["fontFamily"] for r in runs if r["text"].strip()}
            self.assertIn("DFKai-SB", fonts_used)
            self.assertIn("Times New Roman", fonts_used)

            # 4. Non-overwrite guardrail on convert (same input & output must fail with exit code 2)
            rc_overwrite = run_cli(["convert", legacy_path, "--output", legacy_path, "--json"])
            self.assertEqual(rc_overwrite, 2)

            # 5. Non-overwrite guardrail on batch (output inside input_dir must fail with exit code 2)
            rc_bad_batch = run_cli(["batch", src_dir, "--output", os.path.join(src_dir, "nested_out"), "--json"])
            self.assertEqual(rc_bad_batch, 2)

            # 6. batch conversion preserving folder tree and skipping ~$ lock files
            batch_report = os.path.join(tmpdir, "batch.json")
            rc_batch = run_cli([
                "batch",
                src_dir,
                "--output",
                out_dir,
                "--format",
                "docx",
                "--cjk-font",
                "Microsoft JhengHei",
                "--latin-font",
                "Calibri",
                "--json",
                "--report",
                batch_report,
            ])
            self.assertEqual(rc_batch, 0)
            with open(batch_report, "r", encoding="utf-8") as f:
                batch_data = _json.load(f)
            self.assertEqual(batch_data["summary"]["total"], 2)
            self.assertEqual(batch_data["summary"]["succeeded"], 2)
            self.assertEqual(batch_data["summary"]["skipped"], 1)
            self.assertEqual(batch_data["summary"]["failed"], 0)
            self.assertTrue(os.path.isfile(os.path.join(out_dir, "legacy_report.docx")))
            self.assertTrue(os.path.isfile(os.path.join(out_dir, "dept_hr", "sop.docx")))
            self.assertFalse(os.path.exists(os.path.join(out_dir, "~$legacy_report.docx")))

    def test_24_native_toc_fields_hyperlinks_page_field_styles_and_fidelity(self) -> None:
        """Verify native OpenXML TOC field + hyperlinks + multi-bookmark alignment, real PAGE field (no [Page]), auto color, style bold fidelity, clean styles.xml, and audit detection."""
        import xml.etree.ElementTree as ET
        from docx.oxml import parse_xml as _parse_xml

        # 1. Build a synthetic external Word .docx reproducing real-world long-book patterns:
        #    - Native TOC field + <w:hyperlink w:anchor="_Toc227404347"> + PAGEREF
        #    - Dual bookmarks (_Toc327094056 + _Toc227404347) on a non-bold Title (outlineLvl=0) chapter
        #    - Body paragraph with firstLine="480", auto black color, partial <w:rFonts>, and theme font run
        #    - NO header / NO footer
        ext_doc = Document()
        if ext_doc.paragraphs:
            p0 = ext_doc.paragraphs[0]._element
            p0.getparent().remove(p0)

        # Add custom non-bold Title style (outlineLvl=0) and toc 1 style
        styles_el = ext_doc.styles.element
        styles_el.append(
            _parse_xml(
                '<w:style xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" w:type="paragraph" w:styleId="ChTitle">'
                '<w:name w:val="Title"/>'
                '<w:pPr><w:spacing w:before="240" w:after="60"/><w:jc w:val="center"/><w:outlineLvl w:val="0"/></w:pPr>'
                '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="32"/></w:rPr>'
                '</w:style>'
            )
        )
        styles_el.append(
            _parse_xml(
                '<w:style xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" w:type="paragraph" w:styleId="Toc1Style">'
                '<w:name w:val="toc 1"/>'
                '<w:rPr><w:sz w:val="20"/></w:rPr>'
                '</w:style>'
            )
        )

        body = ext_doc.element.body
        # Heading "目錄"
        body.append(
            _parse_xml(
                '<w:p xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                '<w:pPr><w:jc w:val="center"/></w:pPr>'
                '<w:r><w:rPr><w:rFonts w:ascii="PMingLiU" w:eastAsia="新細明體"/><w:sz w:val="28"/></w:rPr><w:t>目錄</w:t></w:r>'
                '</w:p>'
            )
        )
        # Native TOC entry with TOC field, hyperlink, PAGEREF, and theme font
        body.append(
            _parse_xml(
                '<w:p xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                '<w:pPr><w:pStyle w:val="Toc1Style"/></w:pPr>'
                '<w:r><w:fldChar w:fldCharType="begin"/></w:r>'
                '<w:r><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h \\z \\u </w:instrText></w:r>'
                '<w:r><w:fldChar w:fldCharType="separate"/></w:r>'
                '<w:hyperlink w:anchor="_Toc227404347" w:history="1">'
                '<w:r><w:rPr><w:rFonts w:asciiTheme="minorHAnsi" w:eastAsiaTheme="minorEastAsia"/><w:sz w:val="20"/></w:rPr><w:t>第一章 初遇</w:t></w:r>'
                '<w:r><w:tab/></w:r>'
                '<w:r><w:fldChar w:fldCharType="begin"/></w:r>'
                '<w:r><w:instrText xml:space="preserve"> PAGEREF _Toc227404347 \\h </w:instrText></w:r>'
                '<w:r><w:fldChar w:fldCharType="separate"/></w:r>'
                '<w:r><w:t>5</w:t></w:r>'
                '<w:r><w:fldChar w:fldCharType="end"/></w:r>'
                '</w:hyperlink>'
                '<w:r><w:fldChar w:fldCharType="end"/></w:r>'
                '</w:p>'
            )
        )
        # Chapter heading with TWO bookmarks (_Toc327094056 first, _Toc227404347 second)
        body.append(
            _parse_xml(
                '<w:p xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                '<w:pPr><w:pStyle w:val="ChTitle"/></w:pPr>'
                '<w:bookmarkStart w:id="1" w:name="_Toc327094056"/>'
                '<w:bookmarkStart w:id="2" w:name="_Toc227404347"/>'
                '<w:r><w:t>第一章 初遇</w:t></w:r>'
                '<w:bookmarkEnd w:id="2"/>'
                '<w:bookmarkEnd w:id="1"/>'
                '</w:p>'
            )
        )
        # Body paragraph with firstLine="480", auto black color, and partial rFonts (missing eastAsia/cs)
        body.append(
            _parse_xml(
                '<w:p xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                '<w:pPr><w:ind w:firstLine="480"/></w:pPr>'
                '<w:r><w:rPr><w:rFonts w:ascii="Garamond" w:hAnsi="Garamond"/><w:sz w:val="24"/></w:rPr><w:t>這是正文內容段落測試。</w:t></w:r>'
                '</w:p>'
            )
        )

        ext_buf = io.BytesIO()
        ext_doc.save(ext_buf)

        # 2. Import and verify audit detection + fidelity
        loaded = load_docx_bytes(ext_buf.getvalue(), title="ExternalBook.docx")
        self.assertTrue(loaded["wasNormalizedOnImport"])
        codes = {n["code"] for n in loaded["notices"]}
        self.assertIn("THEME_FONT_RESOLVED", codes)
        self.assertIn("RFONTS_SLOTS_COMPLETED", codes)
        self.assertFalse(loaded["pageSetup"]["showPageNumbers"])

        toc_blk = next(b for b in loaded["blocks"] if b["type"] == "toc")
        self.assertEqual(toc_blk["title"], "目錄")
        self.assertEqual(len(toc_blk["entries"]), 1)
        self.assertEqual(toc_blk["entries"][0]["anchor"], "_Toc227404347")
        self.assertEqual(toc_blk["entries"][0]["pageNumber"], "5")
        self.assertFalse(toc_blk["entries"][0].get("bold", False))

        ch_blk = next(b for b in loaded["blocks"] if b["type"] == "paragraph" and b["style"] == "Heading 1")
        self.assertEqual(ch_blk.get("bookmarkId"), "_Toc227404347")
        self.assertEqual(set(ch_blk.get("bookmarkIds") or []), {"_Toc327094056", "_Toc227404347"})
        self.assertFalse(ch_blk["runs"][0]["bold"])

        body_blk = [b for b in loaded["blocks"] if b["type"] == "paragraph" and b["style"] == "Normal"][-1]
        self.assertEqual(body_blk["firstLineIndentPt"], 24.0)
        self.assertTrue(body_blk["runs"][0].get("colorAuto"))

        # 3. Export and inspect raw OpenXML zip
        saved_bytes = save_docx_bytes(loaded)
        with zipfile.ZipFile(io.BytesIO(saved_bytes), "r") as zf:
            names = zf.namelist()
            # No spurious footer/header files created when source had none
            self.assertNotIn("word/footer1.xml", names)
            self.assertNotIn("word/header1.xml", names)

            doc_xml = zf.read("word/document.xml").decode("utf-8")
            styles_xml = zf.read("word/styles.xml").decode("utf-8")

            # Native TOC (no 1x1 table, real TOC field + hyperlink + PAGEREF + aligned bookmarks)
            self.assertNotIn("<w:tbl>", doc_xml)
            self.assertIn('TOC \\o "1-3" \\h \\z \\u', doc_xml)
            self.assertIn('PAGEREF _Toc227404347 \\h', doc_xml)
            self.assertIn('w:anchor="_Toc227404347"', doc_xml)
            self.assertIn('w:name="_Toc227404347"', doc_xml)
            self.assertIn('w:name="_Toc327094056"', doc_xml)
            # No forced slate #1E293B color on auto-color body
            self.assertNotIn('1E293B', doc_xml)
            # Clean styles.xml with zero residual *Theme attributes
            self.assertNotIn("asciiTheme", styles_xml)
            self.assertNotIn("eastAsiaTheme", styles_xml)
            self.assertNotIn("hAnsiTheme", styles_xml)
            self.assertNotIn("cstheme", styles_xml)
            self.assertIn('w:styleId="TOCHeading"', styles_xml)
            self.assertIn('w:styleId="TOC1"', styles_xml)

            # Verify every <w:rFonts> in document.xml has all 4 slots
            W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
            root_doc = ET.fromstring(doc_xml.encode("utf-8"))
            for rf in root_doc.findall(f".//{W}rFonts"):
                for slot in ("ascii", "hAnsi", "eastAsia", "cs"):
                    self.assertIn(f"{W}{slot}", rf.attrib)

        # 4. Round-trip reload of saved output must be 100% clean (wasNormalizedOnImport == False)
        reloaded = load_docx_bytes(saved_bytes, title="ConvertedBook.docx")
        self.assertFalse(reloaded["wasNormalizedOnImport"])
        self.assertFalse(reloaded["pageSetup"]["showPageNumbers"])
        re_toc = next(b for b in reloaded["blocks"] if b["type"] == "toc")
        self.assertEqual(re_toc["title"], "目錄")
        self.assertEqual(re_toc["entries"][0]["anchor"], "_Toc227404347")
        self.assertEqual(re_toc["entries"][0]["pageNumber"], "5")

        # 5. Verify showPageNumbers=True writes genuine OpenXML PAGE field (never literal "[Page]")
        paged_model = create_empty_document_model("PagedFooter.docx")
        paged_model["pageSetup"]["showPageNumbers"] = True
        paged_model["pageSetup"]["footerText"] = "公司機密報告"
        paged_bytes = save_docx_bytes(paged_model)
        with zipfile.ZipFile(io.BytesIO(paged_bytes), "r") as zf:
            ftr_xml = zf.read("word/footer1.xml").decode("utf-8")
            self.assertIn(" PAGE ", ftr_xml)
            self.assertNotIn("[Page]", ftr_xml)
        re_paged = load_docx_bytes(paged_bytes)
        self.assertTrue(re_paged["pageSetup"]["showPageNumbers"])
        self.assertEqual(re_paged["pageSetup"]["footerText"], "公司機密報告")

    def test_25_ruler_four_way_indents_and_hanging_roundtrip(self) -> None:
        """Interactive Ruler: left/right/firstLine/hanging indents, custom margins & table colWidths round-trip with strict integer Twips."""
        import xml.etree.ElementTree as ET

        doc = create_empty_document_model("RulerRoundTrip.docx")
        doc["pageSetup"]["marginPreset"] = "custom"
        doc["pageSetup"]["marginsMm"] = {"top": 25.4, "bottom": 25.4, "left": 17.5, "right": 22.5}
        doc["blocks"] = [
            {
                "id": "p_first",
                "type": "paragraph",
                "style": "Normal",
                "align": "left",
                "lineSpacing": 1.5,
                "spaceBeforePt": 0,
                "spaceAfterPt": 6,
                "leftIndentPt": 36.0,
                "rightIndentPt": 24.0,
                "firstLineIndentPt": 18.0,
                "listType": "none",
                "checked": False,
                "blockquote": False,
                "runs": [
                    {
                        "text": "首行縮排與左右縮排測試段落",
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
            {
                "id": "p_hang",
                "type": "paragraph",
                "style": "Normal",
                "align": "left",
                "lineSpacing": 1.5,
                "spaceBeforePt": 0,
                "spaceAfterPt": 6,
                "leftIndentPt": 42.5,
                "rightIndentPt": 14.2,
                "firstLineIndentPt": -21.3,
                "listType": "none",
                "checked": False,
                "blockquote": False,
                "runs": [
                    {
                        "text": "凸排 (Hanging Indent) 與右縮排測試段落",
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
            {
                "id": "p_clamp",
                "type": "paragraph",
                "style": "Normal",
                "align": "left",
                "lineSpacing": 1.5,
                "spaceBeforePt": 0,
                "spaceAfterPt": 6,
                "leftIndentPt": 18.0,
                "rightIndentPt": 0.0,
                "firstLineIndentPt": -36.0,
                "listType": "none",
                "checked": False,
                "blockquote": False,
                "runs": [
                    {
                        "text": "過度凸排安全夾鉗測試",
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
            {
                "id": "tbl_ruler",
                "type": "table",
                "headerRow": True,
                "borderColor": "#CBD5E1",
                "borderWidthPt": 1.0,
                "colWidths": [120.0, 180.5, 150.2],
                "rows": [
                    [
                        {"text": "A", "backgroundColor": "#EBF5FF", "fontFamily": "Microsoft JhengHei", "fontSizePt": 10.5, "bold": True, "color": "#1E293B", "align": "left"},
                        {"text": "B", "backgroundColor": "#EBF5FF", "fontFamily": "Microsoft JhengHei", "fontSizePt": 10.5, "bold": True, "color": "#1E293B", "align": "left"},
                        {"text": "C", "backgroundColor": "#EBF5FF", "fontFamily": "Microsoft JhengHei", "fontSizePt": 10.5, "bold": True, "color": "#1E293B", "align": "left"},
                    ],
                ],
            },
        ]

        raw_bytes = save_docx_bytes(doc)
        W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
        with zipfile.ZipFile(io.BytesIO(raw_bytes), "r") as zf:
            root = ET.fromstring(zf.read("word/document.xml"))
            ind_els = root.findall(f".//{W}p/{W}pPr/{W}ind")
            self.assertGreaterEqual(len(ind_els), 3)

            # Verify every OpenXML indent attribute is a strict integer string
            for ind in ind_els:
                for attr_k, attr_v in ind.attrib.items():
                    self.assertTrue(
                        attr_v.lstrip("-").isdigit(),
                        f"Non-integer OpenXML attribute {attr_k}={attr_v}",
                    )
                # firstLine and hanging must be mutually exclusive
                self.assertFalse(
                    f"{W}firstLine" in ind.attrib and f"{W}hanging" in ind.attrib
                )

            # Inspect exact attributes on the 3 paragraphs
            self.assertEqual(ind_els[0].attrib.get(f"{W}left"), "720")
            self.assertEqual(ind_els[0].attrib.get(f"{W}right"), "480")
            self.assertEqual(ind_els[0].attrib.get(f"{W}firstLine"), "360")
            self.assertNotIn(f"{W}hanging", ind_els[0].attrib)

            self.assertEqual(ind_els[1].attrib.get(f"{W}left"), "850")
            self.assertEqual(ind_els[1].attrib.get(f"{W}right"), "284")
            self.assertEqual(ind_els[1].attrib.get(f"{W}hanging"), "426")
            self.assertNotIn(f"{W}firstLine", ind_els[1].attrib)

            # Over-hanging clamped to leftIndentPt (18pt = 360 twips)
            self.assertEqual(ind_els[2].attrib.get(f"{W}left"), "360")
            self.assertEqual(ind_els[2].attrib.get(f"{W}hanging"), "360")

        # Reload and verify full round-trip fidelity
        reloaded = load_docx_bytes(raw_bytes, title="RulerRoundTrip.docx")
        self.assertAlmostEqual(reloaded["pageSetup"]["marginsMm"]["left"], 17.5, delta=0.2)
        self.assertAlmostEqual(reloaded["pageSetup"]["marginsMm"]["right"], 22.5, delta=0.2)

        paras = [b for b in reloaded["blocks"] if b["type"] == "paragraph"]
        self.assertGreaterEqual(len(paras), 3)
        self.assertAlmostEqual(paras[0]["leftIndentPt"], 36.0, delta=0.1)
        self.assertAlmostEqual(paras[0]["rightIndentPt"], 24.0, delta=0.1)
        self.assertAlmostEqual(paras[0]["firstLineIndentPt"], 18.0, delta=0.1)

        self.assertAlmostEqual(paras[1]["leftIndentPt"], 42.5, delta=0.1)
        self.assertAlmostEqual(paras[1]["rightIndentPt"], 14.2, delta=0.1)
        self.assertAlmostEqual(paras[1]["firstLineIndentPt"], -21.3, delta=0.1)

        self.assertAlmostEqual(paras[2]["leftIndentPt"], 18.0, delta=0.1)
        self.assertAlmostEqual(paras[2]["firstLineIndentPt"], -18.0, delta=0.1)

        tbl = next(b for b in reloaded["blocks"] if b["type"] == "table")
        self.assertEqual(len(tbl["colWidths"]), 3)
        self.assertAlmostEqual(tbl["colWidths"][0], 120.0, delta=0.2)
        self.assertAlmostEqual(tbl["colWidths"][1], 180.5, delta=0.2)
        self.assertAlmostEqual(tbl["colWidths"][2], 150.2, delta=0.2)

    def test_26_show_ruler_preference_persistence(self) -> None:
        """Horizontal ruler visibility preference persists cleanly alongside uiLang in preferences.json."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            prefs_path = os.path.join(tmp_dir, "ruler_prefs.json")
            api1 = GoDOCXEDITApi(prefs_file=prefs_path)
            self.assertTrue(api1.get_show_ruler())
            init1 = api1.get_initial_state()
            self.assertTrue(init1["showRuler"])

            api1.set_ui_lang("en")
            res = api1.set_show_ruler(False)
            self.assertEqual(res["status"], "ok")
            self.assertFalse(res["showRuler"])

            api2 = GoDOCXEDITApi(prefs_file=prefs_path)
            self.assertEqual(api2.get_ui_lang(), "en")
            self.assertFalse(api2.get_show_ruler())
            init2 = api2.get_initial_state()
            self.assertFalse(init2["showRuler"])

            api2.set_show_ruler(True)
            self.assertTrue(GoDOCXEDITApi(prefs_file=prefs_path).get_show_ruler())

    def test_27_builtin_inprocess_mcp_stdio_handshake_and_guardrails(self) -> None:
        """Verify built-in zero-dependency stdio MCP Server (`backend_shell.main mcp`), JSON-RPC 2.0 handshake, all 4 tools, NON_OVERWRITE_VIOLATION, and zero pywebview import."""
        import json as _json
        import subprocess as _sp

        # 1. Verify importing mcp_server and api does NOT load pywebview in a fresh process
        lazy_check = _sp.run(
            [
                sys.executable,
                "-c",
                "import sys, backend_shell.mcp_server, backend_shell.api; "
                "assert 'webview' not in sys.modules, 'webview must be lazily imported'; "
                "print('LAZY_OK')",
            ],
            cwd=PROJECT_ROOT,
            capture_output=True,
            text=True,
            check=True,
        )
        self.assertIn("LAZY_OK", lazy_check.stdout)

        with tempfile.TemporaryDirectory() as tmpdir:
            src_dir = os.path.join(tmpdir, "src_docs")
            out_dir = os.path.join(tmpdir, "out_docs")
            os.makedirs(src_dir, exist_ok=True)

            legacy_doc = Document()
            p = legacy_doc.add_paragraph()
            r = p.add_run("MCP 端到端測試 Sample Text")
            r.font.name = "Comic Sans MS"
            src_docx = os.path.join(src_dir, "sample.docx")
            legacy_doc.save(src_docx)
            single_out = os.path.join(tmpdir, "single_out.docx")

            rpc_requests = [
                {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2024-11-05"}},
                {"jsonrpc": "2.0", "method": "notifications/initialized"},
                {"jsonrpc": "2.0", "id": 2, "method": "ping"},
                {"jsonrpc": "2.0", "id": 3, "method": "tools/list"},
                {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "godocxedit_info", "arguments": {}}},
                {"jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": {"name": "godocxedit_audit", "arguments": {"input_path": src_dir}}},
                {
                    "jsonrpc": "2.0",
                    "id": 6,
                    "method": "tools/call",
                    "params": {
                        "name": "godocxedit_convert",
                        "arguments": {"input_file": src_docx, "output": src_docx},
                    },
                },
                {
                    "jsonrpc": "2.0",
                    "id": 7,
                    "method": "tools/call",
                    "params": {
                        "name": "godocxedit_convert",
                        "arguments": {
                            "input_file": src_docx,
                            "output": single_out,
                            "cjk_font": "Microsoft JhengHei",
                            "latin_font": "Calibri",
                        },
                    },
                },
                {
                    "jsonrpc": "2.0",
                    "id": 8,
                    "method": "tools/call",
                    "params": {
                        "name": "godocxedit_batch",
                        "arguments": {"input_dir": src_dir, "output": out_dir},
                    },
                },
            ]
            stdin_payload = "\n".join(_json.dumps(m, ensure_ascii=False) for m in rpc_requests) + "\n"

            proc = _sp.run(
                [sys.executable, "-m", "backend_shell.main", "mcp"],
                input=stdin_payload,
                cwd=PROJECT_ROOT,
                capture_output=True,
                text=True,
                encoding="utf-8",
                timeout=30,
                check=True,
            )
            lines = [ln.strip() for ln in proc.stdout.splitlines() if ln.strip()]
            self.assertEqual(len(lines), 8, f"Expected 8 JSON-RPC responses, got {len(lines)}: {proc.stdout}")
            responses = {resp["id"]: resp for resp in (_json.loads(ln) for ln in lines)}

            # id=1 initialize
            self.assertEqual(responses[1]["result"]["protocolVersion"], "2024-11-05")
            self.assertEqual(responses[1]["result"]["serverInfo"]["name"], "godocxedit-mcp")
            # id=2 ping
            self.assertEqual(responses[2]["result"], {})
            # id=3 tools/list
            tool_names = [t["name"] for t in responses[3]["result"]["tools"]]
            self.assertEqual(
                tool_names,
                ["godocxedit_info", "godocxedit_audit", "godocxedit_convert", "godocxedit_batch"],
            )
            # id=4 info
            self.assertFalse(responses[4]["result"]["isError"])
            info_body = _json.loads(responses[4]["result"]["content"][0]["text"])
            self.assertEqual(info_body["license"], "Apache-2.0")
            self.assertEqual(info_body["mcpCommand"], ["GoDOCXEDIT.exe", "mcp"])
            # id=5 audit
            self.assertFalse(responses[5]["result"]["isError"])
            audit_body = _json.loads(responses[5]["result"]["content"][0]["text"])
            self.assertEqual(audit_body["summary"]["total"], 1)
            self.assertEqual(audit_body["summary"]["needsNormalization"], 1)
            # id=6 convert same path -> NON_OVERWRITE_VIOLATION (isError=True, exitCode=2)
            self.assertTrue(responses[6]["result"]["isError"])
            err_body = _json.loads(responses[6]["result"]["content"][0]["text"])
            self.assertEqual(err_body["code"], "NON_OVERWRITE_VIOLATION")
            self.assertEqual(err_body["exitCode"], 2)
            # id=7 convert distinct path -> OK
            self.assertFalse(responses[7]["result"]["isError"])
            self.assertTrue(os.path.isfile(single_out))
            # id=8 batch distinct dir -> OK
            self.assertFalse(responses[8]["result"]["isError"])
            self.assertTrue(os.path.isfile(os.path.join(out_dir, "sample.docx")))


if __name__ == "__main__":
    unittest.main(verbosity=2)
