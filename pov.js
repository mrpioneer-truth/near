/* NEAR · first-person hand scene.
   A real photographed hand (cut out, laid over a marble table) holds the card or chip you are choosing.
   Every change is shown as stop motion: the photo jumps between hand frames, the held object is
   re-composited per frame (perspective + motion blur) and the camera jitters a little on each step.

   window.NEAR_POV.pick(opts)   full-screen chooser used by index.html (see pick() for opts)
   window.NEAR_POV.makeRig(el)  the bare hand scene, also used by the tutorial
*/
(() => {
'use strict';

const ASSET = 'assets/';
const STAGE_H = 900;
const ALL_CARDS = Array.from({ length: 12 }, (_, i) => i);
const ALL_CHIPS = [0, 1, 2, 3, 4, 5];
const STEP = 95;                       // ms per stop-motion step (~10 fps)
const FRAMES = window.NEAR_HAND_FRAMES || { s1: [1, 2, 3], s2: [1, 2, 3], s3: [1, 2, 3], s4: [1, 2, 3] };
// What each hand frame means. The play motion runs through every frame of the set in order,
// and the chip leaves the fingers on `release`. Frames 4-7 added later simply join the play motion.
const ROLE = { hold: 1, open: 2, fist: 3, release: 2 };
// hand sets: scenario → [role 0, role 1]
const SETS = { challenger: ['s1', 's2'], norway: ['s3', 's4'] };
// the hand photo sits on the table photo: translate, then scale (hand pixels → stage pixels)
const HAND_FIT = { x: 250, y: 170, k: 0.8 };
// stage area that has to stay on screen (the held card and the hand)
const ROI = { x: 330, y: 40, w: 1000, h: 860 };
const CORE = { x: 420, w: 660 };   // horizontal band that must stay visible on narrow screens
const CARD = { w: 236, h: 330, px: 0.84, py: 0.86 };   // pinch point inside the card (fractions)
const CHIP = { w: 170, h: 170, px: 0.91, py: 0.52 };
const LAY_PERSPECTIVE = 700;   // per-object perspective so laid cards foreshorten
const LAY_SCALE = 0.78;        // laid objects sit further from the lens than held ones
const SLOTS = { card0: [495, 592, -8], card1: [645, 604, 5], chip: [570, 729, -8] };   // stage x, y, rotation
const LED_COLOR = { score: 'red', round: 'green', target: 'blue', common: 'white' };

// thumb of every frame in hand-photo pixels: tip x, y, base x, y, width.
// The card goes behind the hand; this part of the thumb is drawn again on top of it.
const THUMB = {
  s1: { 1: [762, 362, 962, 469, 62], 2: [806, 296, 887, 484, 69], 3: [787, 196, 812, 396, 62] },
  s2: { 1: [591, 275, 780, 381, 88], 2: [704, 166, 772, 429, 88], 3: [744, 104, 762, 366, 94] },
  s3: { 1: [766, 256, 935, 381, 94], 2: [777, 204, 859, 485, 94], 3: [879, 94, 891, 381, 94] },
  s4: { 1: [760, 387, 904, 494, 75], 2: [869, 306, 906, 544, 75], 3: [785, 175, 797, 412, 69] }
};
// how the held object sits per frame: rotation, perspective tilt, grip point along the thumb (0 tip → 1 base)
const POSE = {
  1: { rot: -18, ry: -20, rx: 8, t: 0.34 },
  2: { rot: -6, ry: -12, rx: 5, t: 0.3 },
  3: { rot: 4, ry: -4, rx: 2, t: 0.22 }
};
const POSE_DEFAULT = { rot: -6, ry: -10, rx: 4, t: 0.3 };

const wait = ms => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);
const pickOne = list => list[Math.floor(Math.random() * list.length)];
const nextOf = (list, v) => list.length ? list[(list.indexOf(v) + 1) % list.length] : v;
const reduced = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

const preloaded = new Map();
function preload(urls){
  urls.forEach(u => {
    if (preloaded.has(u)) return;
    const im = new Image(); im.decoding = 'async'; im.src = u; preloaded.set(u, im);
  });
}

function setFor(scen, role){
  const want = (SETS[scen] || SETS.challenger)[role === 1 ? 1 : 0];
  return FRAMES[want] ? want : Object.keys(FRAMES)[0];
}

// nearest frame of the set that has thumb data (frames added later borrow their neighbour's)
function thumbOf(set, k){
  const T = THUMB[set] || THUMB.s1;
  if (T[k]) return T[k];
  const near = Object.keys(T).map(Number).sort((a, b) => Math.abs(a - k) - Math.abs(b - k))[0];
  return T[near];
}
const poseOf = k => POSE[k] || POSE_DEFAULT;

function gripOf(set, k, kind){
  const [tx, ty, bx, by] = thumbOf(set, k);
  const t = kind === 'chip' ? 0.19 : poseOf(k).t;
  return [tx + (bx - tx) * t, ty + (by - ty) * t];
}

// capsule around the thumb's last joint, as a CSS polygon in hand-photo pixels
function thumbClip(th){
  const [tx, ty, bx, by, w] = th;
  const len = Math.hypot(bx - tx, by - ty) || 1;
  const u = [(bx - tx) / len, (by - ty) / len], n = [-u[1], u[0]], r = w * 0.57;
  const c = [tx + u[0] * r * 0.55, ty + u[1] * r * 0.55];
  const pts = [];
  for (let a = 0; a <= 180; a += 20) {
    const ca = Math.cos(a * Math.PI / 180), sa = Math.sin(a * Math.PI / 180);
    pts.push([c[0] + r * (n[0] * ca - u[0] * sa), c[1] + r * (n[1] * ca - u[1] * sa)]);
  }
  pts.push([bx - n[0] * r, by - n[1] * r], [bx + n[0] * r, by + n[1] * r]);
  const angle = Math.atan2(u[0], -u[1]) * 180 / Math.PI;
  const center = (a, b) => ((a - 800) * u[0] + (b - 450) * u[1]).toFixed(1);
  const cap = (a, d) => `calc(50% + ${Number(center(...a)) + d}px)`;
  const feather = `linear-gradient(${angle}deg, transparent ${cap([tx, ty], -20)},
    #000 ${cap([tx, ty], 4)}, #000 ${cap([bx, by], -36)}, transparent ${cap([bx, by], 0)})`;
  return { clip: `polygon(${pts.map(p => `${p[0].toFixed(1)}px ${p[1].toFixed(1)}px`).join(',')})`, feather };
}

function ledHTML(n, kind){
  const ok = Number.isInteger(n) && n >= 0 && n <= 23;
  const digit = `<span class="led-text">${n}</span><img src="${ASSET}led/${LED_COLOR[kind]}/${n}.webp" alt="" aria-hidden="true" draggable="false">`;
  return `<span class="led led-${kind}">${ok ? digit : '<i></i>'}</span>`;
}
document.addEventListener('load', event => {
  const img = event.target;
  if (img instanceof HTMLImageElement && img.parentElement?.classList.contains('led') && img.naturalWidth) {
    img.parentElement.classList.add('has-glyph');
  }
}, true);

/* ===================================================================== rig */
function makeRig(root, setId){
  const set = FRAMES[setId] ? setId : Object.keys(FRAMES)[0];   // unknown id → first available set
  root.innerHTML = `<div class="pv-cam"><div class="pv-jit"><div class="pv-stage">
      <img class="pv-table" src="${ASSET}table.webp" alt="" draggable="false">
      <div class="pv-drops"></div>
      <div class="pv-hand"><img class="pv-h" alt="" draggable="false"><div class="pv-held"></div><img class="pv-thumb" alt="" draggable="false"></div>
    </div></div></div>`;
  const q = s => root.querySelector(s);
  const stage = q('.pv-stage'), jit = q('.pv-jit'), hand = q('.pv-hand'), held = q('.pv-held'), drops = q('.pv-drops');
  const himg = q('.pv-h'), timg = q('.pv-thumb');
  const frames = FRAMES[set].slice();
  const src = k => `${ASSET}hand/${set}_f${k}.webp`;
  preload(frames.map(src));
  hand.style.transform = `translate(${HAND_FIT.x}px,${HAND_FIT.y}px) scale(${HAND_FIT.k})`;
  let frame = null;

  function objStyle(it, k){
    const S = it.kind === 'card' ? CARD : CHIP, p = poseOf(k), [gx, gy] = gripOf(set, k, it.kind);
    const left = gx - S.px * S.w + (it.dx || 0), top = gy - S.py * S.h + (it.dy || 0);
    const fan = it.fan ? ' translate(-34px,-14px) rotate(-14deg)' : '';
    return `left:${left}px;top:${top}px;width:${S.w}px;height:${S.h}px;transform-origin:${S.px * S.w}px ${S.py * S.h}px;` +
           `transform:rotate(${p.rot + (it.spin || 0)}deg) rotateY(${p.ry}deg) rotateX(${p.rx}deg)${fan};` +
           `background-image:url(${ASSET}${it.kind}/${it.n}.webp)`;
  }
  // k: hand frame, items: [{kind:'card'|'chip', n, fan, blur, dx, dy, spin}]
  function show(k, items){
    const f = frames.includes(k) ? k : frames[0];
    if (f !== frame) {
      frame = f;
      himg.src = timg.src = src(f);
      const mask = thumbClip(thumbOf(set, f));
      timg.style.clipPath = mask.clip;
      timg.style.maskImage = mask.feather;
    }
    held.innerHTML = (items || []).map(it => `<div class="pv-obj pv-obj-${it.kind}${it.blur ? ' blur' : ''}" style="${objStyle(it, f)}"></div>`).join('');
  }
  function jitter(amount){
    if (reduced()) return;
    const a = amount == null ? 1 : amount;
    jit.style.transform = `translate(${rand(-5, 5) * a}px,${rand(-4, 4) * a}px) rotate(${rand(-0.5, 0.5) * a}deg)`;
  }
  const toStage = (x, y) => [HAND_FIT.x + x * HAND_FIT.k, HAND_FIT.y + y * HAND_FIT.k];
  function layHTML(kind, n, x, y, rot, tilt, scale, settled){
    const S = kind === 'card' ? CARD : CHIP, w = S.w * HAND_FIT.k * scale, h = S.h * HAND_FIT.k * scale;
    const shadow = settled ? `<span class="pv-contact" style="width:${w * 0.95}px;height:${h * 0.42}px"></span>` : '';
    return `<div class="pv-place" data-lay="${kind}${n}" style="left:${x}px;top:${y}px">${shadow}` +
           `<div class="pv-lay pv-obj-${kind} ${settled ? 'settled' : 'blur'}" style="left:${-w / 2}px;top:${-h / 2}px;width:${w}px;height:${h}px;` +
           `transform:perspective(${LAY_PERSPECTIVE}px) rotateX(${tilt}deg) rotate(${rot}deg);background-image:url(${ASSET}${kind}/${n}.webp)"></div></div>`;
  }
  // Move from the middle of the held piece, rather than from the pinch point.
  async function fly(kind, n, slot, releaseFrame = frame || frames[0]){
    const S = kind === 'card' ? CARD : CHIP, p = poseOf(releaseFrame);
    const [gx, gy] = gripOf(set, releaseFrame, kind), rad = p.rot * Math.PI / 180;
    const dx = (0.5 - S.px) * S.w, dy = (0.5 - S.py) * S.h;
    const [sx, sy] = toStage(gx + dx * Math.cos(rad) - dy * Math.sin(rad),
      gy + dx * Math.sin(rad) + dy * Math.cos(rad));
    const [ex, ey, er] = SLOTS[slot];
    for (const t of [0.32, 0.74, 1]) {
      drops.querySelector(`[data-lay="${kind}${n}"]`)?.remove();
      const y = sy + (ey - sy) * t - Math.sin(t * Math.PI) * 22;
      drops.insertAdjacentHTML('beforeend', layHTML(kind, n, sx + (ex - sx) * t, y,
        p.rot + (er - p.rot) * t, p.rx + (57 - p.rx) * t, 1 + (LAY_SCALE - 1) * t, t === 1));
      if (t < 1) await wait(STEP * 0.8);
    }
  }
  function lay(kind, n, slot){
    const [x, y, r] = SLOTS[slot];
    drops.insertAdjacentHTML('beforeend', layHTML(kind, n, x, y, r, 57, LAY_SCALE, true));
  }
  function clearDrops(){ drops.innerHTML = ''; }
  function kick(){ root.classList.remove('pv-kick'); void root.offsetWidth; root.classList.add('pv-kick'); }
  // scale the stage so the region of interest fits under `top` px of HUD, bottom-aligned
  function fit(top){
    const r = root.getBoundingClientRect();
    const availH = Math.max(120, r.height - (top || 0));
    const widthBound = r.width / ROI.w < availH / ROI.h;
    // portrait: zoom in and crop the sides, but never past the CORE strip (laid cards → fingers)
    const s = widthBound ? Math.min(availH / ROI.h, r.width / CORE.w) : availH / ROI.h;
    const box = widthBound ? CORE : ROI;
    const tx = r.width / 2 - (box.x + box.w / 2) * s;
    const ty = r.height - STAGE_H * s;
    stage.style.transform = `translate(${tx}px,${ty}px) scale(${s})`;
  }
  return { show, jitter, fly, lay, clearDrops, kick, fit, frames, get frame(){ return frame; } };
}

/* ===================================================================== chooser
   opts: { set, used:[n], banned:[n], needChip, score:[mine, opp], round, caption (fades out),
           sfx(name, {gain, dur}), buzz(ms), onDone(pair, chip|null), onMenu() } */
function pick(o){
  const sfx = o.sfx || (() => {}), buzz = o.buzz || (() => {});
  const used = new Set(o.used || []), banned = new Set(o.banned || []);
  const root = document.createElement('div');
  root.className = 'pov';
  root.innerHTML = `
    <div class="pv-scene" aria-label="손을 누르면 다음"></div>
    <div class="pv-fade"></div>
    <div class="pv-hud">
      <div class="pv-device"><img src="${ASSET}device.webp" alt="" draggable="false">
        <div class="pv-screen">
          <div class="pv-g"><div class="pv-leds" data-led="score"></div><i class="c-score">점수</i></div>
          <div class="pv-g"><div class="pv-leds" data-led="round"></div><i class="c-round">판</i></div>
          <div class="pv-g"><div class="pv-leds" data-led="target"></div><i class="c-target">목표</i></div>
        </div>
      </div>
      <div class="pv-strip pv-cards">${ALL_CARDS.map(n => `<button data-card="${n}" aria-label="카드 ${n}"><img src="${ASSET}card/${n}.webp" alt="" draggable="false"></button>`).join('')}</div>
      ${o.needChip ? `<div class="pv-strip pv-chips">${ALL_CHIPS.map(n => `<button data-chip="${n}" aria-label="칩 ${n}"><img src="${ASSET}chip/${n}.webp" alt="" draggable="false"></button>`).join('')}</div>` : ''}
    </div>
    <div class="pv-ctl">
      ${o.caption ? `<div class="pv-cap"></div>` : ''}
      <div class="pv-hint"></div>
      <div class="pv-btns"><button class="pv-undo" type="button">되돌리기</button><button class="pv-ok" type="button"></button></div>
    </div>
    <button class="pv-menu" type="button" aria-label="메뉴"><i></i><i></i><i></i></button>`;
  document.body.appendChild(root);
  const q = s => root.querySelector(s);
  const rig = makeRig(q('.pv-scene'), o.set);
  if (o.caption) q('.pv-cap').textContent = o.caption;

  let two = [], phase = 'card', busy = false, alive = true;
  const freeCards = () => ALL_CARDS.filter(n => !used.has(n) && !two.includes(n));
  const freeChips = () => ALL_CHIPS.filter(n => !banned.has(n));
  let cur = freeCards()[0], chip = freeChips()[0];
  const total = () => two.length === 2 ? two[0] + two[1] : null;

  function heldItems(extra){
    const e = extra || {};
    if (phase === 'chip') return [{ kind: 'chip', n: e.n != null ? e.n : chip, blur: e.blur, dx: e.blur ? -26 : 0, dy: e.blur ? 18 : 0 }];
    if (phase !== 'card') return [];
    const front = { kind: 'card', n: e.n != null ? e.n : cur, blur: e.blur, dx: e.blur ? -30 : 0, dy: e.blur ? 22 : 0, spin: e.blur ? rand(-8, 8) : 0 };
    return two.length === 1 ? [{ kind: 'card', n: two[0], fan: true, blur: e.blurAll }, front] : [front];
  }

  function hud(){
    root.dataset.phase = phase;
    root.querySelectorAll('[data-card]').forEach(b => {
      const n = +b.dataset.card;
      b.disabled = used.has(n);
      b.classList.toggle('used', used.has(n));
      b.classList.toggle('picked', two.includes(n));
      b.classList.toggle('cur', phase === 'card' && n === cur);
    });
    root.querySelectorAll('[data-chip]').forEach(b => {
      const n = +b.dataset.chip;
      b.disabled = banned.has(n);
      b.classList.toggle('used', banned.has(n));
      b.classList.toggle('cur', (phase === 'chip' || phase === 'done') && n === chip);
    });
    const sc = o.score || [0, 0];
    q('[data-led="score"]').innerHTML = ledHTML(sc[0], 'score') + '<b>:</b>' + ledHTML(sc[1], 'score');
    q('[data-led="round"]').innerHTML = ledHTML(o.round, 'round');
    q('[data-led="target"]').innerHTML = ledHTML(total(), 'target');
    q('.pv-ok').textContent = phase === 'card' ? `이 카드 고르기 · ${two.length + 1}/2` : phase === 'chip' ? '이 칩 내기' : '카드 내기';
    q('.pv-hint').textContent = phase === 'card' ? '손을 누르면 다음 카드 · 위 카드를 눌러 바로 고르기'
                              : phase === 'chip' ? '손을 누르면 다음 칩 · 위 카드를 누르면 카드 다시 고르기'
                              : '위 카드를 누르면 다시 고를 수 있어요';
    q('.pv-undo').hidden = !(two.length || phase !== 'card');
  }

  async function run(fn){
    if (busy || !alive) return;
    busy = true;
    try { await fn(); } finally { busy = false; if (alive) hud(); }
  }
  const step = async (k, items, ms) => {
    if (!alive) return;
    rig.show(k, items); rig.jitter();
    await wait(ms == null ? STEP : ms);
  };

  // one quick blur between two holds (Space / tap)
  const swap = () => run(async () => {
    sfx('take', { gain: 0.55 }); buzz(6);
    await step(ROLE.open, heldItems({ blur: true }));
    await step(ROLE.hold, heldItems(), 0);
  });
  // a short shuffle inside the hand (number picked from the strip)
  const shuffle = () => run(async () => {
    sfx('shuffle', { gain: 0.7, dur: 0.55 }); buzz(8);
    const pool = phase === 'chip' ? freeChips() : freeCards().concat(phase === 'card' ? [cur] : []);
    await step(ROLE.open, heldItems({ blur: true, n: pickOne(pool) }));
    await step(ROLE.fist, heldItems({ blur: true, n: pickOne(pool) }));
    await step(ROLE.open, heldItems({ blur: true, n: pickOne(pool) }));
    await step(ROLE.hold, heldItems(), 0);
  });

  async function rollTarget(){
    sfx('count', { gain: 0.45, dur: 0.6 });
    const el = q('[data-led="target"]');
    for (let i = 0; i < 4; i++) { el.innerHTML = ledHTML(Math.floor(rand(1, 22)), 'target'); await wait(70); }
    el.innerHTML = ledHTML(total(), 'target');
  }

  async function confirmCard(){
    two.push(cur);
    buzz(15); sfx('take2', { gain: 0.8 });
    if (two.length === 1) {
      cur = freeCards()[0];
      await step(ROLE.open, heldItems({ blur: true, blurAll: true }));
      await step(ROLE.hold, heldItems(), 0);
      return;
    }
    phase = 'laying';
    await step(ROLE.open, [{ kind: 'card', n: two[0], fan: true, blur: true }, { kind: 'card', n: two[1], blur: true }]);
    rig.show(ROLE.fist, []);
    await Promise.all([rig.fly('card', two[0], 'card0', ROLE.open), rig.fly('card', two[1], 'card1', ROLE.open)]);
    await rollTarget();
    phase = o.needChip ? 'chip' : 'ready';
    if (o.needChip) await step(ROLE.open, heldItems({ blur: true }));
    await step(ROLE.hold, heldItems(), 0);
  }

  async function play(){
    const holding = phase === 'chip' ? heldItems() : [];
    phase = 'done'; hud();
    sfx('take2', { gain: 0.7 }); buzz(12);
    const from = Math.max(0, rig.frames.indexOf(ROLE.hold));
    let carried = holding;
    for (const k of rig.frames.slice(from)) {
      if (k === ROLE.release && carried.length) {
        rig.show(k, []); rig.jitter();
        await rig.fly('chip', chip, 'chip');
        carried = [];
        continue;
      }
      await step(k, carried, STEP * 1.4);
    }
    sfx('boom', { gain: 0.85 }); buzz([30, 40, 60]); rig.kick();
    await wait(reduced() ? 300 : 900);
    finish();
  }

  const confirm = () => run(async () => {
    if (phase === 'card') return confirmCard();
    if (phase === 'chip' || phase === 'ready') return play();
  });

  function finish(){
    if (!alive) return;
    const pair = [...two].sort((a, b) => a - b), c = o.needChip ? chip : null;
    destroy();
    o.onDone(pair, c);
  }

  // back to choosing cards from the chip / ready step: card n (or the last chosen) returns to the hand
  function reopenCards(n){
    rig.clearDrops();
    if (two.includes(n)) two = two.filter(x => x !== n);
    else two.pop();
    phase = 'card';
    cur = n;
    if (!freeCards().includes(cur)) cur = freeCards()[0];
  }

  const locked = () => busy || phase === 'done' || phase === 'laying';
  const next = () => {
    if (locked()) return;
    if (phase === 'card') { cur = nextOf(freeCards(), cur); swap(); }
    else if (phase === 'chip') { chip = nextOf(freeChips(), chip); swap(); }
  };
  const tapCard = n => {
    if (locked() || used.has(n)) return;
    if (phase !== 'card') { reopenCards(n); return shuffle(); }
    if (two.includes(n)) two = two.filter(x => x !== n);
    if (n === cur) return swap();
    cur = n; shuffle();
  };
  const tapChip = n => {
    if (locked() || banned.has(n)) return;
    if (phase !== 'chip') return flashHint('카드 두 장을 먼저 골라요');
    if (n === chip) return swap();
    chip = n; shuffle();
  };
  const undo = () => {
    if (locked()) return;
    if (phase !== 'card') reopenCards(two[two.length - 1]);
    else if (two.length) cur = two.pop();
    else return;
    shuffle();
  };
  let hintT = null;
  function flashHint(msg){
    const h = q('.pv-hint');
    h.textContent = msg; h.classList.add('warn');
    clearTimeout(hintT);
    hintT = setTimeout(() => { h.classList.remove('warn'); if (alive) hud(); }, 1400);
  }

  const onKey = e => {
    if (document.getElementById('modal')) return;
    if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); next(); }
    else if (e.key === 'Enter') { e.preventDefault(); confirm(); }
    else if (e.key === 'Backspace') { e.preventDefault(); undo(); }
    else if (/^[0-9]$/.test(e.key)) { const n = +e.key; if (phase === 'chip' && n <= 5) tapChip(n); else tapCard(n); }
  };
  const onResize = () => rig.fit(q('.pv-hud').getBoundingClientRect().bottom * 0.62);

  q('.pv-scene').addEventListener('click', next);
  q('.pv-ok').addEventListener('click', confirm);
  q('.pv-undo').addEventListener('click', undo);
  q('.pv-menu').addEventListener('click', () => o.onMenu && o.onMenu());
  root.querySelectorAll('[data-card]').forEach(b => b.addEventListener('click', () => tapCard(+b.dataset.card)));
  root.querySelectorAll('[data-chip]').forEach(b => b.addEventListener('click', () => tapChip(+b.dataset.chip)));
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', onResize);

  function destroy(){
    if (!alive) return;
    alive = false;
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', onResize);
    clearTimeout(hintT);
    root.remove();
  }

  hud();
  onResize();
  rig.show(ROLE.fist, []);
  run(async () => {                  // draw the first card into the hand
    await wait(140);
    sfx('take', { gain: 0.5 });
    await step(ROLE.open, heldItems({ blur: true }));
    await step(ROLE.hold, heldItems(), 0);
  });
  return { destroy };
}

function preloadAll(){
  const urls = [`${ASSET}table.webp`, `${ASSET}device.webp`];
  ALL_CARDS.forEach(n => urls.push(`${ASSET}card/${n}.webp`));
  ALL_CHIPS.forEach(n => urls.push(`${ASSET}chip/${n}.webp`));
  Object.keys(FRAMES).forEach(s => FRAMES[s].forEach(k => urls.push(`${ASSET}hand/${s}_f${k}.webp`)));
  preload(urls);
}

window.NEAR_POV = { pick, makeRig, setFor, ledHTML, preloadAll, ROLE, STEP, ASSET };
})();
