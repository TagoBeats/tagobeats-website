#!/usr/bin/env bash
# Rebuild the three plugin demos (demos/) from the real plugin UIs.
#
# The pages embed the plugin UI as an iframe. It is the same React app the
# plugin ships, built with an absolute base path: cleanUrls serves the demo
# without a trailing slash, where relative asset paths would 404.
#
# Usage: scripts/build-plugin-demos.sh <TagoClip repo> <TagoPitch repo> <TagoClipPro repo>
set -euo pipefail
[ $# -eq 3 ] || { sed -n 2,9p "$0"; exit 2; }
demos="$(cd "$(dirname "$0")/.." && pwd)/demos"

build() { # repo, folder under demos/
  (cd "$1/ui" && npx vite build --base "/demos/$2/" --outDir "$demos/$2" --emptyOutDir)
  # Not part of the page, Vite copies ui/public as is.
  find "$demos/$2" -mindepth 1 -maxdepth 1 ! -name assets ! -name index.html -exec rm -rf {} +
}
build "$1" tagoclip-ui
build "$2" tagopitch-ui
build "$3" tagoclip-pro-ui
# The free demos keep their public URLs, /demos/tagoclip and /demos/tagopitch.
mv "$demos/tagoclip-ui/index.html" "$demos/tagoclip.html"
mv "$demos/tagopitch-ui/index.html" "$demos/tagopitch.html"

# The plugin ships its textures as PNG, 650 kB per demo. WebP is enough here.
# Needs a python3 with Pillow, override with PYTHON=.
"${PYTHON:-python3}" - "$demos" <<'PY'
import pathlib, re, shutil, sys
from PIL import Image

UIS = ("tagoclip-ui", "tagopitch-ui", "tagoclip-pro-ui")
for ui in UIS:
    assets = pathlib.Path(sys.argv[1], ui, "assets")
    for png in list(assets.glob("*.png")):
        webp = png.with_suffix(".webp")
        Image.open(png).save(webp, quality=88, method=6)
        for f in [*assets.glob("*.js"), *assets.glob("*.css")]:
            f.write_text(f.read_text("utf-8").replace(png.name, webp.name), "utf-8")
        png.unlink()
        print(f"{ui}/{webp.name}: {webp.stat().st_size // 1024} kB")

# Fonts and textures are the same files in all three demos. One shared folder
# means the browser loads them once per visit instead of once per iframe.
demos = pathlib.Path(sys.argv[1])
shared = demos / "ui-shared"
shutil.rmtree(shared, ignore_errors=True)
shared.mkdir()
for ui in UIS:
    assets = demos / ui / "assets"
    for f in [*assets.glob("*.webp"), *assets.glob("*.woff2")]:
        target = shared / f.name
        if target.exists() and target.read_bytes() != f.read_bytes():
            raise SystemExit(f"{f.name} differs between the demos")
        shutil.move(f, target)
        for t in [*assets.glob("*.js"), *assets.glob("*.css")]:
            text = t.read_text("utf-8")
            text = text.replace(f"/demos/{ui}/assets/{f.name}", f"/demos/ui-shared/{f.name}")
            text = re.sub(rf"(url\()(?:\./)?{re.escape(f.name)}", rf"\1/demos/ui-shared/{f.name}", text)
            t.write_text(text, "utf-8")

# The UIs draw on every animation frame, also when the iframe is scrolled out of
# view. This holds the frames back until the demo is visible again.
GATE = """<script>
      (function () {
        if (!("IntersectionObserver" in window)) return;
        var raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
        var held = {}, nextId = -1, visible = true;
        window.requestAnimationFrame = function (fn) {
          if (visible) return raf(fn);
          held[nextId] = fn;
          return nextId--;
        };
        window.cancelAnimationFrame = function (id) {
          if (id < 0) delete held[id]; else caf(id);
        };
        new IntersectionObserver(function (e) {
          visible = e[e.length - 1].isIntersecting;
          if (!visible) return;
          var fns = held;
          held = {};
          Object.keys(fns).forEach(function (id) { raf(fns[id]); });
        }).observe(document.documentElement);
      })();
    </script>
    """
for page in ("tagoclip.html", "tagopitch.html", "tagoclip-pro-ui/index.html"):
    html = (demos / page).read_text("utf-8")
    assert html.count('<script type="module"') == 1
    (demos / page).write_text(html.replace('<script type="module"', GATE + '<script type="module"'), "utf-8")
PY
