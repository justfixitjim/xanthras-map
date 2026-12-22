(() => {
const D = window.XANTHRAS, $ = s => document.querySelector(s);
const P = Object.fromEntries(D.places.map(p => [p.id, p]));
const kids = {}; D.places.forEach(p => { if (p.parent) (kids[p.parent] ||= []).push(p); });
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const EDIT = new URLSearchParams(location.search).has('edit');
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const narrow = () => innerWidth <= 760;

// ---- kinds of place ----
const G = {
  town:  ['Towns',    /city|town|village|port\b|nation|continent/i, 'M3 21V9l5-4 5 4v3h8v9h-6v-5h-3v5z'],
  wild:  ['Wilds',    /mountain|swamp|wild|forest|lake|pond|grove|cave|lair|farm|region/i, 'M2 20 9 6l4 7 2-3 7 10z'],
  food:  ['Inns & bars', /inn\b|bar\b|tavern|hotel|club|casino|brothel/i, 'M4 5h12v3h3a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-3v4H4zm12 5v4h3v-4z'],
  shop:  ['Shops',    /shop|bakery|store/i, 'M4 4h16l1 6a3 3 0 0 1-2 2.6V21H5v-8.4A3 3 0 0 1 3 10zm4 10v5h5v-5z'],
  holy:  ['Temples',  /church|temple|shrine|monastery|crypt/i, 'M11 2h2v3h3v2h-3v3l6 4v8h-5v-5h-4v5H5v-8l6-4V7H8V5h3z'],
  mark:  ['Landmarks', /./, 'M12 2 21 12 12 22 3 12z'],
};
const kindOf = p => Object.keys(G).find(k => G[k][1].test(p.type));
const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${G[k][2]}"/></svg>`;
const on = new Set(Object.keys(G));

// ---- map ----
const map = L.map('map', {crs: L.CRS.Simple, zoomControl: false, attributionControl: false, zoomSnap: .25, zoomDelta: .5, wheelPxPerZoomLevel: 90, maxBoundsViscosity: .8, fadeAnimation: !calm, zoomAnimation: !calm});
L.control.zoom({position: 'bottomleft'}).addTo(map);
let cur = null, layer = null, pins = {}, extra = [], sel = null, moved = {};
const at = (m, pin) => map.unproject([pin[0] / 100 * D.maps[m].w, pin[1] / 100 * D.maps[m].h], D.maps[m].zoom);

function pad() {                                   // part of the screen the panel covers
  if ($('#panel').hidden) return [0, 0];
  return narrow() ? [0, $('#panel').offsetHeight] : [$('#panel').offsetWidth, 0];
}
function fit(m, animate) {
  // region maps have a wide empty sea around them, so frame the pins; city maps show whole
  const M = D.maps[m], on = D.places.filter(p => p.pin && p.map === m), [r, btm] = pad(), top = narrow() ? 125 : 0, city = M.kind === 'city';
  if (!city && !M.frame) {                         // drawn with sea to spare: fill the screen a little past the edges
    const s = map.getSize(), fx = (s.x - r) / M.w, fy = (s.y - btm - top) / M.h, more = M.kind === 'world' ? (narrow() ? 1 : 1.07) : narrow() ? 2 : 1.02;
    const z = M.zoom + Math.log2(Math.min(Math.max(fx, fy), Math.min(fx, fy) * more));
    const snap = map.options.zoomSnap; map.options.zoomSnap = 0;      // exact size here; the zoom buttons still step evenly
    map.setView(map.unproject(map.project(at(m, [50, 50]), z).add([r / 2, (btm - top) / 2]), z), z, {animate}); map.options.zoomSnap = snap; return;
  }
  const b = !city && on.length > 2 ? L.latLngBounds(on.map(p => at(m, p.pin))).pad(.07) : L.latLngBounds(map.unproject([0, M.h], M.zoom), map.unproject([M.w, 0], M.zoom));
  map.fitBounds(b, {paddingTopLeft: [city && !narrow() ? 330 : 0, top], paddingBottomRight: [r, btm], animate});
}
function far() { const M = D.maps[cur], w = M.w * 2 ** (map.getZoom() - M.zoom), el = $('#map'); el.classList.toggle('far', w < (M.frame ? 2600 : 760)); el.style.setProperty('--mw', w + 'px'); }
function show(m) {
  if (cur === m) return;
  const M = D.maps[m], b = L.latLngBounds(map.unproject([0, M.h], M.zoom), map.unproject([M.w, 0], M.zoom));
  if (layer) map.removeLayer(layer);
  Object.values(pins).forEach(p => p.remove()); pins = {}; extra.forEach(x => x.remove()); extra = [];
  cur = m;
  map.setMinZoom(-9); map.setMaxZoom(M.zoom + (M.kind === 'city' ? 2 : M.names ? 1 : .5)); map.setMaxBounds(null);
  layer = L.tileLayer(M.tiles + '/{z}/{x}/{y}.webp', {tileSize: 256, noWrap: true, bounds: b, minNativeZoom: 0, maxNativeZoom: M.zoom, minZoom: -9, maxZoom: 20}).addTo(map);
  fit(m, false);
  far();
  map.setMinZoom(Math.min(map.getZoom(), map.getBoundsZoom(b)) - .5);
  map.setMaxBounds(b.pad(1));          // roomy, so a place can be centred beside the panel
  $('#map').classList.toggle('world', M.kind === 'world');
  M.text.forEach(t => extra.push(L.marker(at(m, t.at), {interactive: false, keyboard: false, icon: L.divIcon({className: 'word ' + (t.k || ''), iconSize: [0, 0], html: `<span>${esc(t.t)}</span>`})}).addTo(map)));
  D.places.filter(p => p.pin && p.map === m).forEach(M.kind === 'world' ? addLand : addPin);
  $('#mapname').textContent = M.name; $('#mapname').disabled = !P[M.parent]; $('#mapname').onclick = () => { const id = M.parent; location.hash === '#' + id ? open(id, {stay: 1}) : (location.hash = id); }; $('#mapnote').textContent = M.note; $('#replay').hidden = M.kind !== 'world';
  const up = M.parent && P[M.parent];
  $('#back').hidden = !up;
  if (up) { $('#back').textContent = '‹ ' + D.maps[up.map].name; $('#back').onclick = () => M.kind === 'region' ? go('map/' + up.map) : swap(up.map, () => open(up.id)); }
  filters(); mark();
}
const go = h => location.hash === '#' + h ? route() : (location.hash = h);
// a continent on the world map: its name and its land both open its own map
function addLand(p) {
  const M = D.maps[p.map], b = D.maps[p.city].land, to = () => { if (!EDIT) go('map/' + p.city); };
  const mk = L.marker(at(p.map, p.pin), {keyboard: false, icon: L.divIcon({className: 'word land', iconSize: [0, 0], html: `<button>${esc(p.name)}</button>`})}).on('click', to).addTo(map);
  pins[p.id] = mk; if (!b) return;
  const hot = v => mk.getElement()?.classList.toggle('hot', v);
  extra.push(L.rectangle([at(p.map, [b[0], b[1]]), at(p.map, [b[2], b[3]])], {stroke: false, fillOpacity: 0}).on('click', to).on('mouseover', () => hot(true)).on('mouseout', () => hot(false)).addTo(map));
}
function swap(m, then) {
  if (cur === m) return then && then();
  if (calm || !cur) { show(m); return then && then(); }
  $('#fade').classList.add('on');
  setTimeout(() => { show(m); then && then(); $('#fade').classList.remove('on'); }, 230);
}
function addPin(p) {
  const k = kindOf(p), M = D.maps[p.map], big = !!p.city || /city\b/i.test(p.type), quiet = /nation|mountain|swamp|lake|pond|forest|wilderness/i.test(p.type), up = M.kind === 'city' || quiet && !M.names, s = big ? 34 : quiet ? 24 : 28;
  // where the map prints a name on the very spot, lift the pin above the lettering
  const icon = L.divIcon({className: `pin ${big ? 'big' : ''} ${quiet ? 'quiet' : ''} ${up ? 'up' : ''}`, iconSize: [s, s], iconAnchor: [s / 2, up ? s + 7 : s / 2],
    html: `<button aria-label="${esc(p.name)}, ${esc(p.type)}">${svg(k)}</button>${M.names ? `<span class="nm">${esc(p.name)}</span>` : ''}`});
  const mk = L.marker(at(p.map, p.pin), {icon, keyboard: false, draggable: EDIT, riseOnHover: true});
  if (!M.names) mk.bindTooltip(esc(p.name), {direction: 'top', offset: [0, up ? -s - 6 : -s / 2 - 2], className: 'tip', opacity: 1});
  mk.on('click', () => location.hash === '#' + p.id ? open(p.id) : (location.hash = p.id));
  if (EDIT) mk.on('dragend', () => setPin(p, mk.getLatLng()));
  pins[p.id] = mk; if (on.has(k)) mk.addTo(map);
}
function mark() { Object.entries(pins).forEach(([id, m]) => m.getElement()?.classList.toggle('sel', id === sel)); }
function filters() {
  const used = Object.keys(G).filter(k => D.places.some(p => p.pin && p.map === cur && kindOf(p) === k));
  $('#filters').innerHTML = used.length < 2 || D.maps[cur].kind === 'world' ? '' : used.map(k => `<button data-k="${k}" aria-pressed="${on.has(k)}">${svg(k)}${esc(G[k][0])}</button>`).join('');
}
$('#filters').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  const k = b.dataset.k; on.has(k) ? on.delete(k) : on.add(k); b.setAttribute('aria-pressed', on.has(k));
  Object.entries(pins).forEach(([id, m]) => { if (kindOf(P[id]) === k) on.has(k) ? m.addTo(map) : m.remove(); }); mark();
};

// ---- place panel ----
function anchor(p) { for (let q = p, i = 0; q && i < 9; q = P[q.parent], i++) if (q.pin) return q; }
function trail(p) { const t = []; for (let q = P[p.parent], i = 0; q && i < 9; q = P[q.parent], i++) t.unshift(q); return t; }
const block = s => (s.h ? `<h3>${esc(s.h)}</h3>` : '') + s.html.replace(/<table>/g, '<div class="wide"><table>').replace(/<\/table>/g, '</table></div>');
function open(id, opt = {}) {
  const p = P[id]; if (!p) return close();
  sel = id;
  const land = q => D.maps[q?.city]?.kind === 'region', a = anchor(p), k = kids[id] || [], by = x => p.secs.filter(s => s.kind === x);
  const placesHtml = by('places').map(block).join('');
  const extra = k.filter(c => !placesHtml.includes(`#${c.id}"`)).sort((x, y) => x.name.localeCompare(y.name));
  const tabs = [
    ['About', by('about').map(block).join('') + by('links').map(block).join('')],
    ['Places', placesHtml + (extra.length ? `<h3>${placesHtml ? 'Also here' : 'Places here'}</h3><ul>${extra.map(c => `<li><a class="place" href="#${c.id}">${esc(c.name)}</a> (${esc(c.type)})</li>`).join('')}</ul>` : '')],
    ['History', [['c1', 'Campaign 1'], ['c2', 'Campaign 2'], ['c3', 'Campaign 3']].map(([x, n]) => by(x).length ? `<h3>${n}</h3>` + by(x).map(s => s.html).join('') : '').join('')],
  ].filter(t => t[1]);
  const crumbs = trail(p).map(q => `<a href="#${q.id}">${esc(q.name)}</a>`).join(' › ');
  const el = $('#panel');
  el.innerHTML = `<button class="x" aria-label="Close">×</button>
    ${p.pics[0] ? `<img class="hero" src="${p.pics[0]}" alt="${esc(p.name)}">` : ''}
    <div class="in">${crumbs ? `<p class="crumb">${crumbs}</p>` : ''}<h2 tabindex="-1">${esc(p.name)}</h2><p class="kind">${esc(p.type)}</p>
    ${p.pin ? '' : `<p class="unk">${a && !land(a) ? `Exact spot not on the map. Shown at ${esc(a.name)}.` : 'Not placed on the map yet.'}${p.where ? ' ' + esc(p.where) + '.' : ''}</p>`}
    <div class="go">${p.city ? `<button class="main" id="city"></button>` : ''}${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">Full note</a>` : ''}</div>
    ${tabs.length > 1 ? `<div class="tabs" role="tablist">${tabs.map((t, i) => `<button role="tab" aria-selected="${!i}">${t[0]}</button>`).join('')}</div>` : ''}
    <div class="txt">${tabs.length ? tabs[0][1] : ''}</div>
    ${p.pics.length > 1 ? `<div class="pics">${p.pics.slice(1).map(s => `<img loading="lazy" src="${s}" alt="">`).join('')}</div>` : ''}</div>`;
  el.hidden = false; el.scrollTop = 0; document.body.classList.add('open');
  el.querySelector('.x').onclick = () => { leave(); };
  const h = el.querySelector('.hero'); if (h) h.onclick = () => h.classList.toggle('full');
  const c = el.querySelector('#city');
  if (c) {
    const say = () => c.textContent = cur === p.city ? `Show on ${(D.maps[p.map]?.name || 'map').replace('The W', 'the w')}` : land(p) ? 'Open map' : 'Open city map';
    c.onclick = () => cur === p.city && p.map ? swap(p.map, () => { mark(); if (!land(p)) centre(p); say(); }) : swap(p.city, say);
    setTimeout(say, 260); say();
  }
  el.querySelectorAll('[role=tab]').forEach((b, i) => b.onclick = () => {
    el.querySelectorAll('[role=tab]').forEach(o => o.setAttribute('aria-selected', o === b)); el.querySelector('.txt').innerHTML = tabs[i][1];
  });
  if (EDIT) editBox();
  document.title = `${p.name} · ${D.title}`;
  if (opt.stay) return mark();
  if (p.city && cur === p.city) return mark();       // already looking at this city's own map
  if (land(a)) return swap(a.city, mark);            // a continent, or something on it with no known spot
  if (a) swap(a.map, () => { mark(); centre(a); });
}
function centre(p) {
  const z = Math.max(map.getZoom(), Math.min(D.maps[p.map].zoom - 1.25, map.getMinZoom() + (D.maps[p.map].kind === 'city' ? .5 : 1.75))), [r, b] = pad();
  const pt = map.project(at(p.map, p.pin), z).add([r / 2, (b - (narrow() ? 125 : 0)) / 2]);
  map.flyTo(map.unproject(pt, z), z, {duration: .7, animate: !calm});
}
function leave() { history.pushState({m: cur}, '', location.pathname + location.search); close(); }      // stay on this map
function close() { sel = null; $('#panel').hidden = true; document.body.classList.remove('open'); document.title = D.title; mark(); if (EDIT) editBox(); }

// ---- search ----
const q = $('#q'), hits = $('#hits'); let found = [], hi = 0;
const plain = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’‘]/g, "'");
const idx = D.places.map(p => ({p, n: plain(p.name), a: p.aka.map(plain), t: plain(p.text), o: p.text, y: plain(p.type)}));
function search() {
  const s = plain(q.value.trim());
  if (!s) { hits.hidden = true; q.setAttribute('aria-expanded', false); return; }
  found = idx.map(x => {
    const r = x.n === s ? 0 : x.n.startsWith(s) ? 1 : x.n.split(/[\s']/).some(w => w.startsWith(s)) ? 2 : x.a.some(a => a.includes(s)) ? 3 : x.n.includes(s) ? 4 : s.length > 2 && x.y.includes(s) ? 5 : s.length > 2 && x.t.includes(s) ? 6 : 9;
    return {...x, r};
  }).filter(x => x.r < 9).sort((a, b) => a.r - b.r || a.n.localeCompare(b.n)).slice(0, 30);
  hi = 0;
  hits.innerHTML = found.length ? found.map((x, i) => {
    let sub = [x.p.type, P[x.p.parent]?.name].filter(Boolean).map(esc).join(' · ');
    if (x.r === 3) sub += ' · also ' + esc(x.p.aka[x.a.findIndex(a => a.includes(s))]);
    if (x.r === 6) { const j = x.t.indexOf(s), t = x.o.length === x.t.length ? x.o : x.t; sub += `<br>…${esc(t.slice(Math.max(0, j - 30), j))}<mark>${esc(t.slice(j, j + s.length))}</mark>${esc(t.slice(j + s.length, j + s.length + 45))}…`; }
    return `<li role="option" id="h${i}" data-i="${i}" aria-selected="${i === 0}">${esc(x.p.name)}<small>${sub}</small></li>`;
  }).join('') : '<li>Nothing by that name</li>';
  hits.hidden = false; q.setAttribute('aria-expanded', true);
}
function pick(i) { const x = found[i]; if (!x) return; hits.hidden = true; q.value = ''; q.blur(); q.setAttribute('aria-expanded', false); location.hash === '#' + x.p.id ? open(x.p.id) : (location.hash = x.p.id); }
q.oninput = search; q.onfocus = search;
q.onkeydown = e => {
  if (e.key === 'Enter') { e.preventDefault(); return pick(hi); }
  if (e.key === 'Escape') { hits.hidden = true; return q.blur(); }
  const d = {ArrowDown: 1, ArrowUp: -1}[e.key]; if (!d || !found.length) return;
  e.preventDefault(); hi = (hi + d + found.length) % found.length;
  hits.querySelectorAll('li').forEach((l, i) => { l.setAttribute('aria-selected', i === hi); if (i === hi) l.scrollIntoView({block: 'nearest'}); });
  q.setAttribute('aria-activedescendant', 'h' + hi);
};
hits.onmousedown = e => { const l = e.target.closest('li[data-i]'); if (l) { e.preventDefault(); pick(+l.dataset.i); } };
q.onblur = () => setTimeout(() => hits.hidden = true, 120);
addEventListener('keydown', e => {
  if (e.key === '/' && !/input|select|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); }
  if (e.key === 'Escape' && document.activeElement !== q && sel) { leave(); }
});

map.on('zoomend', () => { if (cur) far(); });

// ---- edit mode: add ?edit to the address ----
function setPin(p, ll) {
  const M = D.maps[cur], pt = map.project(ll, M.zoom);
  p.map = cur; p.pin = [pt.x / M.w * 100, pt.y / M.h * 100].map(v => Math.round(Math.min(100, Math.max(0, v)) * 100) / 100);
  moved[p.id] = p; editBox();
}
function editBox() {
  const el = $('#edit'), free = D.places.filter(p => !p.pin).sort((a, b) => a.name.localeCompare(b.name)), n = Object.keys(moved).length;
  el.hidden = false;
  el.innerHTML = `<b>Edit mode</b><br>Drag a pin to move it. To place a new one, choose it here and click the map.
    <select><option value="">Place without a pin…</option>${free.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>
    <button ${n ? '' : 'disabled'}>Download ${n} change${n === 1 ? '' : 's'}</button>`;
  el.querySelector('button').onclick = () => {
    const c = s => /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    const file = id => decodeURIComponent(P[id].url.split('/').pop().replace(/\+/g, ' '));
    const rows = Object.values(moved).map(p => [c(D.maps[p.map].name), c(file(p.id)), ...p.pin].join(','));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['map,place,x_percent,y_percent\n' + rows.join('\n') + '\n'], {type: 'text/csv'})); a.download = 'pins.csv'; a.click();
  };
}
if (EDIT) map.on('click', e => { const s = $('#edit select'); if (!s.value) return; const p = P[s.value]; setPin(p, e.latlng); addPin(p); });

// ---- start ----
function route() { const id = decodeURIComponent(location.hash.slice(1)), m = id.startsWith('map/') ? id.slice(4) : history.state?.m; if (P[id]) return open(id); close(); swap(D.maps[m] ? m : D.start); }
addEventListener('hashchange', route); addEventListener('popstate', route);
document.addEventListener('click', e => { const a = e.target.closest('a.place,.crumb a'); if (a && a.getAttribute('href') === location.hash) { e.preventDefault(); open(sel); } });
let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => map.invalidateSize(), 150); });
// ---- title sequence ----
function intro() {
  const host = $('#intro'), root = document.documentElement; let show;
  root.classList.add('intro'); host.classList.remove('gone', 'playing'); $('#skip').focus({preventScroll: true});
  const done = why => {
    if (why === 'end' || why === 'skip') try { sessionStorage.xmIntro = 1; } catch {}
    host.classList.add('gone'); host.onclick = null; removeEventListener('keydown', key, true); $('#skip').blur();
    setTimeout(() => { root.classList.remove('intro'); host.classList.remove('gone', 'playing'); const c = document.createElement('canvas'); c.setAttribute('aria-hidden', 'true'); host.querySelector('canvas').replaceWith(c); }, 600);
  };
  const stop = () => show ? show.skip() : done('skip'), key = e => { if (e.key === 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); e.stopPropagation(); stop(); };
  host.onclick = stop; addEventListener('keydown', key, true);
  // where the world map sits on screen, so the sequence can land exactly on it
  const target = () => { if (D.maps[cur]?.kind !== 'world') return null; const M = D.maps[cur], a = map.latLngToContainerPoint(map.unproject([0, 0], M.zoom)), b = map.latLngToContainerPoint(map.unproject([M.w, M.h], M.zoom)); return {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: b.x - a.x}; };
  const play = () => { if (host.onclick) show = window.XIntro.start(host, {target, done}); };
  if (window.XIntro) return play();
  const s = document.createElement('script'); s.src = 'intro/intro.js'; s.onload = play; s.onerror = () => done('failed'); document.head.append(s);
}
$('#replay').onclick = intro;

map.setView([0, 0], 0); $('#back').hidden = true; route(); if (EDIT) editBox();
window._map = map;
if (document.documentElement.classList.contains('intro')) intro();
})();
