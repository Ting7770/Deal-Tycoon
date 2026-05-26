// ============================================================================
//  DEAL TYCOON — bot brain (v2, threat-aware).  One primitive action per call.
//  Difficulty: per-player `botLevel` overrides global `game.botLevel`
//  ('sharp' = full strength, 'chill' = makes mistakes / less aggressive).
// ============================================================================
'use strict';
const { SETS, COLORS } = require('./deal');

const BOT_NAMES = ['Robo Rita', 'Chip Bot', 'Ada', 'Mogul-9', 'Dealbot', 'Tycoon Tim', 'Vera AI'];
function botNameFor(game) {
  const used = game.players.map(p => p.name);
  return BOT_NAMES.find(n => !used.includes(n)) || ('Bot ' + (game.players.length + 1));
}

// ---- knobs ----
const skillOf = (g, bot) => (bot && bot.botLevel) || g.botLevel || 'sharp';
const isSharp = (g, bot) => skillOf(g, bot) === 'sharp';

// ---- measurements ----
const need = (p, col) => SETS[col].size - ((p.props[col] && p.props[col].cards.length) || 0);
const setTopRent = (col) => SETS[col].rent[SETS[col].size - 1] || 0;
const worth = (g, p) => g.bankValue(p) + g._propsValue(p);

function threat(g, p) {
  let sets = 0, near = 0, frac = 0;
  for (const col in p.props) {
    const n = p.props[col].cards.length, size = SETS[col].size;
    if (n >= size) { sets++; continue; }
    frac += n / size; if (size - n === 1) near++;
  }
  return sets * 1000 + near * 60 + frac * 12 + worth(g, p) * 0.1;
}
const leader = (g, opps) => opps.slice().sort((a, b) => threat(g, b) - threat(g, a))[0] || null;
const dangerous = (g, p) => g.completeSets(p) >= 2;

function bestDealBreak(g, opps) {
  let best = null;
  for (const o of opps) for (const col in o.props) {
    if (!g.isComplete(o, col)) continue;
    const val = setTopRent(col) + (o.props[col].houses || 0) * 3 + (o.props[col].hotels || 0) * 4 + (dangerous(g, o) ? 100 : 0);
    if (!best || val > best.val) best = { targetId: o.id, color: col, val };
  }
  return best;
}

function bestPlaceColor(g, bot, c) {
  const allowed = c.kind === 'property' ? [c.color] : (c.colors === 'any' ? COLORS : c.colors);
  let best = null, bestScore = -1e9;
  for (const col of allowed) {
    const n = need(bot, col);
    if (n <= 0) { if (best === null) best = col; continue; }
    const have = (bot.props[col] && bot.props[col].cards.length) || 0;
    const score = (n === 1 ? 1000 : 0) + have * 20 - SETS[col].size * 4 + setTopRent(col);
    if (score > bestScore) { bestScore = score; best = col; }
  }
  return best;
}

function chooseTurnAction(g, bot) {
  if (g.playsLeft <= 0) return { fn: 'endTurn', args: [bot.id] };
  const sharp = isSharp(g, bot);
  const hand = bot.hand || [];
  const opps = g.players.filter(p => p.id !== bot.id);
  const lead = leader(g, opps);
  const miss = () => !sharp && Math.random() < 0.55;

  for (const c of hand) {
    if (c.kind !== 'property' && c.kind !== 'wild') continue;
    const tryCols = c.kind === 'property' ? [c.color] : (c.colors === 'any' ? COLORS : c.colors);
    for (const col of tryCols) if (need(bot, col) === 1) return { fn: 'playProperty', args: [bot.id, c.id, col] };
  }
  for (const col in bot.props) {
    if (g.isComplete(bot, col)) continue;
    for (const c of bot.props[col].cards) {
      if (c.kind !== 'wild') continue;
      const allowed = c.colors === 'any' ? COLORS : c.colors;
      for (const dest of allowed) if (dest !== col && need(bot, dest) === 1) return { fn: 'moveWild', args: [bot.id, col, c.id, dest] };
    }
  }
  const db = hand.find(c => c.kind === 'action' && c.action === 'dealbreaker');
  if (db && !miss()) {
    const t = bestDealBreak(g, opps);
    if (t) {
      const winNow = g.completeSets(bot) >= 2;               // stealing a set would be our 3rd → win
      const tgt = g.byId(t.targetId);
      const stopThreat = dangerous(g, tgt);                  // they're one set from winning
      const targetIsLeader = lead && t.targetId === lead.id; // denying the front-runner is always good
      const headsUp = opps.length <= 1;
      if (winNow || stopThreat || targetIsLeader || headsUp || !sharp)
        return { fn: 'playAction', args: [bot.id, db.id, { targetId: t.targetId, color: t.color }] };
      // otherwise hold it: don't waste Deal Breaker on a trailing player's set
    }
  }
  // liquidity: keep a little cash banked so charges don't force us to break our own sets
  if (isSharp(g, bot) && g.bankValue(bot) < 5) {
    const cash = hand.filter(c => c.kind === 'money').sort((a, b) => b.value - a.value)[0];
    if (cash) return { fn: 'playToBank', args: [bot.id, cash.id] };
  }

  const sly = hand.find(c => c.kind === 'action' && c.action === 'slydeal');
  if (sly && !miss()) {
    for (const col in bot.props) if (need(bot, col) === 1) {
      const from = (lead && g._stealable(lead).some(s => s.color === col)) ? lead : opps.find(o => g._stealable(o).some(s => s.color === col));
      if (from) { const s = g._stealable(from).find(x => x.color === col); return { fn: 'playAction', args: [bot.id, sly.id, { targetId: from.id, color: s.color, cardId: s.cardId }] }; }
    }
    const victim = lead || leader(g, opps);
    if (victim) {
      const cand = g._stealable(victim).sort((a, b) => (need(victim, a.color)) - (need(victim, b.color)) || (SETS[b.color].size) - (SETS[a.color].size))[0];
      if (cand) return { fn: 'playAction', args: [bot.id, sly.id, { targetId: victim.id, color: cand.color, cardId: cand.cardId }] };
    }
  }
  const fd = hand.find(c => c.kind === 'action' && c.action === 'forceddeal');
  if (fd && !miss()) {
    const mine = g._stealable(bot);
    if (mine.length) for (const col in bot.props) if (need(bot, col) === 1) {
      for (const o of opps) { const s = g._stealable(o).find(x => x.color === col); if (s) {
        const give = mine.find(m => need(bot, m.color) > 1) || mine[0];
        return { fn: 'playAction', args: [bot.id, fd.id, { targetId: o.id, color: s.color, cardId: s.cardId, giveColor: give.color, giveId: give.cardId }] };
      } }
    }
  }
  for (const c of hand) {
    if (c.kind !== 'property' && c.kind !== 'wild') continue;
    const col = bestPlaceColor(g, bot, c);
    if (col) return { fn: 'playProperty', args: [bot.id, c.id, col] };
  }
  let bestRent = null;
  for (const c of hand) {
    if (c.kind !== 'rent') continue;
    const allowed = c.colors === 'any' ? COLORS : c.colors;
    for (const col of allowed) { const amt = g.rentFor(bot, col); if (amt > 0 && (!bestRent || amt > bestRent.amt)) bestRent = { card: c, col, amt, any: c.colors === 'any' }; }
  }
  if (bestRent && (sharp || bestRent.amt >= 2) && !miss()) {
    const opts = { color: bestRent.col };
    const dr = hand.find(x => x.kind === 'action' && x.action === 'doublerent');
    if (dr && g.playsLeft >= 2 && bestRent.amt >= 3) opts.doubleId = dr.id;
    if (bestRent.any) { const t = lead || leader(g, opps); if (t) opts.targetId = t.id; }
    if (!bestRent.any || opts.targetId) return { fn: 'playRent', args: [bot.id, bestRent.card.id, opts] };
  }
  const debt = hand.find(c => c.kind === 'action' && c.action === 'debt');
  if (debt && !miss()) { const t = lead || leader(g, opps); if (t) return { fn: 'playAction', args: [bot.id, debt.id, { targetId: t.id }] }; }
  const bday = hand.find(c => c.kind === 'action' && c.action === 'birthday');
  if (bday) return { fn: 'playAction', args: [bot.id, bday.id, {}] };
  for (const kind of ['hotel', 'house']) {
    const card = hand.find(c => c.kind === 'action' && c.action === kind);
    if (!card) continue;
    for (const col in bot.props) {
      if (!g.isComplete(bot, col) || col === 'rail' || col === 'util') continue;
      if (kind === 'hotel' && (bot.props[col].houses || 0) < 1) continue;
      return { fn: 'playAction', args: [bot.id, card.id, { color: col }] };
    }
  }
  const pg = hand.find(c => c.kind === 'action' && c.action === 'passgo');
  if (pg && hand.length <= 6) return { fn: 'playAction', args: [bot.id, pg.id, {}] };
  const bank = pickBankable(hand);
  if (bank) return { fn: 'playToBank', args: [bot.id, bank.id] };
  return { fn: 'endTurn', args: [bot.id] };
}
function pickBankable(hand) {
  const money = hand.filter(c => c.kind === 'money').sort((a, b) => a.value - b.value);
  if (money.length) return money[money.length - 1];
  const spare = hand.filter(c => c.kind === 'rent' || (c.kind === 'action' && c.action !== 'justno')).sort((a, b) => (a.value || 0) - (b.value || 0));
  return spare[0] || null;
}

function protectedCols(g, bot) {
  const s = new Set();
  for (const col in bot.props) if (g.isComplete(bot, col) || need(bot, col) <= 1) s.add(col);
  return s;
}
function canPaySafely(g, bot, owed) {
  const prot = protectedCols(g, bot);
  let v = g.bankValue(bot);
  for (const col in bot.props) if (!prot.has(col)) for (const c of bot.props[col].cards) v += c.value || 0;
  return v >= owed;
}
function bankSubsetFor(bot, owed) {
  const cards = bot.bank.map(c => ({ id: c.id, v: c.value || 0 }));
  const total = cards.reduce((s, c) => s + c.v, 0);
  if (total < owed) return null;
  const best = new Array(total + 1).fill(null); best[0] = [];
  for (const c of cards) {
    for (let s = total; s >= 0; s--) if (best[s] && (s + c.v <= total) && !best[s + c.v]) best[s + c.v] = best[s].concat(c.id);
  }
  for (let s = owed; s <= total; s++) if (best[s]) return best[s];
  return cards.map(c => c.id);
}
function choosePayment(g, bot, owed) {
  const sel = { bank: [], props: [] };
  const sub = bankSubsetFor(bot, owed);
  if (sub) { sel.bank = sub; return sel; }
  sel.bank = bot.bank.map(c => c.id);
  let val = g.bankValue(bot);
  const prot = protectedCols(g, bot);
  const piles = Object.keys(bot.props).sort((a, b) => (prot.has(a) - prot.has(b)) || (need(bot, b) - need(bot, a)));
  for (const col of piles) {
    for (const c of bot.props[col].cards.slice().sort((a, b) => (a.value || 0) - (b.value || 0))) {
      if (val >= owed) break;
      sel.props.push({ color: col, cardId: c.id }); val += c.value || 0;
    }
    if (val >= owed) break;
  }
  return sel;
}

function nextBotActor(g) {
  if (g.phase === 'gameover') return null;
  const pend = g.pending;
  if (pend) {
    if (pend.kind === 'charge') {
      if (pend.jsnDuel) { const ch = g.byId(pend.byId); if (ch && ch.isBot) return { id: ch.id, kind: 'jsnduel' }; return null; }
      for (const tid in pend.debts) { const d = pend.debts[tid]; if (d.status === 'await') { const t = g.byId(tid); if (t && t.isBot) return { id: tid, kind: 'charge' }; } }
      return null;
    }
    if (['slydeal', 'forceddeal', 'dealbreaker'].includes(pend.kind)) {
      const who = g.byId(pend.awaiting); if (who && who.isBot) return { id: who.id, kind: 'steal' };
      return null;
    }
    return null;
  }
  if (g.phase === 'play') { const cur = g.cur(); if (cur && cur.isBot) return { id: cur.id, kind: 'turn' }; }
  return null;
}

function botStep(g) {
  const actor = nextBotActor(g);
  if (!actor) return null;
  const bot = g.byId(actor.id);
  const sharp = isSharp(g, bot);
  const safe = (fn, ...a) => { try { return g[fn](...a); } catch (e) { return { error: String(e) }; } };
  const hasJSN = () => bot.hand.some(c => c.kind === 'action' && c.action === 'justno');

  if (actor.kind === 'turn') {
    const a = chooseTurnAction(g, bot);
    let r = safe(a.fn, ...a.args);
    if (r && r.error) {
      if (a.fn !== 'endTurn') r = safe('endTurn', bot.id);
      if (r && r.needDiscard) { safe('discardCards', bot.id, chooseDiscards(bot, r.needDiscard)); safe('endTurn', bot.id); }
    } else if (a.fn === 'endTurn' && r && r.needDiscard) {
      safe('discardCards', bot.id, chooseDiscards(bot, r.needDiscard)); safe('endTurn', bot.id);
    }
    return { fn: a.fn };
  }
  if (actor.kind === 'charge') {
    const owed = g.pending.debts[bot.id].owed;
    const breaksSet = !canPaySafely(g, bot, owed);
    const big = owed >= 5;
    if (hasJSN() && (big || (sharp && breaksSet))) { const r = safe('justSayNo', bot.id); if (!r.error) return { fn: 'justSayNo' }; }
    safe('payCharge', bot.id, choosePayment(g, bot, owed));
    return { fn: 'payCharge' };
  }
  if (actor.kind === 'jsnduel') {
    const owed = g.pending.amount || 0;
    const fight = hasJSN() && (owed >= 5) && (sharp ? Math.random() < 0.75 : Math.random() < 0.35);
    safe('jsnRespond', bot.id, fight);
    return { fn: 'jsnRespond' };
  }
  if (actor.kind === 'steal') {
    const pend = g.pending;
    if (pend.targetId === bot.id) {
      let w = pend.kind === 'dealbreaker';
      if (!w && (pend.kind === 'slydeal' || pend.kind === 'forceddeal')) { const col = pend.opts.color; w = g.isComplete(bot, col) || need(bot, col) <= 1; }
      if (hasJSN() && w && (sharp || pend.kind === 'dealbreaker')) { const r = safe('justSayNo', bot.id); if (!r.error) return { fn: 'justSayNo' }; }
      safe('resolveSteal', bot.id); return { fn: 'resolveSteal' };
    } else {
      const fightBack = hasJSN() && (pend.kind === 'dealbreaker' || (sharp && Math.random() < 0.5));
      if (fightBack) { const r = safe('justSayNo', bot.id); if (!r.error) return { fn: 'justSayNo' }; }
      safe('resolveSteal', bot.id); return { fn: 'resolveSteal' };
    }
  }
  return null;
}

function chooseDiscards(bot, n) {
  const score = (c) => {
    if (c.kind === 'property' || c.kind === 'wild') return 100;
    if (c.kind === 'action' && c.action === 'justno') return 90;
    if (c.kind === 'action' && c.action === 'dealbreaker') return 75;
    if (c.kind === 'action' && ['slydeal', 'forceddeal'].includes(c.action)) return 60;
    if (c.kind === 'rent') return 50;
    if (c.kind === 'action') return 40;
    return (c.value || 0);
  };
  return bot.hand.slice().sort((a, b) => score(a) - score(b)).slice(0, n).map(c => c.id);
}

module.exports = { botStep, nextBotActor, botNameFor };
