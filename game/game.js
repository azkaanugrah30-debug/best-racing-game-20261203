// MONSOON GP — Flooded Jakarta Becak Racing
// Top-down arcade racer. Race a motor becak (bajaj) through flooded Jakarta
// streets in a monsoon. Original mechanics: flood lanes hydroplane you faster
// but kill your steering, and the rain gets heavier every lap, changing grip.
// 5 districts, 12 rides, 18 garage upgrades, 4 rival bosses, 3 modes.
// Pure canvas + WebAudio, no assets, no network. Keyboard + mouse.
'use strict';

const W = 1280, H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const hintEl = document.getElementById('hint');

// ---------------------------------------------------------------- utilities
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
function fmtTime(ms) {
  if (ms == null || !isFinite(ms)) return '--:--.---';
  const m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60, t = Math.floor(ms % 1000);
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(t).padStart(3, '0');
}
function fmtCoins(n) { return '¢' + n.toLocaleString('en-US'); }

// Catmull-Rom closed loop -> dense centreline points [{x,y}]
function buildLoop(pts, samplesPerSeg) {
  const out = [];
  const P = pts.map(p => ({ x: p[0], y: p[1] })); // control points are [x, y] pairs
  const n = P.length;
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    for (let j = 0; j < samplesPerSeg; j++) {
      const t = j / samplesPerSeg, t2 = t * t, t3 = t2 * t;
      out.push({
        x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  return out;
}

// ------------------------------------------------------------------ districts
// Each district is one track: control points, palette, flood zones (fractions
// along the loop), decoration flavour, par lap time.
const DISTRICTS = [
  {
    id: 'kota', name: 'KOTA TUA', sub: 'Old Town canals · dusk',
    sky: '#1b2a4a', ground: '#22344f', road: '#3a3f4a', kerbA: '#e8b13c', kerbB: '#f2f2f2',
    flood: [0.18, 0.52, 0.78], rain0: 0.25,
    hazard: { kind: 'delman', label: 'DELMAN', color: '#f4d35e', fracs: [0.30, 0.68], speed: 0.5, w: 46, h: 24 },
    pts: [[640, 90], [990, 110], [1150, 300], [1080, 560], [760, 640], [420, 620], [150, 520], [110, 280], [300, 120]],
    deco: 'canal', par: 58000,
  },
  {
    id: 'glodok', name: 'GLODOK', sub: 'Chinatown night market · neon',
    sky: '#2a1030', ground: '#33183a', road: '#40384a', kerbA: '#ff4d6d', kerbB: '#ffd166',
    flood: [0.10, 0.38, 0.66, 0.88], rain0: 0.45,
    hazard: { kind: 'kiosk', label: 'KIOS PASAR', color: '#ff4d6d', fracs: [0.22, 0.42, 0.62, 0.85], speed: 1.1, w: 40, h: 24 },
    pts: [[640, 80], [1010, 140], [1170, 360], [980, 600], [620, 650], [300, 600], [120, 420], [180, 170], [420, 90]],
    deco: 'market', par: 62000,
  },
  {
    id: 'kemang', name: 'KEMANG', sub: 'Hillside cafes · heavy rain',
    sky: '#0f2a24', ground: '#14332c', road: '#37423c', kerbA: '#7ee081', kerbB: '#f2f2f2',
    flood: [0.25, 0.60], rain0: 0.65,
    hazard: { kind: 'gerobak', label: 'GEROBAK KOPI', color: '#8b5a2b', fracs: [0.35, 0.72], speed: 0.9, w: 40, h: 24 },
    pts: [[640, 100], [1020, 180], [1140, 430], [880, 620], [500, 640], [220, 560], [120, 330], [260, 130], [460, 80]],
    deco: 'hills', par: 66000,
  },
  {
    id: 'blokm', name: 'BLOK M', sub: 'Terminal rush hour · buses',
    sky: '#241a10', ground: '#2e2416', road: '#413a30', kerbA: '#ff9f1c', kerbB: '#2ec4b6',
    flood: [0.15, 0.45, 0.72], rain0: 0.35,
    hazard: { kind: 'bus', label: 'BUS KOTA', color: '#ffd166', fracs: [0.28, 0.60], speed: 0.8, w: 64, h: 26 },
    pts: [[640, 85], [980, 100], [1160, 280], [1120, 540], [820, 640], [480, 630], [170, 580], [110, 320], [330, 100]],
    deco: 'terminal', par: 60000,
  },
  {
    id: 'ancol', name: 'ANCOL', sub: 'Seawall grand final · storm surge',
    sky: '#0a1e33', ground: '#10293f', road: '#333d4d', kerbA: '#00b4d8', kerbB: '#ffea00',
    flood: [0.08, 0.30, 0.55, 0.80], rain0: 0.8,
    hazard: { kind: 'debris', label: 'DRUM HANYUT', color: '#00b4d8', fracs: [0.20, 0.45, 0.70], speed: 1.4, w: 30, h: 30 },
    pts: [[640, 80], [1040, 130], [1180, 380], [1000, 610], [640, 660], [280, 610], [110, 400], [160, 150], [420, 85]],
    deco: 'seawall', par: 70000,
  },
];

// ---------------------------------------------------------------------- rides
// 12 motor becak. Stats 1-10: top speed, acceleration, grip, hydroplane.
const RIDES = [
  { id: 'bajaj', name: 'BAJAJ BIRU', desc: 'The classic blue three-wheeler', top: 6, acc: 6, grip: 6, hydro: 5, color: '#2e86ff', price: 0 },
  { id: 'bentor', name: 'BENTOR 70', desc: '1970s sidecar, rattles at speed', top: 5, acc: 7, grip: 7, hydro: 4, color: '#ff9f1c', price: 0 },
  { id: 'becaklistrik', name: 'BECAK LISTRIK', desc: 'Silent electric, instant torque', top: 6, acc: 9, grip: 5, hydro: 5, color: '#7ee081', price: 150 },
  { id: 'ojek', name: 'OJEK KILAT', desc: 'Courier bike, twitchy and quick', top: 8, acc: 8, grip: 4, hydro: 4, color: '#ff4d6d', price: 250 },
  { id: 'angkot', name: 'ANGKOT BALAP', desc: 'A minibus that should not be racing', top: 5, acc: 4, grip: 8, hydro: 7, color: '#ffd166', price: 300 },
  { id: 'vespa', name: 'VESPA HUJAN', desc: 'Vintage scooter, loves the wet', top: 7, acc: 6, grip: 6, hydro: 9, color: '#c77dff', price: 400 },
  { id: 'gerobak', name: 'GEROBAK TURBO', desc: 'Food cart with a jet engine', top: 9, acc: 5, grip: 3, hydro: 6, color: '#ff6d00', price: 550 },
  { id: 'kopaja', name: 'KOPAJA 86', desc: 'Old city bus, unstoppable mass', top: 6, acc: 3, grip: 9, hydro: 8, color: '#2ec4b6', price: 600 },
  { id: 'transjakarta', name: 'TRANSJAKARTA X', desc: 'Articulated BRT, bends the rules', top: 7, acc: 5, grip: 7, hydro: 7, color: '#e63946', price: 750 },
  { id: 'delman', name: 'DELMAN PETIR', desc: 'Horse cart, somehow turbocharged', top: 8, acc: 7, grip: 5, hydro: 5, color: '#f4d35e', price: 900 },
  { id: 'becakair', name: 'BECAK AIR', desc: 'Amphibious — floods are free speed', top: 7, acc: 6, grip: 5, hydro: 10, color: '#00b4d8', price: 1200 },
  { id: 'raja', name: 'RAJA BANJIR', desc: 'The Flood King. Nothing slows it.', top: 10, acc: 9, grip: 8, hydro: 10, color: '#ffd700', price: 2000 },
];

// ------------------------------------------------------------------- upgrades
// 18 upgrades: 6 systems x 3 tiers. Each tier adds a stat bonus.
const UPGRADES = [
  { id: 'eng1', sys: 'ENGINE', name: 'Mesin Bore-Up', tier: 1, cost: 100, bonus: 'top +1', apply: s => { s.top += 1; } },
  { id: 'eng2', sys: 'ENGINE', name: 'Turbo Monsoon', tier: 2, cost: 300, bonus: 'top +2', apply: s => { s.top += 2; } },
  { id: 'eng3', sys: 'ENGINE', name: 'Mesin Petir', tier: 3, cost: 700, bonus: 'top +3', apply: s => { s.top += 3; } },
  { id: 'tyr1', sys: 'TYRES', name: 'Ban Basah', tier: 1, cost: 100, bonus: 'grip +1', apply: s => { s.grip += 1; } },
  { id: 'tyr2', sys: 'TYRES', name: 'Ban Hujan Pro', tier: 2, cost: 300, bonus: 'grip +2', apply: s => { s.grip += 2; } },
  { id: 'tyr3', sys: 'TYRES', name: 'Ban Lintah', tier: 3, cost: 700, bonus: 'grip +3', apply: s => { s.grip += 3; } },
  { id: 'hul1', sys: 'HULL', name: 'Lambung Datar', tier: 1, cost: 120, bonus: 'hydro +1', apply: s => { s.hydro += 1; } },
  { id: 'hul2', sys: 'HULL', name: 'Lambung Perahu', tier: 2, cost: 350, bonus: 'hydro +2', apply: s => { s.hydro += 2; } },
  { id: 'hul3', sys: 'HULL', name: 'Lambung Kapal', tier: 3, cost: 800, bonus: 'hydro +3', apply: s => { s.hydro += 3; } },
  { id: 'nit1', sys: 'NITRO', name: 'Nitro Kecil', tier: 1, cost: 120, bonus: 'nitro +1s', apply: s => { s.nitro += 1; } },
  { id: 'nit2', sys: 'NITRO', name: 'Nitro Gede', tier: 2, cost: 350, bonus: 'nitro +2s', apply: s => { s.nitro += 2; } },
  { id: 'nit3', sys: 'NITRO', name: 'Nitro Badai', tier: 3, cost: 800, bonus: 'nitro +3s', apply: s => { s.nitro += 3; } },
  { id: 'brk1', sys: 'BRAKES', name: 'Rem Cakram', tier: 1, cost: 80, bonus: 'brake +1', apply: s => { s.brake += 1; } },
  { id: 'brk2', sys: 'BRAKES', name: 'Rem ABS Hujan', tier: 2, cost: 250, bonus: 'brake +2', apply: s => { s.brake += 2; } },
  { id: 'brk3', sys: 'BRAKES', name: 'Rem Jangkar', tier: 3, cost: 600, bonus: 'brake +3', apply: s => { s.brake += 3; } },
  { id: 'aer1', sys: 'AERO', name: 'Spoiler Bambu', tier: 1, cost: 80, bonus: 'acc +1', apply: s => { s.acc += 1; } },
  { id: 'aer2', sys: 'AERO', name: 'Sayap Atap', tier: 2, cost: 250, bonus: 'acc +2', apply: s => { s.acc += 2; } },
  { id: 'aer3', sys: 'AERO', name: 'Body Streamline', tier: 3, cost: 600, bonus: 'acc +3', apply: s => { s.acc += 3; } },
];

// --------------------------------------------------------------------- rivals
// 4 rival bosses + 1 fill-in. Each has a skill (0-1) and a taunt.
const RIVALS = [
  { name: 'BANG OJEK', color: '#ff4d6d', skill: 0.62, taunt: '"Jalanan ini punyaku, dek!"' },
  { name: 'MPOK SITI', color: '#ffd166', skill: 0.70, taunt: '"Ngebut boleh, nabrak jangan!"' },
  { name: 'KANG DEDI', color: '#7ee081', skill: 0.78, taunt: '"Banjir? Itu jalur ekspres!"' },
  { name: 'SI JAGO', color: '#c77dff', skill: 0.86, taunt: '"Kamu cuma hujan rintik, aku badai."' },
  { name: 'RAJA BANJIR', color: '#ffd700', skill: 0.94, taunt: '"Aku lahir di banjir. Kamu?"' },
];

// ---------------------------------------------------------------------- modes
const MODES = [
  { id: 'gp', name: 'GRAND PRIX', desc: '5 districts · 3 laps each · championship points · face RAJA BANJIR + his storm surge in the Ancol final', laps: 3 },
  { id: 'tt', name: 'TIME TRIAL', desc: 'Solo against the clock · beat the par time · your best lap is saved per district', laps: 3 },
  { id: 'flood', name: 'FLOOD RUSH', desc: 'Endless laps · the water rises every lap · survive as long as you can', laps: 99 },
];

// ---------------------------------------------------------------------- state
const SAVE_KEY = 'monsoon-gp-save-v1';
function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}');
    return {
      coins: s.coins ?? 400, ownedRides: s.ownedRides ?? ['bajaj', 'bentor'],
      ownedUpg: s.ownedUpg ?? [], best: s.best ?? {}, wins: s.wins ?? 0,
      ride: s.ride ?? 'bajaj', district: s.district ?? 0, mode: s.mode ?? 'gp',
    };
  } catch { return { coins: 400, ownedRides: ['bajaj', 'bentor'], ownedUpg: [], best: {}, wins: 0, ride: 'bajaj', district: 0, mode: 'gp' }; }
}
let save = loadSave();
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } }

const G = {
  screen: 'menu', // menu | garage | countdown | race | pause | victory | results
  menuTab: 'race', // race | rides | garage | how
  mode: MODES.find(m => m.id === save.mode) || MODES[0],
  districtIdx: save.district,
  rideIdx: Math.max(0, RIDES.findIndex(r => r.id === save.ride)),
  race: null, // race state object
  gp: null, // championship state
  time: 0, frame: 0,
  mouse: { x: 0, y: 0, clicked: false },
  keys: {},
  muted: false,
  toast: '',
  toastT: 0,
  demo: false, // autoplay for screenshots
};

// --------------------------------------------------------------------- track
function buildTrack(d) {
  const pts = buildLoop(d.pts, 14);
  const cum = [0];
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1], b = pts[i % pts.length];
    cum.push(cum[i - 1] + dist(a.x, a.y, b.x, b.y));
  }
  const length = cum[pts.length];
  // flood zones: {startFrac, endFrac, x, y, r} circles placed on the loop
  const floods = d.flood.map(f => {
    const i = Math.floor(f * pts.length) % pts.length;
    return { f, x: pts[i].x, y: pts[i].y, r: 78 };
  });
  return { d, pts, cum, length, floods, width: 92 };
}
function trackPointAt(tr, frac) {
  const target = ((frac % 1) + 1) % 1 * tr.length;
  let lo = 0, hi = tr.cum.length - 1;
  while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (tr.cum[mid] <= target) lo = mid; else hi = mid; }
  const a = tr.pts[lo % tr.pts.length], b = tr.pts[(lo + 1) % tr.pts.length];
  const seg = tr.cum[lo + 1] - tr.cum[lo] || 1, t = (target - tr.cum[lo]) / seg;
  const x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t);
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  return { x, y, ang, idx: lo, frac: target / tr.length };
}
function nearestOnTrack(tr, x, y) {
  // coarse search then refine: fine for a 128-point loop
  let best = 0, bd = Infinity;
  for (let i = 0; i < tr.pts.length; i++) {
    const dd = (tr.pts[i].x - x) ** 2 + (tr.pts[i].y - y) ** 2;
    if (dd < bd) { bd = dd; best = i; }
  }
  const a = tr.pts[best], b = tr.pts[(best + 1) % tr.pts.length];
  const abx = b.x - a.x, aby = b.y - a.y;
  const t = clamp(((x - a.x) * abx + (y - a.y) * aby) / (abx * abx + aby * aby || 1), 0, 1);
  const px = a.x + abx * t, py = a.y + aby * t;
  const frac = (tr.cum[best] + t * (tr.cum[best + 1] - tr.cum[best])) / tr.length;
  return { frac, off: dist(x, y, px, py), x: px, y: py };
}
function inFlood(tr, x, y) {
  for (const f of tr.floods) if (dist(x, y, f.x, f.y) < f.r) return f;
  return null;
}

// hazard position on the track: slides across the road on a sine beat
// (fixedOff pins it for a staged screenshot)
function hazardPos(race, h) {
  const p = trackPointAt(race.tr, h.frac);
  const range = race.tr.width / 2 - 16;
  const off = h.fixedOff != null ? h.fixedOff : Math.sin(race.t * h.speed + h.phase) * range;
  const nx = Math.cos(p.ang + Math.PI / 2), ny = Math.sin(p.ang + Math.PI / 2);
  return { x: p.x + nx * off, y: p.y + ny * off, ang: p.ang, off };
}
function drawHazards(race) {
  for (const h of race.hazards || []) {
    const hp = hazardPos(race, h);
    ctx.save();
    ctx.translate(hp.x, hp.y); ctx.rotate(hp.ang);
    if (h.kind === 'debris') {
      // floating drum, rolling in the flood
      ctx.fillStyle = h.color;
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.stroke();
      ctx.strokeStyle = '#fff';
      ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU); ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.ellipse(2, 4, h.w / 2, h.h / 2, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = h.color;
      ctx.beginPath(); ctx.roundRect(-h.w / 2, -h.h / 2, h.w, h.h, 6); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(-h.w / 2, -h.h / 2, h.w, 7);
      // wheels
      ctx.fillStyle = '#111';
      ctx.beginPath(); ctx.arc(-h.w / 4, h.h / 2 - 2, 4, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(h.w / 4, h.h / 2 - 2, 4, 0, TAU); ctx.fill();
      if (h.kind === 'bus') {
        ctx.fillStyle = '#9fd8ff';
        for (let i = 0; i < 4; i++) ctx.fillRect(-h.w / 2 + 8 + i * 14, -4, 9, 8);
      } else if (h.kind === 'kiosk') {
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.moveTo(-h.w / 2, -h.h / 2); ctx.lineTo(0, -h.h / 2 - 10); ctx.lineTo(h.w / 2, -h.h / 2); ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('⚠ ' + h.label, hp.x, hp.y - h.h / 2 - 8);
  }
}
function drawSurge(race) {
  const sg = race.surge;
  if (!sg || !sg.active) return;
  const tr = race.tr;
  const sp = trackPointAt(tr, sg.frac);
  const nx = Math.cos(sp.ang + Math.PI / 2), ny = Math.sin(sp.ang + Math.PI / 2);
  const half = tr.width / 2 + 12;
  ctx.save();
  ctx.lineCap = 'round';
  // trailing swell, then the main wall
  const bp = trackPointAt(tr, (sg.frac - 0.012 + 1) % 1);
  const bnx = Math.cos(bp.ang + Math.PI / 2), bny = Math.sin(bp.ang + Math.PI / 2);
  ctx.strokeStyle = 'rgba(64,170,255,0.30)'; ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.moveTo(bp.x - bnx * half, bp.y - bny * half); ctx.lineTo(bp.x + bnx * half, bp.y + bny * half); ctx.stroke();
  ctx.strokeStyle = 'rgba(120,200,255,0.8)'; ctx.lineWidth = 34;
  ctx.beginPath();
  ctx.moveTo(sp.x - nx * half, sp.y - ny * half); ctx.lineTo(sp.x + nx * half, sp.y + ny * half); ctx.stroke();
  // white foam caps along the wall
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let k = -2; k <= 2; k++) {
    const fx = sp.x + nx * k * 24, fy = sp.y + ny * k * 24;
    ctx.beginPath(); ctx.arc(fx, fy, 7 + ((k + 2) % 2) * 3, 0, TAU); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = '#dff3ff'; ctx.font = 'bold 16px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('🌊 STORM SURGE!', sp.x, sp.y + 74);
}

// ---------------------------------------------------------------------- cars
function rideStats(ride) {
  const s = { top: ride.top, acc: ride.acc, grip: ride.grip, hydro: ride.hydro, nitro: 0, brake: 0 };
  for (const id of save.ownedUpg) {
    const u = UPGRADES.find(u2 => u2.id === id);
    if (u) u.apply(s);
  }
  return s;
}
function makeCar(ride, color, name, isPlayer) {
  return {
    ride, color, name, isPlayer,
    x: 0, y: 0, ang: 0, speed: 0, // speed px/s
    lap: 1, progress: 0, // laps + frac for position
    nextCp: 1, // next checkpoint index (quarters of the loop)
    finished: false, finishTime: null, finishedLap: 0,
    drift: 0, boost: 0, nitro: 0, nitroLeft: 100,
    offroad: false, hydro: false, spray: 0,
    aiSkill: 0.7, aiWobble: Math.random() * TAU,
    lapStart: 0, lastLap: null, bestLap: null,
    place: 0, wrongWay: false, stuckT: 0,
  };
}
function placeOnGrid(cars, tr) {
  // grid behind the start line, staggered
  cars.forEach((c, i) => {
    const back = 26 + Math.floor(i / 2) * 34;
    const side = (i % 2 === 0 ? -1 : 1) * 24;
    const p = trackPointAt(tr, 1 - back / tr.length);
    const nx = Math.cos(p.ang + Math.PI / 2), ny = Math.sin(p.ang + Math.PI / 2);
    c.x = p.x + nx * side; c.y = p.y + ny * side; c.ang = p.ang;
    c.speed = 0;
  });
}

// ------------------------------------------------------------------ race setup
function startRace(modeId, districtIdx, opts) {
  opts = opts || {};
  const d = DISTRICTS[districtIdx];
  const tr = buildTrack(d);
  const stats = rideStats(RIDES[G.rideIdx]);
  const cars = [];
  const player = makeCar(RIDES[G.rideIdx], RIDES[G.rideIdx].color, 'YOU', true);
  player.stats = stats;
  cars.push(player);
  if (modeId !== 'tt') {
    const n = modeId === 'flood' ? 3 : 5;
    const pool = RIVALS.slice();
    // final district of a GP: RAJA BANJIR leads the field
    if (modeId === 'gp' && districtIdx === 4) pool.sort((a, b) => b.skill - a.skill);
    for (let i = 0; i < n; i++) {
      const r = pool[i % pool.length];
      const c = makeCar(RIDES[(i * 3 + 1) % RIDES.length], r.color, r.name, false);
      c.aiSkill = r.skill; c.taunt = r.taunt; c.stats = rideStats(c.ride);
      cars.push(c);
    }
  }
  placeOnGrid(cars, tr);
  const race = {
    mode: modeId, tr, d, cars, player,
    laps: MODES.find(m => m.id === modeId).laps,
    t: 0, countdown: 3.2, started: false,
    rain: d.rain0, rainTarget: d.rain0,
    particles: [], splashes: [], floaters: [],
    finished: false, results: null,
    lapTimes: [], bestLap: null,
    coinsEarned: 0, driftScore: 0,
    msg: '', msgT: 0,
    // one moving hazard per district, sliding across the road on its own beat
    hazards: d.hazard.fracs.map((f, i) => ({ ...d.hazard, frac: f, phase: i * 1.7, fixedOff: null })),
    // RAJA BANJIR's storm surge (Ancol final only): a wall of water that
    // sweeps the track and slows every car it catches
    surge: null, surgeCd: 15, surgeWarnT: -9,
    taunt: null, tauntT: 0,
    ghost: null, // time-trial par ghost
    demoT: 0,
  };
  G.race = race;
  G.screen = 'countdown';
  return race;
}
function raceProgress(c) {
  return (c.lap - 1) + c.progress;
}
function updatePositions(race) {
  const order = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
    if (a.finished) return -1;
    if (b.finished) return 1;
    return raceProgress(b) - raceProgress(a);
  });
  order.forEach((c, i) => { c.place = i + 1; });
  return order;
}

// ------------------------------------------------------------------ car update
function updateCar(c, dt, race, input) {
  const tr = race.tr;
  const st = c.stats;
  const maxSpeed = 150 + st.top * 26; // px/s
  const accel = 90 + st.acc * 22;
  const gripBase = 2.6 + st.grip * 0.35;
  const rainGrip = 1 - race.rain * 0.35;
  const flood = inFlood(tr, c.x, c.y);
  c.hydro = !!flood;
  // steering
  const steerPower = (flood ? gripBase * 0.35 : gripBase) * rainGrip * (c.speed > 0 ? 1 : 0);
  const steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  const driftFactor = input.drift && c.speed > 60 ? 0.55 : 1;
  c.ang += steer * steerPower * driftFactor * dt * clamp(Math.abs(c.speed) / 120, 0.25, 1) * (c.speed < 0 ? -1 : 1);
  // throttle / brake
  if (input.up) c.speed += accel * dt * (flood ? 1.15 : 1);
  if (input.down) c.speed -= (120 + st.brake * 40) * dt;
  // nitro
  if (input.nitro && c.nitroLeft > 0 && c.speed > 0) {
    c.nitro = Math.min(c.nitro + dt, 1.5 + st.nitro * 0.5);
    c.nitroLeft -= dt * 28;
    c.speed += 160 * dt;
  } else { c.nitro = Math.max(0, c.nitro - dt * 2); c.nitroLeft = Math.min(100, c.nitroLeft + dt * 6); }
  // drift boost: drifting while turning builds boost, released as speed
  if (input.drift && Math.abs(steer) > 0 && c.speed > 80) {
    c.drift = Math.min(100, c.drift + dt * 55);
    if (c.drift > 60 && Math.random() < dt * 8) spawnSpray(c, race, '#cfe8ff');
  } else if (c.drift > 0) {
    if (c.drift > 40) { c.speed += c.drift * 1.6; race.driftScore += Math.round(c.drift); }
    c.drift = 0;
  }
  // drag + offroad
  const near = nearestOnTrack(tr, c.x, c.y);
  c.offroad = near.off > tr.width / 2 + 6;
  const drag = c.offroad ? 0.55 : 0.985;
  c.speed *= Math.pow(drag, dt * 60);
  if (flood) c.speed = Math.min(c.speed, maxSpeed * (1 + st.hydro * 0.045));
  else c.speed = Math.min(c.speed, maxSpeed * (c.nitro > 0 ? 1.35 : 1));
  if (c.speed < 0) c.speed = Math.max(c.speed, -60);
  // district hazard: hit a kiosk / bus / cart / drum and you lose speed
  for (const h of race.hazards || []) {
    const hp = hazardPos(race, h);
    if (dist(c.x, c.y, hp.x, hp.y) < 36 && race.t - (c.hazardCd || -9) > 1) {
      c.hazardCd = race.t;
      c.speed *= 0.45;
      spawnSpray(c, race, '#ffd166');
      if (c.isPlayer) { race.msg = '💥 KENA ' + h.label + '! SPEED LOST'; race.msgT = 1.8; }
    }
  }
  // RAJA BANJIR's storm surge: the wall of water slows every car it catches
  const sg = race.surge;
  if (sg && sg.active) {
    let dd = Math.abs(c.progress - sg.frac);
    dd = Math.min(dd, 1 - dd);
    if (dd < 0.035) {
      c.speed = Math.min(c.speed, (150 + c.stats.top * 26) * 0.55);
      if (Math.random() < dt * 15) spawnSpray(c, race, '#bfe9ff');
      if (c.isPlayer && race.t - race.surgeWarnT > 2) {
        race.surgeWarnT = race.t;
        race.msg = '🌊 SURGE! SLOWED BY THE FLOOD WALL';
        race.msgT = 2;
      }
    }
  }
  // flood spray
  if (flood && c.speed > 60 && Math.random() < dt * 20) spawnSpray(c, race, '#7cc7ff');
  c.x += Math.cos(c.ang) * c.speed * dt;
  c.y += Math.sin(c.ang) * c.speed * dt;
  // keep inside the world
  c.x = clamp(c.x, 20, W - 20); c.y = clamp(c.y, 20, H - 20);
  // lap / checkpoint logic (quarters of the loop)
  const frac = near.frac;
  const wrapped = (c.prevFrac ?? frac) > 0.9 && frac < 0.1; // crossed the line
  c.prevFrac = frac;
  c.progress = frac;
  const cp = Math.floor(frac * 4) % 4;
  if (cp === c.nextCp) c.nextCp = (c.nextCp + 1) % 4;
  const crossed = wrapped && c.nextCp === 0; // all four quarters visited
  if (crossed && (race.t - (c.lapStart || 0)) > 5) {
    const now = race.t;
    const lapMs = (now - (c.lapStart || 0)) * 1000;
    if (c.lap > 0 && lapMs > 5000) {
      c.lastLap = lapMs;
      if (c.bestLap == null || lapMs < c.bestLap) c.bestLap = lapMs;
      if (c.isPlayer) {
        race.lapTimes.push(lapMs);
        if (race.bestLap == null || lapMs < race.bestLap) race.bestLap = lapMs;
        race.rainTarget = Math.min(1, race.d.rain0 + c.lap * 0.14);
        race.msg = c.lap === race.laps ? 'FINAL LAP — RAIN HEAVIER!' : 'LAP ' + (c.lap + 1) + ' — RAIN HEAVIER, GRIP DOWN';
        race.msgT = 2.4;
      }
    }
    c.lap++;
    c.lapStart = now;
    c.nextCp = 1;
    if (c.lap > race.laps && !c.finished) {
      c.finished = true; c.finishTime = now; c.finishedLap = c.lap - 1;
      if (c.isPlayer) finishRace(race);
    }
  }
  // wrong way?
  const p = trackPointAt(tr, frac);
  c.wrongWay = Math.abs(angDiff(c.ang, p.ang)) > 2.2 && c.speed > 40;
}
function spawnSpray(c, race, color) {
  race.particles.push({
    x: c.x - Math.cos(c.ang) * 14, y: c.y - Math.sin(c.ang) * 14,
    vx: (Math.random() - 0.5) * 90, vy: (Math.random() - 0.5) * 90 - 40,
    life: 0.5 + Math.random() * 0.4, t: 0, color, r: 2 + Math.random() * 3,
  });
}
function aiInput(c, race, dt) {
  // follow the centreline a little ahead, with skill-based wobble and errors
  const tr = race.tr;
  const near = nearestOnTrack(tr, c.x, c.y);
  const ahead = trackPointAt(tr, near.frac + (0.02 + c.aiSkill * 0.015));
  const want = Math.atan2(ahead.y - c.y, ahead.x - c.x);
  const d = angDiff(c.ang, want);
  const wob = Math.sin(race.t * 1.7 + c.aiWobble) * (1 - c.aiSkill) * 0.5;
  const input = { up: true, down: false, left: false, right: false, drift: false, nitro: false };
  if (d + wob > 0.12) input.right = true; else if (d + wob < -0.12) input.left = true;
  if (Math.abs(d) > 0.9) input.down = true;
  if (Math.abs(d) > 0.5 && c.speed > 140 && Math.random() < 0.3) input.drift = true;
  // rubber band: slow leaders, boost trailers slightly
  const place = c.place || 4;
  const target = (150 + c.stats.top * 26) * (0.82 + c.aiSkill * 0.22) * (place > 3 ? 1.06 : place === 1 ? 0.96 : 1);
  if (c.speed > target) input.up = false;
  if (c.speed > target * 1.15) input.down = true;
  return input;
}
function playerInput() {
  const k = G.keys;
  return {
    up: !!(k['ArrowUp'] || k['KeyW']),
    down: !!(k['ArrowDown'] || k['KeyS']),
    left: !!(k['ArrowLeft'] || k['KeyA']),
    right: !!(k['ArrowRight'] || k['KeyD']),
    drift: !!k['Space'],
    nitro: !!(k['ShiftLeft'] || k['ShiftRight']),
  };
}
function demoInput(c, race, dt) {
  // autoplay: the player car drives itself (used for screenshots)
  return aiInput({ ...c, aiSkill: 0.9, place: c.place || 2 }, race, dt);
}

// ------------------------------------------------------------------ rendering
function drawTrack(tr) {
  const d = tr.d;
  ctx.fillStyle = d.ground;
  ctx.fillRect(0, 0, W, H);
  // ground texture: faint blocks
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let x = 0; x < W; x += 90) for (let y = 0; y < H; y += 90) {
    if (((x + y) / 90) % 2 === 0) ctx.fillRect(x + 4, y + 4, 82, 82);
  }
  // decorations by district flavour
  drawDeco(tr);
  // road: wide dark stroke, kerbs, centre dashes
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const path = () => { ctx.beginPath(); tr.pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)); ctx.closePath(); };
  path(); ctx.strokeStyle = d.kerbA; ctx.lineWidth = tr.width + 16; ctx.stroke();
  path(); ctx.strokeStyle = d.kerbB; ctx.lineWidth = tr.width + 8; ctx.stroke();
  path(); ctx.strokeStyle = d.road; ctx.lineWidth = tr.width; ctx.stroke();
  path(); ctx.setLineDash([26, 34]); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 4; ctx.stroke(); ctx.setLineDash([]);
  // flood zones: glowing blue pools on the road
  for (const f of tr.floods) {
    const g = ctx.createRadialGradient(f.x, f.y, 8, f.x, f.y, f.r);
    g.addColorStop(0, 'rgba(64,170,255,0.55)'); g.addColorStop(0.7, 'rgba(64,170,255,0.28)'); g.addColorStop(1, 'rgba(64,170,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(180,225,255,0.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 0.62, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#dff3ff'; ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'center';
    // label above the pool — unless the pool hugs the top edge (Ancol seawall),
    // where it would sit on the seawall line: put it below the pool instead.
    const ly = f.y - f.r - 8 < 64 ? f.y + f.r + 22 : Math.max(16, f.y - f.r - 8);
    ctx.fillText('BANJIR — HYDROPLANE!', f.x, ly);
  }
  // start / finish line
  const p0 = trackPointAt(tr, 0);
  const nx = Math.cos(p0.ang + Math.PI / 2), ny = Math.sin(p0.ang + Math.PI / 2);
  ctx.save(); ctx.translate(p0.x, p0.y); ctx.rotate(p0.ang);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) {
    ctx.fillStyle = (i + j) % 2 === 0 ? '#fff' : '#111';
    ctx.fillRect(-8 + j * 8, -tr.width / 2 + i * (tr.width / 8), 8, tr.width / 8);
  }
  ctx.restore();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('START / FINISH', p0.x + nx * (tr.width / 2 + 22), p0.y + ny * (tr.width / 2 + 22));
}
function drawDeco(tr) {
  const kind = tr.d.deco;
  // deterministic pseudo-random decorations from fixed seeds
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  ctx.textAlign = 'center';
  if (kind === 'market') {
    for (let i = 0; i < 14; i++) {
      const x = 40 + rnd() * (W - 80), y = 40 + rnd() * (H - 80);
      if (nearestOnTrack(tr, x, y).off < 110) continue;
      ctx.fillStyle = ['#ff4d6d', '#ffd166', '#2ec4b6', '#c77dff'][i % 4];
      ctx.fillRect(x - 16, y - 10, 32, 20);
      ctx.fillStyle = '#fff'; ctx.font = '9px system-ui, sans-serif';
      ctx.fillText(['SATE', 'BAKSO', 'ES TEH', 'MIE'][i % 4], x, y + 3);
    }
  } else if (kind === 'canal') {
    ctx.strokeStyle = 'rgba(90,160,255,0.5)'; ctx.lineWidth = 14;
    ctx.beginPath(); ctx.moveTo(60, 660); ctx.quadraticCurveTo(640, 600, 1220, 660); ctx.stroke();
    ctx.fillStyle = '#9fd8ff'; ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('KANAL KOTA TUA', 640, 690);
  } else if (kind === 'hills') {
    ctx.fillStyle = 'rgba(126,224,129,0.25)';
    for (let i = 0; i < 8; i++) { const x = 60 + rnd() * (W - 120), y = 50 + rnd() * 120; ctx.beginPath(); ctx.arc(x, y, 26 + rnd() * 30, 0, TAU); ctx.fill(); }
  } else if (kind === 'terminal') {
    for (let i = 0; i < 6; i++) {
      const x = 80 + rnd() * (W - 160), y = 60 + rnd() * (H - 120);
      if (nearestOnTrack(tr, x, y).off < 110) continue;
      ctx.fillStyle = '#ffd166'; ctx.fillRect(x - 24, y - 8, 48, 16);
      ctx.fillStyle = '#222'; ctx.font = 'bold 9px system-ui, sans-serif'; ctx.fillText('BUS', x, y + 3);
    }
  } else if (kind === 'seawall') {
    ctx.strokeStyle = '#00b4d8'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(0, 30); ctx.lineTo(W, 30); ctx.stroke();
    // caption inside the loop: y=52 sits under the top straight's road
    ctx.fillStyle = '#9fd8ff'; ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('🌊 TANGGUL LAUT — ANCOL', 640, 190);
  }
}
function drawCar(c, race) {
  ctx.save();
  ctx.translate(c.x, c.y); ctx.rotate(c.ang);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(2, 4, 20, 11, 0, 0, TAU); ctx.fill();
  // becak body: rounded trike
  ctx.fillStyle = c.color;
  ctx.beginPath(); ctx.roundRect(-20, -11, 34, 22, 7); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-20, -11, 10, 22);
  // canopy
  ctx.fillStyle = shade(c.color, -30);
  ctx.beginPath(); ctx.roundRect(-14, -9, 18, 18, 6); ctx.fill();
  // front wheel + driver
  ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(18, 0, 5, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffd9a0'; ctx.beginPath(); ctx.arc(2, 0, 4.5, 0, TAU); ctx.fill();
  // nitro flame
  if (c.nitro > 0) {
    ctx.fillStyle = '#ff9f1c';
    ctx.beginPath(); ctx.moveTo(-22, -6); ctx.lineTo(-22 - 14 - Math.random() * 10, 0); ctx.lineTo(-22, 6); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // hydro ring + drift smoke handled by particles
  if (c.hydro) {
    ctx.strokeStyle = 'rgba(124,199,255,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(c.x, c.y, 26, 0, TAU); ctx.stroke();
  }
  // name tag (tagDy lets a staged shot stagger tags so they never pile up)
  ctx.fillStyle = '#fff'; ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(c.isPlayer ? 'YOU' : c.name, c.x, c.y + (c.tagDy ?? -26));
  // wrong way warning
  if (c.isPlayer && c.wrongWay) {
    ctx.fillStyle = '#ff4757'; ctx.font = 'bold 16px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('⚠ WRONG WAY!', c.x, c.y - 42);
  }
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}
function drawRain(rain) {
  if (rain <= 0.02) return;
  const n = Math.floor(rain * 160);
  ctx.strokeStyle = 'rgba(180,210,255,0.35)'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = (i * 97.3 + G.time * 700) % (W + 40) - 20;
    const y = (i * 57.7 + G.time * 900) % (H + 40) - 20;
    ctx.moveTo(x, y); ctx.lineTo(x - 6, y + 14);
  }
  ctx.stroke();
}
function drawMinimap(race) {
  const tr = race.tr;
  const s = 0.13, ox = W - 200, oy = 14;
  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath(); ctx.roundRect(ox - 8, oy - 8, 184, 108, 8); ctx.fill();
  ctx.translate(ox, oy); ctx.scale(s, s);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath(); tr.pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)); ctx.closePath();
  ctx.strokeStyle = '#888'; ctx.lineWidth = 90; ctx.stroke();
  ctx.strokeStyle = '#ddd'; ctx.lineWidth = 70; ctx.stroke();
  for (const c of race.cars) {
    ctx.fillStyle = c.isPlayer ? '#fff' : c.color;
    ctx.beginPath(); ctx.arc(c.x, c.y, c.isPlayer ? 26 : 18, 0, TAU); ctx.fill();
    if (c.isPlayer) { ctx.strokeStyle = '#000'; ctx.lineWidth = 6; ctx.stroke(); }
  }
  ctx.restore();
}
function drawHUD(race) {
  const p = race.player;
  // top-left: lap + position + time
  panel(12, 12, 250, 108);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('LAP ' + Math.min(p.lap, race.laps) + '/' + race.laps, 26, 48);
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillStyle = p.place === 1 ? '#ffd700' : '#fff';
  ctx.fillText(ordinal(p.place) + ' / ' + race.cars.length, 26, 76);
  ctx.fillStyle = '#9fd8ff'; ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('TIME ' + fmtTime(race.t * 1000), 26, 100);
  ctx.fillText('BEST ' + fmtTime(race.bestLap), 150, 100);
  // top-right handled by minimap; below it: rain + coins
  panel(W - 200, 132, 184, 62);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 15px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('🌧 RAIN ' + Math.round(race.rain * 100) + '%', W - 188, 156);
  ctx.fillStyle = '#ffd166';
  ctx.fillText(fmtCoins(save.coins) + '  +' + race.coinsEarned, W - 188, 180);
  // bottom-left: speed
  panel(12, H - 108, 230, 96);
  const kmh = Math.round(Math.abs(p.speed) * 0.55);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 44px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(kmh, 26, H - 48);
  ctx.font = 'bold 15px system-ui, sans-serif'; ctx.fillStyle = '#9fd8ff';
  ctx.fillText('km/h', 110, H - 48);
  if (p.hydro) { ctx.fillStyle = '#7cc7ff'; ctx.fillText('💦 HYDROPLANE +SPEED', 26, H - 24); }
  else if (p.offroad) { ctx.fillStyle = '#ff9f1c'; ctx.fillText('OFF ROAD — SLOW', 26, H - 24); }
  else { ctx.fillStyle = '#7ee081'; ctx.fillText('GRIP OK', 26, H - 24); }
  // bottom-right: nitro + drift boost
  panel(W - 252, H - 108, 240, 96);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 14px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('NITRO [SHIFT]', W - 238, H - 82);
  bar(W - 238, H - 74, 212, 12, p.nitroLeft / 100, '#ff9f1c');
  ctx.fillText('DRIFT BOOST', W - 238, H - 46);
  bar(W - 238, H - 38, 212, 12, p.drift / 100, '#c77dff');
  // centre message
  if (race.msgT > 0) {
    ctx.fillStyle = '#ffd700'; ctx.font = 'bold 26px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(race.msg, W / 2, 130);
  }
  // storm surge banner (boss mechanic, live while the wall sweeps the track)
  if (race.surge && race.surge.active) {
    const slabel = '🌊 STORM SURGE — RAJA BANJIR CALLS THE FLOOD!';
    ctx.font = 'bold 20px system-ui, sans-serif';
    const stw = ctx.measureText(slabel).width;
    const sbx = W / 2 - stw / 2 - 22, sby = 152;
    ctx.fillStyle = 'rgba(0,40,80,0.85)';
    ctx.beginPath(); ctx.roundRect(sbx, sby, stw + 44, 42, 10); ctx.fill();
    ctx.strokeStyle = '#00b4d8'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#dff3ff'; ctx.textAlign = 'center';
    ctx.fillText(slabel, W / 2, sby + 28);
  }
  // boss taunt banner (staged flood shot: the rival boss talks trash mid-race)
  if (race.taunt) {
    const label = '👑 ' + race.taunt.name + ': ' + race.taunt.text;
    ctx.font = 'bold 20px system-ui, sans-serif';
    const tw = ctx.measureText(label).width;
    const bx = W / 2 - tw / 2 - 22, by = 206;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.beginPath(); ctx.roundRect(bx, by, tw + 44, 42, 10); ctx.fill();
    ctx.strokeStyle = race.taunt.color || '#ffd700'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    ctx.fillText(label, W / 2, by + 28);
  }
  // countdown
  if (!race.started) {
    const n = Math.ceil(race.countdown);
    ctx.fillStyle = n === 0 ? '#7ee081' : '#fff';
    ctx.font = 'bold 110px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(n === 0 ? 'GO!' : String(n), W / 2, H / 2 - 40);
    ctx.font = 'bold 22px system-ui, sans-serif'; ctx.fillStyle = '#fff';
    ctx.fillText(race.d.name + ' — ' + race.d.sub, W / 2, H / 2 + 10);
  }
  // standings strip (bottom centre)
  const order = updatePositions(race);
  ctx.textAlign = 'left';
  let sx = W / 2 - (order.length * 92) / 2;
  order.forEach((c, i) => {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath(); ctx.roundRect(sx, H - 40, 86, 28, 6); ctx.fill();
    ctx.fillStyle = c.color; ctx.beginPath(); ctx.arc(sx + 14, H - 26, 6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText((i + 1) + '. ' + (c.isPlayer ? 'YOU' : c.name.split(' ')[0]), sx + 24, H - 22);
    sx += 92;
  });
}
function ordinal(n) { return n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'); }
function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1; ctx.stroke();
}
function bar(x, y, w, h, frac, color) {
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 5); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x, y, Math.max(4, w * clamp(frac, 0, 1)), h, 5); ctx.fill();
}
function button(x, y, w, h, label, opts) {
  opts = opts || {};
  const hov = G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + h;
  ctx.fillStyle = hov ? (opts.hover || '#ffd166') : (opts.color || '#2e86ff');
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.fillStyle = opts.text || '#111'; ctx.font = 'bold ' + (opts.size || 18) + 'px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.fillText(label, x + w / 2, y + h / 2 + (opts.size || 18) * 0.35);
  if (hov && G.mouse.clicked) { G.mouse.clicked = false; return true; }
  return false;
}
function toast(msg) { G.toast = msg; G.toastT = 2.5; }

// -------------------------------------------------------------------- screens
function drawMenu() {
  const d = DISTRICTS[G.districtIdx];
  ctx.fillStyle = '#0a1420'; ctx.fillRect(0, 0, W, H);
  // rain backdrop
  drawRain(0.35);
  ctx.fillStyle = '#ffd166'; ctx.font = 'bold 64px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('MONSOON GP', W / 2, 96);
  ctx.fillStyle = '#7cc7ff'; ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('FLOODED JAKARTA BECAK RACING  ·  5 DISTRICTS  ·  12 RIDES  ·  18 UPGRADES  ·  4 RIVAL BOSSES  ·  3 MODES', W / 2, 132);
  // tabs
  const tabs = [['race', '🏁 RACE'], ['rides', '🛺 RIDES (12)'], ['garage', '🔧 GARAGE (18)'], ['how', '❓ HOW TO PLAY']];
  tabs.forEach((t, i) => {
    const x = W / 2 - 320 + i * 164;
    if (button(x, 158, 152, 40, t[1], { color: G.menuTab === t[0] ? '#ffd166' : '#1d3a5f', text: G.menuTab === t[0] ? '#111' : '#fff', size: 15 })) G.menuTab = t[0];
  });
  if (G.menuTab === 'race') drawMenuRace(d);
  else if (G.menuTab === 'rides') drawMenuRides();
  else if (G.menuTab === 'garage') drawMenuGarage();
  else drawMenuHow();
  // footer coins + wins
  ctx.fillStyle = '#fff'; ctx.font = 'bold 16px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(fmtCoins(save.coins) + '   🏆 WINS ' + save.wins, 24, H - 20);
  ctx.textAlign = 'right'; ctx.fillStyle = '#9fd8ff';
  ctx.fillText('Arrows/WASD drive · SPACE drift · SHIFT nitro · click to race', W - 24, H - 20);
}
function drawMenuRace(d) {
  ctx.fillStyle = '#fff'; ctx.font = 'bold 24px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('PICK YOUR MODE', W / 2, 236);
  MODES.forEach((m, i) => {
    const x = 140 + i * 340, y = 256;
    ctx.fillStyle = G.mode.id === m.id ? 'rgba(255,209,102,0.16)' : 'rgba(255,255,255,0.06)';
    ctx.beginPath(); ctx.roundRect(x, y, 320, 150, 12); ctx.fill();
    ctx.strokeStyle = G.mode.id === m.id ? '#ffd166' : 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(m.name, x + 160, y + 36);
    ctx.fillStyle = '#cfe8ff'; ctx.font = '14px/1.5 system-ui, sans-serif';
    wrapText(m.desc, x + 160, y + 66, 290, 20);
    if (button(x + 60, y + 108, 200, 34, G.mode.id === m.id ? '✓ SELECTED' : 'SELECT', { color: G.mode.id === m.id ? '#7ee081' : '#2e86ff', size: 15 })) { G.mode = m; save.mode = m.id; persist(); }
  });
  ctx.fillStyle = '#fff'; ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('PICK YOUR DISTRICT', W / 2, 448);
  DISTRICTS.forEach((dd, i) => {
    const x = 90 + i * 224;
    if (button(x, 466, 204, 56, dd.name, { color: G.districtIdx === i ? '#ffd166' : '#1d3a5f', text: G.districtIdx === i ? '#111' : '#fff', size: 16 })) { G.districtIdx = i; save.district = i; persist(); }
    ctx.fillStyle = '#9fd8ff'; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(dd.sub, x + 102, 540);
    ctx.fillText('rain ' + Math.round(dd.rain0 * 100) + '% · par ' + fmtTime(dd.par), x + 102, 558);
  });
  const ride = RIDES[G.rideIdx];
  ctx.fillStyle = '#fff'; ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('YOUR RIDE: ' + ride.name + '  (top ' + ride.top + ' · acc ' + ride.acc + ' · grip ' + ride.grip + ' · hydro ' + ride.hydro + ')', W / 2, 596);
  if (button(W / 2 - 160, 616, 320, 56, '🏁 START RACE', { color: '#7ee081', size: 22 })) {
    G.gp = G.mode.id === 'gp' ? { district: 0, points: {}, results: [] } : null;
    startRace(G.mode.id, G.mode.id === 'gp' ? 0 : G.districtIdx);
  }
}
function drawMenuRides() {
  ctx.fillStyle = '#fff'; ctx.font = 'bold 24px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('CHOOSE YOUR BECAK — 12 RIDES', W / 2, 236);
  RIDES.forEach((r, i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const x = 90 + col * 284, y = 256 + row * 132;
    const owned = save.ownedRides.includes(r.id);
    ctx.fillStyle = G.rideIdx === i ? 'rgba(255,209,102,0.16)' : 'rgba(255,255,255,0.06)';
    ctx.beginPath(); ctx.roundRect(x, y, 264, 118, 12); ctx.fill();
    ctx.strokeStyle = G.rideIdx === i ? '#ffd166' : 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = r.color; ctx.beginPath(); ctx.arc(x + 30, y + 26, 14, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 16px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(r.name, x + 52, y + 31);
    ctx.fillStyle = '#cfe8ff'; ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(r.desc, x + 14, y + 56);
    ctx.fillText('TOP ' + r.top + '  ACC ' + r.acc + '  GRIP ' + r.grip + '  HYDRO ' + r.hydro, x + 14, y + 76);
    const label = G.rideIdx === i ? '✓ SELECTED' : owned ? 'SELECT' : 'BUY ' + fmtCoins(r.price);
    if (button(x + 14, y + 86, 236, 26, label, { color: G.rideIdx === i ? '#7ee081' : owned ? '#2e86ff' : '#ff9f1c', size: 13 })) {
      if (owned) { G.rideIdx = i; save.ride = r.id; persist(); }
      else if (save.coins >= r.price) { save.coins -= r.price; save.ownedRides.push(r.id); G.rideIdx = i; save.ride = r.id; persist(); toast('Bought ' + r.name + '!'); }
      else toast('Not enough coins — race to earn more!');
    }
  });
}
function drawMenuGarage() {
  ctx.fillStyle = '#fff'; ctx.font = 'bold 24px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('GARAGE — 18 UPGRADES, 6 SYSTEMS × 3 TIERS', W / 2, 236);
  ctx.fillStyle = '#ffd166'; ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText('Your coins: ' + fmtCoins(save.coins) + '   ·   Upgrades apply to every ride', W / 2, 262);
  UPGRADES.forEach((u, i) => {
    const col = i % 6, row = Math.floor(i / 6);
    const x = 70 + col * 198, y = 282 + row * 132;
    const owned = save.ownedUpg.includes(u.id);
    const prev = UPGRADES.find(p => p.sys === u.sys && p.tier === u.tier - 1);
    const locked = prev && !save.ownedUpg.includes(prev.id);
    ctx.fillStyle = owned ? 'rgba(126,224,129,0.14)' : 'rgba(255,255,255,0.06)';
    ctx.beginPath(); ctx.roundRect(x, y, 182, 118, 12); ctx.fill();
    ctx.strokeStyle = owned ? '#7ee081' : 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#9fd8ff'; ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(u.sys + ' · TIER ' + u.tier, x + 12, y + 22);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText(u.name, x + 12, y + 46);
    ctx.fillStyle = '#cfe8ff'; ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(u.bonus, x + 12, y + 68);
    const label = owned ? '✓ INSTALLED' : locked ? '🔒 NEED TIER ' + (u.tier - 1) : 'BUY ' + fmtCoins(u.cost);
    if (button(x + 12, y + 80, 158, 28, label, { color: owned ? '#7ee081' : locked ? '#555' : '#ff9f1c', size: 12 })) {
      if (!owned && !locked) {
        if (save.coins >= u.cost) { save.coins -= u.cost; save.ownedUpg.push(u.id); persist(); toast(u.name + ' installed!'); }
        else toast('Not enough coins — race to earn more!');
      }
    }
  });
}
function drawMenuHow() {
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.font = '17px/1.7 system-ui, sans-serif';
  const lines = [
    '🏁 GOAL: finish 3 laps before the flood — or before RAJA BANJIR does.',
    '🛺 DRIVE: Arrow keys / WASD. SPACE drifts (builds boost). SHIFT spends nitro.',
    '💦 FLOOD LANES (blue pools): hydroplane through them — faster, but steering nearly dies.',
    '🌧 RAIN: every lap the rain gets heavier and grip drops. Wet tyres and hull upgrades help.',
    '🏆 MODES: Grand Prix (5 districts, championship points), Time Trial (beat the par),',
    '    Flood Rush (endless laps, water rises every lap).',
    '⚠ HAZARDS: market kiosks slide across the road in Glodok, buses cross in Blok M,',
    '    carts in Kemang, delman in Kota Tua, drums drift in Ancol — hit one, lose speed.',
    '🌊 ANCOL FINAL: RAJA BANJIR calls a STORM SURGE — a wall of water sweeps the',
    '    track and slows everyone it catches. Outrun the wave, then outrun the king.',
    '🔧 GARAGE: spend race coins on 18 upgrades — engine, tyres, hull, nitro, brakes, aero.',
    '🥇 WIN: 1st place pays 300 coins + drift bonus. Coins buy 12 rides and 18 upgrades.',
  ];
  lines.forEach((l, i) => ctx.fillText(l, 150, 260 + i * 34));
}
function wrapText(text, cx, y, maxW, lh) {
  const words = text.split(' ');
  let line = '', yy = y;
  ctx.textAlign = 'center';
  for (const w of words) {
    if (ctx.measureText(line + w).width > maxW && line) { ctx.fillText(line, cx, yy); line = ''; yy += lh; }
    line += w + ' ';
  }
  if (line) ctx.fillText(line, cx, yy);
}

// ----------------------------------------------------------------- race finish
function finishRace(race) {
  race.finished = true;
  const order = updatePositions(race);
  const place = race.player.place;
  const base = race.mode === 'tt' ? 150 : [300, 200, 120, 60, 30, 10][place - 1] || 10;
  const driftBonus = Math.floor(race.driftScore / 20);
  race.coinsEarned = base + driftBonus;
  save.coins += race.coinsEarned;
  const key = race.d.id;
  const best = save.best[key];
  if (race.mode === 'tt' && (best == null || (race.bestLap != null && race.bestLap < best))) save.best[key] = race.bestLap;
  if (place === 1) save.wins++;
  persist();
  race.results = order;
  if (race.mode === 'gp' && G.gp) {
    // championship points
    const pts = [10, 8, 6, 4, 2, 1];
    order.forEach((c, i) => { G.gp.points[c.name] = (G.gp.points[c.name] || 0) + (pts[i] || 0); });
    G.gp.results.push({ district: race.d.name, place, time: race.t });
  }
  G.screen = 'victory';
  playFanfare(place === 1);
}
function drawMiniBecak(x, y, color, s) {
  // a little becak facing right, for the victory podium
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(2, 6, 20, 9, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(-20, -10, 34, 20, 7); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-20, -10, 10, 20);
  ctx.fillStyle = shade(color, -30);
  ctx.beginPath(); ctx.roundRect(-14, -8, 18, 16, 6); ctx.fill();
  ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(18, 0, 5, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffd9a0'; ctx.beginPath(); ctx.arc(2, 0, 4.5, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawVictory() {
  const race = G.race;
  const d = race.d;
  // backdrop: the winning district's track loop, huge and faint, fills the frame
  ctx.fillStyle = '#0a1420'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalAlpha = 0.10;
  ctx.strokeStyle = d.kerbA; ctx.lineWidth = 150; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath(); race.tr.pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)); ctx.closePath(); ctx.stroke();
  ctx.restore();
  const vg = ctx.createLinearGradient(0, 0, 0, 180);
  vg.addColorStop(0, d.sky); vg.addColorStop(1, 'rgba(10,20,32,0)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, 180);
  // confetti — the monsoon lets up, the crowd celebrates
  const confColors = ['#ffd166', '#ff4d6d', '#7ee081', '#00b4d8', '#c77dff', '#ffffff'];
  for (let i = 0; i < 90; i++) {
    const cx = (i * 53 + 31) % W;
    const cy = (i * 97 + G.time * (40 + (i % 4) * 18)) % H;
    ctx.fillStyle = confColors[i % confColors.length];
    ctx.save(); ctx.translate(cx, cy); ctx.rotate((i * 0.7 + G.time * 0.5) % TAU);
    ctx.fillRect(-4, -2, 8, 4); ctx.restore();
  }
  const p = race.player;
  const won = p.place === 1;
  ctx.fillStyle = won ? '#ffd700' : '#fff'; ctx.font = 'bold 56px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(won ? '🏆 YOU WIN!' : ordinal(p.place) + ' PLACE — FINISH!', W / 2, 92);
  ctx.fillStyle = '#cfe8ff'; ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(d.name + ' · ' + race.mode.toUpperCase() + ' · ' + fmtTime(race.t * 1000), W / 2, 128);
  ctx.fillStyle = '#ffd166'; ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('🌦 THE RAIN EASES OVER ' + d.name + ' — THE FLOOD BOWS TO YOU', W / 2, 152);
  // podium: the top 3 stand on it as little becaks, crown on the winner
  const order = race.results || updatePositions(race);
  order.slice(0, 3).forEach((c, i) => {
    const x = W / 2 - 260 + i * 260, y = 196 + (i === 0 ? 0 : 26);
    drawMiniBecak(x + 110, y - 16, c.color, 1.6);
    ctx.fillStyle = i === 0 ? '#ffd700' : i === 1 ? '#c0c0c0' : '#cd7f32';
    ctx.beginPath(); ctx.roundRect(x, y, 220, 120, 12); ctx.fill();
    if (i === 0) { ctx.font = '26px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('👑', x + 196, y + 28); }
    ctx.fillStyle = '#111'; ctx.font = 'bold 30px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(ordinal(i + 1), x + 110, y + 46);
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText(c.isPlayer ? 'YOU' : c.name, x + 110, y + 78);
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(c.finished ? fmtTime((c.finishTime || 0) * 1000) : 'DNF', x + 110, y + 102);
  });
  // stat panels: lap times (left) and rewards (right)
  const beatPar = race.bestLap != null ? d.par - race.bestLap : null;
  panel(140, 360, 480, 160);
  panel(660, 360, 480, 160);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd166'; ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('⏱ LAP TIMES', 160, 388);
  ctx.fillStyle = '#9fd8ff'; ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('🏆 RACE REWARDS', 680, 388);
  ctx.font = '15px system-ui, sans-serif';
  (race.lapTimes || []).forEach((lt, i) => {
    const isBest = lt === race.bestLap;
    ctx.fillStyle = isBest ? '#ffd700' : '#fff';
    ctx.fillText((isBest ? '★ ' : '    ') + 'Lap ' + (i + 1) + ':  ' + fmtTime(lt), 160, 416 + i * 24);
  });
  ctx.fillStyle = '#fff';
  ctx.fillText('Best lap ' + fmtTime(race.bestLap) + '  ·  par ' + fmtTime(d.par), 160, 416 + 3 * 24);
  ctx.fillStyle = beatPar != null && beatPar > 0 ? '#7ee081' : '#fff';
  ctx.fillText(beatPar != null && beatPar > 0 ? '▲ BEAT PAR BY ' + fmtTime(beatPar) + '!' : 'Par not beaten — rematch!', 160, 416 + 4 * 24);
  const rewardLines = [
    'Drift score: ' + race.driftScore,
    'Coins earned: +' + fmtCoins(race.coinsEarned),
    'Total coins: ' + fmtCoins(save.coins) + '   ·   Career wins: ' + save.wins,
  ];
  rewardLines.forEach((s, i) => { ctx.fillStyle = '#fff'; ctx.fillText(s, 680, 416 + i * 24); });
  if (race.mode === 'gp' && G.gp) {
    const standing = Object.entries(G.gp.points).sort((a, b) => b[1] - a[1]);
    if (standing.length) {
      ctx.fillStyle = '#ffd166';
      ctx.fillText('GP leader: ' + standing[0][0] + ' — ' + standing[0][1] + ' pts', 680, 416 + 3 * 24);
    }
  }
  // district progress strip (GP) or champion line
  const di = DISTRICTS.findIndex(dd => dd.id === d.id);
  if (race.mode === 'gp') {
    const next = DISTRICTS[di + 1];
    ctx.fillStyle = '#ffd166'; ctx.font = 'bold 17px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(next ? 'NEXT: ' + next.name + ' — ' + next.sub + ' · par ' + fmtTime(next.par) : '🏆 CHAMPION OF ALL 5 DISTRICTS — RAJA BANJIR DETHRONED!', W / 2, 548);
    DISTRICTS.forEach((dd, i) => {
      const dx = W / 2 - 320 + i * 160;
      ctx.fillStyle = i < di ? '#7ee081' : i === di ? '#ffd700' : 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.arc(dx, 570, 9, 0, TAU); ctx.fill();
      ctx.fillStyle = i === di ? '#ffd700' : '#9fd8ff'; ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillText(dd.name, dx, 592);
    });
  } else {
    ctx.fillStyle = '#ffd166'; ctx.font = 'bold 18px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🏆 CHAMPION OF ' + d.name + ' — THE FLOOD BOWS TO YOU!', W / 2, 566);
  }
  const nextLabel = race.mode === 'gp' && G.gp && G.gp.district < 4 ? 'NEXT DISTRICT →' : 'RACE AGAIN';
  if (button(W / 2 - 320, 620, 200, 52, '↻ RESTART', { color: '#2e86ff', size: 18 })) {
    startRace(race.mode, G.districtIdx);
  }
  if (button(W / 2 - 100, 620, 200, 52, nextLabel, { color: '#7ee081', size: 18 })) {
    if (race.mode === 'gp' && G.gp && G.gp.district < 4) {
      G.gp.district++;
      startRace('gp', G.gp.district);
    } else startRace(race.mode, G.districtIdx);
  }
  if (button(W / 2 + 120, 620, 200, 52, 'MENU', { color: '#ffd166', size: 18 })) { G.screen = 'menu'; G.race = null; }
}
function drawPause() {
  const race = G.race;
  drawRaceScene(race);
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 48px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('PAUSED', W / 2, 300);
  if (button(W / 2 - 110, 340, 220, 52, 'RESUME', { color: '#7ee081', size: 20 })) G.screen = 'race';
  if (button(W / 2 - 110, 410, 220, 52, 'QUIT TO MENU', { color: '#ff4d6d', size: 20 })) { G.screen = 'menu'; G.race = null; }
}

// ----------------------------------------------------------------- race scene
function drawRaceScene(race) {
  drawTrack(race.tr);
  drawHazards(race);
  // particles
  for (const pt of race.particles) {
    ctx.globalAlpha = 1 - pt.t / pt.life;
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // cars sorted so the player draws last (on top)
  const sorted = [...race.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const c of sorted) drawCar(c, race);
  drawSurge(race); // the flood wall rides over the cars it catches
  drawRain(race.rain);
  drawMinimap(race);
  drawHUD(race);
  if (G.toastT > 0) {
    ctx.fillStyle = '#ffd166'; ctx.font = 'bold 18px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(G.toast, W / 2, H - 60);
  }
}

// ---------------------------------------------------------------------- audio
let AC = null;
function audio() {
  if (G.muted) return null;
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    return AC;
  } catch { return null; }
}
let engineOsc = null, engineGain = null;
function engineSound(speedFrac) {
  const ac = audio(); if (!ac) return;
  try {
    if (!engineOsc) {
      engineOsc = ac.createOscillator(); engineGain = ac.createGain();
      engineOsc.type = 'sawtooth'; engineGain.gain.value = 0.02;
      engineOsc.connect(engineGain); engineGain.connect(ac.destination); engineOsc.start();
    }
    engineOsc.frequency.value = 60 + speedFrac * 180;
    engineGain.gain.value = 0.015 + speedFrac * 0.02;
  } catch { /* ignore */ }
}
function playFanfare(win) {
  const ac = audio(); if (!ac) return;
  try {
    const notes = win ? [523, 659, 784, 1046] : [392, 330, 262];
    notes.forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0.12, ac.currentTime + i * 0.14);
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + i * 0.14 + 0.5);
      o.connect(g); g.connect(ac.destination);
      o.start(ac.currentTime + i * 0.14); o.stop(ac.currentTime + i * 0.14 + 0.55);
    });
  } catch { /* ignore */ }
}

// ---------------------------------------------------------------------- input
window.addEventListener('keydown', e => {
  G.keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyP' && G.screen === 'race') G.screen = 'pause';
  else if (e.code === 'KeyP' && G.screen === 'pause') G.screen = 'race';
  if (e.code === 'KeyM') { G.muted = !G.muted; toast(G.muted ? 'Sound off' : 'Sound on'); }
  if (e.code === 'Enter' && G.screen === 'menu') { G.gp = G.mode.id === 'gp' ? { district: 0, points: {}, results: [] } : null; startRace(G.mode.id, G.mode.id === 'gp' ? 0 : G.districtIdx); }
  if (e.code === 'KeyR' && (G.screen === 'race' || G.screen === 'victory')) startRace(G.race.mode, G.districtIdx);
});
window.addEventListener('keyup', e => { G.keys[e.code] = false; });
canvas.addEventListener('mousemove', e => {
  const r = canvas.getBoundingClientRect();
  G.mouse.x = (e.clientX - r.left) * (W / r.width);
  G.mouse.y = (e.clientY - r.top) * (H / r.height);
});
canvas.addEventListener('mousedown', e => { G.mouse.clicked = true; });
canvas.addEventListener('click', () => { audio(); });

// ------------------------------------------------------------- screenshot mode
// ?shot=cover|garage|victory|flood renders a real game state with no input,
// so screenshots are true renders of the game's own code.
function applyShotParam() {
  const q = new URLSearchParams(location.search);
  const shot = q.get('shot');
  if (!shot) return;
  G.demo = true;
  const hint = document.getElementById('hint');
  if (hint) hint.style.display = 'none';
  if (shot === 'garage') { G.screen = 'menu'; G.menuTab = 'garage'; return; }
  if (shot === 'rides') { G.screen = 'menu'; G.menuTab = 'rides'; return; }
  if (shot === 'menu') { G.screen = 'menu'; return; }
  if (shot === 'victory') {
    startRace('gp', 1);
    const race = G.race;
    race.started = true; race.countdown = 0; race.t = 142.5;
    race.player.lap = 3; race.player.progress = 0.99; race.player.finishTime = 142.5;
    race.cars.forEach((c, i) => { c.lap = 3; c.progress = 0.99 - i * 0.05; c.finished = i < 3; c.finishTime = 142.5 + i * 4.2; });
    race.player.bestLap = 46120; race.bestLap = 46120; race.lapTimes = [47800, 46900, 46120];
    race.driftScore = 1840; race.rain = 0.75;
    finishRace(race);
    return;
  }
  // race shots: cover (mid-race, lap 2) or flood (inside a flood lane)
  startRace('gp', shot === 'flood' ? 4 : 1);
  const race = G.race;
  race.started = true; race.countdown = 0; race.t = 61.4;
  race.player.lap = 2; race.player.lapStart = 31; race.player.bestLap = 46120; race.bestLap = 46120;
  race.rain = shot === 'flood' ? 0.85 : 0.55;
  race.msg = shot === 'flood' ? 'HYDROPLANE!' : 'LAP 2 — RAIN HEAVIER, GRIP DOWN';
  race.msgT = 99;
  // spread every car along the track at its progress fraction (not the grid);
  // the player (i=0) starts at the front of the pack for the cover shot
  race.cars.forEach((c, i) => {
    const frac = shot === 'flood' ? 0.28 + i * 0.05 : 0.30 + (race.cars.length - 1 - i) * 0.07;
    const p = trackPointAt(race.tr, frac);
    const side = (i % 2 === 0 ? -1 : 1) * 18;
    const nx = Math.cos(p.ang + Math.PI / 2), ny = Math.sin(p.ang + Math.PI / 2);
    c.x = p.x + nx * side; c.y = p.y + ny * side; c.ang = p.ang;
    c.lap = 2; c.progress = frac; c.prevFrac = frac; c.nextCp = 2;
    c.speed = 200 + i * 12;
  });
  if (shot === 'flood') {
    // ANCOL seawall: first flood pool of the loop (frac 0.08, top straight,
    // right under the cyan seawall) — a different district AND a different
    // framing from the Glodok cover (bottom straight, market stalls). The
    // player chases boss RAJA BANJIR through the pool while three rivals
    // trail a lap down the top straight; the boss taunts from the banner.
    // No centre message here — it would sit on the chasers' name tags.
    race.msgT = 0;
    const f = race.tr.floods[0];
    const poolAng = trackPointAt(race.tr, 0.08).ang;
    // [frac, side, lap, tagDy] per car, in race.cars order: player, RAJA,
    // SI, KANG, MPOK, BANG. Laps make the standings match the picture:
    // the boss leads, the player chases, three rivals are a lap down.
    const stage = [
      [0.08, 0, 2, -26],
      [0.095, -26, 2, -26],
      [0.062, 30, 2, -26],
      [0.04, 0, 1, -26],
      [0.93, 0, 1, -26],
      [0.97, 0, 1, 34],
    ];
    race.cars.forEach((c, i) => {
      const [fr, side, lap, tagDy] = stage[i];
      const p = trackPointAt(race.tr, fr);
      const nx = Math.cos(p.ang + Math.PI / 2), ny = Math.sin(p.ang + Math.PI / 2);
      c.x = p.x + nx * side; c.y = p.y + ny * side; c.ang = p.ang;
      c.lap = lap; c.progress = fr; c.prevFrac = fr; c.nextCp = 2;
      c.speed = 240 + i * 10; c.tagDy = tagDy;
    });
    race.player.x = f.x; race.player.y = f.y; race.player.ang = poolAng; race.player.speed = 260; race.player.hydro = true;
    race.player.progress = 0.08; race.player.prevFrac = 0.08;
    // RAJA BANJIR's storm surge, live on the top straight ahead of the pack:
    // a wall of water sweeping the track + the boss's surge taunt.
    race.surge = { frac: 0.16, t: 2.0, dur: 6, active: true };
    race.taunt = { name: RIVALS[4].name, color: RIVALS[4].color, text: '"Rasakan gelombangnya!"' };
    race.tauntT = 99;
    race.hazards[0].fixedOff = -12; // a drum drifting just past the surge wall
  } else {
    const p = trackPointAt(race.tr, 0.42);
    race.player.x = p.x; race.player.y = p.y; race.player.ang = p.ang; race.player.speed = 240;
    race.cars[1].x = p.x + 50; race.cars[1].y = p.y - 30; race.cars[1].ang = p.ang;
    race.cars[2].x = p.x - 70; race.cars[2].y = p.y + 50; race.cars[2].ang = p.ang;
    // Glodok market kiosks sliding across the road, on EMPTY stretches of
    // track so they never hide under the HUD panel or the car pack:
    // left side (frac 0.27), right side low (0.70), bottom-left (0.62).
    race.hazards[0].frac = 0.27; race.hazards[0].fixedOff = 0;
    race.hazards[1].frac = 0.70; race.hazards[1].fixedOff = 0;
    race.hazards[2].fixedOff = -24;
    race.hazards[3].frac = 0.78; race.hazards[3].fixedOff = 0; // 0.85 sits under the LAP panel
  }
  G.freeze = true; // screenshots: hold the staged moment, do not simulate on
  G.screen = 'race';
}

// ------------------------------------------------------------------- main loop
let last = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const now = ts / 1000;
  let dt = Math.min(0.05, now - (last || now));
  last = now;
  G.time = now; G.frame++;
  if (G.toastT > 0) G.toastT -= dt;
  if (G.screen === 'countdown' || G.screen === 'race') {
    const race = G.race;
    if (!race) { G.screen = 'menu'; return; }
    if (!G.freeze) {
    if (G.screen === 'countdown') {
      race.countdown -= dt;
      if (race.countdown <= 0) { race.started = true; G.screen = 'race'; race.t = 0; race.cars.forEach(c => { c.lapStart = 0; }); }
    } else {
      race.t += dt;
      race.rain = lerp(race.rain, race.rainTarget, dt * 0.2);
      if (race.msgT > 0) race.msgT -= dt;
      if (race.tauntT > 0) { race.tauntT -= dt; if (race.tauntT <= 0) race.taunt = null; }
      // Ancol final: RAJA BANJIR calls a storm surge every ~30 s
      if (race.mode === 'gp' && race.d.id === 'ancol') {
        if (!race.surge && race.t > race.surgeCd) {
          const boss = race.cars.find(cc => cc.name === 'RAJA BANJIR');
          race.surge = { frac: boss ? boss.progress : 0.1, t: 0, dur: 6, active: true };
          race.surgeCd = race.t + 30;
          race.taunt = { name: 'RAJA BANJIR', color: '#ffd700', text: '"Rasakan gelombangnya!"' };
          race.tauntT = 6;
        }
        if (race.surge) {
          race.surge.t += dt;
          race.surge.frac = (race.surge.frac + dt * 0.035) % 1;
          if (race.surge.t > race.surge.dur) race.surge = null;
        }
      }
      for (const c of race.cars) {
        if (c.finished) continue;
        const input = c.isPlayer ? (G.demo ? demoInput(c, race, dt) : playerInput()) : aiInput(c, race, dt);
        updateCar(c, dt, race, input);
      }
      updatePositions(race);
      // particles
      for (const pt of race.particles) { pt.t += dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; }
      race.particles = race.particles.filter(pt => pt.t < pt.life);
      engineSound(Math.abs(race.player.speed) / 400);
      if (race.mode === 'flood' && race.player.lap > 3) {
        // Flood Rush: water rises, race ends when the player is last after lap 3
        if (race.player.place === race.cars.length && race.t > 30) finishRace(race);
      }
    }
    }
    drawRaceScene(race);
  } else if (G.screen === 'menu') {
    drawMenu();
  } else if (G.screen === 'victory') {
    drawVictory();
  } else if (G.screen === 'pause') {
    drawPause();
  }
  // the HTML hint has no free corner: it collides with the menu coins/wins
  // footer and with the race standings strip, so it stays hidden — the
  // controls live in HOW TO PLAY and in the HUD labels instead
  if (hintEl) hintEl.style.display = 'none';
  G.mouse.clicked = false;
}

applyShotParam();
requestAnimationFrame(frame);
