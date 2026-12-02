# Nachgezählt 2.0: demo-first slice

The landing page starts in German; use the language menu or `?lang=en` for English.
Click **Beispiel live prüfen** to check the synthetic dairy invoice. Try a preset or
change the billed quantity or price. Open a finding to see the arithmetic behind its
amount. The sample app does not read uploads; the localhost document workflow is unchanged.

## Preview

From the repository root, run `python -m http.server 8787 --directory site`.
Open <http://localhost:8787/>. This static preview does not use customer documents or a model.

## Verify

- `node checks/all.mjs`
- `node tools/basic-ci.mjs`
- `python -m pip install playwright`
- `python -m playwright install chromium`
- `python tools/browser-smoke.py`

The browser smoke test checks the 320 px and 390 px German mobile layouts and a
1440 px German and English layout. It covers the four presets, a lower-price
case, the keyboard disclosure, language persistence, the public-sample notice
and its German letter. The Python dependency is only for the test. The financial
engine and the confirmed cases are unchanged.
