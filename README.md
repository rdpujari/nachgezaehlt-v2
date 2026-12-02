<div align="center">

> **Invoice desk concept:** this branch opens on a fictional week of invoices. Select a case or tap **Menge / Preis** to trace the evidence. See [the preview and test instructions](docs/INVOICE-DESK.md). No real document intake is enabled in the concept.

<img src="docs/logo.svg" width="72" height="72" alt="">

# Nachgezählt

**Check a supplier invoice before you pay it.**<br>
A café's order, delivery note and invoice side by side, and the euros billed too much.

[![Pipeline](https://github.com/rdpujari/nachgezaehlt/actions/workflows/pipeline.yml/badge.svg?branch=main)](https://github.com/rdpujari/nachgezaehlt/actions/workflows/pipeline.yml)
[![Live site](https://img.shields.io/badge/live-rdpujari.github.io-2a46d1)](https://rdpujari.github.io/nachgezaehlt/)
[![Node 22+](https://img.shields.io/badge/node-22%2B-121a3a)](https://nodejs.org)
[![MIT licence](https://img.shields.io/badge/licence-MIT-121a3a)](LICENSE)

[Product page](https://rdpujari.github.io/nachgezaehlt/) ·
[Try the check](https://rdpujari.github.io/nachgezaehlt/app.html) ·
[Pitch deck](https://rdpujari.github.io/nachgezaehlt/pitch/) ·
[Pitch PDF](pitch/Nachgezaehlt-pitch.pdf) ·
[Auf Deutsch](https://rdpujari.github.io/nachgezaehlt/?lang=de)

Built by Team Parkour at #INNOHACK 2026, ZOLLHOF Nuremberg.

![The product page](docs/home.jpg)

</div>

## The problem

A café orders butter by chat message at an agreed price. The goods arrive with a paper delivery note, which the
owner signs. The invoice comes a week later by email. To know the bill is right, someone has to put the three
side by side and ask two questions: was this the agreed price, and did all of it arrive? Bigger companies pay
staff to do that. In a small café it is evening work, so the bill usually gets paid as it is.

The example in this repo: 20 kg ordered at 6,10 €, 20 kg delivered, 25 kg billed at 6,40 €.
That is 38,00 € too much on one invoice. Germany has 239.221 hospitality businesses ([Destatis, 2024](https://www.destatis.de/DE/Themen/Branchen-Unternehmen/Unternehmen/Unternehmensdemografie/Tabellen/unternehmen-wirtschaftsabschnitte.html)),
and every one of them pays supplier invoices.

## What it does

1. You add the three papers: the order (text), the delivery note (text or a photo) and the invoice (text or
   e-invoice XML).
2. Claude reads them into lines. You see the lines in a table and correct anything it read wrong.
3. Fixed rules in `site/match.js` compare every line and say how much was billed too much, and why.
4. It drafts the German letter to the supplier. You read it and send it yourself.
5. After the check you can save the prices for next time. When the supplier's next order gives no price, the
   saved price fills in, in blue, and you can change it. The prices stay in your browser on that device.

The product page has a live check, "Try it on this invoice". Pick an example or change what the dairy billed
for butter. The same rules split the overcharge into kilos that never arrived and a price above the agreed one.

Every page is in English and German. The EN | DE switch in the header changes the language, and the choice
carries over to the other pages.

![The check: lines from the order, the delivery note and the invoice, and the result](site/img/check.jpg)

## Why you can trust the numbers

Claude only reads. Every euro on the screen comes from `site/match.js`, never from the model.

37 test cases in `cases/cases.json` check the rules. The team worked out each answer by hand, or the case records
a team decision (such as allowing 1 cent of VAT rounding per line). `node checks/all.mjs` runs them. A Claude
Code hook runs the same checks after every edit, and the pipeline publishes the site only when all of them pass.
When the rules cannot compare a line (kilograms against crates, a missing unit, no delivery note), the line says
"check by hand" and gets no amount. A line with no agreed price is marked too, but extra quantity still counts.

## Quick start

You need [Node.js](https://nodejs.org) 22 or newer.

```
git clone https://github.com/rdpujari/nachgezaehlt.git
cd nachgezaehlt
npm install
npm start
```

Open http://localhost:8787/app.html. Upload the three files from one folder in `samples/`, click
**Read the papers**, then **Run check**.

Claude reads through the Claude API if `.env` (or the environment) sets `ANTHROPIC_API_KEY`, or
`ANTHROPIC_PROFILE` with the name of a profile you signed in to with `ant auth login` (for example
`ANTHROPIC_PROFILE=default`). Otherwise it reads through the [Claude Code](https://claude.com/claude-code) app
you are logged in to. If Claude Code is not on its usual path, set `CLAUDE_BIN` to the `claude` program.

To try only the rules, without Claude, open the [online check](https://rdpujari.github.io/nachgezaehlt/app.html),
load a sample, change numbers in the table and click **Run check**. That page is static, so **Read the papers**
is off there.

## How it works

```
 order (chat/mail) ──┐
 delivery note     ──┼─► Claude reads ──► lines you confirm ──► site/match.js ──► amount + letter
 (text or photo)     │   server/parse.mjs   (editable table)      fixed rules
 invoice (text/XML)──┘
```

For each line, the rules compare three numbers:

- **billed** = invoice quantity × invoice price
- **owed** = delivered quantity (delivery note, at most the billed quantity) × agreed price (order)
- **too much** = billed − owed, split into a quantity part and a price part

In the "Dairy delivery" sample, 25 kg of butter is billed at 6,40 €, 20 kg was delivered and 6,10 € was agreed.
5 kg × 6,40 € = 32,00 € is for butter that never arrived, and 20 kg × 0,30 € = 6,00 € is above the agreed
price. Together that is 38,00 € too much.

A few rules decide what happens at the edges:

- Amounts are exact. Quantities are counted in thousandths and prices in ten-thousandths of a euro, and each
  amount is rounded once, to the cent.
- When a line cannot be compared (kilograms against crates, a missing unit, no delivery note), it is marked
  "check by hand" and gets no overcharge amount. With no agreed price, you check the price yourself, and
  extra quantity still counts.
- Invoice totals are checked too: lines against net, VAT per rate, and net + VAT against gross. VAT may differ
  by 1 cent per line, because suppliers round VAT on each line.
- Deposit returns and credits are taken as billed.
- A saved price is only used when the order has no agreed price, and only for the same supplier, item and unit.
  Upper and lower case and extra spaces do not matter. Similar names, other units and a blank supplier get no
  saved price. A billed price is saved only when you tick it.

## Tests

```
node checks/all.mjs
```

This runs the 37 cases, a check that no confirmed answer changed silently, a scan of the site and the pitch deck
for leftover filler, and a self-test of the checks themselves. `node tools/basic-ci.mjs` adds the repository
checks the pull requests run: valid JSON, no secrets, no `.env` file and no large files. With `BASE_REF` set,
as in `CONTRIBUTING.md`, it also checks for a passing pre-PR review.

The `samples/` folder tests the whole path, Claude included. `samples/README.md` lists the expected result
of each set. All six give that result from the text files, from the delivery-note photo and from the XML invoice.

## Pitch

The 2-minute pitch is one HTML file, `pitch/index.html`, live at
[rdpujari.github.io/nachgezaehlt/pitch](https://rdpujari.github.io/nachgezaehlt/pitch/).
Press F for full screen, N for the speaker notes and T for the timer. The spoken script is in
[`pitch/SCRIPT.md`](pitch/SCRIPT.md), and a PDF of the slides is in
[`pitch/Nachgezaehlt-pitch.pdf`](pitch/Nachgezaehlt-pitch.pdf).

| | | |
|---|---|---|
| ![Slide 1](docs/pitch/slide-1.jpg) | ![Slide 2](docs/pitch/slide-2.jpg) | ![Slide 3](docs/pitch/slide-3.jpg) |
| ![Slide 4](docs/pitch/slide-4.jpg) | ![Slide 5](docs/pitch/slide-5.jpg) | ![Slide 6](docs/pitch/slide-6.jpg) |
| ![Slide 7](docs/pitch/slide-7.jpg) | ![Slide 8](docs/pitch/slide-8.jpg) | ![Slide 8 after the click](docs/pitch/slide-9.jpg) |

The deck has 8 slides. The last image is slide 8 after its click.

The business case, the sources and what we have not measured yet are in [`PITCH.md`](PITCH.md).

## What it does not do yet

- It does not connect to chat apps or email. You paste or upload the documents.
- It does not read a ZUGFeRD PDF. Upload its XML, or paste the invoice text.
- It checks that the VAT adds up. It does not check which VAT rate applies to an item.
- It does not convert units. Kilograms against crates go to "check by hand".
- Claude reads on your own computer. A hosted version would need a data processing agreement, because
  invoices hold business data.
- No restaurant has confirmed a case yet. The team worked out or decided every answer.

## Project layout

```
site/match.js        the rules: one line in, the overcharge out. Everything that decides money is here.
site/app.html|js     the tool: documents, the line table, the result and the letter
site/index.html      the product page; landing.js draws the scroll scene, try.js runs the live check
site/impressum.html  the Impressum and privacy notes
site/i18n.js         the EN | DE switch in the header: the German text for every page (?lang=de)
server/parse.mjs     local server: Claude reads documents into lines (no tools, structured output)
cases/cases.json     37 cases, each with the answer worked out by hand and who confirmed it
checks/              runs the cases, catches a changed answer, scans for filler, tests itself
samples/             six made-up document sets (order, delivery note text and photo, invoice text and XML)
pitch/               the pitch deck, its spoken script and a PDF of the slides
docs/                screenshots, slide images, the logo, the team avatar and the starter kit guide
PITCH.md             the business case, how we know it works, and what it does not do yet
```

## Pilot

We are looking for five cafés, restaurants or bakeries in Nuremberg to use Nachgezählt for three months, free.
We set it up with you and check your real invoices together. Write to
[rohit.pujari@fau.de](mailto:rohit.pujari@fau.de?subject=Nachgez%C3%A4hlt%20pilot).

## Contributing

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) before your first change. In short: work on a branch, keep
`node checks/all.mjs` green, run the pre-PR review, and open a pull request. The rules for changing an answer
or a business rule are in [`CLAUDE.md`](CLAUDE.md).

## Team Parkour

<div align="center">

| [<img src="https://github.com/rdpujari.png?size=280" width="140" height="140" alt="Rohit Pujari"><br>**Rohit Pujari**](https://github.com/rdpujari) | [<img src="https://github.com/Kushal-Chandani.png?size=280" width="140" height="140" alt="Kushal Chandani"><br>**Kushal Chandani**](https://github.com/Kushal-Chandani) | [<img src="https://github.com/Prem-11.png?size=280" width="140" height="140" alt="Prem Sangle"><br>**Prem Sangle**](https://github.com/Prem-11) | <img src="docs/jibin.svg" width="140" height="140" alt="Jibin"><br>**Jibin** |
|:---:|:---:|:---:|:---:|

</div>

## Credits

Built at #INNOHACK, ZOLLHOF Nuremberg, November 2026, on the anti-slop starter kit (its guide is in
`docs/STARTER_KIT.md`). The site uses Inter, Unbounded and Newsreader; the pitch deck also uses Anton and
JetBrains Mono. All fonts are under the SIL Open Font License, with the licence files next to them. The code is
under the MIT licence, see [`LICENSE`](LICENSE).
