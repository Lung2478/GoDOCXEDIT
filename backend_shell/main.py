# -*- coding: utf-8 -*-
"""
GoDOCXEDIT Desktop Shell Launcher & Single-Instance IPC Manager (main.py)
- Binds a local ephemeral TCP port on 127.0.0.1 and saves ~/.godocxedit/instance.json
- Verifies bidirectional {"app": "GoDOCXEDIT"} handshake so sibling GoEdit apps never collide
- Launches PyWebView Edge WebView2 native desktop window
"""

from __future__ import annotations
import json
import os
import socket
import sys
import threading
from typing import Any, List, Optional

# Allow running both via `python -m backend_shell.main` and PyInstaller frozen executable
if __package__ in (None, ""):
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    from backend_shell.cli_runner import is_cli_invocation, run_cli
    from backend_shell.mcp_server import is_mcp_invocation, serve_stdio
else:
    from .cli_runner import is_cli_invocation, run_cli
    from .mcp_server import is_mcp_invocation, serve_stdio

APP_NAME = "GoDOCXEDIT"
INSTANCE_DIR = os.path.join(os.path.expanduser("~"), ".godocxedit")
INSTANCE_FILE = os.path.join(INSTANCE_DIR, "instance.json")


def _get_frontend_entry() -> str:
    if getattr(sys, "frozen", False):
        base_dir = getattr(sys, "_MEIPASS", os.path.dirname(sys.executable))
    else:
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    dist_index = os.path.join(base_dir, "frontend", "dist", "index.html")
    if os.path.exists(dist_index):
        return dist_index
    return "http://localhost:5173"


def _get_icon_path() -> Optional[str]:
    if getattr(sys, "frozen", False):
        base_dir = getattr(sys, "_MEIPASS", os.path.dirname(sys.executable))
    else:
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    ico = os.path.join(base_dir, "backend_shell", "assets", "icon.ico")
    return ico if os.path.isfile(ico) else None


def _try_delegate_to_existing_instance(file_args: List[str]) -> bool:
    """
    Check if an active GoDOCXEDIT instance is already listening on 127.0.0.1.
    If verified via {"app": "GoDOCXEDIT"} handshake, forward file paths and return True.
    """
    if not os.path.exists(INSTANCE_FILE):
        return False
    try:
        with open(INSTANCE_FILE, "r", encoding="utf-8") as f:
            info = json.load(f)
        if info.get("app") != APP_NAME:
            return False
        port = int(info.get("port", 0))
        if port <= 0:
            return False

        payload = json.dumps(
            {
                "app": APP_NAME,
                "action": "open_files",
                "files": [os.path.abspath(p) for p in file_args if os.path.isfile(p)],
            }
        ).encode("utf-8")

        with socket.create_connection(("127.0.0.1", port), timeout=1.2) as sock:
            sock.sendall(payload)
            resp_raw = sock.recv(1024)
            resp = json.loads(resp_raw.decode("utf-8"))
            if resp.get("status") == "ok" and resp.get("app") == APP_NAME:
                return True
    except Exception:
        try:
            os.remove(INSTANCE_FILE)
        except OSError:
            pass
    return False


def _start_ipc_server(api: Any, window_ref: List[Optional[Any]]) -> None:
    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server.bind(("127.0.0.1", 0))
    server.listen(5)
    port = server.getsockname()[1]

    try:
        os.makedirs(INSTANCE_DIR, exist_ok=True)
        with open(INSTANCE_FILE, "w", encoding="utf-8") as f:
            json.dump({"app": APP_NAME, "port": port, "pid": os.getpid()}, f)
    except OSError:
        pass

    def _listen_loop() -> None:
        while True:
            try:
                conn, _ = server.accept()
                with conn:
                    data = conn.recv(8192)
                    if not data:
                        continue
                    msg = json.loads(data.decode("utf-8"))
                    if msg.get("app") != APP_NAME:
                        conn.sendall(json.dumps({"status": "mismatch", "app": APP_NAME}).encode("utf-8"))
                        continue

                    conn.sendall(json.dumps({"status": "ok", "app": APP_NAME}).encode("utf-8"))
                    win = window_ref[0]
                    if win is not None:
                        files = msg.get("files") or []
                        for fpath in files:
                            loaded = api.open_file_by_path(fpath)
                            if loaded.get("status") == "ok":
                                js_payload = json.dumps(loaded)
                                win.evaluate_js(
                                    f"window.dispatchEvent(new CustomEvent('godocxedit-external-open', {{ detail: {js_payload} }}));"
                                )
            except Exception:
                continue

    t = threading.Thread(target=_listen_loop, daemon=True)
    t.start()


def main() -> None:
    # 1. Built-in Zero-Dependency stdio MCP Server intercept BEFORE importing pywebview
    if is_mcp_invocation(sys.argv[1:]):
        serve_stdio()
        sys.exit(0)

    # 2. Fast Headless CLI intercept BEFORE importing pywebview / launching GUI
    if is_cli_invocation(sys.argv[1:]):
        sys.exit(run_cli(sys.argv[1:]))

    import webview
    if __package__ in (None, ""):
        from backend_shell.api import GoDOCXEDITApi
    else:
        from .api import GoDOCXEDITApi

    cli_files = [arg for arg in sys.argv[1:] if not arg.startswith("-") and os.path.isfile(arg)]
    if _try_delegate_to_existing_instance(cli_files):
        sys.exit(0)

    api = GoDOCXEDITApi(initial_files=cli_files)
    entry_url = _get_frontend_entry()

    window_ref: List[Optional[Any]] = [None]
    window = webview.create_window(
        title="GoDOCXEDIT — Microsoft Word & Google Docs Compatible Document Editor",
        url=entry_url,
        js_api=api,
        width=1440,
        height=900,
        min_size=(960, 620),
        background_color="#F1F5F9",
    )
    api.set_window(window)
    window_ref[0] = window

    _start_ipc_server(api, window_ref)

    accelerators_bound = [False]

    def _bind_native_accelerators() -> None:
        if accelerators_bound[0]:
            return
        try:
            native_form = getattr(window, "native", None)
            if native_form is None:
                return
            browser_obj = getattr(native_form, "browser", None)
            wv_ctrl = getattr(browser_obj, "webview", None)

            def _on_preview_keydown(sender, args) -> None:
                try:
                    if args.Control and str(args.KeyCode) == "Tab":
                        args.IsInputKey = True
                except Exception:
                    pass

            def _on_native_keydown(sender, args) -> None:
                try:
                    if not args.Control or args.Alt:
                        return
                    key_str = str(args.KeyCode)
                    action = None
                    if key_str == "W" and not args.Shift:
                        action = "close_tab"
                    elif key_str == "N" and not args.Shift:
                        action = "new_doc"
                    elif key_str == "O" and not args.Shift:
                        action = "open_file"
                    elif key_str == "F" and not args.Shift:
                        action = "find"
                    elif key_str == "H" and not args.Shift:
                        action = "replace"
                    elif key_str == "Tab":
                        action = "prev_tab" if args.Shift else "next_tab"

                    if action:
                        args.Handled = True
                        args.SuppressKeyPress = True
                        threading.Thread(
                            target=lambda act=action: window.evaluate_js(
                                f"window.dispatchEvent(new CustomEvent('godocxedit-native-shortcut', {{ detail: {{ action: '{act}' }} }}));"
                            ),
                            daemon=True,
                        ).start()
                except Exception:
                    pass

            if wv_ctrl is not None:
                wv_ctrl.PreviewKeyDown += _on_preview_keydown
                wv_ctrl.KeyDown += _on_native_keydown
            native_form.KeyPreview = True
            native_form.PreviewKeyDown += _on_preview_keydown
            native_form.KeyDown += _on_native_keydown
            accelerators_bound[0] = True
        except Exception:
            pass

    def _on_loaded() -> None:
        _bind_native_accelerators()
        try:
            init_state = api.get_initial_state()
            js_data = json.dumps(init_state)
            window.evaluate_js(
                f"window.dispatchEvent(new CustomEvent('godocxedit-backend-ready', {{ detail: {js_data} }})); window.focus();"
            )
        except Exception:
            pass

    window.events.loaded += _on_loaded
    icon_path = _get_icon_path()
    try:
        webview.start(debug=False, icon=icon_path)
    finally:
        try:
            if os.path.exists(INSTANCE_FILE):
                os.remove(INSTANCE_FILE)
        except OSError:
            pass


if __name__ == "__main__":
    main()
