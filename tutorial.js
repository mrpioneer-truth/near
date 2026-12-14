/* NEAR · how-to-play, before every game.
   One sentence per page; the picture above it is stop motion made from the game's own props
   (cards, chips, the LED device, the real hand). Tap / Space / → = next, ← = back.

   window.NEAR_TUT.show({ sfx(name, opts), buzz(ms), onDone() })
*/
(() => {
'use strict';

const POV = () => window.NEAR_POV;
const STEP = 110;                      // stop-motion beat for props
const wait = ms => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);
const reduced = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const cardBg = n => `background-image:url(${POV().ASSET}card/${n}.webp)`;
const chipBg = n => `background-image:url(${POV().ASSET}chip/${n}.webp)`;
const ROW = n => 8 + n * (84 / 11);    // x% of card n in a single row of 12
const SMALL_CARD = 'clamp(26px,7.2vw,56px)';

/* Each page: text (one sentence; <b> blue, <em> red, <u> green) and an async scene(k) drawn with the kit k. */
const PAGES = [
  { text: '카드는 <b>0부터 11까지</b>, 모두 12장이에요.',
    async scene(k){
      for (let n = 0; n < 12; n++) {
        k.card(n, 13 + (n % 6) * 14.8, n < 6 ? 30 : 70, { rot: rand(-6, 6) });
        if (n % 2 === 0) k.sfx('take', { gain: 0.35 });
        await k.tick();
      }
    } },
  { text: '그중 <b>두 장</b>을 몰래 골라요.',
    async scene(k){
      const cs = Array.from({ length: 12 }, (_, n) => k.card(n, ROW(n), 55, { cw: SMALL_CARD }));
      await k.tick(3);
      for (const n of [4, 9]) { k.sfx('take2', { gain: 0.6 }); k.move(cs[n], { y: 36, cls: 'glow' }); await k.tick(2); }
      cs.forEach((c, n) => { if (n !== 4 && n !== 9) c.classList.add('dim'); });
    } },
  { text: '두 장을 더한 수가 나의 <b>목표 숫자</b>예요.',
    async scene(k){
      k.card(4, 14, 50); await k.tick();
      k.word('+', 25, 50); await k.tick();
      k.card(9, 36, 50); await k.tick();
      k.word('=', 48, 50); await k.tick();
      await k.roll(k.device(72, 50, 'target'), 13, 'target');
    } },
  { text: '그다음 <b>칩</b> 0~5 중 하나를 골라요.',
    async scene(k){
      const cs = [];
      for (let n = 0; n < 6; n++) { cs.push(k.chip(n, 14 + n * 14.4, 58)); k.sfx('take', { gain: 0.3 }); await k.tick(); }
      await k.tick(2);
      k.sfx('take2', { gain: 0.6 });
      k.move(cs[3], { y: 38, cls: 'glow' });
      cs.forEach((c, n) => { if (n !== 3) c.classList.add('dim'); });
    } },
  { text: '두 사람이 낸 칩을 더해 <b>두 배</b> 하면 공용 숫자가 돼요.',
    async scene(k){
      const a = k.chip(3, -10, 34), b = k.chip(4, 110, 34);
      k.word('나', 22, 13, 'small'); k.word('상대', 52, 13, 'small');
      for (const t of [0.35, 0.7, 1]) { k.move(a, { x: -10 + 32 * t }); k.move(b, { x: 110 - 58 * t }); await k.tick(); }
      k.sfx('take2', { gain: 0.5 });
      k.word('+', 37, 34); await k.tick(2);
      k.word('× 2', 70, 34); await k.tick(2);
      await k.roll(k.device(50, 74, 'common'), 14, 'common');
    } },
  { text: '공용 숫자에 <b>목표가 더 가까운 사람</b>이 이겨요.',
    async scene(k){
      const x = v => 10 + v * (80 / 21);
      k.add('bar', '', 50, 56, { style: 'width:80%' });
      const mine = k.add('mark', '', x(13), 56, { style: 'background:#0a84ff' });
      k.word('나 13', x(13), 72, 'small').style.color = '#6eb0ff';
      await k.tick(2);
      k.add('mark', '', x(18), 56, { style: 'background:#ff453a' });
      k.word('상대 18', x(18), 72, 'small').style.color = '#ff6a5f';
      await k.tick(2);
      k.sfx('count', { gain: 0.4, dur: 0.4 });
      k.add('mark', '', x(14), 56, { style: 'height:46px' });
      k.word('공용 14', x(14), 36, 'small').style.color = '#f5f5f7';
      await k.tick(4);
      k.sfx('boom', { gain: 0.5 }); k.kick();
      mine.style.boxShadow = '0 0 18px 4px #0a84ff';
      k.word('승리!', x(13) - 4, 18).style.color = '#6eb0ff';
    } },
  { text: '한 번 낸 카드는 <em>다시 쓸 수 없어요</em>.',
    async scene(k){
      const cs = Array.from({ length: 12 }, (_, n) => k.card(n, ROW(n), 50, { cw: SMALL_CARD }));
      await k.tick(4);
      for (const n of [4, 9]) { k.sfx('take', { gain: 0.4 }); cs[n].classList.add('dim'); await k.tick(2); }
    } },
  { text: '진 사람은 그 판에 낸 칩을 <em>잃어요</em>.',
    async scene(k){
      const cs = Array.from({ length: 6 }, (_, n) => k.chip(n, 14 + n * 14.4, 50));
      await k.tick(4);
      k.sfx('boom', { gain: 0.35 });
      cs[4].classList.add('x'); await k.tick(2);
      cs[4].classList.add('dim');
    } },
  { text: '다섯 판 중 <u>세 판</u>을 먼저 이기면 승리예요.',
    async scene(k){
      const d = k.device(50, 50, 'board'), L = POV().ledHTML;
      const show = async (r, a, b) => { d.set(`${L(a, 'score')}<b>:</b>${L(b, 'score')}`, L(r, 'round')); await k.tick(5); };
      await show(1, 0, 0);
      k.sfx('take', { gain: 0.4 }); await show(2, 1, 0);
      k.sfx('take', { gain: 0.4 }); await show(3, 1, 1);
      k.sfx('take', { gain: 0.4 }); await show(4, 2, 1);
      k.sfx('boom', { gain: 0.6 }); k.kick(); await show(4, 3, 1);
    } },
  { text: '손을 톡 누르면 <b>다음 카드</b>로 바뀌어요.',
    async scene(k){
      const rig = k.rig('s2'), R = POV().ROLE;
      let n = 3;
      for (let i = 0; i < 6; i++) {
        rig.show(R.hold, [{ kind: 'card', n }]); rig.jitter();
        const f = k.add('finger', '', 62, 64);
        await k.tick(5);
        f.remove();
        n += 1;
        k.sfx('take', { gain: 0.5 });
        rig.show(R.open, [{ kind: 'card', n, blur: true, dx: -30, dy: 22 }]); rig.jitter();
        await k.tick();
      }
    } },
  { text: '위 숫자판에서 카드를 누르면 <b>바로</b> 그 카드를 잡아요.',
    async scene(k){
      const rig = k.rig('s2'), R = POV().ROLE;
      const strip = Array.from({ length: 12 }, (_, n) => k.card(n, 12 + n * (76 / 11), 11, { cw: 'clamp(18px,4.6vw,34px)' }));
      rig.show(R.hold, [{ kind: 'card', n: 2 }]);
      await k.tick(4);
      const f = k.add('finger', '', 12 + 7 * (76 / 11), 16);
      strip[7].classList.add('glow');
      await k.tick(3);
      f.remove();
      k.sfx('shuffle', { gain: 0.6, dur: 0.55 });
      for (const [fr, v] of [['open', 9], ['fist', 1], ['open', 5]]) {
        rig.show(R[fr], [{ kind: 'card', n: v, blur: true, dx: -30, dy: 22 }]); rig.jitter(); await k.tick();
      }
      rig.show(R.hold, [{ kind: 'card', n: 7 }]); rig.jitter();
    } },
  { text: '다 고르면 버튼을 눌러 <b>칩을 내요</b>.',
    async scene(k){
      const rig = k.rig('s2'), R = POV().ROLE;
      rig.show(R.hold, [{ kind: 'chip', n: 3 }]);
      await k.tick(6);
      k.sfx('take2', { gain: 0.6 });
      for (const f of rig.frames) {
        if (f === R.release) { rig.show(f, []); await rig.fly('chip', 3, 'chip'); continue; }
        rig.show(f, f < R.release ? [{ kind: 'chip', n: 3 }] : []); rig.jitter();
        await k.tick(1.4);
      }
      k.sfx('boom', { gain: 0.8 }); rig.kick();
    } }
];

// the drawing kit handed to a scene; every call stops once its page has been left
function makeKit(stage, live, sfx, buzz){
  const props = [];
  const boil = (el, amt) => {
    const r = +el.dataset.rot + rand(-1.4, 1.4) * amt;
    el.style.transform = `translate(-50%,-50%) translate(${rand(-1.5, 1.5) * amt}px,${rand(-1.5, 1.5) * amt}px) rotate(${r}deg) scale(${el.dataset.s})`;
  };
  const place = (el, x, y, rot, s) => {
    Object.assign(el.dataset, { x, y, rot: rot || 0, s: s || 1 });
    el.style.left = x + '%'; el.style.top = y + '%';
    boil(el, 0);
  };
  const add = (cls, html, x, y, opt) => {
    const o = opt || {};
    const el = document.createElement('div');
    el.className = 'tp ' + cls + (o.cls ? ' ' + o.cls : '');
    if (o.style) el.setAttribute('style', o.style);
    if (o.cw) el.style.setProperty('--cw', o.cw);
    el.innerHTML = html;
    stage.appendChild(el);
    place(el, x, y, o.rot, o.s);
    props.push(el);
    return el;
  };
  function device(x, y, kind){
    const L = POV().ledHTML;
    const el = add('dev', `<img src="${POV().ASSET}device.webp" alt=""><div class="pv-screen"></div>`, x, y);
    const scr = el.querySelector('.pv-screen');
    if (kind === 'board') {
      scr.style.gridTemplateColumns = '1.5fr 1fr';
      scr.innerHTML = '<div class="pv-g"><div class="pv-leds" data-a></div><i class="c-score">점수</i></div>' +
                      '<div class="pv-g"><div class="pv-leds" data-b></div><i class="c-round">판</i></div>';
      el.set = (a, b) => { scr.querySelector('[data-a]').innerHTML = a; scr.querySelector('[data-b]').innerHTML = b; };
    } else {
      const cap = kind === 'target' ? '<i class="c-target">목표</i>' : '<i style="color:#f5f5f7">공용 숫자</i>';
      scr.innerHTML = `<div class="pv-g"><div class="pv-leds" data-a>${L(null, kind)}</div>${cap}</div>`;
      el.set = a => { scr.querySelector('[data-a]').innerHTML = a; };
    }
    return el;
  }
  return {
    add,
    card: (n, x, y, opt) => add('card', '', x, y, Object.assign({ style: cardBg(n) }, opt)),
    chip: (n, x, y, opt) => add('chip', '', x, y, Object.assign({ style: chipBg(n) }, opt)),
    word: (t, x, y, cls) => add('word' + (cls ? ' ' + cls : ''), t, x, y),
    move(el, m){
      if (m.cls) el.classList.add(m.cls);
      const d = el.dataset;
      place(el, m.x == null ? +d.x : m.x, m.y == null ? +d.y : m.y, m.rot == null ? +d.rot : m.rot, m.s || +d.s);
    },
    device,
    async roll(dev, value, kind){
      sfx('count', { gain: 0.45, dur: 0.7 });
      for (let i = 0; i < 5 && live(); i++) { dev.set(POV().ledHTML(Math.floor(rand(0, 22)), kind)); await wait(80); }
      if (live()) dev.set(POV().ledHTML(value, kind));
    },
    rig(set){
      const box = document.createElement('div');
      box.style.cssText = 'position:absolute;inset:0';
      stage.appendChild(box);
      const r = POV().makeRig(box, set);
      r.fit(0);
      return r;
    },
    sfx: (n, opt) => { if (live()) sfx(n, opt); },
    kick(){
      buzz(30);
      if (!reduced()) stage.animate([{ transform: 'translate(-8px,10px)' }, { transform: 'translate(4px,-5px)' }, { transform: 'none' }], { duration: 420 });
    },
    // hold for n beats; props "boil" (tiny re-placement) on every beat, like stop motion
    async tick(n){
      const beats = Math.max(1, Math.round(n || 1)), ms = STEP * (n || 1) / beats;
      for (let i = 0; i < beats; i++) {
        if (!live()) throw new Error('page left');
        await wait(ms);
        if (!reduced()) props.forEach(el => boil(el, 1));
      }
      if (!live()) throw new Error('page left');
    }
  };
}

function show(o){
  const sfx = o.sfx || (() => {}), buzz = o.buzz || (() => {});
  const root = document.createElement('div');
  root.className = 'tut';
  root.innerHTML = `
    <div class="tut-stage"></div>
    <div class="tut-top"><div class="tut-dots">${PAGES.map(() => '<i></i>').join('')}</div><button class="tut-skip" type="button">건너뛰기</button></div>
    <div class="tut-text"></div>
    <div class="tut-tap">화면을 누르거나 스페이스바를 눌러도 넘어가요</div>
    <div class="tut-nav"><button class="tut-prev" type="button">이전</button><button class="tut-next" type="button"></button></div>`;
  document.body.appendChild(root);
  const q = s => root.querySelector(s);
  const stage = q('.tut-stage');
  let page = 0, token = 0, alive = true;
  POV().preloadAll();

  async function go(i){
    page = Math.max(0, Math.min(PAGES.length - 1, i));
    const my = ++token;
    stage.innerHTML = '';
    q('.tut-text').innerHTML = PAGES[page].text;
    q('.tut-dots').querySelectorAll('i').forEach((d, n) => d.classList.toggle('on', n === page));
    q('.tut-prev').disabled = page === 0;
    q('.tut-next').textContent = page === PAGES.length - 1 ? '게임 시작' : '다음';
    const live = () => alive && my === token;
    try { await PAGES[page].scene(makeKit(stage, live, sfx, buzz)); }
    catch (e) { if (live()) throw e; }        // leaving a page mid-scene is expected
  }
  const next = () => { buzz(6); if (page >= PAGES.length - 1) done(); else go(page + 1); };
  const prev = () => { if (page > 0) go(page - 1); };
  const onKey = e => {
    if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); next(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
    else if (e.key === 'Escape') done();
  };
  function done(){
    if (!alive) return;
    alive = false; token++;
    document.removeEventListener('keydown', onKey);
    root.remove();
    o.onDone();
  }
  root.addEventListener('click', e => { if (!e.target.closest('button')) next(); });
  q('.tut-next').addEventListener('click', next);
  q('.tut-prev').addEventListener('click', prev);
  q('.tut-skip').addEventListener('click', done);
  document.addEventListener('keydown', onKey);
  go(0);
  return { close: done };
}

window.NEAR_TUT = { show, pages: PAGES.length };
})();
