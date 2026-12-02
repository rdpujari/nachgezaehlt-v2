# The invoice desk concept

This alternative homepage is separate from the first demo-first version.
It demonstrates a fictional queue with a disputed invoice, two delivery slips
matching one invoice, and an invoice that must wait because its delivery slip
is missing. Links in the examples are preselected; no production ingestion,
automatic matching, account access, uploads, credit-note tracking or invoice payment is wired up.

## View

From this repository root, run `python -m http.server 8787 --directory site`
and open `http://localhost:8787/`. Try the three cases, then select **Menge**
or **Preis** on the first invoice. Use the language switch to preview English.

## Check

Run `node checks/all.mjs`, `node tools/basic-ci.mjs`, and the browser smoke test:
`python -m pip install playwright`, `python -m playwright install chromium`,
then `python tools/browser-smoke.py`. Use `CHROMIUM_EXECUTABLE` if Chromium
is already installed elsewhere. No financial rules or expected case results change.

## The next business check

Ask a local owner to explain each state on a phone without coaching. For real
adoption, separately measure time and manual corrections across a consented
batch from two recurring suppliers. The concept does not claim that workflow
has been shipped or that fictional discrepancies represent customer savings.
