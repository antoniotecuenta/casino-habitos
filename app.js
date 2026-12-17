/* Casino de Hábitos — app web sin servidor. Los datos viven en el navegador (localStorage). */
'use strict';

// ---------- Constantes ----------
const COLORS = {
  RED:    { name: 'Rojo',     hex: '#e04545' },
  BLUE:   { name: 'Azul',     hex: '#3d7be0' },
  GREEN:  { name: 'Verde',    hex: '#2fb062' },
  YELLOW: { name: 'Amarillo', hex: '#f0cf3a' },
  PURPLE: { name: 'Morado',   hex: '#9457da' },
  ORANGE: { name: 'Naranja',  hex: '#f0842f' },
  GOLD:   { name: 'Dorado',   hex: '#f2c230' },
};
const STD = ['RED', 'BLUE', 'GREEN', 'YELLOW', 'PURPLE', 'ORANGE'];

const SEG = {
  T1:      { label: 'Tier 1',  fill: '#1b1b20', text: '#d8d8de' },
  T2:      { label: 'Tier 2',  fill: '#6a1d2a', text: '#ffe1e6' },
  T3:      { label: 'Tier 3',  fill: '#0f5a42', text: '#d9fbe9' },
  BONUS:   { label: 'Bonus',   fill: '#f4efe4', text: '#1a1a1a' },
  JACKPOT: { label: 'JACKPOT', fill: '#f2c230', text: '#241800' },
};
const TIER_NUM = { T1: 1, T2: 2, T3: 3 };

const BONUS_SEGS = [
  { key: '25',     label: '25%',    fill: '#f0c22e', text: '#241800' },
  { key: '50',     label: '50%',    fill: '#d9333f', text: '#fff' },
  { key: '75',     label: '75%',    fill: '#3d6fe0', text: '#fff' },
  { key: 'EXTRA',  label: 'Extra',  fill: '#c22a36', text: '#fff' },
  { key: 'GRATIS', label: 'Gratis', fill: '#2a9a4a', text: '#fff' },
];

const DISCOUNT_MINUTES = 10;
const STORE_KEY = 'casino-habitos-v1';

const uid = () => Math.random().toString(36).slice(2, 10);

function emptyPrizes() {
  return Object.fromEntries(['T1', 'T2', 'T3', 'J1', 'J2', 'J3'].map(k => [k, { text: '', minutes: 0 }]));
}
const PKEYS = ['T1', 'T2', 'T3', 'J1', 'J2', 'J3'];
const BANK_HINT = { T1: 'Ej.: Coca-Cola', T2: 'Ej.: minutos de serie', T3: 'Ej.: película completa',
  J1: 'Ej.: postre especial', J2: 'Ej.: cena pedida', J3: 'Ej.: libro que quieras' };
const prizeName = k => k.startsWith('J') ? `Jackpot nivel ${k[1]}` : `Tier ${k[1]}`;
const emptyBank = () => Object.fromEntries(PKEYS.map(k => [k, []]));
const bankItems = k => ((S.bank && S.bank[k]) || []).filter(p => (p.text || '').trim());
// Premio = cantidad + texto ("2" + "Coca-Colas", "15" + "minutos de redes").

const qtyOf = p => Number(p.qty ?? p.minutes ?? 1) || 0;
const prizeLabel = p => { const q = qtyOf(p), t = (p.text || '').trim(); return q > 0 && !/^\d/.test(t) ? `${q} ${t}` : t; };
const timerMinutes = () => 0; // sin cronómetros: los premios solo se marcan como usados
// Saca un premio al azar del banco de ese nivel (distinto de `avoid` si se puede)
function drawPrize(k, avoid) {
  const items = bankItems(k);
  if (!items.length) return { id: null, text: `Agrega premios al banco de ${prizeName(k)} en Ajustes`, qty: 0 };
  const pool = items.length > 1 && avoid ? items.filter(p => p.id !== avoid) : items;
  return pool[Math.floor(Math.random() * pool.length)];
}
const msPrize = m => (m.prize || '').trim() || 'Sin premio definido';
function newJar(name = '') {
  return { id: uid(), name, clips: [], seen: 0, milestones: [
    { name: 'Mini',     target: 150,  prize: '', redeemed: false },
    { name: 'Mid',      target: 400,  prize: '', redeemed: false },
    { name: 'Moonshot', target: 1000, prize: '', redeemed: false },
  ] };
}
function defaultState() {
  return {
    habits: [],
    jars: [],
    inventory: [],
    bank: emptyBank(),
    wallet: [],
    log: [],
    // Proporciones tomadas de la ruleta "Hábitos" de wheelofnames (50 casillas)
    wheel: { T1: 16, T2: 14, T3: 11, BONUS: 8, JACKPOT: 1 },
    goldPct: 2,
    discount: null,        // { pct, expiresAt }
    prizeTimer: null,      // { label, endsAt }
    lastJarId: null,
    updatedAt: 0,
    history: [],
    rot: 0,
  };
}

// ---------- Estado ----------
let S;
try {
  S = JSON.parse(localStorage.getItem(STORE_KEY)) || defaultState();
} catch (e) { S = defaultState(); }
// Migraciones de versiones anteriores
function migrate() {
(S.jars || []).forEach(j => {
  const t = j.milestones.map(m => m.target).join(',');
  if (t === '25,60,120') [150, 400, 1000].forEach((v, i) => j.milestones[i].target = v);
});
(function migrateExamples() {
  S.prizes = S.prizes || {};
  const oldPrize = /^(\d+ minutos de redes|Jackpot nivel \d: .*)$/;
  Object.keys(S.prizes || {}).forEach(k => { if (oldPrize.test(S.prizes[k].text)) S.prizes[k] = { text: '', minutes: 0 }; });
  (S.jars || []).forEach(j => j.milestones.forEach(m => { if (m.prize === 'Define tu premio') m.prize = ''; }));
  S.habits = (S.habits || []).filter(h => !((h.name === 'Escribir' && h.perClip === 125 && h.unit === 'palabras') ||
    (h.name === 'Burpees' && h.perClip === 15 && h.unit === 'burpees')));
  const used = new Set([...S.habits.map(h => h.jarId), ...(S.inventory || []).map(c => c.jarId)]);
  const DEF = ['Escritura', 'Trabajo', 'Ejercicio', 'Hogar'];
  S.jars = (S.jars || []).filter(j => !(DEF.includes(j.name) && !j.clips.length && !used.has(j.id) &&
    j.milestones.every(m => !m.prize && !m.redeemed)));
})();
}
// Una sola vez: los premios ganados antes de que existiera la pestaña Premios se recuperan
// del historial de giros, como pendientes y con su caducidad normal.
function migrateLog() { if (!Array.isArray(S.log)) S.log = []; }
function migrateWallet() {
  if (!Array.isArray(S.wallet)) S.wallet = [];
  if (S.walletImported) return;
  S.walletImported = true;
  const now = Date.now();
  (S.history || []).forEach(h => {
    if (!h.text || !h.paid || /^Agrega premios/.test(h.text)) return;
    if (S.wallet.some(w => Math.abs(w.wonAt - h.at) < 5000)) return;
    const exp = expiryFor(h.paid, h.at);
    if (exp && exp <= now) return; // ya habría vencido
    const mins = /\bmin(uto|utos|s)?\b/i.test(h.text) ? (Number((h.text.match(/^(\d+)/) || [])[1]) || 0) : 0;
    S.wallet.push({ id: uid(), key: h.paid, text: h.text, mins, wonAt: h.at, expiresAt: exp, status: 'pending', recovered: true });
  });
  S.wallet.sort((x, y) => y.wonAt - x.wonAt);
}
function migrateBank() {
  if (!S.bank) {
    S.bank = emptyBank();
    PKEYS.forEach(k => { const p = S.prizes && S.prizes[k]; if (p && (p.text || '').trim()) S.bank[k].push({ id: uid(), text: p.text, qty: p.minutes || 1 }); });
  }
  PKEYS.forEach(k => {
    if (!Array.isArray(S.bank[k])) S.bank[k] = [];
    S.bank[k].forEach(p => { if (p.qty === undefined) { p.qty = p.minutes || 1; delete p.minutes; } });
  });
  delete S.prizes;
}
migrate(); migrateBank(); migrateWallet(); migrateLog();
// save(): guarda y marca cambio (se sincroniza). saveLocal(): solo guarda en este navegador.
function saveLocal() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { /* sin almacenamiento */ }
}
function save() {
  S.updatedAt = Date.now();
  saveLocal();
  Sync.schedulePush();
}

const $ = (sel, el = document) => el.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const jarById = id => S.jars.find(j => j.id === id) || S.jars[0] || null;

// ---------- Nube: Supabase + entrar con GitHub (mismo proyecto que Bestiario y Orfeo) ----------
const CFG = window.CASINO_CONFIG || {};
const Sync = {
  sb: null, uid: null, user: null, busy: false, again: false, timer: null, status: '',
  get on() { return !!(CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase); },
  setStatus(t, state) {
    this.status = t;
    const el = document.getElementById('syncStatus'); if (el) el.textContent = t;
    const c = document.getElementById('cloudBtn'); if (c) { c.dataset.state = state || 'off'; c.title = t; }
  },
  init() {
    if (!this.on) { this.setStatus('Guardado solo en este dispositivo'); return; }
    this.setStatus('Conectando…', 'busy');
    this.sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey,
      { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'casino-auth' } });
    this.sb.auth.onAuthStateChange((ev, s) => {
      this.session(s);
      if (ev === 'SIGNED_IN' && location.hash.includes('access_token')) history.replaceState(null, '', location.pathname);
    });
    this.sb.auth.getSession().then(({ data }) => this.session(data.session)).catch(() => this.session(null));
    document.addEventListener('visibilitychange', () => this.sync());
    window.addEventListener('online', () => this.sync());
    setInterval(() => this.sync(), 60000);
  },
  session(s) {
    const before = this.uid;
    this.uid = s && s.user ? s.user.id : null;
    const md = (s && s.user && s.user.user_metadata) || {};
    this.user = this.uid ? (md.user_name || md.preferred_username || s.user.email || 'tu cuenta') : null;
    if (this.uid && this.uid !== before) this.sync();
    if (!this.uid) this.setStatus('Solo en este dispositivo', 'off');
    const card = document.getElementById('syncCard'); if (card) card.innerHTML = this.cardHTML();
  },
  schedulePush() {
    if (!this.uid) return;
    this.setStatus('Guardando…', 'busy');
    clearTimeout(this.timer); this.timer = setTimeout(() => this.sync(), 1500);
  },
  // Gana la versión más reciente: la de este dispositivo o la de la nube.
  async sync() {
    if (!this.uid) return;
    if (this.busy) { this.again = true; return; }
    if ((mainWheel && mainWheel.spinning) || (bonusWheel && bonusWheel.spinning)) { setTimeout(() => this.sync(), 3000); return; }
    this.busy = true; this.again = false;
    try {
      const r = await this.sb.from('casino').select('data,actualizado').eq('user_id', this.uid).maybeSingle();
      if (r.error) throw r.error;
      const remote = r.data && r.data.data, rTime = (r.data && Number(r.data.actualizado)) || 0, lTime = S.updatedAt || 0;
      if (remote && rTime > lTime) {
        S = remote; migrate(); migrateBank(); migrateWallet(); migrateLog(); saveLocal(); stake = { color: null, n: 0 }; renderAll();
      } else if (!remote || lTime > rTime) {
        const { error } = await this.sb.from('casino').upsert({ user_id: this.uid, data: S, actualizado: lTime || Date.now(), updated_at: new Date().toISOString() });
        if (error) throw error;
      }
      this.setStatus('Sincronizado ✓', 'ok');
    } catch (e) {
      this.setStatus('Sin conexión · guardado en este dispositivo', 'err');
    }
    this.busy = false;
    if (this.again) this.sync();
  },
  cardHTML() {
    if (!this.on) return '<p class="note" style="margin-top:0">La sincronización no está configurada (revisa config.js). Todo se guarda en este dispositivo.</p>';
    if (this.uid) return `<p style="margin-top:0">Sincronizando como <b>${esc(this.user)}</b>. Entra con GitHub en tus otros dispositivos para ver lo mismo.</p>
      <p class="note" id="syncStatus">${esc(this.status)}</p>
      <div class="row" style="flex-wrap:wrap"><button class="btn small" data-act="sync-now">Sincronizar ahora</button>
      <button class="btn small ghost" data-act="sync-logout">Cerrar sesión</button></div>`;
    return `<p style="margin-top:0">Entra con la misma cuenta de GitHub de Bestiario y Orfeo para tener tu casino en el celular y en la computadora.</p>
      <button class="btn gold" style="width:100%" data-act="sync-login">Entrar con GitHub</button>
      <p class="note" id="syncStatus">${esc(this.status)}</p>`;
  },
  async login(btn) {
    btn.disabled = true; btn.textContent = 'Abriendo GitHub…';
    const { error } = await this.sb.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: location.origin + location.pathname } });
    if (error) { btn.disabled = false; btn.textContent = 'Entrar con GitHub'; toast('No se pudo abrir GitHub: ' + error.message); }
  },
  async logout() { await this.sb.auth.signOut(); this.session(null); },
};

// ---------- Sonido y vibración ----------
let actx;
function audio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
function tick(freq = 1400, dur = 0.025, vol = 0.12) {
  const a = audio(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain();
  o.type = 'square'; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
  o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + dur);
}
function fanfare(big) {
  const notes = big ? [523, 659, 784, 1047, 1319] : [523, 659, 784];
  notes.forEach((f, i) => setTimeout(() => tick(f, 0.18, 0.1), i * 110));
  vibrate(big ? [60, 40, 60, 40, 200] : [40, 30, 80]);
}
function vibrate(p) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} }

// ---------- Clips ----------
function drawClipColor() {
  if (Math.random() * 100 < S.goldPct) return 'GOLD';
  return STD[Math.floor(Math.random() * STD.length)];
}
function clipSVG(color, cls = '') {
  const c = COLORS[color].hex;
  return `<svg class="${cls}" viewBox="0 0 24 56" aria-label="Clip ${COLORS[color].name}">
    <path d="M9 17 V41 a3.5 3.5 0 0 0 7 0 V11 a5.5 5.5 0 0 0 -11 0 V45 a7.5 7.5 0 0 0 15 0 V19"
      fill="none" stroke="${c}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
function invCounts() {
  const c = {}; [...STD, 'GOLD'].forEach(k => c[k] = 0);
  S.inventory.forEach(x => c[x.color]++);
  return c;
}

// ---------- Descuento ----------
function activeDiscount() {
  if (S.discount && S.discount.expiresAt > Date.now()) return S.discount;
  return null;
}
function threshold(h) {
  const d = activeDiscount();
  return d ? Math.max(1, Math.ceil(h.perClip * (1 - d.pct / 100))) : h.perClip;
}

// ---------- Registrar hábito ----------
function logHabit(habitId, amount) {
  const h = S.habits.find(x => x.id === habitId);
  if (!h || !(amount > 0)) return;
  const entry = { id: uid(), habitId, amount, at: Date.now(), progBefore: h.progress, clipIds: [], discount: null };
  h.progress += amount;
  const earned = [];
  let usedDiscount = false;
  while (h.progress >= threshold(h)) {
    h.progress -= threshold(h);
    if (activeDiscount()) { entry.discount = { ...S.discount }; S.discount = null; usedDiscount = true; }
    const color = drawClipColor();
    const clip = { id: uid(), color, jarId: h.jarId };
    S.inventory.push(clip);
    entry.clipIds.push(clip.id);
    earned.push(color);
  }
  if (!Array.isArray(S.log)) S.log = [];
  S.log.unshift(entry);
  trimLog();
  S.lastJarId = h.jarId;
  save(); renderAll();
  if (earned.length) showClips(earned, usedDiscount);
  else toast(`+${amount} ${h.unit}. Te faltan ${threshold(h) - h.progress} para el siguiente clip.`);
}

function showClips(colors, usedDiscount) {
  const gold = colors.includes('GOLD');
  fanfare(gold);
  const names = colors.map(c => COLORS[c].name).join(', ');
  openModal(`
    <h2>${colors.length > 1 ? `¡${colors.length} clips!` : '¡Sacaste un clip!'}</h2>
    ${usedDiscount ? '<p class="locked" style="color:var(--gold)">Lo lograste dentro del tiempo del descuento.</p>' : ''}
    <div class="clip-reveal">${colors.map((c, i) => clipSVG(c, c === 'GOLD' ? 'shine' : '').replace('<svg', `<svg style="animation-delay:${i * 0.15}s"`)).join('')}</div>
    <div class="big" style="font-size:24px">${esc(names)}</div>
    ${gold ? '<p>El dorado desbloquea el Tier 3 por sí solo.</p>' : ''}
    <div class="btns">
      <button class="btn gold" data-act="goto-ruleta">Ir a la ruleta</button>
      <button class="btn ghost" data-act="close">Seguir con el hábito</button>
    </div>`);
}

// ---------- Ruleta (canvas genérico) ----------
class Wheel {
  constructor(canvas, segs, opts = {}) {
    this.c = canvas; this.segs = segs; this.rot = opts.rot || 0;
    this.font = opts.font || 0.034; this.spinning = false;
    this.resize();
  }
  resize() {
    const dpr = window.devicePixelRatio || 1;
    const size = this.c.getBoundingClientRect().width || 340;
    this.c.width = this.c.height = Math.round(size * dpr);
    this.draw();
  }
  get s() { return (Math.PI * 2) / this.segs.length; }
  draw() {
    const ctx = this.c.getContext('2d'), W = this.c.width, R = W / 2, s = this.s;
    ctx.clearRect(0, 0, W, W);
    ctx.save(); ctx.translate(R, R);
    // aro
    ctx.beginPath(); ctx.arc(0, 0, R - 1, 0, Math.PI * 2); ctx.fillStyle = '#7a5a0c'; ctx.fill();
    const r = R * 0.94;
    this.segs.forEach((seg, i) => {
      const a0 = -Math.PI / 2 + this.rot + i * s;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, a0, a0 + s); ctx.closePath();
      ctx.fillStyle = seg.fill; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = Math.max(1, W / 500); ctx.stroke();
      ctx.save(); ctx.rotate(a0 + s / 2);
      ctx.fillStyle = seg.text; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      const fs = Math.min(W * this.font, r * s * 0.75);
      ctx.font = `700 ${fs}px "DM Sans", sans-serif`;
      ctx.fillText(seg.label, r - W * 0.025, 0);
      ctx.restore();
    });
    // pernos del aro
    const n = Math.min(this.segs.length, 24);
    for (let i = 0; i < n; i++) {
      const a = this.rot + (i / n) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(Math.cos(a) * (R * 0.97), Math.sin(a) * (R * 0.97), W * 0.008, 0, Math.PI * 2);
      ctx.fillStyle = '#ffe9a0'; ctx.fill();
    }
    ctx.restore();
  }
  indexAt(rot) {
    const s = this.s, x = ((-rot) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    return Math.floor(x / s) % this.segs.length;
  }
  // Gira hasta caer en `index`. `frac` = posición dentro de la casilla (0..1).
  spin(index, frac, { turns = 6, duration = 6500, tail = 5 } = {}) {
    return new Promise(res => {
      this.spinning = true;
      const s = this.s, TAU = Math.PI * 2;
      const targetMod = ((-(index + frac) * s) % TAU + TAU) % TAU;
      const curMod = ((this.rot % TAU) + TAU) % TAU;
      const start = this.rot;
      const end = start + turns * TAU + (((targetMod - curMod) % TAU) + TAU) % TAU;
      const t0 = performance.now();
      let last = this.indexAt(start);
      const ease = t => 1 - Math.pow(1 - t, tail);
      const step = now => {
        const t = Math.min(1, (now - t0) / duration);
        this.rot = start + (end - start) * ease(t);
        this.draw();
        const idx = this.indexAt(this.rot);
        if (idx !== last) { last = idx; tick(); vibrate(4); }
        if (t < 1) requestAnimationFrame(step);
        else { this.spinning = false; res(); }
      };
      requestAnimationFrame(step);
    });
  }
}

// Reparte las casillas de forma uniforme (round-robin ponderado)
function buildSequence(counts) {
  const keys = Object.keys(counts).filter(k => counts[k] > 0);
  const total = keys.reduce((a, k) => a + counts[k], 0);
  const cur = Object.fromEntries(keys.map(k => [k, 0]));
  const seq = [];
  for (let i = 0; i < total; i++) {
    keys.forEach(k => cur[k] += counts[k]);
    let best = keys[0];
    keys.forEach(k => { if (cur[k] > cur[best]) best = k; });
    cur[best] -= total; seq.push(best);
  }
  return seq;
}

// "Casi acierto": si al lado hay una casilla mejor, el frenado queda pegado a esa frontera.
const RANK = { T1: 1, T2: 2, T3: 3, BONUS: 3.5, JACKPOT: 5 };
function landingFrac(seq, i) {
  const n = seq.length, here = RANK[seq[i]];
  const passed = seq[(i + 1) % n];   // casilla que la aguja acaba de dejar atrás
  const next = seq[(i - 1 + n) % n]; // casilla a la que casi llega
  if (RANK[passed] > here && (passed === 'JACKPOT' || passed === 'T3' || RANK[passed] >= 3)) return { frac: 0.93 + Math.random() * 0.05, near: true };
  if (RANK[next] > here && (next === 'JACKPOT' || RANK[next] >= 3)) return { frac: 0.02 + Math.random() * 0.05, near: true };
  return { frac: 0.2 + Math.random() * 0.6, near: false };
}

// ---------- Selección de apuesta ----------
let stake = { color: null, n: 0 }; // n = clips seleccionados del mismo color
function stakeLevel() {
  if (stake.color === 'GOLD' && stake.n >= 1) return 3;
  return Math.min(stake.n, 3);
}
function toggleChip(color) {
  const counts = invCounts();
  if (color === 'GOLD') {
    stake = stake.color === 'GOLD' ? { color: null, n: 0 } : { color: 'GOLD', n: 1 };
  } else if (stake.color !== color) {
    stake = { color, n: 1 };
  } else {
    const next = stake.n + 1;
    stake.n = next > Math.min(3, counts[color]) ? 0 : next;
    if (stake.n === 0) stake.color = null;
  }
  renderRuleta();
}

let mainWheel, bonusWheel;

async function spinMain() {
  if (!mainWheel || mainWheel.spinning) return;
  const level = stakeLevel();
  if (!level) return;
  audio();
  // Gastar los clips: pasan al frasco de donde salieron
  const spent = [];
  for (let k = 0; k < stake.n; k++) {
    const idx = S.inventory.findIndex(x => x.color === stake.color);
    if (idx < 0) break;
    const clip = S.inventory.splice(idx, 1)[0];
    const jar = jarById(clip.jarId); if (jar) jar.clips.push(clip.color);
    spent.push(clip);
  }
  const usedColor = stake.color;
  stake = { color: null, n: 0 };
  save(); renderInventory();
  $('#spinBtn').disabled = true;
  document.querySelectorAll('.chip').forEach(c => c.disabled = true);

  const seq = buildSequence(S.wheel);
  const i = Math.floor(Math.random() * seq.length); // cada casilla tiene la misma probabilidad
  const { frac, near } = landingFrac(seq, i);
  await mainWheel.spin(i, frac, near ? { duration: 8200, tail: 6, turns: 6 } : { duration: 6500, tail: 4.5 });
  S.rot = mainWheel.rot % (Math.PI * 2);
  resolveMain(seq[i], level, usedColor, spent.length);
}

// ---------- Premios ganados (pestaña Premios) ----------
// Caducidad: Tier 1 vence a la medianoche; Tier 2 y 3 a los 7 días; jackpots e hitos no vencen.
function expiryFor(key, t = Date.now()) {
  if (key === 'T1') { const d = new Date(t); d.setHours(24, 0, 0, 0); return d.getTime(); }
  if (key === 'T2' || key === 'T3') return t + 7 * 86400000;
  return null;
}
const walletTag = k => k === 'MS' ? 'Hito' : prizeName(k);
function addToWallet(key, text, mins) {
  if (!Array.isArray(S.wallet)) S.wallet = [];
  const now = Date.now();
  const w = { id: uid(), key, text, mins: mins || 0, wonAt: now, expiresAt: expiryFor(key, now), status: 'pending' };
  S.wallet.unshift(w);
  return w;
}
function expireWallet() {
  let changed = false;
  (S.wallet || []).forEach(w => { if (w.status === 'pending' && w.expiresAt && w.expiresAt <= Date.now()) { w.status = 'expired'; changed = true; } });
  // guarda todos los pendientes y solo los últimos 60 del historial
  if (S.wallet) {
    const pend = S.wallet.filter(w => w.status === 'pending'), rest = S.wallet.filter(w => w.status !== 'pending')
      .sort((x, y) => (y.usedAt || y.expiresAt || y.wonAt) - (x.usedAt || x.expiresAt || x.wonAt));
    if (rest.length > 60) { S.wallet = [...pend, ...rest.slice(0, 60)]; changed = true; }
  }
  return changed;
}
function useWallet(id) {
  const w = (S.wallet || []).find(x => x.id === id);
  if (!w || w.status !== 'pending') return null;
  w.status = 'used'; w.usedAt = Date.now();
  toast('¡Disfrútalo!');
  save(); renderBanners(); renderPremios(); renderTabBadge();
  return w;
}
function expiryText(w) {
  if (!w.expiresAt) return 'no vence';
  const ms = w.expiresAt - Date.now();
  if (w.key === 'T1') return 'vence hoy a medianoche';
  const d = Math.ceil(ms / 86400000);
  return d <= 1 ? 'vence en menos de un día' : `vence en ${d} días`;
}

let curPrize = null;
function prizeBoxHTML() {
  const { key, prize, rerolled, bonus, walletId } = curPrize;
  const w = (S.wallet || []).find(x => x.id === walletId);
  const used = w && w.status === 'used';
  const canReroll = !rerolled && !used && bankItems(key).length > 1;
  const mins = timerMinutes(prize);
  return `<div class="prize-text">${esc(prizeLabel(prize))}</div>
    <div class="btns" style="margin-top:0">
      ${w && !used ? `<button class="btn ${bonus ? '' : 'gold'}" data-act="use-now">Usar ahora</button>` : ''}
      ${used ? '<p class="note" style="margin:0">Usado ✓</p>' : ''}
      ${canReroll ? '<button class="btn ghost" data-act="reroll-prize">Cambiar premio (solo una vez)</button>' : ''}
      ${w && !used ? `<p class="note" style="margin:0">Si no lo usas ahora, queda guardado en Premios (${expiryText(w)}).</p>` : ''}
    </div>`;
}
function resolveMain(landed, level, color, nClips) {
  let tierKey, title, lockedMsg = '', bonus = false, big = false;
  if (landed === 'JACKPOT') {
    tierKey = 'J' + level; title = `¡JACKPOT nivel ${level}!`; big = true;
  } else if (landed === 'BONUS') {
    tierKey = 'T' + level; title = '¡BONUS!'; bonus = true;
  } else {
    const t = TIER_NUM[landed];
    const paid = Math.min(t, level);
    tierKey = 'T' + paid; title = `Ganas Tier ${paid}`;
    if (t > level) lockedMsg = `🔒 Cayó en Tier ${t}, pero giraste con nivel ${level}. Cobras Tier ${paid}.`;
    big = paid === 3;
  }
  const prize = drawPrize(tierKey);
  const w = prize.id ? addToWallet(tierKey, prizeLabel(prize), timerMinutes(prize)) : null;
  curPrize = { key: tierKey, prize, rerolled: false, bonus, walletId: w && w.id };
  renderPremios(); renderTabBadge();
  S.history.unshift({ at: Date.now(), landed, level, paid: tierKey, text: prizeLabel(prize) });
  S.history = S.history.slice(0, 30);
  save();
  fanfare(big || bonus);
  openModal(`
    <p class="sub" style="margin:0">La ruleta cayó en <b>${esc(SEG[landed].label)}</b></p>
    <div class="big">${esc(title)}</div>
    ${lockedMsg ? `<p class="locked">${lockedMsg}</p>` : ''}
    <div id="prizeBox">${prizeBoxHTML()}</div>
    ${bonus ? '<p>Cobras el premio máximo de tu nivel y abres la ruleta bonus.</p>' : ''}
    <div class="btns">
      ${bonus ? '<button class="btn gold" data-act="open-bonus">Girar ruleta bonus</button>' : '<button class="btn ghost" data-act="close">Cerrar</button>'}
    </div>`);
  renderRuleta();
}

// ---------- Ruleta bonus ----------
function openBonus() {
  openModal(`
    <h2>Ruleta Bonus</h2>
    <p class="sub">25%, 50% o 75%: tu próximo clip cuesta menos durante ${DISCOUNT_MINUTES} minutos. Gratis: un clip sin esfuerzo. Extra: giras otra vez.</p>
    <div class="wheel-wrap" style="width:min(78vw,320px)"><div class="pointer"></div><canvas id="bonusCanvas"></canvas><div class="hub">BONUS</div></div>
    <div class="btns"><button class="btn gold" id="bonusSpin" data-act="spin-bonus">Girar</button></div>
    <div id="bonusResult"></div>`, true);
  bonusWheel = new Wheel($('#bonusCanvas'), BONUS_SEGS, { font: 0.07 });
}

async function spinBonus() {
  if (!bonusWheel || bonusWheel.spinning) return;
  const btn = $('#bonusSpin'); btn.disabled = true;
  const i = Math.floor(Math.random() * BONUS_SEGS.length);
  await bonusWheel.spin(i, 0.2 + Math.random() * 0.6, { duration: 4500, turns: 5 });
  const seg = BONUS_SEGS[i];
  const out = $('#bonusResult');
  if (seg.key === 'EXTRA') {
    fanfare(false);
    out.innerHTML = '<div class="big">¡Extra!</div><p>Vuelve a girar.</p>';
    btn.disabled = false; btn.textContent = 'Girar otra vez';
    return;
  }
  if (seg.key === 'GRATIS') {
    const color = drawClipColor();
    S.inventory.push({ id: uid(), color, jarId: S.lastJarId || (S.jars[0] && S.jars[0].id) });
    save(); renderAll(); fanfare(color === 'GOLD');
    out.innerHTML = `<div class="big">¡Clip gratis!</div>
      <div class="clip-reveal">${clipSVG(color, color === 'GOLD' ? 'shine' : '')}</div>
      <p>${COLORS[color].name}</p>
      <div class="btns"><button class="btn gold" data-act="goto-ruleta">Ir a la ruleta</button></div>`;
    btn.remove();
    return;
  }
  const pct = Number(seg.key);
  S.discount = { pct, expiresAt: Date.now() + DISCOUNT_MINUTES * 60000 };
  save(); renderAll(); fanfare(true);
  out.innerHTML = `<div class="big">−${pct}%</div>
    <p>Tu próximo clip cuesta ${pct}% menos. Tienes <b>${DISCOUNT_MINUTES} minutos</b>. ¡Corre!</p>
    <div class="btns"><button class="btn gold" data-act="goto-habitos">Hacer el hábito ya</button></div>`;
  btn.remove();
  notifyLater();
}

function notifyLater() {
  try {
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  } catch (e) {}
}
function notify(text) {
  try { if ('Notification' in window && Notification.permission === 'granted') new Notification('Casino de Hábitos', { body: text, icon: 'icon.svg' }); } catch (e) {}
}

// ---------- Render ----------
function renderInventory() {
  const c = invCounts();
  const items = [...STD, 'GOLD'].filter(k => c[k] > 0);
  $('#inventoryStrip').innerHTML = items.length
    ? items.map(k => `<span class="inv-pill"><i class="dot ${k === 'GOLD' ? 'gold' : ''}" style="background:${k === 'GOLD' ? '' : COLORS[k].hex}"></i>${c[k]}</span>`).join('')
    : '<span class="inv-pill" style="color:var(--muted)">sin clips</span>';
}

const fmt = ms => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

function renderBanners() {
  let html = '';
  const d = activeDiscount();
  if (d) html += `<div class="banner disc"><span>−${d.pct}% en tu próximo clip</span><span class="t">${fmt(d.expiresAt - Date.now())}</span></div>`;
  if (S.prizeTimer && S.prizeTimer.endsAt > Date.now())
    html += `<div class="banner prize"><span>${esc(S.prizeTimer.label)}</span><span class="row"><span class="t">${fmt(S.prizeTimer.endsAt - Date.now())}</span><button class="btn small ghost" style="color:#fff;border-color:#fff6" data-act="stop-prize">Parar</button></span></div>`;
  $('#banners').innerHTML = html;
}

// ---------- Registro de registros ----------
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const hhmm = t => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function trimLog() {
  const cut = Date.now() - 90 * 86400000;
  S.log = (S.log || []).filter(e => e.at >= cut && S.habits.some(h => h.id === e.habitId)).slice(0, 3000);
}
const habitLog = id => (S.log || []).filter(e => e.habitId === id);
const openLogs = new Set();
function todaySummary(h) {
  const today = dayKey(Date.now());
  const es = habitLog(h.id).filter(e => dayKey(e.at) === today);
  if (!es.length) return '<span class="today none">Hoy: sin registros</span>';
  const tot = es.reduce((a, e) => a + e.amount, 0);
  return `<span class="today yes">Hoy: ${es.length} ${es.length === 1 ? 'registro' : 'registros'} · ${tot} ${esc(h.unit)} · último a las ${hhmm(es[0].at)}</span>`;
}
function weekDots(h) {
  const days = new Set(habitLog(h.id).map(e => dayKey(e.at)));
  const L = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
  let out = '';
  for (let i = 6; i >= 0; i--) {
    const t = Date.now() - i * 86400000, d = new Date(t);
    out += `<span class="d7 ${days.has(dayKey(t)) ? 'on' : ''} ${i === 0 ? 'hoy' : ''}" title="${d.toLocaleDateString('es-EC')}"><i></i>${i === 0 ? 'Hoy' : L[d.getDay()]}</span>`;
  }
  return `<div class="dots7">${out}</div>`;
}
function logList(h) {
  const es = habitLog(h.id).slice(0, 30);
  if (!es.length) return '<p class="note">Todavía no hay registros de este hábito.</p>';
  return `<div class="loglist">${es.map((e, i) => `<div class="logrow">
    <span><b>${new Date(e.at).toLocaleDateString('es-EC', { weekday: 'short', day: 'numeric', month: 'short' })}</b> · ${hhmm(e.at)}</span>
    <span>+${e.amount} ${esc(h.unit)}${e.clipIds.length ? ` · ${e.clipIds.length} ${e.clipIds.length === 1 ? 'clip' : 'clips'}` : ''}</span>
    ${i === 0 ? `<button class="btn small danger" data-act="undo-log" data-id="${e.id}">Deshacer</button>` : '<span></span>'}
  </div>`).join('')}</div>
  <p class="note">Solo se puede deshacer el registro más reciente. Para borrar uno anterior, deshaz primero los que vinieron después.</p>`;
}
function undoLog(id) {
  const e = (S.log || []).find(x => x.id === id); if (!e) return;
  const h = S.habits.find(x => x.id === e.habitId); if (!h) return;
  if (habitLog(h.id)[0].id !== e.id) { toast('Solo se puede deshacer el registro más reciente'); return; }
  let removed = 0;
  e.clipIds.forEach(cid => { const i = S.inventory.findIndex(c => c.id === cid); if (i >= 0) { S.inventory.splice(i, 1); removed++; } });
  const kept = e.clipIds.length - removed;
  h.progress = e.progBefore;
  if (e.discount && e.discount.expiresAt > Date.now() && !activeDiscount()) S.discount = e.discount;
  S.log = S.log.filter(x => x.id !== e.id);
  stake = { color: null, n: 0 };
  save(); renderAll();
  toast(kept ? `Registro deshecho. ${kept} ${kept === 1 ? 'clip ya estaba apostado' : 'clips ya estaban apostados'} y no se pudo quitar.` : 'Registro deshecho');
}

function renderHabitos() {
  const d = activeDiscount();
  const el = $('#tab-habitos');
  el.innerHTML = `
    <h2>Hábitos</h2>
    <p class="sub">Cada vez que llegas al mínimo, sacas un clip al azar de la bolsa.</p>
    ${S.habits.length ? S.habits.map(h => {
      const th = threshold(h), pct = Math.min(100, (h.progress / th) * 100);
      return `<div class="card">
        <div class="row"><div class="grow"><div class="habit-name">${esc(h.name || 'Hábito sin nombre')}${d ? `<span class="disc-tag">−${d.pct}%</span>` : ''}</div>
        <div class="habit-meta">${th} ${esc(h.unit)} = 1 clip · frasco ${esc((jarById(h.jarId) || {}).name || 'sin frasco')}</div></div></div>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <div class="habit-meta">${h.progress} / ${th} ${esc(h.unit)}</div>
        <button class="logsum" data-act="toggle-log" data-id="${h.id}">${todaySummary(h)}<span class="chev">${openLogs.has(h.id) ? '▲' : '▼'}</span></button>
        ${weekDots(h)}
        <div class="row" style="margin-top:10px">
          <input class="input grow" type="number" inputmode="numeric" min="1" placeholder="Cantidad (${esc(h.unit)})" id="amt-${h.id}">
          <button class="btn" data-act="log" data-id="${h.id}">Sumar</button>
        </div>
        <button class="btn gold" style="width:100%;margin-top:8px" data-act="complete" data-id="${h.id}">Completé ${th - h.progress} ${esc(h.unit)} → sacar clip</button>
        ${openLogs.has(h.id) ? logList(h) : ''}
      </div>`;
    }).join('') : '<div class="empty">Todavía no tienes hábitos.<br><br><button class="btn gold" data-act="first-habit">Crear mi primer hábito</button></div>'}`;
}

function renderRuleta() {
  const el = $('#tab-ruleta');
  const c = invCounts(), level = stakeLevel();
  const seq = buildSequence(S.wheel);
  const keep = mainWheel && mainWheel.spinning;
  if (keep) return;
  el.innerHTML = `
    <h2>Ruleta</h2>
    <p class="sub">Elige con qué clips giras. 1 clip = Tier 1 · 2 del mismo color = Tier 2 · 3 del mismo color o 1 dorado = Tier 3.</p>
    <div class="colors">
      ${[...STD, 'GOLD'].map(k => `<button class="chip ${stake.color === k ? 'sel' : ''}" data-act="chip" data-color="${k}" ${c[k] ? '' : 'disabled'}>
        ${stake.color === k ? `<span class="badge">×${stake.n}</span>` : ''}
        <i class="dot ${k === 'GOLD' ? 'gold' : ''}" style="width:20px;height:20px;${k === 'GOLD' ? '' : `background:${COLORS[k].hex}`}"></i>
        <span class="n">${c[k]}</span></button>`).join('')}
    </div>
    <div class="level">${[1, 2, 3].map(n => `<div class="${level >= n ? 'on' : ''}">Tier ${n}</div>`).join('')}</div>
    ${S.inventory.length || S.jars.some(j => j.clips.length) ? '<button class="linkbtn" data-act="fix-clips">¿Te equivocaste? Quitar clips</button>' : ''}
    <div class="wheel-wrap"><div class="pointer"></div><canvas id="mainCanvas"></canvas><div class="hub">GIRAR</div></div>
    <div class="legend">${Object.keys(SEG).map(k => `<span><i style="background:${SEG[k].fill}"></i>${SEG[k].label} ${S.wheel[k]}</span>`).join('')}</div>
    <button class="btn gold" id="spinBtn" style="width:100%" data-act="spin" ${level ? '' : 'disabled'}>
      ${level ? `Girar con nivel ${level}` : (S.inventory.length ? 'Toca un color para apostar' : 'Necesitas clips: haz un hábito')}</button>
    <h3>Últimos giros</h3>
    <div class="hist">${S.history.length ? S.history.slice(0, 8).map(h => `<div>${new Date(h.at).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' })} · nivel ${h.level} · cayó ${esc(SEG[h.landed].label)} → ${esc(h.text || prizeName(h.paid))}</div>`).join('') : '<div>Aún no has girado.</div>'}</div>`;
  mainWheel = new Wheel($('#mainCanvas'), seq.map(k => SEG[k]), { rot: S.rot || 0, font: 0.03 });
}

// Clips dibujados dentro del frasco
function seeded(i, k) { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); }
function drawJar(canvas, jar, animateFrom) {
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.getBoundingClientRect().width || 300, H = W * 0.95;
  canvas.style.height = H + 'px';
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr);
  const cap = Math.max(...jar.milestones.map(m => m.target), 1);
  const n = jar.clips.length;
  const left = W * 0.2, right = W * 0.8, top = H * 0.16, bottom = H * 0.94;
  const fill = Math.max(cap, n);
  const cols = Math.max(6, Math.round(Math.sqrt(fill * (right - left) / (bottom - top))));
  const rows = Math.ceil(fill / cols);
  const colW = (right - left) / cols, rowH = (bottom - top) / rows;
  const clipLen = Math.min(colW * 1.9, rowH * 2.8, 26);

  const t0 = performance.now();
  const frame = now => {
    ctx.clearRect(0, 0, W, H);
    // vidrio
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(left + W * 0.08, H * 0.04); ctx.lineTo(right - W * 0.08, H * 0.04);
    ctx.lineTo(right - W * 0.08, top - 6); ctx.quadraticCurveTo(right, top - 4, right, top + 14);
    ctx.lineTo(right, bottom - 10); ctx.quadraticCurveTo(right, bottom, right - 10, bottom);
    ctx.lineTo(left + 10, bottom); ctx.quadraticCurveTo(left, bottom, left, bottom - 10);
    ctx.lineTo(left, top + 14); ctx.quadraticCurveTo(left, top - 4, left + W * 0.08, top - 6);
    ctx.closePath();
    ctx.fillStyle = 'rgba(200,240,225,.06)'; ctx.fill();
    ctx.strokeStyle = 'rgba(220,250,240,.45)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    // tapa
    ctx.fillStyle = '#b8901a'; ctx.fillRect(left + W * 0.06, H * 0.015, (right - left) - W * 0.12, H * 0.035);

    // clips
    let animating = false;
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / cols), col = i % cols;
      const tx = left + (col + 0.5) * colW + (seeded(i, 1) - 0.5) * colW * 0.5;
      const ty = bottom - (row + 0.5) * rowH + (seeded(i, 2) - 0.5) * rowH * 0.4;
      let y = ty, alpha = 1;
      if (i >= animateFrom) {
        const delay = Math.min(i - animateFrom, 40) * 90, dur = 650;
        const p = Math.min(1, Math.max(0, (now - t0 - delay) / dur));
        if (p < 1) animating = true;
        const e = p < 1 ? 1 - Math.pow(1 - p, 3) : 1;
        y = H * 0.05 + (ty - H * 0.05) * e; alpha = p > 0 ? 1 : 0;
      }
      if (!alpha) continue;
      const ang = (seeded(i, 3) - 0.5) * 2.6;
      const color = jar.clips[i];
      ctx.save(); ctx.translate(tx, y); ctx.rotate(ang);
      ctx.strokeStyle = COLORS[color].hex; ctx.lineWidth = clipLen < 12 ? 1.2 : 2; ctx.lineCap = 'round';
      if (color === 'GOLD') { ctx.shadowColor = '#ffd75a'; ctx.shadowBlur = 8; }
      const L = clipLen, w = L * 0.32;
      roundRect(ctx, -w / 2, -L / 2, w, L, w / 2); ctx.stroke();
      roundRect(ctx, -w / 4, -L / 2 + L * 0.18, w / 2, L * 0.6, w / 4); ctx.stroke();
      ctx.restore();
    }
    // líneas de hitos
    jar.milestones.forEach(m => {
      const y = bottom - (m.target / cols) * rowH;
      ctx.save(); ctx.setLineDash([5, 4]);
      ctx.strokeStyle = n >= m.target ? '#f2c230' : 'rgba(255,255,255,.45)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(left - 6, y); ctx.lineTo(right + 6, y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = n >= m.target ? '#f2c230' : '#cfe3da';
      ctx.font = '600 11px "DM Sans", sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText(m.name, left - 9, y);
      ctx.textAlign = 'left'; ctx.font = '500 11px "DM Mono", monospace';
      ctx.fillText(Math.round((Math.min(n, m.target) / m.target) * 100) + '%', right + 9, y);
      ctx.restore();
    });
    if (animating) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function renderFrascos() {
  const el = $('#tab-frascos');
  el.innerHTML = `
    <h2>Frascos</h2>
    <p class="sub">Cada clip que apuestas cae en el frasco del hábito que lo generó. Al llegar a una línea, canjeas ese premio.</p>
    ${S.jars.length ? '' : '<div class="empty">Aún no tienes frascos. Se crean desde Ajustes o al crear tu primer hábito.</div>'}
    ${S.jars.map(j => `<div class="card jar-card">
      <div class="row"><div class="habit-name grow">${esc(j.name || 'Frasco sin nombre')}</div><div class="habit-meta">${j.clips.length} clips</div></div>
      <canvas data-jar="${j.id}"></canvas>
      ${j.milestones.map((m, mi) => `<div class="ms ${m.redeemed ? 'done' : ''}">
        <span><b>${esc(m.name)}</b> · ${esc(msPrize(m))}</span>
        ${m.redeemed ? '<span class="k">canjeado</span>'
          : j.clips.length >= m.target ? `<button class="btn small gold" data-act="redeem" data-jar="${j.id}" data-m="${mi}">Canjear</button>`
          : `<span class="k">${j.clips.length}/${m.target}</span>`}
      </div>`).join('')}
    </div>`).join('')}`;
  if ($('#tab-frascos').classList.contains('active')) paintJars();
}
function paintJars() {
  S.jars.forEach(j => {
    const cv = document.querySelector(`canvas[data-jar="${j.id}"]`);
    if (!cv) return;
    drawJar(cv, j, Math.min(j.seen || 0, j.clips.length));
    j.seen = j.clips.length;
  });
  saveLocal();
}

function renderAjustes() {
  const el = $('#tab-ajustes');
  const total = Object.values(S.wheel).reduce((a, b) => a + Number(b || 0), 0);
  el.innerHTML = `
    <h2>Ajustes</h2>
    <h3>Hábitos</h3>
    ${S.habits.map(h => `<div class="card">
      <label class="lbl">Nombre</label><input class="input" data-set="habit" data-id="${h.id}" data-f="name" placeholder="Ej.: Escribir" value="${esc(h.name)}">
      <div class="row">
        <div class="grow"><label class="lbl">Unidad</label><input class="input" data-set="habit" data-id="${h.id}" data-f="unit" placeholder="Ej.: palabras" value="${esc(h.unit)}"></div>
        <div><label class="lbl">Por clip</label><input class="input num" type="number" min="1" data-set="habit" data-id="${h.id}" data-f="perClip" value="${h.perClip}"></div>
      </div>
      <label class="lbl">Frasco</label>
      <select class="input" data-set="habit" data-id="${h.id}" data-f="jarId">${jarById(h.jarId) && S.jars.some(j => j.id === h.jarId) ? '' : '<option value="" disabled selected>Elige un frasco</option>'}${S.jars.map(j => `<option value="${j.id}" ${j.id === h.jarId ? 'selected' : ''}>${esc(j.name || 'Frasco sin nombre')}</option>`).join('')}<option value="__new__">+ Crear frasco nuevo</option></select>
      ${(() => { const o = S.habits.filter(x => x.id !== h.id && x.jarId === h.jarId).map(x => x.name || 'otro hábito');
        return o.length ? `<p class="note" style="margin:4px 0 0">Comparte este frasco con: ${esc(o.join(', '))}</p>` : ''; })()}
      <button class="btn small danger" style="margin-top:10px" data-act="del-habit" data-id="${h.id}">Eliminar hábito</button>
    </div>`).join('')}
    <button class="btn" style="width:100%" data-act="add-habit">+ Agregar hábito</button>

    <h3>Banco de premios</h3>
    <p class="note">Al ganar, sale un premio al azar del banco de ese nivel. Escribe la cantidad y el premio: "2" + "Coca-Colas", "15" + "minutos de redes".</p>
    ${PKEYS.map(k => `<div class="card">
      <div class="habit-name" style="margin-bottom:6px">${prizeName(k)}</div>
      ${S.bank[k].length ? '<div class="bank-row" style="margin-bottom:2px"><span class="note" style="margin:0">Cant.</span><span class="note" style="margin:0">Premio</span><span></span></div>' : ''}
      ${S.bank[k].length ? S.bank[k].map(p => `<div class="bank-row">
        <input class="input num" type="number" min="0" inputmode="numeric" data-set="bank" data-k="${k}" data-id="${p.id}" data-f="qty" value="${qtyOf(p)}" aria-label="Cantidad">
        <input class="input" data-set="bank" data-k="${k}" data-id="${p.id}" data-f="text" placeholder="${BANK_HINT[k]}" value="${esc(p.text)}">
        <button class="btn small ghost" data-act="del-bank" data-k="${k}" data-id="${p.id}" aria-label="Quitar premio">✕</button>
      </div>`).join('') : '<p class="note" style="margin-top:0">Sin premios todavía.</p>'}
      <button class="btn small" style="margin-top:6px" data-act="add-bank" data-k="${k}">+ Agregar premio</button>
    </div>`).join('')}

    <h3>Frascos e hitos</h3>
    ${S.jars.map(j => `<div class="card">
      <label class="lbl">Nombre del frasco</label><input class="input" data-set="jar" data-id="${j.id}" data-f="name" placeholder="Ej.: Escritura" value="${esc(j.name)}">
      <p class="note" style="margin:4px 0 0">${(() => { const hs = S.habits.filter(h => h.jarId === j.id).map(h => h.name || 'hábito sin nombre'); return hs.length ? 'Lo llenan: ' + esc(hs.join(', ')) : 'Ningún hábito lo usa todavía.'; })()}</p>
      ${j.milestones.map((m, mi) => `<label class="lbl">${esc(m.name)}: premio y clips necesarios</label>
        <div class="set-row"><input class="input" data-set="ms" data-id="${j.id}" data-m="${mi}" data-f="prize" placeholder="Ej.: una cena fuera" value="${esc(m.prize)}">
        <input class="input num" type="number" min="1" data-set="ms" data-id="${j.id}" data-m="${mi}" data-f="target" value="${m.target}"></div>`).join('')}
      <button class="btn small danger" style="margin-top:8px" data-act="del-jar" data-id="${j.id}">Eliminar frasco</button>
    </div>`).join('')}
    <button class="btn" style="width:100%" data-act="add-jar">+ Agregar frasco</button>

    <h3>Ruleta principal</h3>
    <div class="card">
      <div class="set-grid">${Object.keys(SEG).map(k => `<div><label>${SEG[k].label}</label>
        <input class="input" type="number" min="0" data-set="wheel" data-k="${k}" value="${S.wheel[k]}"></div>`).join('')}</div>
      <p class="note">Total: ${total} casillas. Cada casilla tiene la misma probabilidad (Bonus ${(S.wheel.BONUS / total * 100).toFixed(0)}%, Jackpot ${(S.wheel.JACKPOT / total * 100).toFixed(0)}%).</p>
      <label class="lbl">Probabilidad del clip dorado (%)</label>
      <input class="input num" type="number" min="0" max="100" step="0.5" data-set="gold" value="${S.goldPct}">
    </div>

    <h3>Sincronizar con GitHub</h3>
    <div class="card" id="syncCard">${Sync.cardHTML()}</div>

    <h3>Copia de seguridad</h3>
    <div class="card">
      <p class="note" style="margin-top:0">Descarga una copia de tus datos como archivo, por si acaso.</p>
      <div class="row" style="flex-wrap:wrap">
        <button class="btn small" data-act="export">Descargar copia</button>
        <label class="btn small" style="display:inline-block">Cargar copia<input type="file" accept="application/json" id="importFile" hidden></label>
        <button class="btn small danger" data-act="reset">Borrar todo</button>
      </div>
    </div>`;
}

function renderPremios() {
  const el = $('#tab-premios'); if (!el) return;
  const ws = S.wallet || [];
  const pend = ws.filter(w => w.status === 'pending').sort((a, b) => (a.expiresAt || Infinity) - (b.expiresAt || Infinity));
  const when = w => w.usedAt || w.expiresAt || w.wonAt;
  const done = ws.filter(w => w.status !== 'pending').sort((x, y) => when(y) - when(x)).slice(0, 40);
  const d = t => new Date(t).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' });
  el.innerHTML = `
    <h2>Premios</h2>
    <p class="sub">Lo que ganaste y aún no usas. Tier 1 vence a medianoche; Tier 2 y 3 a los 7 días; jackpots e hitos no vencen.</p>
    ${pend.length ? pend.map(w => `<div class="card wallet">
      <div class="row"><span class="tag t-${w.key}">${esc(walletTag(w.key))}</span><span class="note grow" style="margin:0;text-align:right">${esc(expiryText(w))}</span></div>
      <div class="habit-name" style="margin:8px 0 2px">${esc(w.text)}</div>
      <div class="habit-meta">Ganado ${d(w.wonAt)}${w.recovered ? ' · recuperado de tus giros anteriores' : ''}</div>
      <button class="btn gold" style="width:100%;margin-top:10px" data-act="use-prize" data-id="${w.id}">Usar</button>
    </div>`).join('') : '<div class="empty">No tienes premios pendientes. ¡A girar!</div>'}
    <h3>Historial</h3>
    <div class="hist">${done.length ? done.map(w => `<div><span class="st st-${w.status}">${w.status === 'used' ? 'usado' : 'vencido'}</span> ${esc(w.text)} · <span>${esc(walletTag(w.key))}</span> · ${d(when(w))}</div>`).join('') : '<div>Todavía no hay premios usados ni vencidos.</div>'}</div>`;
}
function renderTabBadge() {
  const b = document.querySelector('.tabbar [data-tab="premios"]'); if (!b) return;
  const n = (S.wallet || []).filter(w => w.status === 'pending').length;
  let badge = b.querySelector('.tbadge');
  if (!n) { if (badge) badge.remove(); return; }
  if (!badge) { badge = document.createElement('span'); badge.className = 'tbadge'; b.appendChild(badge); }
  badge.textContent = n;
}

function renderAll() {
  if (expireWallet()) saveLocal();
  renderInventory(); renderBanners(); renderHabitos(); renderRuleta(); renderFrascos(); renderPremios(); renderTabBadge(); renderAjustes();
}

// ---------- Modal y toast ----------
function openModal(html, locked) {
  $('#modalCard').innerHTML = html;
  $('#modal').classList.remove('hidden');
  $('#modal').dataset.locked = locked ? '1' : '';
}
// Corregir clips ingresados por error
function fixClipsHTML() {
  const c = invCounts();
  const inv = [...STD, 'GOLD'].filter(k => c[k] > 0);
  const jars = S.jars.filter(j => j.clips.length);
  return `<h2 style="font-size:22px">Quitar clips</h2>
    <p class="sub">Cada toque quita un clip.</p>
    <h3 style="margin-top:6px">En tu inventario</h3>
    ${inv.length ? inv.map(k => `<div class="ms"><span class="row" style="gap:8px"><i class="dot ${k === 'GOLD' ? 'gold' : ''}" style="width:18px;height:18px;${k === 'GOLD' ? '' : `background:${COLORS[k].hex}`}"></i>${COLORS[k].name} · ${c[k]}</span>
      <button class="btn small danger" data-act="fix-inv" data-color="${k}">Quitar 1</button></div>`).join('') : '<p class="note">No tienes clips sin apostar.</p>'}
    <h3>En los frascos</h3>
    ${jars.length ? jars.map(j => `<div class="ms"><span>${esc(j.name || 'Frasco sin nombre')} · ${j.clips.length}</span>
      <button class="btn small danger" data-act="fix-jar" data-id="${j.id}">Quitar el último</button></div>`).join('') : '<p class="note">Tus frascos están vacíos.</p>'}
    <div class="btns"><button class="btn gold" data-act="close">Listo</button></div>`;
}

// Pedir el nombre de un frasco nuevo (y asignarlo a un hábito, si viene de uno)
function askJarName(habitId) {
  openModal(`<h2 style="font-size:22px">Nuevo frasco</h2>
    <p class="sub">${habitId ? 'Se asignará a este hábito. Para que dos hábitos compartan frasco, elige uno que ya exista en la lista.' : 'Luego asígnalo a tus hábitos desde la lista "Frasco".'}</p>
    <input class="input" id="newJarName" placeholder="Ej.: Escritura" maxlength="40">
    <div class="btns"><button class="btn gold" data-act="create-jar" data-habit="${habitId || ''}">Crear frasco</button>
    <button class="btn ghost" data-act="close">Cancelar</button></div>`);
  setTimeout(() => { const i = $('#newJarName'); if (i) i.focus(); }, 50);
}

// Confirmación propia (window.confirm no aparece dentro de la APK)
let pendingConfirm = null;
function askConfirm(text, okLabel, fn) {
  pendingConfirm = fn;
  openModal(`<h2 style="font-size:22px">${esc(text)}</h2>
    <div class="btns"><button class="btn danger" data-act="confirm-ok">${esc(okLabel)}</button>
    <button class="btn ghost" data-act="close">Cancelar</button></div>`);
}
function closeModal() { $('#modal').classList.add('hidden'); $('#modalCard').innerHTML = ''; bonusWheel = null; }
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), 2800);
}

function switchTab(name) {
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + name));
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  if (name === 'ruleta' && mainWheel) mainWheel.resize();
  if (name === 'frascos') paintJars();
  window.scrollTo({ top: 0 });
}

// ---------- Eventos ----------
document.addEventListener('click', e => {
  const tabBtn = e.target.closest('.tabbar button');
  if (tabBtn) { switchTab(tabBtn.dataset.tab); return; }
  if (e.target.id === 'modal' && !$('#modal').dataset.locked) { closeModal(); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, id = b.dataset.id;
  switch (act) {
    case 'close': pendingConfirm = null; closeModal(); break;
    case 'confirm-ok': { const fn = pendingConfirm; pendingConfirm = null; closeModal(); if (fn) fn(); break; }
    case 'goto-ruleta': closeModal(); switchTab('ruleta'); break;
    case 'goto-habitos': closeModal(); switchTab('habitos'); break;
    case 'log': {
      const v = Number($('#amt-' + id).value);
      if (v > 0) logHabit(id, v); else toast('Escribe una cantidad');
      break;
    }
    case 'complete': {
      const h = S.habits.find(x => x.id === id);
      logHabit(id, threshold(h) - h.progress);
      break;
    }
    case 'chip': toggleChip(b.dataset.color); break;
    case 'toggle-log': { if (openLogs.has(id)) openLogs.delete(id); else openLogs.add(id); renderHabitos(); break; }
    case 'undo-log': {
      const e = (S.log || []).find(x => x.id === id), h = e && S.habits.find(x => x.id === e.habitId);
      if (!e || !h) break;
      askConfirm(`¿Deshacer el registro de ${e.amount} ${h.unit} (${hhmm(e.at)})?${e.clipIds.length ? ` También se quitan ${e.clipIds.length === 1 ? 'el clip' : `los ${e.clipIds.length} clips`} que te dio.` : ''}`, 'Deshacer registro', () => undoLog(id));
      break;
    }
    case 'fix-clips': openModal(fixClipsHTML()); break;
    case 'fix-inv': {
      let idx = -1; for (let i = S.inventory.length - 1; i >= 0; i--) if (S.inventory[i].color === b.dataset.color) { idx = i; break; }
      if (idx >= 0) { S.inventory.splice(idx, 1); stake = { color: null, n: 0 }; save(); renderInventory(); renderRuleta(); $('#modalCard').innerHTML = fixClipsHTML(); }
      break;
    }
    case 'fix-jar': {
      const j = jarById(id);
      if (j && j.clips.length) { j.clips.pop(); j.seen = Math.min(j.seen || 0, j.clips.length); save(); renderFrascos(); renderRuleta(); $('#modalCard').innerHTML = fixClipsHTML(); }
      break;
    }
    case 'spin': spinMain(); break;
    case 'open-bonus': openBonus(); break;
    case 'spin-bonus': spinBonus(); break;
    case 'use-now': {
      if (!curPrize || !curPrize.walletId) break;
      useWallet(curPrize.walletId);
      if (!$('#modalCard [data-act="open-bonus"]')) closeModal();
      else $('#prizeBox').innerHTML = prizeBoxHTML();
      break;
    }
    case 'use-prize': useWallet(id); break;
    case 'use-ms': { useWallet(id); closeModal(); break; }
    case 'reroll-prize': {
      if (!curPrize || curPrize.rerolled) break;
      curPrize.prize = drawPrize(curPrize.key, curPrize.prize.id);
      curPrize.rerolled = true;
      { const w = (S.wallet || []).find(x => x.id === curPrize.walletId);
        if (w) { w.text = prizeLabel(curPrize.prize); w.mins = timerMinutes(curPrize.prize); } renderPremios(); }
      if (S.history[0]) { S.history[0].text = prizeLabel(curPrize.prize); save(); }
      $('#prizeBox').innerHTML = prizeBoxHTML(); tick(900, 0.08); renderRuleta();
      break;
    }
    case 'add-bank': {
      S.bank[b.dataset.k].push({ id: uid(), text: '', qty: 1 }); save(); renderAjustes();
      setTimeout(() => { const all = document.querySelectorAll(`[data-set="bank"][data-k="${b.dataset.k}"][data-f="text"]`); const i = all[all.length - 1]; if (i) i.focus(); }, 50);
      break;
    }
    case 'del-bank': {
      S.bank[b.dataset.k] = S.bank[b.dataset.k].filter(p => p.id !== id); save(); renderAjustes();
      break;
    }
    case 'stop-prize': S.prizeTimer = null; save(); renderBanners(); break;
    case 'redeem': {
      const j = jarById(b.dataset.jar), m = j.milestones[Number(b.dataset.m)];
      m.redeemed = true;
      const w = addToWallet('MS', `${j.name || 'Frasco'} · ${m.name}: ${msPrize(m)}`, 0);
      save(); fanfare(true); renderPremios(); renderTabBadge();
      openModal(`<h2>${esc(j.name)} · ${esc(m.name)}</h2><div class="big">¡Hito alcanzado!</div>
        <div class="prize-text">${esc(msPrize(m))}</div>
        <div class="btns"><button class="btn gold" data-act="use-ms" data-id="${w.id}">Usar ahora</button>
        <button class="btn ghost" data-act="close">Guardar en Premios</button></div>`);
      renderFrascos(); paintJars();
      break;
    }
    case 'first-habit':
    case 'add-habit': {
      const firstJar = S.jars[0];
      const nh = { id: uid(), name: '', unit: '', perClip: 10, jarId: firstJar ? firstJar.id : null, progress: 0 };
      S.habits.push(nh);
      if (!firstJar) setTimeout(() => askJarName(nh.id), 80);
      save(); renderAll();
      if (act === 'first-habit') switchTab('ajustes');
      setTimeout(() => { const all = document.querySelectorAll('[data-set="habit"][data-f="name"]'); const i = all[all.length - 1]; if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); } }, 50);
      break;
    }
    case 'del-habit':
      askConfirm('¿Eliminar este hábito?', 'Eliminar hábito', () => { S.habits = S.habits.filter(h => h.id !== id); save(); renderAll(); });
      break;
    case 'add-jar': askJarName(null); break;
    case 'create-jar': {
      const name = ($('#newJarName').value || '').trim();
      if (!name) { toast('Ponle un nombre al frasco'); break; }
      const j = newJar(name); S.jars.push(j);
      const h = S.habits.find(x => x.id === b.dataset.habit); if (h) h.jarId = j.id;
      save(); closeModal(); renderAll(); toast(`Frasco "${name}" creado`);
      break;
    }
    case 'del-jar':
      if (S.jars.length === 1 && S.habits.some(h => h.jarId === id)) { toast('Este frasco lo usan tus hábitos: crea otro o elimina esos hábitos primero'); break; }
      askConfirm('¿Eliminar este frasco? Sus clips se pierden.', 'Eliminar frasco', () => {
        S.jars = S.jars.filter(j => j.id !== id);
        const other = S.jars[0] ? S.jars[0].id : null;
        S.habits.forEach(h => { if (h.jarId === id) h.jarId = other; });
        S.inventory.forEach(c => { if (c.jarId === id) c.jarId = other; });
        if (S.lastJarId === id) S.lastJarId = other;
        save(); renderAll(); toast('Frasco eliminado');
      });
      break;
    case 'sync-login': Sync.login(b); break;
    case 'sync-now': Sync.setStatus('Sincronizando…', 'busy'); Sync.sync(); break;
    case 'sync-logout': Sync.logout(); break;
    case 'cloud': switchTab('ajustes'); setTimeout(() => { const c = $('#syncCard'); if (c) c.scrollIntoView({ block: 'center' }); }, 50); break;
    case 'export': {
      const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = `casino-habitos-${new Date().toISOString().slice(0, 10)}.json`; a.click();
      break;
    }
    case 'reset':
      askConfirm('¿Borrar todos tus datos y empezar de cero?', 'Borrar todo', () => { S = defaultState(); stake = { color: null, n: 0 }; save(); renderAll(); });
      break;
  }
});

// Re-dibuja Ajustes sin perder el campo donde está escribiendo la persona
function renderAjustesKeepFocus() {
  setTimeout(() => {
    const a = document.activeElement, sel = a && a.dataset && a.dataset.set
      ? `[data-set="${a.dataset.set}"]${a.dataset.id ? `[data-id="${a.dataset.id}"]` : ''}${a.dataset.k ? `[data-k="${a.dataset.k}"]` : ''}${a.dataset.m ? `[data-m="${a.dataset.m}"]` : ''}${a.dataset.f ? `[data-f="${a.dataset.f}"]` : ''}` : null;
    const y = window.scrollY;
    renderAjustes();
    window.scrollTo(0, y);
    if (sel) { const n = document.querySelector('#tab-ajustes ' + sel); if (n) n.focus({ preventScroll: true }); }
  }, 0);
}

document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'newJarName') { const btn = $('[data-act="create-jar"]'); if (btn) btn.click(); }
});

document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'importFile' && t.files[0]) {
    t.files[0].text().then(txt => {
      try { const d = JSON.parse(txt); if (!d.habits || !d.jars) throw 0; S = d; save(); renderAll(); toast('Copia cargada'); }
      catch (err) { toast('Ese archivo no es una copia válida'); }
    });
    return;
  }
  const set = t.dataset.set; if (!set) return;
  const f = t.dataset.f;
  if (set === 'habit') {
    const h = S.habits.find(x => x.id === t.dataset.id);
    if (f === 'jarId' && t.value === '__new__') {
      t.value = h.jarId || '';
      askJarName(h.id);
      return;
    }
    h[f] = f === 'perClip' ? Math.max(1, Number(t.value) || 1) : t.value;
  } else if (set === 'bank') {
    const p = S.bank[t.dataset.k].find(x => x.id === t.dataset.id);
    if (p) p[f] = f === 'qty' ? Math.max(0, Number(t.value) || 0) : t.value;
    save(); return;
  } else if (set === 'jar') {
    jarById(t.dataset.id).name = t.value;
    save(); renderInventory(); renderHabitos(); renderFrascos(); renderAjustesKeepFocus(); return;
  } else if (set === 'ms') {
    const m = jarById(t.dataset.id).milestones[Number(t.dataset.m)];
    m[f] = f === 'target' ? Math.max(1, Number(t.value) || 1) : t.value;
  } else if (set === 'wheel') {
    S.wheel[t.dataset.k] = Math.max(0, Math.floor(Number(t.value) || 0));
    if (Object.values(S.wheel).reduce((a, b) => a + b, 0) === 0) S.wheel.T1 = 1;
  } else if (set === 'gold') {
    S.goldPct = Math.min(100, Math.max(0, Number(t.value) || 0));
  }
  save();
  renderInventory(); renderHabitos(); renderRuleta(); renderFrascos();
  if (set === 'wheel' || set === 'habit') renderAjustesKeepFocus();
});

// Pulso de cada segundo: cronómetros
let lastMinute = 0;
setInterval(() => {
  if (Date.now() - lastMinute > 30000) {
    lastMinute = Date.now();
    if (expireWallet()) { save(); renderPremios(); renderTabBadge(); }
  }
  if (S.discount && S.discount.expiresAt <= Date.now()) {
    S.discount = null; save(); renderHabitos();
    toast('Se acabó el tiempo del descuento'); vibrate([200, 100, 200]); notify('Se acabó el tiempo del descuento.');
  }
  if (S.prizeTimer && S.prizeTimer.endsAt <= Date.now()) {
    S.prizeTimer = null; save();
    toast('Se acabó tu premio. ¡A volver al hábito!'); fanfare(false); notify('Se acabó el tiempo de tu premio.');
  }
  renderBanners();
}, 1000);

window.addEventListener('resize', () => { if (mainWheel && !mainWheel.spinning) mainWheel.resize(); });

renderAll();
Sync.init();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (mainWheel && !mainWheel.spinning) mainWheel.draw(); });
