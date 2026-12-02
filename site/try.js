// Product page: "Try it on this invoice". The visitor changes what the dairy billed for butter and the
// real rules (match.js) check the dairy sample (demo.js) again. The invoice totals are worked out from the
// edited lines with the rules' own line amounts, as a correct invoice would print them, so the result is
// about the butter line only. The result shows the overcharge as a bar in two parts (more kilos billed than
// delivered, a higher price than agreed), taken from check() itself. Without JS, or if anything here fails,
// the section keeps the sample's result from the HTML and the inputs stay disabled.
const version = new URL(import.meta.url).search;
const { DEMOS } = await import(`./demo.js${version}`);
const { checkLine, check, findings } = await import(`./match.js${version}`);

const demo = DEMOS.find((d) => d.id === "overcharged");
if (!demo) throw new Error("Nachgezählt try-it: the dairy sample is missing");
const byId = (id) => document.getElementById(id);
const euro = (n) => `${n.toFixed(2).replace(".", ",")} €`;
const butter = demo.lines[0];

// Whole kilos and euro prices with up to 2 decimals, 0 to 99. Anything else is not a number here.
const FORMATS = { tryQty: { pattern: /^\d{1,2}$/, decimals: 0 }, tryPrice: { pattern: /^\d{1,2}([.,]\d{1,2})?$/, decimals: 2 } };
const parse = (input) => {
  const text = input.value.trim();
  return FORMATS[input.id].pattern.test(text) ? Number(text.replace(",", ".")) : null;
};

// What a correct invoice would print for these lines: the rules' net per line, VAT per rate.
function totals(lines) {
  const netByRate = new Map();
  for (const [i, l] of lines.entries()) netByRate.set(l.vatRate, (netByRate.get(l.vatRate) || 0) + checkLine(l, i).billedNetCents);
  let net = 0, vat = 0;
  for (const [rate, cents] of netByRate) { net += cents; vat += Math.round(cents * rate); }
  return { net: net / 100, vat: vat / 100, gross: (net + vat) / 100 };
}

const HEADINGS = { overcharged: "Billed too much, before VAT", "invoice maths wrong": "Totals do not add up", "check by hand": "Check by hand", ok: "Nothing to claim back" };
const presets = [...document.querySelectorAll("#try [data-qty]")];
const qtyInput = byId("tryQty");
const priceInput = byId("tryPrice");
const panel = byId("tryResult");

function run() {
  const billedQty = parse(qtyInput);
  const billedPrice = parse(priceInput);
  panel.classList.remove("ok", "idle");
  if (billedQty === null || billedPrice === null) {
    panel.classList.add("idle");
    byId("tryKicker").textContent = billedQty === null ? "Enter whole kilos from 0 to 99" : "Enter a price from 0 to 99 €";
    byId("tryAmount").textContent = "…";
    byId("tryFindings").replaceChildren();
    byId("tryBar").replaceChildren();
    markPreset(null, null);
    return;
  }
  const lines = demo.lines.map((l, i) => (i === 0 ? { ...l, billedQty, billedPrice } : l));
  const input = { lines, invoice: totals(lines) };
  const result = check(input);
  if (result.status === "ok") panel.classList.add("ok");
  byId("tryKicker").textContent = HEADINGS[result.status] || "Check by hand";
  byId("tryAmount").textContent = euro(result.overcharge);
  markPreset(billedQty, billedPrice);

  // The two parts come from check(): never below 0, and together they are the overcharge.
  const parts = [];
  if (result.status === "overcharged") {
    const lower = billedPrice < butter.agreedPrice ? [", less the lower price", ", abzüglich des niedrigeren Preises"] : ["", ""];
    const extraKg = billedQty - butter.deliveredQty;
    const perKg = euro((Math.round(billedPrice * 100) - Math.round(butter.agreedPrice * 100)) / 100);
    const qFormula = lower[0]
      ? `${billedQty} kg × ${euro(billedPrice)}/kg − ${butter.deliveredQty} kg × ${euro(butter.agreedPrice)}/kg`
      : `(${billedQty} kg − ${butter.deliveredQty} kg) × ${euro(billedPrice)}/kg`;
    const pFormula = `${Math.min(billedQty, butter.deliveredQty)} kg × (${euro(billedPrice)} − ${euro(butter.agreedPrice)})/kg`;
    if (result.quantityOvercharge > 0) parts.push(["q", result.quantityOvercharge,
      `${extraKg} kg billed but not delivered${lower[0]}`, `${extraKg} kg berechnet, aber nicht geliefert${lower[1]}`, qFormula]);
    if (result.priceOvercharge > 0) parts.push(["p", result.priceOvercharge,
      `${perKg} per kg above the agreed price`, `${perKg} pro kg über dem vereinbarten Preis`, pFormula]);
  }
  byId("tryBar").replaceChildren(...parts.map(([kind, amount]) => {
    const seg = Object.assign(document.createElement("span"), { className: kind });
    seg.style.flexGrow = String(Math.round(amount * 100));
    return seg;
  }));
  // Anything else (not expected for this sample) shows the rules' own findings, without the item name.
  const bare = (f, text) => text && text.startsWith(`${f.item}: `) ? text.slice(f.item.length + 2) : text;
  const rows = parts.length ? parts
    : result.status === "ok" ? [["", null, "Nothing on this invoice is billed too much."]]
    : findings(input).map((f) => ["", null, bare(f, f.text), bare(f, f.textDe)]);
  const findingsList = byId("tryFindings");
  const open = new Set([...findingsList.querySelectorAll("details[open]")].map((el) => el.parentElement.className));
  findingsList.replaceChildren(...rows.map(([kind, amount, text, de, formula]) => {
    const li = document.createElement("li");
    if (kind) li.className = kind;
    const label = document.createElement("span");
    if (de) label.dataset.de = de;
    label.textContent = text;
    if (amount === null) {
      li.append(label);
      return li;
    }
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.append(Object.assign(document.createElement("b"), { textContent: euro(amount) }), label);
    details.open = open.has(kind);
    details.append(summary, Object.assign(document.createElement("p"), { textContent: `${formula} = ${euro(amount)}` }));
    li.append(details);
    return li;
  }));
}

// The example that matches what is entered is shown as pressed.
function markPreset(qty, price) {
  for (const p of presets) {
    const on = qty !== null && Number(p.dataset.qty) === qty && Number(p.dataset.price.replace(",", ".")) === price;
    p.setAttribute("aria-pressed", String(on));
  }
}

for (const p of presets) {
  p.addEventListener("click", () => {
    qtyInput.value = p.dataset.qty;
    priceInput.value = p.dataset.price;
    run();
  });
}

for (const button of document.querySelectorAll("#try [data-for]")) {
  button.addEventListener("click", () => {
    const input = byId(button.dataset.for);
    const { decimals } = FORMATS[input.id];
    // Start from what is typed, kept inside 0 to 99, so a typed 150 steps down from 99, not from 0.
    const typed = Number(input.value.trim().replace(",", "."));
    const now = Number.isFinite(typed) ? Math.min(99, Math.max(0, typed)) : 0;
    const next = Math.min(99, Math.max(0, Math.round((now + Number(button.dataset.step)) * 100) / 100));
    input.value = next.toFixed(decimals).replace(".", ",");
    run();
  });
}
for (const input of [qtyInput, priceInput]) input.addEventListener("input", run);
run();
for (const el of document.querySelectorAll("#try [disabled]")) el.disabled = false;
