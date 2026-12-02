import { check } from "./match.js";

const cases = {
  dairy: { supplier: ["Molkerei","Dairy supplier"], item: ["Butter","Butter"], id: "1187",
    ordered:20, agreed:6.1, deliveries:[["LS-5521",20]], billed:25, price:6.4, unit:"kg", order:"BE-5521" },
  produce: { supplier:["Gemüsehändler","Produce supplier"], item:["Kartoffeln","Potatoes"], id:"2412",
    ordered:30, agreed:2.4, deliveries:[["LS-2441",18],["LS-2450",12]], billed:30, price:2.4, unit:"kg", order:"BE-2441" },
  drinks: { supplier:["Getränkehändler","Drinks supplier"], item:["Apfelschorle","Apple spritzer"], id:"0872",
    ordered:48, agreed:1.2, deliveries:[], billed:48, price:1.2, unit:"L", order:"BE-0872" }
};

const copy = {
  title:["Nachgezählt · Stimmt die Lieferantenrechnung?","Nachgezählt · Is the invoice right?"],
  issued:["Netto zu viel berechnet","Overcharged, before VAT"],
  matched:["Keine Abweichung im Beispiel","No discrepancy in the sample"],
  missing:["Noch nicht geprüft","Not yet verified"],
  notAvailable:["Offen","Open"],
  waiting:["Lieferschein fehlt","Delivery slip missing"],
  missingProof:["Die Lieferung lässt sich ohne Lieferschein nicht bestätigen.","Without a delivery slip, we cannot verify the delivery."],
  next:["Nächster Schritt: Lieferschein ergänzen.","Next step: add the delivery slip."],
  split:["Zwei Lieferscheine decken zusammen die Rechnung ab.","Two delivery slips cover the billed quantity."],
  received:["Erhalten","Received"],
  qty:["{n} {unit} berechnet, aber nicht geliefert.","{n} {unit} billed but not delivered."],
  price:["Der berechnete Einzelpreis ist höher als vereinbart.","The billed unit price is higher than agreed."],
  documents:["Belege","Documents"],
  findings:["Abweichung auswählen","Select a discrepancy"]
};
const q = (id) => document.getElementById(id);
const show = (id, value) => { q(id).textContent = value; };
const originals = new Map([...document.querySelectorAll("[data-en]")].map((el) => [el, el.innerHTML]));
let lang = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "de";
let activeCase = "dairy";
let activeFinding = "qty";
const tr = (pair) => pair[lang === "en" ? 1 : 0];
const txt = (key) => tr(copy[key]);
// Use the same cent-rounding rules as the existing tool. The example links are deliberately preselected.
const decimals = (val) => new Intl.NumberFormat(lang === "de" ? "de-DE" : "en-IE", {
  minimumFractionDigits:2, maximumFractionDigits:2
}).format(val);
const money = (val) => decimals(val) + " €";
const measure = (v, unit) => v + " " + unit;
const unitPrice = (v, unit) => money(v) + "/" + unit;

function renderTrace(f, delivered, result) {
  let reason;
  let arithmetic;
  if (delivered === null) {
    reason = txt("missingProof");
    arithmetic = txt("next");
  } else if (result.status === "ok") {
    reason = txt("split");
    arithmetic = f.deliveries.map((entry) => measure(entry[1], f.unit)).join(" + ") + " = " + measure(f.billed, f.unit);
  } else if (activeFinding === "price") {
    reason = txt("price");
    arithmetic = measure(Math.min(f.billed, delivered), f.unit) + " × (" + decimals(f.price) + " − " + decimals(f.agreed) + ") €/" + f.unit + " = " + money(result.priceOvercharge);
  } else {
    reason = txt("qty").replace("{n}", String(f.billed - delivered)).replace("{unit}", f.unit);
    arithmetic = "(" + measure(f.billed, f.unit) + " − " + measure(delivered, f.unit) + ") × " + unitPrice(f.price, f.unit) + " = " + money(result.quantityOvercharge);
  }
  show("trace-why", reason);
  show("trace-math", arithmetic);
  q("case-panel").dataset.trace = delivered === null ? "missing" : result.status === "ok" ? "qty" : activeFinding;
  for (const button of document.querySelectorAll("[data-finding]")) {
    button.setAttribute("aria-pressed", String(button.dataset.finding === activeFinding));
  }
}

function renderCase() {
  const f = cases[activeCase];
  const delivered = f.deliveries.length ? f.deliveries.reduce((sum, entry) => sum + entry[1], 0) : null;
  const line = { item:tr(f.item), orderedQty:f.ordered, agreedPrice:f.agreed,
    deliveredQty:delivered, billedQty:f.billed, billedPrice:f.price, vatRate:.07,
    orderUnit:f.unit, deliveryUnit:f.unit, invoiceUnit:f.unit };
  // Net/VAT/gross here are source data, not inferred from the comparison itself.
  const sourceTotals = {
    dairy:{net:160,vat:11.2,gross:171.2},
    produce:{net:72,vat:5.04,gross:77.04},
    drinks:{net:57.6,vat:4.03,gross:61.63}
  };
  const result = check({ lines:[line], invoice:sourceTotals[activeCase] });
  const tone = delivered === null ? "missing" : result.status === "ok" ? "clear" : "issue";
  q("verdict").dataset.tone = tone;
  show("verdict-label", txt(tone === "clear" ? "matched" : tone === "missing" ? "missing" : "issued"));
  show("verdict-value", delivered === null ? txt("notAvailable") : money(result.overcharge));
  show("case-ref", "RE-" + f.id + " / " + tr(f.supplier).toUpperCase());
  show("item-title", tr(f.item));
  show("order-ref", f.order);
  show("order-qty", measure(f.ordered, f.unit));
  show("order-price", unitPrice(f.agreed,f.unit));
  show("invoice-ref", "RE-" + f.id);
  show("billed-qty", measure(f.billed,f.unit));
  show("billed-price", unitPrice(f.price,f.unit));
  show("delivery-ref", f.deliveries.length === 1 ? f.deliveries[0][0] : f.deliveries.length ? (lang === "de" ? "2 Belege" : "2 slips") : "—");
  const rows = f.deliveries.length ? f.deliveries.map(([ref, qty]) => [f.deliveries.length === 1 ? txt("received") : ref, measure(qty,f.unit)]) : [[txt("waiting"),"—"]];
  q("delivery-rows").replaceChildren(...rows.map(([name,value]) => {
    const row = document.createElement("div"); row.dataset.proof = "qty";
    const term = document.createElement("dt"); term.textContent = name;
    const def = document.createElement("dd"); def.textContent = value;
    row.append(term,def); return row;
  }));
  q("trace-actions").hidden = tone !== "issue";
  show("qty-amount", money(result.quantityOvercharge));
  show("price-amount", money(result.priceOvercharge));
  for (const button of document.querySelectorAll("[data-case]")) button.setAttribute("aria-pressed", String(button.dataset.case === activeCase));
  renderTrace(f, delivered, result);
}

function renderLanguage() {
  document.documentElement.lang = lang;
  document.title = txt("title");
  for (const [el, original] of originals) {
    if (lang === "en") {
      el.textContent = el.dataset.en;
    } else {
      el.innerHTML = original;
    }
  }
  show("language", lang === "en" ? "DE" : "EN");
  q("language").setAttribute("aria-label", lang === "en" ? "Auf Deutsch umstellen" : "Switch to English");
  q("documents").setAttribute("aria-label", txt("documents"));
  q("trace-actions").setAttribute("aria-label", txt("findings"));
  q("legal").href = (location.protocol === "file:" ? "https://rdpujari.github.io/nachgezaehlt/" : "") + "impressum.html?lang=" + lang;
  renderCase();
}

for (const button of document.querySelectorAll("[data-case]")) {
  button.addEventListener("click", () => { activeCase = button.dataset.case; activeFinding = "qty"; renderCase(); });
}
for (const button of document.querySelectorAll("[data-finding]")) {
  button.addEventListener("click", () => { activeFinding = button.dataset.finding; renderCase(); });
}
q("language").addEventListener("click", () => {
  lang = lang === "de" ? "en" : "de";
  if (location.protocol !== "file:") {
    const url = new URL(location.href);
    url.searchParams.set("lang", lang);
    history.replaceState(null, "", url);
  }
  renderLanguage();
});
renderLanguage();
