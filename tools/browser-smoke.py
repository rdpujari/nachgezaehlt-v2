"""Install: python -m pip install playwright && python -m playwright install chromium.
Run: python tools/browser-smoke.py. Optional CHROMIUM_EXECUTABLE for an existing browser.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
import re
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def copyfile(self, source, outputfile):
        try:
            super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError):
            # Chromium can cancel a resource when the test immediately leaves a page.
            pass


site = Path(__file__).resolve().parents[1] / "site"
with ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=site)) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}"
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_EXECUTABLE"))
        for width, language in [(320, "de"), (390, "de"), (1440, "de"), (1440, "en")]:
            page = browser.new_page(viewport={"width": width, "height": 900}, reduced_motion="reduce")
            failures = []
            page.on("pageerror", lambda error: failures.append(str(error)))
            page.goto(url + ("/?lang=en" if language == "en" else "/"))
            expect(page.locator("html")).to_have_attribute("lang", language)
            focus = page.get_by_role("main").get_by_role(
                "link", name="Beispiel live prüfen" if language == "de" else "Try the demo", exact=True
            ).first
            focus.focus()
            page.keyboard.press("Enter")
            expect(page).to_have_url(re.compile("#try$"))
            expect(page.locator("#tryAmount")).to_have_text("38,00 €")
            qty = page.locator("#tryFindings li.q summary")
            qty.focus()
            page.keyboard.press("Enter")
            expect(page.locator("#tryFindings li.q details p")).to_contain_text("(25 kg − 20 kg)")
            expect(page.locator("#tryFindings li.q details p")).to_be_visible()
            for index, amount in [(1, "0,00 €"), (2, "30,50 €"), (3, "6,00 €"), (0, "38,00 €")]:
                page.locator("#try [data-qty]").nth(index).click()
                expect(page.locator("#tryAmount")).to_have_text(amount)
            page.locator("#tryPrice").fill("5,00")
            expect(page.locator("#tryAmount")).to_have_text("3,00 €")
            page.locator("#tryFindings li.q summary").click()
            expect(page.locator("#tryFindings li.q details p")).to_contain_text("25 kg × 5,00 €")
            if output := os.getenv("V2_SCREENSHOTS"):
                page.locator("#try [data-qty]").first.click()
                expect(page.locator("#tryAmount")).to_have_text("38,00 €")
                page.locator("#tryResult").screenshot(path=str(Path(output) / f"nach-v2-{width}-{language}-demo.png"))
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"Homepage overflow at {width}px"
            page.get_by_role("link", name="Ursprüngliches Beispiel öffnen" if language == "de" else "Open the original sample").click()
            expect(page.locator("#demoNotice")).to_be_visible()
            expect(page.locator("#documentsStep")).to_be_hidden()
            expect(page.locator("#verdict")).to_contain_text("38,00")
            expect(page.locator("#complaint")).to_have_value(re.compile(r"32,00 €[\s\S]*6,00 €"))
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"Sample app overflow at {width}px"
            assert not failures, failures
            print(f"PASS: {width}px {language}, sample outcomes, keyboard trace, no uploads, German complaint")
            page.close()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(url)
        expect(page.locator("html")).to_have_attribute("lang", "de")
        if output := os.getenv("V2_SCREENSHOTS"):
            page.screenshot(path=str(Path(output) / "nach-v2-home.png"))
        page.locator(".nav .lang-toggle").click()
        page.locator(".nav [data-lang=en]").click()
        expect(page.locator("html")).to_have_attribute("lang", "en")
        page.reload()
        expect(page.locator("html")).to_have_attribute("lang", "en")
        page.get_by_role("link", name="Open the original sample").click()
        expect(page.locator("html")).to_have_attribute("lang", "en")
        page.goto(url + "/app.html")
        expect(page.locator("#documentsStep")).to_be_visible()
        expect(page.locator("#demoNotice")).to_be_hidden()
        print("PASS: language switching and non-demo document controls")
        browser.close()
    server.shutdown()
