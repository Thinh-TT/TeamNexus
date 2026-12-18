import os
import re
import urllib.request

FONT_DIR = r"e:\TeamNexus\videos\teamnexus-demo\assets\fonts"
os.makedirs(FONT_DIR, exist_ok=True)

URL = "https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap"
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    )
}

req = urllib.request.Request(URL, headers=HEADERS)
css = urllib.request.urlopen(req).read().decode("utf-8")

blocks = re.findall(r"/\*\s*(.*?)\s*\*/\s*@font-face\s*\{(.*?)\}", css, re.S)
out_css = []
count = 0

for subset, body in blocks:
    if subset not in ("vietnamese", "latin", "latin-ext"):
        continue
    weight_match = re.search(r"font-weight:\s*(\d+)", body)
    url_match = re.search(r"url\((https://[^)]+\.woff2)\)", body)
    range_match = re.search(r"unicode-range:\s*([^;]+);", body)
    if not weight_match or not url_match:
        continue
    weight = weight_match.group(1)
    font_url = url_match.group(1)
    unicode_range = f"\n  unicode-range: {range_match.group(1).strip()};" if range_match else ""
    fname = f"be-vietnam-pro-{weight}-{subset}.woff2"
    fpath = os.path.join(FONT_DIR, fname)
    urllib.request.urlretrieve(font_url, fpath)
    out_css.append(
        f"""@font-face {{
  font-family: "Be Vietnam Pro";
  font-style: normal;
  font-weight: {weight};
  font-display: swap;
  src: url("assets/fonts/{fname}") format("woff2");{unicode_range}
}}"""
    )
    count += 1

css_path = os.path.join(FONT_DIR, "fonts.css")
with open(css_path, "w", encoding="utf-8") as f:
    f.write("\n".join(out_css) + "\n")

print(f"Downloaded {count} woff2 files -> {css_path}")
