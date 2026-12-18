# B2B Project Quote & Scope Margin Estimator

A single-file browser estimator for freelancers and small agencies. You list the deliverables in a project, price each one by hours or as a fixed fee, add a buffer for scope creep and revisions, cover payment-processing fees and overhead, add a rush multiplier, and set the net margin you want to keep. The estimator works backwards from that margin and gives you a client quote total, your effective hourly rate, net profit and margin, and a deposit / milestone schedule that adds up to the cent.

It's one `index.html` file with plain HTML, CSS and JavaScript. No dependencies, no build step, no sign-up, no server. Everything is calculated in your browser, and nothing you type is uploaded anywhere. You can open the file straight from disk, even offline.

**Live demo:** https://northpine-g01-b2b-quotes.pages.dev/quote-estimator

## What you enter

| Input | Notes |
| --- | --- |
| Project name, client, currency | Currency is a label only (USD, EUR, GBP, CAD, AUD, CNY, HKD, JPY, MXN, SGD). No conversion. |
| Deliverables / tasks | Each line is **Hourly** (qty × hours × rate) or **Fixed** (qty × fixed price). A blank hourly rate uses the blended rate. Fixed lines can carry estimated hours so the effective hourly rate stays realistic. |
| Blended hourly rate | Default rate for new hourly lines, and the labour-cost rate for estimated hours on fixed lines. |
| Scope-creep / revision buffer (%) | 0–200%. Added on top of the base scope. |
| Payment processing / overhead (%) | 0–50%. Treated as a share of the client payment. |
| Rush multiplier | 1–5. `1.00` is a normal timeline, `1.25` is a 25% rush fee. |
| Target net margin (%) | 0–90%. Net profit as a share of the client quote, after fees and overhead. |
| Round client quote up to | Exact cents, whole units, 5, 10, 50 or 100. Rounding up never lowers your margin. |
| Deposit & milestone split | 50/50, 40/30/30, 30/40/30, 25/25/25/25, 100% upfront, or a custom split. |
| Scope notes | Optional "included" and "out of scope" lists that go into the client summary. |

There are three fictional sample presets (freelance website, agency brand sprint, rush landing page) and a Reset button.

## How the quote is calculated

```text
Base scope        = Σ hourly lines (qty × hours × rate) + Σ fixed lines (qty × fixed price)
Buffered scope    = Base scope × (1 + buffer %)
Delivery cost     = Buffered scope × rush multiplier
Client quote      = Delivery cost ÷ (1 − overhead % − target margin %)   (rounded up to the chosen step)
Fees & overhead   = Client quote × overhead %
Net profit        = Client quote − fees & overhead − delivery cost
Net margin        = Net profit ÷ client quote
Effective hourly  = Client quote ÷ total estimated hours
```

The margin is a share of the **price**, not a markup on cost. A 30% markup on a $1,000 cost gives $1,300, which is only a 23.1% margin. This estimator solves for the margin you asked for.

If a fixed-price line has estimated hours, the breakdown also shows a labour-cost view: those hours × the blended rate, with the same buffer and rush applied. That tells you whether a fixed fee actually pays for the time it takes.

### Milestones

Each milestone is rounded to the cent on its own, which can leave the parts a cent or two away from the total. Any rounding difference goes to the largest milestone, so the schedule always adds up exactly to the client quote. A custom split that doesn't add up to 100% is flagged and scaled proportionally.

### Guardrails

- Empty, invalid or negative inputs count as 0 (the rush multiplier counts as 1.00), and out-of-range values are capped. The page tells you when it adjusted something.
- If overhead % + target margin % is 100% or more, no finite price can reach that margin. The estimator says so instead of showing a nonsense number.
- Deliverable names are escaped before they're shown, so pasted text can't inject HTML.

## Outputs

- **Client quote total**, effective hourly rate (plus net per hour after fees), net profit and net margin.
- Full price breakdown and payment schedule.
- **Copy Markdown summary** and **Copy plain-text summary**: a client-facing scope quote with deliverables, price, payment schedule and scope notes. Internal margin and profit figures are deliberately left out.
- **Export JSON / Download JSON / Import JSON** to save, share or reload a scenario.

## Worked example

Freelance website sample (fictional): 6 h + 18 h + 32 h at $85/h, plus a $450 fixed launch/QA line (about 5 h). Buffer 15%, overhead 3%, no rush, target margin 30%, split 40/30/30.

| Result | Value |
| --- | --- |
| Base scope | $510 + $1,530 + $2,720 + $450 = **$5,210.00** |
| Buffered scope / delivery cost | $5,210 × 1.15 = **$5,991.50** |
| Client quote | $5,991.50 ÷ (1 − 0.03 − 0.30) = **$8,942.54** |
| Fees & overhead | $8,942.54 × 3% = **$268.28** |
| Net profit | $8,942.54 − $268.28 − $5,991.50 = **$2,682.76** (30.0%) |
| Effective hourly rate | $8,942.54 ÷ 61 h = **$146.60/h** |
| Payment schedule | 40% **$3,577.02** · 30% **$2,682.76** · 30% **$2,682.76** |

These figures were checked against the estimator's own output in headless Chrome.

## Run it

Download `index.html` and open it in any modern browser. Or serve the folder with any static server.

## Tests

`verify/verify.js` drives headless Chrome over the DevTools protocol (Node 22+ has a built-in WebSocket, so there are no npm dependencies):

```bash
node verify/verify.js index.html
node verify/verify.js https://northpine-g01-b2b-quotes.pages.dev/quote-estimator
```

It covers 21 scenario groups: the sample presets, 0% buffer, negative, empty and non-numeric inputs, rush multiplier, milestone rounding across 35 total/split combinations, custom splits, the infeasible margin case, caps, quantities, currency labels, the Markdown and plain-text summaries, JSON export/import, row removal, HTML escaping, console errors and third-party requests.

## License

MIT © 2026 Mingyao Xin / Northpine. See [LICENSE](LICENSE).

Planning aid only. It doesn't replace a contract, a statement of work, or tax/accounting advice.
