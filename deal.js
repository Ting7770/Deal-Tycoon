// ============================================================================
//  DEAL TYCOON — engine (authoritative). An original property-dealing card game
//  in the tradition of fast card-trading games. Mechanics only; original theme.
// ============================================================================

// ---- color sets: size to complete + rent ladder ----------------------------
const SETS = {
  brown:  { label: 'Brown',      size: 2, rent: [1, 2],       hex: '#8d5a3c' },
  cyan:   { label: 'Light Blue', size: 3, rent: [1, 2, 3],    hex: '#7cc6e8' },
  pink:   { label: 'Pink',       size: 3, rent: [1, 2, 4],    hex: '#d56aa9' },
  orange: { label: 'Orange',     size: 3, rent: [1, 3, 5],    hex: '#e08e3c' },
  red:    { label: 'Red',        size: 3, rent: [2, 3, 6],    hex: '#d6463f' },
  yellow: { label: 'Yellow',     size: 3, rent: [2, 4, 6],    hex: '#e6c12e' },
  green:  { label: 'Green',      size: 3, rent: [2, 4, 7],    hex: '#3f9b5e' },
  blue:   { label: 'Blue',       size: 2, rent: [3, 8],       hex: '#3f63c9' },
  rail:   { label: 'Transit',    size: 4, rent: [1, 2, 3, 4], hex: '#2b2f38' },
  util:   { label: 'Utility',    size: 2, rent: [1, 2],       hex: '#9aa66b' },
};
const COLORS = Object.keys(SETS);

// payment / corner value per color (wild = 0)
const COLOR_VALUE = { brown: 1, cyan: 1, pink: 2, orange: 2, red: 3, yellow: 3, green: 4, blue: 4, rail: 2, util: 2 };

// world-city property names per color (original theme)
const CITIES = {
  brown:  ['Lagos', 'Nairobi'],
  cyan:   ['Lima', 'Quito', 'Bogotá'],
  pink:   ['Cairo', 'Tunis', 'Rabat'],
  orange: ['Mumbai', 'Delhi', 'Karachi'],
  red:    ['Bangkok', 'Hanoi', 'Manila'],
  yellow: ['Athens', 'Rome', 'Madrid'],
  green:  ['Tokyo', 'Seoul', 'Beijing'],
  blue:   ['London', 'Paris'],
  rail:   ['North Line', 'South Line', 'East Line', 'West Line'],
  util:   ['Power Plant', 'Water Works'],
};

const PLAYER_COLORS = ['#d94f3d', '#3f7fd9', '#e0a52b', '#5aa469', '#9b5ade'];

// ---- deck builder ----------------------------------------------------------
let _uid = 0;
const card = (o) => ({ id: 'c' + (_uid++), ...o });

function buildDeck() {
  const deck = [];

  // money
  const moneyCounts = { 10: 1, 5: 2, 4: 3, 3: 3, 2: 5, 1: 6 };
  for (const v in moneyCounts) for (let i = 0; i < moneyCounts[v]; i++) deck.push(card({ kind: 'money', value: +v }));

  // properties
  for (const color of COLORS) for (const name of CITIES[color]) deck.push(card({ kind: 'property', color, name, value: COLOR_VALUE[color] }));

  // property wildcards (two-color + rainbow)
  const wilds = [
    ['pink', 'orange'], ['pink', 'orange'],
    ['red', 'yellow'], ['red', 'yellow'],
    ['green', 'blue'],
    ['cyan', 'brown'],
    ['cyan', 'rail'],
    ['green', 'rail'],
    ['rail', 'util'],
  ];
  for (const cs of wilds) deck.push(card({ kind: 'wild', colors: cs, value: 0 }));
  for (let i = 0; i < 2; i++) deck.push(card({ kind: 'wild', colors: 'any', value: 0 })); // rainbow

  // rent cards (two-color, charge everyone) + wild rent (one target)
  const rentPairs = [['pink', 'orange'], ['pink', 'orange'], ['red', 'yellow'], ['red', 'yellow'],
  ['green', 'blue'], ['green', 'blue'], ['cyan', 'brown'], ['cyan', 'brown'], ['rail', 'util'], ['rail', 'util']];
  for (const cs of rentPairs) deck.push(card({ kind: 'rent', colors: cs, value: 1 }));
  for (let i = 0; i < 3; i++) deck.push(card({ kind: 'rent', colors: 'any', value: 3 })); // wild rent (single target)

  // action cards
  const actions = {
    passgo: [10, 1], birthday: [3, 2], debt: [3, 3], slydeal: [3, 3], forceddeal: [3, 3],
    dealbreaker: [2, 5], justno: [3, 4], house: [3, 3], hotel: [2, 4], doublerent: [2, 1],
  };
  for (const a in actions) { const [cnt, val] = actions[a]; for (let i = 0; i < cnt; i++) deck.push(card({ kind: 'action', action: a, value: val })); }

  return deck;
}

function shuffle(a) { const arr = a.slice(); for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }

const ACTION_LABEL = {
  passgo: 'Pass Go', birthday: "It's My Birthday", debt: 'Debt Collector', slydeal: 'Sly Deal',
  forceddeal: 'Forced Deal', dealbreaker: 'Deal Breaker', justno: 'Just Say No', house: 'House',
  hotel: 'Hotel', doublerent: 'Double Rent',
};

// ============================================================================
class Game {
  constructor() { this.botLevel = 'sharp'; this.reset(); }

  reset() {
    this.phase = 'lobby';            // lobby | play | gameover
    this.players = [];
    this.turn = 0;
    this.deck = [];
    this.discard = [];
    this.log = [];
    this.winner = null;
    this.playsLeft = 0;
    this.hasDrawn = false;
    this.pending = null;             // active interrupt (charge/steal/jsn)
    this.doubleRentArmed = 0;        // pending rent multiplier from Double Rent
  }

  // ---- lobby --------------------------------------------------------------
  addPlayer(name) {
    if (this.phase !== 'lobby') return { error: 'Game already started.' };
    if (this.players.length >= 5) return { error: 'Table is full (5 players).' };
    const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const idx = this.players.length;
    this.players.push({
      id, name: (name || `Player ${idx + 1}`).slice(0, 14), color: PLAYER_COLORS[idx],
      hand: [], bank: [], props: {},   // props: color -> { cards:[], houses:0, hotels:0 }
    });
    this.pushLog(`${this.players[idx].name} joined.`);
    return { id };
  }
  removePlayerInLobby(id) {
    if (this.phase !== 'lobby') return;
    this.players = this.players.filter(p => p.id !== id);
    this.players.forEach((p, i) => { p.color = PLAYER_COLORS[i]; });
  }

  start() {
    if (this.players.length < 2) return { error: 'Need at least 2 players.' };
    this.deck = buildDeck();
    this.deck = shuffle(this.deck);
    this.discard = [];
    for (const p of this.players) { p.hand = []; p.bank = []; p.props = {}; }
    this.winner = null; this.pending = null; this.doubleRentArmed = 0; this.discard = [];
    for (const p of this.players) for (let i = 0; i < 5; i++) p.hand.push(this.deck.pop());
    this.phase = 'play';
    this.turn = 0;
    this._beginTurn();
    return { ok: true };
  }

  // ---- helpers ------------------------------------------------------------
  cur() { return this.players[this.turn]; }
  byId(id) { return this.players.find(p => p.id === id); }
  isTurn(id) { return this.cur() && this.cur().id === id; }
  pushLog(m) { this.log.unshift({ t: Date.now(), m }); if (this.log.length > 40) this.log.pop(); }

  _draw(p, n) {
    for (let i = 0; i < n; i++) {
      if (this.deck.length === 0) { // reshuffle discard
        if (this.discard.length === 0) return;
        this.deck = shuffle(this.discard); this.discard = [];
      }
      p.hand.push(this.deck.pop());
    }
  }

  _beginTurn() {
    const p = this.cur();
    this._draw(p, p.hand.length === 0 ? 5 : 2);
    this.playsLeft = 3;
    this.hasDrawn = true;
    this.doubleRentArmed = 0;
    this.pushLog(`${p.name}'s turn.`);
  }

  bankValue(p) { return p.bank.reduce((s, c) => s + (c.value || 0), 0); }

  // count complete sets for a player (distinct colors)
  completeSets(p) {
    let n = 0;
    for (const color in p.props) if (this.isComplete(p, color)) n++;
    return n;
  }
  setSizeIn(p, color) { const pile = p.props[color]; if (!pile) return 0; return pile.cards.length; }
  isComplete(p, color) { const pile = p.props[color]; return !!pile && pile.cards.length >= SETS[color].size; }

  // rent owed for a color group owned by p (uses ladder, capped, + house/hotel on complete)
  rentFor(p, color) {
    const pile = p.props[color]; if (!pile || pile.cards.length === 0) return 0;
    const n = Math.min(pile.cards.length, SETS[color].size);
    let rent = SETS[color].rent[n - 1] || 0;
    if (this.isComplete(p, color)) { rent += (pile.houses || 0) * 3 + (pile.hotels || 0) * 4; }
    return rent;
  }

  _ensurePile(p, color) { if (!p.props[color]) p.props[color] = { cards: [], houses: 0, hotels: 0 }; return p.props[color]; }
  // delete an emptied pile but keep its House/Hotel cards in the game (to the discard)
  _dropPile(owner, color) {
    const pile = owner.props[color];
    if (pile && pile._buildings && pile._buildings.length) { this.discard.push(...pile._buildings); }
    delete owner.props[color];
  }

  // ---- playing cards (current player, up to 3 plays) ----------------------
  _takeFromHand(p, cardId) { const i = p.hand.findIndex(c => c.id === cardId); if (i < 0) return null; return p.hand.splice(i, 1)[0]; }

  playToBank(id, cardId) {
    const e = this._canPlay(id); if (e) return e;
    const p = this.cur();
    const c = p.hand.find(x => x.id === cardId);
    if (!c) return { error: 'Card not in hand.' };
    if (c.kind === 'property' || c.kind === 'wild') return { error: "Properties can't be banked." };
    this._takeFromHand(p, cardId); p.bank.push(c);
    this.playsLeft--;
    this.pushLog(`${p.name} banked $${c.value}M${c.kind === 'action' ? ` (${ACTION_LABEL[c.action]})` : ''}.`);
    return { ok: true };
  }

  playProperty(id, cardId, color) {
    const e = this._canPlay(id); if (e) return e;
    const p = this.cur();
    const c = p.hand.find(x => x.id === cardId);
    if (!c || (c.kind !== 'property' && c.kind !== 'wild')) return { error: 'Not a property.' };
    let col = color;
    if (c.kind === 'property') col = c.color;
    else { // wild
      const allowed = c.colors === 'any' ? COLORS : c.colors;
      if (!allowed.includes(col)) return { error: 'That wild cannot be that color.' };
    }
    this._takeFromHand(p, cardId);
    const pile = this._ensurePile(p, col);
    if (c.kind === 'wild') c._assigned = col;
    pile.cards.push(c);
    this.playsLeft--;
    this.pushLog(`${p.name} placed ${c.kind === 'wild' ? 'a wild property' : c.name} in ${SETS[col].label}.`);
    this._checkWin();
    return { ok: true };
  }

  // move a wild already on the table to another color (free, doesn't cost a play)
  moveWild(id, color, cardId, toColor) {
    if (!this.isTurn(id) || this.phase !== 'play' || this.pending) return { error: 'Not now.' };
    const p = this.cur(); const pile = p.props[color]; if (!pile) return { error: 'No such pile.' };
    const i = pile.cards.findIndex(c => c.id === cardId && c.kind === 'wild'); if (i < 0) return { error: 'Not a wild there.' };
    const c = pile.cards[i];
    const allowed = c.colors === 'any' ? COLORS : c.colors;
    if (!allowed.includes(toColor)) return { error: 'That wild cannot be that color.' };
    pile.cards.splice(i, 1); if (!pile.cards.length) this._dropPile(p, color);
    const dest = this._ensurePile(p, toColor); c._assigned = toColor; dest.cards.push(c);
    this.pushLog(`${p.name} moved a wild to ${SETS[toColor].label}.`);
    this._checkWin();
    return { ok: true };
  }

  _canPlay(id) {
    if (this.phase !== 'play') return { error: 'Not in play.' };
    if (!this.isTurn(id)) return { error: 'Not your turn.' };
    if (this.pending) return { error: 'Resolve the current action first.' };
    if (this.playsLeft <= 0) return { error: 'No plays left — end your turn.' };
    return null;
  }

  // ---- action cards -------------------------------------------------------
  playAction(id, cardId, opts = {}) {
    const e = this._canPlay(id); if (e) return e;
    const p = this.cur();
    const c = p.hand.find(x => x.id === cardId);
    if (!c || c.kind !== 'action') return { error: 'Not an action card.' };
    const a = c.action;
    if (a === 'justno') return { error: 'Just Say No can only be played in response.' };
    if (a === 'house' || a === 'hotel') return this._playBuilding(p, c, a, opts);
    if (a === 'passgo') { this._takeFromHand(p, cardId); this.discard.push(c); this.playsLeft--; this._draw(p, 2); this.pushLog(`${p.name} played Pass Go and drew 2.`); return { ok: true }; }
    if (a === 'doublerent') return { error: 'Play Double Rent together with a Rent card.' };

    // targeted / charge actions
    if (a === 'birthday') return this._startCharge(p, c, 'birthday', null);
    if (a === 'debt') { if (!this.byId(opts.targetId) || opts.targetId === p.id) return { error: 'Pick a target.' }; return this._startCharge(p, c, 'debt', opts.targetId); }
    if (a === 'slydeal') return this._startSteal(p, c, 'slydeal', opts);
    if (a === 'forceddeal') return this._startSteal(p, c, 'forceddeal', opts);
    if (a === 'dealbreaker') return this._startSteal(p, c, 'dealbreaker', opts);
    return { error: 'Unknown action.' };
  }

  playRent(id, cardId, opts = {}) {
    const e = this._canPlay(id); if (e) return e;
    const p = this.cur();
    const c = p.hand.find(x => x.id === cardId);
    if (!c || c.kind !== 'rent') return { error: 'Not a rent card.' };
    const color = opts.color;
    const allowed = c.colors === 'any' ? COLORS : c.colors;
    if (!allowed.includes(color)) return { error: 'Pick a color this rent card covers.' };
    const base = this.rentFor(p, color);
    if (base <= 0) return { error: `You have no ${SETS[color].label} properties to charge rent on.` };
    // optional double rent
    let mult = 1; let drCard = null;
    if (opts.doubleId) {
      drCard = p.hand.find(x => x.id === opts.doubleId && x.kind === 'action' && x.action === 'doublerent');
      if (!drCard) return { error: 'No Double Rent card.' };
      if (this.playsLeft < 2) return { error: 'Double Rent needs 2 plays available.' };
      mult = 2;
    }
    const amount = base * mult;
    // wild rent => single target; color rent => everyone
    let targets;
    if (c.colors === 'any') { if (!this.byId(opts.targetId) || opts.targetId === p.id) return { error: 'Pick one player to charge.' }; targets = [opts.targetId]; }
    else targets = this.players.filter(x => x.id !== p.id).map(x => x.id);

    this._takeFromHand(p, cardId); this.discard.push(c);
    this.playsLeft--;
    if (drCard) { this._takeFromHand(p, drCard.id); this.discard.push(drCard); this.playsLeft--; }
    this.pushLog(`${p.name} charges ${SETS[color].label} rent: $${amount}M${mult > 1 ? ' (doubled!)' : ''}.`);
    this._beginCharge(p.id, targets, amount, `${SETS[color].label} rent`);
    return { ok: true };
  }

  _startCharge(p, c, kind, targetId) {
    this._takeFromHand(p, c.id); this.discard.push(c); this.playsLeft--;
    if (kind === 'birthday') {
      this.pushLog(`${p.name} played It's My Birthday — everyone pays $2M.`);
      this._beginCharge(p.id, this.players.filter(x => x.id !== p.id).map(x => x.id), 2, 'birthday gift');
    } else { // debt
      this.pushLog(`${p.name} played Debt Collector on ${this.byId(targetId).name} — $5M.`);
      this._beginCharge(p.id, [targetId], 5, 'debt');
    }
    return { ok: true };
  }

  _beginCharge(byId, targetIds, amount, reason) {
    const debts = {};
    for (const tid of targetIds) debts[tid] = { owed: amount, status: 'await', jsn: null };
    this.pending = { kind: 'charge', byId, reason, amount, debts };
    this._autoSettleEmpty();
  }
  // players with nothing to pay auto-settle at 0
  _autoSettleEmpty() {
    if (!this.pending || this.pending.kind !== 'charge') return;
    for (const tid in this.pending.debts) {
      const d = this.pending.debts[tid];
      if (d.status !== 'await') continue;
      const t = this.byId(tid);
      if (t.bank.length === 0 && Object.keys(t.props).length === 0) { d.status = 'paid'; this.pushLog(`${t.name} has nothing to pay.`); }
    }
    this._maybeFinishCharge();
  }

  // target pays with chosen cards
  payCharge(id, sel = {}) {
    if (!this.pending || this.pending.kind !== 'charge') return { error: 'No charge active.' };
    const d = this.pending.debts[id]; if (!d || d.status !== 'await') return { error: 'Nothing to pay.' };
    const t = this.byId(id); const charger = this.byId(this.pending.byId);
    const bankIds = sel.bank || []; const propRefs = sel.props || []; // props: [{color,cardId}]
    // gather chosen cards & value
    let value = 0; const takeBank = []; const takeProps = [];
    for (const cid of bankIds) { const c = t.bank.find(x => x.id === cid); if (!c) return { error: 'Bad bank card.' }; value += c.value || 0; takeBank.push(c); }
    for (const pr of propRefs) { const pile = t.props[pr.color]; const c = pile && pile.cards.find(x => x.id === pr.cardId); if (!c) return { error: 'Bad property.' }; value += c.value || 0; takeProps.push({ pr, c }); }
    const totalAvail = this.bankValue(t) + this._propsValue(t);
    if (value < d.owed && value < totalAvail) return { error: `Pay $${d.owed}M (or everything you have).` };
    // transfer
    for (const c of takeBank) { t.bank.splice(t.bank.findIndex(x => x.id === c.id), 1); charger.bank.push(c); }
    for (const { pr, c } of takeProps) {
      const pile = t.props[pr.color]; pile.cards.splice(pile.cards.findIndex(x => x.id === c.id), 1); if (!pile.cards.length) this._dropPile(t, pr.color);
      // received property goes to charger; wild keeps assignment, property to its own color
      const col = c.kind === 'wild' ? (c._assigned || (c.colors === 'any' ? COLORS[0] : c.colors[0])) : c.color;
      c._assigned = c.kind === 'wild' ? col : undefined;
      this._ensurePile(charger, col).cards.push(c);
    }
    d.status = 'paid';
    this.pushLog(`${t.name} paid ${charger.name} $${value}M.`);
    this._checkWin();
    this._maybeFinishCharge();
    return { ok: true };
  }
  _propsValue(p) { let v = 0; for (const col in p.props) for (const c of p.props[col].cards) v += c.value || 0; return v; }

  _maybeFinishCharge() {
    if (!this.pending || this.pending.kind !== 'charge') return;
    const allDone = Object.values(this.pending.debts).every(d => d.status === 'paid' || d.status === 'cancelled');
    if (allDone) { this.pending = null; }
  }

  // ---- Just Say No --------------------------------------------------------
  // can be played by a target of a charge, or by a target of a steal
  justSayNo(id) {
    if (!this.pending) return { error: 'Nothing to say no to.' };
    const p = this.byId(id);
    const has = p.hand.find(c => c.kind === 'action' && c.action === 'justno');
    if (!has) return { error: 'You have no Just Say No.' };

    if (this.pending.kind === 'charge') {
      const d = this.pending.debts[id]; if (!d || d.status !== 'await') return { error: "You're not being charged." };
      this._takeFromHand(p, has.id); this.discard.push(has);
      // cancel this debt, but charger may JSN back
      this.pending.jsnDuel = { defender: id, debtId: id, turnLast: id };
      d.status = 'jsn';
      this.pushLog(`${p.name} played Just Say No!`);
      this._jsnAutoOrWait();
      return { ok: true };
    }
    // steal
    if (['slydeal', 'forceddeal', 'dealbreaker'].includes(this.pending.kind)) {
      if (this.pending.targetId !== id && this.pending.byId !== id) return { error: 'Not part of this.' };
      this._takeFromHand(p, has.id); this.discard.push(has);
      this.pending.jsnCount = (this.pending.jsnCount || 0) + 1;
      this.pending.jsnLast = id;
      this.pushLog(`${p.name} played Just Say No!`);
      // toggles who must respond; resolution happens when a side declines
      this.pending.awaiting = (id === this.pending.targetId) ? this.pending.byId : this.pending.targetId;
      return { ok: true };
    }
    return { error: 'Nothing to say no to.' };
  }

  // charger responds to a target's JSN: re-impose (needs own JSN) or accept cancellation
  jsnRespond(id, fight) {
    if (!this.pending || !this.pending.jsnDuel) return { error: 'No Just Say No to answer.' };
    const duel = this.pending.jsnDuel;
    const charger = this.byId(this.pending.byId);
    if (id !== this.pending.byId) return { error: 'Only the charger can respond.' };
    const d = this.pending.debts[duel.debtId];
    if (!fight) { d.status = 'cancelled'; this.pending.jsnDuel = null; this.pushLog(`${charger.name} let it go.`); this._maybeFinishCharge(); return { ok: true }; }
    const has = charger.hand.find(c => c.kind === 'action' && c.action === 'justno');
    if (!has) return { error: 'You have no Just Say No to fight back.' };
    this._takeFromHand(charger, has.id); this.discard.push(has);
    this.pushLog(`${charger.name} fought back with Just Say No!`);
    // back to the defender, who owes again unless they JSN once more
    d.status = 'await';
    this.pending.jsnDuel = null;
    return { ok: true };
  }
  _jsnAutoOrWait() {
    // if the charger has no JSN, auto-cancel after a beat; else wait for jsnRespond
    const charger = this.byId(this.pending.byId);
    const has = charger.hand.find(c => c.kind === 'action' && c.action === 'justno');
    if (!has) { const duel = this.pending.jsnDuel; this.pending.debts[duel.debtId].status = 'cancelled'; this.pending.jsnDuel = null; this.pushLog(`${charger.name} has no answer — cancelled.`); this._maybeFinishCharge(); }
  }

  // ---- steals -------------------------------------------------------------
  _stealable(p) { // properties not in a complete set
    const out = [];
    for (const color in p.props) {
      if (this.isComplete(p, color)) continue;
      for (const c of p.props[color].cards) out.push({ color, cardId: c.id });
    }
    return out;
  }
  _startSteal(p, c, kind, opts) {
    const target = this.byId(opts.targetId);
    if (!target || target.id === p.id) return { error: 'Pick a target player.' };
    if (kind === 'dealbreaker') {
      const color = opts.color; if (!this.isComplete(target, color)) return { error: 'Deal Breaker needs a complete set.' };
    } else {
      // sly/forced: a single, non-complete property
      const ok = this._stealable(target).some(s => s.color === opts.color && s.cardId === opts.cardId);
      if (!ok) return { error: 'Pick a property not in a complete set.' };
      if (kind === 'forceddeal') {
        const mine = this._stealable(p).some(s => s.color === opts.giveColor && s.cardId === opts.giveId);
        if (!mine) return { error: 'Pick one of your own properties to give.' };
      }
    }
    this._takeFromHand(p, c.id); this.discard.push(c); this.playsLeft--;
    this.pending = { kind, byId: p.id, targetId: target.id, opts: { ...opts }, awaiting: target.id, jsnCount: 0 };
    this.pushLog(`${p.name} played ${ACTION_LABEL[kind]} on ${target.name}.`);
    return { ok: true };
  }
  // target allows the steal (or charger finalizes after JSN duel resolves)
  resolveSteal(id) {
    if (!this.pending || !['slydeal', 'forceddeal', 'dealbreaker'].includes(this.pending.kind)) return { error: 'No steal pending.' };
    // only the player who currently must act can pass (allow). The "awaiting" side allowing = let it resolve per JSN parity.
    if (id !== this.pending.awaiting) return { error: 'Not your call.' };
    // even # of JSNs (incl 0) => action happens; odd => cancelled
    const cancelled = (this.pending.jsnCount % 2) === 1;
    const pend = this.pending; const by = this.byId(pend.byId); const target = this.byId(pend.targetId);
    if (cancelled) { this.pushLog(`${ACTION_LABEL[pend.kind]} was cancelled.`); this.pending = null; return { ok: true }; }
    const o = pend.opts;
    if (pend.kind === 'slydeal') this._moveProp(target, by, o.color, o.cardId);
    else if (pend.kind === 'forceddeal') { this._moveProp(target, by, o.color, o.cardId); this._moveProp(by, target, o.giveColor, o.giveId); }
    else if (pend.kind === 'dealbreaker') {
      const pile = target.props[o.color]; const dest = this._ensurePile(by, o.color);
      dest.cards.push(...pile.cards); dest.houses += pile.houses || 0; dest.hotels += pile.hotels || 0;
      dest._buildings = (dest._buildings || []).concat(pile._buildings || []);
      delete target.props[o.color];
      this.pushLog(`${by.name} stole ${target.name}'s ${SETS[o.color].label} set!`);
    }
    this.pending = null;
    this._checkWin();
    return { ok: true };
  }
  _moveProp(from, to, color, cardId) {
    const pile = from.props[color]; if (!pile) return; const i = pile.cards.findIndex(c => c.id === cardId); if (i < 0) return;
    const c = pile.cards.splice(i, 1)[0]; if (!pile.cards.length) this._dropPile(from, color);
    const col = c.kind === 'wild' ? color : c.color;
    if (c.kind === 'wild') c._assigned = col;
    this._ensurePile(to, col).cards.push(c);
  }

  // ---- houses / hotels ----------------------------------------------------
  _playBuilding(p, c, kind, opts) {
    const color = opts.color; const pile = p.props[color];
    if (!pile || !this.isComplete(p, color)) return { error: `${ACTION_LABEL[kind]} needs a complete set.` };
    if (color === 'rail' || color === 'util') return { error: 'No buildings on Transit or Utility.' };
    if (kind === 'hotel' && (pile.houses || 0) < 1) return { error: 'Build a House first.' };
    this._takeFromHand(p, c.id);
    if (kind === 'house') pile.houses = (pile.houses || 0) + 1; else pile.hotels = (pile.hotels || 0) + 1;
    pile._buildings = pile._buildings || []; pile._buildings.push(c);
    this.playsLeft--;
    this.pushLog(`${p.name} added a ${kind === 'house' ? 'House' : 'Hotel'} to ${SETS[color].label}.`);
    return { ok: true };
  }

  // ---- end of turn --------------------------------------------------------
  endTurn(id) {
    if (!this.isTurn(id) || this.phase !== 'play') return { error: 'Not your turn.' };
    if (this.pending) return { error: 'Resolve the current action first.' };
    const p = this.cur();
    if (p.hand.length > 7) return { error: `Discard down to 7 first (you have ${p.hand.length}).`, needDiscard: p.hand.length - 7 };
    this.turn = (this.turn + 1) % this.players.length;
    this._beginTurn();
    return { ok: true };
  }
  discardCards(id, cardIds) {
    if (!this.isTurn(id)) return { error: 'Not your turn.' };
    const p = this.cur();
    const over = p.hand.length - 7; if (over <= 0) return { error: 'No need to discard.' };
    if (!Array.isArray(cardIds) || cardIds.length !== over) return { error: `Discard exactly ${over}.` };
    for (const cid of cardIds) { const c = this._takeFromHand(p, cid); if (c) this.discard.push(c); }
    this.pushLog(`${p.name} discarded ${over}.`);
    return { ok: true };
  }

  _checkWin() {
    for (const p of this.players) {
      if (this.completeSets(p) >= 3) { this.phase = 'gameover'; this.winner = p.id; this.pushLog(`🏆 ${p.name} wins with 3 full sets!`); return; }
    }
  }

  // ---- serialize (hands hidden per viewer) --------------------------------
  stateFor(viewerId) {
    const meTurn = this.cur() ? this.cur().id : null;
    return {
      phase: this.phase,
      sets: SETS,
      botLevel: this.botLevel,
      turnId: meTurn,
      turn: this.turn,
      playsLeft: this.playsLeft,
      deckLeft: this.deck.length,
      discardTop: this.discard.length ? this.discard[this.discard.length - 1] : null,
      pending: this._pendingView(viewerId),
      log: this.log.slice(0, 14),
      winner: this.winner,
      players: this.players.map(p => {
        const isV = p.id === viewerId;
        return {
          id: p.id, name: p.name, color: p.color, isBot: !!p.isBot,
          handCount: p.hand.length,
          hand: (isV || this.phase === 'gameover') ? p.hand : undefined,
          bank: p.bank, bankValue: this.bankValue(p),
          props: this._propsView(p),
          sets: this.completeSets(p),
        };
      }),
    };
  }
  _propsView(p) {
    const out = {};
    for (const color in p.props) {
      const pile = p.props[color];
      out[color] = { cards: pile.cards.map(c => ({ id: c.id, kind: c.kind, name: c.name, color: c.color, colors: c.colors, assigned: c._assigned, value: c.value })), houses: pile.houses || 0, hotels: pile.hotels || 0, complete: this.isComplete(p, color), need: SETS[color].size };
    }
    return out;
  }
  _pendingView() {
    if (!this.pending) return null;
    const pd = this.pending;
    if (pd.kind === 'charge') return { kind: 'charge', byId: pd.byId, reason: pd.reason, amount: pd.amount, debts: pd.debts, jsnDuel: pd.jsnDuel || null };
    return { kind: pd.kind, byId: pd.byId, targetId: pd.targetId, opts: pd.opts, awaiting: pd.awaiting, jsnCount: pd.jsnCount || 0 };
  }
}

module.exports = { Game, SETS, COLORS, ACTION_LABEL };
