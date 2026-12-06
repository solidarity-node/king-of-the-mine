// A small simulation of a King of the Mine match, shared by the three mockups.
// Numbers follow the real rules closely enough to feel right; it is not the
// game engine, which lives on chain.

export const art = (name) => `/art/${name}.svg`;

const BUILDINGS = {
  prospector: { name: "Prospector", art: "prospector", base: 60, growth: 1.15, gain: 1 },
  shaft: { name: "Mine Shaft", art: "mine-shaft", base: 400, growth: 1.15, gain: 5 },
  forge: { name: "Crystal Forge", art: "crystal-forge", base: 3000, growth: 1.15, gain: 30 },
  strongbox: { name: "Strongbox", art: "strongbox", base: 100, growth: 1.5, gain: 0 },
};
export { BUILDINGS };

const MATCH = 300; // seconds
const TRAVEL = { rats: 20, raid: 25 };
const RATS_FOR = 45;
const HIDE_FOR = 20;
const HIDE_COOLDOWN = 60;
const ATTACK_COOLDOWN = 30;
const SHIELD_FOR = 30;

function side(key, name, race, raceArt, buildMult, totalMult, gems, b) {
  return {
    key, name, race, raceArt, buildMult, totalMult, gems,
    b: { prospector: 0, shaft: 0, forge: 0, strongbox: 0, ...b },
    pickaxe: 0, instinct: 0, ferrets: 0,
    hideUntil: 0, hideReadyAt: 0, shieldUntil: 0,
    ready: { rats: 0, raid: 0 },
    effects: [],
  };
}

export function createGame() {
  const listeners = new Set();
  const handlers = { float: new Set(), log: new Set() };
  const start = performance.now() / 1000 - 20; // 20 s into the match
  const g = {
    me: side("me", "You", "Gnome Tinkerers", "gnome-tinkerer", 1.25, 1, 380, { prospector: 2, strongbox: 1 }),
    them: side("them", "Bot", "Goblin Raiders", "goblin-raider", 1, 0.85, 420, { prospector: 3, shaft: 0 }),
    attacks: [],
    log: [],
    nextId: 1,
    clicks: [],
    now: () => performance.now() / 1000 - start,
  };
  g.me.pickaxe = 1;
  const other = (s) => (s === g.me ? g.them : g.me);

  g.rate = (s, t = g.now()) => {
    const b = s.b;
    let r = (1 + (b.prospector * 1 + b.shaft * 5 + b.forge * 30) * s.buildMult) * s.totalMult;
    for (const e of s.effects) if (t < e.until) r += e.delta;
    return Math.max(0, r);
  };
  g.protection = (s) => {
    let p = 0, step = 0.3;
    for (let i = 0; i < s.b.strongbox; i++) { p += step; step /= 2; }
    return Math.min(p, 0.6);
  };
  g.buildCost = (s, k) => Math.round(BUILDINGS[k].base * BUILDINGS[k].growth ** s.b[k]);
  g.upgradeCost = (s, u) => Math.round(u === "pickaxe" ? 50 * 1.6 ** s.pickaxe : 300 * 2 ** s.instinct);
  g.clickGain = (s) => 1 + s.pickaxe + s.instinct * 0.1 * g.rate(s);
  g.attackCost = (s, k) => Math.round((k === "rats" ? 40 + 15 * g.rate(s) : 60 + 25 * g.rate(s)) * (s.race.startsWith("Gnome") ? 1.25 : 1));
  g.ferretCost = (s) => Math.round(30 + 10 * g.rate(s));
  g.travel = (s, k) => Math.round(TRAVEL[k] * (s.race.startsWith("Goblin") ? 0.7 : 1));
  g.loot = (from, to, at) => {
    const stockThen = to.gems + g.rate(to) * Math.max(0, at - g.now());
    let loot = stockThen * (1 - g.protection(to)) * 0.25 * (from.race.startsWith("Goblin") ? 1.5 : 1);
    return Math.min(loot, 3 * g.attackCost(from, "raid"));
  };
  g.timeLeft = () => Math.max(0, MATCH - g.now());
  g.hidden = (s) => g.now() < s.hideUntil;
  g.incomingTo = (s) => g.attacks.filter((a) => a.to === s.key);
  g.constants = { TRAVEL, RATS_FOR, HIDE_FOR, ATTACK_COOLDOWN, MATCH };

  const log = (text) => { g.log.unshift(text); g.log = g.log.slice(0, 6); handlers.log.forEach((f) => f(text)); };
  const float = (key, text, cls) => handlers.float.forEach((f) => f(key, text, cls));
  g.on = (event, fn) => { handlers[event].add(fn); return () => handlers[event].delete(fn); };
  g.subscribe = (fn) => { listeners.add(fn); fn(); return () => listeners.delete(fn); };

  const pay = (s, cost) => { if (s.gems < cost) return false; s.gems -= cost; return true; };

  // Player actions. Each returns null when done, or why it could not happen.
  g.click = () => {
    const t = performance.now();
    g.clicks = g.clicks.filter((x) => t - x < 1000);
    if (g.clicks.length >= 3 || g.timeLeft() <= 0) return "3 clicks per second at most";
    g.clicks.push(t);
    const gain = g.clickGain(g.me);
    g.me.gems += gain;
    return null;
  };
  g.build = (s, k) => {
    if (g.hidden(s)) return "Hidden: no buying";
    const cost = g.buildCost(s, k);
    if (!pay(s, cost)) return "Not enough gems";
    s.b[k]++;
    if (s === g.me) log(`You built a ${BUILDINGS[k].name}.`);
    return null;
  };
  g.upgrade = (s, u) => {
    if (g.hidden(s)) return "Hidden: no buying";
    if (!pay(s, g.upgradeCost(s, u))) return "Not enough gems";
    s[u]++;
    return null;
  };
  g.attack = (s, kind) => {
    const t = g.now();
    if (g.hidden(s)) return "Hidden: no attacking";
    if (t < s.ready[kind]) return "Cooling down";
    const arrive = t + g.travel(s, kind);
    if (arrive >= MATCH) return "Would land after the end";
    if (!pay(s, g.attackCost(s, kind))) return "Not enough gems";
    s.ready[kind] = t + ATTACK_COOLDOWN;
    g.attacks.push({ id: g.nextId++, kind, from: s.key, to: other(s).key, launched: t, arrive });
    log(s === g.me ? `You sent ${kind === "rats" ? "rats" : "a raid"} at the Bot.` : `The Bot sent ${kind === "rats" ? "rats" : "a raid"} at you!`);
    return null;
  };
  g.hide = (s) => {
    const t = g.now();
    if (t < s.hideReadyAt) return "Cooling down";
    s.hideUntil = t + HIDE_FOR;
    s.hideReadyAt = t + HIDE_COOLDOWN;
    if (s === g.me) log("You hid in your burrow.");
    return null;
  };
  g.ferret = (s) => {
    if (g.hidden(s)) return "Hidden: no buying";
    if (!pay(s, g.ferretCost(s))) return "Not enough gems";
    s.ferrets++;
    return null;
  };

  function land(a) {
    const from = g[a.from], to = g[a.to];
    const t = a.arrive;
    if (a.kind === "rats") {
      if (to.ferrets > 0) {
        to.ferrets--;
        log(`${to === g.me ? "Your" : "The Bot's"} ferret caught the rats.`);
        float(to.key, "Rats caught!", "good");
        return;
      }
      const x = g.rate(to, t) * 0.2;
      to.effects.push({ until: t + RATS_FOR, delta: -x, kind: "rats" });
      from.effects.push({ until: t + RATS_FOR, delta: x, kind: "loot" });
      log(`Rats are eating ${to === g.me ? "your" : "the Bot's"} mining: −${x.toFixed(1)}/s.`);
      float(to.key, `−${x.toFixed(1)}/s`, "bad");
      return;
    }
    if (t < to.hideUntil || t < to.shieldUntil) {
      log(`${to === g.me ? "You were" : "The Bot was"} safe from the raid.`);
      float(to.key, "Safe!", "good");
      return;
    }
    const loot = Math.min(to.gems, to.gems * (1 - g.protection(to)) * 0.25 * (from.race.startsWith("Goblin") ? 1.5 : 1));
    to.gems -= loot;
    from.gems += loot;
    to.shieldUntil = t + SHIELD_FOR;
    log(`${from === g.me ? "You raided the Bot" : "The Bot raided you"}: ${Math.round(loot)} gems.`);
    float(to.key, `−${Math.round(loot)}`, "bad");
    float(from.key, `+${Math.round(loot)}`, "good");
  }

  // For the demo, the Bot opens with rats after 6 s and a raid after 25 s,
  // so that the alerts show up early; then it plays on its own.
  const script = [
    { at: 6, kind: "rats", done: false },
    { at: 25, kind: "raid", done: false },
  ];
  const opened = performance.now() / 1000;

  // The Bot: builds, attacks when it pays, defends sometimes.
  let lastBot = 0;
  function bot(t) {
    for (const s of script) {
      if (!s.done && performance.now() / 1000 - opened >= s.at) {
        s.done = true;
        g.them.gems += g.attackCost(g.them, s.kind);
        g.them.ready[s.kind] = 0;
        g.attack(g.them, s.kind);
      }
    }
    if (t - lastBot < 1.5) return;
    lastBot = t;
    const b = g.them;
    for (const a of g.incomingTo(b)) {
      if (a.kind === "raid" && a.arrive - t < HIDE_FOR && Math.random() < 0.5 && !g.hide(b)) return;
      if (a.kind === "rats" && b.ferrets === 0 && Math.random() < 0.5 && !g.ferret(b)) return;
    }
    if (g.loot(b, g.me, t + g.travel(b, "raid")) > 1.3 * g.attackCost(b, "raid") && !g.attack(b, "raid")) return;
    if (g.rate(g.me) > 4 && Math.random() < 0.3 && !g.attack(b, "rats")) return;
    for (const k of ["shaft", "prospector"]) if (b.gems > g.buildCost(b, k) * 1.2 && !g.build(b, k)) return;
  }

  let last = g.now();
  setInterval(() => {
    const t = g.now();
    const dt = Math.max(0, Math.min(t, MATCH) - Math.min(last, MATCH));
    last = t;
    for (const s of [g.me, g.them]) {
      s.gems += g.rate(s, t) * dt;
      s.effects = s.effects.filter((e) => t < e.until);
    }
    for (const a of g.attacks.filter((a) => a.arrive <= t)) land(a);
    g.attacks = g.attacks.filter((a) => a.arrive > t);
    if (t < MATCH) bot(t);
    listeners.forEach((f) => f());
  }, 100);

  return g;
}

// ── Shared pieces of UI ──

export const fmt = (n) => Math.floor(n).toLocaleString("en-US");
export const sec = (s) => {
  s = Math.max(0, Math.ceil(s));
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${s} s`;
};

export function topbar(el, g, current) {
  el.innerHTML = `
    <div class="switch">
      <a href="./index.html"><span class="chip">← All options</span></a>
      ${["a", "b", "c"].map((o) => `<a class="${o === current ? "on" : ""}" href="./${o}.html"><span class="chip">Option ${o.toUpperCase()}</span></a>`).join("")}
      <span class="note">Mockup: a simulated match against a bot. Nothing touches the chain.</span>
    </div>
    <div class="topbar card">
      <img src="${art("gem")}" width="36" height="36" alt="">
      <span class="title">King of the Mine · 1v1 · 5 min</span>
      <div class="versus">
        <span class="side me"><img src="${art(g.me.raceArt)}" width="26" height="26" alt=""> You <b data-me-gems></b></span>
        vs
        <span class="side them"><img src="${art(g.them.raceArt)}" width="26" height="26" alt=""> Bot <b data-them-gems></b></span>
      </div>
      <span class="timer" data-timer></span>
    </div>`;
  g.subscribe(() => {
    el.querySelector("[data-me-gems]").textContent = fmt(g.me.gems);
    el.querySelector("[data-them-gems]").textContent = fmt(g.them.gems);
    el.querySelector("[data-timer]").textContent = g.timeLeft() > 0 ? `⏱ ${sec(g.timeLeft())}` : "Time is up";
  });
}

/** The action tiles: verb, concrete consequence, price and timing. */
export function tiles(g, { compact = false } = {}) {
  const me = g.me, them = g.them, t = g.now();
  const out = [];
  for (const a of g.incomingTo(me)) {
    const left = a.arrive - t;
    if (a.kind === "raid") {
      if (a.arrive < me.hideUntil) out.push({ cls: "safe", art: "hide", verb: "You are hidden", what: `The raid lands in ${sec(left)} and will find nothing.`, price: "Safe" });
      else if (t < me.hideReadyAt) out.push({ cls: "threat", art: "raid", verb: "Raid incoming!", what: `Lands in ${sec(left)}. Hide is recharging.`, price: `Hide in ${sec(me.hideReadyAt - t)}` });
      else if (left > g.constants.HIDE_FOR) out.push({ cls: "threat", art: "raid", verb: "Raid incoming!", what: `Lands in ${sec(left)}. Hide when it is ${g.constants.HIDE_FOR} s away.`, price: `≈ ${fmt(g.loot(them, me, a.arrive))} gems at risk` });
      else out.push({ cls: "threat", act: "hide", art: "hide", verb: "Hide now!", what: `Raid lands in ${sec(left)}. Your gems stay safe.`, price: "Free" });
    } else if (me.ferrets > 0) {
      out.push({ cls: "safe", art: "ferret", verb: "Ferret ready", what: `Rats land in ${sec(left)}: your ferret will catch them.`, price: "Safe" });
    } else {
      out.push({ cls: "threat", act: "ferret", art: "ferret", verb: "Buy a ferret!", what: `Rats land in ${sec(left)} and would eat 20 % of your mining.`, price: `${fmt(g.ferretCost(me))} gems` });
    }
  }
  const off = (why) => (why ? { off: true, why } : {});
  const cant = (cost, ready) => g.timeLeft() <= 0 ? "Match over" : g.hidden(me) ? "Hidden: wait" : t < ready ? `Ready in ${sec(ready - t)}` : me.gems < cost ? `Need ${fmt(cost - me.gems)} more` : null;

  const ratsCost = g.attackCost(me, "rats");
  const theirLoss = g.rate(them) * 0.2;
  out.push({ cls: "attack", act: "rats", art: "rats", verb: "Send rats", what: `They lose ${theirLoss.toFixed(1)}/s for ${g.constants.RATS_FOR} s (≈ ${fmt(theirLoss * g.constants.RATS_FOR)} gems).`, price: `${fmt(ratsCost)} gems · lands in ${g.travel(me, "rats")} s`, ...off(cant(ratsCost, me.ready.rats) ?? (them.ferrets > 0 ? "They have a ferret" : null)) });
  const raidCost = g.attackCost(me, "raid");
  const arrive = t + g.travel(me, "raid");
  const guarded = arrive < them.hideUntil ? "They are hiding" : arrive < them.shieldUntil ? "Raid shield up" : null;
  out.push({ cls: "attack", act: "raid", art: "raid", verb: "Raid them", what: `Steal ≈ ${fmt(g.loot(me, them, arrive))} gems when it lands: 25 % of what they don't protect.`, price: `${fmt(raidCost)} gems · lands in ${g.travel(me, "raid")} s`, ...off(cant(raidCost, me.ready.raid) ?? guarded) });

  const best = ["prospector", "shaft", "forge"].map((k) => ({ k, cost: g.buildCost(me, k), gain: BUILDINGS[k].gain * me.buildMult })).sort((x, y) => x.cost / x.gain - y.cost / y.gain);
  for (const b of compact ? best.slice(0, 1) : best) {
    out.push({ act: `build:${b.k}`, art: BUILDINGS[b.k].art, verb: `Build ${BUILDINGS[b.k].name}`, what: `+${b.gain.toFixed(2)} gems every second. Pays back in ${sec(b.cost / b.gain)}.`, price: `${fmt(b.cost)} gems`, ...off(cant(b.cost, 0)) });
  }
  const pc = g.upgradeCost(me, "pickaxe");
  out.push({ act: "upgrade:pickaxe", art: "prospector", verb: "Better pickaxe", what: `Each click: ${g.clickGain(me).toFixed(1)} → ${(g.clickGain(me) + 1).toFixed(1)} gems.`, price: `${fmt(pc)} gems`, ...off(cant(pc, 0)) });
  if (!compact) {
    const sc = g.buildCost(me, "strongbox");
    out.push({ act: "build:strongbox", art: "strongbox", verb: "Strongbox", what: `Protect ${Math.round(g.protection(me) * 100)} % → more of your gems from raids.`, price: `${fmt(sc)} gems`, ...off(cant(sc, 0)) });
  }
  return out;
}

export function tilesHTML(list) {
  return list
    .map((x) => `<button class="tile ${x.cls ?? ""} ${x.off ? "off" : ""}" ${x.act && !x.off ? `data-act="${x.act}"` : ""} title="${x.why ?? ""}">
      <img src="${art(x.art)}" alt="">
      <span class="verb">${x.verb}</span>
      <span class="what">${x.what}</span>
      <span class="price">${x.off ? x.why : x.price}</span>
    </button>`)
    .join("");
}

/** Wires clicks on [data-act] elements inside root to game actions. */
export function wireActions(root, g) {
  root.addEventListener("pointerdown", (e) => {
    const el = e.target.closest("[data-act]");
    if (!el) return;
    const [verb, arg] = el.dataset.act.split(":");
    const me = g.me;
    const why = verb === "rats" || verb === "raid" ? g.attack(me, verb)
      : verb === "build" ? g.build(me, arg)
      : verb === "upgrade" ? g.upgrade(me, arg)
      : verb === "hide" ? g.hide(me)
      : verb === "ferret" ? g.ferret(me)
      : null;
    if (why) { el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); }
  });
}

/** A number floating up from a point inside a positioned container. */
export function floatText(container, x, y, text, cls = "") {
  const f = document.createElement("span");
  f.className = `floater ${cls}`;
  f.style.left = `${x}px`;
  f.style.top = `${y}px`;
  f.textContent = text;
  container.appendChild(f);
  setTimeout(() => f.remove(), 900);
}

export function wireGem(button, g, onGain) {
  button.addEventListener("pointerdown", (e) => {
    const rect = button.getBoundingClientRect();
    const why = g.click();
    if (why) { button.classList.remove("shake"); void button.offsetWidth; button.classList.add("shake"); return; }
    floatText(button, e.clientX - rect.left, e.clientY - rect.top, `+${g.clickGain(g.me).toFixed(1)}`);
    onGain?.();
  });
}

export function journalHTML(g) {
  return g.log.length ? `<ul class="journal">${g.log.map((l) => `<li>${l}</li>`).join("")}</ul>` : `<p class="muted">Nothing yet.</p>`;
}
