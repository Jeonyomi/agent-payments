"""Build compact data blobs for the deck from the downloaded raw files.
Usage: python -I make_data.py <workdir>
Writes <workdir>/data/deck_data.json
"""
import sys, os, json, base64, datetime

def supply_series(path):
    d = json.load(open(path, encoding="utf-8"))
    rows = []
    for x in d:
        t = datetime.datetime.fromtimestamp(int(x["date"]), datetime.UTC).date()
        v = sum(x["totalCirculatingUSD"].values()) / 1e9
        rows.append((t, v))
    rows.sort()
    start = datetime.date(2018, 1, 1)
    rows = [r for r in rows if r[0] >= start]
    peak = max(rows, key=lambda r: r[1])
    last = rows[-1]
    # weekly sample, always keep the last point
    vals, dates = [], []
    for i, (t, v) in enumerate(rows):
        if (t - start).days % 7 == 0:
            dates.append(t.isoformat())
            vals.append(round(v, 2))
    if dates[-1] != last[0].isoformat():
        dates.append(last[0].isoformat())
        vals.append(round(last[1], 2))
    return {
        "start": dates[0], "stepDays": 7, "dates_last": dates[-1], "n": len(vals), "values": vals,
        "peak": {"date": peak[0].isoformat(), "value": round(peak[1], 2)},
        "last": {"date": last[0].isoformat(), "value": round(last[1], 2)},
        "marks": {k: round(next(v for t, v in rows if t.isoformat() >= k), 2) for k in
                  ["2020-01-01", "2021-01-01", "2022-05-01", "2023-01-01", "2024-01-01", "2025-01-01", "2025-07-18", "2026-01-01"]},
    }

def x402_series(path):
    d = json.load(open(path, encoding="utf-8"))
    x = d["x402"]
    return {
        "asOf": x["asOf"][:10], "totalTxs": x["totalTxs"], "totalVolume": x["totalVolume"],
        "monthly": x["monthly"],
        "chains": [[c["name"], c["txs"]] for c in x["chains"]],
        "erc8004": d["erc8004Registry"]["totalAgents"],
    }

def land_mask(path, W=360, H=180):
    g = json.load(open(path, encoding="utf-8"))
    rings = []
    for f in g["features"]:
        geom = f["geometry"]
        polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
        for poly in polys:
            for ring in poly:
                rings.append(ring)
    grid = [[0] * W for _ in range(H)]
    for r in range(H):
        lat = 90 - (r + 0.5) * 180 / H
        xs = []
        for ring in rings:
            n = len(ring)
            for i in range(n - 1):
                x1, y1 = ring[i][0], ring[i][1]
                x2, y2 = ring[i + 1][0], ring[i + 1][1]
                if (y1 > lat) != (y2 > lat):
                    xs.append(x1 + (lat - y1) * (x2 - x1) / (y2 - y1))
        xs.sort()
        for k in range(0, len(xs) - 1, 2):
            a, b = xs[k], xs[k + 1]
            c0 = int((a + 180) * W / 360 + 0.5)
            c1 = int((b + 180) * W / 360 + 0.5)
            for c in range(max(0, c0), min(W, c1)):
                grid[r][c] = 1
    bits = bytearray((W * H + 7) // 8)
    for r in range(H):
        for c in range(W):
            if grid[r][c]:
                i = r * W + c
                bits[i >> 3] |= 1 << (i & 7)
    land = sum(map(sum, grid))
    # ascii preview
    prev = []
    for r in range(0, H, 6):
        prev.append("".join("#" if sum(grid[r][c:c + 3]) >= 2 else "." for c in range(0, W, 3)))
    return {"w": W, "h": H, "b64": base64.b64encode(bytes(bits)).decode("ascii"), "landCells": land}, prev

def main():
    work = sys.argv[1]
    data = os.path.join(work, "data")
    out = {
        "supply": supply_series(os.path.join(data, "defillama_stablecoincharts_all_2026-12-01.json")),
        "x402": x402_series(os.path.join(data, "agenteconomy_data_2026-11-30.json")),
    }
    mask, prev = land_mask(os.path.join(work, "raw-land", "ne_110m_land.geojson"))
    out["land"] = mask
    json.dump(out, open(os.path.join(data, "deck_data.json"), "w", encoding="utf-8"), separators=(",", ":"))
    s = out["supply"]
    print("supply n", s["n"], "start", s["start"], "last", s["last"], "peak", s["peak"], "marks", s["marks"])
    print("x402", out["x402"]["totalTxs"], out["x402"]["totalVolume"], len(out["x402"]["monthly"]), out["x402"]["chains"][:3], out["x402"]["erc8004"])
    print("land cells", mask["landCells"], "b64 len", len(mask["b64"]))
    print("\n".join(prev))
    print("deck_data.json bytes", os.path.getsize(os.path.join(data, "deck_data.json")))

if __name__ == "__main__":
    main()
