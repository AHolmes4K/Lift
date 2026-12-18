/* Lift for iPhone: a Home Screen web app. Plain script, no build step.
   Data lives on the phone (localStorage), weights are stored in lb and shown in the chosen unit. */
{
const KEY = 'liftweb.v1';
const LB_PER_KG = 2.20462262;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const DAY = 864e5;

// ─── State ───
const fresh = () => ({ v: 1, units: 'lb', bw: null, name: '', restSec: 120, weekGoal: 3, tips: true, workouts: [], templates: [], custom: [], active: null, rest: null, read: [], saved: [], wake: true, bwLog: [], missed: [], quizBest: 0 });
let S = fresh();
let storageOk = true;
try { const raw = localStorage.getItem(KEY); if (raw) S = Object.assign(fresh(), JSON.parse(raw)); } catch (e) { storageOk = false; }
let saveT = 0;
function save(now) {
  clearTimeout(saveT);
  const w = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); storageOk = true; } catch (e) { storageOk = false; } };
  now ? w() : (saveT = setTimeout(w, 250));
}
try { navigator.storage?.persist?.(); } catch (e) {}

// ─── Units & math ───
const kg = () => S.units === 'kg';
const unit = () => (kg() ? 'kg' : 'lb');
const toShow = lb => (lb == null ? null : kg() ? lb / LB_PER_KG : lb);
const fromShow = v => (v == null || v === '' || isNaN(v) ? null : kg() ? +v * LB_PER_KG : +v);
const num = v => { if (v == null) return ''; const r = Math.round(v * 10) / 10; return (Number.isInteger(r) ? r : r.toFixed(1)).toString(); };
const wt = lb => num(kg() ? Math.round(toShow(lb) * 2) / 2 : toShow(lb));
const whole = lb => Math.round(toShow(lb)).toLocaleString();
function e1rm(w, r, rpe) {
  if (!w || !r || w <= 0 || r <= 0) return null;
  const eff = r + (rpe ? Math.min(4, Math.max(0, 10 - rpe)) : 0);
  return eff <= 1 ? w : w * (1 + eff / 30);
}
const clock = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const dur = ms => { const m = Math.round(ms / 60000); return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + 'm'; };
const dateStr = t => { const d = new Date(t); return d.toLocaleDateString(undefined, d.getFullYear() === new Date().getFullYear() ? { weekday: 'short', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' }); };
const monthStr = t => new Date(t).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
function weekStart(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); }

// ─── Catalog ───
let CAT = new Map(), CAT_LIST = [], STUDY = null;
const exName = id => (CAT.get(id)?.n ?? S.custom.find(c => c.id === id)?.n ?? 'Exercise');
const ex = id => CAT.get(id) ?? S.custom.find(c => c.id === id) ?? { id, n: 'Exercise', q: '', p: [] };
const isBarbell = id => ex(id).q === 'barbell';
const isBW = id => ex(id).q === 'body only';
async function loadData() {
  const [c, s] = await Promise.all([fetch('exercises.json').then(r => r.json()), fetch('study.json').then(r => r.json())]);
  CAT_LIST = c; CAT = new Map(c.map(e => [e.id, e])); STUDY = s;
}
const POPULAR = ['Barbell_Squat', 'Barbell_Bench_Press_-_Medium_Grip', 'Barbell_Deadlift', 'Standing_Military_Press', 'Bent_Over_Barbell_Row', 'Romanian_Deadlift', 'Pullups', 'Dumbbell_Bench_Press', 'Incline_Dumbbell_Press', 'Lat_Pulldown', 'Leg_Press', 'Seated_Cable_Rows', 'Dumbbell_Shoulder_Press', 'Side_Lateral_Raise', 'Barbell_Hip_Thrust', 'Dumbbell_Lunges', 'Lying_Leg_Curls', 'Leg_Extensions', 'Dumbbell_Bicep_Curl', 'Triceps_Pushdown', 'Standing_Calf_Raises', 'Cable_Crossover', 'Goblet_Squat', 'Face_Pull'];

// ─── History queries ───
const done = () => S.workouts.filter(w => w.end).sort((a, b) => b.start - a.start);
function workingSets(w, eid) { return (w.ex.find(e => e.eid === eid)?.sets ?? []).filter(s => s.done && s.t !== 'W' && s.r > 0); }
function lastTime(eid, beforeId) { for (const w of done()) if (w.id !== beforeId) { const s = workingSets(w, eid); if (s.length) return { w, s }; } return null; }
function bestE1(eid, exceptId) {
  let b = 0;
  for (const w of S.workouts) if (w.end && w.id !== exceptId) for (const s of workingSets(w, eid)) b = Math.max(b, e1rm(s.w, s.r, s.rpe) ?? 0);
  return b;
}
function sessionsFor(eid) {
  return done().filter(w => workingSets(w, eid).length).map(w => {
    const s = workingSets(w, eid);
    return { w, sets: s, e1: Math.max(...s.map(x => e1rm(x.w, x.r, x.rpe) ?? 0)), top: Math.max(...s.map(x => x.w ?? 0)) };
  });
}
function volume(w) { let v = 0; for (const e of w.ex) for (const s of e.sets) if (s.done && s.t !== 'W' && s.w > 0 && s.r > 0) v += s.w * s.r; return v; }
function setsDone(w) { return w.ex.reduce((n, e) => n + e.sets.filter(s => s.done && s.t !== 'W').length, 0); }
function prsIn(w) {
  const out = [];
  for (const e of w.ex) {
    const prior = (() => { let b = 0; for (const o of S.workouts) if (o.end && o.start < w.start) for (const s of workingSets(o, e.eid)) b = Math.max(b, e1rm(s.w, s.r, s.rpe) ?? 0); return b; })();
    const mine = Math.max(0, ...workingSets(w, e.eid).map(s => e1rm(s.w, s.r, s.rpe) ?? 0));
    if (prior > 0 && mine > prior + 0.01) out.push({ eid: e.eid, e1: mine });
  }
  return out;
}

// ─── Coaching (1.1) ───
// Next target: every working set last time hit its reps → add a small jump; otherwise repeat the weight.
function suggest(eid, beforeId) {
  const lt = lastTime(eid, beforeId); if (!lt) return null;
  const top = lt.s.reduce((a, s) => (s.w ?? 0) > (a.w ?? 0) ? s : a, lt.s[0]);
  if (!top.w || top.w <= 0) return null;
  const allHit = lt.s.filter(s => s.w === top.w).every(s => s.r >= top.r);
  const lower = (ex(eid).p || []).some(m => ['quadriceps', 'hamstrings', 'glutes', 'lower back'].includes(m));
  const step = kg() ? (lower ? 5 : 2.5) * LB_PER_KG : (lower ? 10 : 5);
  const small = !isBarbell(eid) ? step / 2 : step;
  return allHit && (top.rpe == null || top.rpe <= 9) ? { w: top.w + small, r: top.r, why: 'Hit every rep last time' } : { w: top.w, r: top.r, why: 'Same weight, beat last time' };
}
// Strength levels: e1RM ÷ bodyweight on the common five-step tables (rough guide).
const LEVELS = ['Beginner', 'Novice', 'Intermediate', 'Advanced', 'Elite'];
const STD = { squat: [[.75, 1.25, 1.5, 2.25, 2.75], [.5, .75, 1.25, 1.5, 2]], bench: [[.5, .75, 1.25, 1.75, 2], [.25, .5, .75, 1, 1.5]], dead: [[1, 1.5, 2, 2.5, 3], [.5, 1, 1.25, 1.75, 2.5]], press: [[.35, .55, .8, 1.05, 1.35], [.2, .35, .5, .75, 1]], row: [[.5, .75, 1, 1.5, 1.75], [.25, .4, .65, .9, 1.2]] };
const STD_IDS = { Barbell_Squat: 'squat', 'Bench_Press_-_Powerlifting': 'bench', 'Barbell_Bench_Press_-_Medium_Grip': 'bench', Barbell_Deadlift: 'dead', Standing_Military_Press: 'press', Barbell_Shoulder_Press: 'press', Bent_Over_Barbell_Row: 'row' };
function level(eid, e1) {
  const k = STD_IDS[eid]; if (!k || !S.bw || !e1) return null;
  const cut = STD[k][S.women ? 1 : 0], ratio = e1 / S.bw;
  let i = -1; cut.forEach((c, j) => { if (ratio >= c - 1e-9) i = j; });
  const lo = i < 0 ? 0 : cut[i], nx = cut[i + 1];
  return { i, name: i < 0 ? 'Under Beginner' : LEVELS[i], ratio, next: nx ? { name: LEVELS[i + 1], lb: nx * S.bw, x: nx } : null, prog: nx ? Math.min(1, Math.max(0, (ratio - lo) / (nx - lo))) : 1 };
}
function levelHtml(eid, e1) {
  if (!STD_IDS[eid]) return '';
  const lv = level(eid, e1);
  if (!lv) return `<p class="cap" style="margin:10px 0 0">Add your bodyweight in Profile to see your strength level.</p>`;
  const gold = lv.i >= 3;
  return `<div style="margin-top:14px"><div class="row"><span class="cap grow">Level · ${lv.ratio.toFixed(2)}× bodyweight</span><button class="link" style="font-size:13px" data-act="toggle" data-k="women">${S.women ? "Women's" : "Men's"} table</button></div>
    <h2 style="color:${gold ? 'var(--gold)' : 'var(--ink)'}">${lv.name}</h2>
    <div class="row" style="gap:4px;margin:8px 0 6px">${LEVELS.map((_, j) => `<i style="flex:1;height:6px;border-radius:3px;background:linear-gradient(90deg,${gold ? 'var(--gold)' : 'var(--acc)'} ${j <= lv.i ? 100 : j === lv.i + 1 ? lv.prog * 100 : 0}%,var(--card2) 0)"></i>`).join('')}</div>
    <p class="cap" style="margin:0">${lv.next ? `${whole(lv.next.lb - e1)} ${unit()} more on your estimated max reaches ${lv.next.name} (${lv.next.x}× bodyweight).` : 'Top of the table.'} Rough guide from common bodyweight-ratio standards.</p></div>`;
}
// Working sets per primary muscle since Monday.
function muscleSets() {
  const wk = weekStart(Date.now()), m = {};
  for (const w of done()) if (w.start >= wk) for (const e of w.ex) for (const s of e.sets) if (s.done && s.t !== 'W') for (const p of ex(e.eid).p || []) m[p] = (m[p] || 0) + 1;
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}
// Muscles with 6+ working sets in the last 8 weeks but none in 10+ days (same rule as the Android app).
function quietMuscles() {
  const now = Date.now(), last = {}, count = {};
  for (const w of done()) if (w.start >= now - 56 * DAY) for (const e of w.ex) for (const st of e.sets) if (st.done && st.t !== 'W') for (const m of ex(e.eid).p || []) { count[m] = (count[m] || 0) + 1; last[m] = Math.max(last[m] || 0, w.start); }
  return Object.keys(last).filter(m => count[m] >= 6 && now - last[m] >= 10 * DAY).map(m => [m, Math.floor((now - last[m]) / DAY)]).sort((a, b) => b[1] - a[1]).slice(0, 3);
}
function logBw(lb) {
  const day = new Date().toLocaleDateString('en-CA');
  S.bwLog = S.bwLog.filter(x => x.d !== day); S.bwLog.push({ d: day, lb }); S.bwLog.sort((a, b) => a.d < b.d ? -1 : 1); S.bw = lb;
}

// ─── Icons ───
const P = {
  home: 'M4 10.5L12 4l8 6.5V20h-5v-6h-6v6H4z',
  hist: 'M12 7v5l3 2M12 3a9 9 0 1 1-9 9',
  dumb: 'M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11',
  book: 'M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5c2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13',
  user: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5',
  check: 'M5 12.5l4.5 4.5L19 7.5', x: 'M6.5 6.5l11 11M17.5 6.5l-11 11', plus: 'M12 5v14M5 12h14', chev: 'M9.5 5.5l6.5 6.5l-6.5 6.5', left: 'M15 4.5L7.5 12l7.5 7.5',
  mark: 'M6.5 4h11v16.5L12 16.5l-5.5 4z', more: 'M5 12h.01M12 12h.01M19 12h.01',
};
const ico = (k, sz = 22, w = 2) => `<svg viewBox="0 0 24 24" width="${sz}" height="${sz}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[k]}"/></svg>`;
const TOPIC_COLOR = { Growth: '#ff6b4a', Strength: '#5e8bff', Recovery: '#34c759', Fuel: '#ff9f0a', 'Body basics': '#bf5af2', Myths: '#38bdf8' };

// ─── Navigation ───
const TABS = [['today', 'Today', 'home'], ['history', 'History', 'hist'], ['exercises', 'Exercises', 'dumb'], ['study', 'Study', 'book'], ['profile', 'Profile', 'user']];
let tab = 'today', stack = [];
function go(t) { tab = t; stack = []; editId = null; render(); scrollTo(0, 0); }
function push(p) { stack.push({ p, y: scrollY }); render(); scrollTo(0, 0); }
function pop() { const s = stack.pop(); render(); scrollTo(0, s?.y ?? 0); }
function renderTabs() {
  $('#tabs').innerHTML = TABS.map(([id, label, i]) => `<button data-tab="${id}" class="${tab === id ? 'on' : ''}" aria-label="${label}">${ico(i, 24)}<span>${label}</span></button>`).join('');
}
function head(title, sub, backLabel) {
  return `<div class="top">${backLabel ? `<button class="back" data-act="back">${ico('left', 22, 2.4)}${esc(backLabel)}</button>` : ''}<h1>${esc(title)}</h1>${sub ? `<p class="sub" style="margin:4px 0 0">${sub}</p>` : ''}</div>`;
}

function render() {
  renderTabs();
  const top = stack[stack.length - 1]?.p;
  let html;
  if (!STUDY) html = head('Lift', 'Loading…');
  else if (top) html = PAGES[top.k](top);
  else html = VIEWS[tab]();
  $('#app').innerHTML = html;
  renderMini();
}

// ─── Today ───
const VIEWS = {};
VIEWS.today = () => {
  const ws = done();
  const wk = weekStart(Date.now());
  const thisWeek = ws.filter(w => w.start >= wk).length;
  const hour = new Date().getHours();
  const greet = (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening') + (S.name ? ', ' + esc(S.name) : '');
  const last = ws[0];
  const art = todaysRead();
  const prs = ws.slice(0, 8).flatMap(w => prsIn(w).map(p => ({ ...p, at: w.start }))).slice(0, 4);
  const standalone = window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const install = !standalone && !S.hideInstall && /iphone|ipad/i.test(navigator.userAgent) ? `<div class="pad" style="margin-bottom:12px"><div class="card row" style="align-items:flex-start"><div class="grow"><h3>Install Lift</h3><p class="sub" style="margin:2px 0 0">Tap Share, then <b>Add to Home Screen</b>. It opens full screen, works offline and keeps your data safer.</p></div><button aria-label="Dismiss" style="width:36px;height:36px;color:var(--ink3)" data-act="toggle" data-k="hideInstall">${ico('x', 18)}</button></div></div>` : '';
  // Weeks in a row that hit the weekly goal (this week counts once it's hit).
  let streak = 0;
  if (S.weekGoal) for (let k = 0; k < 520; k++) { const a = wk - k * 7 * DAY, n = ws.filter(w => w.start >= a && w.start < a + 7 * DAY).length; if (n >= S.weekGoal) streak++; else if (k > 0) break; }
  return head(greet, new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })) + install + `
  <div class="hero">
    <h2>${S.active ? 'Workout in progress' : ws.length ? 'Ready when you are' : 'Your first workout'}</h2>
    <p class="sub" style="margin:4px 0 14px">${S.active ? esc(S.active.name) + ' · ' + dur(Date.now() - S.active.start) : last ? 'Last: ' + esc(last.name) + ', ' + dateStr(last.start) : 'Start empty and add exercises as you go.'}</p>
    <button class="btn" style="background:#fff;color:var(--acc)" data-act="${S.active ? 'openWorkout' : 'startEmpty'}">${S.active ? 'Resume Workout' : 'Start Empty Workout'}</button>
  </div>
  ${S.templates.length ? `<p class="sec-t">Templates</p><div class="pad"><div class="card list" style="padding:2px 16px">${S.templates.map(t => `<button class="li" data-act="startTpl" data-id="${t.id}"><div class="grow"><h3>${esc(t.name)}</h3><div class="cap">${t.ex.map(e => esc(exName(e.eid))).slice(0, 4).join(', ')}${t.ex.length > 4 ? '…' : ''}</div></div><span class="link">Start</span></button>`).join('')}</div></div>` : ''}
  <p class="sec-t">This week</p>
  <div class="pad"><div class="card"><div class="row"><div class="grow"><div class="stat">${thisWeek}${S.weekGoal ? ' / ' + S.weekGoal : ''}</div><div class="cap">sessions${S.weekGoal ? ' toward your goal' : ''}</div></div>
  <div style="text-align:right"><div class="stat">${whole(ws.filter(w => w.start >= wk).reduce((a, w) => a + volume(w), 0))}</div><div class="cap">${unit()} moved</div></div></div>
  ${S.weekGoal ? `<div class="dots">${Array.from({ length: S.weekGoal }, (_, i) => `<i class="${i < thisWeek ? 'on' : ''}"></i>`).join('')}</div>` : ''}
  ${streak >= 2 ? `<p class="cap" style="margin:10px 0 0;color:var(--gold);font-weight:600">🔥 ${streak} weeks in a row at your goal</p>` : ''}
  ${(() => { const q = quietMuscles(); return q.length ? `<p class="cap" style="margin:8px 0 0">No direct work lately: ${q.map(([m, d]) => esc(m) + ' ' + d + ' days').join(', ')}.</p>` : ''; })()}</div></div>
  ${prs.length ? `<p class="sec-t">Recent PRs</p><div class="pad"><div class="card list" style="padding:2px 16px">${prs.map(p => `<button class="li" data-act="exercise" data-id="${esc(p.eid)}"><span style="color:var(--gold)">★</span><div class="grow"><h3>${esc(exName(p.eid))}</h3><div class="cap">${dateStr(p.at)}</div></div><b>${whole(p.e1)} ${unit()}</b></button>`).join('')}</div></div>` : ''}
  ${(() => { const ms = muscleSets(); if (!ms.length) return ''; const max = Math.max(...ms.map(x => x[1]), 10);
    return `<p class="sec-t">Sets this week</p><div class="pad"><div class="card">${ms.slice(0, 8).map(([m, n]) => `<div class="row" style="margin:5px 0"><span style="width:96px;font-size:15px;text-transform:capitalize">${esc(m)}</span><div class="grow" style="height:8px;border-radius:4px;background:var(--card2);overflow:hidden"><i style="display:block;height:100%;width:${n / max * 100}%;background:${n >= 10 ? 'var(--ok)' : 'var(--acc)'}"></i></div><b style="width:28px;text-align:right;font-size:15px">${n}</b></div>`).join('')}<p class="cap" style="margin:8px 0 0">Working sets per muscle since Monday. Green is 10+, a common weekly target (see Study › How many sets a week?).</p></div></div>`; })()}
  <p class="sec-t">Today's read</p><div class="pad">${featCard(art)}</div>`;
};

// ─── Workout engine ───
function newWorkout(name, ex) {
  S.active = { id: uid(), name, start: Date.now(), end: null, notes: '', ex: ex ?? [] };
  save(true); openSheet(); render();
}
function addExercise(eid) {
  const lt = lastTime(eid);
  const sg = suggest(eid), top = lt ? Math.max(...lt.s.map(x => x.w ?? 0)) : 0;
  const sets = lt ? lt.s.map(s => ({ w: sg && s.w === top ? sg.w : s.w, r: s.r, rpe: null, t: 'N', done: false })) : [{ w: null, r: null, rpe: null, t: 'N', done: false }];
  S.active.ex.push({ eid, sets });
  save(); renderSheet();
}
function tickSet(ei, si) {
  const e = S.active.ex[ei], s = e.sets[si];
  s.done = !s.done;
  if (s.done) {
    s.at = Date.now();
    if (s.t !== 'W' && s.w > 0 && s.r > 0) {
      const mine = e1rm(s.w, s.r, s.rpe), prior = bestE1(e.eid, S.active.id);
      const earlier = Math.max(0, ...e.sets.filter((x, i) => i !== si && x.done && x.t !== 'W').map(x => e1rm(x.w, x.r, x.rpe) ?? 0));
      if (prior > 0 && mine > prior + 0.01 && mine > earlier + 0.01) prBanner(exName(e.eid), mine);
    }
    startRest(S.restSec);
  }
  save(); renderSheet();
}
function finishWorkout() {
  const w = S.active;
  w.ex = w.ex.map(e => ({ ...e, sets: e.sets.filter(s => s.done) })).filter(e => e.sets.length);
  if (!w.ex.length) { modal(`<h2>Nothing logged yet</h2><p class="sub">Tick off at least one set, or discard the workout.</p><div style="display:grid;gap:8px;margin-top:14px"><button class="btn sec" data-act="closeModal">Keep Going</button><button class="btn" data-act="discard">Discard Workout</button></div>`); return; }
  w.end = Date.now();
  S.workouts.push(w); S.active = null; S.rest = null; save(true);
  closeSheet(); releaseWake();
  const prs = prsIn(w);
  modal(`<div style="text-align:center"><div style="font-size:44px">${prs.length ? '🏆' : '💪'}</div><h2>Workout done</h2><p class="sub">${esc(w.name)} · ${dur(w.end - w.start)}</p></div>
    <div class="row" style="justify-content:space-around;margin:16px 0"><div><div class="stat">${setsDone(w)}</div><div class="cap">sets</div></div><div><div class="stat">${whole(volume(w))}</div><div class="cap">${unit()} moved</div></div><div><div class="stat">${prs.length}</div><div class="cap">PRs</div></div></div>
    ${prs.map(p => `<p style="margin:4px 0">★ <b>${esc(exName(p.eid))}</b>: est. max ${whole(p.e1)} ${unit()}</p>`).join('')}
    <div style="display:grid;gap:8px;margin-top:14px"><button class="btn" data-act="closeModal">Done</button><button class="btn sec" data-act="saveTpl" data-id="${w.id}">Save as Template</button></div>`);
  render();
}

// ─── Workout sheet ───
const sheet = () => $('#sheet');
function openSheet() { renderSheet(); sheet().classList.add('open'); document.body.style.overflow = 'hidden'; requestWake(); if (S.rest) runRest(); }
function closeSheet() { sheet().classList.remove('open'); document.body.style.overflow = ''; $('#rest').style.display = 'none'; renderMini(); }
function renderSheet() {
  const w = S.active; if (!w) return;
  const kgU = unit();
  sheet().innerHTML = `<div class="top row" style="align-items:flex-start"><div class="grow">
      <button class="back" data-act="minimize">${ico('left', 22, 2.4)}Minimize</button>
      <input class="field" style="font-size:24px;font-weight:700;background:none;padding:0" id="wname" value="${esc(w.name)}" aria-label="Workout name">
      <p class="sub" style="margin:2px 0 0" id="elapsed">${dur(Date.now() - w.start)}</p></div>
      <button class="btn sm" style="margin-top:44px" data-act="finish">Finish</button></div>
    ${w.ex.map((e, ei) => {
      const lt = lastTime(e.eid, w.id), sg = suggest(e.eid, w.id);
      return `<div class="card exc"><div class="row" style="margin-bottom:6px"><button class="grow" style="text-align:left" data-act="exercise" data-id="${esc(e.eid)}"><h3 style="color:var(--acc)">${esc(exName(e.eid))}</h3></button>
        ${isBarbell(e.eid) ? `<button class="link" data-act="plates" data-ei="${ei}">Plates</button>` : ''}
        <button aria-label="Exercise options" style="width:40px;height:36px" data-act="exMenu" data-ei="${ei}">${ico('more', 24, 3)}</button></div>
        <div class="set hd"><span style="text-align:center">Set</span><span style="text-align:center">Last</span><span style="text-align:center">${isBW(e.eid) ? '+' + kgU : kgU}</span><span style="text-align:center">Reps</span><span></span></div>
        ${e.sets.map((s, si) => {
          const prev = lt?.s[si];
          const n = s.t === 'W' ? 'W' : e.sets.slice(0, si + 1).filter(x => x.t !== 'W').length;
          return `<div class="set ${s.done ? 'done' : ''}"><button class="n ${s.t === 'W' ? 'w' : ''}" data-act="setType" data-ei="${ei}" data-si="${si}" aria-label="Set type">${n}</button>
            <span class="prev">${prev ? wt(prev.w) + '×' + prev.r : '—'}</span>
            <input inputmode="decimal" data-f="w" data-ei="${ei}" data-si="${si}" value="${s.w == null ? '' : wt(s.w)}" placeholder="${prev ? wt(prev.w) : ''}" aria-label="Weight">
            <input inputmode="numeric" data-f="r" data-ei="${ei}" data-si="${si}" value="${s.r ?? ''}" placeholder="${prev?.r ?? ''}" aria-label="Reps">
            <button class="tick" data-act="tick" data-ei="${ei}" data-si="${si}" aria-label="${s.done ? 'Undo set' : 'Complete set'}">${ico('check', 20, 2.8)}</button></div>`;
        }).join('')}
        <div class="row" style="margin-top:8px"><button class="btn sec sm grow" data-act="addSet" data-ei="${ei}">${ico('plus', 18)}Add Set</button></div>
        ${sg ? `<p style="margin:8px 0 0;font-size:14px"><b style="color:var(--ok)">Try ${wt(sg.w)} × ${sg.r}</b> <span class="cap">· ${sg.why}</span></p>` : ''}
        ${lt ? `<p class="cap" style="margin:8px 0 0">Last time ${dateStr(lt.w.start)}: ${lt.s.map(x => wt(x.w) + '×' + x.r).join(', ')}</p>` : ''}
      </div>`;
    }).join('')}
    <div class="pad" style="display:grid;gap:10px"><button class="btn" data-act="pickExercise">${ico('plus', 20)}Add Exercise</button>
    <textarea class="field" id="wnotes" rows="2" placeholder="Notes: how it felt, sleep, anything worth remembering">${esc(w.notes)}</textarea>
    <button class="btn sec" data-act="askDiscard">Discard Workout</button>
    <p class="cap" style="text-align:center">Tap a set number to switch it between warm-up (W) and working. Weights are in ${kgU}.</p></div>`;
}
sheet().addEventListener('input', e => {
  const t = e.target, w = S.active; if (!w) return;
  if (t.id === 'wname') { w.name = t.value; save(); return; }
  if (t.id === 'wnotes') { w.notes = t.value; save(); return; }
  const f = t.dataset.f; if (!f) return;
  const s = w.ex[+t.dataset.ei].sets[+t.dataset.si];
  const v = t.value.replace(',', '.');
  if (f === 'w') s.w = v === '' ? null : fromShow(parseFloat(v));
  if (f === 'r') s.r = v === '' ? null : parseInt(v, 10) || null;
  save();
});
// Ticking a set with blank fields takes the placeholders (last time's numbers).
function fillFromPlaceholder(ei, si) {
  const s = S.active.ex[ei].sets[si];
  const row = sheet().querySelectorAll(`[data-ei="${ei}"][data-si="${si}"]`);
  row.forEach(inp => { if (inp.tagName !== 'INPUT') return; const ph = inp.placeholder; if (inp.value === '' && ph !== '') { if (inp.dataset.f === 'w') s.w = fromShow(parseFloat(ph)); else s.r = parseInt(ph, 10); } });
}

// ─── Rest timer ───
let restInt = 0;
function startRest(sec) { S.rest = { end: Date.now() + sec * 1000, total: sec, fact: Math.floor(Date.now() / 1000) }; save(); unlockAudio(); runRest(); }
function runRest() {
  clearInterval(restInt);
  const el = $('#rest');
  if (!S.rest) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  const facts = STUDY?.facts ?? [];
  const f = facts.length ? facts[S.rest.fact % facts.length] : null;
  el.innerHTML = `<div class="row"><div class="grow"><div class="cap">Rest</div><div class="big" id="restT"></div></div>
    <button class="btn sec sm" style="width:56px;padding:0" data-act="rest" data-d="-15">−15</button><button class="btn sec sm" style="width:56px;padding:0" data-act="rest" data-d="15">+15</button><button class="btn sm" data-act="skipRest">Skip</button></div>
    <div class="bar"><i id="restBar"></i></div>
    ${S.tips && f && S.rest.total >= 60 ? `<div class="row" style="margin-top:12px;align-items:flex-start"><span style="color:var(--ink3)">${ico('book', 16)}</span><span class="cap grow" style="color:var(--ink2);font-size:14px">${esc(f[0])}</span><button class="link" data-act="readFact" data-id="${esc(f[1])}">Read</button></div>` : ''}`;
  const tick = () => {
    const left = (S.rest.end - Date.now()) / 1000;
    el.style.display = sheet().classList.contains('open') ? 'block' : 'none';
    $('#restT').textContent = clock(left);
    $('#restBar').style.width = Math.max(0, Math.min(100, left / S.rest.total * 100)) + '%';
    const mr = $('#miniR'); if (mr) mr.textContent = 'Rest ' + clock(left);
    if (left <= 0) { clearInterval(restInt); S.rest = null; save(); beep(); toast('Rest over. Next set.'); el.style.display = 'none'; renderMini(); }
  };
  tick(); restInt = setInterval(tick, 250);
}
let actx = null;
function unlockAudio() { try { actx ??= new (window.AudioContext || window.webkitAudioContext)(); actx.resume?.(); } catch (e) {} }
function beep() {
  try { if (!actx) return; [0, .22, .44].forEach((d, i) => { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = i === 2 ? 1320 : 880; g.gain.setValueAtTime(.0001, actx.currentTime + d); g.gain.exponentialRampToValueAtTime(.25, actx.currentTime + d + .02); g.gain.exponentialRampToValueAtTime(.0001, actx.currentTime + d + .18); o.connect(g).connect(actx.destination); o.start(actx.currentTime + d); o.stop(actx.currentTime + d + .2); }); } catch (e) {}
  try { navigator.vibrate?.([200, 100, 200]); } catch (e) {}
}
let wakeLock = null;
async function requestWake() { if (!S.wake) return; try { wakeLock = await navigator.wakeLock?.request('screen'); } catch (e) {} }
function releaseWake() { try { wakeLock?.release(); } catch (e) {} wakeLock = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.active && sheet().classList.contains('open')) requestWake(); });

function renderMini() {
  const m = $('#mini');
  const show = S.active && !sheet().classList.contains('open');
  m.style.display = show ? 'flex' : 'none';
  if (show) { $('#miniT').textContent = S.active.name + ' · ' + dur(Date.now() - S.active.start); if (!S.rest) $('#miniR').textContent = 'Open'; }
}
setInterval(() => { if (!S.active) return; const el = $('#elapsed'); if (el) el.textContent = dur(Date.now() - S.active.start); renderMini(); }, 15000);

// ─── Feedback ───
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.append(t); setTimeout(() => t.remove(), 2400); }
function prBanner(name, e1) { const t = document.createElement('div'); t.className = 'pr'; t.innerHTML = `★ New PR · ${esc(name)}<div style="font-weight:500;font-size:15px">Estimated max ${whole(e1)} ${unit()}</div>`; document.body.append(t); setTimeout(() => t.remove(), 3600); }
function modal(html) { $('#modalBox').innerHTML = html; $('#modal').style.display = 'flex'; }
function closeModal() { $('#modal').style.display = 'none'; }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

// ─── Exercise picker ───
let pickQ = '', pickM = '';
const MUSCLES = ['chest', 'shoulders', 'triceps', 'biceps', 'lats', 'middle back', 'lower back', 'quadriceps', 'hamstrings', 'glutes', 'calves', 'abdominals', 'forearms', 'traps'];
const EQ_RANK = ['barbell', 'dumbbell', 'cable', 'machine', 'body only', 'e-z curl bar', 'kettlebells'];
const rank = e => (/stretch|smr/i.test(e.n) ? 100 : 0) + (EQ_RANK.includes(e.q) ? EQ_RANK.indexOf(e.q) : 10);
function pickerList() {
  const q = pickQ.trim().toLowerCase();
  let list = [...S.custom, ...CAT_LIST];
  if (pickM) list = list.filter(e => e.p?.includes(pickM)).sort((a, b) => rank(a) - rank(b));
  if (q) list = list.filter(e => e.n.toLowerCase().includes(q)); else if (!pickM) {
    const used = [...new Set(done().flatMap(w => w.ex.map(e => e.eid)))];
    const top = [...used, ...POPULAR.filter(id => !used.includes(id))].map(id => CAT.get(id) ?? S.custom.find(c => c.id === id)).filter(Boolean);
    list = top;
  }
  return list.slice(0, 80);
}
function openPicker() {
  modal(`<div class="row" style="margin-bottom:10px"><h2 class="grow">Add Exercise</h2><button class="link" data-act="closeModal">Cancel</button></div>
    <input class="field" id="pickQ" placeholder="Search 1,800+ exercises" value="${esc(pickQ)}" autocomplete="off">
    <div class="scroll" style="padding:10px 0" id="pickM">${['', ...MUSCLES].map(m => `<button class="chip ${pickM === m ? 'on' : ''}" data-act="pickM" data-m="${m}">${m || 'All'}</button>`).join('')}</div>
    <div class="list" id="pickL"></div>`);
  fillPicker();
  $('#pickQ').addEventListener('input', e => { pickQ = e.target.value; fillPicker(); });
}
function fillPicker() {
  const list = pickerList();
  const q = pickQ.trim();
  $('#pickL').innerHTML = (q && !list.some(e => e.n.toLowerCase() === q.toLowerCase()) ? `<button class="li" data-act="customEx"><span style="color:var(--acc)">${ico('plus')}</span><div class="grow"><h3>Create "${esc(q)}"</h3><div class="cap">Your own exercise</div></div></button>` : '') +
    (!q && !pickM ? '<p class="cap" style="margin:4px 0">Your lifts and common ones. Search for the rest.</p>' : '') +
    list.map(e => `<button class="li" data-act="pick" data-id="${esc(e.id)}"><div class="grow"><h3 style="font-weight:500">${esc(e.n)}</h3><div class="cap">${esc((e.p || []).join(', '))}${e.q ? ' · ' + esc(e.q) : ''}</div></div></button>`).join('');
}

// ─── Plates ───
function plateMath(totalLb) {
  const bar = kg() ? 20 * LB_PER_KG : 45;
  const plates = kg() ? [25, 20, 15, 10, 5, 2.5, 1.25] : [45, 35, 25, 10, 5, 2.5];
  let side = (totalLb - bar) / 2;
  if (kg()) side /= LB_PER_KG;
  const out = [];
  for (const p of plates) while (side >= p - 1e-6) { out.push(p); side -= p; }
  return { out, rest: side, bar: kg() ? 20 : 45 };
}
function showPlates(lb) {
  const { out, rest, bar } = plateMath(lb);
  const max = kg() ? 25 : 45;
  modal(`<div class="row"><h2 class="grow">${wt(lb)} ${unit()}</h2><button class="link" data-act="closeModal">Done</button></div>
    <p class="sub">Per side on a ${bar} ${unit()} bar</p>
    <div class="pc"><i style="width:60px;height:10px;background:var(--ink3)"></i>${out.map(p => `<i style="width:${10 + p / max * 10}px;height:${40 + p / max * 70}px"></i>`).join('')}</div>
    <p style="text-align:center;font-size:20px;font-weight:700">${out.length ? out.map(num).join(' + ') : 'Just the bar'}</p>
    ${rest > 0.01 ? `<p class="cap" style="text-align:center">${num(rest)} ${unit()} per side can't be made with standard plates.</p>` : ''}
    <input class="field" id="plateIn" inputmode="decimal" placeholder="Other weight (${unit()})" style="margin-top:12px">`);
  $('#plateIn').addEventListener('change', e => { const v = fromShow(parseFloat(e.target.value)); if (v) showPlates(v); });
}

// ─── History ───
let histQ = '', histT = 0;
VIEWS.history = () => {
  const ws = done();
  if (!ws.length) return head('History') + `<div class="pad"><div class="card"><h3>No workouts yet</h3><p class="sub">Finished workouts show up here, newest first.</p></div></div>`;
  const q = histQ.trim().toLowerCase();
  const shown = q ? ws.filter(w => (w.name + ' ' + w.notes + ' ' + w.ex.map(e => exName(e.eid)).join(' ')).toLowerCase().includes(q)) : ws;
  let html = head('History', `${ws.length} workout${ws.length === 1 ? '' : 's'}`) + (q ? '' : calendar(ws)) +
    `<div class="pad" style="margin-top:12px"><input class="field" id="histQ" placeholder="Search workouts, exercises, notes" value="${esc(histQ)}" autocomplete="off"></div>` +
    (q ? `<p class="cap pad" style="margin:8px 0 0">${shown.length} match${shown.length === 1 ? '' : 'es'}</p>` : ''), m = '';
  for (const w of shown) {
    const mm = monthStr(w.start);
    if (mm !== m) { html += `<p class="sec-t">${mm}</p>`; m = mm; }
    const prs = prsIn(w).length;
    html += `<div class="pad" style="margin-bottom:10px"><button class="card" style="width:100%;text-align:left;display:block" data-act="workout" data-id="${w.id}">
      <div class="row"><h3 class="grow">${esc(w.name)}${w.src ? ` <span class="cap" style="font-weight:600;background:var(--card2);padding:2px 7px;border-radius:8px">${esc(w.src)}</span>` : ''}</h3>${prs ? `<span style="color:var(--gold);font-weight:700;font-size:14px">★ ${prs} PR${prs > 1 ? 's' : ''}</span>` : ''}</div>
      <div class="cap">${dateStr(w.start)} · ${dur(w.end - w.start)} · ${whole(volume(w))} ${unit()}</div>
      <div style="margin-top:8px;font-size:15px;color:var(--ink2)">${w.ex.map(e => `${e.sets.filter(s => s.t !== 'W').length} × ${esc(exName(e.eid))}`).join('<br>')}</div></button></div>`;
  }
  return html;
};
let calOff = 0;
function calendar(ws) {
  const now = new Date(), first = new Date(now.getFullYear(), now.getMonth() + calOff, 1);
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), lead = (first.getDay() + 6) % 7;
  const key = d => d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
  const on = new Set(ws.map(w => key(new Date(w.start))));
  const today = key(now);
  let n = 0; const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span></span>');
  for (let d = 1; d <= days; d++) { const k = key(new Date(first.getFullYear(), first.getMonth(), d)); if (on.has(k)) n++;
    cells.push(`<span style="aspect-ratio:1;display:grid;place-items:center;border-radius:50%;font-size:14px;font-weight:${on.has(k) ? 700 : 400};background:${on.has(k) ? 'var(--acc)' : 'transparent'};color:${on.has(k) ? '#fff' : k === today ? 'var(--acc)' : 'var(--ink2)'};${k === today && !on.has(k) ? 'outline:1.5px solid var(--acc);' : ''}">${d}</span>`); }
  return `<div class="pad"><div class="card"><div class="row"><button aria-label="Previous month" style="width:40px;height:36px" data-act="cal" data-d="-1">${ico('left', 20)}</button><div class="grow" style="text-align:center"><h3>${first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h3><div class="cap">${n} workout${n === 1 ? '' : 's'}</div></div><button aria-label="Next month" style="width:40px;height:36px;${calOff >= 0 ? 'visibility:hidden' : ''}" data-act="cal" data-d="1">${ico('chev', 20)}</button></div>
    <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-top:10px;text-align:center">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<span class="cap">${x}</span>`).join('')}${cells.join('')}</div></div></div>`;
}
const PAGES = {};
let editId = null;
PAGES.workout = ({ id }) => {
  const w = S.workouts.find(x => x.id === id);
  if (!w) return head('Workout', 'Not found', 'Back');
  if (editId === id) return head('Edit workout', 'Changes save as you type', 'Done') + `<div class="pad"><input class="field" data-ew="name" value="${esc(w.name)}" style="font-weight:700;margin-bottom:12px" aria-label="Workout name"></div>` +
    w.ex.map((e, ei) => `<div class="card exc"><h3 style="color:var(--acc);margin-bottom:6px">${esc(exName(e.eid))}</h3>
      <div class="set hd"><span>Set</span><span></span><span style="text-align:center">${unit()}</span><span style="text-align:center">Reps</span><span></span></div>
      ${e.sets.map((x, si) => `<div class="set"><button class="n ${x.t === 'W' ? 'w' : ''}" data-act="eType" data-ei="${ei}" data-si="${si}">${x.t === 'W' ? 'W' : e.sets.slice(0, si + 1).filter(y => y.t !== 'W').length}</button><span></span>
        <input inputmode="decimal" data-ew="w" data-ei="${ei}" data-si="${si}" value="${x.w == null ? '' : wt(x.w)}" aria-label="Weight"><input inputmode="numeric" data-ew="r" data-ei="${ei}" data-si="${si}" value="${x.r ?? ''}" aria-label="Reps">
        <button class="tick" style="color:var(--acc)" data-act="eDel" data-ei="${ei}" data-si="${si}" aria-label="Delete set">${ico('x', 18, 2.6)}</button></div>`).join('')}</div>`).join('') +
    `<div class="pad"><textarea class="field" data-ew="notes" rows="3" placeholder="Notes">${esc(w.notes)}</textarea><button class="btn" style="margin-top:12px" data-act="editDone">Done</button></div>`;
  const prs = new Set(prsIn(w).map(p => p.eid));
  return head(w.name, `${dateStr(w.start)} · ${dur(w.end - w.start)} · ${whole(volume(w))} ${unit()}`, 'History') +
    w.ex.map(e => `<div class="card exc"><button style="text-align:left" data-act="exercise" data-id="${esc(e.eid)}"><h3 style="color:var(--acc)">${esc(exName(e.eid))}${prs.has(e.eid) ? ' <span style="color:var(--gold)">★ PR</span>' : ''}</h3></button>
      ${e.sets.map((s, i) => `<div class="row" style="padding:4px 0"><span class="n ${s.t === 'W' ? 'w' : ''}" style="width:24px">${s.t === 'W' ? 'W' : e.sets.slice(0, i + 1).filter(x => x.t !== 'W').length}</span><span class="grow">${s.w != null ? wt(s.w) + ' ' + unit() + ' × ' : ''}${s.r ?? ''}${s.rpe ? ' @ ' + s.rpe : ''}</span><span class="cap">${s.t !== 'W' && e1rm(s.w, s.r, s.rpe) ? 'e1RM ' + whole(e1rm(s.w, s.r, s.rpe)) : ''}</span></div>`).join('')}</div>`).join('') +
    (w.notes ? `<div class="pad"><div class="card"><div class="cap">Notes</div><p style="margin:4px 0 0">${esc(w.notes)}</p></div></div>` : '') +
    `<div class="pad" style="display:grid;gap:8px;margin-top:14px"><button class="btn" data-act="repeat" data-id="${w.id}">Repeat This Workout</button><button class="btn sec" data-act="edit" data-id="${w.id}">Edit Sets</button><button class="btn sec" data-act="saveTpl" data-id="${w.id}">Save as Template</button><button class="btn sec" data-act="copyW" data-id="${w.id}">Copy as Text</button><button class="btn sec" style="color:var(--acc)" data-act="askDelete" data-id="${w.id}">Delete Workout</button></div>`;
};

// ─── Exercises ───
let exQ = '';
VIEWS.exercises = () => {
  const used = new Map();
  for (const w of done()) for (const e of w.ex) if (!used.has(e.eid)) used.set(e.eid, w.start);
  return head('Exercises', used.size ? `${used.size} you've logged` : 'Search the library') +
    `<div class="pad"><input class="field" id="exQ" placeholder="Search exercises" value="${esc(exQ)}" autocomplete="off"></div><div class="pad"><div class="card list" style="padding:2px 16px;margin-top:12px" id="exL"></div></div>`;
};
function fillExList() {
  const el = $('#exL'); if (!el) return;
  const q = exQ.trim().toLowerCase();
  const used = [...new Set(done().flatMap(w => w.ex.map(e => e.eid)))];
  let list = q ? [...S.custom, ...CAT_LIST].filter(e => e.n.toLowerCase().includes(q)).slice(0, 80) : used.map(ex);
  if (!q && !list.length) list = POPULAR.map(id => CAT.get(id)).filter(Boolean);
  el.innerHTML = list.map(e => {
    const b = bestE1(e.id);
    return `<button class="li" data-act="exercise" data-id="${esc(e.id)}"><div class="grow"><h3 style="font-weight:500">${esc(e.n)}</h3><div class="cap">${esc((e.p || []).join(', '))}</div></div>${b ? `<span class="cap">${whole(b)} ${unit()}</span>` : ''}<span style="color:var(--ink3)">${ico('chev', 16)}</span></button>`;
  }).join('') || '<p class="sub" style="padding:12px 0">No matches.</p>';
}
PAGES.exercise = ({ id }) => {
  const e = ex(id), ss = sessionsFor(id);
  const best = ss.reduce((a, s) => Math.max(a, s.e1), 0), heavy = ss.reduce((a, s) => Math.max(a, s.top), 0);
  const reads = forExercise(e);
  return head(e.n, esc((e.p || []).join(', ')) + (e.q ? ' · ' + esc(e.q) : ''), stack.length > 1 ? 'Back' : tab === 'exercises' ? 'Exercises' : 'Back') +
    `<div class="pad">${ss.length ? `<div class="card"><div class="row"><div class="grow"><div class="stat">${whole(best)}</div><div class="cap">est. 1RM (${unit()})</div></div><div class="grow"><div class="stat">${wt(heavy)}</div><div class="cap">heaviest</div></div><div class="grow"><div class="stat">${ss.length}</div><div class="cap">sessions</div></div></div>
      ${ss.length >= 2 ? chart(ss.slice().reverse().map(s => [s.w.start, toShow(s.e1)])) + '<p class="cap" style="margin:4px 0 0">Best estimated 1RM per session</p>' : ''}
      ${levelHtml(id, best)}</div>` :
      `<div class="card"><p class="sub" style="margin:0">No sets logged yet. Your estimated max, chart and history show up here after your first session.</p></div>`}
    ${(() => { const best = {}; for (const x of ss) for (const st of x.sets) for (const r of [1, 2, 3, 5, 8, 10, 12, 15]) if (st.r >= r && st.w > 0 && (!best[r] || st.w > best[r].w)) best[r] = { w: st.w, at: x.w.start };
      const rows = Object.entries(best); if (!rows.length || isBW(id)) return '';
      return `<p class="sec-t" style="margin-left:4px">Rep records</p><div class="card list" style="padding:2px 16px">${rows.map(([r, b]) => `<div class="li"><b style="width:56px">${r} rep${r > 1 ? 's' : ''}</b><span class="grow">${wt(b.w)} ${unit()}</span><span class="cap">${dateStr(b.at)}</span></div>`).join('')}</div><p class="cap" style="margin:6px 4px 0">Heaviest weight lifted for at least that many reps.</p>`; })()}
    ${ss.length ? `<p class="sec-t" style="margin-left:4px">History</p><div class="card list" style="padding:2px 16px">${ss.slice(0, 20).map(s => `<button class="li" data-act="workout" data-id="${s.w.id}"><div class="grow"><h3 style="font-weight:500">${dateStr(s.w.start)}</h3><div class="cap">${s.sets.map(x => wt(x.w) + '×' + x.r).join(', ')}</div></div><span class="cap">${whole(s.e1)}</span></button>`).join('')}</div>` : ''}
    ${reads.length ? `<p class="sec-t" style="margin-left:4px">Read about it</p><div class="card list" style="padding:2px 16px">${reads.map(a => `<button class="li" data-act="article" data-id="${a.id}"><span style="color:${TOPIC_COLOR[a.topic]}">${ico('book', 18)}</span><div class="grow"><h3 style="font-weight:500">${esc(a.title)}</h3><div class="cap">${a.topic} · ${a.minutes} min</div></div></button>`).join('')}</div>` : ''}
    ${e.i?.length ? `<p class="sec-t" style="margin-left:4px">How to</p><div class="card"><ol style="margin:0;padding-left:20px">${e.i.map(x => `<li style="margin-bottom:6px">${esc(x)}</li>`).join('')}</ol></div>` : ''}</div>`;
};
function chart(pts) {
  const W = 320, H = 150, pad = 8;
  const ys = pts.map(p => p[1]), lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1;
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0], ts = t1 - t0 || 1;
  const xy = pts.map(([t, v]) => [pad + (t - t0) / ts * (W - 2 * pad), H - 22 - (v - lo) / span * (H - 40)]);
  const d = xy.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
  const last = xy[xy.length - 1];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Estimated max over time"><path d="${d} L${last[0]} ${H - 22} L${xy[0][0]} ${H - 22}Z" fill="var(--acc)" opacity=".12"/><path d="${d}" fill="none" stroke="var(--acc)" stroke-width="2.5" vector-effect="non-scaling-stroke"/><text x="${pad}" y="${H - 4}" fill="var(--ink3)" font-size="11">${Math.round(lo)}</text><text x="${W - pad}" y="12" text-anchor="end" fill="var(--ink3)" font-size="11">${Math.round(hi)}</text></svg>`;
}

// ─── Study ───
let studyQ = '', studyTopic = '';
function todaysRead() {
  const arts = STUDY.articles, pool = arts.filter(a => !S.read.includes(a.id));
  const list = pool.length ? pool : arts;
  const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / DAY);
  return list[((day % list.length) + list.length) % list.length];
}
function featCard(a) {
  const c = TOPIC_COLOR[a.topic];
  return `<button class="feat" style="background:linear-gradient(140deg,${c}44,var(--card) 70%)" data-act="article" data-id="${a.id}"><div class="cap" style="color:${c};font-weight:600">${a.topic} · ${a.minutes} min${S.read.includes(a.id) ? ' · read' : ''}</div><h2 style="margin:6px 0 4px">${esc(a.title)}</h2><div class="sub">${esc(a.summary)}</div></button>`;
}
VIEWS.study = () => {
  const topics = [...new Set(STUDY.articles.map(a => a.topic))];
  return head('Study', `${S.read.length} of ${STUDY.articles.length} read · the science behind your training`) +
    `<div class="pad"><input class="field" id="studyQ" placeholder="Search recovery, protein, sets…" value="${esc(studyQ)}" autocomplete="off"></div>
    <div class="scroll" style="margin:10px 0 4px">${['', ...topics].map(t => `<button class="chip ${studyTopic === t ? 'on' : ''}" data-act="topic" data-t="${t}">${t ? `<span style="color:${studyTopic === t ? '#fff' : TOPIC_COLOR[t]}">●</span> ` : ''}${t || 'All'}</button>`).join('')}</div>
    <div id="studyL"></div>`;
};
function fillStudy() {
  const el = $('#studyL'); if (!el) return;
  const q = studyQ.trim().toLowerCase();
  const list = STUDY.articles.filter(a => (!studyTopic || a.topic === studyTopic) && (!q || (a.title + ' ' + a.summary + ' ' + a.sections.flatMap(s => s.p).join(' ')).toLowerCase().includes(q)));
  const searching = q || studyTopic;
  const row = a => `<button class="li" data-act="article" data-id="${a.id}"><span style="width:22px;height:22px;border-radius:11px;flex:none;display:grid;place-items:center;background:${S.read.includes(a.id) ? TOPIC_COLOR[a.topic] : 'var(--card2)'};color:#fff">${S.read.includes(a.id) ? ico('check', 13, 3) : ''}</span><div class="grow"><h3 style="font-weight:500">${esc(a.title)}</h3><div class="cap" style="font-size:14px">${esc(a.summary)}</div></div><span class="cap">${a.minutes}m</span></button>`;
  let html = '';
  if (!searching) {
    html += `<div class="pad"><button class="card row" style="width:100%;text-align:left;margin-top:8px" data-act="quiz"><span style="color:var(--acc);font-size:22px">✦</span><div class="grow"><h3>Quiz me</h3><div class="cap">5 questions with reasons${S.quizBest ? ` · best ${S.quizBest}/5` : ''}${S.missed.length ? ` · ${S.missed.length} to review` : ''}</div></div><span style="color:var(--ink3)">${ico('chev', 16)}</span></button></div>`;
    html += `<div class="pad"><button class="card row" style="width:100%;text-align:left;margin-top:8px" data-act="glossary"><span style="color:var(--acc)">${ico('book', 22)}</span><div class="grow"><h3>Glossary</h3><div class="cap">${STUDY.glossary.length} terms, from 1RM to Valsalva</div></div><span style="color:var(--ink3)">${ico('chev', 16)}</span></button></div>`;
    html += `<p class="sec-t">Today's read</p><div class="pad">${featCard(todaysRead())}</div>`;
    const saved = STUDY.articles.filter(a => S.saved.includes(a.id));
    if (saved.length) html += `<p class="sec-t">Saved</p><div class="pad"><div class="card list" style="padding:2px 16px">${saved.map(row).join('')}</div></div>`;
    for (const t of [...new Set(STUDY.articles.map(a => a.topic))]) {
      const arts = list.filter(a => a.topic === t);
      html += `<p class="sec-t"><span style="color:${TOPIC_COLOR[t]}">●</span> ${t} <span style="float:right;font-weight:500">${arts.filter(a => S.read.includes(a.id)).length}/${arts.length}</span></p><div class="pad"><div class="card list" style="padding:2px 16px">${arts.map(row).join('')}</div></div>`;
    }
  } else html += list.length ? `<div class="pad"><div class="card list" style="padding:2px 16px">${list.map(row).join('')}</div></div>` : `<p class="sub pad">Nothing matches. Try muscle, sleep or sets.</p>`;
  html += `<p class="cap pad" style="margin-top:18px">Every article cites its sources (meta-analyses where they exist). It's education, not medical advice.</p>`;
  el.innerHTML = html;
}
function personal(id) {
  const bw = S.bw; if (!bw) return null;
  const k = bw / LB_PER_KG, b = Math.round(bw);
  if (id === 'protein') return `At ${b} lb: about ${Math.round(k * 1.6)} g a day (1.6 g/kg), up to ${Math.round(k * 2.2)} g for a safe margin. Per meal, about ${Math.round(k * 0.4)} g.`;
  if (id === 'caffeine') return `At ${b} lb, 3-6 mg/kg is about ${Math.round(k * 3 / 10) * 10}-${Math.round(k * 6 / 10) * 10} mg. A typical coffee has about 95 mg.`;
  if (id === 'bulking') return `At ${b} lb, 0.25-0.5% a week is about ${num(bw * .0025)}-${num(bw * .005)} lb.`;
  return null;
}
PAGES.article = ({ id }) => {
  const a = STUDY.articles.find(x => x.id === id);
  if (!a) return head('Study', 'Not found', 'Back');
  const c = TOPIC_COLOR[a.topic], p = personal(a.id);
  const i = STUDY.articles.indexOf(a), next = STUDY.articles[(i + 1) % STUDY.articles.length];
  const saved = S.saved.includes(a.id);
  return `<div class="top"><div class="row"><button class="back grow" data-act="back">${ico('left', 22, 2.4)}Back</button><button aria-label="${saved ? 'Remove from saved' : 'Save'}" data-act="save" data-id="${a.id}" style="color:${saved ? 'var(--acc)' : 'var(--ink2)'};width:44px;height:40px">${saved ? `<svg viewBox="0 0 24 24" width="22" height="22"><path d="${P.mark}" fill="currentColor"/></svg>` : ico('mark')}</button></div>
    <h1>${esc(a.title)}</h1><p style="color:${c};font-weight:600;font-size:15px;margin:10px 0 6px">${a.topic} · ${a.minutes} min read</p><p style="font-size:20px;font-weight:500;line-height:1.35;margin:0">${esc(a.summary)}</p></div>
    ${p ? `<div class="foryou"><b style="color:var(--gold);flex:none">For you</b><span>${esc(p)}</span></div>` : !S.bw && ['protein', 'caffeine', 'bulking'].includes(a.id) ? `<p class="cap pad">Add your bodyweight in Profile to see your own numbers here.</p>` : ''}
    <div class="art" style="padding:0 20px">${a.sections.map(s => (s.h ? `<h3 style="font-size:19px;margin:6px 0 8px">${esc(s.h)}</h3>` : '') + s.p.map(x => `<p>${esc(x)}</p>`).join('')).join('')}</div>
    <div class="pad"><div class="card"><h3>In the gym</h3>${a.gym.map(g => `<div class="row" style="align-items:flex-start;margin-top:8px"><i style="width:6px;height:6px;border-radius:3px;background:${c};margin-top:9px;flex:none"></i><span>${esc(g)}</span></div>`).join('')}</div></div>
    <p class="sec-t" id="refs">References</p><div style="padding:0 20px">${a.refs.map(r => `<p class="cap" style="margin:0 0 6px">${esc(r)}</p>`).join('')}</div>
    <p class="sec-t">Next</p><div class="pad">${featCard(next)}</div>`;
};
// Marks an article read once its references scroll into view.
let readObs = null;
function watchRead(id) {
  readObs?.disconnect();
  const el = $('#refs'); if (!el || S.read.includes(id)) return;
  readObs = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && !S.read.includes(id)) { S.read.push(id); save(); readObs.disconnect(); } });
  readObs.observe(el);
}
function forExercise(e) {
  const n = e.n.toLowerCase(), ids = [];
  const heavy = e.q === 'barbell' && ['squat', 'deadlift', 'bench', 'press', 'row', 'clean'].some(k => n.includes(k));
  if (['overhead', 'french', 'skull', 'romanian', 'stiff', 'calf', 'fly'].some(k => n.includes(k)) || (n.includes('incline') && n.includes('curl'))) ids.push('long-lengths');
  if (heavy) ids.push('bracing', 'strength-before-size');
  if ((e.p || []).some(m => ['calves', 'biceps', 'triceps', 'hamstrings'].includes(m))) ids.push('long-lengths');
  if ((e.p || []).some(m => ['abdominals', 'obliques'].includes(m))) ids.push('spot-reduction');
  if (!ids.length) ids.push(e.q === 'machine' || e.q === 'cable' ? 'proximity-to-failure' : 'heavy-vs-light');
  return [...new Set(ids)].slice(0, 2).map(id => STUDY.articles.find(a => a.id === id)).filter(Boolean);
}

// Template editor
let pickFor = null;
PAGES.tpl = ({ id }) => {
  const t = S.templates.find(x => x.id === id); if (!t) return head('Template', 'Deleted', 'Back');
  return head('Edit template', `${t.ex.length} exercise${t.ex.length === 1 ? '' : 's'}`, 'Profile') + `<div class="pad"><input class="field" data-tn="${t.id}" value="${esc(t.name)}" style="font-weight:700" aria-label="Template name">
    <div class="card list" style="padding:2px 16px;margin-top:12px">${t.ex.map((e, i) => `<div class="li"><span class="grow">${esc(exName(e.eid))}</span><button aria-label="Move up" style="width:40px;height:36px;color:var(--ink2)" data-act="tUp" data-i="${i}" data-id="${t.id}">↑</button><button aria-label="Remove" style="width:40px;height:36px;color:var(--acc)" data-act="tDel" data-i="${i}" data-id="${t.id}">${ico('x', 18)}</button></div>`).join('') || '<p class="sub">No exercises yet.</p>'}</div>
    <div style="display:grid;gap:8px;margin-top:12px"><button class="btn" data-act="tAdd" data-id="${t.id}">${ico('plus', 18)}Add Exercise</button><button class="btn sec" data-act="startTpl" data-id="${t.id}">Start This Template</button><button class="btn sec" style="color:var(--acc)" data-act="delTpl" data-id="${t.id}">Delete Template</button></div></div>`;
};

// Glossary
let glossQ = '';
PAGES.glossary = () => head('Glossary', `${STUDY.glossary.length} terms from Study`, 'Study') + `<div class="pad"><input class="field" id="glossQ" placeholder="Search terms" value="${esc(glossQ)}" autocomplete="off"></div><div id="glossL" style="margin-top:12px"></div>`;
function fillGloss() {
  const el = $('#glossL'); if (!el) return;
  const q = glossQ.trim().toLowerCase(), list = STUDY.glossary.filter(t => !q || (t.t + ' ' + t.d).toLowerCase().includes(q));
  const groups = {}; for (const t of list) (groups[/[a-z]/i.test(t.t[0]) ? t.t[0].toUpperCase() : '#'] ??= []).push(t);
  el.innerHTML = Object.entries(groups).map(([L, ts]) => `<p class="sec-t" style="color:var(--acc);margin-top:8px">${L}</p><div class="pad"><div class="card list" style="padding:2px 16px">${ts.map(t => { const a = t.a && STUDY.articles.find(x => x.id === t.a);
    return `<div style="padding:10px 0"><h3>${esc(t.t)}</h3><div class="sub">${esc(t.d)}</div>${a ? `<button class="link" style="color:${TOPIC_COLOR[a.topic]};min-height:28px;text-align:left" data-act="article" data-id="${a.id}">Read: ${esc(a.title)}</button>` : ''}</div>`; }).join('')}</div></div>`).join('') || '<p class="sub pad">No term matches.</p>';
}

// Quiz
let Q = null;
let quizTopic = '';
function newQuiz(review) {
  const topicOf = q => STUDY.articles.find(a => a.id === q.a)?.topic;
  const src = review ? STUDY.quiz.filter(q => S.missed.includes(q.t)) : STUDY.quiz.filter(q => !quizTopic || topicOf(q) === quizTopic);
  const pool = src.slice().sort(() => Math.random() - 0.5), seen = new Set(), qs = [];
  for (const q of pool) if (!seen.has(q.a) && qs.length < 5) { seen.add(q.a); qs.push(q); }
  Q = { qs, i: 0, pick: -1, score: 0, review: !!review };
}
PAGES.quiz = () => {
  if (!Q) newQuiz();
  if (Q.i >= Q.qs.length) return head('Quiz', 'Done', 'Study') + `<div class="pad"><div class="card"><div class="stat" style="font-size:44px;color:${Q.score >= 4 ? 'var(--ok)' : 'var(--ink)'}">${Q.score} / ${Q.qs.length}</div><p class="sub">${Q.score === 5 ? 'Perfect. You could teach this.' : Q.score === 4 ? 'Nearly perfect.' : Q.score >= 2 ? 'Solid. Reread the ones you missed.' : 'The articles behind these are short. Worth a read.'}</p><div style="display:grid;gap:8px"><button class="btn" data-act="quizAgain">New Quiz</button>${S.missed.length ? `<button class="btn sec" data-act="quizReview">Review ${S.missed.length} Missed</button>` : ''}<button class="btn sec" data-act="back">Back to Study</button></div></div></div>`;
  const q = Q.qs[Q.i], a = STUDY.articles.find(x => x.id === q.a);
  const topics = [...new Set(STUDY.articles.map(x => x.topic))];
  return head('Quiz', `Question ${Q.i + 1} of ${Q.qs.length}`, 'Study') + (Q.i === 0 && Q.pick < 0 && !Q.review ? `<div class="scroll" style="margin:0 0 14px">${['', ...topics].map(t => `<button class="chip ${quizTopic === t ? 'on' : ''}" data-act="quizTopic" data-t="${t}">${t || 'All topics'}</button>`).join('')}</div>` : '') + `<div class="pad"><h2 style="margin:0 4px 14px">${esc(q.t)}</h2>
    ${q.o.map((o, i) => `<button class="opt ${Q.pick >= 0 && i === q.k ? 'right' : ''} ${Q.pick === i && i !== q.k ? 'wrong' : ''}" data-act="answer" data-i="${i}"><span>${esc(o)}</span>${Q.pick >= 0 && (i === q.k || i === Q.pick) ? `<b style="color:${i === q.k ? 'var(--ok)' : 'var(--acc)'}">${i === q.k ? '✓' : '✕'}</b>` : ''}</button>`).join('')}
    ${Q.pick >= 0 ? `<p>${Q.pick === q.k ? 'Right. ' : 'Not quite. '}${esc(q.w)}</p>${a ? `<button class="link" data-act="article" data-id="${a.id}">Read: ${esc(a.title)}</button>` : ''}<button class="btn" style="margin-top:14px" data-act="quizNext">${Q.i === Q.qs.length - 1 ? 'See Score' : 'Next'}</button>` : ''}</div>`;
};

// ─── Profile ───
VIEWS.profile = () => {
  const ws = done();
  const total = ws.reduce((a, w) => a + volume(w), 0);
  return head('Profile') + `<div class="pad"><div class="card"><div class="row"><div class="grow"><div class="stat">${ws.length}</div><div class="cap">workouts</div></div><div class="grow"><div class="stat">${total >= 1e5 ? Math.round(toShow(total) / 1000) + 'k' : whole(total)}</div><div class="cap">${unit()} lifted</div></div><div class="grow"><div class="stat">${ws.reduce((a, w) => a + prsIn(w).length, 0)}</div><div class="cap">PRs</div></div></div></div></div>
  ${S.bwLog.length >= 2 ? `<p class="sec-t">Bodyweight</p><div class="pad"><div class="card"><div class="row"><div class="grow"><div class="stat">${wt(S.bwLog[S.bwLog.length - 1].lb)} ${unit()}</div><div class="cap">${(() => { const a = S.bwLog[0], b = S.bwLog[S.bwLog.length - 1], dd = b.lb - a.lb; return (dd >= 0 ? '+' : '−') + wt(Math.abs(dd)) + ' ' + unit() + ' since ' + new Date(a.d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); })()}</div></div></div>${chart(S.bwLog.map(x => [new Date(x.d + 'T12:00').getTime(), toShow(x.lb)]))}</div></div>` : ''}
  <p class="sec-t">You</p><div class="pad"><div class="card" style="display:grid;gap:12px">
    <label class="row"><span class="grow">Name</span><input class="field" style="width:55%" id="pName" value="${esc(S.name)}" placeholder="Your name"></label>
    <label class="row"><span class="grow">Bodyweight (${unit()})<div class="cap">Logs today's weigh-in</div></span><input class="field" style="width:35%" id="pBw" inputmode="decimal" value="${S.bw ? wt(S.bw) : ''}" placeholder="—"></label>
    <div class="row"><span class="grow">Units</span>${['lb', 'kg'].map(u => `<button class="chip ${S.units === u ? 'on' : ''}" data-act="units" data-u="${u}">${u}</button>`).join('')}</div>
  </div></div>
  <p class="sec-t">Training</p><div class="pad"><div class="card" style="display:grid;gap:12px">
    <div><div class="row"><span class="grow">Rest timer</span><b>${clock(S.restSec)}</b></div><div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px">${[60, 90, 120, 180, 240].map(s => `<button class="chip ${S.restSec === s ? 'on' : ''}" data-act="restSec" data-s="${s}">${clock(s)}</button>`).join('')}</div></div>
    <div><div class="row"><span class="grow">Sessions a week</span></div><div class="row" style="margin-top:8px;gap:6px">${[0, 2, 3, 4, 5, 6].map(n => `<button class="chip ${S.weekGoal === n ? 'on' : ''}" data-act="goal" data-n="${n}">${n || 'Off'}</button>`).join('')}</div></div>
    <div class="row"><span class="grow">Facts while resting</span><button class="chip ${S.tips ? 'on' : ''}" data-act="toggle" data-k="tips">${S.tips ? 'On' : 'Off'}</button></div>
    <div class="row"><span class="grow">Keep screen on in workouts</span><button class="chip ${S.wake ? 'on' : ''}" data-act="toggle" data-k="wake">${S.wake ? 'On' : 'Off'}</button></div>
  </div></div>
  ${S.templates.length ? `<p class="sec-t">Templates</p><div class="pad"><div class="card list" style="padding:2px 16px">${S.templates.map(t => `<div class="li"><div class="grow"><h3 style="font-weight:500">${esc(t.name)}</h3><div class="cap">${t.ex.length} exercises</div></div><button class="link" data-act="tpl" data-id="${t.id}">Edit</button></div>`).join('')}</div></div>` : ''}
  <div class="pad" style="margin-top:10px"><button class="btn sec" data-act="newTpl">${ico('plus', 18)}New Template</button></div>
  <p class="sec-t">Backup</p><div class="pad"><div class="card" style="display:grid;gap:8px">
    <p class="sub" style="margin:0">Your workouts live only on this phone. Save a backup now and then, especially before deleting the app.</p>
    <button class="btn" data-act="export">Save Backup File</button>
    <button class="btn sec" data-act="copyBackup">Copy Backup Text</button>
    <label class="btn sec">Restore From File<input type="file" accept=".json,application/json,text/plain" id="importFile" hidden></label>
    <label class="btn sec">Import From Strong or Hevy<input type="file" accept=".csv,text/csv,text/plain" id="csvFile" hidden></label>
    <p class="cap" style="margin:0">In Strong: Settings › Export Data. In Hevy: Settings › Export & Import Data. Save the CSV to Files, then pick it here.</p>
    ${S.workouts.some(w => w.src) ? `<button class="btn sec" style="color:var(--acc)" data-act="askUndoImport">Remove Imported Workouts</button>` : ''}
    ${storageOk ? '' : '<p class="cap" style="color:var(--acc)">This browser isn\'t letting Lift save. Open it from the Home Screen icon (not a private tab) so your data sticks.</p>'}
  </div></div>
  <p class="sec-t">Install on iPhone</p><div class="pad"><div class="card"><ol style="margin:0;padding-left:20px;line-height:1.6"><li>Open this page in Safari.</li><li>Tap the Share button, then <b>Add to Home Screen</b>.</li><li>Open Lift from the new icon. It runs full screen and works offline.</li></ol></div></div>
  <p class="cap pad" style="margin-top:16px;text-align:center">Lift for iPhone · made by AJ · v1.5</p>`;
};
function backupText() { return JSON.stringify({ app: 'Lift for iPhone', exported: new Date().toISOString(), data: { ...S, rest: null } }); }
async function exportBackup() {
  const name = 'Lift backup ' + new Date().toLocaleDateString('en-CA') + '.json';
  const file = new File([backupText()], name, { type: 'application/json' });
  try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Lift backup' }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove(); toast('Backup saved'); } catch (e) { toast('Couldn\'t save a file here. Use Copy Backup Text.'); }
}
function importBackup(text) {
  try {
    const j = JSON.parse(text), d = j.data ?? j;
    if (!Array.isArray(d.workouts)) throw new Error('not a Lift backup');
    const ids = new Set(S.workouts.map(w => w.id));
    const added = d.workouts.filter(w => !ids.has(w.id));
    S.workouts.push(...added);
    for (const t of d.templates ?? []) if (!S.templates.some(x => x.id === t.id)) S.templates.push(t);
    for (const c of d.custom ?? []) if (!S.custom.some(x => x.id === c.id)) S.custom.push(c);
    S.read = [...new Set([...S.read, ...(d.read ?? [])])];
    if (!S.bw && d.bw) S.bw = d.bw;
    save(true); render(); toast(`Restored ${added.length} workout${added.length === 1 ? '' : 's'}`);
  } catch (e) { toast('That file isn\'t a Lift backup'); }
}

// ─── Strong / Hevy import (1.4) ───
function splitCsv(text, delim) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some(x => x !== '')) rows.push(row); row = []; }
    else f += c;
  }
  row.push(f); if (row.some(x => x !== '')) rows.push(row);
  return rows;
}
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
function parseWhen(s) {
  s = (s || '').trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/))) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime();
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return new Date(+m[1], m[2] - 1, +m[3], 12).getTime();
  if ((m = s.match(/^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4}),? (\d{1,2}):(\d{2})/)) && MON[m[2].toLowerCase()] != null) return new Date(+m[3], MON[m[2].toLowerCase()], +m[1], +m[4], +m[5]).getTime();
  const t = Date.parse(s); return isNaN(t) ? null : t;
}
function parseDurMs(s, secs) {
  s = (s || '').trim().toLowerCase(); if (!s) return 0;
  if (/^\d+(\.\d+)?$/.test(s)) return +s * (secs ? 1000 : 60000);
  let ms = 0; for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*(h|m|s)/g)) ms += +m[1] * (m[2] === 'h' ? 3600000 : m[2] === 'm' ? 60000 : 1000);
  return ms;
}
function parseImport(text) {
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/)[0] || '';
  const delim = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = splitCsv(text, delim); if (rows.length < 2) return null;
  const h = rows[0].map(x => x.trim().toLowerCase());
  const col = (...ns) => { for (const n of ns) { const i = h.findIndex(x => x === n || x.startsWith(n + ' (')); if (i >= 0) return i; } return -1; };
  const hevy = h.includes('exercise_title');
  const newer = h.includes('workout duration (s)') || (h.includes('exercise') && !h.includes('exercise name'));
  const c = hevy ? { date: col('start_time'), end: col('end_time'), name: col('title'), ex: col('exercise_title'), w: col('weight_lbs') >= 0 ? col('weight_lbs') : col('weight_kg'), reps: col('reps'), rpe: col('rpe'), type: col('set_type'), note: col('description') }
    : { date: col('date'), name: col('workout name', 'workout'), dur: newer ? col('workout duration') : col('duration'), ex: col('exercise name', 'exercise'), order: col('set order', 'set'), w: col('weight'), reps: col('reps'), rpe: col('rpe'), num: col('workout #'), note: col('workout notes') };
  if (c.date < 0 || c.ex < 0) return null;
  const wh = h[c.w] || '';
  const kgFile = hevy ? col('weight_lbs') < 0 && col('weight_kg') >= 0 : /kg/.test(wh) ? true : /lb/.test(wh) ? false : null;
  const secs = /sec|\(s\)/.test(h[c.dur] || '');
  const byKey = new Map(); let skipped = 0;
  for (const r of rows.slice(1)) {
    const at = i => (i >= 0 ? (r[i] || '').trim() : '');
    const start = parseWhen(at(c.date)), exn = at(c.ex), reps = parseInt(at(c.reps), 10);
    if (!start || !exn) continue;
    if (!(reps > 0)) { skipped++; continue; }
    let t = 'N';
    if (hevy) t = at(c.type).toLowerCase() === 'warmup' ? 'W' : 'N';
    else { const o = at(c.order).toUpperCase(); if (o.includes('REST')) continue; if (o === 'W') t = 'W'; }
    const key = (c.num >= 0 ? at(c.num) + '|' : '') + at(c.date) + '|' + at(c.name);
    if (!byKey.has(key)) { const end = hevy ? parseWhen(at(c.end)) : null; byKey.set(key, { start, name: at(c.name) || 'Workout', dur: hevy ? Math.max(0, (end || start) - start) : parseDurMs(at(c.dur), secs), notes: at(c.note), ex: [] }); }
    const w = byKey.get(key);
    let e = w.ex.find(x => x.name === exn); if (!e) w.ex.push(e = { name: exn, sets: [] });
    const wt = parseFloat(at(c.w).replace(',', '.')), rpe = parseFloat(at(c.rpe));
    e.sets.push({ w: isNaN(wt) || wt === 0 ? null : wt, r: reps, rpe: rpe >= 1 && rpe <= 10 ? rpe : null, t });
  }
  const workouts = [...byKey.values()].filter(w => w.ex.length).sort((a, b) => a.start - b.start);
  return { workouts, kgFile, skipped, source: hevy ? 'Hevy' : 'Strong', sets: workouts.reduce((n, w) => n + w.ex.reduce((m, e) => m + e.sets.length, 0), 0) };
}
let NAMES = null, IMP = null;
async function matchName(name) {
  NAMES ??= await fetch('strong-names.json').then(r => r.json()).catch(() => ({ known: {}, none: [] }));
  const key = name.trim().toLowerCase().replace(/\s+/g, ' ');
  if (NAMES.none.includes(key)) return null;
  const k = NAMES.known[key]; if (k && CAT.has(k)) return k;
  const exact = CAT_LIST.find(e => e.n.toLowerCase() === key); if (exact) return exact.id;
  const base = key.replace(/\s*\(.*\)$/, ''), eq = (key.match(/\(([^)]*)\)$/) || [])[1];
  const EQ = { barbell: 'barbell', dumbbell: 'dumbbell', cable: 'cable', machine: 'machine', 'smith machine': 'machine', kettlebell: 'kettlebells', bodyweight: 'body only', weighted: 'body only', assisted: 'machine', band: 'bands', 'ez bar': 'e-z curl bar' };
  const eqq = eq ? EQ[eq.split(' - ')[0].trim()] ?? eq : null;
  const hit = CAT_LIST.find(e => e.n.toLowerCase() === base && (!eqq || e.q === eqq)); if (hit) return hit.id;
  // Word match like the Android importer: every meaningful word present, sharing the main noun, same equipment when given.
  const FILL = new Set(['machine', 'cable', 'cables', 'dumbbell', 'dumbbells', 'barbell', 'smith', 'seated', 'standing', 'single', 'arm', 'one', 'the', 'with', 'and', 'bodyweight', 'weighted', 'band', 'banded', 'plate', 'loaded']);
  const sing = w => (w.endsWith('ss') ? w : w.replace(/s$/, ''));
  const words = base.split(/[^a-z]+/).filter(w => w.length > 2 && !FILL.has(w)).map(sing);
  if (!words.length) return null;
  // Equipment named in the words themselves ("Dumbbell Bench Press Close Grip", "Cable Chest Fly").
  const inName = [['dumbbell', 'dumbbell'], ['db', 'dumbbell'], ['cable', 'cable'], ['smith', 'machine'], ['machine', 'machine'], ['barbell', 'barbell'], ['kettlebell', 'kettlebells']].find(([k]) => base.split(/[^a-z]+/).includes(k))?.[1];
  const need = eqq ?? inName ?? null;
  const toks = n => new Set(n.toLowerCase().split(/[^a-z]+/).filter(Boolean).map(sing));
  const GENERIC = new Set(['press', 'row', 'curl', 'raise', 'fly', 'extension', 'squat', 'pull', 'push', 'pulldown', 'kickback']);
  if (words.length === 1 && GENERIC.has(words[0])) return null;
  const cands = CAT_LIST.filter(e => { const t = toks(e.n); return words.every(w => t.has(w)) && !t.has('stretch') && (!need || e.q === need) && (e.q !== 'bands' || /band/.test(base)); })
    .sort((a, b) => a.n.length - b.n.length);
  return cands[0]?.id ?? null;
}
async function previewImport(text) {
  const p = parseImport(text);
  if (!p || !p.workouts.length) { toast('No lifts found in that file'); return; }
  const names = [...new Set(p.workouts.flatMap(w => w.ex.map(e => e.name)))];
  const map = {}; for (const n of names) map[n] = await matchName(n);
  IMP = { p, map, kg: p.kgFile ?? kg() };
  showImport();
}
function showImport() {
  const { p, map } = IMP, names = Object.keys(map), matched = names.filter(n => map[n]).length;
  const f = p.workouts[0].start, l = p.workouts[p.workouts.length - 1].start;
  modal(`<div class="row"><h2 class="grow">Import from ${p.source}</h2><button class="link" data-act="closeModal">Cancel</button></div>
    <p class="stat" style="margin:10px 0 0">${p.workouts.length} workouts</p><p class="sub" style="margin:0">${p.sets.toLocaleString()} sets · ${dateStr(f)} – ${dateStr(l)}</p>
    <div class="row" style="margin:14px 0"><span class="grow">Weights in the file are</span>${['lb', 'kg'].map(u => `<button class="chip ${(IMP.kg ? 'kg' : 'lb') === u ? 'on' : ''}" data-act="impUnit" data-u="${u}">${u}</button>`).join('')}</div>
    <p class="sub">${matched} of ${names.length} exercises matched Lift's library. The rest come in as your own exercises with the same names.${p.skipped ? ` ${p.skipped} timed or distance sets (planks, runs) are left out.` : ''}</p>
    <div class="card list" style="padding:2px 14px;max-height:30dvh;overflow:auto">${names.map(n => `<div class="li" style="padding:8px 0"><span class="grow" style="font-size:15px">${esc(n)}</span><span class="cap" style="text-align:right;max-width:45%">${map[n] ? '→ ' + esc(exName(map[n])) : 'new'}</span></div>`).join('')}</div>
    <button class="btn" style="margin-top:14px" data-act="doImport">Import ${p.workouts.length} Workouts</button>
    <p class="cap" style="margin-top:8px">Workouts already in Lift (same start time) are skipped, so importing twice adds nothing. Sets before the top set that are under 75% of it become warm-ups.</p>`);
}
function doImport() {
  const { p, map } = IMP, toLb = v => (v == null ? null : IMP.kg ? v * LB_PER_KG : v);
  const custom = {};
  const idFor = n => { if (map[n]) return map[n]; if (custom[n]) return custom[n]; const ex = S.custom.find(c => c.n.toLowerCase() === n.toLowerCase()); if (ex) return custom[n] = ex.id; const id = 'c_' + uid(); S.custom.push({ id, n, q: '', p: [] }); return custom[n] = id; };
  let added = 0, dup = 0;
  for (const w of p.workouts) {
    if (S.workouts.some(x => Math.abs(x.start - w.start) < 120000)) { dup++; continue; }
    const ex = w.ex.map(e => {
      const top = Math.max(0, ...e.sets.filter(s => s.t === 'N').map(s => s.w ?? 0)), topAt = e.sets.findIndex(s => (s.w ?? 0) >= top);
      return { eid: idFor(e.name), sets: e.sets.map((s, i) => ({ w: toLb(s.w), r: s.r, rpe: s.rpe, t: s.t === 'N' && top > 0 && i < topAt && (s.w ?? 0) < top * .75 ? 'W' : s.t, done: true })) };
    });
    // Same rule as the Android importer: a workout left running (or with no time) gets ~2.5 min a set, 20 min to 2 h.
    const nSets = ex.reduce((n, e) => n + e.sets.length, 0);
    const dur = w.dur >= 60000 && w.dur <= 6 * 3600000 ? w.dur : Math.min(2 * 3600000, Math.max(20 * 60000, nSets * 150000));
    S.workouts.push({ id: uid(), name: w.name.trim(), start: w.start, end: w.start + dur, notes: w.notes, ex, src: p.source });
    added++;
  }
  save(true); closeModal(); IMP = null; render();
  toast(`Imported ${added} workout${added === 1 ? '' : 's'}${dup ? `, ${dup} already here` : ''}`);
}

// ─── Events ───
document.addEventListener('click', e => {
  const b = e.target.closest('[data-tab],[data-act]'); if (!b) return;
  unlockAudio();
  if (b.dataset.tab) { if (b.dataset.tab === tab && stack.length) { stack = []; render(); } else go(b.dataset.tab); return; }
  const d = b.dataset, a = d.act;
  const fromSheet = !!b.closest('#sheet');
  switch (a) {
    case 'back': if (editId) { editId = null; render(); } else pop(); break;
    case 'startEmpty': newWorkout(new Date().getHours() < 12 ? 'Morning Workout' : new Date().getHours() < 17 ? 'Afternoon Workout' : 'Evening Workout'); break;
    case 'openWorkout': openSheet(); break;
    case 'minimize': closeSheet(); render(); break;
    case 'startTpl': { const t = S.templates.find(x => x.id === d.id); if (S.active) { openSheet(); break; } newWorkout(t.name, []); t.ex.forEach(x => addExercise(x.eid)); break; }
    case 'repeat': { const w = S.workouts.find(x => x.id === d.id); if (S.active) { toast('Finish the current workout first'); break; } newWorkout(w.name, []); w.ex.forEach(x => addExercise(x.eid)); break; }
    case 'pickExercise': pickQ = ''; pickM = ''; openPicker(); break;
    case 'pickM': pickM = d.m; $('#pickM').querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.dataset.m === pickM)); fillPicker(); break;
    case 'pick': closeModal(); if (pickFor) { S.templates.find(x => x.id === pickFor)?.ex.push({ eid: d.id }); pickFor = null; save(); render(); } else addExercise(d.id); break;
    case 'customEx': { const id = 'c_' + uid(); S.custom.push({ id, n: pickQ.trim(), q: '', p: [] }); closeModal(); if (pickFor) { S.templates.find(x => x.id === pickFor)?.ex.push({ eid: id }); pickFor = null; save(); render(); } else addExercise(id); break; }
    case 'tpl': push({ k: 'tpl', id: d.id }); break;
    case 'newTpl': { const t = { id: uid(), name: 'New Template', ex: [] }; S.templates.push(t); save(); push({ k: 'tpl', id: t.id }); break; }
    case 'tAdd': pickFor = d.id; pickQ = ''; pickM = ''; openPicker(); break;
    case 'tUp': { const t = S.templates.find(x => x.id === d.id), i = +d.i; if (i > 0) [t.ex[i - 1], t.ex[i]] = [t.ex[i], t.ex[i - 1]]; save(); render(); break; }
    case 'tDel': { const t = S.templates.find(x => x.id === d.id); t.ex.splice(+d.i, 1); save(); render(); break; }
    case 'glossary': push({ k: 'glossary' }); break;
    case 'quizTopic': quizTopic = d.t; newQuiz(); render(); break;
    case 'copyW': { const w = S.workouts.find(x => x.id === d.id);
      const txt = `${w.name} · ${dateStr(w.start)} · ${dur(w.end - w.start)}\n` + w.ex.map(e => `${exName(e.eid)}\n` + e.sets.filter(x => x.t !== 'W').map(x => `  ${x.w != null ? wt(x.w) + ' ' + unit() + ' × ' : ''}${x.r ?? ''}${x.rpe ? ' @' + x.rpe : ''}`).join('\n')).join('\n') + `\nTotal: ${whole(volume(w))} ${unit()}`;
      navigator.clipboard?.writeText(txt).then(() => toast('Copied. Paste it anywhere.'), () => toast('Couldn\'t copy here')); break; }
    case 'tick': fillFromPlaceholder(+d.ei, +d.si); tickSet(+d.ei, +d.si); break;
    case 'addSet': { const sets = S.active.ex[+d.ei].sets, l = sets[sets.length - 1]; sets.push({ w: l?.w ?? null, r: l?.r ?? null, rpe: null, t: 'N', done: false }); save(); renderSheet(); break; }
    case 'setType': { const s = S.active.ex[+d.ei].sets[+d.si]; s.t = s.t === 'W' ? 'N' : 'W'; save(); renderSheet(); break; }
    case 'exMenu': modal(`<h2>${esc(exName(S.active.ex[+d.ei].eid))}</h2><div style="display:grid;gap:8px;margin-top:14px">
        ${isBarbell(S.active.ex[+d.ei].eid) ? `<button class="btn sec" data-act="warmup" data-ei="${d.ei}">Add Warm-up Sets</button>` : ''}<button class="btn sec" data-act="rpe" data-ei="${d.ei}">Rate Last Set (RPE)</button><button class="btn sec" data-act="delSet" data-ei="${d.ei}">Remove Last Set</button>
        <button class="btn sec" data-act="moveUp" data-ei="${d.ei}">Move Up</button><button class="btn sec" style="color:var(--acc)" data-act="delEx" data-ei="${d.ei}">Remove Exercise</button><button class="btn" data-act="closeModal">Close</button></div>`); break;
    case 'rpe': { const sets = S.active.ex[+d.ei].sets, s = [...sets].reverse().find(x => x.done) ?? sets[sets.length - 1]; modal(`<h2>How hard was it?</h2><p class="sub">10 = no reps left, 9 = one more, 8 = two more.</p><div class="row" style="flex-wrap:wrap;gap:8px;margin-top:10px">${[6, 7, 7.5, 8, 8.5, 9, 9.5, 10].map(v => `<button class="chip ${s.rpe === v ? 'on' : ''}" data-act="setRpe" data-ei="${d.ei}" data-si="${sets.indexOf(s)}" data-v="${v}">${v}</button>`).join('')}</div>`); break; }
    case 'warmup': {
      const e = S.active.ex[+d.ei], work = e.sets.find(x => x.t !== 'W' && x.w)?.w;
      if (!work) { closeModal(); toast('Enter your working weight first'); break; }
      const bar = kg() ? 20 * LB_PER_KG : 45, step = kg() ? 2.5 * LB_PER_KG : 5;
      const ramp = [[0, 10], [.4, 5], [.6, 3], [.8, 2]].map(([f, r]) => ({ w: f ? Math.max(bar, Math.round(work * f / step) * step) : bar, r }))
        .filter((x, i, a) => x.w < work - 1 && (i === 0 || x.w > a[i - 1].w + 1));
      e.sets = [...ramp.map(x => ({ w: x.w, r: x.r, rpe: null, t: 'W', done: false })), ...e.sets.filter(x => x.t !== 'W')];
      save(); closeModal(); renderSheet(); toast(`${ramp.length} warm-up sets added`); break;
    }
    case 'cal': calOff = Math.min(0, calOff + +d.d); render(); break;
    case 'edit': editId = d.id; render(); scrollTo(0, 0); break;
    case 'editDone': editId = null; render(); break;
    case 'eType': { const w = S.workouts.find(x => x.id === editId), x = w.ex[+d.ei].sets[+d.si]; x.t = x.t === 'W' ? 'N' : 'W'; save(); render(); break; }
    case 'eDel': { const w = S.workouts.find(x => x.id === editId); w.ex[+d.ei].sets.splice(+d.si, 1); w.ex = w.ex.filter(e => e.sets.length); save(); render(); break; }
    case 'setRpe': S.active.ex[+d.ei].sets[+d.si].rpe = +d.v; save(); closeModal(); renderSheet(); toast('RPE ' + d.v + ' logged'); break;
    case 'delSet': { const sets = S.active.ex[+d.ei].sets; if (sets.length > 1) sets.pop(); save(); closeModal(); renderSheet(); break; }
    case 'moveUp': { const i = +d.ei; if (i > 0) { const x = S.active.ex; [x[i - 1], x[i]] = [x[i], x[i - 1]]; } save(); closeModal(); renderSheet(); break; }
    case 'delEx': S.active.ex.splice(+d.ei, 1); save(); closeModal(); renderSheet(); break;
    case 'plates': { const sets = S.active.ex[+d.ei].sets, s = sets.find(x => !x.done && x.w) ?? sets.find(x => x.w); showPlates(s?.w ?? (kg() ? 60 * LB_PER_KG : 135)); break; }
    case 'finish': finishWorkout(); break;
    case 'askDiscard': modal(`<h2>Discard this workout?</h2><p class="sub">Every set in it will be deleted.</p><div style="display:grid;gap:8px;margin-top:14px"><button class="btn" data-act="discard">Discard</button><button class="btn sec" data-act="closeModal">Keep It</button></div>`); break;
    case 'discard': S.active = null; S.rest = null; save(true); closeModal(); closeSheet(); runRest(); releaseWake(); render(); break;
    case 'rest': if (S.rest) { S.rest.end += +d.d * 1000; S.rest.total = Math.max(1, S.rest.total + +d.d); save(); runRest(); } break;
    case 'skipRest': S.rest = null; save(); runRest(); renderMini(); break;
    case 'readFact': closeSheet(); stack = []; tab = 'study'; push({ k: 'article', id: d.id }); watchRead(d.id); break;
    case 'workout': if (fromSheet) closeSheet(); push({ k: 'workout', id: d.id }); break;
    case 'exercise': if (fromSheet) closeSheet(); closeModal(); push({ k: 'exercise', id: d.id }); break;
    case 'askDelete': modal(`<h2>Delete this workout?</h2><p class="sub">This can't be undone unless you have a backup.</p><div style="display:grid;gap:8px;margin-top:14px"><button class="btn" data-act="delWorkout" data-id="${d.id}">Delete</button><button class="btn sec" data-act="closeModal">Cancel</button></div>`); break;
    case 'delWorkout': S.workouts = S.workouts.filter(w => w.id !== d.id); save(true); closeModal(); pop(); toast('Workout deleted'); break;
    case 'saveTpl': { const w = S.workouts.find(x => x.id === d.id); S.templates.push({ id: uid(), name: w.name, ex: w.ex.map(e => ({ eid: e.eid })) }); save(true); closeModal(); toast('Saved as a template'); render(); break; }
    case 'delTpl': S.templates = S.templates.filter(t => t.id !== d.id); save(true); if (stack[stack.length - 1]?.p.k === 'tpl') pop(); else render(); break;
    case 'article': closeModal(); push({ k: 'article', id: d.id }); watchRead(d.id); break;
    case 'save': { const i = S.saved.indexOf(d.id); i >= 0 ? S.saved.splice(i, 1) : S.saved.push(d.id); save(); const y = scrollY; render(); scrollTo(0, y); watchRead(d.id); break; }
    case 'topic': studyTopic = d.t; $('#app').querySelectorAll('[data-act=topic]').forEach(c => c.classList.toggle('on', c.dataset.t === studyTopic)); fillStudy(); break;
    case 'quiz': newQuiz(); push({ k: 'quiz' }); break;
    case 'answer': if (Q.pick < 0) { const q = Q.qs[Q.i]; Q.pick = +d.i;
      if (Q.pick === q.k) { Q.score++; S.missed = S.missed.filter(t => t !== q.t); } else if (!S.missed.includes(q.t)) S.missed.push(q.t);
      if (Q.i === Q.qs.length - 1) S.quizBest = Math.max(S.quizBest, Q.score); save(); render(); } break;
    case 'quizReview': newQuiz(true); push({ k: 'quiz' }); break;
    case 'quizNext': Q.i++; Q.pick = -1; render(); scrollTo(0, 0); break;
    case 'quizAgain': newQuiz(); render(); break;
    case 'units': S.units = d.u; save(); render(); break;
    case 'restSec': S.restSec = +d.s; save(); render(); break;
    case 'goal': S.weekGoal = +d.n; save(); render(); break;
    case 'toggle': S[d.k] = !S[d.k]; save(); render(); break;
    case 'export': exportBackup(); break;
    case 'copyBackup': navigator.clipboard?.writeText(backupText()).then(() => toast('Backup copied. Paste it in Notes to keep it.'), () => toast('Couldn\'t copy here')); break;
    case 'closeModal': closeModal(); pickFor = null; break;
    case 'impUnit': IMP.kg = d.u === 'kg'; showImport(); break;
    case 'doImport': doImport(); break;
    case 'undoImport': S.workouts = S.workouts.filter(w => !w.src); save(true); closeModal(); render(); toast('Imported workouts removed'); break;
    case 'askUndoImport': modal(`<h2>Remove imported workouts?</h2><p class="sub">This removes the ${S.workouts.filter(w => w.src).length} workouts that came from Strong or Hevy. Workouts logged in Lift stay.</p><div style="display:grid;gap:8px;margin-top:14px"><button class="btn" data-act="undoImport">Remove Them</button><button class="btn sec" data-act="closeModal">Keep</button></div>`); break;
  }
});
$('#mini').addEventListener('click', () => openSheet());
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.ew && editId) {
    const w = S.workouts.find(x => x.id === editId); if (!w) return;
    if (t.dataset.ew === 'name') w.name = t.value; else if (t.dataset.ew === 'notes') w.notes = t.value;
    else { const x = w.ex[+t.dataset.ei].sets[+t.dataset.si], v = t.value.replace(',', '.'); if (t.dataset.ew === 'w') x.w = v === '' ? null : fromShow(parseFloat(v)); else x.r = parseInt(v, 10) || null; }
    save(); return;
  }
  if (t.id === 'glossQ') { glossQ = t.value; fillGloss(); }
  if (t.id === 'histQ') { histQ = t.value; clearTimeout(histT); histT = setTimeout(() => { const pos = t.selectionStart; render(); const n = $('#histQ'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 250); }
  if (t.dataset.tn) { const tp = S.templates.find(x => x.id === t.dataset.tn); if (tp) { tp.name = t.value; save(); } }
  if (t.id === 'exQ') { exQ = t.value; fillExList(); }
  if (t.id === 'studyQ') { studyQ = t.value; fillStudy(); }
  if (t.id === 'pName') { S.name = t.value.trim().slice(0, 40); save(); }
  if (t.id === 'pBw') { const v = parseFloat(t.value.replace(',', '.')); if (v > 0) logBw(fromShow(v)); save(); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'importFile' && e.target.files[0]) e.target.files[0].text().then(importBackup);
  if (e.target.id === 'csvFile' && e.target.files[0]) { e.target.files[0].text().then(previewImport); e.target.value = ''; }
});
// After each render, fill the lists that depend on search fields.
const baseRender = render;
render = function () { baseRender(); fillExList(); fillStudy(); fillGloss(); };

// ─── Boot ───
render();
loadData().then(() => { render(); if (S.active) { renderMini(); } if (S.rest) runRest(); }).catch(() => { $('#app').innerHTML = head('Lift', 'Couldn\'t load the exercise library. Check your connection and reopen the app.'); });
if ('serviceWorker' in navigator) { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {} }
}
