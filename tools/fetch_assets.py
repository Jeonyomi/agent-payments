"""Download fonts (Google Fonts, OFL) and Natural Earth land polygons (public domain).
Usage: python -I fetch_assets.py <workdir>
"""
import sys, os, re, urllib.request

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
      "Chrome/131.0.0.0 Safari/537.36")

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()

FAMILIES = {
    "archivo": "https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&display=swap",
    "instrument-serif": "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&display=swap",
    "jetbrains-mono": "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@100..800&display=swap",
}

def main():
    work = sys.argv[1]
    fdir = os.path.join(work, "fonts")
    cdir = os.path.join(work, "raw-fonts-css")
    for name, url in FAMILIES.items():
        css = get(url).decode("utf-8")
        open(os.path.join(cdir, name + ".css"), "w", encoding="utf-8").write(css)
        # blocks: /* subset */ @font-face { ... }
        blocks = re.findall(r"/\*\s*([\w-]+)\s*\*/\s*@font-face\s*\{(.*?)\}", css, re.S)
        n = 0
        for subset, body in blocks:
            if subset != "latin":
                continue
            style = re.search(r"font-style:\s*(\w+)", body).group(1)
            src = re.search(r"url\((https://[^)]+\.woff2)\)", body).group(1)
            data = get(src)
            out = os.path.join(fdir, f"{name}-{style}.woff2")
            open(out, "wb").write(data)
            wght = re.search(r"font-weight:\s*([^;]+);", body)
            strch = re.search(r"font-stretch:\s*([^;]+);", body)
            print(f"font {name} {style}: {len(data)} bytes; weight={wght.group(1) if wght else None}; stretch={strch.group(1) if strch else None}")
            n += 1
        if not n:
            print("WARN no latin block for", name, "subsets:", [b[0] for b in blocks])
    land = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson"
    try:
        data = get(land)
        open(os.path.join(work, "raw-land", "ne_110m_land.geojson"), "wb").write(data)
        print("land geojson:", len(data), "bytes")
    except Exception as e:
        print("ERR land:", e)

if __name__ == "__main__":
    main()
