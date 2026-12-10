(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const { escapeHtml, fmt, pct, smart } = root.AISS.render || require("./render.js");
  const { kpi } = root.AISS.renderPanels || require("./render-panels.js");

  const usd = (v) => `$${Math.abs(v) >= 1000 ? fmt(v) : smart(v)}`;
  const PRICE_TIPS = {
    0.85: "about 15% below fair price",
    1: "right at fair price",
    2: "up to 2× fair price — these customers barely react to price",
  };

  function kpisHtml(m) {
    const serviceDaily = m.services.reduce((t, s) => t + s.dailyRevenue, 0);
    return `<div class="kpis">${
      kpi("Mining yesterday", usd(m.mining.yesterday), m.mining.active ? `${fmt(m.mining.cu)} CU mining` : "not mining")
    }${kpi("Subscriptions", `${usd(serviceDaily)}/day`, `${fmt(m.services.reduce((t, s) => t + s.subscribers, 0))} subscribers`)
    }${kpi("Unsold coins", usd(m.mining.heldValue), "at the price you mined them")
    }${kpi("Counter requests", `${m.requests.quota} / day`, m.requests.maxed ? "at the game's maximum" : "grows with facility level and IP", m.requests.maxed ? "good" : "")}</div>`;
  }

  function miningVerdict(mining) {
    if (!mining.active) return `<p class="verdict muted">You're not mining right now. If you have idle compute, mine <b>${mining.best.id}</b>: it pays the most per CU.</p>`;
    if (mining.gainIfBest < 0.005) return `<p class="verdict good">All your mining is on <b>${mining.best.id}</b>, the best-paying coin.</p>`;
    const extra = mining.yesterday > 0 ? ` That's about <b>${usd(mining.projectedDaily - mining.yesterday)} more per day</b> (${usd(mining.projectedDaily)} instead of ${usd(mining.yesterday)}).` : "";
    return `<p class="verdict warn">Move all your mining compute to <b>${mining.best.id}</b> — it earns <b>${pct(mining.gainIfBest)} more</b> than your current split.${extra}</p>`;
  }

  function miningHtml(mining) {
    const rows = mining.coins.map((c) => `<tr${c.id === mining.best.id ? ' class="chosen"' : ""}><th>${c.id} <span class="muted">${escapeHtml(c.name)}</span></th>
      <td>×${c.multiplier}</td><td>${fmt(c.cu)}</td><td>${smart(c.held)}</td><td>${usd(c.heldValue)}</td><td>${usd(c.basePrice)}</td><td><b>${usd(c.sellAt)}</b></td></tr>`).join("");
    return `<div class="panel-box"><h3>Crypto mining</h3>${miningVerdict(mining)}
      <table class="data"><thead><tr><th>Coin</th><th title="How much this coin pays per unit of hashrate">Pays</th><th>CU</th><th>Held</th><th>Worth</th><th>Normal price</th><th>Sell above</th></tr></thead><tbody>${rows}</tbody></table>
      <ul class="muted">
        <li>You get the same number of coins per hour whatever the price is — the price only matters when you <b>sell</b>.</li>
        <li>Prices swing between half and double their normal price and drift back. Sell when a coin is at 1.5× normal or more; never sell below normal unless you need the cash.</li>
        <li>Splitting across coins gains nothing: the slowdown from mining more applies to your total hashrate.</li>
      </ul></div>`;
  }

  function serviceHtml(s) {
    const tone = s.quality >= 0.99 ? "good" : s.quality >= 0.9 ? "warn" : "bad";
    const short = s.quality >= 0.99 ? [] : [s.missingCu > 0.5 && `${fmt(s.missingCu)} CU`, s.missingVramGb > 0.5 && `${fmt(s.missingVramGb)} GB VRAM`].filter(Boolean);
    const verdict = short.length
      ? `<p class="verdict ${tone}">Quality <b>${pct(s.quality)}</b>: the service is short <b>${short.join(" and ")}</b>. Every 10% of quality lost costs 0.8% of your subscribers per day and slows new sign-ups.</p>`
      : `<p class="verdict ${tone}">Quality <b>${pct(s.quality)}</b>${s.quality < 0.99 ? ` — limited by stability (${pct(s.stability)}).` : ": it has all the compute it needs."}</p>`;
    const rows = s.plans.map((p) => `<tr><th>${p.name}</th><td>${fmt(p.subscribers)}</td><td>${p.price ? usd(p.price) : "free"}</td><td>${usd(p.dailyRevenue)}</td>
      <td>${p.minParamsB ? `${fmt(p.minParamsB)}B+` : "—"}</td><td class="muted">${p.priceAdvice ? PRICE_TIPS[p.priceAdvice] : "brings in users who upgrade later"}</td></tr>`).join("");
    return `<div class="panel-box"><h3>${escapeHtml(s.name)}${s.model ? ` <span class="muted">· ${escapeHtml(s.model)}</span>` : ""}</h3>${verdict}
      <table class="data"><thead><tr><th>Plan</th><th>Subscribers</th><th>Price/day</th><th>Revenue/day</th><th>Needs model</th><th style="text-align:left">Best price</th></tr></thead><tbody>${rows}</tbody></table>
      <ul class="muted">
        <li>"Fair price" depends on how smart your model is for each plan. Pricing above it makes people leave: 4% more per day for every 1× over.</li>
        <li>Price changes only gain about 5%. A smarter model raises demand for every plan — that's the big lever.</li>
      </ul></div>`;
  }

  function requestsHtml(r) {
    const examples = r.examples.map((e) => `${fmt(e.mb)} MB → <b>${usd(e.cash)}</b>`).join(" · ");
    return `<div class="panel-box"><h3>Counter requests</h3>
      <p>${r.maxed ? `You get the maximum <b>40 requests a day</b>.` : `You get <b>${r.quota} requests a day</b>; it grows with facility level and √(IP / 100), up to 40.`}
      Today so far: ${r.receivedToday} received, ${usd(r.revenueToday)} earned.</p>
      <p class="muted">Pay per job: ${examples}. Each job also gives 20% of its size as Bronze data. Customers come 08:00–21:00 and only 3 can wait, so answer them quickly (assign an agent) to keep all of them coming.</p></div>`;
  }

  function moneyHtml(m) {
    return kpisHtml(m) + miningHtml(m.mining) + m.services.map(serviceHtml).join("") + requestsHtml(m.requests);
  }

  ns.renderMoney = { moneyHtml };
  if (typeof module !== "undefined") module.exports = ns.renderMoney;
})(globalThis);
