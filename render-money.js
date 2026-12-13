(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const { escapeHtml, fmt, pct, smart } = root.AISS.render || require("./render.js");
  const { kpi } = root.AISS.renderPanels || require("./render-panels.js");

  const usd = (v) => `$${Math.abs(v) >= 100 ? fmt(v) : Math.abs(v) >= 0.1 ? fmt(v, 2) : smart(v)}`;

  function kpisHtml(m) {
    const serviceDaily = m.services.reduce((t, s) => t + s.dailyRevenue, 0);
    const mine = m.mining;
    return `<div class="kpis">${
      kpi("Mining yesterday", usd(mine.yesterday), mine.active ? `${fmt(mine.cu)} CU on ${mine.selected.id}` : `0 CU on ${mine.selected.id}`)
    }${kpi("Subscriptions", `${usd(serviceDaily)}/day`, `${fmt(m.services.reduce((t, s) => t + s.subscribers, 0))} subscribers`)
    }${kpi("Unsold coins", usd(mine.heldValue), "at the price you mined them")
    }${kpi("Counter requests", `${m.requests.quota} / day`, m.requests.maxed ? "at the game's maximum" : "grows with facility level and IP", m.requests.maxed ? "good" : "")}</div>`;
  }

  function settingLine(mining) {
    const share = mining.share !== null ? ` (${pct(mining.share)} on the slider)` : "";
    return `Your miner is set to <b>${mining.selected.id}</b> with <b>${fmt(mining.cu)} CU</b>${share}.`;
  }

  function earningsLine(mining) {
    if (!mining.yesterday && !mining.today) return "";
    return ` It earned <b>${usd(mining.yesterday)}</b> yesterday and ${usd(mining.today)} so far today.`;
  }

  function miningVerdict(mining) {
    if (!mining.active) return `<p class="verdict muted">Your miner is set to <b>${mining.selected.id}</b> with 0 CU, so it isn't earning. Coins pay per CU, so any compute you leave idle is worth mining on <b>${mining.best.id}</b>.</p>`;
    if (mining.gainIfBest < 0.005) return `<p class="verdict good">${settingLine(mining)} That's the best-paying coin.${earningsLine(mining)}</p>`;
    const extra = mining.yesterday > 0 ? ` That's about <b>${usd(mining.projectedDaily - mining.yesterday)} more per day</b> (${usd(mining.projectedDaily)} instead of ${usd(mining.yesterday)}).` : "";
    return `<p class="verdict warn">${settingLine(mining)} Switch it to <b>${mining.best.id}</b>: it pays <b>${pct(mining.gainIfBest)} more</b> per CU.${extra}</p>`;
  }

  function yieldTip(mining) {
    if (mining.yields) return `<li>Yield is on: mining also runs on compute your training and services leave idle.</li>`;
    if (mining.canYield) return `<li><b>Turn on Yield</b> in the mining app: mining then also runs on compute your training and services leave idle, and hands it back when they need it.</li>`;
    return `<li>The <b>Idle Cycle Scheduling</b> research adds a Yield switch, so mining can use compute your training and services leave idle.</li>`;
  }

  function miningHtml(mining) {
    const rows = mining.coins.map((c) => `<tr${c.id === mining.selected.id ? ' class="chosen"' : ""}><th>${c.id} <span class="muted">${escapeHtml(c.name)}</span></th>
      <td>×${c.multiplier}</td><td>${smart(c.held)}</td><td>${usd(c.heldValue)}</td><td>${usd(c.basePrice)}</td><td><b>${usd(c.sellAt)}</b></td></tr>`).join("");
    return `<div class="panel-box"><h3>Crypto mining</h3>${miningVerdict(mining)}
      <table class="data"><thead><tr><th>Coin</th><th title="How much this coin pays per CU">Pays</th><th>Held</th><th>Worth</th><th>Normal price</th><th>Sell above</th></tr></thead><tbody>${rows}</tbody></table>
      <ul class="muted">
        ${yieldTip(mining)}
        <li>You get the same number of coins per hour whatever the price is; the price only matters when you <b>sell</b>.</li>
        <li>Prices swing between half and double their normal price and drift back. Sell at 1.5× normal or more, and don't sell below normal unless you need the cash.</li>
      </ul></div>`;
  }

  const PRICE_TOLERANCE = 0.02;

  function planRow(p) {
    const settled = !p.fair || Math.abs(p.bestPrice - p.price) <= PRICE_TOLERANCE * p.fair;
    const effect = !p.fair ? `<span class="muted">brings in users who upgrade later</span>` : settled ? `<span class="good">already best</span>` : `<span class="good">+${pct(p.gain)} revenue</span>`;
    const best = p.fair ? `<b>${usd(p.bestPrice)}</b> <span class="muted small" title="Fair price">fair ${usd(p.fair)}</span>` : "—";
    const needs = p.minParamsB ? ` <span class="muted small">${fmt(p.minParamsB)}B+</span>` : "";
    return `<tr><th>${p.name}${needs}</th><td>${fmt(p.subscribers)}</td><td>${usd(p.dailyRevenue)}</td><td>${p.price ? usd(p.price) : "free"}</td>
      <td>${best}<br><span class="small wrap">${effect}</span></td></tr>`;
  }

  function pricingVerdict(plans) {
    const changes = plans.filter((p) => p.fair && Math.abs(p.bestPrice - p.price) > PRICE_TOLERANCE * p.fair && p.gain > 0.005);
    if (!changes.length) return `<p class="verdict good">Your plan prices are already where they earn the most.</p>`;
    return `<p class="verdict warn">Change prices: ${changes.map((p) => `<b>${p.name}</b> ${usd(p.price)} → <b>${usd(p.bestPrice)}</b> (+${pct(p.gain)})`).join(" · ")}</p>`;
  }

  function serviceHtml(s) {
    const tone = s.quality >= 0.99 ? "good" : s.quality >= 0.9 ? "warn" : "bad";
    const short = s.quality >= 0.99 ? [] : [s.missingCu > 0.5 && `${fmt(s.missingCu)} CU`, s.missingVramGb > 0.5 && `${fmt(s.missingVramGb)} GB VRAM`].filter(Boolean);
    const verdict = short.length
      ? `<p class="verdict ${tone}">Quality <b>${pct(s.quality)}</b>: the service is short <b>${short.join(" and ")}</b>. Every 10% of quality lost costs 0.8% of your subscribers per day and slows new sign-ups.</p>`
      : `<p class="verdict ${tone}">Quality <b>${pct(s.quality)}</b>${s.quality < 0.99 ? ` — limited by stability (${pct(s.stability)}).` : ": it has all the compute it needs."}</p>`;
    const rows = s.plans.map(planRow).join("");
    return `<div class="panel-box"><h3>${escapeHtml(s.name)}${s.model ? ` <span class="muted">· ${escapeHtml(s.model)}</span>` : ""}</h3>${verdict}${pricingVerdict(s.plans)}
      <table class="data"><thead><tr><th>Plan</th><th>Users</th><th>Per day</th><th>Price</th><th>Best price</th></tr></thead><tbody>${rows}</tbody></table>
      <ul class="muted">
        <li>Fair price = the plan's base price, raised by up to 2.5× once your models get close to the best possible model for that plan (and over 2000B for Enterprise). Normal models leave it at the base price.</li>
        <li>Pricing above fair costs you sign-ups and makes people leave (4% more per day for every 1× over). Enterprise customers barely mind, so it pays to charge them 2× fair.</li>
        <li>Price changes affect new sign-ups; people who already subscribed may keep their old rate until it renews.</li>      </ul></div>`;
  }

  function requestsHtml(r) {
    const examples = r.examples.map((e) => `${fmt(e.mb)} MB → <b>${usd(e.cash)}</b>`).join(" · ");
    return `<div class="panel-box"><h3>Counter requests</h3>
      <p>${r.maxed ? `You get the maximum <b>${r.quota} requests a day</b>.` : `You get <b>${r.quota} requests a day</b>; it grows with facility level and √(IP / 100), up to 50.`}
      Today so far: ${r.receivedToday} received, ${usd(r.revenueToday)} earned.</p>
      <p class="muted">Pay per job: ${examples}. Each job also gives 20% of its size as Bronze data. Customers come 08:00–21:00 and only 3 can wait, so answer them quickly (assign an agent) to keep all of them coming.</p></div>`;
  }

  function moneyHtml(m) {
    return kpisHtml(m) + miningHtml(m.mining) + m.services.map(serviceHtml).join("") + requestsHtml(m.requests);
  }

  ns.renderMoney = { moneyHtml };
  if (typeof module !== "undefined") module.exports = ns.renderMoney;
})(globalThis);
