#!/usr/bin/env python3
"""Generate crisp, anti-aliased PWA icons (any + maskable + apple-touch) and 1200x630 OGP image."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
ASSETS.mkdir(exist_ok=True)


def icon_html(size: int, maskable: bool = False, square_solid: bool = False) -> str:
    pad_scale = 0.68 if maskable else 1.0
    radius = "0" if (maskable or square_solid) else f"{int(size * 0.22)}px"
    bg = "linear-gradient(135deg, #059669 0%, #047857 48%, #064e3b 100%)"
    svg_px = int(size * pad_scale)
    return f"""<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>
*{{margin:0;padding:0;box-sizing:border-box}}
html,body{{width:{size}px;height:{size}px;overflow:hidden;background:transparent;display:grid;place-items:center}}
.frame{{width:{size}px;height:{size}px;border-radius:{radius};background:{bg};display:grid;place-items:center;position:relative}}
.frame::after{{content:"";position:absolute;inset:0;border-radius:{radius};box-shadow:inset 0 {max(1,size//64)}px {max(2,size//32)}px rgba(255,255,255,0.22)}}
</style></head><body>
<div class="frame">
  <svg width="{svg_px}" height="{svg_px}" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
    <circle cx="32" cy="32" r="20" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="3.6"/>
    <path d="M32 12 A20 20 0 1 1 14.68 42" fill="none" stroke="#ffffff" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M32 20 V32 L41 37" fill="none" stroke="#ffffff" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="32" cy="32" r="3.2" fill="#6ee7b7"/>
    <circle cx="15" cy="42" r="3.2" fill="#6ee7b7"/>
  </svg>
</div>
</body></html>"""


OG_HTML = """<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{
  width:1200px;height:630px;overflow:hidden;
  font-family:-apple-system,BlinkMacSystemFont,"Noto Sans CJK JP","Hiragino Sans","Segoe UI",Roboto,sans-serif;
  background:#0b1116;color:#f1f5f9;
}
.canvas{
  width:1200px;height:630px;padding:56px 64px;
  display:grid;grid-template-columns:1.15fr 0.85fr;gap:48px;align-items:center;
  background:radial-gradient(circle at 86% 18%, rgba(16,185,129,0.22), transparent 46%),
             radial-gradient(circle at 14% 88%, rgba(3,105,161,0.18), transparent 44%),
             #0b1116;
}
.brand{display:flex;align-items:center;gap:16px;margin-bottom:28px}
.logo{
  width:56px;height:56px;border-radius:14px;
  background:linear-gradient(135deg,#059669,#064e3b);
  display:grid;place-items:center;
  box-shadow:0 8px 24px rgba(4,120,87,0.4), inset 0 1px 0 rgba(255,255,255,0.28);
}
.bname{font-size:28px;font-weight:800;letter-spacing:0.06em;color:#f8fafc}
.title{font-size:50px;font-weight:800;line-height:1.18;letter-spacing:-0.02em;color:#ffffff;margin-bottom:20px}
.title em{font-style:normal;color:#34d399}
.desc{font-size:21px;line-height:1.6;color:#cbd5e1;margin-bottom:32px}
.chips{display:flex;flex-wrap:wrap;gap:10px}
.chip{
  padding:8px 16px;border-radius:999px;font-size:15px;font-weight:700;
  background:#121a22;border:1px solid #263442;color:#e2e8f0;
}
.mock{
  background:#121a22;border:1px solid #263442;border-radius:24px;
  padding:28px;box-shadow:0 28px 60px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.06);
  display:flex;flex-direction:column;gap:20px;
}
.mock-top{display:flex;justify-content:space-between;align-items:center;font-size:14px;color:#94a3b8}
.status{background:#0b2e23;color:#6ee7b7;padding:5px 12px;border-radius:999px;font-weight:700;font-size:13px}
.dial{
  background:#18232e;border:1px solid #263442;border-radius:16px;
  padding:24px;text-align:center;
}
.date{font-size:15px;color:#cbd5e1;font-weight:600}
.time{font-size:66px;font-weight:800;letter-spacing:-0.03em;color:#ffffff;font-variant-numeric:tabular-nums;margin-top:4px}
.time small{font-size:32px;color:#94a3b8;font-weight:700}
.btns{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.pbtn{
  border-radius:14px;padding:18px;font-weight:800;font-size:18px;
  display:flex;flex-direction:column;gap:4px;
}
.pbtn span{font-size:12px;font-weight:500;opacity:0.88}
.b-in{background:#065f46;color:#ecfdf5}
.b-out{background:#075985;color:#f0f9ff}
.b-bs{background:#78350f;color:#fffbeb}
.b-be{background:#115e59;color:#f0fdfa}
.kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.kpi{background:#18232e;border-radius:12px;padding:12px;text-align:center}
.kpi b{display:block;font-size:20px;color:#f8fafc;font-variant-numeric:tabular-nums}
.kpi span{font-size:11px;color:#94a3b8}
</style></head><body>
<div class="canvas">
  <div>
    <div class="brand">
      <div class="logo">
        <svg width="42" height="42" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="20" fill="none" stroke="rgba(255,255,255,0.3)" stroke-width="4"/>
          <path d="M32 12 A20 20 0 1 1 14.68 42" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
          <path d="M32 20 V32 L41 37" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="32" cy="32" r="3.2" fill="#6ee7b7"/>
        </svg>
      </div>
      <span class="bname">NEON TIME</span>
    </div>
    <h1 class="title">Cloud Attendance<br><em>Built for Speed.</em></h1>
    <p class="desc">My Recorder · Monthly Timecards · Shifts · Approvals<br>Article 36 Overtime &amp; 5-Day Paid Leave Compliance</p>
    <div class="chips">
      <span class="chip">Google One Tap</span>
      <span class="chip">Fullscreen PWA</span>
      <span class="chip">JA / EN / ZH / KO / VI</span>
      <span class="chip">Light &amp; Dark</span>
      <span class="chip">CSV / PDF</span>
    </div>
  </div>
  <div class="mock">
    <div class="mock-top"><span>Standard 09:00–18:00</span><span class="status">Working</span></div>
    <div class="dial">
      <div class="date">2026 / 12 / 07 · Mon</div>
      <div class="time">09:00<small>:24</small></div>
    </div>
    <div class="btns">
      <div class="pbtn b-in">Clock In<span>08:56 recorded</span></div>
      <div class="pbtn b-out">Clock Out<span>Finish shift</span></div>
      <div class="pbtn b-bs">Break Start<span>Lunch / rest</span></div>
      <div class="pbtn b-be">Break End<span>Resume</span></div>
    </div>
    <div class="kpis">
      <div class="kpi"><b>158:20</b><span>Month Total</span></div>
      <div class="kpi"><b style="color:#34d399">12:15</b><span>Overtime</span></div>
      <div class="kpi"><b>14.5d</b><span>Paid Leave</span></div>
    </div>
  </div>
</div>
</body></html>"""


def optimize_png(path: Path) -> None:
    with Image.open(path) as img:
        img.save(path, format="PNG", optimize=True, compress_level=9)


def main() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
        specs = [
            ("icon-192.png", 192, False, False, True),
            ("icon-512.png", 512, False, False, True),
            ("icon-maskable-192.png", 192, True, True, False),
            ("icon-maskable-512.png", 512, True, True, False),
            ("apple-touch-icon.png", 180, False, True, False),
        ]
        for fname, size, maskable, solid, omit_bg in specs:
            page = browser.new_page(viewport={"width": size, "height": size}, device_scale_factor=1)
            page.set_content(icon_html(size, maskable=maskable, square_solid=solid))
            out = ASSETS / fname
            page.screenshot(path=str(out), omit_background=omit_bg)
            page.close()
            optimize_png(out)
            print(f"Generated {fname} ({out.stat().st_size} bytes)")

        og_page = browser.new_page(viewport={"width": 1200, "height": 630}, device_scale_factor=1)
        og_page.set_content(OG_HTML)
        og_out = ASSETS / "og-image.png"
        og_page.screenshot(path=str(og_out))
        og_page.close()
        optimize_png(og_out)
        print(f"Generated og-image.png ({og_out.stat().st_size} bytes)")

        browser.close()


if __name__ == "__main__":
    main()
