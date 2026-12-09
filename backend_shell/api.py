# -*- coding: utf-8 -*-
"""
GoDOCXEDIT PyWebView Bridge API (api.py)
Exposes GoDOCXEDITApi to the React 19 frontend via window.pywebview.api.
Strictly enforces:
- PyWebView file_types alphanumeric+space regex rule (no &, /, or -)
- Atomic file saving (.tmp + os.replace)
- Decoupled cold-start state and OSError-protected folder tree traversal
"""

from __future__ import annotations
import base64
import json
import locale
import os
import sys
import webbrowser
from typing import Any, Dict, List, Optional

from .docx_engine import (
    MANUAL_FILENAME_EN,
    MANUAL_FILENAME_ZH,
    build_quick_start_manual_model,
    create_empty_document_model,
    ensure_all_quick_start_manuals,
    ensure_quick_start_manual_docx,
    export_to_html,
    export_to_markdown,
    export_to_odt_bytes,
    export_to_plain_text,
    export_to_rtf,
    get_manual_filename,
    import_from_html,
    import_from_markdown,
    import_from_odt_bytes,
    import_from_plain_text,
    import_from_rtf,
    load_docx_file,
    save_docx_file,
)
from .openxml_compat import SAFE_FONTS, data_url_to_png_bytes, ensure_png_bytes

SUPPORTED_DOC_EXTENSIONS = {".docx", ".odt", ".rtf", ".html", ".htm", ".txt", ".md"}

# CRITICAL GUARDRAIL: PyWebView file_types descriptions MUST only contain alphanumeric characters and spaces!
OPEN_FILE_TYPES = (
    "Supported Documents (*.docx;*.odt;*.rtf;*.html;*.htm;*.txt;*.md)",
    "Word Document (*.docx)",
    "OpenDocument Text (*.odt)",
    "Rich Text Format (*.rtf)",
    "HTML Document (*.html;*.htm)",
    "Markdown Document (*.md)",
    "Plain Text (*.txt)",
    "All Files (*.*)",
)

SAVE_FILE_TYPES = (
    "Word Document (*.docx)",
    "OpenDocument Text (*.odt)",
    "Rich Text Format (*.rtf)",
    "HTML Document (*.html)",
    "Markdown Document (*.md)",
    "Plain Text (*.txt)",
)

IMAGE_FILE_TYPES = (
    "Image Files (*.png;*.jpg;*.jpeg;*.webp;*.svg;*.bmp;*.gif)",
    "PNG Image (*.png)",
    "JPEG Image (*.jpg;*.jpeg)",
    "All Files (*.*)",
)


def _get_app_root_dir() -> str:
    if getattr(sys, "frozen", False):
        return os.path.dirname(os.path.abspath(sys.executable))
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _atomic_write_bytes(target_path: str, data: bytes) -> None:
    parent = os.path.dirname(os.path.abspath(target_path))
    if parent and not os.path.exists(parent):
        os.makedirs(parent, exist_ok=True)
    tmp_path = f"{target_path}.godocxedit.tmp"
    with open(tmp_path, "wb") as f:
        f.write(data)
    os.replace(tmp_path, target_path)


def _atomic_write_text(target_path: str, text: str) -> None:
    _atomic_write_bytes(target_path, text.encode("utf-8"))


def _normalize_ui_lang(lang: Optional[str]) -> str:
    return "en" if str(lang or "").strip().lower().startswith("en") else "zh"


def _detect_system_ui_lang() -> str:
    if os.name == "nt":
        try:
            import ctypes
            lcid = int(ctypes.windll.kernel32.GetUserDefaultUILanguage())
            # Windows primary language ID 0x04 = LANG_CHINESE (zh-TW, zh-HK, zh-CN, zh-SG, zh-MO)
            if (lcid & 0x3FF) == 0x04:
                return "zh"
            return "en"
        except Exception:
            pass
    try:
        loc_code = (locale.getlocale()[0] or os.environ.get("LANG") or "").lower()
        if loc_code.startswith("zh") or "chinese" in loc_code:
            return "zh"
    except Exception:
        pass
    return "en"


class GoDOCXEDITApi:
    """Backend API exposed to window.pywebview.api."""

    def __init__(
        self,
        initial_files: Optional[List[str]] = None,
        prefs_file: Optional[str] = None,
    ) -> None:
        self._window: Optional[Any] = None
        self._root_dir: str = _get_app_root_dir()
        self._current_folder: str = self._root_dir
        self._prefs_file: str = prefs_file or os.path.join(
            os.path.expanduser("~"), ".godocxedit", "preferences.json"
        )
        self._initial_files: List[str] = [
            os.path.abspath(p) for p in (initial_files or []) if p and os.path.isfile(p)
        ]

    def set_window(self, window: Any) -> None:
        self._window = window

    def get_ui_lang(self) -> str:
        """Return persisted UI language ('zh' or 'en'), falling back to OS language on first run."""
        if self._prefs_file and os.path.isfile(self._prefs_file):
            try:
                with open(self._prefs_file, "r", encoding="utf-8") as f:
                    data = json.load(f)
                if isinstance(data, dict) and data.get("uiLang") in ("zh", "en"):
                    return str(data["uiLang"])
            except Exception:
                pass
        return _detect_system_ui_lang()

    def set_ui_lang(self, lang: str) -> Dict[str, Any]:
        """Persist user-selected UI language ('zh' or 'en') for future cold starts."""
        resolved = _normalize_ui_lang(lang)
        payload: Dict[str, Any] = {"uiLang": resolved}
        if self._prefs_file:
            try:
                if os.path.isfile(self._prefs_file):
                    with open(self._prefs_file, "r", encoding="utf-8") as f:
                        existing = json.load(f)
                    if isinstance(existing, dict):
                        existing["uiLang"] = resolved
                        payload = existing
                _atomic_write_text(self._prefs_file, json.dumps(payload, ensure_ascii=False, indent=2))
            except Exception:
                pass
        return {"status": "ok", "uiLang": resolved}

    def get_show_ruler(self) -> bool:
        """Return persisted horizontal ruler visibility (defaults to True)."""
        if self._prefs_file and os.path.isfile(self._prefs_file):
            try:
                with open(self._prefs_file, "r", encoding="utf-8") as f:
                    data = json.load(f)
                if isinstance(data, dict) and isinstance(data.get("showRuler"), bool):
                    return bool(data["showRuler"])
            except Exception:
                pass
        return True

    def set_show_ruler(self, show: bool) -> Dict[str, Any]:
        """Persist horizontal ruler visibility preference for future cold starts."""
        resolved = bool(show)
        payload: Dict[str, Any] = {"showRuler": resolved}
        if self._prefs_file:
            try:
                if os.path.isfile(self._prefs_file):
                    with open(self._prefs_file, "r", encoding="utf-8") as f:
                        existing = json.load(f)
                    if isinstance(existing, dict):
                        existing["showRuler"] = resolved
                        payload = existing
                _atomic_write_text(self._prefs_file, json.dumps(payload, ensure_ascii=False, indent=2))
            except Exception:
                pass
        return {"status": "ok", "showRuler": resolved}

    # ------------------------------------------------------------------
    # Cold-Start & Workspace Folder Tree
    # ------------------------------------------------------------------
    def get_initial_state(self, preferred_lang: Optional[str] = None) -> Dict[str, Any]:
        """Return initial open tabs, persisted UI language, and safe fonts without blocking on folder tree scan."""
        ui_lang = (
            _normalize_ui_lang(preferred_lang)
            if preferred_lang in ("zh", "en", "zh-TW")
            else self.get_ui_lang()
        )
        tabs: List[Dict[str, Any]] = []

        for fpath in self._initial_files:
            loaded = self.open_file_by_path(fpath)
            if loaded.get("status") == "ok":
                tabs.append(loaded)

        if not tabs:
            manual_fname = get_manual_filename(ui_lang)
            manual_path = os.path.join(self._root_dir, manual_fname)
            loaded: Optional[Dict[str, Any]] = None
            try:
                ensure_all_quick_start_manuals(self._root_dir, overwrite=False)
                loaded = self.open_file_by_path(manual_path)
            except Exception:
                loaded = None

            if loaded and loaded.get("status") == "ok":
                tabs.append(loaded)
            else:
                doc_model = build_quick_start_manual_model(ui_lang)
                self._current_folder = self._root_dir
                tabs.append(
                    {
                        "status": "ok",
                        "filePath": manual_path,
                        "fileName": manual_fname,
                        "doc": doc_model,
                        "wasNormalizedOnImport": False,
                    }
                )

        return {
            "status": "ok",
            "appName": "GoDOCXEDIT",
            "uiLang": ui_lang,
            "showRuler": self.get_show_ruler(),
            "currentFolder": self._current_folder,
            "safeFonts": SAFE_FONTS,
            "tabs": tabs,
        }

    def get_safe_fonts(self) -> List[str]:
        return list(SAFE_FONTS)

    def get_folder_tree(
        self,
        folder_path: Optional[str] = None,
        max_depth: int = 3,
        max_nodes: int = 600,
    ) -> Dict[str, Any]:
        target = os.path.abspath(folder_path or self._current_folder)
        if not os.path.isdir(target):
            target = self._root_dir
        self._current_folder = target

        counter = {"count": 0}
        ignored_dirs = {
            ".git",
            "node_modules",
            "__pycache__",
            ".venv",
            "venv",
            "dist",
            "build",
            ".idea",
            ".vscode",
        }

        def _scan(curr_dir: str, depth: int) -> List[Dict[str, Any]]:
            if depth > max_depth or counter["count"] >= max_nodes:
                return []
            items: List[Dict[str, Any]] = []
            try:
                entries = sorted(
                    os.scandir(curr_dir),
                    key=lambda e: (not e.is_dir(follow_symlinks=False), e.name.lower()),
                )
            except OSError:
                return []

            for entry in entries:
                if counter["count"] >= max_nodes:
                    break
                name = entry.name
                if name.startswith("."):
                    continue
                try:
                    is_dir = entry.is_dir(follow_symlinks=False)
                except OSError:
                    continue

                if is_dir:
                    if name in ignored_dirs:
                        continue
                    counter["count"] += 1
                    children = _scan(entry.path, depth + 1)
                    if children or depth == 0:
                        items.append(
                            {
                                "name": name,
                                "path": entry.path,
                                "isDir": True,
                                "children": children,
                            }
                        )
                else:
                    ext = os.path.splitext(name)[1].lower()
                    if ext in SUPPORTED_DOC_EXTENSIONS:
                        counter["count"] += 1
                        items.append(
                            {
                                "name": name,
                                "path": entry.path,
                                "isDir": False,
                                "ext": ext,
                            }
                        )
            return items

        tree = _scan(target, 0)
        return {
            "status": "ok",
            "folderPath": target,
            "folderName": os.path.basename(target) or target,
            "tree": tree,
        }

    def select_folder_dialog(self) -> Dict[str, Any]:
        if not self._window:
            return {"status": "cancelled"}
        import webview

        res = self._window.create_file_dialog(
            webview.FOLDER_DIALOG,
            directory=self._current_folder,
        )
        if not res:
            return {"status": "cancelled"}
        chosen = res[0] if isinstance(res, (list, tuple)) else str(res)
        if not chosen or not os.path.isdir(chosen):
            return {"status": "cancelled"}
        self._current_folder = os.path.abspath(chosen)
        return self.get_folder_tree(self._current_folder)

    # ------------------------------------------------------------------
    # Document Open / Load / New
    # ------------------------------------------------------------------
    def new_document(self, title: str = "Untitled.docx") -> Dict[str, Any]:
        doc = create_empty_document_model(title=title)
        return {
            "status": "ok",
            "filePath": "",
            "fileName": title,
            "doc": doc,
            "wasNormalizedOnImport": False,
        }

    def open_quick_start_manual(self, lang: str = "zh", clean: bool = True) -> Dict[str, Any]:
        """Open (and auto-regenerate if missing) the Quick Start Manual matching the active UI language."""
        fname = get_manual_filename(lang)
        manual_path = os.path.join(self._root_dir, fname)
        try:
            ensure_quick_start_manual_docx(manual_path, lang=lang, overwrite=False)
            if not clean:
                loaded = self.open_file_by_path(manual_path)
                if loaded and loaded.get("status") == "ok":
                    return loaded
        except Exception:
            pass

        doc_model = build_quick_start_manual_model(lang)
        return {
            "status": "ok",
            "filePath": manual_path,
            "fileName": fname,
            "doc": doc_model,
            "wasNormalizedOnImport": False,
        }

    def open_file_dialog(self) -> Dict[str, Any]:
        if not self._window:
            return {"status": "cancelled"}
        import webview

        res = self._window.create_file_dialog(
            webview.OPEN_DIALOG,
            directory=self._current_folder,
            allow_multiple=False,
            file_types=OPEN_FILE_TYPES,
        )
        if not res:
            return {"status": "cancelled"}
        chosen = res[0] if isinstance(res, (list, tuple)) else str(res)
        if not chosen:
            return {"status": "cancelled"}
        return self.open_file_by_path(chosen)

    def open_file_by_path(self, file_path: str) -> Dict[str, Any]:
        if not file_path or not os.path.isfile(file_path):
            return {"status": "error", "message": f"File not found: {file_path}"}
        abs_path = os.path.abspath(file_path)
        fname = os.path.basename(abs_path)
        ext = os.path.splitext(fname)[1].lower()

        try:
            if ext == ".docx":
                doc = load_docx_file(abs_path)
            elif ext == ".odt":
                with open(abs_path, "rb") as f:
                    doc = import_from_odt_bytes(f.read(), title=fname)
            elif ext == ".rtf":
                with open(abs_path, "r", encoding="utf-8", errors="replace") as f:
                    doc = import_from_rtf(f.read(), title=fname)
            elif ext in (".html", ".htm"):
                with open(abs_path, "r", encoding="utf-8", errors="replace") as f:
                    doc = import_from_html(f.read(), title=fname)
            elif ext == ".md":
                with open(abs_path, "r", encoding="utf-8", errors="replace") as f:
                    doc = import_from_markdown(f.read(), title=fname)
            elif ext == ".txt":
                with open(abs_path, "r", encoding="utf-8", errors="replace") as f:
                    doc = import_from_plain_text(f.read(), title=fname)
            else:
                return {"status": "error", "message": f"Unsupported file format: {ext}"}

            self._current_folder = os.path.dirname(abs_path)
            return {
                "status": "ok",
                "filePath": abs_path,
                "fileName": fname,
                "doc": doc,
                "wasNormalizedOnImport": bool(doc.get("wasNormalizedOnImport", False)),
            }
        except Exception as exc:
            return {"status": "error", "message": str(exc)}

    # ------------------------------------------------------------------
    # Document Save / Save As / Export
    # ------------------------------------------------------------------
    def save_document(self, file_path: str, doc_model: Dict[str, Any]) -> Dict[str, Any]:
        if not file_path or not str(file_path).strip():
            return self.save_document_as(doc_model, default_ext="docx")
        return self._write_document_to_path(os.path.abspath(file_path), doc_model)

    def save_document_as(self, doc_model: Dict[str, Any], default_ext: str = "docx") -> Dict[str, Any]:
        if not self._window:
            return {"status": "cancelled"}
        raw_title = str(doc_model.get("title") or "Untitled").strip()
        base_name = os.path.splitext(raw_title)[0] or "Untitled"
        ext_clean = default_ext.lstrip(".").lower() or "docx"
        suggested_name = f"{base_name}.{ext_clean}"

        import webview

        res = self._window.create_file_dialog(
            webview.SAVE_DIALOG,
            directory=self._current_folder,
            save_filename=suggested_name,
            file_types=SAVE_FILE_TYPES,
        )
        if not res:
            return {"status": "cancelled"}
        chosen = res[0] if isinstance(res, (list, tuple)) else str(res)
        if not chosen:
            return {"status": "cancelled"}
        if not os.path.splitext(chosen)[1]:
            chosen = f"{chosen}.{ext_clean}"
        return self._write_document_to_path(os.path.abspath(chosen), doc_model)

    def _write_document_to_path(self, abs_path: str, doc_model: Dict[str, Any]) -> Dict[str, Any]:
        ext = os.path.splitext(abs_path)[1].lower()
        fname = os.path.basename(abs_path)
        doc_model["title"] = fname
        try:
            if ext == ".docx":
                save_docx_file(doc_model, abs_path)
            elif ext == ".odt":
                _atomic_write_bytes(abs_path, export_to_odt_bytes(doc_model))
            elif ext == ".rtf":
                _atomic_write_text(abs_path, export_to_rtf(doc_model))
            elif ext in (".html", ".htm"):
                _atomic_write_text(abs_path, export_to_html(doc_model))
            elif ext == ".md":
                _atomic_write_text(abs_path, export_to_markdown(doc_model))
            elif ext == ".txt":
                _atomic_write_text(abs_path, export_to_plain_text(doc_model))
            else:
                abs_path = f"{abs_path}.docx"
                fname = os.path.basename(abs_path)
                save_docx_file(doc_model, abs_path)

            self._current_folder = os.path.dirname(abs_path)
            return {
                "status": "ok",
                "filePath": abs_path,
                "fileName": fname,
            }
        except Exception as exc:
            return {"status": "error", "message": str(exc)}

    def export_document(
        self,
        doc_model: Dict[str, Any],
        fmt: str,
        current_path: Optional[str] = None,
    ) -> Dict[str, Any]:
        fmt_clean = (fmt or "docx").lstrip(".").lower()
        if fmt_clean == "pdf":
            return {"status": "print_pdf"}
        if current_path and os.path.splitext(current_path)[1].lower() == f".{fmt_clean}":
            return self._write_document_to_path(os.path.abspath(current_path), doc_model)
        return self.save_document_as(doc_model, default_ext=fmt_clean)

    # ------------------------------------------------------------------
    # Media Normalization (300 DPI PNG) & External Links
    # ------------------------------------------------------------------
    def pick_and_normalize_image(self) -> Dict[str, Any]:
        if not self._window:
            return {"status": "cancelled"}
        import webview

        res = self._window.create_file_dialog(
            webview.OPEN_DIALOG,
            directory=self._current_folder,
            allow_multiple=False,
            file_types=IMAGE_FILE_TYPES,
        )
        if not res:
            return {"status": "cancelled"}
        chosen = res[0] if isinstance(res, (list, tuple)) else str(res)
        if not chosen or not os.path.isfile(chosen):
            return {"status": "cancelled"}
        try:
            with open(chosen, "rb") as f:
                raw = f.read()
            notices: List[Dict[str, str]] = []
            png_bytes, w, h = ensure_png_bytes(raw, os.path.splitext(chosen)[1], notices)
            b64 = base64.b64encode(png_bytes).decode("ascii")
            return {
                "status": "ok",
                "fileName": os.path.basename(chosen),
                "dataUrl": f"data:image/png;base64,{b64}",
                "widthPx": min(520, w),
                "heightPx": int(round(min(520, w) * (h / max(1, w)))),
                "notices": notices,
            }
        except Exception as exc:
            return {"status": "error", "message": str(exc)}

    def normalize_image_data_url(self, data_url: str) -> Dict[str, Any]:
        try:
            notices: List[Dict[str, str]] = []
            _, w, h, norm_url = data_url_to_png_bytes(data_url, notices=notices)
            return {
                "status": "ok",
                "dataUrl": norm_url,
                "widthPx": min(520, w),
                "heightPx": int(round(min(520, w) * (h / max(1, w)))),
                "notices": notices,
            }
        except Exception as exc:
            return {"status": "error", "message": str(exc)}

    def open_external_url(self, url: str) -> Dict[str, Any]:
        if url and url.startswith(("http://", "https://", "mailto:")):
            webbrowser.open(url)
            return {"status": "ok"}
        return {"status": "error", "message": "Invalid URL"}
