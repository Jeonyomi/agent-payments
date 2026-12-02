"""Assemble the single-file deck.
Usage: python -I build.py <workdir> <out.html>
"""
import sys, os, base64, json, datetime, re

def read(p):
    return open(p, encoding="utf-8").read()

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
    work, out = sys.argv[1], sys.argv[2]
    src = os.path.join(work, "src")
    tpl = read(os.path.join(src, "index.template.html"))
    data = json.load(open(os.path.join(work, "data", "deck_data.json"), encoding="utf-8"))
    parts = {
        "FONTS": font_face(work),
        "CSS": read(os.path.join(src, "styles.css")),
        "SLIDES": read(os.path.join(src, "slides.html")),
        "DATA": json.dumps(data, separators=(",", ":")),
        "ENGINE": read(os.path.join(src, "engine.js")),
        "DECK": read(os.path.join(src, "deck.js")),
        "FX": read(os.path.join(src, "fx.js")),
        "BUILD": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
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
    os.makedirs(os.path.dirname(out), exist_ok=True)
    open(out, "w", encoding="utf-8", newline="\n").write(html)
    n_slides = len(re.findall(r'<section class="slide', parts["SLIDES"]))
    print(f"built {out}: {len(html.encode('utf-8'))/1024:.0f} KB, {n_slides} slides")

if __name__ == "__main__":
    main()
