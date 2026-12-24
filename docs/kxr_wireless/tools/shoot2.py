"""shoot2.py <url> <out.png> <action> [wait]; action: stick|robotview|none"""
import sys
from playwright.sync_api import sync_playwright
url, out, action = sys.argv[1:4]
wait = int(sys.argv[4]) if len(sys.argv) > 4 else 3000
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="ja-JP")
    pg.goto(url); pg.wait_for_timeout(wait)
    if action == "stick":
        c = pg.query_selector("canvas"); bb = c.bounding_box()
        cx, cy = bb["x"] + bb["width"]/2, bb["y"] + bb["height"]/2
        pg.mouse.move(cx, cy); pg.mouse.down()
        for i in range(1, 11):
            pg.mouse.move(cx + 3.5*i, cy - 8*i); pg.wait_for_timeout(30)
        pg.wait_for_timeout(800)
        pg.screenshot(path=out, clip={"x": 0, "y": 0, "width": 390, "height": 420})
    elif action == "robotview":
        cards = pg.query_selector_all(".card")
        pg.screenshot(path=out.replace(".png", "_grid.png"), full_page=True)
        if cards:
            cards[0].click(); pg.wait_for_timeout(45000)
        pg.screenshot(path=out, full_page=True)
    else:
        pg.screenshot(path=out, full_page=True)
    b.close()
