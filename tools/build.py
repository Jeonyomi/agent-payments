"""Assemble the single-file deck.

Usage: python -I build.py <workdir> <out.html> [--stamp "YYYY-MM-DD HH:MM"]

Inlines the CSS, the scripts, the fonts (base64 woff2) and the chart data into
one HTML file. The public address and the repository address come from
<workdir>/site.json. With --stamp the build time written into the file is the
given text, so a rebuild can be compared byte for byte with an earlier build.
"""
import sys, os, base64, json, datetime, re

def read(p):
    return open(p, encoding="utf-8", newline="").read()

def font_face(work):
    f = os.path.join(work, "fonts")
    def b64(name):
        return base64.b64encode(open(os.path.join(f, name), "rb").read()).decode("ascii")
    faces = [
        ('"Archivo"', "normal", "100 900", "62% 125%", "archivo-normal.woff2"),
        ('"Instrument Serif"', "normal", "400", None, "instrument-serif-normal.woff2"),
        ('"Instrument Serif"', "italic", "400", None, "instrument-serif-italic.woff2"),
        ('"JetBrains Mono"', "normal", "100 800", None, "jetbrains-mono-normal.woff2"),
    ]
    out = []
    for fam, style, wght, strch, fn in faces:
        s = f"@font-face{{font-family:{fam};font-style:{style};font-weight:{wght};"
        if strch:
            s += f"font-stretch:{strch};"
        s += f"font-display:block;src:url(data:font/woff2;base64,{b64(fn)}) format('woff2')}}"
        out.append(s)
    return "\n".join(out)

def main():
    args = sys.argv[1:]
    stamp = None
    if "--stamp" in args:
        i = args.index("--stamp")
        stamp = args[i + 1]
        del args[i:i + 2]
    work, out = args[0], args[1]
    if stamp is None:
        stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    if not re.fullmatch(r"\d{4}-\d\d-\d\d \d\d:\d\d", stamp):
        sys.exit("stamp must look like 2026-12-02 11:30")
    src = os.path.join(work, "src")
    tpl = read(os.path.join(src, "index.template.html"))
    data = json.load(open(os.path.join(work, "data", "deck_data.json"), encoding="utf-8"))
    site = json.load(open(os.path.join(work, "site.json"), encoding="utf-8"))
    for key in ("url", "repo"):
        if not re.fullmatch(r"https://[A-Za-z0-9./_-]+", site[key]) or site[key].endswith("/"):
            sys.exit(f"site.json {key} must be an https address without a trailing slash")
    parts = {
        "FONTS": font_face(work),
        "CSS": read(os.path.join(src, "styles.css")),
        "SLIDES": read(os.path.join(src, "slides.html")),
        "DATA": json.dumps(data, separators=(",", ":")),
        "ENGINE": read(os.path.join(src, "engine.js")),
        "DECK": read(os.path.join(src, "deck.js")),
        "FX": read(os.path.join(src, "fx.js")),
        "BUILD": stamp,
        "SITE": site["url"],
        "REPO": site["repo"],
    }
    html = tpl
    for k, v in parts.items():
        html = html.replace("{{" + k + "}}", v)
    left = re.findall(r"\{\{[A-Z]+\}\}", html)
    if left:
        print("WARN unreplaced:", left)
    for name in ("ENGINE", "DECK", "FX"):
        if "</script" in parts[name].lower():
            print("WARN </script> inside", name)
    if "\r" in html:
        sys.exit("a source file has CR line endings; the build must be LF only")
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    open(out, "w", encoding="utf-8", newline="\n").write(html)
    n_slides = len(re.findall(r'<section class="slide', parts["SLIDES"]))
    print(f"built {out}: {len(html.encode('utf-8'))/1024:.0f} KB, {n_slides} slides, stamp {stamp}")

if __name__ == "__main__":
    main()
