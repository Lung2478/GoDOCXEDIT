# -*- coding: utf-8 -*-
"""
GoDOCXEDIT One-Click Clean Packaging Script (build_exe.py)
Works identically in both the private development workspace and standalone
Apache-2.0 open-source clones:
1. Generates Antigravity Blue [DX] brand icons (.ico & .png)
2. Generates 300 DPI UI diagrams & bilingual Quick Start Manual .docx editions
3. Builds React 19 + TypeScript + Vite frontend into frontend/dist/
4. Terminates any running GoDOCXEDIT.exe process holding file locks
5. Packages standalone single-file executable dist/GoDOCXEDIT.exe via PyInstaller
6. Bundles manuals, Apache-2.0 licenses, unified interfaces/, and SHA256SUMS.txt into dist/
7. Cleans temporary build/ directory and GoDOCXEDIT.spec in finally block
"""

from __future__ import annotations

import hashlib
import os
import shutil
import subprocess
import sys

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from _scripts_and_tool.Build_and_Packaging.icon_gen import generate_icons
from backend_shell.docx_engine import (
    MANUAL_FILENAME_EN,
    MANUAL_FILENAME_ZH,
    ensure_all_quick_start_manuals,
    ensure_manual_images,
)


def run_step(cmd: list[str], cwd: str, desc: str, use_shell: bool = False) -> None:
    print(f"\n=== [STEP] {desc} ===", flush=True)
    print(f"Command: {' '.join(cmd)}", flush=True)
    res = subprocess.run(cmd, cwd=cwd, shell=use_shell, stdin=subprocess.DEVNULL)
    if res.returncode != 0:
        raise RuntimeError(f"Step failed ({res.returncode}): {desc}")


def build_all() -> None:
    assets_dir = os.path.join(PROJECT_ROOT, "backend_shell", "assets")
    frontend_dir = os.path.join(PROJECT_ROOT, "frontend")
    dist_dir = os.path.join(PROJECT_ROOT, "dist")
    build_temp_dir = os.path.join(PROJECT_ROOT, "build")
    spec_file = os.path.join(PROJECT_ROOT, "GoDOCXEDIT.spec")
    public_repo_dir = os.path.join(PROJECT_ROOT, "public_repo")
    docs_dir = os.path.join(PROJECT_ROOT, "docs")
    interfaces_src_dir = os.path.join(PROJECT_ROOT, "interfaces")
    skip_frontend = "--skip-frontend" in sys.argv

    try:
        # 1. Generate brand icons
        generate_icons(assets_dir)

        # 2. Generate 300 DPI manual diagrams & Quick Start Manual .docx editions (zh-TW & en)
        os.makedirs(dist_dir, exist_ok=True)
        dist_images_dir = os.path.join(dist_dir, "images")
        img_paths = ensure_manual_images(dist_images_dir)
        print(f"[OK] Generated 300 DPI UI diagrams: {img_paths}", flush=True)

        # Refresh dev/public diagram folders only if present in current workspace
        for extra_img_dir in (
            os.path.join(docs_dir, "images") if os.path.isdir(docs_dir) else None,
            os.path.join(public_repo_dir, "images") if os.path.isdir(public_repo_dir) else None,
        ):
            if extra_img_dir:
                ensure_manual_images(extra_img_dir)

        # Write live .docx manuals directly into dist/ (and refresh root copies in dev workspace)
        manual_paths = ensure_all_quick_start_manuals(dist_dir, overwrite=True)
        print(f"[OK] Generated Quick Start Manuals in dist/: {manual_paths}", flush=True)
        if os.path.isdir(docs_dir):
            for fname in (MANUAL_FILENAME_ZH, MANUAL_FILENAME_EN):
                src_m = os.path.join(dist_dir, fname)
                if os.path.isfile(src_m):
                    try:
                        shutil.copy2(src_m, os.path.join(PROJECT_ROOT, fname))
                    except PermissionError:
                        print(f"[WARN] Root {fname} is open in another app; skipped root copy.")

        # Clean obsolete legacy Welcome_GoDOCXEDIT.docx if present
        legacy_root_welcome = os.path.join(PROJECT_ROOT, "Welcome_GoDOCXEDIT.docx")
        if os.path.isfile(legacy_root_welcome):
            try:
                os.remove(legacy_root_welcome)
            except OSError:
                pass

        # 3. Build frontend
        node_modules_dir = os.path.join(frontend_dir, "node_modules")
        if skip_frontend and os.path.isfile(os.path.join(frontend_dir, "dist", "index.html")):
            print(
                "[OK] Skipping frontend rebuild (--skip-frontend specified and frontend/dist/index.html exists).",
                flush=True,
            )
        else:
            node_bin = shutil.which("node")
            if node_bin and os.path.exists(node_modules_dir):
                run_step(
                    [node_bin, os.path.join("node_modules", "typescript", "bin", "tsc"), "-b"],
                    cwd=frontend_dir,
                    desc="Type-check React 19 + TypeScript frontend",
                    use_shell=False,
                )
                run_step(
                    [node_bin, os.path.join("node_modules", "vite", "bin", "vite.js"), "build"],
                    cwd=frontend_dir,
                    desc="Build React 19 + Vite frontend bundle",
                    use_shell=False,
                )
            elif shutil.which("npm"):
                if not os.path.exists(node_modules_dir):
                    run_step(
                        ["npm", "install"],
                        cwd=frontend_dir,
                        desc="Install frontend dependencies",
                        use_shell=(os.name == "nt"),
                    )
                run_step(
                    ["npm", "run", "build"],
                    cwd=frontend_dir,
                    desc="Build React 19 + Vite frontend",
                    use_shell=(os.name == "nt"),
                )
            elif not os.path.isfile(os.path.join(frontend_dir, "dist", "index.html")):
                raise RuntimeError("Neither node/npm nor pre-built frontend/dist/index.html was found.")

        # 4. Kill any running GoDOCXEDIT.exe lock
        if os.name == "nt":
            try:
                subprocess.run(
                    ["taskkill", "/F", "/IM", "GoDOCXEDIT.exe"],
                    stdin=subprocess.DEVNULL,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=5,
                )
            except Exception:
                pass

        # 5. Package standalone .exe with PyInstaller (GUI + Headless CLI + Built-in MCP)
        icon_ico = os.path.join(assets_dir, "icon.ico")
        sep = ";" if os.name == "nt" else ":"
        pyinstaller_cmd = [
            sys.executable,
            "-m",
            "PyInstaller",
            "--noconfirm",
            "--clean",
            "--onefile",
            "--windowed",
            "--name",
            "GoDOCXEDIT",
            "--icon",
            icon_ico,
            "--add-data",
            f"{os.path.join(frontend_dir, 'dist')}{sep}frontend/dist",
            "--add-data",
            f"{assets_dir}{sep}backend_shell/assets",
            "--hidden-import",
            "webview",
            "--hidden-import",
            "backend_shell.api",
            "--hidden-import",
            "backend_shell.cli_runner",
            "--hidden-import",
            "backend_shell.mcp_server",
            "--hidden-import",
            "docx",
            "--hidden-import",
            "lxml",
            "--hidden-import",
            "PIL",
            os.path.join(PROJECT_ROOT, "backend_shell", "main.py"),
        ]
        run_step(pyinstaller_cmd, cwd=PROJECT_ROOT, desc="Package dist/GoDOCXEDIT.exe via PyInstaller", use_shell=False)

        exe_path = os.path.join(dist_dir, "GoDOCXEDIT.exe")
        if not os.path.isfile(exe_path):
            raise RuntimeError(f"Expected executable not found at {exe_path}")

        # 6. Clean obsolete distribution files & assemble Apache-2.0 release bundle into dist/
        for obsolete_name in (
            "Welcome_GoDOCXEDIT.docx",
            "LICENSE.md",
            "LICENSE.zh-TW.md",
            "AI_INTERFACE.md",
            "SKILL.md",
        ):
            obsolete_path = os.path.join(dist_dir, obsolete_name)
            if os.path.isfile(obsolete_path):
                try:
                    os.remove(obsolete_path)
                except OSError:
                    pass
        for obsolete_dir in ("docs", ".github"):
            obsolete_dir_path = os.path.join(dist_dir, obsolete_dir)
            if os.path.isdir(obsolete_dir_path):
                shutil.rmtree(obsolete_dir_path, ignore_errors=True)

        dist_bundle_files = [
            (
                "Quick_Start_Manual_zh-TW.md",
                [
                    os.path.join(public_repo_dir, "Quick_Start_Manual_zh-TW.md"),
                    os.path.join(PROJECT_ROOT, "Quick_Start_Manual_zh-TW.md"),
                    os.path.join(docs_dir, "Quick_Start_Manual_zh-TW.md"),
                ],
            ),
            (
                "Quick_Start_Manual_en.md",
                [
                    os.path.join(public_repo_dir, "Quick_Start_Manual_en.md"),
                    os.path.join(PROJECT_ROOT, "Quick_Start_Manual_en.md"),
                    os.path.join(docs_dir, "Quick_Start_Manual_en.md"),
                ],
            ),
            (
                "LICENSE",
                [
                    os.path.join(public_repo_dir, "LICENSE"),
                    os.path.join(PROJECT_ROOT, "LICENSE"),
                ],
            ),
            (
                "NOTICE",
                [
                    os.path.join(public_repo_dir, "NOTICE"),
                    os.path.join(PROJECT_ROOT, "NOTICE"),
                ],
            ),
            (
                "THIRD_PARTY_NOTICES.txt",
                [
                    os.path.join(public_repo_dir, "THIRD_PARTY_NOTICES.txt"),
                    os.path.join(PROJECT_ROOT, "THIRD_PARTY_NOTICES.txt"),
                ],
            ),
        ]

        bundled_rel_paths: list[str] = [
            "GoDOCXEDIT.exe",
            MANUAL_FILENAME_ZH,
            MANUAL_FILENAME_EN,
        ]
        for out_name, candidate_srcs in dist_bundle_files:
            src = next((p for p in candidate_srcs if p and os.path.isfile(p)), None)
            dst = os.path.join(dist_dir, out_name)
            if src:
                shutil.copy2(src, dst)
                bundled_rel_paths.append(out_name)
                print(f"  -> {dst} (copied)", flush=True)
            else:
                print(f"  [WARN] Distribution file missing: {out_name}", flush=True)

        for img_name in ("ui_overview_zh-TW.png", "ui_overview_en.png"):
            img_rel = f"images/{img_name}"
            if os.path.isfile(os.path.join(dist_dir, "images", img_name)):
                bundled_rel_paths.append(img_rel)

        # Copy unified interfaces/ directory tree (AI_INTERFACE.md, MCP config, Skill, Examples)
        dist_interfaces_dir = os.path.join(dist_dir, "interfaces")
        if os.path.isdir(dist_interfaces_dir):
            shutil.rmtree(dist_interfaces_dir)
        if os.path.isdir(interfaces_src_dir):
            shutil.copytree(
                interfaces_src_dir,
                dist_interfaces_dir,
                ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "*.pyo"),
            )
            for dirpath, dirnames, filenames in os.walk(dist_interfaces_dir):
                dirnames.sort()
                for fn in sorted(filenames):
                    full_p = os.path.join(dirpath, fn)
                    rel_posix = os.path.relpath(full_p, dist_dir).replace(os.sep, "/")
                    bundled_rel_paths.append(rel_posix)
                    print(f"  -> {full_p} (copied)", flush=True)
        else:
            print("  [WARN] Distribution directory missing: interfaces/", flush=True)

        # 7. Generate SHA256SUMS.txt for GitHub Release asset integrity verification
        sha_lines: list[str] = []
        for rel_name in bundled_rel_paths:
            target_full = os.path.join(dist_dir, rel_name.replace("/", os.sep))
            if os.path.isfile(target_full):
                h = hashlib.sha256()
                with open(target_full, "rb") as rf:
                    for chunk in iter(lambda: rf.read(1024 * 1024), b""):
                        h.update(chunk)
                sha_lines.append(f"{h.hexdigest()}  {rel_name}")
        sha_file = os.path.join(dist_dir, "SHA256SUMS.txt")
        with open(sha_file, "w", encoding="utf-8", newline="\n") as sf:
            sf.write("\n".join(sha_lines) + "\n")
        print(f"[OK] Generated SHA-256 checksums: {sha_file}", flush=True)

        if os.name == "nt":
            try:
                import ctypes

                ctypes.windll.shell32.SHChangeNotify(0x00002000, 0x0005, ctypes.c_wchar_p(exe_path), None)
                ctypes.windll.shell32.SHChangeNotify(0x08000000, 0x0000, None, None)
                subprocess.run(
                    ["ie4uinit.exe", "-show"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=3,
                )
            except Exception:
                pass
        size_mb = os.path.getsize(exe_path) / (1024 * 1024)
        print(f"\n[SUCCESS] Packaged standalone executable: {exe_path} ({size_mb:.2f} MB)")

    finally:
        # 8. Always clean temporary PyInstaller build artifacts
        if os.path.isdir(build_temp_dir):
            shutil.rmtree(build_temp_dir, ignore_errors=True)
            print("[CLEANUP] Removed temporary build/ directory")
        if os.path.isfile(spec_file):
            try:
                os.remove(spec_file)
                print("[CLEANUP] Removed temporary GoDOCXEDIT.spec")
            except OSError:
                pass


if __name__ == "__main__":
    build_all()
