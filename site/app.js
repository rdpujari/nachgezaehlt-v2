// The rules and samples load with the same fresh version as this file, so a browser never mixes in old copies.
const version = new URL(import.meta.url).search;
const { check, checkLine, findings, recallPrices, pricesToRemember, priceKey } = await import(`./match.js${version}`);
const { DEMOS } = await import(`./demo.js${version}`);
const { letterPdf } = await import(`./letterpdf.js${version}`);

const byId = (id) => document.getElementById(id);
const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
// What a screen reader says for each input (the column names; German comes from i18n.js).
const LABELS = { item: "Item", orderedQty: "Ordered", orderUnit: "Order unit", agreedPrice: "Agreed €", deliveredQty: "Delivered",
  deliveryUnit: "Delivery note unit", billedQty: "Billed", invoiceUnit: "Invoice unit", billedPrice: "Billed €", vatRate: "VAT rate" };
const FIELDS = [
  ["item", "text"], ["orderedQty", "num"], ["orderUnit", "text"], ["agreedPrice", "num"],
  ["deliveredQty", "num"], ["deliveryUnit", "text"], ["billedQty", "num"], ["invoiceUnit", "text"],
  ["billedPrice", "num"], ["vatRate", "num"],
];
let aiOnline = false;
let aiLetter = false;

function showError(message) {
  const el = byId("error");
  el.textContent = message;
  el.hidden = !message;
}

// Prices show at least 2 decimals (6,10 not 6,1) without cutting 0,285 € to 0,29 €.
function money(value) {
  if (typeof value !== "number") return value ?? "";
  const decimals = (String(value).split(".")[1] || "").length;
  return value.toFixed(Math.max(2, Math.min(decimals, 4)));
}

// After a check, mark the cells the rules found wrong. The marks come from checkLine, so the rules decide.
function markCells(lines) {
  const rows = [...byId("lines").tBodies[0].rows];
  for (const input of byId("lines").querySelectorAll("input")) input.classList.remove("off", "hand");
  lines.forEach((line, i) => {
    const r = checkLine(line, i);
    const cell = (key) => rows[i].querySelector(`input[data-key="${key}"]`);
    if (r.quantityCents > 0) ["deliveredQty", "billedQty"].forEach((k) => cell(k).classList.add("off"));
    if (r.priceCents > 0) ["agreedPrice", "billedPrice"].forEach((k) => cell(k).classList.add("off"));
    if (r.byHand) cell("item").classList.add("hand");
  });
}

function addRow(line = {}) {
  const tr = document.createElement("tr");
  for (const [key, kind] of FIELDS) {
    const td = document.createElement("td");
    const input = document.createElement("input");
    input.dataset.key = key;
    input.type = kind === "num" ? "number" : "text";
    // Billed quantity or price may be negative on a credit or deposit-return line.
    if (kind === "num") { input.step = "any"; if (key !== "billedQty" && key !== "billedPrice") input.min = "0"; }
    input.value = key === "agreedPrice" || key === "billedPrice" ? money(line[key]) : line[key] ?? "";
    input.addEventListener("input", () => input.classList.remove("off", "hand"));
    if (key === "agreedPrice") {
      if (line.agreedFrom) markRemembered(input, line.agreedFrom);
      // Changing or clearing a remembered price is the owner's choice: it is not filled again for this line.
      input.addEventListener("input", () => { if (input.dataset.from) input.dataset.noMemory = "1"; forget(input); updateMemoNote(); });
    }
    input.setAttribute("aria-label", LABELS[key]);
    td.append(input);
    tr.append(td);
  }
  const td = document.createElement("td");
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "quiet small";
  remove.textContent = "×";
  remove.setAttribute("aria-label", "Remove line");
  remove.addEventListener("click", () => { tr.remove(); byId("resultStep").hidden = true; });
  td.append(remove);
  tr.append(td);
  byId("lines").tBodies[0].append(tr);
}

function setLines(lines, invoice) {
  byId("lines").tBodies[0].replaceChildren();
  lines.forEach(addRow);
  for (const key of ["net", "vat", "gross"]) byId(key).value = typeof invoice?.[key] === "number" ? invoice[key].toFixed(2) : "";
  byId("resultStep").hidden = true;
  applyMemory();
}

function readLines() {
  return [...byId("lines").tBodies[0].rows].map((tr) => {
    const line = {};
    for (const input of tr.querySelectorAll("input")) {
      const kind = FIELDS.find(([k]) => k === input.dataset.key)[1];
      const raw = input.value.trim();
      line[input.dataset.key] = kind === "num" ? (raw === "" ? null : Number(raw)) : raw || null;
      if (input.dataset.from) line.agreedFrom = JSON.parse(input.dataset.from);
    }
    return line;
  });
}

// The check uses the lines table, never the document text. When a document changes after the table was
// filled, the table is out of date: say so, and do not check until the lines are read again or corrected.
let documentsChanged = false;
// What the documents looked like when the lines were last filled from them (sample or extraction).
let linesFrom = "";
function documentsNow() {
  const file = byId("deliveryImage").files[0];
  return JSON.stringify([byId("orderText").value, byId("deliveryText").value, byId("invoiceText").value, file ? [file.name, file.size, file.lastModified] : null]);
}
function markDocumentsChanged(changed) {
  documentsChanged = changed;
  const note = byId("staleNote");
  note.hidden = !changed;
  if (!changed && byId("error").textContent === note.textContent) showError("");
  if (changed) {
    byId("resultStep").hidden = true;
    for (const input of byId("lines").querySelectorAll("input")) input.classList.remove("off", "hand");
    note.textContent = aiOnline
      ? "The documents changed. Click Run check to read them again and review the new lines, or correct the lines below."
      : "The documents changed. This online demo cannot read them. Change the numbers in the lines below.";
  }
}

// Counts loaded invoices (samples and new checks), so a late letter draft for an earlier invoice is dropped.
let invoiceNo = 0;

function loadDemo(demo) {
  invoiceNo += 1;
  setParty(demo.supplier, demo.invoiceNumber);
  byId("orderText").value = demo.orderText;
  byId("deliveryText").value = demo.deliveryText;
  byId("invoiceText").value = demo.invoiceText;
  for (const [input, label, text] of UPLOADS) { byId(input).value = ""; byId(label).textContent = text; }
  byId("readNotes").replaceChildren();
  setLines(demo.lines, demo.invoice);
  if (demo.note) byId("readNotes").replaceChildren(Object.assign(document.createElement("li"), { textContent: demo.note }));
  showError("");
  linesFrom = documentsNow();
  markDocumentsChanged(false);
}

// A new check starts from empty documents, uploads, lines and result, without reloading the page.
function clearAll() {
  loadDemo({ supplier: "", invoiceNumber: "", orderText: "", deliveryText: "", invoiceText: "", lines: [], invoice: null });
  addRow();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// Supplier and invoice number for the letter: shown in the form, so the owner can correct them.
function setParty(supplier, invoiceNumber) {
  byId("supplierName").value = supplier || "";
  byId("invoiceNumber").value = invoiceNumber || "";
}

function party() {
  return { supplier: byId("supplierName").value.trim(), invoiceNumber: byId("invoiceNumber").value.trim() };
}

function template(found) {
  const current = party();
  const ref = current.invoiceNumber ? `Ihrer Rechnung ${current.invoiceNumber}` : "Ihrer letzten Rechnung";
  return [
    ...(current.supplier ? [`An: ${current.supplier}`, ""] : []),
    "Sehr geehrte Damen und Herren,",
    "",
    `beim Abgleich ${ref} mit unserer Bestellung und dem Lieferschein ist uns Folgendes aufgefallen:`,
    ...found.map((f) => `- ${f.textDe}`),
    "",
    "Bitte senden Sie uns eine korrigierte Rechnung. Vielen Dank.",
    "",
    "Mit freundlichen Grüßen",
  ].join("\n");
}

function runCheck() {
  showError("");
  try {
    const input = {
      supplier: party().supplier,
      lines: readLines(),
      invoice: Object.fromEntries(["net", "vat", "gross"].map((k) => [k, byId(k).value.trim() === "" ? null : Number(byId(k).value)])),
    };
    if (input.lines.some((l) => typeof l.vatRate === "number" && l.vatRate >= 1)) {
      throw new Error("VAT is a decimal: type 0.07 for 7 % and 0.19 for 19 %.");
    }
    if (documentsChanged) throw new Error(byId("staleNote").textContent);
    const result = check(input);
    markCells(input.lines);
    const found = findings(input);
    const verdict = byId("verdict");
    verdict.className = `verdict ${result.status.replace(/ /g, "-")}`;
    verdict.textContent =
      result.status === "overcharged"
        ? `${euro.format(result.overcharge)} too much on this invoice.` +
          (result.linesToCheckByHand > 0 || result.invoiceMathsOk === false ? " More to check below." : "")
      : result.status === "invoice maths wrong"
        ? "The invoice does not add up. Check the totals and VAT." + (result.linesToCheckByHand > 0 ? " More to check below." : "")
      : result.status === "check by hand" ? "Some of this invoice cannot be compared. Check the lines below by hand."
      : "This invoice matches the order and the delivery note.";
    const list = byId("findings");
    list.replaceChildren(...found.map((f) => { const li = Object.assign(document.createElement("li"), { textContent: f.text }); li.dataset.kind = f.kind; li.dataset.de = f.textDe; return li; }));
    const complaintNeeded = result.status === "overcharged" || result.status === "invoice maths wrong";
    // The letter only states what was found to be wrong; lines to check by hand stay with the owner.
    byId("complaint").value = complaintNeeded ? template(found.filter((f) => f.kind !== "by hand")) : "";
    byId("letterCard").hidden = !complaintNeeded;
    for (const id of ["sendMail", "sendWhatsApp", "downloadPdf", "copy"]) byId(id).classList.remove("chosen");
    byId("writeAi").hidden = !aiLetter || !complaintNeeded;
    showMemoryChoices(input);
    byId("resultStep").hidden = false;
    byId("resultStep").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (problem) {
    byId("resultStep").hidden = true;
    for (const input of byId("lines").querySelectorAll("input")) input.classList.remove("off", "hand");
    showError(problem.message);
  }
}

// Each document card has an upload. A text file or an e-invoice (.txt, .xml) goes into the box as text, so the owner
// sees what Claude reads; only a delivery-note photo stays a file and is sent as an image.
const UPLOADS = [
  ["orderFile", "orderFileName", "Upload a text file (.txt)"],
  ["deliveryImage", "photoName", "Upload a photo or file (.jpg, .png, .txt, .xml)"],
  ["invoiceFile", "invoiceFileName", "Upload an e-invoice or text file (.xml, .txt)"],
];
const TEXT_BOX = { orderFile: "orderText", deliveryImage: "deliveryText", invoiceFile: "invoiceText" };
const MAX_TEXT_FILE = 1024 * 1024;
const PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

async function useUpload(inputId) {
  const [, labelId, emptyText] = UPLOADS.find(([id]) => id === inputId);
  const input = byId(inputId);
  const file = input.files[0];
  if (!file) { byId(labelId).textContent = emptyText; return; }
  if (inputId === "deliveryImage" && PHOTO_TYPES.includes(file.type)) { byId(labelId).textContent = `${file.name} (read instead of the text above)`; return; }
  input.value = "";
  // A rejected file changes no document: the out-of-date check runs again without it.
  const reject = (message) => {
    byId(labelId).textContent = emptyText;
    showError(message);
    markDocumentsChanged(documentsNow() !== linesFrom);
  };
  if (!/\.(txt|xml)$/i.test(file.name)) return reject(inputId === "deliveryImage"
    ? `${file.name}: add a photo (.jpg, .png, .webp, .gif) or a .txt or .xml file.`
    : `${file.name}: only .txt and .xml files can be added.`);
  if (file.size > MAX_TEXT_FILE) return reject(`${file.name} is over 1 MB.`);
  const box = byId(TEXT_BOX[inputId]);
  box.value = await file.text();
  byId(labelId).textContent = `${file.name} added as text`;
  showError("");
  box.dispatchEvent(new Event("input", { bubbles: true }));
}

function fileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("The photo could not be opened."));
    reader.readAsDataURL(file);
  });
}

async function post(url, data) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json;
}

async function readWithClaude() {
  showError("");
  const button = byId("read");
  button.disabled = true;
  button.textContent = "Reading…";
  // While Claude reads, the lines and Run check are locked, so no hand correction is overwritten by the reading.
  byId("check").disabled = true;
  const lineInputs = [
    ...byId("lines").querySelectorAll("input, button"),
    ...byId("demos").querySelectorAll("button"),
    ...["addLine", "net", "vat", "gross", "supplierName", "invoiceNumber", "newCheck", "nextCheck"].map(byId),
  ];
  for (const el of lineInputs) el.disabled = true;
  try {
    const file = byId("deliveryImage").files[0];
    // The lines answer the documents as they are now. A document edited while Claude reads keeps them out of date.
    const sent = documentsNow();
    const reading = await post("/api/read", {
      orderText: byId("orderText").value,
      deliveryText: byId("deliveryText").value,
      deliveryImage: file ? await fileAsDataUrl(file) : null,
      invoiceText: byId("invoiceText").value,
    });
    setParty(reading.supplier, reading.invoiceNumber);
    setLines(reading.lines, reading.invoice);
    linesFrom = sent;
    markDocumentsChanged(documentsNow() !== sent);
    byId("readNotes").replaceChildren(...reading.notes.map((n) => Object.assign(document.createElement("li"), { textContent: n })));
  } catch (problem) {
    showError(problem.message);
  } finally {
    button.disabled = !aiOnline;
    button.textContent = "Read the papers";
    byId("check").disabled = false;
    for (const el of lineInputs) el.disabled = false;
  }
}

async function writeWithClaude() {
  showError("");
  const button = byId("writeAi");
  button.disabled = true;
  button.textContent = "Drafting…";
  const draftFor = invoiceNo;
  try {
    const input = {
      lines: readLines(),
      invoice: Object.fromEntries(["net", "vat", "gross"].map((k) => [k, byId(k).value.trim() === "" ? null : Number(byId(k).value)])),
    };
    const { text } = await post("/api/complaint", {
      ...party(),
      findings: findings(input).filter((f) => f.kind !== "by hand").map((f) => f.textDe),
      language: "de",
    });
    if (draftFor === invoiceNo) byId("complaint").value = text;
  } catch (problem) {
    if (draftFor === invoiceNo) showError(problem.message);
  } finally {
    button.disabled = false;
    button.textContent = "Rewrite with AI";
  }
}

const onlineDemo = location.hostname.endsWith(".github.io") || new URLSearchParams(location.search).get("demo") === "1";
if (onlineDemo) {
  byId("demoNotice").hidden = false;
  byId("documentsStep").hidden = true;
}

async function detectAi() {
  try {
    // The public demo deliberately does not use document processing.
    if (onlineDemo) throw new Error("online demo");
    const res = await fetch("/api/status");
    const status = res.ok ? await res.json() : {};
    aiOnline = status.ai === true;
    aiLetter = status.letter === true;
  } catch {
    aiOnline = false;
  }
  byId("read").disabled = !aiOnline;
  byId("aiNote").textContent = aiOnline
    ? "The papers are read into lines. You check them, then fixed rules run the check."
    : "Reading papers works in Nachgezählt on your own computer. Here, pick a sample or type the lines yourself.";
}

for (const demo of DEMOS) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "quiet";
  b.textContent = demo.title;
  b.addEventListener("click", () => loadDemo(demo));
  byId("demos").append(b);
}
byId("newCheck").addEventListener("click", clearAll);
byId("nextCheck").addEventListener("click", clearAll);
byId("addLine").addEventListener("click", () => { addRow(); byId("resultStep").hidden = true; });
// Any change to the lines or the invoice fields makes the shown result old: hide it until the next check.
for (const id of ["lines", "net", "vat", "gross", "supplierName", "invoiceNumber"]) {
  byId(id).addEventListener("input", () => { byId("resultStep").hidden = true; });
}
// Correcting a line by hand means the owner has taken over the lines from the documents.
byId("lines").addEventListener("input", () => { linesFrom = documentsNow(); markDocumentsChanged(false); });
for (const id of ["orderText", "deliveryText", "invoiceText", "deliveryImage"]) {
  const event = id === "deliveryImage" ? "change" : "input";
  byId(id).addEventListener(event, () => markDocumentsChanged(documentsNow() !== linesFrom));
}
for (const [id] of UPLOADS) byId(id).addEventListener("change", () => useUpload(id));
// Changed documents are read again before the check, so the answer always follows what the documents say now.
byId("check").addEventListener("click", async () => {
  if (documentsChanged && aiOnline) {
    await readWithClaude();
    // The owner reviews the new lines before any result: the check runs on the next click.
    if (!documentsChanged && byId("error").textContent === "") {
      const note = byId("staleNote");
      note.textContent = "The lines were read again from the changed documents. Review them below, then click Run check.";
      note.hidden = false;
      byId("lines").scrollIntoView({ behavior: "smooth", block: "center" });
    }
    return;
  }
  byId("staleNote").hidden = !documentsChanged;
  runCheck();
});
byId("read").addEventListener("click", readWithClaude);
byId("writeAi").addEventListener("click", writeWithClaude);
// Sending the letter: each button only opens the owner's own app with the letter filled in, or saves a file.
// Nothing leaves the page by itself; the owner picks the supplier and presses send. The letter text is the
// one in the box, so any change the owner made goes with it.
const letterText = () => byId("complaint").value;
// All four buttons start alike; the one the owner last used is shown as chosen (blue).
const LETTER_BUTTONS = ["sendMail", "sendWhatsApp", "downloadPdf", "copy"];
for (const id of LETTER_BUTTONS) {
  byId(id).addEventListener("click", () => {
    for (const other of LETTER_BUTTONS) byId(other).classList.toggle("chosen", other === id);
  });
}
const letterSubject = () => {
  const { invoiceNumber } = party();
  return invoiceNumber ? `Reklamation zu Ihrer Rechnung ${invoiceNumber}` : "Reklamation zu Ihrer Rechnung";
};
byId("sendMail").addEventListener("click", () => {
  const body = letterText().replace(/\r?\n/g, "\r\n");
  location.href = `mailto:?subject=${encodeURIComponent(letterSubject())}&body=${encodeURIComponent(body)}`;
});
byId("sendWhatsApp").addEventListener("click", () => {
  window.open(`https://wa.me/?text=${encodeURIComponent(letterText())}`, "_blank", "noopener");
});
byId("downloadPdf").addEventListener("click", () => {
  const { invoiceNumber } = party();
  const name = `Reklamation${invoiceNumber ? "-" + invoiceNumber.replace(/[^\w.-]+/g, "_") : ""}.pdf`;
  const url = URL.createObjectURL(new Blob([letterPdf(letterText())], { type: "application/pdf" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
byId("copy").addEventListener("click", async () => {
  const button = byId("copy");
  try {
    await navigator.clipboard.writeText(letterText());
    button.textContent = "Copied";
  } catch {
    showError("The letter could not be copied. Select the text and copy it by hand.");
    return;
  }
  setTimeout(() => { button.textContent = "Copy"; }, 2000);
});

// ---- Price memory ----
// Prices the owner chose to remember, kept only in this browser (local storage) and never sent anywhere.
// Nothing is stored until the owner clicks "Remember ticked prices". The rules in match.js decide which
// prices are remembered and where a remembered price is used; here they are only shown, stored and loaded.
// Without storage (a private window, blocked site data) the check works the same, only nothing is kept.
const MEMORY_KEY = "nachgezaehlt.prices.v1";
const MEMORY_MAX = 5000;
const MEMORY_FILE_MAX = 1024 * 1024;
const text = (value, max) => typeof value === "string" && value.trim() !== "" && value.length <= max;

// Only well-formed entries are kept: from storage and from a loaded file alike, nothing else is trusted.
function validEntries(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((e) => e && typeof e === "object"
    && text(e.supplier, 200) && text(e.item, 200) && text(e.unit, 40)
    && typeof e.price === "number" && Number.isFinite(e.price) && e.price >= 0 && e.price <= 1000000
    && (e.savedOn === null || e.savedOn === undefined || /^\d{4}-\d{2}-\d{2}$/.test(e.savedOn))
    && (e.invoiceNumber === null || e.invoiceNumber === undefined || text(e.invoiceNumber, 100))
    && (e.source === "agreed" || e.source === "accepted"))
    .slice(0, MEMORY_MAX)
    .map((e) => ({ supplier: e.supplier.trim(), item: e.item.trim(), unit: e.unit.trim(), price: e.price,
      savedOn: e.savedOn || null, invoiceNumber: e.invoiceNumber ? e.invoiceNumber.trim() : null, source: e.source }));
}

function loadMemory() {
  try {
    const raw = localStorage.getItem(MEMORY_KEY);
    return raw ? validEntries(JSON.parse(raw).prices) : [];
  } catch {
    return [];
  }
}

function storeMemory(entries) {
  try {
    if (entries.length === 0) localStorage.removeItem(MEMORY_KEY);
    else localStorage.setItem(MEMORY_KEY, JSON.stringify({ version: 1, prices: entries }));
    return true;
  } catch {
    return false;
  }
}

let memory = loadMemory();
const entryKey = (e) => priceKey(e.supplier, e.item, e.unit);

// New entries replace older ones for the same supplier, item and unit.
function addToMemory(entries) {
  const byKey = new Map(memory.map((e) => [entryKey(e), e]));
  // Delete first, so an updated price counts as the newest when the memory is full.
  for (const e of entries) { byKey.delete(entryKey(e)); byKey.set(entryKey(e), e); }
  const next = [...byKey.values()].slice(-MEMORY_MAX);
  if (!storeMemory(next)) return false;
  memory = next;
  showMemory();
  return true;
}

const priceText = (p) => `${money(p).replace(".", ",")} €`;
const dateText = (iso) => (iso ? iso.split("-").reverse().join(".") : "");
const today = () => new Date().toLocaleDateString("sv-SE");

// Blue is not the only sign: the field also says where its price came from, for screen readers.
function markRemembered(input, from) {
  input.dataset.from = JSON.stringify(from);
  input.classList.add("memo");
  input.setAttribute("title", "From your price memory");
  input.setAttribute("aria-describedby", "memoNote");
}
function forget(input) {
  delete input.dataset.from;
  input.classList.remove("memo");
  input.removeAttribute("title");
  input.removeAttribute("aria-describedby");
}

// Fills the empty agreed prices the memory has for this supplier. resetRows: rows whose remembered price may
// no longer fit; their remembered price is taken out first. newLine: the supplier, item or unit changed, so the
// owner's earlier choice to clear a remembered price no longer applies either.
function applyMemory(resetRows = [], { newLine = true } = {}) {
  const rows = [...byId("lines").tBodies[0].rows];
  for (const tr of resetRows) {
    const cell = tr.querySelector('input[data-key="agreedPrice"]');
    if (!cell) continue;
    if (newLine) delete cell.dataset.noMemory;
    if (cell.dataset.from) { cell.value = ""; forget(cell); byId("resultStep").hidden = true; }
  }
  let filled;
  try {
    filled = recallPrices({ supplier: party().supplier, lines: readLines(), priceMemory: memory });
  } catch {
    filled = [];
  }
  filled.forEach((line, i) => {
    const cell = rows[i].querySelector('input[data-key="agreedPrice"]');
    if (!line.agreedFrom || cell.dataset.from || cell.dataset.noMemory) return;
    cell.value = money(line.agreedPrice);
    markRemembered(cell, line.agreedFrom);
    cell.classList.remove("off", "hand");
    byId("resultStep").hidden = true;
  });
  updateMemoNote();
}

function updateMemoNote() {
  byId("memoNote").hidden = !byId("lines").querySelector("input.memo");
}

// After a check: the prices this invoice can add to the memory. Agreed prices are ticked; a billed price
// without an agreed one is unticked, and ticking it means the owner says the billed price is right.
let memoryInput = null;
function showMemoryChoices(input) {
  memoryInput = input;
  const list = byId("memoryChoices");
  const status = byId("memoryStatus");
  status.textContent = "";
  let all = [];
  try {
    all = pricesToRemember({ ...input, acceptedLines: input.lines.map((_, i) => i) });
  } catch {
    all = [];
  }
  const hasPrices = input.lines.some((l) => !l.agreedFrom && (typeof l.agreedPrice === "number" || l.billedPrice > 0));
  byId("memoryCard").hidden = all.length === 0 && !(hasPrices && !input.supplier);
  byId("remember").hidden = all.length === 0;
  list.replaceChildren(...all.map((e) => {
    const li = document.createElement("li");
    const label = document.createElement("label");
    const box = Object.assign(document.createElement("input"), { type: "checkbox", checked: e.source === "agreed" });
    box.dataset.source = e.source;
    box.dataset.index = String(e.index);
    box.dataset.key = entryKey(e);
    const what = Object.assign(document.createElement("span"), { textContent: `${e.item}: ${priceText(e.price)} per ${e.unit}` });
    what.dataset.de = `${e.item}: ${priceText(e.price)} pro ${e.unit}`;
    const why = Object.assign(document.createElement("span"), {
      className: "muted",
      textContent: e.source === "agreed" ? "agreed price" : "no agreed price: tick it if this billed price is right",
    });
    label.append(box, what, why);
    li.append(label);
    return li;
  }));
  if (all.length === 0 && !byId("memoryCard").hidden) status.textContent = "Add the supplier's name above to remember its prices.";
}

byId("remember").addEventListener("click", () => {
  if (!memoryInput) return;
  const boxes = [...byId("memoryChoices").querySelectorAll("input[type=checkbox]")];
  const acceptedLines = boxes.filter((b) => b.checked && b.dataset.source === "accepted").map((b) => Number(b.dataset.index));
  const agreedKeys = new Set(boxes.filter((b) => b.checked && b.dataset.source === "agreed").map((b) => b.dataset.key));
  const entries = pricesToRemember({ ...memoryInput, invoiceNumber: party().invoiceNumber, savedOn: today(), acceptedLines })
    .filter((e) => e.source === "accepted" || agreedKeys.has(entryKey(e)));
  const status = byId("memoryStatus");
  if (entries.length === 0) { status.textContent = "Nothing ticked. Nothing was saved."; return; }
  if (!addToMemory(entries)) { status.textContent = "This browser does not allow saving. The check still works."; return; }
  status.textContent = entries.length === 1 ? "Saved 1 price for next time." : `Saved ${entries.length} prices for next time.`;
});

// The memory itself: what is kept, and download, load and delete.
function showMemory() {
  byId("memoryCount").textContent = memory.length === 1 ? "1 price" : `${memory.length} prices`;
  byId("memoryEmpty").hidden = memory.length > 0;
  byId("memoryTable").hidden = memory.length === 0;
  byId("memoryDownload").disabled = memory.length === 0;
  byId("memoryClear").disabled = memory.length === 0;
  const sorted = [...memory].sort((a, b) => a.supplier.localeCompare(b.supplier, "de") || a.item.localeCompare(b.item, "de"));
  byId("memoryTable").tBodies[0].replaceChildren(...sorted.map((e) => {
    const tr = document.createElement("tr");
    const from = e.invoiceNumber ? `${e.invoiceNumber}, ${dateText(e.savedOn)}` : dateText(e.savedOn);
    const unitText = `${priceText(e.price)} per ${e.unit}`;
    // Names and numbers keep their own text in German too (data-de), so an item called "Price" stays "Price".
    for (const [value, de] of [[e.supplier], [e.item], [unitText, `${priceText(e.price)} pro ${e.unit}`], [from]]) {
      const td = Object.assign(document.createElement("td"), { textContent: value });
      td.dataset.de = de || value;
      tr.append(td);
    }
    const td = document.createElement("td");
    const remove = Object.assign(document.createElement("button"), { type: "button", className: "quiet small", textContent: "×" });
    remove.setAttribute("aria-label", `Remove ${e.item} (${e.supplier})`);
    remove.addEventListener("click", () => {
      const next = memory.filter((m) => entryKey(m) !== entryKey(e));
      if (storeMemory(next)) { memory = next; showMemory(); refreshLines(); }
    });
    td.append(remove);
    tr.append(td);
    return tr;
  }));
}

byId("memoryDownload").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ version: 1, prices: memory }, null, 2)], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `nachgezaehlt-prices-${today()}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

byId("memoryFile").addEventListener("change", async () => {
  const input = byId("memoryFile");
  const file = input.files[0];
  input.value = "";
  const status = byId("memoryFileStatus");
  if (!file) return;
  if (file.size > MEMORY_FILE_MAX) { status.textContent = `${file.name} is over 1 MB.`; return; }
  let entries = [];
  try {
    entries = validEntries(JSON.parse(await file.text()).prices);
  } catch {
    entries = [];
  }
  if (entries.length === 0) { status.textContent = "This file has no prices Nachgezählt can read."; return; }
  if (!addToMemory(entries)) { status.textContent = "This browser does not allow saving. The check still works."; return; }
  status.textContent = entries.length === 1 ? "Loaded 1 price." : `Loaded ${entries.length} prices.`;
  refreshLines();
});

// Deleting everything takes two clicks, without a browser dialog.
let clearArmed = null;
byId("memoryClear").addEventListener("click", () => {
  const button = byId("memoryClear");
  if (!clearArmed) {
    button.textContent = "Click again to delete all";
    clearArmed = setTimeout(() => { clearArmed = null; button.textContent = "Delete all"; }, 4000);
    return;
  }
  clearTimeout(clearArmed);
  clearArmed = null;
  button.textContent = "Delete all";
  if (storeMemory([])) { memory = []; showMemory(); refreshLines(); byId("memoryFileStatus").textContent = "All remembered prices were deleted."; }
});

// After the memory changed (loaded, removed, deleted), every remembered price in the lines is looked up again.
function refreshLines() {
  applyMemory([...byId("lines").tBodies[0].rows], { newLine: false });
}

// A new supplier, item or unit can make a remembered price wrong: take it out, then look again.
byId("supplierName").addEventListener("change", () => applyMemory([...byId("lines").tBodies[0].rows]));
byId("lines").addEventListener("change", (event) => {
  if (["item", "orderUnit", "invoiceUnit"].includes(event.target.dataset.key)) applyMemory([event.target.closest("tr")]);
});
showMemory();
loadDemo(DEMOS[0]);
detectAi();

// Linked from the product page as app.html#sample: run the dairy sample end to end and show the findings.
if (location.hash === "#sample") {
  byId("demos").querySelector("button").click();
  byId("check").click();
}
// Linked as app.html#rules (product page, footer): open the rule table and show it.
function showRules() {
  if (location.hash !== "#rules") return;
  byId("rules").open = true;
  byId("rules").scrollIntoView({ block: "start" });
}
showRules();
addEventListener("hashchange", showRules);
// A click on a #rules link while the address already ends in #rules fires no hashchange.
for (const link of document.querySelectorAll('a[href="#rules"]')) link.addEventListener("click", () => setTimeout(showRules));
