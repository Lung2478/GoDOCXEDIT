# -*- coding: utf-8 -*-
"""
GoDOCXEDIT Quick Start Manual & Visual Diagram Builder (manual_builder.py)

Generates:
1. High-resolution 300 DPI annotated 5-zone UI overview diagrams (PNG) for Traditional Chinese (zh-TW) and English (en).
2. Comprehensive standalone Quick Start Manual DocumentModels (8-12 A4 pages) in two independent editions:
   - Quick_Start_Manual_zh-TW.docx (Traditional Chinese)
   - Quick_Start_Manual_en.docx    (English)
Strictly adheres to:
- Zero-Emoji policy across all code, diagrams, and text
- Clear business terminology ("交集" / "雙平台交集" / "Intersection") with zero raw OpenXML tag exposure
- 15 SAFE_FONTS and integer measurement rules
"""

from __future__ import annotations

import base64
import io
import os
import uuid
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageFont

MANUAL_FILENAME_ZH = "Quick_Start_Manual_zh-TW.docx"
MANUAL_FILENAME_EN = "Quick_Start_Manual_en.docx"

STYLE_PT_MAP: Dict[str, float] = {
    "Title": 22.0,
    "Subtitle": 12.5,
    "Heading 1": 16.0,
    "Heading 2": 13.5,
    "Heading 3": 11.5,
    "Heading 4": 11.0,
    "Normal": 10.5,
}


def _mid(prefix: str = "m") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def _load_diagram_font(size: int, bold: bool = False, prefer_cjk: bool = True) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    win_fonts = "C:/Windows/Fonts"
    candidates: List[str] = []
    if prefer_cjk:
        candidates.extend(
            [
                os.path.join(win_fonts, "msjhbd.ttc" if bold else "msjh.ttc"),
                os.path.join(win_fonts, "msyhbd.ttc" if bold else "msyh.ttc"),
                os.path.join(win_fonts, "mingliu.ttc"),
            ]
        )
    candidates.extend(
        [
            os.path.join(win_fonts, "calibrib.ttf" if bold else "calibri.ttf"),
            os.path.join(win_fonts, "arialbd.ttf" if bold else "arial.ttf"),
            os.path.join(win_fonts, "segoeui.ttf"),
        ]
    )
    for path in candidates:
        if os.path.isfile(path):
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def generate_ui_overview_png_bytes(lang: str = "zh-TW") -> Tuple[bytes, int, int]:
    """
    Render a clean 1600x940 (300 DPI) annotated 5-zone workspace wireframe diagram
    using Antigravity Highlight Blue (#0775BF) palette.
    """
    is_zh = lang.lower().startswith("zh")
    W, H = 1600, 940
    img = Image.new("RGB", (W, H), "#F1F5F9")
    draw = ImageDraw.Draw(img)

    f_title = _load_diagram_font(28, bold=True, prefer_cjk=is_zh)
    f_sub = _load_diagram_font(18, bold=False, prefer_cjk=is_zh)
    f_badge = _load_diagram_font(20, bold=True, prefer_cjk=is_zh)
    f_sec = _load_diagram_font(20, bold=True, prefer_cjk=is_zh)
    f_body = _load_diagram_font(16, bold=False, prefer_cjk=is_zh)
    f_small = _load_diagram_font(14, bold=False, prefer_cjk=is_zh)
    f_mono = _load_diagram_font(15, bold=True, prefer_cjk=False)

    # Outer header banner
    draw.rounded_rectangle((24, 18, W - 24, 92), radius=12, fill="#0F172A")
    draw.rounded_rectangle((42, 32, 92, 78), radius=8, fill="#0775BF")
    draw.text((52, 42), "DX", fill="#FFFFFF", font=f_badge)
    header_title = (
        "GoDOCXEDIT 工作區五大功能區域配置圖 (Workspace 5-Zone Overview)"
        if is_zh
        else "GoDOCXEDIT 5-Zone Workspace Architecture Overview"
    )
    header_sub = (
        "Microsoft Word 與 Google Docs 雙平台交集離線文書工作站"
        if is_zh
        else "Offline Desktop Word Processor | Microsoft Word & Google Docs Intersection"
    )
    draw.text((108, 28), header_title, fill="#FFFFFF", font=f_title)
    draw.text((108, 61), header_sub, fill="#9FD8FF", font=f_sub)

    # Application window frame
    win_x1, win_y1, win_x2, win_y2 = 24, 108, W - 24, H - 22
    draw.rounded_rectangle((win_x1, win_y1, win_x2, win_y2), radius=12, fill="#FFFFFF", outline="#94A3B8", width=2)

    # ------------------------------------------------------------------
    # ZONE [1]: Top Two-Row Adaptive Toolbar
    # ------------------------------------------------------------------
    z1_y1, z1_y2 = win_y1 + 8, 242
    draw.rounded_rectangle((win_x1 + 10, z1_y1, win_x2 - 10, z1_y2), radius=8, fill="#EFF6FF", outline="#0775BF", width=3)

    # Number pill [1]
    draw.rounded_rectangle((win_x1 + 22, z1_y1 + 12, win_x1 + 70, z1_y1 + 46), radius=6, fill="#0775BF")
    draw.text((win_x1 + 33, z1_y1 + 16), "[1]", fill="#FFFFFF", font=f_badge)

    z1_title = (
        "頂部自適應雙排工具列 (Top Adaptive 2-Row Toolbar)"
        if is_zh
        else "Top Adaptive Two-Row Toolbar (TopNavbar)"
    )
    draw.text((win_x1 + 84, z1_y1 + 16), z1_title, fill="#0775BF", font=f_sec)

    # Simulated toolbar pills row 1 & row 2
    row1_chips = (
        [
            "[DX] 品牌徽章",
            "側欄開關",
            "檔案選單 (含快速手冊)",
            "儲存",
            "復原/重做",
            "段落樣式",
            "中文字型 (CJK)",
            "英文字型 (EN)",
            "字級 pt",
            "自動儲存 | 匯出 PDF | 主題 | EN/中",
        ]
        if is_zh
        else [
            "[DX] Badge",
            "Sidebar",
            "File Menu (Manual)",
            "Save",
            "Undo/Redo",
            "Style",
            "CJK Font",
            "Latin Font",
            "Size pt",
            "Auto-Save | Export PDF | Theme | ZH/EN",
        ]
    )
    cx = win_x1 + 24
    cy = z1_y1 + 54
    for idx, label in enumerate(row1_chips):
        is_right = idx == len(row1_chips) - 1
        tw = int(draw.textlength(label, font=f_small)) + 20
        bx1 = (win_x2 - 26 - tw) if is_right else cx
        bx2 = bx1 + tw
        fill_c = "#DBEAFE" if is_right else "#FFFFFF"
        out_c = "#2563EB" if is_right else "#CBD5E1"
        draw.rounded_rectangle((bx1, cy, bx2, cy + 30), radius=6, fill=fill_c, outline=out_c, width=1)
        draw.text((bx1 + 10, cy + 6), label, fill="#0F172A", font=f_small)
        if not is_right:
            cx = bx2 + 8

    row2_chips = (
        [
            "B / I / U / S / 上下標",
            "文字色 / 醒目底色",
            "左 / 中 / 右 / 左右對齊",
            "項目 / 編號 / 核取清單",
            "表格 / 提示框 / 圖片 / 符號公式 / 目錄",
            "分頁 / 分節符號",
            "整頁 / 無分頁",
            "A4~Legal | 直向/橫向",
            "浮水印 | 尋找取代",
        ]
        if is_zh
        else [
            "B / I / U / S / Sup / Sub",
            "Color / Highlight",
            "Align L / C / R / J",
            "Bullet / Num / Checklist",
            "Table / Callout / Image / Symbols / TOC",
            "Page / Section Break",
            "Paged / Pageless",
            "A4-Legal | Port/Land",
            "Watermark | Find/Replace",
        ]
    )
    cx = win_x1 + 24
    cy2 = z1_y1 + 90
    for label in row2_chips:
        tw = int(draw.textlength(label, font=f_small)) + 18
        if cx + tw > win_x2 - 24:
            break
        draw.rounded_rectangle((cx, cy2, cx + tw, cy2 + 28), radius=6, fill="#FFFFFF", outline="#CBD5E1", width=1)
        draw.text((cx + 9, cy2 + 5), label, fill="#1E293B", font=f_small)
        cx += tw + 7

    # Middle workspace coordinates
    mid_y1 = z1_y2 + 10
    mid_y2 = H - 86

    # ------------------------------------------------------------------
    # ZONE [2]: Left Sidebar (Outline | Files)
    # ------------------------------------------------------------------
    z2_x1, z2_x2 = win_x1 + 10, 356
    draw.rounded_rectangle((z2_x1, mid_y1, z2_x2, mid_y2), radius=8, fill="#F8FAFC", outline="#0284C7", width=3)

    # 38px Header aligned with TabBar
    draw.rounded_rectangle((z2_x1 + 6, mid_y1 + 6, z2_x2 - 6, mid_y1 + 46), radius=6, fill="#E0F2FE", outline="#7DD3FC", width=1)
    left_tabs_txt = "文件大綱 (Outline)  |  工作區檔案 (Files)" if is_zh else "Outline (H1-H4)  |  Workspace Files"
    draw.text((z2_x1 + 16, mid_y1 + 16), left_tabs_txt, fill="#0369A1", font=f_small)

    draw.rounded_rectangle((z2_x1 + 16, mid_y1 + 58, z2_x1 + 64, mid_y1 + 92), radius=6, fill="#0284C7")
    draw.text((z2_x1 + 27, mid_y1 + 62), "[2]", fill="#FFFFFF", font=f_badge)
    draw.text(
        (z2_x1 + 74, mid_y1 + 64),
        "左側導覽與檔案樹" if is_zh else "Left Navigation Sidebar",
        fill="#0369A1",
        font=f_sec,
    )

    z2_bullets = (
        [
            "- H1 ~ H4 標題階層即時大綱",
            "- 點擊章節標題一鍵定位畫面",
            "- 開啟本地資料夾瀏覽檔案樹",
            "- 支援 7 大文件格式直接點開",
            "- 頂部與右側分頁列 38px 等高對齊",
        ]
        if is_zh
        else [
            "- Live H1-H4 heading outline",
            "- One-click smooth jump to block",
            "- Local workspace folder tree",
            "- Direct open for 7 doc formats",
            "- 38px aligned with TabBar",
        ]
    )
    by = mid_y1 + 112
    for line in z2_bullets:
        draw.text((z2_x1 + 18, by), line, fill="#334155", font=f_body)
        by += 32

    # Simulated outline box inside Zone 2
    draw.rounded_rectangle((z2_x1 + 16, by + 10, z2_x2 - 16, mid_y2 - 16), radius=8, fill="#FFFFFF", outline="#CBD5E1", width=1)
    sample_tree = (
        [
            "H1  1. 六大核心特色賣點",
            "  H2  1.1 雙平台交集零跑版",
            "H1  2. 介面五區全景導覽",
            "H1  3. 五步驟快速上手",
            "H1  4. 頂部工具列詳解",
            "H1  5. 右側四大屬性面板",
            "H1  6. 相容性邊界與提醒",
        ]
        if is_zh
        else [
            "H1  1. Six Core Highlights",
            "  H2  1.1 Mutual Compatibility",
            "H1  2. 5-Zone Interface Tour",
            "H1  3. 5-Step Quick Start",
            "H1  4. Top Toolbar Reference",
            "H1  5. 4-Tab Inspector Guide",
            "H1  6. Compatibility Notes",
        ]
    )
    ty = by + 24
    for idx, item in enumerate(sample_tree):
        if ty + 24 > mid_y2 - 20:
            break
        if idx == 1:
            draw.rounded_rectangle((z2_x1 + 24, ty - 2, z2_x2 - 24, ty + 22), radius=4, fill="#EFF6FF")
        draw.text((z2_x1 + 30, ty), item, fill="#0775BF" if idx == 1 else "#475569", font=f_small)
        ty += 28

    # ------------------------------------------------------------------
    # ZONE [3]: Multi-Tab Bar + Central Paper Canvas Stage
    # ------------------------------------------------------------------
    z3_x1, z3_x2 = z2_x2 + 12, 1178
    draw.rounded_rectangle((z3_x1, mid_y1, z3_x2, mid_y2), radius=8, fill="#E2E8F0", outline="#0775BF", width=3)

    # 38px Document TabBar
    draw.rounded_rectangle((z3_x1 + 6, mid_y1 + 6, z3_x2 - 6, mid_y1 + 46), radius=6, fill="#F8FAFC", outline="#94A3B8", width=1)
    tab1 = "Quick_Start_Manual_zh-TW.docx  x" if is_zh else "Quick_Start_Manual_en.docx  x"
    tab2 = "Contract_2026.docx *  x"
    draw.rounded_rectangle((z3_x1 + 12, mid_y1 + 10, z3_x1 + 300, mid_y1 + 42), radius=5, fill="#FFFFFF", outline="#0775BF", width=2)
    draw.text((z3_x1 + 22, mid_y1 + 17), tab1, fill="#0775BF", font=f_small)
    draw.rounded_rectangle((z3_x1 + 308, mid_y1 + 10, z3_x1 + 505, mid_y1 + 42), radius=5, fill="#E2E8F0", outline="#CBD5E1", width=1)
    draw.text((z3_x1 + 318, mid_y1 + 17), tab2, fill="#475569", font=f_small)
    draw.text(
        (z3_x1 + 520, mid_y1 + 17),
        "[+] 多分頁拖曳排序 / Ctrl+Tab" if is_zh else "[+] Multi-Tab Drag / Ctrl+Tab",
        fill="#0F172A",
        font=f_small,
    )

    # Horizontal Ruler bar
    draw.rectangle((z3_x1 + 70, mid_y1 + 54, z3_x2 - 70, mid_y1 + 74), fill="#F8FAFC", outline="#CBD5E1")
    for tick_x in range(z3_x1 + 90, z3_x2 - 80, 40):
        draw.line((tick_x, mid_y1 + 64, tick_x, mid_y1 + 73), fill="#94A3B8", width=1)

    # Simulated A4 Paper Sheet inside Canvas
    px1, py1, px2, py2 = z3_x1 + 70, mid_y1 + 82, z3_x2 - 70, mid_y2 - 16
    draw.rectangle((px1 + 4, py1 + 4, px2 + 4, py2 + 4), fill="#CBD5E1")
    draw.rectangle((px1, py1, px2, py2), fill="#FFFFFF", outline="#94A3B8", width=2)

    # Corner L-crop marks
    crop = 16
    for cx_m, cy_m, dx, dy in [
        (px1 + 28, py1 + 24, 1, 1),
        (px2 - 28, py1 + 24, -1, 1),
        (px1 + 28, py2 - 24, 1, -1),
        (px2 - 28, py2 - 24, -1, -1),
    ]:
        draw.line((cx_m, cy_m, cx_m - dx * crop, cy_m), fill="#94A3B8", width=2)
        draw.line((cx_m, cy_m, cx_m, cy_m - dy * crop), fill="#94A3B8", width=2)

    # Zone [3] badge inside paper
    draw.rounded_rectangle((px1 + 32, py1 + 28, px1 + 80, py1 + 62), radius=6, fill="#0775BF")
    draw.text((px1 + 43, py1 + 32), "[3]", fill="#FFFFFF", font=f_badge)
    z3_title = (
        "多重文件分頁列 ＋ 中央雙模式紙張畫布"
        if is_zh
        else "Document TabBar + Dual-Mode Paper Canvas"
    )
    draw.text((px1 + 92, py1 + 34), z3_title, fill="#0775BF", font=f_sec)

    # Subtle watermark label positioned cleanly in bottom margin space
    wm_label = "WATERMARK / 頁面浮水印層" if is_zh else "PAGE WATERMARK LAYER"
    wm_w = int(draw.textlength(wm_label, font=f_small))
    draw.text((px1 + ((px2 - px1 - wm_w) // 2), py2 - 42), wm_label, fill="#94A3B8", font=f_small)

    z3_points = (
        [
            "- 支援「模擬紙張整頁模式 (A3~Legal)」與「無分頁寬幅連續模式」切換",
            "- 真實紙張邊距裁切標記、頁首公司 Logo、頁首頁尾與自動頁碼預覽",
            "- 長段落、長表格與目錄自動跨頁續接，萬段長文視窗虛擬化流暢捲動",
            "- 畫布按右鍵呼叫「MS Office 風格雙層選單（格式列＋動作選單）」",
            "- 按 Ctrl+A 全選整份文件；Ctrl + 滑鼠滾輪獨立縮放紙張 (25%~200%)",
        ]
        if is_zh
        else [
            "- Switch instantly between Paged Print Layout & Pageless Continuous Mode",
            "- Corner margin crop marks, header logo, headers/footers & page numbers",
            "- Auto cross-page line/table/TOC continuation + Viewport Virtualization",
            "- Right-click anywhere for MS Office Dual-Layer Mini Toolbar & Actions",
            "- Ctrl+A selects whole document; Ctrl + Wheel zooms canvas (25%-200%)",
        ]
    )
    py_cur = py1 + 78
    for line in z3_points:
        draw.text((px1 + 34, py_cur), line, fill="#1E293B", font=f_small)
        py_cur += 32

    # Simulated Callout inside paper
    cal_y1 = py_cur + 10
    draw.rounded_rectangle((px1 + 34, cal_y1, px2 - 34, cal_y1 + 64), radius=6, fill="#F0F7FF", outline="#0775BF", width=2)
    draw.rectangle((px1 + 34, cal_y1, px1 + 42, cal_y1 + 64), fill="#0775BF")
    cal_demo_txt = (
        "單格底色提示框 (Info / Warning / Success / Code) 與合併表格雙向交集互通"
        if is_zh
        else "Shaded Callout Boxes (Info / Warning / Success / Code) & Merged Tables Compatible"
    )
    draw.text((px1 + 56, cal_y1 + 21), cal_demo_txt, fill="#0F172A", font=f_small)

    # Simulated Right-Click Floating Mini Toolbar (centered cleanly inside paper)
    rc_w = 430
    rc_x1 = px1 + ((px2 - px1 - rc_w) // 2)
    rc_y1 = cal_y1 + 80
    draw.rounded_rectangle((rc_x1, rc_y1, rc_x1 + rc_w, rc_y1 + 72), radius=8, fill="#1E293B", outline="#0775BF", width=2)
    rc_top = (
        "右鍵上層迷你工具列：B | I | U | S | 文字色 | 醒目底色 | 對齊"
        if is_zh
        else "Right-Click Mini Toolbar: B | I | U | Strike | Color | Align"
    )
    rc_bot = (
        "右鍵下層動作選單：剪下 / 複製 / 貼上 / 新增段落 / 插入表格"
        if is_zh
        else "Context Actions: Cut / Copy / Paste / Add Block / Insert Table"
    )
    draw.text((rc_x1 + 16, rc_y1 + 12), rc_top, fill="#9FD8FF", font=f_small)
    draw.text((rc_x1 + 16, rc_y1 + 40), rc_bot, fill="#F8FAFC", font=f_small)

    # ------------------------------------------------------------------
    # ZONE [4]: Right 4-Tab Inspector Panel
    # ------------------------------------------------------------------
    z4_x1, z4_x2 = z3_x2 + 12, win_x2 - 10
    draw.rounded_rectangle((z4_x1, mid_y1, z4_x2, mid_y2), radius=8, fill="#F8FAFC", outline="#0775BF", width=3)

    # 4 Tabs header
    draw.rounded_rectangle((z4_x1 + 6, mid_y1 + 6, z4_x2 - 6, mid_y1 + 46), radius=6, fill="#EFF6FF", outline="#93C5FD", width=1)
    insp_tabs = "版面 | 段落 | 元件 | 相容" if is_zh else "Page | Para | Element | Compat"
    draw.text((z4_x1 + 20, mid_y1 + 16), insp_tabs, fill="#0775BF", font=f_body)

    draw.rounded_rectangle((z4_x1 + 16, mid_y1 + 58, z4_x1 + 64, mid_y1 + 92), radius=6, fill="#0775BF")
    draw.text((z4_x1 + 27, mid_y1 + 62), "[4]", fill="#FFFFFF", font=f_badge)
    draw.text(
        (z4_x1 + 74, mid_y1 + 64),
        "右側四大屬性檢查面板" if is_zh else "4-Tab Inspector Panel",
        fill="#0775BF",
        font=f_sec,
    )

    cards = (
        [
            ("1. 版面 (Page)", "紙張尺寸、本節直橫向與分節符號、", "1~3 欄、邊距、頁首 Logo 與浮水印"),
            ("2. 段落 (Para)", "中英字型分開設定、依層級或全文", "批次套用字體與行高倍數、段前段後間距"),
            ("3. 元件 (Element)", "表格增刪行列、儲存格合併與分割、", "雙軌目錄模式切換、提示框與圖片寬度"),
            ("4. 相容 (Compat)", "雙平台交集狀態卡、一鍵相容巡檢、", "非覆寫保護提示與匯入差異診斷紀錄"),
        ]
        if is_zh
        else [
            ("1. Page Tab", "Paper size, section Portrait/Landscape,", "1-3 cols, margins, header logo & watermark"),
            ("2. Para Tab", "Separate CJK & Latin fonts, batch apply", "by layer or whole doc, line height & spacing"),
            ("3. Element Tab", "Table row/col tools, Merge & Unmerge,", "Dual-Track TOC mode, Callout & Image size"),
            ("4. Compat Tab", "Intersection status, One-Click", "Sanitizer, Non-Overwrite & import logs"),
        ]
    )
    cy_card = mid_y1 + 106
    for c_title, l1, l2 in cards:
        draw.rounded_rectangle((z4_x1 + 14, cy_card, z4_x2 - 14, cy_card + 98), radius=8, fill="#FFFFFF", outline="#CBD5E1", width=1)
        draw.text((z4_x1 + 22, cy_card + 10), c_title, fill="#0775BF", font=f_body)
        draw.text((z4_x1 + 22, cy_card + 38), l1, fill="#334155", font=f_small)
        draw.text((z4_x1 + 22, cy_card + 62), l2, fill="#334155", font=f_small)
        cy_card += 108

    # ------------------------------------------------------------------
    # ZONE [5]: Bottom Status & Zoom Bar
    # ------------------------------------------------------------------
    z5_y1, z5_y2 = mid_y2 + 10, win_y2 - 8
    draw.rounded_rectangle((win_x1 + 10, z5_y1, win_x2 - 10, z5_y2), radius=8, fill="#0F172A", outline="#0775BF", width=2)
    draw.rounded_rectangle((win_x1 + 22, z5_y1 + 8, win_x1 + 70, z5_y2 - 8), radius=6, fill="#0775BF")
    draw.text((win_x1 + 33, z5_y1 + 10), "[5]", fill="#FFFFFF", font=f_badge)

    z5_left = (
        "底部狀態與縮放列： [Word ∩ Google Docs 交集相容]  |  [非覆寫保護狀態提示]  |  預估頁數 / 字詞 / 字元統計"
        if is_zh
        else "Bottom Status Bar: [Word & Google Docs Intersection Pill]  |  [Non-Overwrite Badge]  |  Pages / Words / Chars"
    )
    z5_right = "[-] ==== 100% ==== [+] (25%~200%)"
    draw.text((win_x1 + 84, z5_y1 + 13), z5_left, fill="#F8FAFC", font=f_body)
    rw = int(draw.textlength(z5_right, font=f_mono))
    draw.text((win_x2 - 30 - rw, z5_y1 + 14), z5_right, fill="#9FD8FF", font=f_mono)

    buf = io.BytesIO()
    img.save(buf, format="PNG", dpi=(300, 300), optimize=True)
    return buf.getvalue(), W, H


def ensure_manual_images(docs_images_dir: str) -> Dict[str, str]:
    """Write 300 DPI PNG overview diagrams for zh-TW and en to docs/images/ and return their paths."""
    os.makedirs(docs_images_dir, exist_ok=True)
    zh_path = os.path.join(docs_images_dir, "ui_overview_zh-TW.png")
    en_path = os.path.join(docs_images_dir, "ui_overview_en.png")

    zh_bytes, _, _ = generate_ui_overview_png_bytes("zh-TW")
    en_bytes, _, _ = generate_ui_overview_png_bytes("en")

    with open(zh_path, "wb") as f:
        f.write(zh_bytes)
    with open(en_path, "wb") as f:
        f.write(en_bytes)

    return {"zh-TW": zh_path, "en": en_path}


# ============================================================================
# DocumentModel AST Helpers for Manual Construction
# ============================================================================

def _make_para(
    text: str,
    style: str = "Normal",
    font: str = "Microsoft JhengHei",
    size: Optional[float] = None,
    bold: Optional[bool] = None,
    italic: Optional[bool] = None,
    color: str = "#1E293B",
    align: str = "left",
    list_type: str = "none",
    checked: bool = False,
    blockquote: bool = False,
    space_before: Optional[float] = None,
    space_after: Optional[float] = None,
    line_spacing: float = 1.5,
) -> Dict[str, Any]:
    pt = size if size is not None else STYLE_PT_MAP.get(style, 10.5)
    is_bold = bold if bold is not None else style in ("Title", "Heading 1", "Heading 2", "Heading 3")
    is_italic = italic if italic is not None else (style == "Subtitle")
    sb = space_before if space_before is not None else (10.0 if style == "Heading 1" else (6.0 if style.startswith("Heading ") else 0.0))
    sa = space_after if space_after is not None else (10.0 if style == "Title" else 6.0)
    return {
        "id": _mid("p"),
        "type": "paragraph",
        "style": style,
        "align": align,
        "lineSpacing": line_spacing,
        "spaceBeforePt": sb,
        "spaceAfterPt": sa,
        "leftIndentPt": 0,
        "firstLineIndentPt": 0,
        "listType": list_type,
        "checked": checked,
        "blockquote": blockquote,
        "runs": [
            {
                "text": text,
                "fontFamily": font,
                "fontSizePt": pt,
                "bold": is_bold,
                "italic": is_italic,
                "underline": False,
                "strike": False,
                "superscript": False,
                "subscript": False,
                "color": color,
                "highlight": None,
                "link": None,
            }
        ],
    }


def _make_runs_para(
    runs_spec: List[Tuple[str, str, float, bool, str]],
    style: str = "Normal",
    line_spacing: float = 1.5,
    space_after: float = 6.0,
) -> Dict[str, Any]:
    """Build a multi-run paragraph demonstrating separate CJK and Latin font bindings."""
    return {
        "id": _mid("p"),
        "type": "paragraph",
        "style": style,
        "align": "left",
        "lineSpacing": line_spacing,
        "spaceBeforePt": 0,
        "spaceAfterPt": space_after,
        "leftIndentPt": 0,
        "firstLineIndentPt": 0,
        "listType": "none",
        "checked": False,
        "blockquote": False,
        "runs": [
            {
                "text": txt,
                "fontFamily": fnt,
                "fontSizePt": sz,
                "bold": bld,
                "italic": False,
                "underline": False,
                "strike": False,
                "superscript": False,
                "subscript": False,
                "color": clr,
                "highlight": None,
                "link": None,
            }
            for (txt, fnt, sz, bld, clr) in runs_spec
        ],
    }


def _make_callout(
    variant: str,
    title: str,
    text: str,
    font: str = "Microsoft JhengHei",
) -> Dict[str, Any]:
    palette = {
        "info": ("#F0F7FF", "#0775BF"),
        "warning": ("#FFFBEB", "#D97706"),
        "success": ("#ECFDF5", "#059669"),
        "code": ("#F8FAFC", "#334155"),
    }
    bg, border = palette.get(variant, palette["info"])
    use_font = "Courier New" if variant == "code" else font
    return {
        "id": _mid("cal"),
        "type": "callout",
        "variant": variant,
        "title": title,
        "text": text,
        "fontFamily": use_font,
        "backgroundColor": bg,
        "borderColor": border,
        "lineSpacing": 1.45,
        "spaceBeforePt": 6,
        "spaceAfterPt": 8,
    }


def _make_cell(
    text: str,
    font: str = "Microsoft JhengHei",
    size: float = 10.0,
    bold: bool = False,
    color: str = "#1E293B",
    bg: Optional[str] = None,
    align: str = "left",
    col_span: int = 1,
    row_span: int = 1,
    merged: bool = False,
    v_align: str = "middle",
) -> Dict[str, Any]:
    cell: Dict[str, Any] = {
        "text": text,
        "backgroundColor": bg,
        "fontFamily": font,
        "fontSizePt": size,
        "bold": bold,
        "color": color,
        "align": align,
        "vAlign": v_align,
    }
    if col_span > 1:
        cell["colSpan"] = col_span
    if row_span > 1:
        cell["rowSpan"] = row_span
    if merged:
        cell["merged"] = True
    return cell


def _make_simple_table(
    headers: List[str],
    rows: List[List[str]],
    font: str = "Microsoft JhengHei",
    col_widths: Optional[List[float]] = None,
) -> Dict[str, Any]:
    built_rows: List[List[Dict[str, Any]]] = [
        [_make_cell(h, font=font, size=10.0, bold=True, color="#0775BF", bg="#EBF5FF") for h in headers]
    ]
    for r_idx, r in enumerate(rows):
        row_bg = "#F8FAFC" if r_idx % 2 == 1 else None
        built_rows.append(
            [
                _make_cell(
                    val,
                    font=font,
                    size=9.5,
                    bold=(c_idx == 0),
                    color="#0F172A" if c_idx == 0 else "#1E293B",
                    bg=row_bg,
                    v_align="top",
                )
                for c_idx, val in enumerate(r)
            ]
        )
    tbl: Dict[str, Any] = {
        "id": _mid("tbl"),
        "type": "table",
        "headerRow": True,
        "borderColor": "#CBD5E1",
        "borderWidthPt": 1.0,
        "lineSpacing": 1.35,
        "spaceBeforePt": 4,
        "spaceAfterPt": 10,
        "rows": built_rows,
    }
    if col_widths:
        tbl["colWidths"] = col_widths
    return tbl


# ============================================================================
# Traditional Chinese Edition (Quick_Start_Manual_zh-TW.docx)
# ============================================================================

def _build_zh_tw_manual_model() -> Dict[str, Any]:
    png_bytes, nat_w, nat_h = generate_ui_overview_png_bytes("zh-TW")
    b64_png = base64.b64encode(png_bytes).decode("ascii")
    disp_w = 540
    disp_h = int(round(disp_w * (nat_h / float(nat_w))))

    f_zh = "Microsoft JhengHei"
    p = lambda txt, st="Normal", **kw: _make_para(txt, style=st, font=f_zh, **kw)

    page_setup = {
        "paperSize": "A4",
        "orientation": "portrait",
        "marginPreset": "normal",
        "marginsMm": {"top": 25.4, "bottom": 25.4, "left": 25.4, "right": 25.4},
        "columns": 1,
        "viewMode": "paged",
        "differentFirstPage": False,
        "headerText": "GoDOCXEDIT 快速入門與特色實戰手冊 | Microsoft Word 與 Google Docs 雙平台交集",
        "footerText": "GoDOCXEDIT Quick Start Manual (繁體中文版)",
        "firstPageHeaderText": "",
        "firstPageFooterText": "",
        "showPageNumbers": True,
        "pageNumberAlign": "right",
        "watermark": {
            "type": "none",
            "text": "機密 CONFIDENTIAL",
            "fontFamily": "Microsoft JhengHei",
            "fontSizePt": 54,
            "color": "#94A3B8",
            "opacity": 0.28,
            "layout": "diagonal",
            "imageDataUrl": None,
            "imageScale": 100,
        },
    }

    blocks: List[Dict[str, Any]] = [
        p("GoDOCXEDIT 快速入門與特色實戰手冊", "Title", color="#0775BF"),
        p(
            "專為初次使用者打造的全景操作指南 — 離線單一執行檔、Microsoft Word 與 Google Docs 雙平台交集零跑版文書工作站",
            "Subtitle",
            color="#475569",
        ),
        _make_callout(
            "info",
            "歡迎體驗「隨語系自動連動、邊讀邊試」的互動式活體手冊",
            "您現在看到的這份手冊本身就是標準 .docx 互動教材！點擊右上角「EN」切換介面語系時，本教學分頁會自動原地切換為英文版手冊並對齊目前閱讀章節；您也可以直接點擊下方目錄跳轉、選取文字測試「中／英雙字型分開設定」、點擊表格體驗合併儲存格（隨手試玩不會在背景覆寫原版手冊），或隨時透過「檔案 -> 開啟快速入門手冊」重新叫出乾淨手冊。",
            font=f_zh,
        ),
        {
            "id": _mid("toc"),
            "type": "toc",
            "title": "手冊章節導覽目錄（點擊條目可快速跳轉）",
            "mode": "dynamic",
        },

        # ------------------------------------------------------------------
        # 第 1 章
        # ------------------------------------------------------------------
        p("1. 為什麼選擇 GoDOCXEDIT？六大核心特色賣點", "Heading 1", color="#0775BF"),
        p(
            "在日常商務協作、法務審約與專案提案中，團隊成員常在桌面版 Microsoft Word 與雲端 Google Docs 之間來回交換 .docx 檔案。傳統編輯器因為混用了單一平台專屬字型、未同步綁定中英文字型屬性或使用了私有浮動排版，往往導致對方打開時字體跳號、表格走位、頁數暴增。GoDOCXEDIT 正是為了徹底根除這項痛點而生。"
        ),
        _make_simple_table(
            ["核心特色賣點", "解決的商務痛點", "為您帶來的實際效益"],
            [
                [
                    "1. Word 與 Google Docs 雙平台交集零跑版",
                    "跨平台傳檔時常發生中英文字型跳成新細明體、行距跑位或版面錯亂。",
                    "嚴選 15 款雙平台交集安全字型，支援「中文字型」與「英文字型」分開設定並自動切分綁定，兩邊開啟維持一致。",
                ],
                [
                    "2. 離線單一執行檔 (.exe) 免安裝高隱私",
                    "機密合約、財務報表與內部公文不便上傳雲端，或企業內網環境受限無法安裝大型軟體。",
                    "單一 GoDOCXEDIT.exe 雙擊即用、完全不連網、零雲端上傳風險，並內建萬段長文視窗虛擬化引擎，百頁文件依然流暢。",
                ],
                [
                    "3. 外部舊檔智慧正規化 ＋「非覆寫安全保護」",
                    "開啟含有特殊商業字體的舊檔時，擔心自動存檔不小心覆蓋掉客戶或同事的原始檔案。",
                    "匯入時自動映射為安全字型並記錄於「相容」面板，同時自動暫停自動存檔，直到您親自按下 Ctrl+S 前絕不覆蓋原檔。",
                ],
                [
                    "4. 高階商務排版一次到位",
                    "一般輕量編輯器無法處理直橫混排、目錄跳轉、合併儲存格或公司浮水印。",
                    "原生支援同檔多節獨立直向／橫向、雙軌目錄、跨欄跨列合併與巢狀表格、頁首公司 Logo、文字／圖片浮水印及分層批次行距。",
                ],
                [
                    "5. 七大主流格式雙向互通 ＋ 1:1 零誤差 PDF",
                    "不同部門或系統要求 .odt、.rtf、.md、.html 或列印級 PDF。",
                    "預設儲存標準 .docx，同時支援 .docx / .odt / .rtf / .html / .md / .txt 雙向讀寫，以及 Ctrl+P 1:1 零誤差匯出 PDF。",
                ],
                [
                    "6. GoEdit 家族直覺高效工作區",
                    "在多份參考文件間切換繁瑣，頻繁移動滑鼠往返頂部工具列耗時費力。",
                    "內建工作區資料夾樹、多分頁拖曳排序、MS Office 風格雙層右鍵浮動工具列、深淺色護眼主題與中／EN 介面一鍵切換。",
                ],
            ],
            font=f_zh,
            col_widths=[140, 155, 175],
        ),
        _make_runs_para(
            [
                ("實機效果示範：", f_zh, 10.5, True, "#0775BF"),
                ("這段文字的中文字元採用「微軟正黑體」，而英文與數字如 ", f_zh, 10.5, False, "#1E293B"),
                ("GoDOCXEDIT v1.0 — Q4 Revenue +28.5%", "Georgia", 11.0, True, "#0F172A"),
                (" 則獨立套用襯線字型 Georgia；在頂部工具列即可分開指定中、英文字型，輸入時自動切分且絕不跳字。", f_zh, 10.5, False, "#1E293B"),
            ]
        ),

        # ------------------------------------------------------------------
        # 第 2 章
        # ------------------------------------------------------------------
        p("2. 五分鐘認識介面五大區域（全景導覽）", "Heading 1", color="#0775BF"),
        p(
            "啟動 GoDOCXEDIT 後，整個視窗由五大清晰的功能區塊組成。您可隨時點擊左上角與右上角的側欄收合鈕，將左右面板收起以獲得最大專注寫作空間："
        ),
        {
            "id": _mid("img"),
            "type": "image",
            "dataUrl": f"data:image/png;base64,{b64_png}",
            "widthPx": disp_w,
            "heightPx": disp_h,
            "align": "center",
            "caption": "圖 2-1：GoDOCXEDIT 工作區五大功能區域配置標註圖（300 DPI 高解析度示意圖）",
        },
        _make_simple_table(
            ["區域編號與名稱", "位置說明", "主要負責任務"],
            [
                [
                    "[1] 頂部自適應雙排工具列",
                    "視窗最上方橫跨全寬",
                    "提供檔案開存匯出、復原重做、段落層級、中／英雙字型選單、行內格式、清單、插入表格／提示框／圖片／目錄／分節符號、檢視模式、紙張直橫向、浮水印、自動儲存、匯出 PDF、深淺色主題與中／EN 語言切換。",
                ],
                [
                    "[2] 左側大綱與檔案導覽欄",
                    "視窗左側（可收合）",
                    "提供「文件大綱 (Outline)」即時擷取 H1~H4 標題一鍵跳轉，以及「工作區檔案 (Files)」開啟本地資料夾直接點選切換多份文件。",
                ],
                [
                    "[3] 多分頁列與中央紙張畫布",
                    "視窗正中央核心工作區",
                    "上方 38px 分頁列支援多檔案開啟、滾輪橫向捲動與拖曳排序；下方畫布支援「模擬紙張整頁模式」與「無分頁寬幅連續模式」切換，以及右鍵雙層選單。",
                ],
                [
                    "[4] 右側四大屬性檢查面板",
                    "視窗右側（可收合）",
                    "分為「版面」、「段落」、「元件」、「相容」四個分頁，負責精細邊距、浮水印、批次字體與行距套用、儲存格合併分割及外部檔案正規化診斷。",
                ],
                [
                    "[5] 底部統計與縮放狀態列",
                    "視窗最下方橫跨全寬",
                    "即時顯示「Word ∩ Google Docs 交集相容」狀態膠囊、非覆寫保護提示、預估頁數／字詞／字元統計，以及 25% ~ 200% 畫布縮放滑桿。",
                ],
            ],
            font=f_zh,
            col_widths=[135, 110, 225],
        ),

        # ------------------------------------------------------------------
        # 第 3 章
        # ------------------------------------------------------------------
        p("3. 三分鐘五步驟快速上手實戰", "Heading 1", color="#0775BF"),
        p("第一次使用 GoDOCXEDIT 撰寫商務報告或企劃書時，建議跟著以下五個核取步驟親自操作一遍（您也可以直接在畫布中點擊勾選方框測試互動效果）："),
        p(
            "步驟 1｜建立或開啟文件：點擊左上角「檔案 -> 新增空白文件 (Ctrl+N)」，或點擊「開啟工作區資料夾」將整個專案資料夾掛載至左側檔案樹，隨時點選切換 .docx、.md、.odt 等檔案。",
            list_type="checklist",
            checked=True,
        ),
        p(
            "步驟 2｜設定標題大綱與中英雙字型：將章節標題設為「標題 1 ~ 標題 4」，左側「文件大綱」便會自動建立導覽樹；接著在頂部工具列分別選擇偏好的「中文字型（如微軟正黑體、標楷體）」與「英文字型（如 Calibri、Times New Roman）」。",
            list_type="checklist",
            checked=True,
        ),
        p(
            "步驟 3｜插入商務元件：使用頂部工具列插入「表格」、「單格底色提示框（商務資訊／注意事項／核准通過／程式碼）」、「300 DPI 自動正規化圖片」與「自動目錄」。",
            list_type="checklist",
            checked=True,
        ),
        p(
            "步驟 4｜美化版面與加上浮水印：點開右側「版面」面板確認紙張尺寸（預設 A4）、邊距、頁首頁尾與自動頁碼；若為內部機密文件，點擊頂部印章圖示套用「機密 CONFIDENTIAL」斜向浮水印或公司 Logo 圖片浮水印。",
            list_type="checklist",
            checked=False,
        ),
        p(
            "步驟 5｜原子安全存檔與 1:1 匯出 PDF：按下 Ctrl+S 儲存標準 .docx（可直接傳給使用 Word 或上傳至 Google Docs 的同事），或點擊右上角藍色「匯出 PDF (Ctrl+P)」輸出零誤差排版之正式發佈檔。",
            list_type="checklist",
            checked=False,
        ),

        # ------------------------------------------------------------------
        # 第 4 章
        # ------------------------------------------------------------------
        p("4. 頂部雙排工具列完整按鈕詳解", "Heading 1", color="#0775BF"),
        p(
            "頂部導航與工具列採用智慧雙排自適應設計：當視窗夠寬時緊湊排列，當視窗縮窄時第二排自動從最左緣整齊換行，而最右側的系統控制組永遠固定靠右，方便隨時存取。"
        ),
        p("4.1 第一群組：品牌區、檔案選單、復原重做與雙語字型設定", "Heading 2", color="#0F172A"),
        _make_simple_table(
            ["工具列控制項", "功能說明與操作技巧"],
            [
                ["[DX] GoDOCXEDIT 品牌徽章", "顯示軟體識別；雙擊視窗標題列或拖曳可調整視窗位置。"],
                ["切換左側導覽欄按鈕", "展開或收合左側「文件大綱 | 檔案」面板，爭取更寬廣的紙張視野。"],
                [
                    "「檔案 (File)」下拉選單",
                    "整合：新增空白文件 (Ctrl+N)、開啟檔案 (Ctrl+O)、開啟工作區資料夾、開啟快速入門手冊、儲存檔案 (Ctrl+S)、另存新檔 (Ctrl+Shift+S)，以及匯出為 .pdf / .odt / .rtf / .html / .md / .txt。",
                ],
                ["快速儲存按鈕 (Save)", "一鍵將目前分頁以暫存檔原子替換機制安全寫入磁碟 (Ctrl+S)。"],
                ["復原 / 重做 (Undo / Redo)", "支援多步歷史堆疊復原 (Ctrl+Z) 與重做 (Ctrl+Y)，包含全選修改與取代文字皆可復原。"],
                [
                    "段落樣式選單 (Paragraph Style)",
                    "提供「內文 (Normal)」、「文件主標題 (Title)」、「副標題 (Subtitle)」與「標題 1 ~ 標題 4 (Heading 1~4)」。設定為標題 1~4 的段落會自動納入左側大綱與動態目錄。",
                ],
                [
                    "中文字型選單 (中：...)",
                    "專門控制選取範圍或游標處的「中文字元與全形標點」字體。內建繁體中文安全字型：微軟正黑體 (Microsoft JhengHei)、新細明體 (PMingLiU)、標楷體 (DFKai-SB)。",
                ],
                [
                    "英文字型選單 (EN：...)",
                    "專門控制選取範圍或游標處的「英文字母、數字與半形符號」字體，更改時不會動到中文字體！內建 12 款跨平台西文安全字型（Calibri、Arial、Times New Roman、Georgia、Courier New 等）。",
                ],
                ["字級大小選單 (pt)", "提供 8 pt 至 72 pt 標準商務字級快選。"],
            ],
            font=f_zh,
            col_widths=[150, 320],
        ),

        p("4.2 第二群組：行內文字裝飾、色彩、對齊與清單引言", "Heading 2", color="#0F172A"),
        _make_simple_table(
            ["工具列控制項", "功能說明與操作技巧"],
            [
                ["粗體 / 斜體 / 底線 / 刪除線", "支援選取局部字詞精準套用粗體 (Ctrl+B)、斜體 (Ctrl+I)、底線 (Ctrl+U) 與刪除線，同一段落內可混搭多種不同格式。"],
                ["上標 (X²) / 下標 (X₂)", "撰寫平方單位 (m²)、商標符號、化學式 (H₂O) 或腳註編號時一鍵切換。"],
                ["文字色彩 (A) / 醒目提示底色 (H)", "精選雙平台交集高對比商務文字調色盤與螢光筆醒目提示底色，亦可一鍵清除底色。"],
                ["清除格式 (橡皮擦圖示)", "將選取區間或整段的粗斜體、底線、上下標與色彩還原為乾淨預設樣式。"],
                ["靠左 / 置中 / 靠右 / 左右對齊", "四種標準段落水平對齊方式；正式合約與長篇報告常使用「左右對齊 (Justify)」讓版心右緣整齊劃一。"],
                ["項目符號 / 編號清單 / 核取清單", "支援圓點項目清單、自動遞增編號清單，以及可點擊打勾／取消打勾的互動式待辦核取清單 (Checklist)。"],
                ["縮排引言 (Blockquote)", "為重點引述段落加上左側醒目邊線與左縮排。"],
            ],
            font=f_zh,
            col_widths=[150, 320],
        ),

        p("4.3 第三群組與右側控制區：插入元件、版面檢視、浮水印與全域設定", "Heading 2", color="#0F172A"),
        _make_simple_table(
            ["工具列控制項", "功能說明與操作技巧"],
            [
                ["插入表格 (網格選擇器)", "滑鼠移過最高可直覺拖選 8×8 網格快速建立商務表格；建立後可於右側「元件」面板繼續增減行列或合併儲存格。"],
                ["插入單格底色區塊 (Callout)", "提供「商務資訊 (藍)」、「注意事項 (橘)」、「核准通過 (綠)」與「程式碼區塊 (等寬灰)」四種醒目方塊，在 Word 與 Google Docs 皆完美呈現邊框與底色。"],
                ["插入圖片 (300 DPI 正規化)", "支援選取 .png / .jpg / .webp / .svg / .bmp / .gif（亦支援直接拖放或剪貼簿貼上圖片），系統會自動轉為高解析度 300 DPI 標準 PNG 封裝進文件中。"],
                ["商務符號與科學公式 (Ω)", "內建貨幣 (€, £, ¥)、法務智財 (©, ®, ™, §)、數學運算 (±, ≠, ≤, ≥, ∑, √, ∞)、希臘字母與常用物理／統計公式範本（如 E = mc²、x̄ ± s），點擊即插入游標處。"],
                ["自動目錄 / 水平分隔線", "一鍵插入可點擊跳轉的章節大綱目錄，或插入標準段落分隔橫線。"],
                ["插入分頁符號 / 插入分節符號", "「分頁符號」強制從下一頁開始；「分節符號 (剪刀圖示)」則建立新的一節，讓下一頁可獨立設定為橫向或直向！"],
                ["檢視模式 / 紙張尺寸 / 本節直橫向", "一鍵切換「整頁 (Pages)」與「無分頁 (Pageless)」；整頁模式下可直接切換 7 種紙張（A3/B4/A4/B5/A5/Letter/Legal）及目前所在節的「直向／橫向」。"],
                ["頁面浮水印快選 (印章圖示)", "一鍵套用「機密」、「草稿」、「內部文件」、「嚴禁複製」、「樣本」斜向文字浮水印，或選取公司 Logo 圖片作為刷淡浮水印。"],
                ["尋找與取代 (放大鏡圖示)", "開啟搜尋列 (Ctrl+F / Ctrl+H)，支援跨段落與表格統計命中數、上下筆跳轉、單筆取代與全部取代（可按 Ctrl+Z 復原）。"],
                ["右側固定控制組", "由左至右依序為：「自動儲存」開關、「匯出 PDF」主按鈕、深色／淺色護眼主題切換、「EN / 中」介面語言即時切換、右側屬性面板收合鈕。"],
            ],
            font=f_zh,
            col_widths=[150, 320],
        ),

        # ------------------------------------------------------------------
        # 第 5 章
        # ------------------------------------------------------------------
        p("5. 右側四大屬性檢查面板（Inspector）逐欄詳解", "Heading 1", color="#0775BF"),
        p(
            "右側屬性檢查面板是 GoDOCXEDIT 的排版控制中心，依任務性質精準切分為四個分頁，讓版面全域設定與單一元件微調井然有序："
        ),

        p("5.1 「版面 (Page)」面板：紙張、分節直橫向、多欄、邊距、頁首頁尾與浮水印", "Heading 2", color="#0F172A"),
        p("檢視模式與紙張規格：可切換整頁或無分頁模式，並從 A3、B4、A4（預設 210×297 mm）、B5、A5、US Letter、US Legal 七種國際標準尺寸中選擇。", list_type="bullet"),
        p("本節方向與分節管理：即時顯示游標所在節次（如「第 1/2 節」），可單獨將該節改為橫向以容納超寬財務報表，或點擊「將方向套用至整份文件」一鍵統一所有節。", list_type="bullet"),
        p("多欄排版：支援單欄、雙欄、三欄切換，適合製作雙欄合約條款、期刊通訊或活動摺頁。", list_type="bullet"),
        p("紙張邊距設定 (mm)：內建「標準 (25.4mm)」、「窄 (12.7mm)」、「寬 (50.8mm)」三組快選膠囊，並支援上下左右 5mm ~ 75mm 獨立數值微調。", list_type="bullet"),
        p("頁首、頁尾與頁碼控制：支援勾選「首頁不同（封面頁不顯示內頁頁首頁尾）」、「於頁尾顯示自動頁碼」及頁碼靠左／置中／靠右對齊；您也可以直接在紙張畫布頂端與底端輸入頁首頁尾文字或更換頁首公司 Logo。", list_type="bullet"),
        p("頁面浮水印詳細設定：文字浮水印支援自訂字句、15 款安全字型、36~90 pt 四種尺寸、斜向 (-45°) 與水平 (0°) 角度、6 色商務色票及 10%~80% 不透明度滑桿；圖片浮水印支援 50%~200% 縮放與刷淡不透明度微調。", list_type="bullet"),

        p("5.2 「段落 (Para)」面板：中英分開改字體、依層級批次套用與行高段距", "Heading 2", color="#0F172A"),
        p(
            "這是整理長篇文件版面最省時的神器！預設情況下調整字體、行高或段距僅會改變「目前選取的單一區塊」，不會誤傷其他段落；若想一次統一整份報告的視覺規範，面板內提供兩組強大的批次套用按鈕："
        ),
        _make_simple_table(
            ["段落面板功能區塊", "操作項目與批次套用技巧"],
            [
                [
                    "字體與字級（中英分開設定）",
                    "可分別指定中文字型、英文字型與字級。點擊「套用字體與字級至所有同層級區塊」（例如一次把全文件所有 Heading 1 改為微軟正黑體 + Arial 16pt），或點擊「套用中英文字型至全文件所有文字 (保留各層級字級)」，瞬間統一全文中英字體卻不破壞標題與內文原本的大小比例！",
                ],
                [
                    "行高倍數與段前／段後間距",
                    "內建 1.0x、1.15x、1.25x、1.5x、1.75x、2.0x 六組常用行高快選膠囊，亦支援 1.00 ~ 3.00 自訂倍數與段前／段後間距 (0 ~ 72 pt)。同樣提供「套用間距至同層級所有區塊」與「套用間距至整份文件」按鈕，連表格儲存格與提示框的行距也能分類批次管理。",
                ],
                [
                    "段落縮排控制",
                    "支援調整「左縮排 (pt)」與中文公文報告常用的「首行縮排 (pt)」（例如設定首行縮排 22 pt 達成段首空兩格效果）。",
                ],
            ],
            font=f_zh,
            col_widths=[150, 320],
        ),

        p("5.3 「元件 (Element)」面板：複雜表格合併、雙軌目錄、提示框與圖片", "Heading 2", color="#0F172A"),
        p("當您在畫布中點選「表格」、「目錄」、「單格提示框」或「圖片」時，「元件」面板會自動切換為對應的專屬控制器："),
        p("表格與儲存格進階編輯：支援在上方／下方插入列、在左側／右側插入欄、刪除列／欄、切換標題列強調、調整框線粗細與顏色；點選任一儲存格後，可使用「向右合併」、「向下合併」、「取消合併儲存格 (還原分割)」、垂直對齊（靠上／垂直置中／靠下）與 7 款商務儲存格底色。", list_type="bullet"),
        p("雙軌目錄模式切換：匯入含有原生目錄的外部 Word 檔案時，預設採用「保留原始頁碼目錄」模式（忠實呈現原檔章節與頁碼並支援點擊跳轉）；您也可隨時切換為「動態同步標題大綱 (H1~H4)」模式，讓目錄隨文件標題增刪自動即時更新。", list_type="bullet"),
        p("單格底色區塊與圖片尺寸：可隨時將提示框在「商務資訊／注意事項／核准通過／程式碼」四種樣式間自由切換；點選圖片時可輸入精確顯示寬度（80 ~ 720 px，自動等比例鎖定高度）並切換靠左、置中或靠右對齊。", list_type="bullet"),

        p("5.4 「相容 (Compat)」面板：雙平台交集巡檢與正規化診斷", "Heading 2", color="#0F172A"),
        p(
            "顯示目前文件是否處於「Word ∩ Google Docs 雙向交集相容防護」狀態。若開啟的外部檔案曾包含非白名單字型或單一平台專屬效果，面板下方會逐條列出轉換明細（例如將某套外部字體自動映射為微軟正黑體或 Calibri），並可隨時點擊「執行全文件相容性巡檢與一鍵正規化」確保萬無一失。"
        ),

        # ------------------------------------------------------------------
        # 第 6 章（含使用者指定之 MS-Word 複雜履歷表格限制說明）
        # ------------------------------------------------------------------
        p("6. 獨家進階流程與「雙平台交集相容性邊界提醒」", "Heading 1", color="#0775BF"),
        p("6.1 外部檔案「非覆寫安全保護」標準作業流程", "Heading 2", color="#0F172A"),
        p(
            "當您開啟同事或客戶傳來的外部 .docx 檔案，且檔案內含有非雙平台交集的安全字型或特殊屬性時，GoDOCXEDIT 會啟動貼心的雙重防護機制："
        ),
        p("自動映射並標記未儲存星號 (*)：系統在記憶體中自動將不相容字型轉換為最接近的安全字型，使畫面正常呈現，並在分頁標題旁顯示星號 (*)。", list_type="ordered"),
        p("自動暫停背景「自動儲存」：即使您勾選了右上角的「自動儲存」，系統在底部狀態列與右側「相容」面板皆會顯示「非覆寫保護中 (按 Ctrl+S 儲存)」，絕不會在背景偷偷改寫您的原始檔案。", list_type="ordered"),
        p("確認無誤後由您決定存檔方式：若您只想檢視或保留原檔，請使用「檔案 -> 另存新檔 (Ctrl+Shift+S)」存成新檔名；若您確認要將檔案升級為雙平台交集相容格式，只需手動按一次 Ctrl+S，即可解除鎖定並以安全原子寫入更新檔案。", list_type="ordered"),

        p("6.2 重要相容性邊界說明：關於 MS-Word 複雜自訂表格（如傳統中文履歷表）", "Heading 2", color="#B45309"),
        p(
            "GoDOCXEDIT 的核心使命是鎖定「Microsoft Word 與 Google Docs 的雙平台交集」。為了確保每一份儲存出去的文件在雲端 Google Docs 與桌面版 Word 都能一致呈現，本軟體僅納入兩大平台皆穩定支援的標準表格網格結構（包含標準欄寬、列高、跨欄合併、跨列合併與子表格）。"
        ),
        _make_callout(
            "warning",
            "重要限制提醒：MS-Word 專屬複雜自訂表格（如中文履歷常用格式）",
            "受限於 Microsoft Word 擁有較多單一平台專屬的自訂格式與特殊排版機制，對於 MS-Word 內的複雜自訂表格——例如傳統中文履歷表常見的多層錯位手繪格線、上下列不對齊之非規則欄位分割、分散對齊儲存格、斜線表頭或浮動文字方塊嵌套表格——在 GoDOCXEDIT 中開啟時，可能會出現無法完全正常開啟、欄位寬度偏移或特殊格線簡化的狀況。\n\n實務建議：\n1. 若您開啟此類複雜中文履歷檔發現版面差異，請放心——「非覆寫安全保護」會自動暫停存檔，直接關閉分頁即可保持原檔毫髮無傷。\n2. 高度依賴 MS-Word 私有排版特性的傳統複雜履歷表，建議維持於原生 Microsoft Word 中編輯；若您需要製作能在 Word 與 Google Docs 雙平台無縫傳閱、轉發不跑版的現代商務履歷或表單，則非常推薦直接在 GoDOCXEDIT 內使用標準合併表格建立！",
            font=f_zh,
        ),

        # ------------------------------------------------------------------
        # 第 7 章
        # ------------------------------------------------------------------
        p("7. 雙層右鍵選單、多分頁管理與常用快捷鍵速查表", "Heading 1", color="#0775BF"),
        p(
            "除了頂部工具列與右側面板外，熟練運用以下三項效率設計能讓您的文書處理速度翻倍：(1) 在紙張畫布任意段落按滑鼠右鍵，立即浮現「上層迷你格式列 ＋ 下層剪貼插入選單」；(2) 工作區分頁列支援滑鼠滾輪橫向捲動與直接按住分頁左右拖曳排序；(3) 在畫布內按一次 Ctrl+A 即可啟動「全文件全選」，一次更改整份文件的中英文字型、字級或複製全文。"
        ),
        _make_simple_table(
            ["快捷鍵組合", "對應功能說明", "適用範圍與貼心細節"],
            [
                ["Ctrl + N", "新增空白商務文件 (.docx)", "立即在分頁列建立全新預設相容文件"],
                ["Ctrl + O", "開啟本地檔案對話框", "支援 .docx / .odt / .rtf / .html / .htm / .txt / .md"],
                ["Ctrl + S", "快速原子儲存檔案", "首次儲存外部正規化檔案時將同步解除非覆寫鎖定"],
                ["Ctrl + Shift + S", "另存新檔對話框", "可另存為新檔名或轉換其他支援格式"],
                ["Ctrl + P", "1:1 預覽列印 / 匯出 PDF", "自動依各節直向或橫向紙張設定零誤差列印版面"],
                ["Ctrl + W", "關閉目前文件分頁", "關閉全部分頁後會顯示空白工作區快速導引卡"],
                ["Ctrl + Tab / Ctrl + Shift + Tab", "切換下一個 / 上一個文件分頁", "多份合約或報告交叉比對時免動滑鼠"],
                ["Ctrl + A", "全選整份文件所有內容", "支援全選後直接更改中英字型、字級、粗斜體、對齊或複製清空"],
                ["Ctrl + Z / Ctrl + Y", "復原上一步 / 重做下一步", "涵蓋文字編輯、批次套用、表格合併與全部取代"],
                ["Ctrl + F / Ctrl + H", "尋找文字 / 尋找與取代", "具備特殊符號防呆轉義與跨區塊命中數量統計"],
                ["Ctrl + B / Ctrl + I / Ctrl + U", "切換粗體 / 斜體 / 底線", "支援選取局部字元區間精準套用"],
                ["Ctrl + 滑鼠滾輪", "無段縮放中央紙張畫布 (25% ~ 200%)", "僅縮放紙張視野，頂部工具列與側欄字體保持清晰不變形"],
            ],
            font=f_zh,
            col_widths=[145, 150, 175],
        ),

        # ------------------------------------------------------------------
        # 第 8 章
        # ------------------------------------------------------------------
        p("8. 新手常見問答（FAQ）", "Heading 1", color="#0775BF"),
        p("Q1：為什麼字型選單裡只有 15 款字型，沒有我電腦裡額外安裝的特殊商業字體？", "Heading 3", color="#0F172A"),
        p(
            "答：這是 GoDOCXEDIT 核心的「雙平台交集」防呆設計。若使用了某台電腦獨有的商業字型或雲端 Google Docs 不支援的字型，一旦傳給客戶或在雲端開啟就會發生字體替換與斷行跑版。嚴選這 15 款安全字型（含微軟正黑體、新細明體、標楷體與 12 款主流西文字型）並自動同步綁定中西文屬性，才能確保跨平台穩定不跑版。"
        ),
        p("Q2：為什麼我打開一份舊的 Word 檔案時，右上角有勾選「自動儲存」，卻顯示「非覆寫保護中」？", "Heading 3", color="#0F172A"),
        p(
            "答：因為該份舊檔含有非白名單字型或單一平台專屬效果，系統在開啟時已為您自動正規化。為了避免您在只是「打開瀏覽」的情況下意外覆蓋原始檔案，系統會自動暫停自動存檔，直到您確認內容無誤並親自按下一次 Ctrl+S 後才會寫入。"
        ),
        p("Q3：為什麼部分從網路下載的 MS-Word 中文履歷表範本，打開後表格格線看起來跟 Word 裡不太一樣？", "Heading 3", color="#0F172A"),
        p(
            "答：受限於 MS-Word 擁有許多獨有的自訂表格屬性（例如手繪錯位格線、上下列不對齊之微調欄寬、斜線儲存格或文字方塊嵌套），這類複雜中文履歷格式超出了 Google Docs 與雙平台交集可支援的範圍，因此開啟時可能無法完全正常還原。建議該類專屬履歷維持使用 MS-Word 開啟，或於 GoDOCXEDIT 以標準合併表格重新建立跨平台通用的履歷表。"
        ),
        p("Q4：我想在一份直向 A4 企劃書的中間，單獨插入一頁「橫向」的大表格，該怎麼做？", "Heading 3", color="#0F172A"),
        p(
            "答：將游標停在要換頁的段落，點擊頂部工具列的「剪刀圖示（插入分節符號：下一頁）」，接著將游標點進新產生頁面的段落，再按一下頂部工具列的「直向／橫向」按鈕將該節改為「橫向」即可！若後面還要恢復直向，只需再插入一個分節符號並設回直向（請直接翻到下一頁觀看實機橫向頁面示範）。"
        ),
        p("Q5：不小心把這份快速入門手冊關掉了，或是改亂了想看原版怎麼辦？", "Heading 3", color="#0F172A"),
        p(
            "答：隨時點擊左上角「檔案 -> 開啟快速入門手冊 (.docx)」，或是在關閉所有分頁後的空白工作區畫面點擊「開啟快速入門手冊」按鈕，即可立即開啟（若磁碟上的手冊檔案曾被刪除，系統也會自動為您重新生成全新手冊）。"
        ),

        # ------------------------------------------------------------------
        # 附錄活體示範：分節符號 -> 橫向 A4 頁面 + 跨欄跨列合併寬表
        # ------------------------------------------------------------------
        {
            "id": _mid("sec"),
            "type": "section_break",
            "nextOrientation": "landscape",
        },
        p("9. 附錄活體示範頁：同檔獨立「橫向頁面」與複雜合併表格實戰", "Heading 1", color="#0775BF"),
        p(
            "您現在看到的這一頁，正是透過「分節符號（下一頁）」在同一份 .docx 文件中獨立切換為「橫向 (Landscape)」的真實效果！下方表格同時展示了「跨欄水平合併」與「跨列垂直合併」儲存格能力——您可以直接點擊任一儲存格，並打開右側「元件」面板親手體驗合併與分割操作："
        ),
        {
            "id": _mid("tbl"),
            "type": "table",
            "headerRow": True,
            "borderColor": "#94A3B8",
            "borderWidthPt": 1.0,
            "lineSpacing": 1.35,
            "spaceBeforePt": 6,
            "spaceAfterPt": 10,
            "colWidths": [110, 140, 170, 150, 130],
            "rows": [
                [
                    _make_cell("產品家族模組", font=f_zh, size=10.0, bold=True, color="#0775BF", bg="#EBF5FF", row_span=2),
                    _make_cell("雙平台交集核心規格與支援能力矩陣（跨 3 欄水平合併表頭示範）", font=f_zh, size=10.0, bold=True, color="#0775BF", bg="#EBF5FF", align="center", col_span=3),
                    _make_cell("離線執行狀態", font=f_zh, size=10.0, bold=True, color="#0775BF", bg="#EBF5FF", align="center", row_span=2),
                ],
                [
                    _make_cell("", font=f_zh, merged=True),
                    _make_cell("預設與互通格式", font=f_zh, size=9.5, bold=True, color="#0F172A", bg="#F0F7FF"),
                    _make_cell("排版與字型防呆機制", font=f_zh, size=9.5, bold=True, color="#0F172A", bg="#F0F7FF"),
                    _make_cell("商務應用定位", font=f_zh, size=9.5, bold=True, color="#0F172A", bg="#F0F7FF"),
                    _make_cell("", font=f_zh, merged=True),
                ],
                [
                    _make_cell("GoDOCXEDIT\n[DX] 醒目藍", font=f_zh, size=9.5, bold=True, color="#0775BF", bg="#F8FAFC", row_span=2),
                    _make_cell(".docx (預設) + .pdf / .odt / .rtf / .html / .md / .txt", font=f_zh, size=9.5),
                    _make_cell("15 款安全字型、中英雙字型自動切分、非覆寫保護", font=f_zh, size=9.5),
                    _make_cell("正式商務合約、跨國企劃報告、技術規格書", font=f_zh, size=9.5),
                    _make_cell("離線單檔 (.exe)", font=f_zh, size=9.5, bold=True, color="#059669", align="center", row_span=2),
                ],
                [
                    _make_cell("", font=f_zh, merged=True),
                    _make_cell("多節直橫混排 + 頁首 VML 浮水印 + 雙軌自動目錄", font=f_zh, size=9.5, bg="#F8FAFC"),
                    _make_cell("依標題層級批次套用字體／行高倍數與 300 DPI 圖檔正規化", font=f_zh, size=9.5, bg="#F8FAFC"),
                    _make_cell("法務審閱、企業內網機密公文與長篇手冊編印", font=f_zh, size=9.5, bg="#F8FAFC"),
                    _make_cell("", font=f_zh, merged=True),
                ],
            ],
        },
        _make_callout(
            "success",
            "恭喜完成快速入門導覽！現在就開始打造零跑版商務文件",
            "您可以隨時按下 Ctrl+N 建立第一份屬於您的雙平台交集 .docx 文件。無論收件人使用 Windows / Mac 版 Microsoft Word，或是直接在瀏覽器打開 Google Docs 協作編輯，您的精心排版都將完美如初呈現。",
            font=f_zh,
        ),
        _make_callout(
            "code",
            "15 款雙平台交集安全字型速查清單 (15 Safe Fonts Quick Reference)",
            "繁體中文 (CJK 3)  : Microsoft JhengHei (微軟正黑體), PMingLiU (新細明體), DFKai-SB (標楷體)\n西文無襯線 (Sans 7): Calibri, Arial, Arial Black, Verdana, Tahoma, Trebuchet MS, Impact\n西文襯線 (Serif 4) : Times New Roman, Georgia, Cambria, Garamond\n西文等寬 (Mono 1)  : Courier New",
            font="Courier New",
        ),
    ]

    return {
        "id": _mid("doc"),
        "title": MANUAL_FILENAME_ZH,
        "pageSetup": page_setup,
        "blocks": blocks,
        "notices": [],
        "wasNormalizedOnImport": False,
    }


# ============================================================================
# English Edition (Quick_Start_Manual_en.docx)
# ============================================================================

def _build_en_manual_model() -> Dict[str, Any]:
    png_bytes, nat_w, nat_h = generate_ui_overview_png_bytes("en")
    b64_png = base64.b64encode(png_bytes).decode("ascii")
    disp_w = 540
    disp_h = int(round(disp_w * (nat_h / float(nat_w))))

    f_en = "Calibri"
    p = lambda txt, st="Normal", **kw: _make_para(txt, style=st, font=f_en, **kw)

    page_setup = {
        "paperSize": "A4",
        "orientation": "portrait",
        "marginPreset": "normal",
        "marginsMm": {"top": 25.4, "bottom": 25.4, "left": 25.4, "right": 25.4},
        "columns": 1,
        "viewMode": "paged",
        "differentFirstPage": False,
        "headerText": "GoDOCXEDIT Quick Start & Feature Manual | Microsoft Word & Google Docs Intersection",
        "footerText": "GoDOCXEDIT Official Quick Start Manual (English Edition)",
        "firstPageHeaderText": "",
        "firstPageFooterText": "",
        "showPageNumbers": True,
        "pageNumberAlign": "right",
        "watermark": {
            "type": "none",
            "text": "CONFIDENTIAL",
            "fontFamily": "Calibri",
            "fontSizePt": 54,
            "color": "#94A3B8",
            "opacity": 0.28,
            "layout": "diagonal",
            "imageDataUrl": None,
            "imageScale": 100,
        },
    }

    blocks: List[Dict[str, Any]] = [
        p("GoDOCXEDIT Quick Start & Feature Manual", "Title", color="#0775BF"),
        p(
            "Complete First-Time User Guide — Offline Single-Executable Word Processor Built on the Mutual Intersection of Microsoft Word and Google Docs",
            "Subtitle",
            color="#475569",
        ),
        _make_callout(
            "info",
            "Welcome to a Language-Synced, Live Interactive .docx Manual",
            "This manual is a live interactive .docx tutorial! Clicking the top-right language toggle ('中') automatically swaps this tab in place to the Traditional Chinese edition while keeping your current chapter position. Feel free to click TOC entries to jump, test separate CJK & English fonts, or merge table cells (casual edits never overwrite the master manual in the background), and reopen a clean copy anytime via File -> Open Quick Start Manual.",
            font=f_en,
        ),
        {
            "id": _mid("toc"),
            "type": "toc",
            "title": "Table of Contents (Click Any Entry to Jump)",
            "mode": "dynamic",
        },

        # ------------------------------------------------------------------
        # Chapter 1
        # ------------------------------------------------------------------
        p("1. Why Choose GoDOCXEDIT? Six Signature Selling Points", "Heading 1", color="#0775BF"),
        p(
            "In modern business workflows, legal reviews, and cross-company proposals, a single .docx file frequently travels back and forth between desktop Microsoft Word and cloud-based Google Docs. Whenever a document relies on single-vendor fonts, unbound East Asian / Latin font slots, or proprietary floating layouts, opening it on the other platform triggers font substitution, broken tables, and unexpected page shifts. GoDOCXEDIT solves this problem at the root."
        ),
        _make_simple_table(
            ["Signature Selling Point", "Business Pain Point Solved", "Practical Value for You"],
            [
                [
                    "1. Word & Google Docs Intersection Compatibility",
                    "Documents break layout, shift pagination, or substitute fonts when shared between Word and Google Docs.",
                    "Curates 15 cross-platform Safe Fonts with independent Chinese (CJK) and English (ASCII) font selectors that bind cleanly so layouts stay consistent.",
                ],
                [
                    "2. Offline Single Executable (.exe) & Zero Cloud Risk",
                    "Sensitive contracts, financial reports, and internal memos cannot be uploaded to cloud editors or installed on locked-down PCs.",
                    "Portable GoDOCXEDIT.exe runs completely offline with zero telemetry, zero installation, and smooth Viewport Page Virtualization even on multi-thousand-paragraph files.",
                ],
                [
                    "3. Smart Font Normalization + Non-Overwrite Protection",
                    "Opening legacy documents with custom fonts risks accidentally overwriting a client's original file via background auto-save.",
                    "Automatically maps unsupported fonts to safe equivalents, logs every change in the Compat tab, and pauses auto-save until you explicitly press Ctrl+S.",
                ],
                [
                    "4. Rich Business Layout & Complex Document Engine",
                    "Lightweight editors lack mixed portrait/landscape pages, merged tables, watermarks, or batch style spacing.",
                    "Supports per-section Portrait/Landscape breaks, Dual-Track TOC, horizontal/vertical cell merging & nested sub-tables, header logos, text/image watermarks, and batch style formatting.",
                ],
                [
                    "5. 7-Format Bidirectional I/O + 1:1 Zero-Drift PDF",
                    "Teams and portals often require .odt, .rtf, .html, .md, .txt, or print-exact PDF deliverables.",
                    "Saves standard .docx by default while importing/exporting .docx, .odt, .rtf, .html, .md, and .txt, plus 1:1 print/PDF export (Ctrl+P).",
                ],
                [
                    "6. High-Efficiency GoEdit Family Workspace",
                    "Switching across reference files and reaching up to the toolbar repeatedly slows down daily writing.",
                    "Includes a local workspace folder tree, draggable multi-document tabs, MS Office dual-layer right-click mini toolbar, Light/Dark themes, and instant EN/ZH UI toggle.",
                ],
            ],
            font=f_en,
            col_widths=[140, 155, 175],
        ),
        _make_runs_para(
            [
                ("Live Dual-Script Demo: ", f_en, 10.5, True, "#0775BF"),
                ("English and numeric runs such as ", f_en, 10.5, False, "#1E293B"),
                ("GoDOCXEDIT v1.0 — FY2026 Forecast +28.5% ", "Georgia", 11.0, True, "#0F172A"),
                ("can use Georgia while Traditional Chinese text such as ", f_en, 10.5, False, "#1E293B"),
                ("「跨平台雙向交集零跑版」", "Microsoft JhengHei", 10.5, True, "#0775BF"),
                (" independently uses Microsoft JhengHei without ever colliding.", f_en, 10.5, False, "#1E293B"),
            ]
        ),

        # ------------------------------------------------------------------
        # Chapter 2
        # ------------------------------------------------------------------
        p("2. Five-Minute Workspace Tour: The Five Core Zones", "Heading 1", color="#0775BF"),
        p(
            "When you launch GoDOCXEDIT, the interface is organized into five clean functional zones. You can collapse either the left sidebar or the right inspector panel at any time to maximize your writing canvas:"
        ),
        {
            "id": _mid("img"),
            "type": "image",
            "dataUrl": f"data:image/png;base64,{b64_png}",
            "widthPx": disp_w,
            "heightPx": disp_h,
            "align": "center",
            "caption": "Figure 2-1: GoDOCXEDIT Five-Zone Workspace Architecture Diagram (300 DPI High-Resolution Guide)",
        },
        _make_simple_table(
            ["Workspace Zone", "Screen Location", "Core Responsibilities"],
            [
                [
                    "[1] Top Adaptive Two-Row Toolbar",
                    "Full width across the top",
                    "Provides File menu & export commands, Undo/Redo, paragraph styles, separate CJK & English font menus, inline formatting, lists, Table/Callout/Image/TOC/Section insertion, Paged/Pageless toggle, paper sizes, watermarks, Auto-Save, Export PDF, Theme, and EN/ZH toggle.",
                ],
                [
                    "[2] Left Navigation Sidebar",
                    "Left edge (collapsible)",
                    "Features two 38px-aligned tabs: Outline (live H1-H4 heading tree with one-click jump) and Files (local workspace folder tree supporting all 7 document formats).",
                ],
                [
                    "[3] Multi-Tab Bar & Central Canvas",
                    "Center main stage",
                    "38px TabBar supports multiple open documents, mouse-wheel scrolling, and drag reordering; below it sits the Paged Print Layout (with ruler & crop marks) or Pageless Continuous canvas.",
                ],
                [
                    "[4] Right 4-Tab Inspector Panel",
                    "Right edge (collapsible)",
                    "Divided into Page, Para, Element, and Compat tabs for fine-grained margins, watermarks, batch font/spacing application, table cell merging, and import diagnostics.",
                ],
                [
                    "[5] Bottom Status & Zoom Bar",
                    "Full width along the bottom",
                    "Displays the Word & Google Docs Intersection Verified pill, Non-Overwrite Protection badge, live page/word/character counts, and the 25% - 200% canvas zoom controller.",
                ],
            ],
            font=f_en,
            col_widths=[135, 110, 225],
        ),

        # ------------------------------------------------------------------
        # Chapter 3
        # ------------------------------------------------------------------
        p("3. Three-Minute, Five-Step Quick Start Walkthrough", "Heading 1", color="#0775BF"),
        p("Follow these five interactive checklist steps to create your first cross-platform business document (you can click the checkboxes directly on the canvas to test them):"),
        p(
            "Step 1 | Create or Open a Document: Click File -> New Document (Ctrl+N), or click Open Workspace Folder to mount a project directory in the left Files tree for one-click switching across .docx, .md, and .odt files.",
            list_type="checklist",
            checked=True,
        ),
        p(
            "Step 2 | Set Heading Hierarchy & Dual Fonts: Assign Heading 1 through Heading 4 to section titles to populate the live Outline tree; choose your preferred English font (e.g., Calibri, Georgia) and CJK font independently on the top toolbar.",
            list_type="checklist",
            checked=True,
        ),
        p(
            "Step 3 | Insert Rich Business Elements: Add structured Tables, Shaded Callout Boxes (Business Info, Warning, Success, or Code Block), auto-normalized 300 DPI Images, and a Dynamic Table of Contents.",
            list_type="checklist",
            checked=True,
        ),
        p(
            "Step 4 | Configure Page Setup & Watermarks: Open the right Page tab to select paper size (A4, Letter, etc.), margins, headers/footers, and page numbers; click the Stamp icon on the toolbar to apply a CONFIDENTIAL text watermark or company logo watermark.",
            list_type="checklist",
            checked=False,
        ),
        p(
            "Step 5 | Save Atomically & Export 1:1 PDF: Press Ctrl+S to write a clean .docx ready for both Microsoft Word and Google Docs, or click Export PDF (Ctrl+P) on the top-right for zero-drift PDF output.",
            list_type="checklist",
            checked=False,
        ),

        # ------------------------------------------------------------------
        # Chapter 4
        # ------------------------------------------------------------------
        p("4. Complete Top Two-Row Toolbar Button Reference", "Heading 1", color="#0775BF"),
        p(
            "The top toolbar uses an adaptive two-row flex layout: logical command groups stay together cleanly when resizing the window, while global controls remain anchored to the far right."
        ),
        p("4.1 Group 1: Brand Badge, File Menu, History & Dual-Script Typography", "Heading 2", color="#0F172A"),
        _make_simple_table(
            ["Toolbar Control", "Detailed Function & Practical Usage"],
            [
                ["[DX] GoDOCXEDIT Brand Badge", "Identifies the GoDOCXEDIT desktop suite with Antigravity Highlight Blue styling."],
                ["Toggle Left Sidebar (PanelLeft)", "Shows or hides the left Outline | Files navigation drawer to widen the central canvas."],
                [
                    "File Dropdown Menu",
                    "Contains New Document (Ctrl+N), Open File (Ctrl+O), Open Workspace Folder, Open Quick Start Manual, Save (Ctrl+S), Save As (Ctrl+Shift+S), and cross-platform Export to .pdf, .odt, .rtf, .html, .md, and .txt.",
                ],
                ["Quick Save Button", "Immediately writes the active document to disk using crash-safe atomic replacement (Ctrl+S)."],
                ["Undo / Redo Buttons", "Multi-step history stack supporting Ctrl+Z and Ctrl+Y across text edits, batch formatting, and Find/Replace."],
                [
                    "Paragraph Style Selector",
                    "Switches paragraphs among Normal Text, Document Title, Subtitle, and Heading 1 to Heading 4. Headings 1-4 automatically sync with the Outline sidebar and Dynamic TOC.",
                ],
                [
                    "Chinese / CJK Font Selector",
                    "Applies exclusively to Chinese/CJK characters and full-width punctuation (Microsoft JhengHei, PMingLiU, DFKai-SB) without altering English text.",
                ],
                [
                    "English / ASCII Font Selector",
                    "Applies exclusively to English letters, numbers, and ASCII symbols across 12 cross-platform Western fonts (Calibri, Arial, Times New Roman, Georgia, Cambria, Garamond, Courier New, etc.).",
                ],
                ["Font Size Selector (pt)", "Standard business point sizes from 8 pt up to 72 pt."],
            ],
            font=f_en,
            col_widths=[150, 320],
        ),

        p("4.2 Group 2: Inline Styles, Swatches, Alignment & Lists", "Heading 2", color="#0F172A"),
        _make_simple_table(
            ["Toolbar Control", "Detailed Function & Practical Usage"],
            [
                ["Bold / Italic / Underline / Strike", "Apply inline character formatting to any highlighted text range (Ctrl+B, Ctrl+I, Ctrl+U) with full multi-run preservation."],
                ["Superscript (X²) / Subscript (X₂)", "Format mathematical powers, footnote markers, chemical formulas (H₂O), and specification indices."],
                ["Text Color (A) / Highlight (H)", "Curated high-contrast text color swatches and cross-platform background shading highlights (plus one-click clear highlight)."],
                ["Clear Formatting (Eraser)", "Strips bold, italic, underline, strike, script, color, and highlight overrides back to clean defaults."],
                ["Left / Center / Right / Justify", "Four standard paragraph alignments; Justify delivers crisp left and right edges for formal contracts and reports."],
                ["Bullet / Ordered / Checklist", "Toggle bulleted lists, numbered lists, or interactive clickable Checklists."],
                ["Blockquote", "Formats callout quotations with a clean left accent border and indentation."],
            ],
            font=f_en,
            col_widths=[150, 320],
        ),

        p("4.3 Group 3 & Right Controls: Rich Insertions, Layout, Watermarks & Global Toggles", "Heading 2", color="#0F172A"),
        _make_simple_table(
            ["Toolbar Control", "Detailed Function & Practical Usage"],
            [
                ["Insert Table (8x8 Grid Picker)", "Hover to pick up to 8x8 rows and columns instantaneously; expand or merge cells anytime via the Element tab."],
                ["Insert Shaded Callout / Code Box", "Choose Business Info (Blue), Warning (Amber), Success (Green), or Code Block (Monospace Slate) — serialized as cross-platform compatible bordered boxes."],
                ["Insert Image (300 DPI PNG)", "Import .png, .jpg, .webp, .svg, .bmp, or .gif (or drag-and-drop / paste); images automatically normalize to crisp 300 DPI PNG."],
                ["Symbols & Scientific Formulas (Ω)", "Quick-insert palette for Currency (€, £, ¥), Legal (©, ®, ™, §), Math (±, ≠, ≤, ≥, ∑, √, ∞), Greek letters, and scientific formulas."],
                ["Insert TOC / Horizontal Rule", "Insert a clickable Table of Contents block or a clean section divider line."],
                ["Page Break / Section Break", "Page Break starts a new page; Section Break (Scissors icon) creates an independent section so the next page can switch between Portrait and Landscape!"],
                ["View Mode / Paper / Section Orient", "Switch between Pages and Pageless; pick from 7 paper sizes (A3, B4, A4, B5, A5, Letter, Legal) and toggle the current section between Port and Land."],
                ["Watermark Quick Menu (Stamp)", "One-click presets (CONFIDENTIAL, DRAFT, INTERNAL, DO NOT COPY, SAMPLE), custom logo image watermark picker, or open detailed watermark settings."],
                ["Find & Replace (Search Icon)", "Opens the Find & Replace bar (Ctrl+F / Ctrl+H) with regex-safe literal matching, match counter badge, next/prev jump, and undoable Replace All."],
                ["Right-Anchored Global Controls", "Left-to-right: Auto-Save checkbox, Export PDF primary button, Light/Dark Theme toggle, ZH/EN UI language switch, and Right Inspector toggle."],
            ],
            font=f_en,
            col_widths=[150, 320],
        ),

        # ------------------------------------------------------------------
        # Chapter 5
        # ------------------------------------------------------------------
        p("5. Right Four-Tab Inspector Panel: Field-by-Field Reference", "Heading 1", color="#0775BF"),
        p(
            "The right Inspector Panel serves as your precision layout command center, organized into four dedicated tabs:"
        ),

        p("5.1 Page Tab: Paper Geometry, Multi-Section Orientation, Columns, Margins & Watermarks", "Heading 2", color="#0F172A"),
        p("View Mode & Paper Size: Switch between Paged Print Layout and Pageless Continuous mode, and choose among A3, B4, A4 (default 210x297 mm), B5, A5, US Letter, and US Legal.", list_type="bullet"),
        p("Section Orientation & Breaks: Displays which section your cursor is in (e.g., Sec 1/2 Orient), allowing mixed Portrait and Landscape pages within the same file, plus a button to unify orientation across all sections.", list_type="bullet"),
        p("Columns & Page Margins (mm): Select 1, 2, or 3 columns; choose Normal (25.4mm), Narrow (12.7mm), or Wide (50.8mm) margin chips, or enter custom Top/Bottom/Left/Right values (5-75 mm).", list_type="bullet"),
        p("Header, Footer & Page Numbers: Enable Different First Page (for clean cover pages), toggle automatic footer page numbers, and set Left/Center/Right page number alignment. Edit header/footer text or company logo directly on the paper sheet.", list_type="bullet"),
        p("Page Watermark Suite: Choose None, Text, or Image watermark. Text mode provides quick presets, custom text input, all 15 Safe Fonts, 36-90 pt sizes, Diagonal (-45°) or Horizontal (0°) layout, 6 color swatches, and a 10%-80% washout opacity slider; Image mode supports 50%-200% scaling and washout opacity.", list_type="bullet"),

        p("5.2 Para Tab: Separate CJK/Latin Fonts, Layer Batch Actions & Line Spacing", "Heading 2", color="#0F172A"),
        p(
            "By default, adjustments in the Para tab affect only your currently selected block so you never accidentally alter unrelated text. When you want document-wide consistency, use its batch scope buttons:"
        ),
        _make_simple_table(
            ["Para Tab Control Group", "Capabilities & Time-Saving Batch Workflows"],
            [
                [
                    "Separate CJK & English Fonts + Size",
                    "Pick CJK font, English (ASCII) font, and point size independently. Click 'Apply Font & Size to All [Layer]' to update every Heading 1 or every Table Cell at once, or click 'Apply CJK & Latin Fonts to Entire Doc (Keep Sizes)' to unify typography across the whole file while preserving heading/body size hierarchy.",
                ],
                [
                    "Line Height & Before/After Spacing",
                    "Includes 6 quick line-height chips (1.0x, 1.15x, 1.25x, 1.5x, 1.75x, 2.0x), custom multiplier input (1.00 - 3.00), and Before/After spacing (0 - 72 pt). Batch-apply spacing to all blocks of the same style/category (including Callouts and Table Cells) or across the entire document.",
                ],
                [
                    "Paragraph Indentation",
                    "Fine-tune Left Indent (pt) and First-Line Indent (pt) for formal business paragraphs and legal clauses.",
                ],
            ],
            font=f_en,
            col_widths=[150, 320],
        ),

        p("5.3 Element Tab: Complex Table Merging, Dual-Track TOC, Callouts & Images", "Heading 2", color="#0F172A"),
        p("Selecting a Table, Table of Contents, Callout Box, or Image on the canvas unlocks context-sensitive tools in the Element tab:"),
        p("Table & Cell Merge Controls: Insert rows above/below, insert columns left/right, delete rows/columns, toggle Header Row shading, and adjust border width/color. Click any cell to access Merge Right, Merge Down, Unmerge Selected Cell, Vertical Align (Top / Middle / Bottom), and 7 cell shading swatches.", list_type="bullet"),
        p("Dual-Track Table of Contents Mode: Switch an imported Word TOC between 'Original Page TOC' (preserving imported entries and page numbers with click-to-jump) and 'Dynamic Heading Outline (H1-H4)' (live-updating from document headings).", list_type="bullet"),
        p("Callout Variants & Image Sizing: Switch a Callout box seamlessly among Business Info, Warning, Success, and Code Block; set exact Image width (80 - 720 px with locked aspect ratio) and Left/Center/Right alignment.", list_type="bullet"),

        p("5.4 Compat Tab: Intersection Sanitizer & Import Diagnostics", "Heading 2", color="#0F172A"),
        p(
            "Confirms Word & Google Docs intersection compatibility status, provides the 'Run Full Compatibility Sanitizer' one-click button, displays active Non-Overwrite Protection status, and lists detailed Normalization Notices whenever an external file's fonts or attributes were mapped on import."
        ),

        # ------------------------------------------------------------------
        # Chapter 6 (Includes user-specified MS-Word complex resume table limitation)
        # ------------------------------------------------------------------
        p("6. Signature Workflows & Compatibility Boundaries", "Heading 1", color="#0775BF"),
        p("6.1 Safe External Document Workflow: Non-Overwrite Protection", "Heading 2", color="#0F172A"),
        p(
            "When you open an external .docx created in another tool that contains non-whitelisted fonts or proprietary formatting, GoDOCXEDIT protects both visual fidelity and your original file:"
        ),
        p("Automatic In-Memory Mapping: Unsupported fonts map automatically to the closest cross-platform Safe Font, and the tab is marked with an unsaved asterisk (*).", list_type="ordered"),
        p("Automatic Pause on Background Auto-Save: Even when Auto-Save is checked on the top bar, background overwriting is paused and a 'Non-Overwrite Protected (Press Ctrl+S)' badge appears on the status bar.", list_type="ordered"),
        p("Explicit User Control: Use File -> Save As (Ctrl+Shift+S) if you wish to keep the original file untouched under a new name, or press Ctrl+S once to confirm and atomically save the normalized cross-platform version.", list_type="ordered"),

        p("6.2 Important Compatibility Boundary: Complex Custom MS-Word Tables (e.g., Traditional Chinese Resumes)", "Heading 2", color="#B45309"),
        p(
            "GoDOCXEDIT is engineered around the mutual intersection of Microsoft Word and Google Docs. To prevent layout drift across both desktop and cloud platforms, the editor focuses on standard OpenXML grid tables (including explicit column widths, row heights, horizontal spans, vertical merges, and nested sub-tables)."
        ),
        _make_callout(
            "warning",
            "Compatibility Notice: Proprietary MS-Word Custom Tables & Resume Templates",
            "Because Microsoft Word supports a wide range of single-vendor custom formatting outside the Word & Google Docs intersection, highly intricate MS-Word custom tables — such as traditional Chinese resume templates (中文履歷表) built with staggered hand-drawn gridlines, misaligned split cells across rows, distributed-justify cell text, diagonal cell borders, or floating text-box overlays — may not render identically or may display simplified gridlines when opened in GoDOCXEDIT.\n\nRecommended Best Practice:\n1. If you open such a resume file and notice layout differences, Non-Overwrite Protection keeps Auto-Save paused — simply close the tab and your original file remains completely untouched.\n2. Keep legacy templates that rely heavily on proprietary MS-Word table tricks in native Microsoft Word; for modern resumes, forms, and business reports that must look identical across both Microsoft Word and Google Docs, build them directly using GoDOCXEDIT's standard merged tables.",
            font=f_en,
        ),

        # ------------------------------------------------------------------
        # Chapter 7
        # ------------------------------------------------------------------
        p("7. Dual-Layer Context Menu, Multi-Tab Tips & Keyboard Shortcuts", "Heading 1", color="#0775BF"),
        p(
            "Boost your daily editing speed with three built-in productivity accelerators: (1) Right-click anywhere on the paper canvas to summon the MS Office-style Dual-Layer Context Menu (floating Mini Formatting Toolbar on top + Cut/Copy/Paste/Insert actions below); (2) Scroll across open tabs with your mouse wheel or drag tabs left/right to reorder them; (3) Press Ctrl+A once inside the canvas to select the entire document for instant font, size, alignment, or copy operations."
        ),
        _make_simple_table(
            ["Keyboard Shortcut", "Action", "Notes & Productivity Details"],
            [
                ["Ctrl + N", "New Document (.docx)", "Opens a fresh intersection-verified document tab"],
                ["Ctrl + O", "Open File Dialog", "Supports .docx, .odt, .rtf, .html, .htm, .txt, and .md"],
                ["Ctrl + S", "Quick Atomic Save", "Also clears Non-Overwrite lock on normalized imports"],
                ["Ctrl + Shift + S", "Save As Dialog", "Save under a new filename or convert file format"],
                ["Ctrl + P", "1:1 Print / Export PDF", "Honors per-section Portrait & Landscape paper orientation"],
                ["Ctrl + W", "Close Active Tab", "Shows the Empty Workspace quick-launch card when all tabs close"],
                ["Ctrl + Tab / Ctrl + Shift + Tab", "Next / Previous Document Tab", "Cycle smoothly across open reference documents"],
                ["Ctrl + A", "Select Entire Document", "Change whole-document CJK/Latin fonts, size, color, or copy all"],
                ["Ctrl + Z / Ctrl + Y", "Undo / Redo", "Covers inline edits, batch style updates, merges, and Replace All"],
                ["Ctrl + F / Ctrl + H", "Find / Find & Replace", "Regex-escaped literal matching with live match statistics"],
                ["Ctrl + B / Ctrl + I / Ctrl + U", "Bold / Italic / Underline", "Applies cleanly to exact character selection ranges"],
                ["Ctrl + Mouse Wheel", "Canvas Zoom (25% - 200%)", "Zooms only the paper stage while keeping UI toolbars crisp"],
            ],
            font=f_en,
            col_widths=[145, 150, 175],
        ),

        # ------------------------------------------------------------------
        # Chapter 8
        # ------------------------------------------------------------------
        p("8. Frequently Asked Questions (FAQ)", "Heading 1", color="#0775BF"),
        p("Q1: Why are there exactly 15 fonts in the font selector instead of every custom font installed on my PC?", "Heading 3", color="#0F172A"),
        p(
            "Answer: This is the foundation of GoDOCXEDIT's Word & Google Docs Intersection compatibility. Custom local fonts break pagination and fall back unpredictably when opened on another computer or uploaded to Google Docs. Using these 15 verified Safe Fonts (12 Western + 3 Traditional Chinese) ensures your recipient sees the exact same typography and line breaks."
        ),
        p("Q2: Why does the status bar say 'Non-Overwrite Protected' even though Auto-Save is checked?", "Heading 3", color="#0F172A"),
        p(
            "Answer: Whenever an opened external document required font or attribute normalization, GoDOCXEDIT pauses Auto-Save so merely viewing a colleague's file never modifies it behind the scenes. Press Ctrl+S once whenever you are ready to commit changes."
        ),
        p("Q3: Why do certain complex MS-Word resume templates (such as traditional Chinese resume grids) open with altered table layouts?", "Heading 3", color="#0F172A"),
        p(
            "Answer: Due to Microsoft Word's extensive proprietary table extensions (staggered split cells, hand-drawn irregular gridlines, floating text boxes inside cells), such templates fall outside the cross-platform intersection supported by Google Docs and GoDOCXEDIT. Keep proprietary Word-only resume layouts in MS-Word, or build clean cross-platform tables directly in GoDOCXEDIT."
        ),
        p("Q4: How do I place a single Landscape wide-table page in the middle of a Portrait report?", "Heading 3", color="#0F172A"),
        p(
            "Answer: Place your cursor where the break should occur, click the Scissors icon (Insert Section Break: Next Page) on the top toolbar, click inside the new page, and click the Port/Land button on the toolbar to switch that section to Landscape. Insert another Section Break afterward to return to Portrait (see the live demo on the next page!)."
        ),
        p("Q5: What if I close or accidentally edit this Quick Start Manual?", "Heading 3", color="#0F172A"),
        p(
            "Answer: Click File -> Open Quick Start Manual (.docx) on the top-left menu (or click the Quick Start Manual button on the Empty Workspace screen). If the file was ever deleted from disk, GoDOCXEDIT automatically regenerates a fresh copy for you."
        ),

        # ------------------------------------------------------------------
        # Chapter 9: Live Landscape Section & Merged Table Demo
        # ------------------------------------------------------------------
        {
            "id": _mid("sec"),
            "type": "section_break",
            "nextOrientation": "landscape",
        },
        p("9. Live Interactive Appendix: Mixed Landscape Section & Complex Merged Table Demo", "Heading 1", color="#0775BF"),
        p(
            "This page is a live Landscape section inside the same .docx file, created via a Next-Page Section Break! Below is a real horizontal + vertical merged business table — click inside any cell and open the right Element tab to test Merge Right, Merge Down, or Unmerge:"
        ),
        {
            "id": _mid("tbl"),
            "type": "table",
            "headerRow": True,
            "borderColor": "#94A3B8",
            "borderWidthPt": 1.0,
            "lineSpacing": 1.35,
            "spaceBeforePt": 6,
            "spaceAfterPt": 10,
            "colWidths": [115, 145, 175, 145, 120],
            "rows": [
                [
                    _make_cell("Suite Edition", font=f_en, size=10.0, bold=True, color="#0775BF", bg="#EBF5FF", row_span=2),
                    _make_cell("Cross-Platform Intersection Capability Matrix (3-Column Horizontal Merge Demo)", font=f_en, size=10.0, bold=True, color="#0775BF", bg="#EBF5FF", align="center", col_span=3),
                    _make_cell("Runtime Mode", font=f_en, size=10.0, bold=True, color="#0775BF", bg="#EBF5FF", align="center", row_span=2),
                ],
                [
                    _make_cell("", font=f_en, merged=True),
                    _make_cell("Supported Formats", font=f_en, size=9.5, bold=True, color="#0F172A", bg="#F0F7FF"),
                    _make_cell("Typography & Safety Guardrails", font=f_en, size=9.5, bold=True, color="#0F172A", bg="#F0F7FF"),
                    _make_cell("Primary Use Cases", font=f_en, size=9.5, bold=True, color="#0F172A", bg="#F0F7FF"),
                    _make_cell("", font=f_en, merged=True),
                ],
                [
                    _make_cell("GoDOCXEDIT\n[DX] Highlight Blue", font=f_en, size=9.5, bold=True, color="#0775BF", bg="#F8FAFC", row_span=2),
                    _make_cell(".docx (Default) + .pdf / .odt / .rtf / .html / .md / .txt", font=f_en, size=9.5),
                    _make_cell("15 Safe Fonts, Dual CJK/Latin Split, Non-Overwrite Lock", font=f_en, size=9.5),
                    _make_cell("Contracts, Proposals, Executive & Legal Reports", font=f_en, size=9.5),
                    _make_cell("Offline (.exe)", font=f_en, size=9.5, bold=True, color="#059669", align="center", row_span=2),
                ],
                [
                    _make_cell("", font=f_en, merged=True),
                    _make_cell("Multi-Section Portrait/Landscape + Watermarks + Dual TOC", font=f_en, size=9.5, bg="#F8FAFC"),
                    _make_cell("Batch Font/Spacing by Layer + 300 DPI PNG Normalization", font=f_en, size=9.5, bg="#F8FAFC"),
                    _make_cell("Confidential Intranet Workflows & Technical Manuals", font=f_en, size=9.5, bg="#F8FAFC"),
                    _make_cell("", font=f_en, merged=True),
                ],
            ],
        },
        _make_callout(
            "success",
            "You Are Ready to Create Zero-Drift Cross-Platform Documents!",
            "Press Ctrl+N anytime to start a fresh .docx document. Whether your colleagues open your file in desktop Microsoft Word or collaborate in Google Docs, every heading, font, table, callout, and page setup will stay faithful.",
            font=f_en,
        ),
        _make_callout(
            "code",
            "15 Cross-Platform Safe Fonts Quick Reference",
            "Western Sans-Serif (7) : Calibri, Arial, Arial Black, Verdana, Tahoma, Trebuchet MS, Impact\nWestern Serif (4)      : Times New Roman, Georgia, Cambria, Garamond\nWestern Monospace (1)  : Courier New\nTraditional CJK (3)    : Microsoft JhengHei, PMingLiU, DFKai-SB",
            font="Courier New",
        ),
    ]

    return {
        "id": _mid("doc"),
        "title": MANUAL_FILENAME_EN,
        "pageSetup": page_setup,
        "blocks": blocks,
        "notices": [],
        "wasNormalizedOnImport": False,
    }


def build_quick_start_manual_model(lang: str = "zh-TW") -> Dict[str, Any]:
    """Return the complete Quick Start Manual DocumentModel for 'zh-TW' (or 'zh') or 'en'."""
    if str(lang).lower().startswith("en"):
        return _build_en_manual_model()
    return _build_zh_tw_manual_model()


def get_manual_filename(lang: str = "zh-TW") -> str:
    return MANUAL_FILENAME_EN if str(lang).lower().startswith("en") else MANUAL_FILENAME_ZH
