import Phaser from 'phaser';
import { LEVELS, WORLDS, ALL_CARDS, type Level, type Card } from '../data/levels';
import { LevelSession } from '../core/session';
import { bus, EV } from '../core/events';
import { save, recordLevel, starCount, addCards, dueCards, answerCard, deckCharge, nextDueIn, persist } from '../core/state';
import { sfx, setMuted } from '../core/audio';
import { BoardScene, boardSize } from '../game/BoardScene';
import { fmt, partName, MODELS, isSource, type Dir, type Placed, type Reading } from '../sim/board';
import { partIcon } from './icons';
import { solutionSteps, explainWrong } from '../core/help';
import { drawScope } from './scope-view';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;

let game: Phaser.Game | null = null;
let scene: BoardScene | null = null;
let session: LevelSession | null = null;
let screen: 'map' | 'level' = 'map';
let modalOpen = false;
let draggingKnob = false;
let lastLive = 0;

/* ---------------- utils ---------------- */

function shuffleOptions(options: string[], answer: number) {
  const idx = options.map((_, k) => k);
  for (let k = idx.length - 1; k > 0; k--) {
    const j = Math.floor(Math.random() * (k + 1));
    [idx[k], idx[j]] = [idx[j], idx[k]];
  }
  return { order: idx, correctPos: idx.indexOf(answer) };
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

function isUnlocked(level: Level) {
  const k = LEVELS.indexOf(level);
  return k === 0 || !!save.levels[LEVELS[k - 1].id]?.done;
}

function toast(text: string) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout((t as any)._h);
  (t as any)._h = setTimeout(() => t.classList.remove('show'), 2600);
}

function starsHtml(n: number, total = 3) {
  return Array.from({ length: total }, (_, k) => `<span class="star ${k < n ? 'on' : ''}">★</span>`).join('');
}

function humanTime(ms: number) {
  if (ms < 60e3) return 'under a minute';
  if (ms < 3600e3) return `${Math.ceil(ms / 60e3)} min`;
  if (ms < 86400e3) return `${Math.round(ms / 3600e3)} h`;
  return `${Math.round(ms / 86400e3)} days`;
}

/* ---------------- map ---------------- */

function renderMap() {
  const due = dueCards().length;
  const charge = deckCharge();
  const total = Object.keys(save.srs).length;
  const next = nextDueIn();
  const doneCount = LEVELS.filter((l) => save.levels[l.id]?.done).length;

  const worldsHtml = WORLDS.map((w) => {
    const levels = LEVELS.filter((l) => l.world === w.num);
    if (!levels.length) {
      return `<article class="world locked" style="--wc:${w.color}">
        <header><div class="wnum">W${w.num}</div><div><h3>${w.name}</h3><div class="wtag">${w.tag}</div></div><div class="lockpill">🔒 In development</div></header>
        <div class="syllabus">${w.topics.map((t) => `<span>${t}</span>`).join('')}</div>
      </article>`;
    }
    const stars = levels.reduce((s, l) => s + starCount(l.id), 0);
    return `<article class="world" style="--wc:${w.color}">
      <header><div class="wnum">W${w.num}</div><div><h3>${w.name}</h3><div class="wtag">${w.tag}</div></div>
      <div class="wprog">${stars}/${levels.length * 3} ★</div></header>
      <div class="path">${levels
        .map((l) => {
          const open = isUnlocked(l);
          const done = save.levels[l.id]?.done;
          return `<button class="node ${done ? 'done' : ''} ${open ? '' : 'locked'}" data-level="${l.id}" ${open ? '' : 'disabled'}>
            <span class="ncircle">${open ? l.num : '🔒'}</span>
            <span class="ntitle">${l.title}</span>
            <span class="nconcept">${l.concept}</span>
            <span class="nstars">${starsHtml(starCount(l.id))}</span>
          </button>`;
        })
        .join('')}</div>
    </article>`;
  }).join('');

  $('#screen-map').innerHTML = `
    <section class="hero">
      <div class="hero-text">
        <div class="eyebrow">// electronics, from zero to power stage</div>
        <h1>Learn electronics by <em>building</em> it.</h1>
        <p>Every board here runs a real circuit solver. Predict what happens, flip the power, and watch the physics prove you right, or let the smoke out.</p>
        <div class="hero-stats"><span><b>${doneCount}</b>/${LEVELS.length} levels</span><span><b>${total}</b> concepts learned</span></div>
      </div>
      <div class="charge-card ${due ? 'has-due' : ''}">
        <div class="cc-top">
          <div class="battery"><div class="battery-fill" style="width:${Math.round(charge * 100)}%"></div><span>${Math.round(charge * 100)}%</span></div>
          <div><div class="cc-title">Memory Charge</div>
          <div class="cc-sub">${total === 0 ? 'Finish a level to collect concept cards.' : due ? `${due} card${due > 1 ? 's' : ''} draining. Recharge them!` : `All charged. Next review in ${humanTime(next ?? 0)}.`}</div></div>
        </div>
        <button class="btn primary" id="btn-review" ${due ? '' : 'disabled'}>⚡ Recharge ${due ? `(${due})` : ''}</button>
        <div class="cc-note">Spaced repetition: cards you get right come back later (1 d → 3 d → 7 d → 21 d), so they move into long-term memory.</div>
      </div>
    </section>
    <section class="worlds">${worldsHtml}</section>
    <footer class="foot">Tip: tap a part on the board to measure it with the multimeter.</footer>`;
}

/* ---------------- level ---------------- */

function openLevel(level: Level) {
  session = new LevelSession(level);
  screen = 'level';
  $('#screen-map').classList.add('hidden');
  $('#screen-level').classList.remove('hidden');
  renderLevelStatic();
  renderScopeStatic();
  const { w, h } = boardSize(level.cols, level.rows);
  const wrap = $('#board');
  wrap.style.aspectRatio = `${w} / ${h}`;
  wrap.style.setProperty('--board-ar', `${w / h}`);
  ensureGame(w, h);
  if (game && scene) {
    game.scale.setGameSize(w, h);
    scene.loadSession(session);
    requestAnimationFrame(() => game!.scale.refresh());
  }
  renderPanel();
  window.scrollTo({ top: 0 });
}

function ensureGame(w: number, h: number) {
  if (game) return;
  scene = new BoardScene();
  scene.session = session;
  (window as any).__scene = scene;
  game = new Phaser.Game({
    type: Phaser.WEBGL,
    parent: 'board',
    width: w,
    height: h,
    transparent: true,
    antialias: true,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [scene],
    banner: false,
  } as Phaser.Types.Core.GameConfig);
}

function backToMap() {
  screen = 'map';
  session = null;
  $('#screen-level').classList.add('hidden');
  $('#screen-map').classList.remove('hidden');
  renderMap();
}

function renderLevelStatic() {
  const l = session!.level;
  const world = WORLDS.find((w) => w.num === l.world)!;
  $('#level-head').innerHTML = `
    <button class="btn ghost" id="btn-back">← Map</button>
    <div class="lh-title"><span class="lh-tag" style="color:${world.color}">W${l.world}·${l.num} ${l.concept}</span><h2>${l.title}</h2></div>
    <div class="lh-stars">${starsHtml(starCount(l.id))}</div>`;
  $('#mission').innerHTML = `<p>${l.intro}</p><div class="law"><span>LAW</span>${l.law}</div>`;
}

function renderPanel() {
  const s = session;
  if (!s) return;
  const l = s.level;

  renderGoals();

  // tray
  const tray = l.tray
    .map((t, k) => {
      const left = s.tray[k];
      const name = partName({ type: t.type, value: t.value, watt: t.watt, color: t.color });
      return `<button class="tray-item ${s.selectedTray === k ? 'sel' : ''}" data-tray="${k}" ${left ? '' : 'disabled'} title="${esc(name)}">
        ${partIcon(t.type, t)}<span class="ti-name">${esc(name)}</span><span class="ti-count">×${left}</span></button>`;
    })
    .join('');
  $('#tray').innerHTML = l.tray.length
    ? `<h3>Parts tray <span class="muted">${s.selectedTray !== null ? 'tap a glowing slot on the board' : 'pick a part, then tap a slot'}</span></h3><div class="tray-grid">${tray}</div>`
    : l.repair
      ? `<h3>Spare parts</h3><div class="spares">🧰 Replacements left: <b>${s.replacementsLeft}</b></div>`
      : `<h3>Parts tray</h3><div class="muted small">Nothing to add on this board. Select a part to measure it and change its part number.</div>`;

  // inspector / multimeter
  const p = s.getPart(s.selectedPart);
  let insp = '';
  if (s.message) insp += `<div class="msg ${s.message.kind}">${esc(s.message.text)}</div>`;
  if (p) {
    if (draggingKnob) return; // keep the slider alive while it is dragged; the meter updates live
    const actions: string[] = [];
    if (p.type === 'switch') actions.push(`<button class="btn" data-act="toggle">${p.closed ? 'Switch OFF' : 'Switch ON'}</button>`);
    if (p.type === 'gpio' && !p.burned) actions.push(`<button class="btn" data-act="toggle">${p.high ? 'Set LOW (0 V)' : 'Set HIGH (3.3 V)'}</button>`);
    if (!p.fixed && ['led', 'battery', 'diode', 'zener', 'capacitor'].includes(p.type)) actions.push(`<button class="btn" data-act="flip">⇄ Flip polarity</button>`);
    if (!p.fixed) actions.push(`<button class="btn ghost" data-act="remove">✕ Remove</button>`);
    if (p.fixed && l.repair) actions.push(`<button class="btn warn" data-act="replace" ${s.replacementsLeft ? '' : 'disabled'}>🔧 Replace part</button>`);
    let extra = '';
    const desc = p.model ? MODELS[p.model]?.desc : '';
    if (p.models?.length) {
      extra += `<label class="field">Part number <select id="model-sel">${p.models
        .map((m) => `<option value="${m}" ${m === p.model ? 'selected' : ''}>${m}</option>`)
        .join('')}</select></label>`;
    }
    if (desc) extra += `<div class="desc">📄 ${esc(desc)}</div>`;
    if (p.type === 'ldr' || p.type === 'pot') {
      const pct = Math.round((p.knob ?? 0.5) * 100);
      extra += `<label class="field knob">${p.type === 'ldr' ? '☀ Light on the sensor' : 'Wiper position'} <span id="knob-val">${pct}%</span>
        <input type="range" id="knob" min="0" max="100" value="${pct}"></label>`;
    }
    if (p.type === 'gpio') extra += `<div class="desc">Tip: tap the pin on the board to toggle it, like writing digitalWrite(pin, HIGH / LOW).</div>`;
    insp += `<div class="insp-head">${partIcon(p.type, p)}<div><b>${esc(partName(p))}</b>${p.fixed ? '<span class="muted"> · locked</span>' : ''}${p.burned ? '<span class="dead"> · BURNED OUT</span>' : ''}</div></div>
      <div id="meter-live">${meterHtml(p, s.view?.readings.get(p.id))}</div>${extra}<div class="insp-actions">${actions.join('')}</div>`;
  } else if (!s.message) {
    insp += `<div class="muted small">Tap a part on the board to select it${s.powered ? ' and measure it' : ''}.</div>`;
  }
  $('#inspector').innerHTML = `<h3>Multimeter</h3>${insp}`;

  // controls
  const pw = $('#btn-power');
  pw.classList.toggle('on', s.powered);
  // nudge: everything from the tray is placed but the board is still off
  pw.classList.toggle('nudge', !s.powered && s.tray.every((n) => n === 0));
  pw.innerHTML = s.powered ? '■ POWER OFF' : '⚡ POWER ON';
  renderReadout();
  renderScopeControls();
  renderSolutionButton();
}

function solutionOpen(s: LevelSession) {
  return s.stuckReady() || !!save.levels[s.level.id]?.done;
}

function renderSolutionButton() {
  const s = session;
  const b = document.getElementById('btn-solution') as HTMLButtonElement | null;
  if (!s || !b) return;
  const open = solutionOpen(s);
  b.classList.toggle('unlocked', open);
  if (open) {
    b.innerHTML = '🔓 Solution';
    b.title = 'See the answer and why it works';
  } else {
    const { tries, ms } = s.stuckProgress();
    b.innerHTML = `🔒 Solution`;
    b.title = `Unlocks after ${tries} more failed tr${tries === 1 ? 'y' : 'ies'} or in ${Math.ceil(ms / 60e3)} min. Try the hint first!`;
  }
}

function openSolution() {
  const s = session!;
  if (!solutionOpen(s)) {
    const { tries, ms } = s.stuckProgress();
    toast(`Keep trying! Unlocks after ${tries} more failed tr${tries === 1 ? 'y' : 'ies'} or in ${Math.ceil(ms / 60e3)} min.`);
    sfx.wrong();
    return;
  }
  const l = s.level;
  s.solutionShown = true;
  s.emit();
  const steps = solutionSteps(l);
  const wrong = explainWrong(l);
  const mine = s.powered ? s.goals.filter((g) => !g.ok).map((g) => g.text) : [];
  const m = modal(
    `<div class="eyebrow">SOLUTION · ${esc(l.title)}</div>
     <h2>Here is one way that works</h2>
     <p class="muted">The parts to add now glow on the board. Read the why: that is the part that sticks.</p>
     <ol class="sol-steps">${steps.map((t) => `<li>${t}</li>`).join('')}</ol>
     <div class="why"><h4>Why it works</h4><p>${l.explain}</p><div class="law"><span>LAW</span>${l.law}</div></div>
     ${
       wrong
         ? `<div class="why wrongwhy"><h4>Why the common mistake fails</h4><p><b>${esc(wrong.build)}:</b></p><ul>${wrong.fails
             .slice(0, 4)
             .map((t) => `<li>${esc(t)}</li>`)
             .join('')}</ul></div>`
         : ''
     }
     ${mine.length ? `<div class="why"><h4>What your board is missing right now</h4><ul>${mine.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
     <div class="why"><h4>Remember</h4><p>${esc(l.predict.why)}</p></div>
     <p class="muted small">Building it for you still completes the level, but without the clean-run star. Doing it yourself from the highlighted slots keeps it.</p>
     <div class="modal-actions">
       <button class="btn ghost" id="btn-sol-close">I'll build it myself</button>
       <button class="btn primary" id="btn-sol-build">⚡ Build it for me</button>
     </div>`,
    'result solution',
  );
  m.querySelector<HTMLButtonElement>('#btn-sol-close')!.onclick = () => closeModal();
  m.querySelector<HTMLButtonElement>('#btn-sol-build')!.onclick = () => {
    closeModal();
    s.applySolution();
    sfx.place();
  };
}

function sourceReading(s: LevelSession): Reading | undefined {
  if (!s.view) return;
  return [...s.view.readings.values()].find((r) => r.part.type === 'battery' || r.part.type === 'ac') ?? [...s.view.readings.values()].find((r) => isSource(r.part.type));
}

function renderReadout() {
  const s = session!;
  const src = sourceReading(s);
  let txt = 'Board unpowered';
  if (s.powered && s.view) {
    txt = src ? `${src.part.type === 'ac' ? 'AC source' : 'Supply'} delivers <b>${fmt(src.i, 'A')}</b>` : 'Powered';
    if (s.timeMode) txt += ` · t = <b>${fmt(s.mem.t, 's')}</b>`;
  }
  $('#readout').innerHTML = txt;
}

function renderGoals() {
  const s = session!;
  $('#goals').innerHTML = `<h3>Goals ${s.powered ? '<span class="live">● LIVE</span>' : '<span class="muted">power on to test</span>'}</h3>
    ${s.powered ? '' : `<div class="power-tip">The board is OFF. Nothing glows until you press <b>⚡ POWER ON</b> under the board.</div>`}
    <ul>${s.goals.map((g) => `<li class="${g.ok ? 'ok' : ''}"><i></i>${esc(g.text)}</li>`).join('')}</ul>`;
}

function meterHtml(p: Placed, r: Reading | undefined) {
  if (!r) return `<div class="meter off">Multimeter idle. Power on to measure.</div>`;
  const cells = [
    ['V across', fmt(Math.abs(r.v), 'V')],
    ['I through', fmt(Math.abs(r.i), 'A')],
    [session?.timeMode ? 'Power (avg)' : 'Power', fmt(session?.timeMode ? r.pAvg : r.p, 'W')],
  ];
  if (p.type === 'npn') cells.push(['Base current Ib', fmt(r.ctrl ?? 0, 'A')], ['Region', ['off', 'active', 'saturated'][r.mode ?? 0] ?? '?']);
  if (p.type === 'nmos') cells.push(['Gate Vgs', fmt(r.ctrl ?? 0, 'V')], ['Channel', p.burned ? 'shorted' : ['off', 'partly on', 'fully on'][r.mode ?? 0] ?? '?']);
  if (p.type === 'ldr') cells.push(['Resistance', fmt(Math.abs(r.i) > 1e-9 ? Math.abs(r.v / r.i) : 0, 'Ω')]);
  return `<div class="meter">${cells.map(([l, v]) => `<div><label>${l}</label><b>${v}</b></div>`).join('')}</div>`;
}

/* ---------------- oscilloscope ---------------- */

const SPEEDS = [0.25, 1, 4];

function renderScopeStatic() {
  const l = session!.level;
  const card = $('#scope');
  card.classList.toggle('hidden', !l.scope);
  if (!l.scope) return;
  card.innerHTML = `<div class="scope-head"><h3>Oscilloscope</h3><div class="speed" id="speed"></div></div>
    <canvas id="scope-cv"></canvas>
    <div class="scope-stats" id="scope-stats"></div>
    ${l.scope.note ? `<div class="muted small">${l.scope.note}</div>` : ''}`;
  renderScopeControls();
  renderScopeLive();
}

function renderScopeControls() {
  const s = session;
  const el = document.getElementById('speed');
  if (!s || !el || !s.level.time) return;
  el.innerHTML =
    `<span class="muted">time</span>` +
    SPEEDS.map((k) => `<button class="chip ${s.speedMul === k ? 'on' : ''}" data-speed="${k}">${k === 0.25 ? '¼×' : k + '×'}</button>`).join('');
}

function renderScopeLive() {
  const s = session;
  const cv = document.getElementById('scope-cv') as HTMLCanvasElement | null;
  if (!s || !cv || !s.level.scope) return;
  drawScope(cv, s.powered ? s.scope : null, s.level.scope.thresholds);
  const st = document.getElementById('scope-stats');
  if (!st || !s.scope) return;
  if (!s.powered || !s.scope.t.length) {
    st.innerHTML = '';
    return;
  }
  const span = Math.min(s.scope.window, Math.max(s.scope.span(), 1e-6));
  const frozen = s.scope.frozenAt !== null ? `<span class="trig">◉ TRIGGERED: trace frozen at the failure (t = ${fmt(s.scope.frozenAt, 's')})</span>` : '';
  st.innerHTML =
    frozen +
    s.scope.defs
      .map((d) => {
        const x = s.scope!.stats(d.label, span);
        const u = d.unit ?? 'V';
        const ref = Math.max(Math.abs(x.max), Math.abs(x.min));
        const z = (v: number) => fmt(Math.abs(v) < Math.max(1e-6, ref * 1e-3) ? 0 : v, u);
        return `<span><i style="background:${d.color}"></i><b>${d.label}</b> now ${z(x.now)} · max ${z(x.max)} · min ${z(x.min)} · avg ${z(x.avg)} · RMS ${z(x.rms)}</span>`;
      })
      .join('');
}

/** Per-frame updates while the time-domain sim runs (no full re-render). */
function onTick() {
  const s = session;
  if (!s || screen !== 'level') return;
  renderScopeLive();
  const now = performance.now();
  if (now - lastLive < 120) return;
  lastLive = now;
  renderGoals();
  renderReadout();
  const p = s.getPart(s.selectedPart);
  const m = document.getElementById('meter-live');
  if (p && m) m.innerHTML = meterHtml(p, s.view?.readings.get(p.id));
}

/* ---------------- modals ---------------- */

function modal(html: string, cls = '') {
  modalOpen = true;
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-back"><div class="modal ${cls}">${html}</div></div>`;
  root.classList.add('open');
  return root.querySelector('.modal') as HTMLElement;
}

function closeModal() {
  modalOpen = false;
  const root = $('#modal-root');
  root.classList.remove('open');
  root.innerHTML = '';
}

function askPrediction(onDone: () => void) {
  const s = session!;
  const pr = s.level.predict;
  const { order, correctPos } = shuffleOptions(pr.options, pr.answer);
  const m = modal(
    `<div class="eyebrow">PREDICT BEFORE YOU POWER ON</div>
     <h2>${esc(pr.q)}</h2>
     <p class="muted">Guessing first, then checking, is how this sticks. Commit to an answer.</p>
     <div class="options">${order.map((o, k) => `<button class="opt" data-k="${k}">${esc(pr.options[o])}</button>`).join('')}</div>`,
    'predict',
  );
  m.querySelectorAll<HTMLButtonElement>('.opt').forEach((b) =>
    b.addEventListener('click', () => {
      const k = Number(b.dataset.k);
      const correct = k === correctPos;
      s.prediction = { choice: order[k], correct };
      m.querySelectorAll<HTMLButtonElement>('.opt').forEach((x, j) => {
        x.disabled = true;
        if (j === correctPos) x.classList.add('right');
        else if (j === k) x.classList.add('wrong');
      });
      correct ? sfx.right() : sfx.wrong();
      const fb = document.createElement('div');
      fb.className = `feedback ${correct ? 'good' : 'bad'}`;
      fb.innerHTML = `<b>${correct ? 'Locked in, and correct!' : 'Not quite.'}</b> ${esc(pr.why)}<button class="btn primary" id="btn-go">⚡ Power on and see</button>`;
      m.appendChild(fb);
      fb.querySelector('#btn-go')!.addEventListener('click', () => {
        closeModal();
        onDone();
      });
    }),
  );
}

function showResult(s: LevelSession) {
  const l = s.level;
  const stars = s.stars();
  recordLevel(l.id, stars);
  addCards(l.cards.map((c) => c.id));
  const k = LEVELS.indexOf(l);
  const next = LEVELS[k + 1];
  const pr = l.predict;
  sfx.chime();
  modal(
    `<div class="eyebrow">CIRCUIT VERIFIED</div>
     <h2>${l.title} complete</h2>
     <div class="big-stars">${stars.map((on, j) => `<span class="star ${on ? 'on' : ''}" style="animation-delay:${j * 0.18}s">★</span>`).join('')}</div>
     <ul class="star-list">
       <li class="${stars[0] ? 'ok' : ''}">Goal met</li>
       <li class="${stars[1] ? 'ok' : ''}">Prediction right${s.prediction && !stars[1] ? `: answer was "${esc(pr.options[pr.answer])}"` : ''}</li>
       <li class="${stars[2] ? 'ok' : ''}">Clean run (no smoke, no shorts${l.repair ? ', no wasted spares' : ''}${s.solutionUsed ? ': solution was built for you' : ''})</li>
     </ul>
     <div class="why"><h4>Why it works</h4><p>${l.explain}</p><div class="law"><span>LAW</span>${l.law}</div></div>
     <div class="bench"><h4>🔬 Real Bench: ${l.bench.title}</h4><p>${l.bench.text}</p><div class="chips">${l.bench.parts.map((p) => `<span>${esc(p)}</span>`).join('')}</div></div>
     <div class="cards-added">+${l.cards.length} concept cards added to your Memory Charge deck</div>
     <div class="modal-actions">
       <button class="btn ghost" id="btn-res-map">Map</button>
       <button class="btn ghost" id="btn-res-stay">Keep experimenting</button>
       ${next && next.world === l.world ? `<button class="btn primary" id="btn-res-next">Next: ${next.title} →</button>` : `<button class="btn primary" id="btn-res-review">⚡ Recharge memory</button>`}
     </div>`,
    'result',
  );
  $('#btn-res-map').onclick = () => {
    closeModal();
    backToMap();
  };
  $('#btn-res-stay').onclick = () => {
    closeModal();
    renderLevelStatic();
  };
  const nb = document.getElementById('btn-res-next');
  if (nb) nb.onclick = () => {
    closeModal();
    openLevel(next);
  };
  const rb = document.getElementById('btn-res-review');
  if (rb) rb.onclick = () => {
    closeModal();
    backToMap();
    startReview();
  };
}

function startReview() {
  const ids = dueCards().slice(0, 10);
  if (!ids.length) return;
  const cards = ids.map((id) => ALL_CARDS.find((c) => c.id === id)!).filter(Boolean);
  let idx = 0;
  let right = 0;
  const show = () => {
    if (idx >= cards.length) {
      save.reviews++;
      persist();
      modal(
        `<div class="eyebrow">MEMORY CHARGE</div><h2>${right}/${cards.length} recalled</h2>
         <div class="battery big"><div class="battery-fill" style="width:${Math.round(deckCharge() * 100)}%"></div><span>${Math.round(deckCharge() * 100)}%</span></div>
         <p class="muted">Missed cards come back in 10 minutes. Recalled cards wait longer each time, which is spaced repetition doing its job.</p>
         <div class="modal-actions"><button class="btn primary" id="btn-rev-done">Back to map</button></div>`,
        'review',
      );
      $('#btn-rev-done').onclick = () => {
        closeModal();
        renderMap();
      };
      return;
    }
    const c: Card = cards[idx];
    const box = save.srs[c.id]?.box ?? 1;
    const { order, correctPos } = shuffleOptions(c.options, c.answer);
    const m = modal(
      `<div class="rev-top"><span class="eyebrow">MEMORY CHARGE · ${idx + 1}/${cards.length}</span><span class="boxes">${[1, 2, 3, 4, 5].map((b) => `<i class="${b <= box ? 'on' : ''}"></i>`).join('')}</span></div>
       <h2>${esc(c.q)}</h2>
       <div class="options">${order.map((o, k) => `<button class="opt" data-k="${k}">${esc(c.options[o])}</button>`).join('')}</div>
       <button class="btn ghost small" id="btn-rev-quit">Stop for now</button>`,
      'review',
    );
    $('#btn-rev-quit').onclick = () => {
      closeModal();
      renderMap();
    };
    m.querySelectorAll<HTMLButtonElement>('.opt').forEach((b) =>
      b.addEventListener('click', () => {
        const k = Number(b.dataset.k);
        const ok = k === correctPos;
        if (ok) right++;
        answerCard(c.id, ok);
        ok ? sfx.right() : sfx.wrong();
        m.querySelectorAll<HTMLButtonElement>('.opt').forEach((x, j) => {
          x.disabled = true;
          if (j === correctPos) x.classList.add('right');
          else if (j === k) x.classList.add('wrong');
        });
        const fb = document.createElement('div');
        fb.className = `feedback ${ok ? 'good' : 'bad'}`;
        fb.innerHTML = `<b>${ok ? `Charged ↑ box ${Math.min(5, box + 1)}` : 'Drained ↓ back to box 1'}</b> ${esc(c.why)}<button class="btn primary" id="btn-rev-next">${idx + 1 < cards.length ? 'Next card →' : 'Finish'}</button>`;
        m.appendChild(fb);
        fb.querySelector<HTMLButtonElement>('#btn-rev-next')!.onclick = () => {
          idx++;
          show();
        };
      }),
    );
  };
  show();
}

/* ---------------- wiring ---------------- */

function onPower() {
  const s = session;
  if (!s) return;
  if (!s.powered && !s.prediction) {
    askPrediction(() => {
      s.setPower(true);
      sfx.powerOn();
    });
    return;
  }
  s.setPower(!s.powered);
  s.powered ? sfx.powerOn() : sfx.powerOff();
}

export function initApp() {
  // static level DOM
  $('#screen-level').innerHTML = `
    <div class="level-head" id="level-head"></div>
    <div class="level-body">
      <div class="board-col">
        <div class="board-frame"><div id="board"></div></div>
        <div class="board-bar">
          <button class="btn power" id="btn-power">⚡ POWER ON</button>
          <div class="readout" id="readout"></div>
          <button class="btn ghost" id="btn-reset" title="Reset board">↺ Reset</button>
          <button class="btn ghost" id="btn-hint">💡 Hint</button>
          <button class="btn ghost" id="btn-solution">🔒 Solution</button>
        </div>
        <section id="scope" class="card scope hidden"></section>
        <div class="legend"><i></i><span>Moving dots = <b>conventional current</b> (+ → −), faster means more current. Real electrons drift the other way, and much more slowly.</span></div>
      </div>
      <aside class="panel">
        <section id="mission" class="card mission"></section>
        <section id="goals" class="card goals"></section>
        <section id="tray" class="card tray"></section>
        <section id="inspector" class="card inspector"></section>
      </aside>
    </div>`;

  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const lvl = t.closest<HTMLElement>('[data-level]');
    if (lvl) {
      const l = LEVELS.find((x) => x.id === lvl.dataset.level);
      if (l && isUnlocked(l)) {
        sfx.select();
        openLevel(l);
      }
      return;
    }
    if (t.closest('#btn-back')) return backToMap();
    if (t.closest('#btn-review')) return startReview();
    if (t.closest('#btn-power')) return onPower();
    if (t.closest('#btn-reset') && session) {
      session.reset();
      sfx.remove();
      return;
    }
    if (t.closest('#btn-solution') && session) return openSolution();
    if (t.closest('#btn-hint') && session) {
      session.hintUsed = true;
      session.flash(`Hint: ${session.level.hint}`, 'info');
      session.emit();
      return;
    }
    if (t.closest('#btn-mute')) {
      setMuted(!save.muted);
      $('#btn-mute').textContent = save.muted ? '🔇' : '🔊';
      return;
    }
    const sp = t.closest<HTMLElement>('[data-speed]');
    if (sp && session) {
      session.speedMul = Number(sp.dataset.speed);
      renderScopeControls();
      sfx.select();
      return;
    }
    const tray = t.closest<HTMLElement>('[data-tray]');
    if (tray && session) {
      session.selectTray(Number(tray.dataset.tray));
      sfx.select();
      return;
    }
    const act = t.closest<HTMLElement>('[data-act]');
    if (act && session && session.selectedPart) {
      const id = session.selectedPart;
      const a = act.dataset.act;
      if (a === 'remove') {
        session.remove(id);
        sfx.remove();
      }
      if (a === 'flip') {
        session.flip(id);
        sfx.toggle();
      }
      if (a === 'toggle') {
        session.toggle(id);
        sfx.toggle();
      }
      if (a === 'replace') {
        session.replace(id);
        sfx.place();
      }
    }
  });

  bus.on(EV.edgeTapped, (e: { x: number; y: number; dir: Dir }) => {
    if (!session || modalOpen) return;
    const r = session.tapEdge(e.x, e.y, e.dir);
    if (r === 'placed') sfx.place();
    else if (r === 'toggled') sfx.toggle();
    else if (r === 'selected') sfx.select();
    else if (r === 'blocked') sfx.wrong();
  });
  document.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'knob' && session?.selectedPart) {
      draggingKnob = true;
      session.setKnob(session.selectedPart, Number(t.value) / 100);
      const kv = document.getElementById('knob-val');
      if (kv) kv.textContent = `${t.value}%`;
      const p = session.getPart(session.selectedPart);
      const m = document.getElementById('meter-live');
      if (p && m) m.innerHTML = meterHtml(p, session.view?.readings.get(p.id));
      renderGoals();
    }
  });
  document.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (t.id === 'knob') {
      draggingKnob = false;
      renderPanel();
    }
    if (t.id === 'model-sel' && session?.selectedPart) {
      session.setModel(session.selectedPart, t.value);
      sfx.place();
    }
  });
  bus.on(EV.sessionChanged, () => renderPanel());
  bus.on(EV.tick, () => onTick());
  bus.on(EV.burned, () => sfx.zap());
  bus.on(EV.shorted, () => sfx.short());
  bus.on(EV.levelComplete, (s: LevelSession) => {
    toast('✓ Circuit works!');
    setTimeout(() => {
      if (session === s) showResult(s);
    }, 1400);
  });

  document.addEventListener('keydown', (e) => {
    if (screen !== 'level' || !session || modalOpen) return;
    if (e.key === 'Escape') session.selectTray(null);
    if ((e.key === 'Delete' || e.key === 'Backspace') && session.selectedPart) session.remove(session.selectedPart);
    if (e.key === 'f' && session.selectedPart) session.flip(session.selectedPart);
    if (e.key === ' ') {
      e.preventDefault();
      onPower();
    }
  });

  $('#btn-mute').textContent = save.muted ? '🔇' : '🔊';
  renderMap();
  // time-based unlock of the solution button
  setInterval(() => {
    if (screen === 'level') renderSolutionButton();
  }, 5000);

  // agent / QA hook
  (window as any).render_game_to_text = () =>
    JSON.stringify({
      screen,
      modal: modalOpen ? ($('#modal-root .modal')?.className ?? 'open') : null,
      level: session?.level.id ?? null,
      powered: session?.powered ?? false,
      completed: session?.completed ?? false,
      parts:
        session?.parts.map((p) => ({ id: p.id, type: p.type, x: p.x, y: p.y, dir: p.dir, flip: !!p.flip, burned: !!p.burned, closed: p.closed, high: p.high, model: p.model, knob: p.knob })) ?? [],
      t: session?.timeMode ? +session.mem.t.toFixed(4) : null,
      offCount: session?.offCount ?? 0,
      scope: session?.scope && session.scope.t.length ? session.scope.defs.map((d) => ({ label: d.label, ...session!.scope!.stats(d.label) })) : null,
      goals: session?.goals ?? [],
      tray: session?.tray ?? [],
      battery_mA: session?.view ? +(session.view.batteryCurrent * 1000).toFixed(3) : null,
      due: dueCards().length,
      progress: Object.keys(save.levels),
    });
  (window as any).__spark = { tap: (x: number, y: number, dir: Dir) => bus.emit(EV.edgeTapped, { x, y, dir }) };
}
