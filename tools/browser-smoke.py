"""Install playwright, then run: python tools/browser-smoke.py."""
import os
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


site = Path(__file__).resolve().parents[1] / "site"
with ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=site)) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/"
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_EXECUTABLE"))
        for width, language in [(320,"de"), (390,"de"), (768,"de"), (1440,"de"), (1440,"en")]:
            page = browser.new_page(viewport={"width":width,"height":920}, reduced_motion="reduce")
            failures = []
            page.on("pageerror", lambda error: failures.append(str(error)))
            page.goto(url + ("?lang=en" if language == "en" else ""))
            expect(page.locator("html")).to_have_attribute("lang", language)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"Overflow at {width}px"
            comma = "," if language == "de" else "."
            expect(page.locator("#verdict-value")).to_have_text(f"38{comma}00 €")
            expect(page.locator("#qty-amount")).to_have_text(f"32{comma}00 €")
            expect(page.locator("#price-amount")).to_have_text(f"6{comma}00 €")
            page.locator("[data-finding=price]").focus()
            page.keyboard.press("Enter")
            expect(page.locator("#case-panel")).to_have_attribute("data-trace","price")
            expect(page.locator("#trace-math")).to_have_text(re.compile(r"20 kg ×"))
            if output := os.getenv("DESK_SCREENSHOTS"):
                page.screenshot(path=str(Path(output) / f"nachgezaehlt-desk-{width}-{language}.png"))
            page.locator("[data-case=produce]").click()
            expect(page.locator("#verdict-value")).to_have_text(f"0{comma}00 €")
            expect(page.locator("#delivery-rows > div")).to_have_count(2)
            expect(page.locator("#trace-math")).to_have_text("18 kg + 12 kg = 30 kg")
            page.locator("[data-case=drinks]").click()
            expect(page.locator("#verdict-value")).to_have_text("Offen" if language == "de" else "Open")
            expect(page.locator("#case-panel")).to_have_attribute("data-trace","missing")
            expect(page.locator("#trace-actions")).to_be_hidden()
            page.locator("#language").click()
            expect(page.locator("html")).to_have_attribute("lang", "en" if language == "de" else "de")
            expect(page.locator("#case-panel")).to_have_attribute("data-trace","missing")
            assert not failures, failures
            print(f"PASS: {width}px {language}, keyboard tracing, split delivery, uncertainty and language switching")
            page.close()
        browser.close()
    server.shutdown()
