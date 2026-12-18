// Headless Chrome verification for the G01 B2B Project Quote & Scope Margin Estimator.
// Usage: node verify.js <url-or-file> [screenshot.png]
// Zero dependencies: drives Chrome over the DevTools protocol using Node's built-in WebSocket.
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const target = process.argv[2] || path.join(__dirname, "..", "repo", "index.html");
const shot = process.argv[3];
const url = /^https?:/.test(target) ? target : "file://" + path.resolve(target);
const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-extensions",
  "--user-data-dir=/tmp/g01-verify-" + port, "--remote-debugging-port=" + port, "--window-size=1400,2400", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0; const failures = [];
function check(name, cond, detail) {
  if (cond) { pass++; console.log("  PASS  " + name); }
  else { fail++; failures.push(name + (detail ? " :: " + detail : "")); console.log("  FAIL  " + name + (detail ? " :: " + detail : "")); }
}
const near = (a, b, eps = 0.0051) => Math.abs(a - b) <= eps;

(async () => {
  let targets;
  for (let i = 0; i < 60; i++) {
    try { targets = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); if (targets.length) break; } catch (e) {}
    await sleep(200);
  }
  const page = targets.find((t) => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = {}; const events = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending[d.id]) { pending[d.id](d); delete pending[d.id]; } else events.push(d); };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending[i] = res; ws.send(JSON.stringify({ id: i, method, params })); });
  await send("Runtime.enable"); await send("Page.enable"); await send("Log.enable"); await send("Network.enable");
  await send("Page.navigate", { url });
  await sleep(1800);

  const ev = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) throw new Error("eval failed: " + JSON.stringify(r.result.exceptionDetails).slice(0, 400));
    return r.result.result.value;
  };
  const load = (sc) => ev(`(function(){
    var sc = ${JSON.stringify(sc)};
    document.getElementById('preset-reset').click();
    function set(id, v){ var e = document.getElementById(id); e.value = String(v); e.dispatchEvent(new Event('input', {bubbles:true})); e.dispatchEvent(new Event('change', {bubbles:true})); }
    ['project','client','currency','buffer','overhead','rush','margin','rate','rounding','included','excluded'].forEach(function(k){ if (sc[k] !== undefined) set(k, sc[k]); });
    var body = document.getElementById('items-body');
    while (body.querySelector('[data-remove]')) body.querySelector('[data-remove]').click();
    (sc.items || []).forEach(function(it){
      document.getElementById('add-item').click();
      var trs = body.querySelectorAll('tr');
      var tr = trs[trs.length - 1];
      function setk(k, v){ var e = tr.querySelector('[data-k="'+k+'"]'); e.value = String(v); e.dispatchEvent(new Event(k === 'type' ? 'change' : 'input', {bubbles:true})); }
      if (it.type === 'fixed') { setk('type', 'fixed'); trs = body.querySelectorAll('tr'); tr = trs[trs.length - 1]; }
      ['name','qty','hours','rate','amount'].forEach(function(k){ if (it[k] !== undefined) setk(k, it[k]); });
    });
    if (sc.split) { var rr = document.querySelector('input[name="ms"][value="'+sc.split+'"]'); rr.checked = true; rr.dispatchEvent(new Event('change', {bubbles:true})); }
    if (sc.custom !== undefined) set('custom', sc.custom);
    var d = window.__g01Quote; return JSON.stringify({ r: d.results, state: d.state,
      dom: { quote: document.getElementById('k-quote').textContent, eff: document.getElementById('k-eff').textContent, profit: document.getElementById('k-profit').textContent,
             profitSub: document.getElementById('k-profit-sub').textContent, messages: document.getElementById('messages').textContent,
             milestones: document.getElementById('milestones').textContent } });
  })()`).then(JSON.parse);

  const msSum = (r) => Math.round(r.milestones.reduce((a, m) => a + Math.round(m.amount * 100), 0)) / 100;
  const fixed = (amount, extra) => Object.assign({ items: [{ type: "fixed", qty: 1, amount }], buffer: 0, overhead: 0, rush: 1, margin: 0 }, extra || {});
  console.log("Target: " + url);

  // 1. Freelance sample preset (default on load)
  let x = await ev(`JSON.stringify({ r: window.__g01Quote.results, quote: document.getElementById('k-quote').textContent, eff: document.getElementById('k-eff').textContent, profit: document.getElementById('k-profit').textContent, psub: document.getElementById('k-profit-sub').textContent })`).then(JSON.parse);
  console.log("\n[1] Default freelance sample");
  check("base scope = 5,210.00", near(x.r.base, 5210), x.r.base);
  check("delivery cost = 5,991.50", near(x.r.delivery, 5991.5), x.r.delivery);
  check("quote = 5,991.50 / 0.67 = 8,942.54", near(x.r.quote, 8942.54), x.r.quote);
  check("DOM shows client quote", /8,942\.54/.test(x.quote), x.quote);
  check("net profit = 2,682.76, net margin = 30.0%", near(x.r.profit, 2682.76) && /2,682\.76/.test(x.profit) && /30%/.test(x.psub), x.profit + " | " + x.psub);
  check("effective hourly = quote / 61 h = 146.60", near(x.r.effRate, 8942.54 / 61, 0.0001) && /146\.60/.test(x.eff), x.eff);
  check("40/30/30 sums to quote", near(msSum(x.r), x.r.quote), msSum(x.r));

  // 2. Agency sample
  console.log("\n[2] Agency sample preset (round up to 50, 50/50)");
  await ev(`document.getElementById('preset-agency').click()`);
  x = await ev(`JSON.stringify(window.__g01Quote.results)`).then(JSON.parse);
  let base = 10 * 120 + 24 * 140 + 16 * 110 + 900, del = base * 1.2, raw2 = del / 0.6;
  check("base = 7,220", near(x.base, 7220), x.base);
  check("quote rounded up to a multiple of 50", x.quote % 50 === 0 && x.quote >= raw2 - 0.005 && x.quote - raw2 < 50, x.quote + " raw " + raw2);
  check("rounded-up margin >= target", x.netMargin >= 35 - 1e-9, x.netMargin);
  check("50/50 sums to quote", near(msSum(x), x.quote) && x.milestones.length === 2, JSON.stringify(x.milestones));

  // 3. Rush sample
  console.log("\n[3] Rush sample preset (1.25x, round up to 10)");
  await ev(`document.getElementById('preset-rush').click()`);
  x = await ev(`JSON.stringify(window.__g01Quote.results)`).then(JSON.parse);
  base = 10 * 95 + 14 * 95 + 300; del = base * 1.1 * 1.25; const raw3 = del / 0.665;
  check("rush surcharge = 25% of buffered scope", near(x.rushAmount, base * 1.1 * 0.25), x.rushAmount);
  check("quote = raw rounded up to 10", x.quote === Math.ceil(raw3 / 10 - 1e-9) * 10, x.quote + " raw " + raw3);

  // 4. 0% buffer
  console.log("\n[4] 0% buffer");
  x = await load({ items: [{ name: "Build", qty: 1, hours: 10, rate: 100 }], buffer: 0, overhead: 0, rush: 1, margin: 20, rate: 100 });
  check("buffer amount = 0", x.r.bufferAmount === 0, x.r.bufferAmount);
  check("quote = 1000 / 0.8 = 1,250", near(x.r.quote, 1250), x.r.quote);
  check("net profit = 250, margin 20%", near(x.r.profit, 250) && near(x.r.netMargin, 20, 0.01), x.r.profit + " / " + x.r.netMargin);

  // 5. Negative inputs
  console.log("\n[5] Negative inputs");
  x = await load({ items: [{ name: "A", qty: -2, hours: -5, rate: -50 }, { name: "B", type: "fixed", qty: 1, amount: -300 }], buffer: -10, overhead: -3, rush: -2, margin: -5, rate: -80 });
  check("base = 0 with negative lines", x.r.base === 0, x.r.base);
  check("quote = 0, rush treated as 1", x.r.quote === 0 && x.r.inputs.rush === 1, x.r.quote);
  check("negative inputs flagged in UI", /treated as/.test(x.dom.messages), x.dom.messages);
  check("no NaN in DOM", !/NaN|Infinity/.test(x.dom.quote + x.dom.eff + x.dom.profit + x.dom.milestones), x.dom.quote);

  // 6. Empty inputs
  console.log("\n[6] Empty inputs");
  await ev(`document.getElementById('preset-reset').click()`);
  x = await ev(`JSON.stringify({ r: window.__g01Quote.results, q: document.getElementById('k-quote').textContent, e: document.getElementById('k-eff').textContent })`).then(JSON.parse);
  check("reset -> quote 0.00", x.r.quote === 0 && /0\.00/.test(x.q), x.q);
  check("no hours -> effective rate shown as dash", x.r.effRate === null && x.e.trim() === "\u2013", x.e);
  x = await load({ items: [{ name: "X", qty: "", hours: "", rate: "" }], buffer: "", overhead: "", rush: "", margin: "", rate: "" });
  check("blank lever fields -> finite zero quote, rush 1", x.r.quote === 0 && isFinite(x.r.delivery) && x.r.inputs.rush === 1, JSON.stringify([x.r.quote, x.r.inputs]));

  // 7. Non-numeric text
  console.log("\n[7] Non-numeric text");
  // <input type=number> drops non-numeric text in the browser, so check the calculator core directly too.
  const core = await ev("JSON.stringify(window.G01QuoteEstimator.calculate({ items: [{ name: 'X', qty: 1, hours: 'abc', rate: 100 }], buffer: 'ten', margin: 20, rush: 1 }))").then(JSON.parse);
  check("core: text treated as 0 and flagged", core.base === 0 && core.notes.some((n) => /isn't a number/.test(n)), JSON.stringify(core.notes));
  x = await load({ items: [{ name: "X", qty: 1, hours: "abc", rate: 100 }], buffer: "ten", margin: 20 });
  check("UI: non-numeric text yields a finite zero base, no NaN", x.r.base === 0 && !/NaN/.test(x.dom.quote), x.dom.quote);

  // 8. Rush fee
  console.log("\n[8] Rush multiplier");
  const a = await load({ items: [{ qty: 1, hours: 20, rate: 100 }], buffer: 10, overhead: 3, rush: 1, margin: 30 });
  const b = await load({ items: [{ qty: 1, hours: 20, rate: 100 }], buffer: 10, overhead: 3, rush: 1.5, margin: 30 });
  check("normal quote = 2,200 / 0.67 = 3,283.59", near(a.r.quote, 3283.58), a.r.quote);
  check("1.5x rush quote = 4,925.38", near(b.r.quote, 4925.37), b.r.quote);
  check("rush keeps target margin", Math.abs(b.r.netMargin - 30) < 0.05, b.r.netMargin);

  // 9. Milestone rounding
  console.log("\n[9] Milestone rounding (thirds of 100)");
  x = await load(fixed(100, { split: "custom", custom: "33.33/33.33/33.34" }));
  check("quote 100", near(x.r.quote, 100), x.r.quote);
  check("thirds sum exactly to 100", near(msSum(x.r), 100), JSON.stringify(x.r.milestones));

  // 10. Many totals/splits
  console.log("\n[10] Milestone rounding across totals and splits");
  let allOk = true, detail = [], combos = 0;
  for (const total of [1000.01, 333.33, 8942.54, 1234.57, 0.05, 77.77, 10.01]) {
    for (const split of ["50/50", "40/30/30", "30/40/30", "25x4", "100"]) {
      const y = await load(fixed(total, { split }));
      combos++;
      const ok = near(y.r.quote, total) && near(msSum(y.r), y.r.quote) && y.r.milestones.every((m) => m.amount >= 0);
      if (!ok) { allOk = false; detail.push(total + " " + split + " " + JSON.stringify(y.r.milestones)); }
    }
  }
  check(combos + " total/split combos: milestones sum to the cent", allOk, detail.join(" | "));
  x = await load(fixed(100, { split: "25x4" }));
  check("25x4 of 100 = 25 each", x.r.milestones.length === 4 && x.r.milestones.every((m) => near(m.amount, 25)), JSON.stringify(x.r.milestones));
  x = await load(fixed(1000.01, { split: "50/50" }));
  check("50/50 of 1,000.01 = 500.01 + 500.00 (remainder to largest/first tie)", near(msSum(x.r), 1000.01) && x.r.milestones.every((m) => near(m.amount, 500.01) || near(m.amount, 500)), JSON.stringify(x.r.milestones));

  // 11. Custom split
  console.log("\n[11] Custom splits");
  x = await load(fixed(999.99, { split: "custom", custom: "1/1/1" }));
  check("1/1/1 scaled to thirds and flagged", /scaled/.test(x.dom.messages) && x.r.milestones.length === 3, x.dom.messages);
  check("scaled split sums to quote", near(msSum(x.r), 999.99), JSON.stringify(x.r.milestones));
  x = await load(fixed(500, { split: "custom", custom: "abc" }));
  check("invalid custom split falls back to 50/50", x.r.milestones.length === 2 && near(msSum(x.r), 500) && /50 \/ 50/.test(x.dom.messages), x.dom.messages);
  x = await load(fixed(1000, { split: "custom", custom: "30, 30, 40" }));
  check("comma custom 30/30/40 = 300/300/400", x.r.milestones.map((m) => m.amount).join("/") === "300/300/400", JSON.stringify(x.r.milestones));

  // 12. Infeasible
  console.log("\n[12] Overhead + margin >= 100%");
  x = await load({ items: [{ qty: 1, hours: 10, rate: 100 }], buffer: 0, overhead: 50, rush: 1, margin: 50 });
  check("flagged as not possible", x.r.feasible === false && /Not possible/.test(x.dom.quote), x.dom.quote);
  check("error message shown", /100% or more/.test(x.dom.messages), x.dom.messages);

  // 13. Caps
  console.log("\n[13] Out-of-range caps");
  x = await load({ items: [{ qty: 1, hours: 10, rate: 100 }], buffer: 500, overhead: 3, rush: 9, margin: 30 });
  check("buffer capped at 200, rush capped at 5", x.r.inputs.buffer === 200 && x.r.inputs.rush === 5, JSON.stringify(x.r.inputs));
  check("caps flagged", /capped/.test(x.dom.messages), x.dom.messages);

  // 14. Quantities
  console.log("\n[14] Quantities and fixed-line estimated hours");
  x = await load({ items: [{ name: "Email template", qty: 3, hours: 4, rate: 80 }, { name: "Icon set", type: "fixed", qty: 2, amount: 150, hours: 2 }], buffer: 0, overhead: 0, rush: 1, margin: 0, rate: 80 });
  check("base = 3*4*80 + 2*150 = 1,260", near(x.r.base, 1260), x.r.base);
  check("hours = 12 + 4 = 16", near(x.r.hours, 16), x.r.hours);
  check("effective rate = 1,260 / 16 = 78.75", near(x.r.effRate, 78.75, 0.0001), x.r.effRate);
  check("labour-cost view for fixed line with hours = 1,280", x.r.hasFixedHours === true && near(x.r.labourDelivery, 1280), x.r.labourDelivery);

  // 15. Blank rate fallback
  console.log("\n[15] Blank line rate uses blended rate");
  x = await load({ items: [{ qty: 1, hours: 5, rate: "" }], rate: 90, buffer: 0, overhead: 0, rush: 1, margin: 0 });
  check("base = 5 x 90 = 450", near(x.r.base, 450), x.r.base);

  // 16. Currency
  console.log("\n[16] Currency label");
  x = await load({ items: [{ qty: 1, hours: 5, rate: 90 }], rate: 90, buffer: 0, overhead: 0, rush: 1, margin: 0, currency: "EUR" });
  check("EUR shown in quote", /\u20ac/.test(x.dom.quote), x.dom.quote);

  // 17. Summaries
  console.log("\n[17] Copy Markdown / plain-text summaries");
  await ev(`document.getElementById('preset-freelance').click()`);
  const md = await ev(`window.G01QuoteEstimator.summaryMarkdown(window.__g01Quote.results)`);
  const txt = await ev(`window.G01QuoteEstimator.summaryText(window.__g01Quote.results)`);
  check("markdown has title, table and total", /# Scope quote: Marketing website redesign/.test(md) && /\| # \| Deliverable/.test(md) && /USD 8,942\.54/.test(md), md.slice(0, 200));
  check("markdown payment schedule", /Deposit \(to start\) \| 40% \| USD 3,577\.02/.test(md) && /Final payment \(on delivery\) \| 30% \| USD 2,682\.76/.test(md), md);
  check("client summary hides internal profit/margin", !/net profit|net margin|target/i.test(md + txt), "");
  check("plain text has total and schedule", /CLIENT QUOTE TOTAL: USD 8,942\.54/.test(txt) && /Deposit \(to start\) \(40%\): USD 3,577\.02/.test(txt), txt);
  check("scope notes included", /## Out of scope/.test(md) && /Copywriting/.test(txt), "");
  await ev(`document.getElementById('copy-md').click()`); await sleep(500);
  const lastMd = await ev(`window.__g01LastCopy`);
  const st = await ev(`document.getElementById('status').textContent`);
  check("Copy Markdown button produces the Markdown summary", lastMd === md, st);
  await ev(`document.getElementById('copy-txt').click()`); await sleep(500);
  const lastTxt = await ev(`window.__g01LastCopy`);
  check("Copy plain-text button produces the plain-text summary", lastTxt === txt, "");

  // 18. JSON
  console.log("\n[18] JSON export / import round trip");
  await ev(`document.getElementById('preset-agency').click()`);
  const exported = await ev(`JSON.stringify(window.G01QuoteEstimator.exportObject())`);
  const before = await ev(`JSON.stringify(window.__g01Quote.results)`);
  await ev(`document.getElementById('preset-reset').click()`);
  const afterReset = await ev(`window.__g01Quote.results.quote`);
  await ev(`(function(){ document.getElementById('json-box').value = ${JSON.stringify(exported)}; document.getElementById('apply-json').click(); })()`);
  const after = await ev(`JSON.stringify(window.__g01Quote.results)`);
  const strip = (s) => { const o = JSON.parse(s); return JSON.stringify([o.quote, o.base, o.lines, o.milestones, o.project]); };
  check("export has schema + version", /northpine-b2b-project-quote-estimator/.test(exported) && /"version":1/.test(exported), exported.slice(0, 120));
  check("reset cleared the quote", afterReset === 0, afterReset);
  check("import restores identical results", strip(before) === strip(after), "");
  await ev(`(function(){ document.getElementById('json-box').value = '{not json'; document.getElementById('apply-json').click(); })()`);
  const st2 = await ev(`document.getElementById('status').textContent`);
  check("bad JSON rejected with message", /Couldn't apply JSON/.test(st2), st2);
  await ev(`(function(){ document.getElementById('json-box').value = '{"foo":1}'; document.getElementById('apply-json').click(); })()`);
  const st3 = await ev(`document.getElementById('status').textContent`);
  check("unrelated JSON rejected with message", /Couldn't apply JSON/.test(st3), st3);

  // 19. Remove row
  console.log("\n[19] Remove deliverable row");
  await ev(`document.getElementById('preset-freelance').click()`);
  await ev(`document.querySelector('#items-body [data-remove]').click()`);
  x = await ev(`JSON.stringify({ n: window.__g01Quote.results.lines.length, base: window.__g01Quote.results.base })`).then(JSON.parse);
  check("removing first line leaves 3 lines, base 4,700", x.n === 3 && near(x.base, 4700), JSON.stringify(x));

  // 20. Escaping
  console.log("\n[20] HTML in deliverable names is escaped");
  x = await load({ items: [{ name: "<img src=x onerror=alert(1)>", qty: 1, hours: 1, rate: 10 }] });
  const imgs = await ev(`document.querySelectorAll('#items-body img, #breakdown img').length`);
  check("no injected elements", imgs === 0, imgs);

  // 21. Console / network
  console.log("\n[21] Console errors & external requests");
  const errs = events.filter((e) => e.method === "Runtime.exceptionThrown" || (e.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(e.params.type)) || (e.method === "Log.entryAdded" && e.params.entry.level === "error" && !/favicon/.test(e.params.entry.url || "")));
  check("zero console errors / uncaught exceptions", errs.length === 0, JSON.stringify(errs).slice(0, 800));
  const origin = url.startsWith("file:") ? null : url.split("/").slice(0, 3).join("/");
  const reqs = events.filter((e) => e.method === "Network.requestWillBeSent").map((e) => e.params.request.url)
    .filter((u) => !/^(file|data|blob):/.test(u) && !(origin && u.startsWith(origin)));
  check("no third-party requests", reqs.length === 0, reqs.join(", "));

  if (shot) {
    await ev(`document.getElementById('preset-freelance').click()`);
    const s = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    if (s.result && s.result.data) fs.writeFileSync(shot, Buffer.from(s.result.data, "base64"));
  }

  console.log("\nRESULT: " + pass + " passed, " + fail + " failed");
  if (failures.length) console.log(failures.join("\n"));
  chrome.kill("SIGKILL");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); chrome.kill("SIGKILL"); process.exit(2); });
