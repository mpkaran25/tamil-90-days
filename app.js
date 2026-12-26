{
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const main = $('#main');

/* ---------- course ---------- */
const WEEKS = window.COURSE.map((w, wi) => ({...w,
  talk: w.talk.split('\n').map(l => { const [who, ta, tr, en] = l.split('|'); return {who, ta, tr, en}; }),
  lessons: w.lessons.map(([title, body], li) => ({id: `${wi}-${li}`, wi, li, title,
    items: body.split('\n').map((l, i) => { const [ta, tr, en] = l.split('|'); return {id: `${wi}-${li}-${i}`, ta, tr, en}; })}))}));
const LESSONS = WEEKS.flatMap(w => w.lessons), ITEMS = LESSONS.flatMap(l => l.items);
const byId = Object.fromEntries(ITEMS.map(i => [i.id, i])), lessonById = Object.fromEntries(LESSONS.map(l => [l.id, l]));
const TOTAL = LESSONS.length;

/* ---------- dates: whole local days ---------- */
const dayOf = (d = new Date()) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
const dateOf = n => { const u = new Date(n * 864e5); return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate()); };
const nice = n => dateOf(n).toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric'});
const iso = n => new Date(n * 864e5).toISOString().slice(0, 10);
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], RR = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/* ---------- saved state ---------- */
const KEY = 'tamil90.v1', SESS = 'tamil90.session';
const store = {get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} }};
const fresh = () => ({epoch: 0, plan: {start: null, days: [1, 2, 3, 4, 5, 6], time: '19:30', minutes: 20, at: 0}, done: {}, cards: {}, log: {}, ticks: {}});
const norm = s => { const f = fresh(); return s && typeof s === 'object' ? {...f, ...s, plan: {...f.plan, ...s.plan}} : f; };
// Merging is order-independent, so a phone and a laptop can both study without losing anything.
function merge(a, b) {
  a = norm(a); b = norm(b);
  if (a.epoch !== b.epoch) return a.epoch > b.epoch ? a : b;
  const o = {epoch: a.epoch, plan: a.plan.at >= b.plan.at ? a.plan : b.plan, done: {...a.done}, cards: {...a.cards}, log: {...a.log}, ticks: {...a.ticks}};
  for (const k in b.done) o.done[k] = Math.min(o.done[k] ?? Infinity, b.done[k]);
  for (const k in b.cards) if (!o.cards[k] || b.cards[k][2] > o.cards[k][2]) o.cards[k] = b.cards[k];
  for (const k in b.log) o.log[k] = [0, 1, 2].map(i => Math.max(o.log[k]?.[i] || 0, b.log[k][i] || 0));
  for (const k in b.ticks) if (!o.ticks[k] || b.ticks[k][1] > o.ticks[k][1]) o.ticks[k] = b.ticks[k];
  return o;
}
let S = norm(store.get(KEY));
function save() { store.set(KEY, S); }
function showSave() { const e = $('#saved'); if (e) e.textContent = 'Progress is kept on this device, in this browser.'; }
try { navigator.storage?.persist?.(); } catch {}
// Another open tab may have studied too: combine rather than overwrite.
addEventListener('storage', e => { if (e.key === KEY && e.newValue) { S = merge(S, JSON.parse(e.newValue)); if (!sess && view() === 'today') render(); } });

/* ---------- progress sums ---------- */
const isDone = l => l.id in S.done, doneCount = () => LESSONS.filter(isDone).length, nextLesson = () => LESSONS.find(l => !isDone(l));
const due = () => { const t = dayOf(); return ITEMS.filter(i => S.cards[i.id] && S.cards[i.id][1] <= t).sort((a, b) => S.cards[a.id][1] - S.cards[b.id][1]); };
const studied = n => (S.log[n]?.[0] || 0) > 0;
function streak() { // days you didn't plan to study never break it
  let n = 0, d = dayOf(); if (!studied(d)) d--;
  for (let i = 0; i < 400; i++, d--) { if (studied(d)) n++; else if (S.plan.days.includes(dateOf(d).getDay())) break; }
  return n;
}
function pace() {
  const t = dayOf(), n = doneCount(), start = S.plan.start ?? t, gone = Math.max(0, t - start);
  const want = Math.min(TOTAL, Math.floor(gone / 7) * 5 + Math.min(5, gone % 7)), left = TOTAL - n;
  return {day: Math.max(1, t - start + 1), diff: n - want, finish: t + Math.ceil(left / S.plan.days.length * 7), goal: start + 90, left};
}
function log(sec, items, talks = 0) { const d = dayOf(), l = S.log[d] || [0, 0, 0]; S.log[d] = [l[0] + Math.round(sec), l[1] + items, l[2] + talks]; if (S.plan.start == null) S.plan = {...S.plan, start: d, at: Date.now()}; }

/* ---------- sound ---------- */
const icon = {say: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a9 9 0 0 1 0 12"/></svg>', mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>'};
const sayBtn = ta => `<button class="say" data-say="${esc(ta)}" aria-label="Listen">${icon.say}</button>`;
const voice = () => { try { return speechSynthesis.getVoices().find(v => /^ta\b|^ta[-_]/i.test(v.lang)); } catch { return null; } };
try { speechSynthesis.getVoices(); } catch {}
let toastT; const toast = m => { $('#toast').textContent = m; clearTimeout(toastT); toastT = setTimeout(() => $('#toast').textContent = '', 4500); };
function speak(ta, quiet) {
  const v = voice();
  if (v) { const u = new SpeechSynthesisUtterance(ta); u.voice = v; u.lang = v.lang; u.rate = .8; speechSynthesis.cancel(); speechSynthesis.speak(u); return; }
  if (!quiet) toast('No Tamil voice here. Add Tamil in your device’s text-to-speech settings, or read the English spelling aloud.');
}
document.addEventListener('click', e => { const b = e.target.closest('[data-say]'); if (b) { e.preventDefault(); speak(b.dataset.say); } });
const SR = window.SpeechRecognition || window.webkitSpeechRecognition; let micOff = !SR, rec = null;
function listen(btn, cb) {
  if (rec) { rec.stop(); return; }
  const r = rec = new SR(); r.lang = 'ta-IN'; r.interimResults = false; btn.setAttribute('aria-pressed', true); btn.querySelector('span').textContent = 'Listening…';
  r.onresult = e => cb(e.results[0][0].transcript);
  r.onerror = e => { if (/not-allowed|service|audio-capture|language/.test(e.error)) { micOff = true; btn.hidden = true; toast('Voice input isn’t available here. Say it aloud and mark yourself instead.'); } else toast('I didn’t catch that. Try once more.'); };
  r.onend = () => { rec = null; btn.setAttribute('aria-pressed', false); btn.querySelector('span').textContent = 'Speak'; };
  try { r.start(); } catch { rec = null; }
}
const micBtn = id => micOff ? '' : `<button class="mic" id="${id}" type="button">${icon.mic}<span>Speak</span></button>`;
function alike(a, b) { const c = s => s.replace(/[\s?!.,…]/g, ''); a = c(a); b = c(b); const p = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { let q = p[0]; p[0] = i; for (let j = 1; j <= b.length; j++) { const t = p[j]; p[j] = Math.min(p[j] + 1, p[j - 1] + 1, q + (a[i - 1] !== b[j - 1])); q = t; } } return 1 - p[b.length] / Math.max(a.length, b.length, 1); }

/* ---------- kolam: 60 dots, one line-loop per lesson ---------- */
const DOTS = [2, 4, 6, 8, 10, 10, 8, 6, 4, 2].flatMap((n, r) => Array.from({length: n}, (_, c) => [c - (n - 1) / 2, r - 4.5]));
DOTS.sort((a, b) => Math.round((Math.hypot(...a) - Math.hypot(...b)) * 100) || Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
const has = new Set(DOTS.map(String));
const tile = ([x, y]) => { const E = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([a, b]) => ({a, b, open: has.has(String([x + a, y + b]))}));
  return E.map((p, i) => { const q = E[(i + 1) % 4], m = [x + (p.a + q.a) / 4, y + (p.b + q.b) / 4];
    const half = (e, o) => e.open ? [[x + e.a / 2, y + e.b / 2]] : [[m[0] + (e.a - o.a) * .2, m[1] + (e.b - o.b) * .2], [x + e.a * .45, y + e.b * .45]];
    const A = half(p, q), B = half(q, p), end = A[A.length - 1];
    return `M${end}` + (A[1] ? `Q${A[0]} ${m}` : `L${m}`) + (B[1] ? `Q${B[0]} ${B[1]}` : `L${B[0]}`); }).join(''); };
const TILES = DOTS.map(tile);
const kolam = fresh => { const n = doneCount(); return `<svg id="kolam" viewBox="-5.2 -5.2 10.4 10.4" role="img" aria-label="Kolam drawing, ${n} of ${TOTAL} loops drawn">${DOTS.map((d, i) => `<circle cx="${d[0]}" cy="${d[1]}" r="${i === n ? .13 : .085}" class="${i === n ? 'next' : ''}"/>`).join('')}${TILES.slice(0, n).map((d, i) => `<path d="${d}"${fresh && i === n - 1 ? ' class="new"' : ''}/>`).join('')}</svg>`; };

/* ---------- lesson player ---------- */
let sess = store.get(SESS); if (sess && (Date.now() - sess.at > 6 * 36e5 || !sess.q?.length)) sess = null;
const mix = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const tokens = i => i.tr.replace(/[?!.,…]/g, '').split(/\s+/).filter(Boolean);
function step(kind, id, pool) {
  const it = byId[id]; if (kind === 'order' && tokens(it).length < 3) kind = 'recall';
  const s = {kind, id};
  if (kind === 'mean' || kind === 'hear' || kind === 'pick') s.opts = mix([id, ...mix(pool.filter(x => x !== id)).slice(0, 3)]);
  if (kind === 'order') s.opts = mix(tokens(it));
  return s;
}
function start(lesson, reviews) {
  const q = [], known = ITEMS.filter(i => S.cards[i.id]).map(i => i.id);
  reviews.forEach(r => { const b = S.cards[r.id][0]; q.push(step(b < 2 ? 'mean' : b < 3 ? 'hear' : b < 4 ? 'order' : 'recall', r.id, known.length > 3 ? known : ITEMS.slice(0, 20).map(i => i.id))); });
  if (lesson) { const ids = lesson.items.map(i => i.id);
    for (let i = 0; i < ids.length; i += 3) { const g = ids.slice(i, i + 3); g.forEach(id => q.push({kind: 'learn', id})); mix(g).forEach(id => q.push(step('mean', id, ids))); }
    mix(ids).forEach((id, i) => q.push(step(['hear', 'pick', 'order'][i % 3], id, ids))); mix(ids).slice(0, 4).forEach(id => q.push({kind: 'recall', id})); }
  sess = {lesson: lesson?.id ?? null, q, i: 0, right: 0, asked: 0, first: {}, sec: 0, at: Date.now()}; tick = Date.now(); keep(); render(); scrollTo(0, 0);
}
let tick = Date.now(); const keep = () => store.set(SESS, sess);
const playable = () => { const n = nextLesson(); start(n, due().slice(0, 10)); };
function answer(ok) { const s = sess.q[sess.i]; if (s.ans != null) return; s.ans = ok; sess.asked++; if (ok) sess.right++; if (!(s.id in sess.first)) sess.first[s.id] = ok; if (!ok) { const {ans, got, opts, ...r} = s; sess.q.push(opts ? {...r, opts: mix(opts)} : r); } keep(); render(); $('#next')?.focus(); }
function advance() { sess.sec += Math.min(45, (Date.now() - tick) / 1000); tick = Date.now(); sess.i++; if (sess.i >= sess.q.length) return finish(); keep(); render(); scrollTo(0, 0); auto(); }
const auto = () => { const s = sess?.q[sess.i]; if (s && (s.kind === 'learn' || s.kind === 'hear')) speak(byId[s.id].ta, true); };
const GAP = [1, 1, 3, 7, 16, 35];
function finish() {
  const t = dayOf(), now = Date.now();
  for (const id in sess.first) { const c = S.cards[id]; const b = !sess.first[id] ? 1 : c ? Math.min(5, c[0] + (c[1] <= t ? 1 : 0)) : 1; S.cards[id] = [b, c && sess.first[id] && c[1] > t ? c[1] : t + GAP[b], now]; }
  const newly = sess.lesson && !(sess.lesson in S.done); if (sess.lesson) S.done[sess.lesson] ??= now;
  log(Math.max(sess.sec, 1), Object.keys(sess.first).length);
  const r = {right: sess.right, asked: sess.asked, lesson: sess.lesson, newly}; sess = null; store.set(SESS, null); save(); finished(r); scrollTo(0, 0);
}
function finished(r) { document.body.classList.remove('playing');
  const l = lessonById[r.lesson], last = l?.li === 4;
  main.innerHTML = `<section class="band floor"><div class="in hero"><div><h1>${r.newly ? `Loop ${doneCount()} of ${TOTAL} drawn` : 'Review done'}</h1><p>You got ${r.right} of ${r.asked} right. ${l ? 'Tomorrow’s review will bring these phrases back.' : 'The ones you missed come back tomorrow.'}</p><div class="row">${last ? `<a class="btn main" href="#talk" data-scene="${l.wi}">Have this week’s conversation</a>` : ''}<a class="btn${last ? '' : ' main'}" href="#today" data-home>Done for now</a></div></div>${kolam(r.newly)}</div></section>`;
}
function player() {
  const s = sess.q[sess.i], it = byId[s.id], a = s.ans != null, pct = sess.i / sess.q.length * 100;
  const word = `<div class="big" lang="ta">${esc(it.ta)}</div><div class="tr">${esc(it.tr)}</div>`;
  const opt = (id, txt, lang) => `<button data-opt="${id}" ${a ? 'disabled' : ''} class="${a && id === s.id ? 'ok' : a && id === s.got ? 'no' : ''}"${lang ? ' lang="ta"' : ''}>${txt}</button>`;
  let h = '';
  if (s.kind === 'learn') h = `<h2>New phrase</h2><div class="card">${word}<div class="en">${esc(it.en)}</div>${sayBtn(it.ta)}</div><p class="soft">Listen, then say it aloud twice.</p><button class="main" id="next">Next</button>`;
  if (s.kind === 'mean') h = `<h2>What does this mean?</h2><div class="card">${word}${sayBtn(it.ta)}</div><div class="opts">${s.opts.map(o => opt(o, esc(byId[o].en))).join('')}</div>`;
  if (s.kind === 'hear') h = `<h2>Listen. What did you hear?</h2><div class="card">${sayBtn(it.ta)}${a || s.peek ? word : `<button class="ghost" id="peek">Can’t hear it? Show the words</button>`}</div><div class="opts">${s.opts.map(o => opt(o, esc(byId[o].en))).join('')}</div>`;
  if (s.kind === 'pick') h = `<h2>How do you say it?</h2><div class="card"><div class="big">${esc(it.en)}</div></div><div class="opts">${s.opts.map(o => opt(o, `<span>${esc(byId[o].tr)} <span class="soft" lang="ta">${esc(byId[o].ta)}</span></span>`)).join('')}</div>`;
  if (s.kind === 'order') { const g = s.got || []; h = `<h2>Put the words in order</h2><div class="card"><div class="en">${esc(it.en)}</div></div><div class="slot row" aria-label="Your sentence">${g.map((o, n) => `<button data-un="${n}" ${a ? 'disabled' : ''}>${esc(s.opts[o])}</button>`).join('')}</div><div class="row">${s.opts.map((w, n) => g.includes(n) ? '' : `<button data-tok="${n}">${esc(w)}</button>`).join('')}</div>`; }
  if (s.kind === 'recall') h = `<h2>Say this in Tamil</h2><div class="card"><div class="big">${esc(it.en)}</div>${s.heard ? `<p>Heard: <span lang="ta">${esc(s.heard)}</span></p>` : ''}${s.show ? word + sayBtn(it.ta) : ''}</div>${a ? '' : s.show ? `<p>${s.heard && alike(s.heard, it.ta) > .7 ? 'That sounds like a match. ' : ''}Did you say it?</p><div class="row"><button class="main" id="yes">I had it</button><button id="no">Not yet</button></div>` : `<div class="row"><button class="main" id="show">Show the answer</button>${micBtn('mic')}</div>`}`;
  if (a) h += `<div class="fb ${s.ans ? 'ok' : 'no'}" role="status"><b>${s.ans ? 'Correct' : s.kind === 'recall' ? 'It will come back shortly' : 'Not quite'}</b><span><span lang="ta">${esc(it.ta)}</span> (${esc(it.tr)}): ${esc(it.en)}</span></div><button class="main" id="next">Next</button>`;
  main.innerHTML = `<section class="band"><div class="pane"><div><div class="row" style="justify-content:space-between"><span class="soft">${sess.lesson ? esc(lessonById[sess.lesson].title) : 'Review'}</span><button class="ghost" id="quit">Leave lesson</button></div><div class="bar" role="progressbar" aria-label="Lesson progress" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div></div>${h}</div></section>`;
  const on = (q, f) => $(q)?.addEventListener('click', f);
  on('#next', advance); on('#quit', () => { pause(); render(); }); on('#peek', () => { s.peek = 1; render(); });
  on('#show', () => { s.show = 1; render(); speak(it.ta, true); }); on('#yes', () => answer(true)); on('#no', () => answer(false));
  on('#mic', e => { const me = s; listen(e.currentTarget, t => { me.heard = t; me.show = 1; if (sess) { keep(); render(); } }); });
  $$('[data-opt]').forEach(b => b.onclick = () => { s.got = b.dataset.opt; answer(s.got === s.id); });
  $$('[data-tok]').forEach(b => b.onclick = () => { s.got = [...(s.got || []), +b.dataset.tok]; if (s.got.length === s.opts.length) answer(s.got.map(n => s.opts[n]).join(' ') === tokens(it).join(' ')); else render(); });
  $$('[data-un]').forEach(b => b.onclick = () => { s.got.splice(+b.dataset.un, 1); render(); });
}

/* ---------- views ---------- */
const V = {};
V.today = () => {
  const n = doneCount(), l = nextLesson(), d = due().length, p = pace(), t = dayOf(), begun = S.plan.start != null, sun = t - (dateOf(t).getDay() + 6) % 7, today = studied(t);
  const week = Array.from({length: 7}, (_, i) => sun + i), wkLes = Object.values(S.done).filter(x => dayOf(new Date(x)) >= sun).length, wkTalk = week.reduce((a, x) => a + (S.log[x]?.[2] || 0), 0), mins = Math.floor((S.log[t]?.[0] || 0) / 60);
  const held = store.get(SESS), old = held?.q?.length && Date.now() - held.at < 6 * 36e5 ? held : null;
  const words = !begun ? 'Twelve weeks of short daily lessons in the Tamil people actually speak. Each lesson you finish draws one loop of this kolam.' : !l ? 'All 60 lessons are done. Keep your reviews and conversations going.' : p.diff >= 0 ? (p.diff ? `You’re ${p.diff} ${p.diff > 1 ? 'lessons' : 'lesson'} ahead of the 90-day plan.` : 'You’re on pace for your 90 days.') : `You’re ${-p.diff} ${p.diff < -1 ? 'lessons' : 'lesson'} behind plan. Do two on a free day to catch up.`;
  const wi = l ? l.wi : 11, bar = (v, m) => `<div class="bar"><i style="width:${Math.min(100, v / m * 100)}%"></i></div>`;
  main.innerHTML = `<section class="band floor"><div class="in hero"><div><h1>${!begun ? 'Speak Tamil in three months' : `Day ${p.day}${p.day <= 90 ? ' of 90' : ''}`}</h1><p>${words}</p>
  <button class="main" id="go">${old ? `Continue: ${esc(old.lesson ? lessonById[old.lesson].title : 'review')}` : !l ? (d ? 'Review phrases' : 'Practise ten phrases') : `${today ? 'Next lesson' : 'Start today’s lesson'}: ${esc(l.title)}`}</button>
  ${l && d ? `<button class="ghost" id="rev" style="text-decoration:underline;padding-left:0">Only review ${d} due ${d > 1 ? 'phrases' : 'phrase'}</button>` : ''}
  <ul class="week7" aria-label="This week">${week.map(x => `<li class="${studied(x) ? 'on' : ''} ${x === t ? 'now' : ''}"><i>${studied(x) ? '✓' : ''}</i>${DAYS[dateOf(x).getDay()]}</li>`).join('')}</ul></div>${kolam()}</div></section>
  <section class="band"><div class="in stack"><h2>This week’s goals</h2><div class="nums"><div><b>${wkLes} / 5</b>lessons${bar(wkLes, 5)}</div><div><b>${mins} / ${S.plan.minutes}</b>minutes today${bar(mins, S.plan.minutes)}</div><div><b>${wkTalk} / 1</b>conversation${bar(wkTalk, 1)}</div></div>
  <p class="soft">${streak() ? `${streak()}-day streak. Rest days don’t break it. ` : ''}<span id="saved"></span></p></div></section>
  <section class="band tint"><div class="in two"><div class="stack"><h2>Week ${wi + 1}: ${esc(WEEKS[wi].title)}</h2><p>By the end you can: ${esc(WEEKS[wi].goal[0].toLowerCase() + WEEKS[wi].goal.slice(1))}.</p><p class="soft">${esc(WEEKS[wi].note)}</p></div><div class="stack" style="align-content:start;justify-items:start"><h3>This week’s conversation</h3><p>${esc(WEEKS[wi].scene)}</p><a class="btn" href="#talk" data-scene="${wi}">Open the conversation</a>${begun ? '' : '<a href="#goals">Choose your study days and reminders</a>'}</div></div></section>`;
  $('#go').onclick = () => old ? (sess = old, tick = Date.now(), render()) : l ? playable() : start(null, d ? due().slice(0, 15) : mix(ITEMS.filter(i => S.cards[i.id])).slice(0, 10)); if ($('#rev')) $('#rev').onclick = () => start(null, due().slice(0, 20)); showSave();
};
V.lessons = () => {
  const cur = nextLesson()?.wi ?? 11;
  main.innerHTML = `<section class="band"><div class="in"><h1>Twelve weeks, sixty lessons</h1><p class="soft" style="margin:10px 0 20px">Go in order if you’re new. If you know some Tamil, open any lesson.</p>${WEEKS.map((w, i) => { const n = w.lessons.filter(isDone).length; return `<details class="wk" ${i === cur ? 'open' : ''}><summary><span class="n">${i + 1}</span><span><h3>${esc(w.title)}</h3><span class="soft">${esc(w.goal)}</span></span><span>${n} / 5</span></summary><div class="body"><p>${esc(w.note)}</p><div>${w.lessons.map(l => `<button class="les ${isDone(l) ? 'done' : ''}" data-les="${l.id}"><span>${esc(l.title)}</span><span class="small">${isDone(l) ? 'Done, repeat' : l.items.length + ' phrases'}</span></button>`).join('')}<a class="btn les" href="#talk" data-scene="${i}"><span>Conversation</span><span class="small">Practise aloud</span></a></div></div></details>`; }).join('')}</div></section>`;
  $$('[data-les]').forEach(b => b.onclick = () => start(lessonById[b.dataset.les], []));
};
V.phrases = () => {
  main.innerHTML = `<section class="band"><div class="in stack"><h1>Phrasebook</h1><p class="soft">Search all ${ITEMS.length} phrases in English, Tamil or English spelling. Written with AI help and not yet reviewed by a native speaker, so check anything important.</p><label class="f">Search<input id="find" type="search" placeholder="water, vanakkam, price…"></label><div id="hits"></div></div></section>
  <section class="band tint"><div class="in stack"><h2>How the spelling sounds</h2><div class="two"><ul>${[['aa, ee, oo', 'Hold it about twice as long: paal sounds like “pahl”'], ['zh', 'Curl the tongue back, between R and L: pazham'], ['Double letters', 'Hold the consonant: pathu, not padhu']].map(x => `<li class="line"><div><b>${x[0]}</b>${x[1]}</div></li>`).join('')}</ul><ul>${[['th, dh', 'Tongue touches the teeth: thambi, idhu. Never the English “th”'], ['t, d', 'Curl the tongue tip back: veedu, ettu'], ['e, o', 'Short or long. Follow the audio']].map(x => `<li class="line"><div><b>${x[0]}</b>${x[1]}</div></li>`).join('')}</ul></div>
  <h2>Letters</h2><p>You can finish the course without reading Tamil. To learn the script, pick a consonant and see how each vowel changes it.</p><label class="f" style="max-width:260px">Consonant<select id="cons">${CONS.map(([c, r], i) => `<option value="${i}">${c} (${r})</option>`).join('')}</select></label><div class="grid" id="letters"></div></div></section>`;
  const hits = () => { const q = $('#find').value.trim().toLowerCase(), r = ITEMS.filter(i => !q || (i.en + ' ' + i.tr + ' ' + i.ta).toLowerCase().includes(q)), shown = r.slice(0, q ? 60 : 8);
    $('#hits').innerHTML = shown.map(i => `<div class="line">${sayBtn(i.ta)}<div><b lang="ta">${esc(i.ta)}</b><span class="tr">${esc(i.tr)}</span><br>${esc(i.en)}</div></div>`).join('') + (r.length > shown.length ? `<p class="soft" style="padding-top:12px">${r.length - shown.length} more. Search to narrow the list.</p>` : r.length ? '' : '<p>No phrase matches. Try one simpler word.</p>'); };
  const letters = () => { const [c, r] = CONS[$('#cons').value]; $('#letters').innerHTML = VOW.map(([v, m, s]) => `<button data-say="${c ? c + m : v}" lang="ta">${c ? c + m : v}<small>${(c ? r : '') + s}</small></button>`).join(''); };
  $('#find').oninput = hits; $('#cons').onchange = letters; hits(); letters();
};
const VOW = [['அ', '', 'a'], ['ஆ', 'ா', 'aa'], ['இ', 'ி', 'i'], ['ஈ', 'ீ', 'ee'], ['உ', 'ு', 'u'], ['ஊ', 'ூ', 'oo'], ['எ', 'ெ', 'e'], ['ஏ', 'ே', 'ē'], ['ஐ', 'ை', 'ai'], ['ஒ', 'ொ', 'o'], ['ஓ', 'ோ', 'ō'], ['ஔ', 'ௌ', 'au']];
const CONS = [['', 'vowels alone'], ...'க k|ங ng|ச ch or s|ஞ ny|ட t or d|ண n, tongue back|த th|ந n, on the teeth|ப p|ம m|ய y|ர r|ல l|வ v|ழ zh|ள l, tongue back|ற r, stronger|ன n'.split('|').map(x => [x[0], x.slice(2)])];
CONS[0][0] = '';

/* ---------- conversation ---------- */
let scene = null;
V.talk = () => {
  const cur = scene ?? nextLesson()?.wi ?? 11, w = WEEKS[cur];
  main.innerHTML = `<section class="band floor"><div class="in stack"><h1>Talk</h1><label class="f" style="max-width:420px">Situation<select id="scene">${WEEKS.map((x, i) => `<option value="${i}" ${i === cur ? 'selected' : ''}>Week ${i + 1}: ${esc(x.title)}</option>`).join('')}</select></label><p>${esc(w.scene)}</p></div></section>
  <section class="band"><div class="in two"><div class="stack" style="align-content:start"><h2>Read it through first</h2><p class="soft">Play each line and say it back.</p><div class="chat">${w.talk.map(m => `<div class="msg ${m.who === 'You' ? 'me' : ''}"><div class="row">${sayBtn(m.ta)}<div><span class="small">${esc(m.who)}</span><b lang="ta">${esc(m.ta)}</b>${esc(m.tr)}<br><span class="small">${esc(m.en)}</span></div></div></div>`).join('')}</div><button id="read">I’ve practised this aloud</button></div>
  <div class="stack" style="align-content:start"><h2>Now from memory</h2><p class="soft">Say your part in Tamil before you check it. Better still, get a Tamil speaker to play ${esc(w.talk.find(m => m.who !== 'You').who)}.</p><div class="chat">${w.talk.map((m, i) => m.who === 'You' ? `<div class="msg me"><span class="small">Your turn. Say:</span><b>${esc(m.en)}</b><div id="r${i}">${`<button data-reveal="${i}">Check my answer</button>`}</div></div>` : `<div class="msg"><div class="row">${sayBtn(m.ta)}<div><span class="small">${esc(m.who)}</span><b lang="ta">${esc(m.ta)}</b>${esc(m.tr)}</div></div></div>`).join('')}</div><button class="main" id="did">I finished the conversation</button></div></div></section>`;
  $('#scene').onchange = e => { scene = +e.target.value; render(); };
  $('#read').onclick = e => { log(120, 0); save(); e.currentTarget.disabled = true; e.currentTarget.textContent = 'Added 2 minutes to today'; };
  $$('[data-reveal]').forEach(b => b.onclick = () => { const m = w.talk[b.dataset.reveal], d = b.parentElement; d.innerHTML = `<div class="row">${sayBtn(m.ta)}<div><b lang="ta">${esc(m.ta)}</b>${esc(m.tr)}</div></div>`; speak(m.ta, true); });
  $('#did').onclick = e => { log(180, 0, 1); save(); e.currentTarget.disabled = true; e.currentTarget.textContent = 'Counted towards this week’s goal'; };
};

/* ---------- goals and reminders ---------- */
const MILES = [[30, 'First month: get by', ['Greet someone and introduce myself without notes', 'Talk about my family and work', 'Buy something and ask the price', 'Order a meal and say what I like']],
  [60, 'Second month: tell and ask', ['Direct an auto driver', 'Arrange when and where to meet', 'Tell someone about my weekend', 'Ask for a favour and explain what I need']],
  [90, 'Third month: converse', ['Explain how I feel and comfort someone', 'Give an opinion and say why', 'Handle a short phone call', 'Chat for 15 minutes with a Tamil speaker, asking for help in Tamil when stuck']]];
const p2 = n => String(n).padStart(2, '0');
function firstSlot() { let d = Math.max(dayOf(), S.plan.start ?? 0); const [h, m] = S.plan.time.split(':').map(Number), now = new Date(); if (d === dayOf() && now.getHours() * 60 + now.getMinutes() >= h * 60 + m) d++; while (!S.plan.days.includes(dateOf(d).getDay())) d++; return d; }
const stamp = (d, mins) => { const x = dateOf(d); x.setMinutes(mins); return `${x.getFullYear()}${p2(x.getMonth() + 1)}${p2(x.getDate())}T${p2(x.getHours())}${p2(x.getMinutes())}00`; };
const mins = () => { const [h, m] = S.plan.time.split(':').map(Number); return h * 60 + m; };
const rule = () => `FREQ=WEEKLY;BYDAY=${S.plan.days.map(d => RR[d]).join(',')};UNTIL=${stamp(Math.max(pace().goal, dayOf() + 7), 1439)}`;
const NOTE = 'One lesson, your due reviews, and say every phrase aloud.';
const gcal = () => 'https://calendar.google.com/calendar/render?' + new URLSearchParams({action: 'TEMPLATE', text: 'Tamil lesson', details: `${NOTE} ${APP}`, dates: `${stamp(firstSlot(), mins())}/${stamp(firstSlot(), mins() + S.plan.minutes)}`, recur: 'RRULE:' + rule()});
const APP = location.origin + location.pathname;
function ics() {
  const now = new Date().toISOString().replace(/[-:]|\.\d+/g, ''), start = S.plan.start ?? dayOf(), ev = (id, a, b, text, extra = '') => `BEGIN:VEVENT\r\nUID:tamil90-${id}@study\r\nDTSTAMP:${now}\r\nDTSTART:${a}\r\nDTEND:${b}\r\nSUMMARY:${text}\r\n${extra}BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:${text}\r\nTRIGGER:PT0M\r\nEND:VALARM\r\nEND:VEVENT\r\n`;
  const f = firstSlot();
  return 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Tamil in 90 days//EN\r\nCALSCALE:GREGORIAN\r\n' + ev('daily', stamp(f, mins()), stamp(f, mins() + S.plan.minutes), 'Tamil lesson', `RRULE:${rule()}\r\nDESCRIPTION:One lesson and your due reviews.\r\nURL:${APP}\r\n`)
    + MILES.filter(m => start + m[0] > dayOf()).map(m => ev('day' + m[0], stamp(start + m[0], mins()), stamp(start + m[0], mins() + 15), `Tamil day ${m[0]} check-in`, `URL:${APP}\r\n`)).join('') + 'END:VCALENDAR\r\n';
}
V.goals = () => {
  const p = pace(), pl = S.plan, begun = pl.start != null, fits = p.finish <= p.goal;
  main.innerHTML = `<section class="band"><div class="in two"><div class="stack" style="align-content:start"><h1>Your study plan</h1>
  <fieldset><legend>Study days</legend><div class="days">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button data-day="${d}" aria-pressed="${pl.days.includes(d)}">${DAYS[d]}</button>`).join('')}</div></fieldset>
  <fieldset><legend>Minutes a day</legend><div class="seg">${[10, 15, 20, 30, 45].map(m => `<button data-min="${m}" aria-pressed="${pl.minutes === m}">${m}</button>`).join('')}</div></fieldset>
  <div class="row"><label class="f">Reminder time<input type="time" id="time" value="${esc(pl.time)}"></label><label class="f">Start date<input type="date" id="start" value="${iso(pl.start ?? dayOf())}"></label></div>
  <p class="fb ${fits ? 'ok' : 'no'}" role="status">${!p.left ? 'You’ve finished all 60 lessons.' : fits ? `One lesson each study day finishes the course around ${nice(p.finish)}, inside your 90 days (${nice(p.goal)}).` : `At this rate you’d finish around ${nice(p.finish)}, after your 90 days end on ${nice(p.goal)}. Add study days, or do two lessons on some days.`}</p></div>
  <div class="stack" style="align-content:start;justify-items:start"><h2>Reminders</h2><p>Put your lessons in your calendar and your phone will alert you, even when this page is closed. The series ends on day 90.</p>
  <a class="btn main" id="gc" target="_blank" rel="noopener" href="${esc(gcal())}">Add to Google Calendar</a><button id="ics">Download for Apple or Outlook</button>
  <p class="soft small">The downloaded file alerts at lesson time and adds day 30, 60 and 90 check-ins. Google uses your own default alert. If you change your plan, delete the old series and add it again.</p>
  <h3>Make it stick</h3><p>Tie the lesson to something you already do, such as evening tea. On a bad day, do only the reviews. It takes about three minutes and keeps your streak.</p></div></div></section>
  <section class="band tint"><div class="in stack"><h2>What you’ll be able to do</h2><p class="soft">Tick one when you’ve done it with a real person or in the Talk practice.</p><div class="two" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr))">${MILES.map(([d, t, a]) => `<div><h3>${t}</h3><p class="soft small" style="margin:4px 0 8px">Day ${d}${begun ? ', ' + nice(pl.start + d) : ''}</p>${a.map((x, i) => `<label class="tick"><input type="checkbox" id="m${d}-${i}" data-tick="${d}-${i}" ${S.ticks[`${d}-${i}`]?.[0] ? 'checked' : ''}><span>${x}</span></label>`).join('')}</div>`).join('')}</div></div></section>
  <section class="band"><div class="in stack" style="justify-items:start"><h2>Keep it on your phone</h2><p>Add this page to your home screen to open it like an app, even offline. On iPhone, open it in Safari, tap Share, then Add to Home Screen. On Android, open the browser menu and choose Install or Add to home screen.</p><p id="saved" class="soft"></p><div id="rz"><button id="reset">Erase my progress</button></div></div></section>`;
  const set = o => { S.plan = {...S.plan, ...o, at: Date.now()}; save(); }, re = q => { render(); $(q)?.focus({preventScroll: true}); };
  $$('[data-day]').forEach(b => b.onclick = () => { const d = +b.dataset.day, has = pl.days.includes(d); if (has && pl.days.length === 1) return toast('Keep at least one study day.'); set({days: has ? pl.days.filter(x => x !== d) : [...pl.days, d].sort()}); re(`[data-day="${d}"]`); });
  $$('[data-min]').forEach(b => b.onclick = () => { set({minutes: +b.dataset.min}); re(`[data-min="${b.dataset.min}"]`); });
  $('#time').onchange = e => { if (e.target.value) { set({time: e.target.value}); $('#gc').href = gcal(); } };
  $('#start').onchange = e => { if (e.target.value) { set({start: Date.parse(e.target.value + 'T00:00Z') / 864e5}); re('#start'); } };
  $$('[data-tick]').forEach(b => b.onchange = () => { S.ticks[b.dataset.tick] = [b.checked, Date.now()]; save(); });
  $('#ics').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics()], {type: 'text/calendar'})); a.download = 'tamil-reminders.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('Open the file to add the reminders to your calendar.'); };
  $('#reset').onclick = () => { $('#rz').innerHTML = '<div class="row"><span>Erase every lesson, review and goal?</span><button id="yesreset">Erase everything</button><button id="noreset">Keep it</button></div>'; $('#noreset').onclick = render; $('#noreset').focus(); $('#yesreset').onclick = () => { S = {...fresh(), epoch: Date.now()}; save(); render(); }; };
  showSave();
};

/* ---------- routing ---------- */
const view = () => { const h = location.hash.slice(1); return h in V ? h : 'today'; };
function render() { document.body.classList.toggle('playing', !!sess); $$('nav a').forEach(a => a.hash.slice(1) === view() && !sess ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); sess ? player() : V[view()](); }
document.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'); if (!a) return; if (a.dataset.scene != null) scene = +a.dataset.scene; if (a.hash.slice(1) === view()) { e.preventDefault(); if (sess) pause(); render(); } });
function pause() { sess = null; } // the saved copy stays, so Today can resume it after a reload
addEventListener('hashchange', () => { if (sess) pause(); render(); scrollTo(0, 0); });
render();
if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('sw.js').catch(() => {});
}
