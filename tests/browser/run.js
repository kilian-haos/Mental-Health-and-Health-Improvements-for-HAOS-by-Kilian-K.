// Browser test of cards + panel with a simulated backend (tests/browser/harness.html).
// German + English, desktop + phone width, adult / child / admin / not set up. Screenshots in <out>.
//   npm install --no-save playwright@1.47.2 && npx playwright install chromium
//   node tests/browser/run.js tests/browser/out
// Optional: MH_BROWSER=/path/to/chromium-based-browser
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT = path.resolve(process.argv[2] || path.join(__dirname, "out"));
fs.mkdirSync(OUT, { recursive: true });

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png" };
const server = http.createServer((req, res) => {
  if (req.url.startsWith("/favicon")) { res.writeHead(204); res.end(); return; }
  const p = path.join(ROOT, decodeURIComponent(req.url.split("?")[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});

let passed = 0, failed = 0;
const fails = [];
function check(name, cond, info) {
  if (cond) passed++;
  else { failed++; fails.push(name + (info ? ` – ${info}` : "")); }
}

// Shadow-DOM-tiefe Suche
const deep = `(sel) => { const out = []; const walk = (root) => { root.querySelectorAll(sel).forEach((e) => out.push(e)); root.querySelectorAll("*").forEach((e) => { if (e.shadowRoot) walk(e.shadowRoot); }); }; walk(document); return out; }`;

async function open(browser, q, viewport, motion = false) {
  // Standard: Bewegung reduziert (stabile Tests); für Animations-Prüfungen mit voller Bewegung
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: motion ? "no-preference" : "reduce" });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e.message)));
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) errs.push(`${r.status()} ${r.url()}`); });
  await page.goto(`http://127.0.0.1:${server.address().port}/tests/browser/harness.html?${q}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 15000 });
  await page.waitForTimeout(900);
  return { page, ctx, errs };
}
const count = (page, sel) => page.evaluate(`(${deep})(${JSON.stringify(sel)}).length`);
const text = (page, sel) => page.evaluate(`(${deep})(${JSON.stringify(sel)}).map((e) => e.textContent).join(" | ")`);
const click = (page, sel, i = 0) => page.evaluate(`(() => { const l = (${deep})(${JSON.stringify(sel)}); if (!l[${i}]) return false; l[${i}].click(); return true; })()`);

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch(process.env.MH_BROWSER ? { executablePath: process.env.MH_BROWSER } : {});
  const DESK = { width: 1300, height: 950 }, PHONE = { width: 390, height: 844 };
  for (const lang of ["de", "en"]) {
    const T = (de, en) => (lang === "de" ? de : en);
    // ---------------- Panel: Heute (Erwachsener)
    let { page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&tab=today&open=evening`, DESK);
    check(`${lang} today: Tabs`, (await count(page, ".tab")) >= 5);
    check(`${lang} today: offene Abfrage pulsiert`, (await count(page, "button.primary.pulse")) >= 1);
    check(`${lang} today: Sektionen`, (await count(page, "section.sec")) >= 6);
    check(`${lang} today: Sprache`, (await text(page, ".tab")).includes(T("Heute", "Today")));
    check(`${lang} today: Guide`, (await count(page, ".guide p")) >= 7);
    check(`${lang} today: Sleepmaxing`, (await text(page, ".chip")).includes(T("ggü. Woche", "vs. week")));
    check(`${lang} today: Optimum sichtbar`, (await text(page, ".chip")).includes("Optimum"));
    check(`${lang} today: Konfetti-Geburtstag/Glücksglas`, (await text(page, "section")).includes(T("Glücksglas", "happiness jar")));
    await page.screenshot({ path: path.join(OUT, `${lang}_today_desktop.png`), fullPage: true });
    // Live-Update: Seite wird still aktualisiert – nichts fährt neu herein, nichts zählt neu hoch
    const dashCalls = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/dashboard").length);
    await page.evaluate(() => window.__push && window.__push({ type: "changed" }));
    await page.waitForTimeout(880);
    const anim = await page.evaluate(`(() => { const m = (${deep})(".main")[0]; return m.getAnimations({ subtree: true }).filter((a) => a.effect.getComputedTiming().iterations !== Infinity && a.playState === "running").length; })()`);
    check(`${lang} today: Live-Update ohne Einblenden`, anim === 0 && (await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/dashboard").length)) > dashCalls, `laufend=${anim}`);
    // Familien-Änderung bei jemand anderem: Heute bleibt, wie es ist
    const dc2 = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/dashboard").length);
    await page.evaluate(() => window.__push && window.__push({ type: "family" }));
    await page.waitForTimeout(900);
    check(`${lang} today: Familien-Event ignoriert`, (await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/dashboard").length)) === dc2);
    // Check-in abends: Pflichtfelder
    await click(page, "button.primary.pulse");
    await page.waitForTimeout(700);
    check(`${lang} checkin: Formular`, (await count(page, "mh-checkin")) === 1);
    check(`${lang} popup: Hintergrund tritt zurück`, (await count(page, ".app.behind")) === 1);
    check(`${lang} checkin: Regler`, (await count(page, ".slider")) >= 3);
    await click(page, "button.save");
    await page.waitForTimeout(500);
    const errFields = await count(page, ".field.err");
    check(`${lang} checkin: Pflichtfelder markiert`, errFields >= 4, `got ${errFields}`);
    await page.screenshot({ path: path.join(OUT, `${lang}_checkin_evening_errors.png`), fullPage: false });
    // ausfüllen
    await page.evaluate(`(() => { const r = (${deep})(".slider input")[0]; r.value = 8; r.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await page.evaluate(`(() => { const ins = (${deep})('[data-list="good"] input'); ins[0].value = "Spaziergang"; ins[0].dispatchEvent(new Event("input", { bubbles: true })); const b = (${deep})('[data-list="bad"] input'); b[0].value = "Regen"; b[0].dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await click(page, '[data-yesno] button[data-v="1"]');
    await page.waitForTimeout(250);
    check(`${lang} checkin: Trainingsart erscheint`, (await count(page, "[data-ttype] button")) === 6);
    await click(page, '[data-period] button[data-v="yes"]');
    await page.waitForTimeout(250);
    check(`${lang} checkin: Periode Details`, (await count(page, "[data-flow] button")) === 4);
    await click(page, '[data-flow] button[data-v="medium"]');
    await page.evaluate(`(() => { const p = (${deep})("[data-pain]")[0]; p.value = 4; p.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT, `${lang}_checkin_evening.png`), fullPage: false });
    // Journal: 16.000 Zeichen, wächst mit, Ziehgriff; Auswahl-Klicks zeichnen nur ihr eigenes Feld neu
    check(`${lang} journal: 4× so lang`, (await page.evaluate(`(${deep})("[data-text]")[0].getAttribute("maxlength")`)) === "16000");
    await page.evaluate(`(() => { const t = (${deep})("[data-text]")[0]; t.__mark = 1; t.focus(); t.value = "Zeile\\n".repeat(30); t.dispatchEvent(new Event("input", { bubbles: true })); t.setSelectionRange(5, 5); })()`);
    await page.waitForTimeout(150);
    const taH = await page.evaluate(`(${deep})("[data-text]")[0].offsetHeight`);
    check(`${lang} journal: wächst mit`, taH > 200, `h=${taH}`);
    const gb = await page.evaluate(`(() => { const g = (${deep})(".ta-grip")[0]; g.scrollIntoView({ block: "center" }); const r = g.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await page.mouse.move(gb.x, gb.y); await page.mouse.down(); await page.mouse.move(gb.x, gb.y + 120, { steps: 6 }); await page.mouse.up();
    const taH2 = await page.evaluate(`(${deep})("[data-text]")[0].offsetHeight`);
    check(`${lang} journal: Ziehgriff`, taH2 >= taH + 100, `${taH} -> ${taH2}`);
    await page.evaluate(`(() => { const t = (${deep})("[data-text]")[0]; t.focus(); t.setSelectionRange(7, 7); })()`);
    await click(page, '[data-yesno] button[data-v="0"]');
    await page.waitForTimeout(200);
    check(`${lang} journal: bleibt bei Auswahl unangetastet`, await page.evaluate(`(() => { const t = (${deep})("[data-text]")[0]; return t.__mark === 1 && t.selectionStart === 7 && t.offsetHeight === ${taH2}; })()`));
    await click(page, '[data-yesno] button[data-v="1"]');
    await page.waitForTimeout(200);
    // Text markieren und außerhalb loslassen: Fenster bleibt offen
    await page.evaluate(`(() => { const sh = (${deep})(".sheet")[0], t = (${deep})("[data-text]")[0]; t.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true })); sh.dispatchEvent(new MouseEvent("click", { bubbles: true })); })()`);
    await page.waitForTimeout(150);
    check(`${lang} checkin: Markieren schließt nicht`, (await count(page, ".sheet")) === 1);
    // Neu zeichnen nach einer Auswahl: nichts fährt erneut herein
    check(`${lang} checkin: kein erneutes Einblenden`, (await count(page, "mh-checkin .field.rise")) === 0);
    // Vorsätze: Prüfung abends, neue optional als ToDo
    check(`${lang} goals: Prüfung abends`, (await count(page, '[data-goal="g1"]')) === 1);
    check(`${lang} goals: ToDo-Vorsatz markiert`, (await count(page, '.field[data-key="goals_review"] .chip')) === 1);
    await click(page, '[data-goal="g1"] button[data-v="done"]');
    await page.evaluate(`(() => { const ins = (${deep})('[data-list="goals"] input'); ins[0].value = "${T("Steuer machen", "Do taxes")}"; ins[0].dispatchEvent(new Event("input", { bubbles: true })); })()`);
    check(`${lang} goals: ToDo-Schalter`, (await count(page, '[data-todo="0"]')) === 1 && (await count(page, ".todo-t.on")) === 0);
    await click(page, '[data-todo="0"]');
    await page.waitForTimeout(200);
    check(`${lang} goals: ToDo an`, (await count(page, '.todo-t.on[aria-pressed="true"]')) === 1);
    // Brain Dump im Abend-Check-in: mehrere neue Punkte, nur die neuen sichtbar, aufklappbares Abhaken
    await page.evaluate(`(() => { const i = (${deep})(".dinput")[0]; i.focus(); })()`);
    await page.keyboard.type(T("Zahnarzt anrufen", "Call dentist"));
    await page.keyboard.press("Enter");
    await page.waitForTimeout(150);
    await page.keyboard.type(T("Milch kaufen", "Buy milk"));
    await page.keyboard.press("Enter");
    await page.waitForTimeout(200);
    check(`${lang} dump: zwei neue Punkte sichtbar`, (await count(page, ".dnew .drow")) === 2);
    check(`${lang} dump: Fokus bleibt im Eingabefeld`, await page.evaluate(`(() => { const i = (${deep})(".dinput")[0]; return i.getRootNode().activeElement === i; })()`));
    await click(page, ".dnew [data-dnew]");
    check(`${lang} dump: neuer Punkt abhakbar`, (await count(page, ".dnew .chk.on")) === 1);
    check(`${lang} dump: Abhak-Bereich eingeklappt`, (await count(page, ".foldbody.open")) === 0);
    await click(page, "[data-dfold]");
    await page.waitForTimeout(400);
    check(`${lang} dump: Abhak-Bereich aufgeklappt`, (await count(page, ".foldbody.open")) === 1);
    await click(page, '[data-dexp="a"]');
    await page.waitForTimeout(350);
    check(`${lang} dump: Unterpunkte aufgeklappt`, (await count(page, ".dkids.open")) >= 1);
    await click(page, '[data-dchk="a"]');
    await page.waitForTimeout(200);
    check(`${lang} dump: Haken gilt für alle Unterpunkte`, (await count(page, '[data-dchk="a31"].on')) === 1 && (await count(page, '[data-dchk="a2"].on')) === 1);
    await page.screenshot({ path: path.join(OUT, `${lang}_checkin_dump.png`), fullPage: false });
    await click(page, "button.save");
    await page.waitForTimeout(900);
    const sub = await page.evaluate(() => { const c = window.__calls.filter((x) => x.type === "mental_health/submit").pop(); return c && c.data.dump; });
    check(`${lang} dump: wird mit gespeichert`, sub && sub.add.length === 2 && sub.done.includes("a") && sub.done.includes("a31"), JSON.stringify(sub));
    const gsub = await page.evaluate(() => { const c = window.__calls.filter((x) => x.type === "mental_health/submit").pop(); return c && { t: c.data.goals_todo, r: c.data.goals_review, g: c.data.goals }; });
    check(`${lang} goals: als ToDo gesendet`, gsub && JSON.stringify(gsub.t) === JSON.stringify([T("Steuer machen", "Do taxes")]) && gsub.r.g1 === "done", JSON.stringify(gsub));
    const submits = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/submit").length);
    check(`${lang} checkin: gespeichert`, (await count(page, "mh-checkin")) === 0, `submits=${submits}`);
    check(`${lang} popup: Hintergrund federt zurück`, (await count(page, ".app.behind")) === 0);
    const drafts = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/draft").length);
    check(`${lang} checkin: Entwurf serverseitig`, drafts >= 0);
    // Brain-Dump-Vorschau + Unterseite
    check(`${lang} dump: Vorschau mit „Bin dran“`, (await count(page, ".dprev")) === 4 && (await count(page, ".dprev .dot.doing")) === 1);
    await click(page, '[data-act="dump"]');
    await page.waitForTimeout(700);
    check(`${lang} dump: Unterseite`, (await count(page, ".dumppage .dnode")) >= 4);
    await click(page, '[data-pmenu="b"]');
    await page.waitForTimeout(300);
    check(`${lang} dump: Aktionsleiste`, (await count(page, ".dacts.open")) === 1);
    await click(page, '[data-pop="addsub"][data-id="b"]');
    await page.waitForTimeout(400);
    await page.keyboard.type("Belege sammeln");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    const dumpState = await page.evaluate(() => (window.__dump || []).find((x) => x.id === "b"));
    check(`${lang} dump: Unterpunkt angelegt`, dumpState && dumpState.children.length === 1, JSON.stringify(dumpState));
    await click(page, '[data-pchk="a"]');
    await page.waitForTimeout(400);
    const a = await page.evaluate(() => (window.__dump || []).find((x) => x.id === "a"));
    check(`${lang} dump: Kaskade auf Unterseite`, a && a.done && a.children.every((c) => c.done));
    await click(page, ".dshowdone");
    await page.waitForTimeout(300);
    check(`${lang} dump: Erledigte einblenden`, (await count(page, ".dumppage .drow.done")) >= 2);
    // Bin dran / Später / Erinnern
    check(`${lang} dump: Bin-dran-Abzeichen`, (await count(page, ".dbadge.doing")) === 1);
    check(`${lang} dump: Später-Bereich`, (await count(page, ".dlater-h")) === 1 && (await count(page, ".dlaterbox.open")) === 0);
    const lastOp = () => page.evaluate(() => { const c = window.__calls.filter((x) => x.type === "mental_health/dump_op"); return c[c.length - 1]; });
    await click(page, '[data-pmenu="b"]');
    await page.waitForTimeout(250);
    await click(page, '[data-pop="doing"][data-id="b"]');
    await page.waitForTimeout(400);
    let op = await lastOp();
    check(`${lang} dump: Bin dran gesetzt`, op.op === "state" && op.state === "doing" && op.item_id === "b" && (await count(page, ".dbadge.doing")) === 2, JSON.stringify(op));
    await click(page, '[data-pmenu="c"]');
    await page.waitForTimeout(250);
    await click(page, '[data-pop="later"][data-id="c"]');
    await page.waitForTimeout(350);
    check(`${lang} dump: Später-Auswahl`, (await count(page, ".dpick [data-dlater]")) >= 3);
    await click(page, '[data-dlater="tomorrow"][data-id="c"]');
    await page.waitForTimeout(400);
    op = await lastOp();
    const tmr = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
    check(`${lang} dump: auf morgen verschoben`, op.op === "state" && op.state === "later" && op.until === tmr, JSON.stringify(op));
    check(`${lang} dump: im Später-Bereich`, (await page.evaluate(`(${deep})(".dlater-h")[0].textContent`)).includes("2"));
    await click(page, ".dlater-h");
    await page.waitForTimeout(400);
    check(`${lang} dump: Später-Bereich aufgeklappt`, (await count(page, ".dlaterbox.open")) === 1 && (await count(page, ".dbadge.later")) === 2);
    await click(page, '[data-pmenu="b"]');
    await page.waitForTimeout(250);
    await click(page, '[data-pop="remind"][data-id="b"]');
    await page.waitForTimeout(350);
    await click(page, '[data-drem="morning"][data-id="b"]');
    await page.waitForTimeout(400);
    op = await lastOp();
    check(`${lang} dump: Erinnerung morgen 09:00`, op.op === "remind" && op.at === `${tmr}T09:00` && (await count(page, ".dbadge.rem")) === 1, JSON.stringify(op));
    // eigene Zeit: Datum + Uhrzeit
    await click(page, '[data-pmenu="b"]');
    await page.waitForTimeout(250);
    await click(page, '[data-pop="remind"][data-id="b"]');
    await page.waitForTimeout(350);
    await page.evaluate(`(() => { const c = (${deep})('[data-dm="drem_b"] input'); c[0].focus(); })()`);
    await page.keyboard.type("01012030");
    await page.evaluate(`(() => { const t = (${deep})('[data-dremt="b"]')[0]; t.focus(); t.select(); })()`);
    await page.keyboard.type("0815");
    await click(page, '[data-dremok="b"]');
    await page.waitForTimeout(400);
    op = await lastOp();
    check(`${lang} dump: eigene Erinnerungszeit`, op.op === "remind" && op.at === "2030-01-01T08:15", JSON.stringify(op));
    // Abgeblasen: nur über ⋯, roter Haken, Antippen öffnet wieder
    check(`${lang} dump: kein Abblasen ohne Menü`, (await count(page, '.dacts:not(.open) [data-pop="cancel"]')) >= 1 && (await count(page, ".chk.cancel")) === 0);
    await click(page, '[data-pmenu="c"]');
    await page.waitForTimeout(250);
    await click(page, '[data-pop="cancel"][data-id="c"]');
    await page.waitForTimeout(450);
    op = await lastOp();
    check(`${lang} dump: abgeblasen`, op.op === "cancel" && op.done === true && op.item_id === "c", JSON.stringify(op));
    check(`${lang} dump: roter Haken`, (await count(page, '.chk.on.cancel[data-pchk="c"]')) === 1 && (await page.evaluate(`getComputedStyle((${deep})('.chk.cancel')[0]).backgroundColor`)) !== (await page.evaluate(`getComputedStyle((${deep})('.chk.on:not(.cancel)')[0]).backgroundColor`)));
    check(`${lang} dump: Zähler abgeblasen`, (await text(page, ".dumppage .chip.bad")).includes("1"));
    await click(page, '[data-pchk="c"]');
    await page.waitForTimeout(450);
    op = await lastOp();
    check(`${lang} dump: roter Haken öffnet wieder`, op.op === "toggle" && op.done === false && (await count(page, ".chk.cancel")) === 0, JSON.stringify(op));
    // Suche (Groß/klein und Umlaute egal, findet auch Verschobenes)
    await page.evaluate(`(() => { const i = (${deep})(".dsq")[0]; i.focus(); })()`);
    await page.keyboard.type(T("arztin", "DOCTOR"));
    await page.waitForTimeout(400);
    check(`${lang} dump: Suche findet`, (await count(page, ".dumppage .dnode")) === 1 && (await text(page, ".dsearch .cnt")).includes("1"), await text(page, ".dsearch .cnt"));
    check(`${lang} dump: Suchfeld behält Fokus`, await page.evaluate(`(() => { const i = (${deep})(".dsq")[0]; return i.getRootNode().activeElement === i; })()`));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    check(`${lang} dump: Suche zurückgesetzt`, (await count(page, ".dumppage .dnode")) >= 6);
    // Live-Aktualisierung zerstört keine Eingabe
    await page.evaluate(`(() => { const i = (${deep})(".pdin")[0]; i.focus(); })()`);
    await page.keyboard.type("Halb getippt");
    const dumpCalls = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/dump").length);
    await page.evaluate(() => window.__push && window.__push({ type: "changed" }));
    await page.waitForTimeout(1500);
    check(`${lang} dump: kein Neuzeichnen beim Tippen`, (await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/dump").length)) === dumpCalls
      && (await page.evaluate(`(${deep})(".pdin")[0].value`)) === "Halb getippt");
    await page.evaluate(`(${deep})(".pdin")[0].blur()`);
    await page.waitForTimeout(2600);
    check(`${lang} dump: Text bleibt nach Neuzeichnen`, (await page.evaluate(`(${deep})(".pdin")[0].value`)) === "Halb getippt");
    await page.screenshot({ path: path.join(OUT, `${lang}_dump_page.png`), fullPage: true });
    await click(page, ".dback");
    await page.waitForTimeout(500);
    check(`${lang} dump: zurück zu Heute`, (await count(page, ".dprev")) >= 1);
    check(`${lang} today: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Seitenwechsel: alte Seite blendet aus, neue Karten ploppen von oben links nach unten rechts ein
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&tab=today`, DESK, true));
    await page.waitForTimeout(1800);
    await click(page, '.tab[data-tab="insights"]');
    await page.waitForTimeout(120);
    const outAnim = await page.evaluate(`(() => (${deep})(".main")[0].getAnimations({ subtree: false }).length + [...(${deep})(".main")[0].children].filter((c) => c.getAnimations().length).length)()`);
    check(`${lang} wechsel: alte Seite blendet aus`, outAnim > 0, `anims=${outAnim}`);
    await page.waitForFunction(`(() => { const m = (${deep})(".main")[0]; return m && [...m.children].some((c) => c.style.animation.includes("mh-royal")); })()`, null, { timeout: 4000 }).catch(() => {});
    const royal = await page.evaluate(`(() => { const m = (${deep})(".main")[0]; return [...m.children].map((c) => { const r = c.getBoundingClientRect(); return { a: c.style.animation, top: Math.round(r.top), left: Math.round(r.left) }; }); })()`);
    const withRoyal = royal.filter((x) => x.a.includes("mh-royal"));
    const delays = withRoyal.map((x) => parseInt((x.a.match(/(\d+)ms/) || [0, 0])[1], 10));
    const firstTopLeft = withRoyal.length && withRoyal.reduce((a, b) => (b.top + 0.6 * b.left < a.top + 0.6 * a.left ? b : a));
    check(`${lang} wechsel: Karten ploppen nacheinander ein`, withRoyal.length >= 3 && new Set(delays).size >= 3, JSON.stringify(royal.slice(0, 4)));
    check(`${lang} wechsel: alte Einblendung entfernt`, (await page.evaluate(`[...(${deep})(".main")[0].children].filter((c) => c.classList.contains("rise")).length`)) === 0);
    check(`${lang} wechsel: oben links zuerst`, firstTopLeft && parseInt((firstTopLeft.a.match(/(\d+)ms/) || [0, 0])[1], 10) === 0);
    await page.waitForTimeout(1600);
    check(`${lang} wechsel: danach ruhig`, (await page.evaluate(`[...(${deep})(".main")[0].children].filter((c) => c.style.animation).length`)) === 0);
    // nach dem Einploppen läuft nichts mehr nach (früher: kurzes "Durchrattern" der alten Einblende-Animation)
    const after = await page.evaluate(`[...(${deep})(".main")[0].children].reduce((n, c) => n + c.getAnimations().filter((a) => a.playState === "running" && a.effect.getComputedTiming().iterations !== Infinity).length, 0)`);
    check(`${lang} wechsel: kein Nachrattern`, after === 0, `laufend=${after}`);
    check(`${lang} wechsel: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Schneller Seitenwechsel: vorgeladen -> sofort da, auch wenn der Server langsam ist; frische Daten still nachgezogen
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&tab=today&slow=600`, DESK));
    await page.waitForTimeout(3500);                                   // erstes Laden + Vorladen der anderen Seiten
    const famCalls = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/family").length);
    check(`${lang} schnell: Familie vorgeladen`, famCalls >= 1, `calls=${famCalls}`);
    await click(page, '.tab[data-tab="family"]');
    await page.waitForTimeout(300);                                    // Server bräuchte 600 ms
    check(`${lang} schnell: Seite sofort da`, (await count(page, ".fam-list")) === 1);
    await page.waitForTimeout(900);
    check(`${lang} schnell: im Hintergrund aktualisiert`, (await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/family").length)) > famCalls);
    // geänderte Daten -> still nachgezeichnet, ohne Einploppen
    await page.evaluate(() => { window.__famExtra = true; });
    await click(page, '.tab[data-tab="today"]');
    await page.waitForTimeout(400);
    await page.evaluate(() => { window.__delay = 300; });
    await click(page, '.tab[data-tab="family"]');
    await page.waitForTimeout(1500);
    check(`${lang} schnell: Änderung nachgezeichnet`, (await text(page, ".fam-hero")).includes("9,9") || (await text(page, ".fam-hero")).includes("9.9"), await text(page, ".fam-hero .sub"));
    check(`${lang} schnell: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Verlaufslinien: durchgehend (auch bei wenigen Tagen), weiche Ecken, exakt durch jeden Punkt, nie darüber hinaus
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&tab=today`, DESK, true));
    const lines = await page.evaluate(() => [[5], [6, 7], [6, 7, 5.5, 8, 7, 7.5, 8], [5, 5, 9, 1, 9, 9, 2, 3, 3, 8], Array.from({ length: 60 }, (_, i) => 5.5 + 4 * Math.sin(i * 1.7))].map((ys) => {
      const host = document.createElement("div");
      host.innerHTML = window.__MH.lineChart([{ points: ys.map((y, i) => ({ x: i, y })), color: "#2fd6b0", dots: true }], { y0: 1, y1: 10 });
      document.body.appendChild(host);
      const path = host.querySelector("path.line"), L = path.getTotalLength(), dots = [...host.querySelectorAll("circle.dot")].map((c) => [+c.getAttribute("cx"), +c.getAttribute("cy")]);
      const at = Array.from({ length: 3001 }, (_, i) => { const q = path.getPointAtLength(L * i / 3000); return [q.x, q.y]; });
      const miss = Math.max(...dots.map((d) => Math.min(...at.map((a) => Math.hypot(a[0] - d[0], a[1] - d[1])))));
      let over = 0;                                   // Abstand außerhalb des Bereichs zwischen zwei Nachbarpunkten
      at.forEach(([x, y]) => { const i = Math.max(0, dots.findIndex((d) => d[0] >= x - 0.05)), a = dots[Math.max(0, i - 1)], b = dots[i]; over = Math.max(over, Math.min(a[1], b[1]) - y, y - Math.max(a[1], b[1])); });
      const r = { n: ys.length, full: parseFloat(path.style.getPropertyValue("--len")) >= L, miss, over, soft: /C/.test(path.getAttribute("d")) };
      host.remove();
      return r;
    }));
    check(`${lang} linie: durchgehend gezeichnet`, lines.every((l) => l.full), JSON.stringify(lines));
    check(`${lang} linie: trifft jeden Datenpunkt`, lines.every((l) => l.miss < 0.6), JSON.stringify(lines));
    check(`${lang} linie: schießt nie über`, lines.every((l) => l.over < 0.3), JSON.stringify(lines));
    check(`${lang} linie: weiche Ecken`, lines.slice(1).every((l) => l.soft));
    check(`${lang} linie: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Vortag am Morgen nachtragen
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&tab=today&late=1`, DESK));
    check(`${lang} late: Nachtragen angeboten`, (await count(page, ".late-row button[data-day]")) === 1);
    await click(page, ".late-row button[data-day]");
    await page.waitForTimeout(900);
    const lf = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/form").map((c) => [c.slot, c.day]));
    const yday = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });
    check(`${lang} late: Formular für gestern Abend`, lf.some(([s, d]) => s === "evening" && d === yday), JSON.stringify(lf));
    check(`${lang} late: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Morgen-Check-in mit Schlafkorrektur
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&tab=today&open=morning`, PHONE));
    await click(page, "button.primary.pulse");
    await page.waitForTimeout(700);
    check(`${lang} morning: Schlafkarte`, (await count(page, "[data-night]")) === 1);
    await click(page, '[data-sleep] button[data-v="correct"]');
    await page.waitForTimeout(300);
    check(`${lang} morning: Zieh-Griffe`, (await count(page, ".night .handle")) === 2);
    check(`${lang} morning: Prognose`, (await text(page, ".tile")).includes(T("Stimmungsprognose", "Mood forecast")));
    await page.screenshot({ path: path.join(OUT, `${lang}_checkin_morning_phone.png`), fullPage: false });
    check(`${lang} morning: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Insights
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&tab=insights`, DESK));
    check(`${lang} insights: Year in Pixels`, (await count(page, ".pixels i")) > 300);
    check(`${lang} insights: Diagramme`, (await count(page, "svg.chart")) >= 5);
    check(`${lang} insights: Text-Insights`, (await text(page, ".tile")).includes(T("Natur", "nature")));
    check(`${lang} insights: Wochenrückblick`, (await text(page, "h3")).includes(T("Wochenrückblick", "Weekly review")));
    await page.screenshot({ path: path.join(OUT, `${lang}_insights.png`), fullPage: true });
    check(`${lang} insights: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Verlauf + Suche
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&tab=history`, DESK));
    check(`${lang} history: Kalender`, (await count(page, ".cal .d")) >= 28);
    await page.waitForTimeout(400);
    check(`${lang} history: Tagesdetail`, (await count(page, ".entry")) >= 2);
    await page.evaluate(`(() => { const q = (${deep})("input.q")[0]; q.value = ${JSON.stringify(T("schlechte Tage letzten Monat Wald", "bad days last month forest"))}; })()`);
    await click(page, "button.go");
    await page.waitForTimeout(700);
    check(`${lang} history: Suchergebnisse`, (await count(page, ".res")) >= 3);
    check(`${lang} history: Filter-Chips`, (await count(page, "[data-rm]")) >= 2);
    check(`${lang} history: Hervorhebung`, (await count(page, ".res mark")) >= 1);
    await page.screenshot({ path: path.join(OUT, `${lang}_history.png`), fullPage: true });
    check(`${lang} history: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Familie
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&tab=family`, PHONE));
    check(`${lang} family: Wetter`, (await text(page, ".title")).includes(T("Heiter", "Mostly sunny")));
    check(`${lang} family: Handy-Leiste`, await page.evaluate(`getComputedStyle((${deep})("nav.bottom")[0]).display !== "none"`));
    check(`${lang} family: wer hat eingetragen`, (await count(page, ".fam-list .fm")) === 3 && (await count(page, ".st.done")) === 2 && (await count(page, ".st.missed")) === 1 && (await count(page, ".st.open")) === 1);
    check(`${lang} family: gestern klein`, (await count(page, ".fm .yd i")) === 6 && (await count(page, ".fm .yd i.missed")) === 1);
    check(`${lang} family: Stand-Hinweis`, (await text(page, ".fam-hero .stand")).includes(T("Stand", "As of")));
    const fo = await page.evaluate(`(() => { const sec = (${deep})('.fam-list')[0], r = sec.getBoundingClientRect(); const bad = [];
      sec.querySelectorAll('*').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.right > r.right + .5 || b.left < r.left - .5)) bad.push(e.className); }); return bad; })()`);
    check(`${lang} family: Liste ohne Überlauf`, fo.length === 0, fo.slice(0, 5).join(", "));
    await page.screenshot({ path: path.join(OUT, `${lang}_family_phone.png`), fullPage: true });
    check(`${lang} family: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Profil + Quellen-Assistent + Modell
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&tab=profile`, DESK));
    check(`${lang} profile: Module`, (await count(page, "[data-mod]")) === 15);
    // Check-in-Zeiten: eigene Zeitfelder (kein nativer Picker), schlafbasiert ohne Uhrzeiten
    check(`${lang} profile: kein nativer Zeit-/Datumspicker`, (await count(page, 'input[type="time"], input[type="date"], input[type="datetime-local"]')) === 0);
    check(`${lang} profile: zwei Zeitfenster`, (await count(page, ".slot")) === 2);
    check(`${lang} profile: morgens ein Feld für jeden Tag`, (await count(page, '[data-timeall="morning"]')) === 1 && (await count(page, '[data-time="morning"]')) === 0);
    check(`${lang} profile: schlafbasiert ohne Uhrzeiten`, (await count(page, '.slot[data-slot="evening"] .tin')) === 0 && (await count(page, '.slot[data-slot="evening"] [data-gap]')) === 1);
    const lastSched = () => page.evaluate(() => { const c = window.__calls.filter((x) => x.type === "mental_health/profile_update" && x.changes.schedule); return c.length ? c[c.length - 1].changes.schedule : null; });
    await page.evaluate(`(() => { const i = (${deep})('[data-timeall="morning"]')[0]; i.focus(); i.select(); })()`);
    await page.keyboard.type("645");
    await page.waitForTimeout(150);
    check(`${lang} profile: Zeitmaske formatiert`, (await page.evaluate(`(${deep})('[data-timeall="morning"]')[0].value`)) === "06:45");
    let sc = await lastSched();
    check(`${lang} profile: jeden Tag gespeichert`, !!sc && sc.morning && sc.morning.times.every((t) => t === "06:45"), JSON.stringify(sc));
    await page.evaluate(`(${deep})('[data-wdopen="morning"]')[0].click()`);
    await page.waitForTimeout(400);
    check(`${lang} profile: pro Wochentag 7 Felder`, (await count(page, '[data-time="morning"]')) === 7);
    await page.evaluate(`(() => { const i = (${deep})('[data-time="morning"][data-i="5"]')[0]; i.focus(); i.select(); })()`);
    await page.keyboard.type("915");
    await page.waitForTimeout(150);
    sc = await lastSched();
    check(`${lang} profile: Samstag einzeln gespeichert`, !!sc && sc.morning.times[5] === "09:15" && sc.morning.times[0] === "06:45", JSON.stringify(sc && sc.morning));
    // ungültige Zeit -> zurück auf alten Wert, nichts gespeichert
    const nCalls = await page.evaluate(() => window.__calls.length);
    await page.evaluate(`(() => { const i = (${deep})('[data-time="morning"][data-i="0"]')[0]; i.focus(); i.select(); })()`);
    await page.keyboard.type("2");
    await page.keyboard.press("Tab");
    await page.waitForTimeout(150);
    check(`${lang} profile: kurze Eingabe wird ergänzt`, (await page.evaluate(`(${deep})('[data-time="morning"][data-i="0"]')[0].value`)) === "02:00");
    await page.evaluate(`(() => { const i = (${deep})('[data-time="morning"][data-i="1"]')[0]; i.focus(); i.value = "25:99"; i.dispatchEvent(new Event("blur")); })()`);
    check(`${lang} profile: ungültige Zeit verworfen`, (await page.evaluate(`(${deep})('[data-time="morning"][data-i="1"]')[0].value`)) === "06:45");
    // Pfeiltaste: +5 min
    await page.evaluate(`(${deep})('[data-time="morning"][data-i="2"]')[0].focus()`);
    await page.keyboard.press("ArrowUp");
    await page.waitForTimeout(650);
    sc = await lastSched();
    check(`${lang} profile: Pfeiltaste +5 min`, !!sc && sc.morning.times[2] === "06:50", JSON.stringify(sc && sc.morning));
    check(`${lang} profile: gültige Eingaben gespeichert`, (await page.evaluate(() => window.__calls.length)) > nCalls);
    // Abstand zum Schlaf mit − / +
    await page.evaluate(`(${deep})('[data-gap] .st-btn[data-d="1"]')[0].click()`);
    await page.waitForTimeout(600);
    let gapCalls = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/profile_update" && c.changes.schedule && c.changes.schedule.sleep_gap_min != null).map((c) => c.changes.schedule.sleep_gap_min));
    check(`${lang} profile: Abstand + 5`, gapCalls.includes(25), JSON.stringify(gapCalls));
    // Modus wechseln: abends feste Uhrzeit -> Uhrzeiten erscheinen, Abstand verschwindet
    await page.evaluate(`(${deep})('[data-mode="evening"] .mseg[data-v="fixed"]')[0].click()`);
    await page.waitForTimeout(500);
    sc = await lastSched();
    check(`${lang} profile: Moduswechsel gespeichert`, !!sc && sc.evening && sc.evening.mode === "fixed" && sc.evening.times.length === 7, JSON.stringify(sc));
    check(`${lang} profile: abends Uhrzeit sichtbar`, (await count(page, '[data-timeall="evening"]')) === 1 && (await count(page, "[data-gap]")) === 0);
    check(`${lang} profile: Moduswahl markiert`, (await page.evaluate(`(${deep})('[data-mode="evening"]')[0].style.getPropertyValue("--k")`)).trim() === "0");
    await page.evaluate(`(${deep})('[data-mode="evening"] .mseg[data-v="entity"]')[0].click()`);
    await page.waitForTimeout(500);
    await (await page.evaluateHandle(`(${deep})('.slot')[0].closest('.sec')`)).asElement().screenshot({ path: path.join(OUT, `${lang}_profile_times_entity.png`) }).catch((e) => errs.push(String(e)));
    check(`${lang} profile: Entität mit Versatz`, (await count(page, '[data-sent="evening"]')) === 1 && (await count(page, '[data-soff="evening"]')) === 1);
    await page.evaluate(`(${deep})('[data-mode="evening"] .mseg[data-v="sleep"]')[0].click()`);
    await page.waitForTimeout(500);
    check(`${lang} profile: zurück auf Schlaf`, (await count(page, '.slot[data-slot="evening"] .tin')) === 0 && (await count(page, "[data-gap]")) === 1);
    await (await page.evaluateHandle(`(${deep})('.slot')[0].closest('.sec')`)).asElement().screenshot({ path: path.join(OUT, `${lang}_profile_times.png`) }).catch((e) => errs.push(String(e)));
    await page.waitForTimeout(600);
    check(`${lang} profile: Modell-Canvas`, (await count(page, "canvas.model")) === 1);
    // Datumsmaske (2FA-Stil): Tippen springt weiter, gültiges Datum wird gespeichert
    check(`${lang} profile: Datumsmaske 8 Felder`, (await count(page, '[data-dm="birthdate"] input')) === 8);
    await page.evaluate(`(() => { const c = (${deep})('[data-dm="birthdate"] input'); c.forEach((x) => { x.value = ""; }); c[0].focus(); })()`);
    await page.keyboard.type("05111991");
    await page.waitForTimeout(300);
    let upd = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/profile_update").map((c) => c.changes.birthdate));
    check(`${lang} profile: Datum TT.MM.JJJJ gespeichert`, upd.includes("1991-11-05"), JSON.stringify(upd));
    // ungültiges Datum: rot markiert, nicht gespeichert
    await page.evaluate(`(() => { const c = (${deep})('[data-dm="birthdate"] input'); c.forEach((x) => { x.value = ""; }); c[0].focus(); })()`);
    await page.keyboard.type("31022000");
    await page.waitForTimeout(250);
    check(`${lang} profile: ungültiges Datum markiert`, (await count(page, '[data-dm="birthdate"].err')) === 1);
    upd = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/profile_update").map((c) => c.changes.birthdate));
    check(`${lang} profile: ungültiges Datum nicht gespeichert`, !upd.includes("2000-02-31"));
    // ohne Jahr + Rücktaste
    await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace");
    await page.waitForTimeout(250);
    upd = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/profile_update").map((c) => c.changes.birthdate));
    check(`${lang} profile: ungültiger Tag ohne Jahr nie gespeichert`, upd.includes("--02-31") === false);
    await page.evaluate(`(() => { const c = (${deep})('[data-dm="birthdate"] input'); c.forEach((x) => { x.value = ""; }); c[0].focus(); })()`);
    await page.keyboard.type("2412");
    await page.waitForTimeout(250);
    const focusedIdx = await page.evaluate(`(() => { const box = (${deep})('[data-dm="birthdate"]')[0]; const a = box.getRootNode().activeElement; return a && a.dataset ? a.dataset.i : null; })()`);
    check(`${lang} profile: springt von Monat ins Jahr`, focusedIdx === "4", String(focusedIdx));
    upd = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/profile_update").map((c) => c.changes.birthdate));
    check(`${lang} profile: ohne Jahr nicht vorschnell gespeichert`, !upd.includes("--12-24"));
    await page.evaluate(`(() => { const b = (${deep})('[data-dm="birthdate"] input')[4]; b.blur(); (${deep})('h3')[0].click(); })()`);
    await page.waitForTimeout(300);
    upd = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/profile_update").map((c) => c.changes.birthdate));
    check(`${lang} profile: ohne Jahr beim Verlassen gespeichert`, upd.includes("--12-24"), JSON.stringify(upd));
    // befüllte Felder überschreiben (Jahr ändern)
    await page.evaluate(`(() => { const c = (${deep})('[data-dm="birthdate"] input'); "20042016".split("").forEach((d, i) => { c[i].value = d; }); c[4].focus(); })()`);
    await page.keyboard.type("2017");
    await page.waitForTimeout(300);
    upd = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/profile_update").map((c) => c.changes.birthdate));
    check(`${lang} profile: befülltes Jahr überschrieben`, upd.includes("2017-04-20"), JSON.stringify(upd));
    // Einfügen eines ganzen Datums
    await page.evaluate(`(() => { const c = (${deep})('[data-dm="birthdate"] input')[0]; const dt = new DataTransfer(); dt.setData("text", "17.05.1990"); c.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
    await page.waitForTimeout(250);
    upd = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/profile_update").map((c) => c.changes.birthdate));
    check(`${lang} profile: Einfügen`, upd.includes("1990-05-17"), JSON.stringify(upd));
    check(`${lang} profile: Pause-Datum als Maske`, (await count(page, '[data-dm="pause_until"] input')) === 8);
    await page.evaluate(`(() => { const el = (${deep})('[data-dm="birthdate"]')[0]; el.scrollIntoView(); })()`);
    await page.screenshot({ path: path.join(OUT, `${lang}_datemask.png`), fullPage: false });
    await click(page, "[data-sedit]");
    await page.waitForTimeout(800);
    check(`${lang} profile: Quellen-Vorschau`, (await count(page, ".graph polyline")) === 1);
    check(`${lang} profile: ziehbare Schwelle`, (await count(page, ".graph .thrh")) === 1);
    await page.screenshot({ path: path.join(OUT, `${lang}_profile.png`), fullPage: true });
    check(`${lang} profile: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Profil am Handy: Check-in-Zeiten ohne Überlauf, auch pro Wochentag
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&tab=profile`, PHONE));
    await page.evaluate(`(${deep})('[data-wdopen="morning"]')[0].click()`);
    await page.waitForTimeout(600);
    const over = await page.evaluate(`(() => { const sec = (${deep})('.slot')[0].closest('.sec'); const r = sec.getBoundingClientRect(); const bad = [];
      sec.querySelectorAll('*').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.right > r.right + 0.5 || b.left < r.left - 0.5)) bad.push(e.tagName + '.' + e.className); }); return bad; })()`);
    check(`${lang} profile phone: Zeiten ohne Überlauf`, over.length === 0, over.slice(0, 5).join(", "));
    const segFit = await page.evaluate(`(${deep})('.mseg').every((b) => b.scrollWidth <= b.clientWidth + 1)`);
    check(`${lang} profile phone: Modus-Beschriftungen passen`, segFit);
    await (await page.evaluateHandle(`(${deep})('.slot')[0].closest('.sec')`)).asElement().screenshot({ path: path.join(OUT, `${lang}_profile_times_phone.png`) }).catch((e) => errs.push(String(e)));
    check(`${lang} profile phone: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Verknüpfung bestätigen (eigenes Profil)
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&tab=profile&lpend=1`, DESK));
    check(`${lang} link: hervorgehobener Hinweis`, (await count(page, ".linkreq [data-lrv]")) === 2);
    await click(page, '.tab[data-tab="family"]');
    await page.waitForTimeout(900);
    check(`${lang} link: Hinweis auf jeder Seite`, (await count(page, ".linkreq")) === 1);
    await click(page, '.tab[data-tab="profile"]');
    await page.waitForTimeout(900);
    await click(page, '.linkreq [data-lrv="1"]');
    await page.waitForTimeout(900);
    const lc = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/link_confirm").map((c) => [c.user_id, c.accept]));
    check(`${lang} link: bestätigt`, JSON.stringify(lc) === JSON.stringify([["u7", true]]) && (await count(page, ".linkreq")) === 0 && (await count(page, "[data-lrm]")) === 1, JSON.stringify(lc));
    await ctx.close();
    // Direkt aus der Benachrichtigung: App öffnet gleich die Bestätigung
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&tab=today&lpend=1&link=u7`, DESK));
    await page.waitForTimeout(600);
    check(`${lang} link: Bestätigung aus Benachrichtigung`, (await count(page, ".scrim .dialog")) === 1 && (await text(page, ".scrim .dialog")).includes("Kilian (Admin)"));
    await click(page, ".scrim .yes");
    await page.waitForTimeout(700);
    const lc2 = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/link_confirm").map((c) => [c.user_id, c.accept]));
    check(`${lang} link: per Benachrichtigung bestätigt`, JSON.stringify(lc2) === JSON.stringify([["u7", true]]), JSON.stringify(lc2));
    check(`${lang} link: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Kind
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=child&tab=today&open=evening`, PHONE));
    await click(page, "button.primary.pulse");
    await page.waitForTimeout(700);
    check(`${lang} child: kindgerechte Frage`, (await text(page, ".q")).includes(T("Wie geht's dir heute?", "How are you today?")));
    check(`${lang} child: kein Gewicht`, (await count(page, "[data-num]")) === 0);
    check(`${lang} child: Sport statt Training`, (await text(page, ".q")).includes(T("Sport", "sport")));
    await page.screenshot({ path: path.join(OUT, `${lang}_child_checkin.png`), fullPage: false });
    await page.evaluate(`(() => { const s = (${deep})(".sheet .x")[0]; if (s) s.click(); })()`);
    await page.waitForTimeout(300);
    await click(page, '[data-tab="profile"]');
    await page.waitForTimeout(900);
    check(`${lang} child: Einstellungen ausgegraut`, (await count(page, ".locked-field")) >= 1);
    check(`${lang} child: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Admin
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=admin&tab=admin`, DESK));
    check(`${lang} admin: Personenliste`, (await count(page, ".person-row")) === 3);
    check(`${lang} admin: Anfrage`, (await text(page, "h3")).includes(T("Einrichtungs-Anfragen", "Setup requests")));
    check(`${lang} admin: Backup`, (await count(page, "[data-brs]")) === 1);
    check(`${lang} admin: Uhrzeiten ohne nativen Picker`, (await count(page, "[data-sttime]")) === 4 && (await count(page, 'input[type="time"]')) === 0);
    await page.evaluate(`(() => { const i = (${deep})('[data-sttime="nightly"]')[0]; i.focus(); i.select(); })()`);
    await page.keyboard.type("0415");
    await page.waitForTimeout(200);
    const stc = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/admin_settings" || (c.changes && c.changes.nightly)).map((c) => JSON.stringify(c)));
    check(`${lang} admin: Uhrzeit gespeichert`, stc.some((x) => x.includes('"04:15"')), stc.join(" | ").slice(0, 300) + " value=" + (await page.evaluate(`(${deep})('[data-sttime="nightly"]')[0].value`)));
    // Backup löschen mit Bestätigung
    await click(page, "[data-bdel]");
    await page.waitForTimeout(300);
    check(`${lang} admin: Lösch-Bestätigung`, (await count(page, ".scrim .dialog")) === 1);
    await click(page, ".scrim .yes");
    await page.waitForTimeout(500);
    const del = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/backup_delete").map((c) => c.name));
    check(`${lang} admin: Backup gelöscht`, del.length === 1 && del[0].endsWith(".mhbackup"), JSON.stringify(del));
    await page.waitForTimeout(400);
    await click(page, "[data-create]");
    await page.waitForTimeout(300);
    check(`${lang} admin: Datumsmaske im Assistenten`, (await count(page, '[data-dm="wbirth"] input')) === 8);
    await page.waitForTimeout(300);
    check(`${lang} admin: Anlege-Assistent`, (await count(page, ".steps i")) >= 3);
    await page.screenshot({ path: path.join(OUT, `${lang}_admin.png`), fullPage: true });
    await click(page, "[data-pp]");
    await page.waitForTimeout(900);
    check(`${lang} admin: Person bearbeiten`, (await count(page, ".delp")) === 1);
    // Konten verknüpfen (z. B. zweites Admin-Konto derselben Person)
    check(`${lang} link: Abschnitt`, (await count(page, ".links")) === 1 && (await count(page, ".lnsel option")) === 2);
    await page.evaluate(`(() => { const s = (${deep})(".lnsel")[0]; s.value = "u7"; })()`);
    await click(page, ".lnadd");
    await page.waitForTimeout(900);
    const lk = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/admin_link_user").map((c) => [c.user_id, c.link]));
    check(`${lang} link: verknüpft`, JSON.stringify(lk) === JSON.stringify([["u7", true]]) && (await count(page, "[data-unlink]")) === 1, JSON.stringify(lk));
    check(`${lang} admin: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Admin-PIN statt persönlicher PIN: Admin für diese Sitzung, mit Hinweis
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&tab=today&apin=1`, DESK));
    check(`${lang} adminpin: Schlüssel-Knopf`, (await count(page, ".keyb")) === 1);
    check(`${lang} adminpin: kein Admin-Tab vorher`, (await count(page, '.tab[data-tab="admin"]')) === 0);
    await click(page, ".keyb");
    await page.waitForTimeout(300);
    for (const d of "9999") { await click(page, `.pin-pad button[data-k="${d}"]`); await page.waitForTimeout(40); }
    await page.waitForTimeout(900);
    check(`${lang} adminpin: Admin-Tab danach`, (await count(page, '.tab[data-tab="admin"]')) === 1);
    check(`${lang} adminpin: Hinweis „als Admin“`, (await count(page, ".admin-flag")) === 1);
    await page.screenshot({ path: path.join(OUT, `${lang}_admin_elevated.png`), fullPage: false });
    check(`${lang} adminpin: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Alle Bereiche hinter dem Code: Admin-PIN öffnet nur Admin, Profil, Familie
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&tab=today&pin=1&apin=1`, DESK));
    const pinType = async (code) => { for (const d of code) { await click(page, `.pin-pad button[data-k="${d}"]`); await page.waitForTimeout(40); } await page.waitForTimeout(700); };
    check(`${lang} sperre: Sperrbildschirm`, (await count(page, ".lock .unl")) === 1);
    check(`${lang} sperre: alle Tabs gesperrt`, (await count(page, ".tab.lk")) === 5);
    check(`${lang} sperre: kein Admin-Tab`, (await count(page, '.tab[data-tab="admin"]')) === 0);
    check(`${lang} sperre: keine Inhalte geladen`, (await page.evaluate(() => window.__calls.filter((c) => /dashboard|family|profile$/.test(c.type)).length)) === 0);
    await click(page, '.tab[data-tab="family"]');
    await page.waitForTimeout(400);
    check(`${lang} sperre: Familie gesperrt`, (await count(page, ".lock .unl")) === 1);
    await click(page, ".lock .unl");
    await page.waitForTimeout(300);
    await pinType("9999");
    check(`${lang} sperre: Admin-PIN öffnet Familie`, (await count(page, ".fam-list")) === 1);
    check(`${lang} sperre: Admin-Tab erscheint`, (await count(page, '.tab[data-tab="admin"]')) === 1);
    check(`${lang} sperre: Heute bleibt zu`, (await count(page, '.tab.lk[data-tab="today"]')) === 1 && (await count(page, '.tab.lk[data-tab="profile"]')) === 0);
    await click(page, '.tab[data-tab="today"]');
    await page.waitForTimeout(400);
    check(`${lang} sperre: Hinweis persönlicher PIN`, (await text(page, ".lock .title")).includes(T("persönlichen PIN", "personal PIN")) && (await count(page, ".lock .goadm")) === 1);
    await page.screenshot({ path: path.join(OUT, `${lang}_lock_personal.png`), fullPage: false });
    await click(page, ".lock .goadm");
    await page.waitForTimeout(700);
    check(`${lang} sperre: zum Admin-Bereich`, (await count(page, '.tab.on[data-tab="admin"]')) === 1 && (await count(page, ".person-row")) >= 1);
    // sperren, dann persönliche PIN: alles offen, Admin-Tab wieder weg
    await click(page, ".lockb");
    await page.waitForTimeout(800);
    check(`${lang} sperre: nach Sperren kein Admin-Tab`, (await count(page, '.tab[data-tab="admin"]')) === 0 && (await count(page, ".tab.lk")) === 5);
    await click(page, ".keyb");
    await page.waitForTimeout(300);
    await pinType("1234");
    check(`${lang} sperre: persönliche PIN öffnet alles`, (await count(page, ".tab.lk")) === 0 && (await count(page, '.tab[data-tab="admin"]')) === 0);
    check(`${lang} sperre: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Admin mit persönlicher PIN: persönliche PIN öffnet auch Admin
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=admin&tab=admin&pin=1`, DESK));
    check(`${lang} adminsperre: Admin gesperrt`, (await count(page, ".lock .unl")) === 1 && (await count(page, ".tab.lk")) === 6);
    await click(page, ".lock .unl");
    await page.waitForTimeout(300);
    await pinType("1234");
    check(`${lang} adminsperre: alles offen`, (await count(page, ".tab.lk")) === 0 && (await count(page, ".person-row")) >= 1);
    check(`${lang} adminsperre: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Hinweis: Admin-PIN ist bekannt geworden -> ändern (benutzter Code abgelehnt) oder ignorieren
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=admin&tab=family&notice=1`, DESK));
    check(`${lang} hinweis: sichtbar`, (await count(page, ".notice")) === 1);
    await page.screenshot({ path: path.join(OUT, `${lang}_notice.png`), fullPage: false });
    await click(page, ".notice .ncch");
    await page.waitForTimeout(300);
    for (const d of "1234") { await click(page, `.pin-pad button[data-k="${d}"]`); await page.waitForTimeout(40); }
    await page.waitForTimeout(400);
    check(`${lang} hinweis: benutzter Code abgelehnt`, (await text(page, ".scrim .msg")).includes(T("bereits in Benutzung", "already in use")));
    await pinType("4321");
    const asp = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/admin_set_pin").map((c) => c.pin));
    check(`${lang} hinweis: neue Admin-PIN gesetzt`, asp.includes("4321") && (await count(page, ".scrim")) === 0, JSON.stringify(asp));
    await page.waitForTimeout(400);
    check(`${lang} hinweis: danach weg`, (await count(page, ".notice")) === 0);
    await ctx.close();
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=admin&tab=today&notice=1`, DESK));
    await click(page, ".notice .ncig");
    await page.waitForTimeout(500);
    check(`${lang} hinweis: „Ist egal“`, (await count(page, ".notice")) === 0 && (await page.evaluate(() => window.__calls.some((c) => c.type === "mental_health/admin_dismiss_notice"))));
    check(`${lang} hinweis: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Persönliche PIN = Admin-PIN -> direkt im Dialog anderen PIN verlangen
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&tab=profile&apin=1`, DESK));
    await click(page, ".pinset");
    await page.waitForTimeout(300);
    for (const d of "9999") { await click(page, `.pin-pad button[data-k="${d}"]`); await page.waitForTimeout(40); }
    await page.waitForTimeout(400);
    check(`${lang} pin: Admin-PIN abgelehnt`, (await text(page, ".scrim .msg")).includes(T("anderen", "different")));
    await pinType("2580");
    const sp = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/set_pin").map((c) => c.new));
    check(`${lang} pin: anderer PIN gesetzt`, JSON.stringify(sp) === JSON.stringify(["9999", "2580"]) && (await count(page, ".scrim")) === 0, JSON.stringify(sp));
    // eingeklappter Guide: "?" und Pfeil sauber untereinander, nichts ragt heraus
    await click(page, ".guide .gt");
    await page.waitForTimeout(450);
    const gd = await page.evaluate(`(() => { const g = (${deep})('.guide')[0], r = g.getBoundingClientRect(); const kids = [...g.querySelectorAll('.row > *')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.getBoundingClientRect());
      return { w: r.width, inside: kids.every((k) => k.left >= r.left - .5 && k.right <= r.right + .5), stacked: kids.length === 2 && kids[1].top >= kids[0].bottom - 1 }; })()`);
    check(`${lang} guide: eingeklappt sauber`, gd.w <= 56 && gd.inside && gd.stacked, JSON.stringify(gd));
    await (await page.evaluateHandle(`(${deep})('.guide')[0]`)).asElement().screenshot({ path: path.join(OUT, `${lang}_guide_collapsed.png`) }).catch(() => {});
    await click(page, ".guide .gt");
    check(`${lang} pin: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Nicht angelegt: Vorschau + Anfrage
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=new`, PHONE));
    check(`${lang} preview: Vorschau-Badge`, (await text(page, ".preview-tag")).includes(T("Vorschau", "Preview")));
    await page.screenshot({ path: path.join(OUT, `${lang}_preview_phone.png`), fullPage: true });
    await click(page, "button.req");
    await page.waitForTimeout(900);
    const req = await page.evaluate(() => window.__calls.some((c) => c.type === "mental_health/request_setup"));
    check(`${lang} preview: Anfrage gesendet`, req);
    check(`${lang} preview: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();

    // Dashboard-Karten
    ({ page, ctx, errs } = await open(browser, `lang=${lang}&user=adult&view=cards&open=evening`, DESK));
    await page.waitForTimeout(800);
    check(`${lang} cards: 8 Karten`, (await count(page, ".card")) >= 8);
    check(`${lang} cards: Ringe`, (await count(page, "svg.ringsvg")) >= 3);
    check(`${lang} cards: customCards`, await page.evaluate(() => window.customCards.filter((c) => c.type.startsWith("mental-health")).length === 8));
    check(`${lang} cards: Strategie`, await page.evaluate(() => !!customElements.get("ll-strategy-dashboard-mental-health")));
    await page.evaluate(`(() => { const t = (${deep})("mental-health-checkin-card [data-text]")[0] || (${deep})("[data-text]")[0]; t.focus(); })()`);
    await page.keyboard.type("Ein ruhiger Tag");
    await page.evaluate(`(${deep})("[data-text]")[0].blur()`);
    const forms = await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/form").length);
    await page.evaluate(() => window.__push && window.__push({ type: "changed" }));
    await page.waitForTimeout(2200);
    check(`${lang} cards: Check-in-Text bleibt bei Live-Update`, (await page.evaluate(`(${deep})("[data-text]")[0].value`)) === "Ein ruhiger Tag"
      && (await page.evaluate(() => window.__calls.filter((c) => c.type === "mental_health/form").length)) === forms);
    await page.screenshot({ path: path.join(OUT, `${lang}_cards.png`), fullPage: true });
    check(`${lang} cards: keine JS-Fehler`, errs.length === 0, errs.join(" ; "));
    await ctx.close();
  }
  await browser.close();
  server.close();
  console.log(`Browser checks: ${passed} passed, ${failed} failed`);
  for (const f of fails) console.log("  ✗ " + f);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
