"""Copy the current web app into shell/www for the Capacitor Android shell."""

from __future__ import annotations

import shutil
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "app" / "static"
WWW = ROOT / "shell" / "www"


def main() -> None:
    if WWW.exists():
        shutil.rmtree(WWW)
    bundled = WWW / "static"
    bundled.mkdir(parents=True)
    shutil.copy2(STATIC / "index.html", WWW / "index.html")
    shutil.copy2(STATIC / "manifest.webmanifest", WWW / "manifest.webmanifest")
    for path in STATIC.iterdir():
        if path.is_file():
            shutil.copy2(path, bundled / path.name)
    print(f"packed {WWW}")


if __name__ == "__main__":
    main()
