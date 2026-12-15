# GoDOCXEDIT Quick Start and Feature Manual

> **Language**: **English** | [繁體中文](./Quick_Start_Manual_zh-TW.md)

**A single-file, 100% offline desktop word processor built on the mutual intersection of Microsoft Word and Google Docs—so your layouts stay consistent across both platforms.**

> [!TIP]
> **Language-Synced Live Manual Inside the App**: GoDOCXEDIT remembers your UI language on startup (or detects your OS language on first launch) and opens the matching `.docx` manual automatically. Click the top-right **`EN / 中`** toggle to swap the open manual tab in place while keeping your current chapter. Background Auto-Save skips built-in manuals so casual testing never overwrites the master file.

---

## Table of Contents

1. [Why Choose GoDOCXEDIT? Six Core Benefits](#1-why-choose-godocxedit-six-core-benefits)
2. [Five-Zone Workspace Overview](#2-five-zone-workspace-overview)
3. [Three-Minute, Five-Step Quick Start](#3-three-minute-five-step-quick-start)
4. [Top Two-Row Toolbar Reference](#4-top-two-row-toolbar-reference)
5. [Right Four-Tab Inspector Reference](#5-right-four-tab-inspector-reference)
6. [Key Workflows and Compatibility Boundaries](#6-key-workflows-and-compatibility-boundaries)
7. [Context Menu, Multi-Tab Tips, and Keyboard Shortcuts](#7-context-menu-multi-tab-tips-and-keyboard-shortcuts)
8. [Frequently Asked Questions](#8-frequently-asked-questions)

---

## 1. Why Choose GoDOCXEDIT? Six Core Benefits

In daily collaboration, a single `.docx` file often moves between desktop Microsoft Word and cloud-based Google Docs. Mixing local single-vendor fonts, leaving East Asian and Western font slots unbound, or using proprietary floating effects causes font fallback, shifted tables, and broken page counts on the other platform.

**GoDOCXEDIT** is part of the **GoXEDIT** offline desktop family (alongside `GoMDEDIT`, `GoSLIDEEDIT`, and `GoSHEETSEDIT`). Its portable executable and public AI interface kit are released under **Apache License 2.0** (free for personal and commercial use; source code is maintained privately). It enforces the mutual intersection of Microsoft Word and Google Docs to deliver six benefits:

| Core Benefit | Problem Solved | Practical Value |
| :--- | :--- | :--- |
| **1. Word and Google Docs Intersection Fidelity** | Cross-platform sharing triggers font fallback, shifted line wraps, and broken pagination. | Curates 15 cross-platform Safe Fonts with separate Chinese (CJK) and English selectors that split and bind mixed-script runs automatically. |
| **2. Single Offline Executable with Zero Cloud Risk** | Confidential contracts and reports cannot be uploaded to cloud apps or installed on locked-down PCs. | Portable `GoDOCXEDIT.exe` launches without installation or internet access, using viewport virtualization to keep long documents smooth. |
| **3. Smart Normalization and Non-Overwrite Protection** | Opening external files with custom fonts risks overwriting the original via background auto-save. | Maps unsupported fonts safely in memory, logs every change in the `Compat` tab, and pauses auto-save until you press `Ctrl+S`. |
| **4. Complete Business Document Layout Engine** | Lightweight editors lack mixed Portrait/Landscape pages, merged cells, watermarks, and batch spacing. | Supports per-section Portrait/Landscape breaks, dual-track Table of Contents, merged and nested tables, header logos, text/image watermarks, and batch font/spacing controls. |
| **5. Seven-Format I/O and 1:1 Print PDF** | Teams and portals require `.odt`, `.rtf`, `.html`, `.md`, `.txt`, or print-exact PDF files. | Saves standard `.docx` by default, converts across all six text/document formats, and prints 1:1 zero-drift PDFs via `Ctrl+P`. |
| **6. High-Efficiency GoXEDIT Workspace** | Switching windows and reaching repeatedly for top menus slows down writing. | Combines a local folder tree, draggable multi-file tabs, a dual-layer right-click mini toolbar, Light/Dark themes, and instant language switching. |

### The 15 Cross-Platform Safe Fonts

| Font Category | Verified Safe Fonts | Best Used For |
| :--- | :--- | :--- |
| **Western Sans-Serif (7)** | `Calibri`, `Arial`, `Arial Black`, `Verdana`, `Tahoma`, `Trebuchet MS`, `Impact` | Business reports, proposals, memos, and bold headings |
| **Western Serif (4)** | `Times New Roman`, `Georgia`, `Cambria`, `Garamond` | Legal contracts, formal letters, and policy papers |
| **Western Monospace (1)** | `Courier New` | Technical specifications, code blocks, and aligned data tables |
| **Traditional Chinese (3)** | `Microsoft JhengHei`, `PMingLiU`, `DFKai-SB` | Bilingual proposals, official correspondence, and CJK reports |

---

## 2. Five-Zone Workspace Overview

GoDOCXEDIT divides every editing tool into five clear zones. Both sidebars collapse anytime for distraction-free writing:

![GoDOCXEDIT Five-Zone Workspace Overview](./images/ui_overview_en.png)

| Zone | Screen Position | Primary Role |
| :--- | :--- | :--- |
| **`[1]` Top Two-Row Toolbar** | Full width at top | Holds the `File` menu, Quick Save, Undo/Redo, paragraph styles, separate CJK and English font menus, inline formatting, lists, element insertion, view mode, paper orientation, watermarks, Auto-Save, Export PDF, Theme, and language switch. |
| **`[2]` Left Navigation Sidebar** | Left side (collapsible) | Aligns flush at 38 px with the document TabBar. Provides `Outline` (live `H1–H4` jump tree) and `Files` (local folder tree for all seven supported formats). |
| **`[3]` TabBar and Central Canvas** | Center stage | Top TabBar supports multiple open files, wheel horizontal scrolling, and drag reordering. Below sits either Paged Print Layout (with sticky centimeter ruler) or Pageless Continuous mode. |
| **`[4]` Right Four-Tab Inspector** | Right side (collapsible) | Groups layout details into `Page`, `Para`, `Element`, and `Compat` tabs for margins, watermarks, batch typography, table merges, and compatibility diagnostics. |
| **`[5]` Bottom Status and Zoom Bar** | Full width at bottom | Shows intersection verification status, Non-Overwrite Protection badge, page/word/character counts, the ruler toggle, and `25%–200%` independent canvas zoom. |

---

## 3. Three-Minute, Five-Step Quick Start

Follow these five steps to create your first cross-platform business document:

```mermaid
flowchart LR
    S1["Step 1: Create or Open<br/>Ctrl+N or Mount Folder"] --> S2["Step 2: Headings & Fonts<br/>Set H1-H4 & CJK/English Fonts"]
    S2 --> S3["Step 3: Add Elements<br/>Tables, Callouts, Images & TOC"]
    S3 --> S4["Step 4: Page & Watermark<br/>A4/Letter, Header Logo, Stamp"]
    S4 --> S5["Step 5: Save & Export<br/>Ctrl+S (.docx) or Ctrl+P (PDF)"]
```

1. **Create a document or open a folder**: Click **`File -> New Document (.docx)`** (`Ctrl+N`), or click **`File -> Open Workspace Folder...`** to browse project files in the left `Files` tree.
2. **Set headings and separate CJK/English fonts**: Format chapter titles as `Heading 1` through `Heading 4` to populate the left `Outline` tree. Pick your English and CJK fonts independently on the toolbar so mixed-language typing binds both scripts automatically.
3. **Insert tables, callouts, images, and a Table of Contents**: Use the toolbar to insert tables, shaded callout or code boxes, images (automatically normalized to 300 DPI PNG), and a clickable Table of Contents.
4. **Adjust page layout, headers, footers, and watermarks**: Open the right **`Page`** tab to set paper size (`A4`, `Letter`, `Legal`, and more), margins, `Different First Page`, and footer page numbers. Click the **Stamp** icon to add a diagonal watermark or logo watermark.
5. **Save atomically and export 1:1 PDF**: Press `Ctrl+S` to save a standard `.docx`, or click **`Export PDF`** (`Ctrl+P`) for a print-exact PDF matching portrait and landscape sections.

---

## 4. Top Two-Row Toolbar Reference

### 4.1 Group 1: Brand, File Menu, History, and Dual-Script Fonts

| Control | Shortcut | Function |
| :--- | :--- | :--- |
| **`[DX] GoDOCXEDIT` Badge** | None | GoXEDIT family brand emblem. |
| **Toggle Left Sidebar** | None | Show or hide the left `Outline` and `Files` sidebar. |
| **`File` Menu** | None | New Document, Open File, Open Workspace Folder, Open Quick Start Manual (`.docx`), Save, Save As, and Export to `.pdf`, `.odt`, `.rtf`, `.html`, `.md`, or `.txt`. |
| **Quick Save** | `Ctrl+S` | Atomically saves the active tab via a temporary file swap to prevent corruption. |
| **Undo / Redo** | `Ctrl+Z` / `Ctrl+Y` | Multi-step undo and redo covering inline edits, batch style updates, and Replace All. |
| **Paragraph Style Selector** | None | Switch between `Normal Text`, `Document Title`, `Subtitle`, and `Heading 1`–`Heading 4`. |
| **Chinese (CJK) Font Selector** | None | Sets the font only for CJK characters and full-width punctuation without changing English text. |
| **English Font Selector** | None | Sets the font only for English letters, digits, and ASCII symbols across 12 Western Safe Fonts. |
| **Font Size (`pt`)** | None | Standard sizes from `8 pt` to `72 pt`. |

### 4.2 Group 2: Inline Formatting, Colors, Alignment, and Lists

| Control | Shortcut | Function |
| :--- | :--- | :--- |
| **Bold / Italic / Underline / Strike** | `Ctrl+B` / `I` / `U` | Character-level formatting on any selected range within a paragraph. |
| **Superscript (`X²`) / Subscript (`X₂`)** | None | Format exponents, trademarks, footnotes, and chemical formulas (`H₂O`). |
| **Text Color (`A`) / Highlight (`H`)** | None | High-contrast cross-platform colors and highlight shading with one-click clear. |
| **Clear Formatting (Eraser)** | None | Strips inline formatting overrides from the selected text or paragraph. |
| **Align Left / Center / Right / Justify** | None | Standard paragraph alignments; `Justify` keeps both margins flush in formal contracts. |
| **Bullet / Numbered / Checklist** | None | Bulleted lists, numbered lists, and interactive clickable checklists. |
| **Blockquote** | None | Adds an accented left border and indentation for quoted passages. |

### 4.3 Group 3 and Right Controls: Insertions, Layout, and System Toggles

| Control | Shortcut | Function |
| :--- | :--- | :--- |
| **Insert Table (8x8 Picker)** | None | Drag up to `8 × 8` cells to insert a table; edit rows, columns, and merges in the `Element` tab. |
| **Insert Callout / Code Box** | None | Insert `Business Info`, `Warning`, `Success`, or `Code Block` shaded containers. |
| **Insert Image** | None | Accepts `.png`, `.jpg`, `.jpeg`, `.webp`, `.svg`, `.bmp`, and `.gif`, normalized to 300 DPI PNG. |
| **Symbols and Formulas (`Ω`)** | None | Insert currency, legal (`© ® ™ §`), math, Greek, and scientific symbols. |
| **Insert TOC / Horizontal Rule** | None | Insert a clickable Table of Contents or a section divider line. |
| **Insert Page Break / Section Break** | None | Page Break starts a new page; Section Break (Scissors) starts an independent section for Portrait/Landscape mixing. |
| **View Mode (`Pages` / `Pageless`)** | None | Toggle between fixed-sheet Paged Print Layout and wide Pageless Continuous drafting. |
| **Paper Size / Section Orientation** | None | Pick `A3`, `B4`, `A4`, `B5`, `A5`, `Letter`, or `Legal`, and toggle the active section between Portrait and Landscape. |
| **Page Watermark (Stamp)** | None | Apply preset text watermarks (`CONFIDENTIAL`, `DRAFT`, `INTERNAL`, `DO NOT COPY`, `SAMPLE`) or an image watermark. |
| **Find and Replace** | `Ctrl+F` / `Ctrl+H` | Search across paragraphs and tables with match counts, jump navigation, and Replace All. |
| **Right Global Controls** | `Ctrl+P` | Auto-Save toggle, Export PDF button, Light/Dark theme, `EN / 中` UI switch, and Right Inspector toggle. |

---

## 5. Right Four-Tab Inspector Reference

### 5.1 `Page` Tab
- **View Mode and Paper Size**: Toggle Paged or Pageless view across 7 standard paper sizes.
- **Section Orientation and Breaks**: Shows the active section index, toggles Portrait/Landscape per section, inserts a Next-Page Section Break, or applies one orientation to all sections.
- **Columns and Margins (mm)**: Choose 1, 2, or 3 columns; use `Normal` (25.4 mm), `Narrow` (12.7 mm), or `Wide` (50.8 mm) presets, or enter custom margins (`5–75 mm`).
- **Headers, Footers, and Page Numbers**: Enable `Different First Page`, toggle footer page numbers, and align them Left, Center, or Right.
- **Page Watermarks**: Configure text presets, custom text, 15 Safe Fonts, sizes (`36–90 pt`), angle (`-45°` or `0°`), colors, opacity (`10%–80%`), or an image watermark (`50%–200%` scale).

### 5.2 `Para` Tab
- **Single-Block Default and Batch Controls**: Direct edits apply only to the selected block. Use the two batch buttons to standardize a full document in one click:
  - **`Apply Font & Size to All "[Layer]"`**: Updates every block of that style (for example, all `Heading 1` blocks) without touching other styles.
  - **`Apply CJK & Latin Fonts to Entire Doc (Keep Sizes)`**: Standardizes fonts across the entire document while keeping every heading and body size intact.
- **Line Height and Spacing**: Use presets (`1.0x–2.0x`), custom multipliers (`1.00–3.00`), and Before/After spacing (`0–72 pt`), with batch apply by category or whole document.
- **Indentation**: Set Left, Right, First-Line, and Hanging indents—synchronized with the top interactive centimeter ruler.

### 5.3 `Element` Tab
Controls adapt automatically to the selected element:
- **Table**: Insert or delete rows and columns, toggle Header Row shading, adjust border width and color, merge right/down, unmerge cells, set vertical alignment, and apply 7 cell fills.
- **Table of Contents**: Switch between `Original Page TOC` (preserving imported Word page numbers with click-to-jump) and `Dynamic Heading Outline (H1–H4)`.
- **Callout Box**: Switch among `Business Info`, `Warning`, `Success`, and `Code Block`.
- **Image**: Set display width (`80–720 px` with locked aspect ratio) and Left/Center/Right alignment.

### 5.4 `Compat` Tab
- **Intersection Check and Sanitizer**: Shows cross-platform verification status and offers a one-click `Run Full Compatibility Sanitizer` button.
- **Non-Overwrite Diagnostics**: Lists every font or attribute normalized when opening an external file.

---

## 6. Key Workflows and Compatibility Boundaries

### 6.1 Safe External File Workflow: Non-Overwrite Protection

When you open an external `.docx` containing non-whitelisted fonts or single-vendor attributes:
1. **In-memory safe mapping**: Unsupported fonts map to the closest Safe Font so the document displays cleanly, and an asterisk (`*`) marks the tab.
2. **Auto-Save paused automatically**: Background overwriting pauses even when `Auto-Save` is checked, and `Non-Overwrite Protected (Press Ctrl+S)` appears on the status bar.
3. **You decide how to save**: Close the tab or press `Ctrl+Shift+S` (`Save As`) to leave the original untouched, or press `Ctrl+S` once to commit the normalized cross-platform file.

### 6.2 Mixing Portrait and Landscape Pages in One Document

1. Place your cursor in the last paragraph before the wide table.
2. Click the **Scissors icon (`Insert Section Break: Next Page`)** on the toolbar.
3. Click inside the new page and toggle the toolbar orientation button to **`Landscape`**.
4. Insert another Section Break after the table and switch back to **`Portrait`** for the following sections.

### 6.3 Compatibility Boundary: Complex Custom MS-Word Tables

GoDOCXEDIT enforces the Microsoft Word and Google Docs mutual intersection so saved tables render reliably on both platforms.

> [!WARNING]
> **Proprietary MS-Word Custom Tables (Such as Traditional Chinese Resumes)**
> Microsoft Word supports single-vendor table layouts outside the cross-platform intersection—such as staggered hand-drawn gridlines, misaligned split cells across rows, distributed cell alignment, diagonal cell borders, or nested floating text boxes. Opening such files in GoDOCXEDIT **may alter column widths or simplify irregular gridlines**.
>
> **What to do**:
> 1. Non-Overwrite Protection pauses Auto-Save automatically—close the tab to leave your original file untouched.
> 2. Keep legacy documents that depend on Word-only table tricks in Microsoft Word. For modern resumes and forms that must look identical in Word and Google Docs, build them with GoDOCXEDIT's standard merged tables.

---

## 7. Context Menu, Multi-Tab Tips, and Keyboard Shortcuts

### Three Daily Productivity Tips
- **Dual-layer right-click menu**: Right-click anywhere on the paper canvas to open both the floating Mini Formatting Toolbar and the Cut/Copy/Paste/Insert Action Menu right under your cursor.
- **Fast multi-tab switching**: Scroll your mouse wheel over the TabBar to browse open tabs, or drag tabs left and right to reorder them.
- **Whole-document `Ctrl+A` selection**: Press `Ctrl+A` once inside the canvas to select all blocks at once for instant font, size, color, or full-text copy operations.

### Keyboard Shortcuts

| Category | Shortcut | Action |
| :--- | :--- | :--- |
| **File and Export** | `Ctrl + N` | Create a new `.docx` document |
| **File and Export** | `Ctrl + O` | Open file (`.docx`, `.odt`, `.rtf`, `.html`, `.htm`, `.txt`, `.md`) |
| **File and Export** | `Ctrl + S` | Quick atomic save (also clears Non-Overwrite lock on normalized imports) |
| **File and Export** | `Ctrl + Shift + S` | Save As or convert format |
| **File and Export** | `Ctrl + P` | 1:1 Print / Export PDF (honoring per-section Portrait and Landscape pages) |
| **Tabs** | `Ctrl + W` | Close active tab |
| **Tabs** | `Ctrl + Tab` / `Ctrl + Shift + Tab` | Next or previous tab |
| **Edit and Search** | `Ctrl + A` | Select entire document |
| **Edit and Search** | `Ctrl + Z` / `Ctrl + Y` | Undo or Redo |
| **Edit and Search** | `Ctrl + F` / `Ctrl + H` | Find or Find and Replace |
| **Formatting** | `Ctrl + B` / `I` / `U` | Toggle Bold, Italic, or Underline |
| **Zoom** | `Ctrl + Mouse Wheel` | Zoom paper canvas (`25%–200%`) without scaling UI toolbars |

---

## 8. Frequently Asked Questions

### Q1: Why does the font menu list 15 fonts instead of every font installed on my PC?
**Answer**: Restricting typography to 15 verified Safe Fonts keeps layouts consistent between Microsoft Word and Google Docs. Custom local fonts trigger silent font substitution and shifted page breaks on other computers or in Google Docs.

### Q2: Why are Chinese (CJK) and English fonts split into two dropdowns?
**Answer**: Bilingual documents often pair a CJK font (such as `Microsoft JhengHei`) with a Western font (such as `Calibri` or `Georgia`). Separate selectors let GoDOCXEDIT detect and bind each script automatically as you type.

### Q3: Why does the status bar show `Non-Overwrite Protected` even when `Auto-Save` is checked?
**Answer**: Whenever an imported external file needed font or attribute normalization, GoDOCXEDIT pauses Auto-Save so merely opening a colleague's file never overwrites it. Press `Ctrl+S` once when you intentionally want to save changes.

### Q4: Why do some complex MS-Word resume templates look different when opened?
**Answer**: Word allows proprietary table structures (staggered split cells, hand-drawn irregular borders, diagonal headers, floating text boxes) outside the cross-platform intersection. Keep those legacy files in Word, or build cross-platform tables directly in GoDOCXEDIT.

### Q5: Does GoDOCXEDIT need an internet connection or upload documents to the cloud?
**Answer**: Never. `GoDOCXEDIT.exe` runs 100% offline on your local computer with zero network requests and zero cloud uploads.

### Q6: Can AI agents or scripts populate `.docx` templates and check files headlessly?
**Answer**: Yes. The same portable `GoDOCXEDIT.exe` embeds both a zero-dependency `stdio` MCP server (`GoDOCXEDIT.exe mcp`) and a headless CLI with six tools (`info`, `audit`, `check`, `convert`, `batch`, `bind-slots`) and zero Python dependency:
- **In-place template slot binding (`bind-slots`)**: Populates body text, regular table, and 300 DPI PNG chart slots directly in `.docx` templates while preserving Tier 2 parts (comments, footnotes, styles) byte-for-byte and enforcing SHA-256 conflict locks.
- **Dual-profile checking (`check`)**: Defaults to `--profile mainstream` (real errors and VBA/OLE exclusions), or pass `--profile strict-intersection` for strict Word and Google Docs intersection checks.
- **Tip**: Close any desktop tab editing the target file before running AI updates so background auto-save does not overwrite AI output. See [`interfaces/AI_INTERFACE_en.md`](./interfaces/AI_INTERFACE_en.md) for full schemas.
