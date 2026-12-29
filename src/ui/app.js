const $ = s => document.querySelector(s), J = window.jvc, items = new Map();
let cfg, formats, running = false, stop = false, seq = 0;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const clock = s => { s = Math.round(s); const h = s / 3600 | 0, m = (s % 3600) / 60 | 0; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
const size = b => b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? Math.round(b / 1e6) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
const left = s => s < 5 ? 'a few seconds left' : s < 60 ? `about ${Math.ceil(s / 5) * 5} seconds left` : s < 3600 ? `about ${plural(Math.round(s / 60), 'minute')} left` : `about ${(s / 3600).toFixed(1)} hours left`;
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const fmt = () => formats.find(f => f.id === cfg.format);

function settings() {
  $('#fmtName').textContent = fmt().name; $('#fmtAbout').textContent = fmt().about;
  $('#full').setAttribute('aria-checked', !cfg.small); $('#small').setAttribute('aria-checked', cfg.small);
  $('#full').parentElement.style.opacity = fmt().audio || cfg.format === 'gif' ? .4 : 1;
  const parts = cfg.dir.split(/[\\/]/).filter(Boolean);
  $('#dir').textContent = cfg.beside ? 'Next to the original video' : parts.slice(-2).join(' › '); $('#where').title = cfg.beside ? '' : cfg.dir;
  for (const b of document.querySelectorAll('#menu button')) b.setAttribute('aria-selected', b.dataset.id === cfg.format);
}
function refresh() {
  const all = [...items.values()], todo = all.filter(i => i.state === 'ready'), n = all.length;
  $('#empty').hidden = n > 0; $('#work').hidden = !n; $('#count').textContent = plural(n, 'video');
  $('#clear').hidden = !all.some(i => i.state === 'done');
  const g = $('#go'); g.classList.toggle('stop', running); $('footer').classList.toggle('lock', running); for (const b of document.querySelectorAll('.field > button, .seg button')) b.disabled = running; g.disabled = !running && !todo.length;
  g.textContent = running ? 'Stop' : todo.length > 1 ? `Convert ${todo.length} videos` : 'Convert';
  for (const i of all) paint(i);
}
function paint(i) {
  const r = i.li; r.className = { run: 'run', error: 'err' }[i.state] || ''; if (i.state === 'error' && i.info) r.className = '';
  const bits = i.info ? [i.info.duration ? clock(i.info.duration) : '', size(i.info.size), i.info.width ? `${i.info.width} × ${i.info.height}` : 'sound only'].filter(Boolean).join(',  ') : '';
  const quick = i.info && (fmt().audio || (!cfg.small && i.info.quick[cfg.format]));
  let t = '', c = '';
  if (i.state === 'read') t = 'Opening';
  if (i.state === 'ready') t = bits + (quick ? '.  Takes only moments' : '');
  if (i.state === 'wait') t = bits + '.  Waiting';
  if (i.state === 'run') t = i.eta != null ? left(i.eta).replace(/^./, x => x.toUpperCase()) : `Converting to ${i.to}`;
  if (i.state === 'done') { t = i.note || `Saved in ${i.res.folder}, ${size(i.res.size)}`; c = 'ok'; }
  if (i.state === 'error') { t = i.error; c = 'bad'; }
  i.metaEl.textContent = t; i.metaEl.className = 'meta ' + c; i.metaEl.title = i.state === 'done' ? i.res.out : '';
  i.pctEl.textContent = i.state === 'run' ? (i.pct == null ? '' : Math.floor(i.pct * 100) + '%') : ''; i.pctEl.hidden = i.state !== 'run';
  i.film.style.setProperty('--p', (i.state === 'done' ? 100 : i.state === 'run' ? (i.pct || 0) * 100 : 0) + '%');
  i.play.hidden = i.show.hidden = i.state !== 'done'; i.again.hidden = !(i.state === 'error' && i.info); i.x.hidden = i.state === 'run';
}
function icon(label) { const b = el('button', 'x'); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M3 3l10 10M13 3 3 13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'; return b; }
async function add(paths) {
  const files = await J.expand(paths); if (!files.length) return;
  const fresh = files.map(file => {
    const i = { id: ++seq, file, state: 'read' }, li = el('li'), row = el('div', 'row'), txt = el('div', 'txt');
    i.li = li; i.nameEl = el('div', 'name', file.split(/[\\/]/).pop()); i.metaEl = el('div', 'meta'); i.pctEl = el('div', 'pct');
    const act = (l, f) => { const b = el('button', 'act', l); b.type = 'button'; b.onclick = f; return b; };
    i.play = act('Play', () => J.play(i.res.out)); i.show = act('Show in folder', () => J.reveal(i.res.out));
    i.again = act('Try again', () => { i.state = 'ready'; refresh(); if (!running) go(); });
    i.x = icon('Remove from list'); i.x.onclick = () => { J.remove(i.id); items.delete(i.id); li.remove(); refresh(); };
    i.film = el('div', 'film'); i.a = el('div', 'lane grey'); i.b = el('div', 'lane col'); for (let k = 0; k < 8; k++) { i.a.append(el('i')); i.b.append(el('i')); }
    i.film.append(i.a, i.b, el('div', 'head')); txt.append(i.nameEl, i.metaEl); row.append(txt, i.pctEl, i.play, i.show, i.again, i.x); li.append(row, i.film);
    $('#list').append(li); items.set(i.id, i); return i;
  });
  refresh();
  const q = [...fresh]; const worker = async () => { for (let i; i = q.shift();) { if (!items.has(i.id)) continue; const r = await J.add(i.id, i.file); if (r.ok) { i.info = r; i.state = 'ready'; } else { i.state = 'error'; i.error = r.error; } refresh(); } };
  await Promise.all([worker(), worker(), worker()]);
}
let current = null;
async function go() {
  const f = fmt(), small = cfg.small; running = true; stop = false; J.busy(true); let ok = 0, done = 0;
  for (const i of items.values()) if (i.state === 'ready') i.state = 'wait';
  refresh();
  for (;;) {
    const i = [...items.values()].find(x => x.state === 'wait'); if (!i || stop) break;
    Object.assign(i, { state: 'run', pct: 0, eta: null, to: f.name }); current = i; refresh(); i.li.scrollIntoView({ block: 'nearest' });
    const r = await J.convert(i.id, f.id, small); done++;
    if (r.ok) { i.state = 'done'; i.res = r; i.note = r.note; ok++; } else if (r.cancelled) i.state = 'ready'; else { i.state = 'error'; i.error = r.error; }
    refresh();
  }
  for (const i of items.values()) if (i.state === 'wait') i.state = 'ready';
  running = false; current = null; J.busy(false); refresh();
  if (ok) { $('#live').textContent = `${plural(ok, 'video')} converted.`; J.finished(ok); }
}
J.on('thumb', d => { const i = items.get(d.id); if (i) for (const l of [i.a, i.b]) l.children[d.n].style.backgroundImage = `url(${d.src})`; });
J.on('progress', d => {
  const i = items.get(d.id); if (!i || i.state !== 'run') return; i.pct = d.pct; i.eta = d.eta; paint(i);
  const act = [...items.values()].filter(x => ['run', 'wait'].includes(x.state)).length, fin = [...items.values()].filter(x => x.state === 'done').length;
  J.overall((fin + (d.pct || 0)) / (fin + act));
});
const pick = async () => add(await J.pick());
$('#empty').onclick = $('#more').onclick = pick;
$('#clear').onclick = () => { for (const i of [...items.values()]) if (i.state === 'done') i.x.click(); };
$('#go').onclick = () => { if (running) { stop = true; if (current) J.cancel(current.id); } else go(); };
const set = async c => {
  if (running) return; const was = cfg.format + cfg.small; cfg = await J.config({ ...cfg, ...c });
  if (cfg.format + cfg.small !== was) for (const i of items.values()) if (i.state === 'done' || (i.state === 'error' && i.info)) i.state = 'ready'; // new format: convert again
  settings(); refresh();
};
$('#full').onclick = () => set({ small: false }); $('#small').onclick = () => set({ small: true });
const close = () => { $('#menu').hidden = $('#whereMenu').hidden = true; $('#fmt').setAttribute('aria-expanded', false); };
$('#fmt').onclick = e => { const o = $('#menu').hidden; close(); $('#menu').hidden = !o; $('#fmt').setAttribute('aria-expanded', o); e.stopPropagation(); if (o) $('#menu [aria-selected=true]').focus(); };
$('#where').onclick = e => { const o = $('#whereMenu').hidden; close(); $('#whereMenu').hidden = !o; e.stopPropagation(); };
$('#wBeside').onclick = () => set({ beside: true });
$('#wPick').onclick = async () => { cfg = await J.pickDir(); settings(); refresh(); };
addEventListener('click', close); addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
let depth = 0;
addEventListener('dragenter', e => { e.preventDefault(); depth++; $('#drop').hidden = false; });
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('#drop').hidden = true; } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); depth = 0; $('#drop').hidden = true; add([...e.dataTransfer.files].map(f => f.path || J.pathOf(f)).filter(Boolean)); });
(async () => {
  const r = await J.init(); cfg = r.cfg; formats = r.formats;
  for (const [t, a] of [['Video', false], ['Sound only', true]]) {
    $('#menu').append(el('h3', '', t));
    for (const f of formats.filter(f => f.audio === a)) { const b = el('button'); b.type = 'button'; b.setAttribute('role', 'option'); b.dataset.id = f.id; b.append(el('b', '', f.name), el('small', '', f.about)); b.onclick = () => set({ format: f.id }); $('#menu').append(b); }
  }
  settings(); refresh();
})();
