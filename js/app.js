import { initBackend } from './data.js';
import { NOMBRE_CAMPANA } from './config.js';

// ---------- Reglas de puntuación ----------
const PTS = { jugar: 1, victoria: 5, heroe: 3, secuaz: 1 };

const FACCIONES = ['Mercenarios de Reikland', 'Mercenarios de Middenheim', 'Mercenarios de Marienburgo', 'Culto de los Poseídos',
  'Cazadores de Brujas', 'Hermanas de Sigmar', 'No Muertos', 'Skaven del Clan Eshin', 'Orcos y Goblins', 'Enanos Buscadores de Tesoros',
  'Hombres Bestia', 'Carnaval del Caos', 'Kislevitas', 'Averlandeses', 'Ostlandeses', 'Piratas', 'Norse', 'Hombres Lagarto',
  'Guerreros Sombríos', 'Tileanos', 'Mercenarios Araby', 'Hijos de Hashut'];
const ESCENARIOS = ['Defender el hallazgo', 'Escaramuza', 'Caza de piedra bruja', 'Penetración', 'Lucha callejera', 'Encuentro fortuito',
  'Cazadores de tesoros', 'Ocupación', 'Ataque por sorpresa', 'Tesoro oculto', 'Escenario personalizado'];
const KIND_LABEL = { heroe: 'Héroe', secuaz: 'Secuaces', espada: 'Espada de alquiler' };

// Paleta de gráficas validada (fondo oscuro), en orden fijo
const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b'];

const S = {
  user: null, admins: new Set(), users: {}, bands: [], matches: [], results: [], log: [],
  view: 'clasificacion', bandId: null, clasifMode: 'bandas', evoSel: null, editingBand: false,
};
let B; // backend
const charts = {};

// ---------- Utilidades ----------
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const int = v => Math.max(0, Math.min(99999, parseInt(v, 10) || 0));
const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = d => d ? d.split('-').reverse().join('/') : '';
const fmtTime = ms => new Date(ms).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
const isAdmin = () => !!S.user && S.admins.has(S.user.uid);
const bandById = id => S.bands.find(b => b.id === id);
const userName = uid => S.users[uid]?.name || 'Jugador';
const canEditBand = b => !!S.user && (b.ownerUid === S.user.uid || isAdmin());
const canEditMatch = m => !!S.user && (m.createdBy === S.user.uid || (m.playerUids || []).includes(S.user.uid) || isAdmin());
const sortedMatches = () => [...S.matches].sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || 0) - (b.createdAt || 0));

function toast(msg, isErr) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (isErr ? ' err' : '');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.className = 'toast', 3200);
}
async function guard(fn, okMsg) {
  try { await fn(); if (okMsg) toast(okMsg); return true; }
  catch (e) { console.error(e); toast(e.code === 'permission-denied' ? 'No tienes permiso para hacer esto.' : 'Error: ' + (e.message || e), true); return false; }
}
function logAction(text) {
  if (!S.user) return;
  B.add('log', { uid: S.user.uid, name: userName(S.user.uid).slice(0, 40), text: text.slice(0, 280), at: Date.now() }).catch(() => {});
}

// ---------- Cálculo de puntos ----------
function computeStats() {
  const st = {};
  S.bands.forEach(b => st[b.id] = { band: b, pj: 0, v: 0, heroes: 0, hench: 0, pJugar: 0, pVict: 0, pHer: 0, pSec: 0, total: 0, pending: 0 });
  const mById = Object.fromEntries(S.matches.map(m => [m.id, m]));
  for (const m of S.matches) for (const bid of m.bandIds || []) {
    const s = st[bid]; if (!s) continue;
    s.pj++; s.pJugar += PTS.jugar;
    if ((m.winnerBandIds || []).includes(bid)) { s.v++; s.pVict += PTS.victoria; }
  }
  const resKeys = new Set();
  for (const r of S.results) {
    const m = mById[r.matchId]; const s = st[r.bandId];
    if (!m || !s || !(m.bandIds || []).includes(r.bandId)) continue;
    resKeys.add(r.matchId + '_' + r.bandId);
    s.heroes += r.heroes || 0; s.hench += r.hench || 0;
    s.pHer += (r.heroes || 0) * PTS.heroe; s.pSec += (r.hench || 0) * PTS.secuaz;
  }
  for (const m of S.matches) for (const bid of m.bandIds || []) if (st[bid] && !resKeys.has(m.id + '_' + bid)) st[bid].pending++;
  Object.values(st).forEach(s => s.total = s.pJugar + s.pVict + s.pHer + s.pSec);
  return st;
}
const rankSort = (a, b) => b.total - a.total || b.v - a.v || b.heroes - a.heroes || a.pj - b.pj;
const resultFor = (mid, bid) => S.results.find(r => r.matchId === mid && r.bandId === bid);
function matchPoints(m, bid) {
  const r = resultFor(m.id, bid);
  return PTS.jugar + ((m.winnerBandIds || []).includes(bid) ? PTS.victoria : 0) + (r ? r.heroes * PTS.heroe + r.hench * PTS.secuaz : 0);
}
function bandRating(b) {
  return (b.roster || []).filter(x => !x.dead).reduce((a, x) => a + (int(x.count) || 1) * (5 + int(x.xp)), 0);
}

// ---------- Render general ----------
function render() {
  document.querySelectorAll('nav button').forEach(btn => btn.classList.toggle('active', btn.dataset.view === S.view || (S.view === 'banda' && btn.dataset.view === 'bandas')));
  renderAuth();
  const main = $('#main');
  const v = S.view;
  Object.values(charts).forEach(c => c.destroy()); for (const k in charts) delete charts[k];
  if (v === 'clasificacion') main.innerHTML = viewClasif();
  else if (v === 'estadisticas') { main.innerHTML = viewStats(); drawCharts(); }
  else if (v === 'partidas') main.innerHTML = viewMatches();
  else if (v === 'bandas') main.innerHTML = viewBands();
  else if (v === 'banda') main.innerHTML = viewBand();
  else if (v === 'historial') main.innerHTML = viewLog();
}

function renderAuth() {
  const el = $('#auth');
  let demo = '';
  if (B.mode === 'demo') {
    demo = `<label class="demo-sel">Modo demo · ver como
      <select data-action="demo-user">${B.demoUsers.map(u => `<option value="${u.id}" ${S.user?.uid === u.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label>`;
  }
  el.innerHTML = demo + (S.user
    ? `<button class="link" data-action="profile" title="Cambiar tu nombre">${esc(userName(S.user.uid))}${isAdmin() ? ' <span class="tag">admin</span>' : ''}</button>
       <button class="btn ghost sm" data-action="logout">Salir</button>`
    : `<button class="btn sm" data-action="login">Entrar con Google</button>`);
}

// ---------- Clasificación ----------
function viewClasif() {
  const st = computeStats();
  const rows = Object.values(st).sort(rankSort);
  const totHer = rows.reduce((a, s) => a + s.heroes, 0), totSec = rows.reduce((a, s) => a + s.hench, 0);
  const kpis = `<div class="kpis">
    ${kpi('Partidas', S.matches.length)}${kpi('Bandas', S.bands.filter(b => !b.retired).length)}
    ${kpi('Héroes fuera de combate', totHer)}${kpi('Secuaces y espadas fuera de combate', totSec)}</div>`;
  let table;
  if (S.clasifMode === 'bandas') {
    table = `<table class="tbl"><thead><tr><th>#</th><th>Banda</th><th>Jugador</th><th class="n">PJ</th><th class="n">V</th><th class="n">Héroes FdC</th><th class="n">Secuaces FdC</th><th class="n">Puntos</th></tr></thead><tbody>
      ${rows.map((s, i) => `<tr class="click" data-action="open-band" data-id="${s.band.id}">
        <td>${i + 1}</td><td><b>${esc(s.band.name)}</b>${s.band.retired ? ' <span class="tag muted">retirada</span>' : ''}<div class="sub">${esc(s.band.faction)}</div></td>
        <td>${esc(userName(s.band.ownerUid))}</td><td class="n">${s.pj}</td><td class="n">${s.v}</td><td class="n">${s.heroes}</td><td class="n">${s.hench}</td><td class="n pts">${s.total}</td></tr>`).join('')
      || `<tr><td colspan="8" class="empty">Aún no hay bandas.</td></tr>`}</tbody></table>`;
  } else {
    const byP = {};
    rows.forEach(s => {
      const p = byP[s.band.ownerUid] ||= { uid: s.band.ownerUid, bands: [], pj: 0, v: 0, heroes: 0, hench: 0, total: 0 };
      p.bands.push(s.band.name); ['pj', 'v', 'heroes', 'hench', 'total'].forEach(k => p[k] += s[k]);
    });
    const pr = Object.values(byP).sort(rankSort);
    table = `<table class="tbl"><thead><tr><th>#</th><th>Jugador</th><th>Bandas</th><th class="n">PJ</th><th class="n">V</th><th class="n">Héroes FdC</th><th class="n">Secuaces FdC</th><th class="n">Puntos</th></tr></thead><tbody>
      ${pr.map((p, i) => `<tr><td>${i + 1}</td><td><b>${esc(userName(p.uid))}</b></td><td class="sub">${p.bands.map(esc).join(', ')}</td>
        <td class="n">${p.pj}</td><td class="n">${p.v}</td><td class="n">${p.heroes}</td><td class="n">${p.hench}</td><td class="n pts">${p.total}</td></tr>`).join('')
      || `<tr><td colspan="8" class="empty">Aún no hay jugadores.</td></tr>`}</tbody></table>`;
  }
  return `<section>
    <div class="head"><h2>Clasificación</h2>
      <div class="seg"><button class="${S.clasifMode === 'bandas' ? 'on' : ''}" data-action="clasif-mode" data-mode="bandas">Por banda</button>
      <button class="${S.clasifMode === 'jugadores' ? 'on' : ''}" data-action="clasif-mode" data-mode="jugadores">Por jugador</button></div></div>
    ${kpis}<div class="card flush">${table}</div>
    <p class="hint">Puntos: ${PTS.jugar} por partida jugada · ${PTS.victoria} por victoria · ${PTS.heroe} por héroe enemigo fuera de combate · ${PTS.secuaz} por secuaz o espada de alquiler enemigo fuera de combate. PJ = partidas jugadas, V = victorias.</p>
  </section>`;
}
const kpi = (label, val) => `<div class="kpi"><div class="kpi-v">${val}</div><div class="kpi-l">${label}</div></div>`;

// ---------- Estadísticas ----------
function viewStats() {
  const st = computeStats();
  const ranked = Object.values(st).sort(rankSort);
  if (!S.evoSel) S.evoSel = ranked.slice(0, 5).map(s => s.band.id);
  S.evoSel = S.evoSel.filter(id => st[id]);
  const chips = ranked.map(s => {
    const i = S.evoSel.indexOf(s.band.id);
    return `<button class="chip ${i >= 0 ? 'on' : ''}" data-action="evo-toggle" data-id="${s.band.id}">${i >= 0 ? `<i style="background:${SERIES[i]}"></i>` : ''}${esc(s.band.name)}</button>`;
  }).join('');
  const h = Math.max(160, ranked.length * 34 + 60);
  return `<section>
    <div class="head"><h2>Estadísticas</h2></div>
    <div class="card"><h3>De dónde salen los puntos de cada banda</h3>
      <div class="chart" style="height:${h}px"><canvas id="ch-break"></canvas></div></div>
    <div class="card"><h3>Evolución de los puntos</h3>
      <p class="hint">Elige hasta 5 bandas para comparar.</p><div class="chips">${chips}</div>
      <div class="chart" style="height:320px"><canvas id="ch-evo"></canvas></div></div>
  </section>`;
}

function drawCharts() {
  if (!window.Chart || !S.bands.length) return;
  const st = computeStats();
  const ranked = Object.values(st).sort(rankSort);
  const css = getComputedStyle(document.documentElement);
  const txt = css.getPropertyValue('--text-2').trim(), grid = css.getPropertyValue('--grid').trim(), surf = css.getPropertyValue('--surface').trim();
  Chart.defaults.color = txt; Chart.defaults.font.family = css.getPropertyValue('--font').trim();
  const tooltip = { backgroundColor: '#0f0e0d', borderColor: grid, borderWidth: 1, padding: 10, titleColor: '#eee', bodyColor: '#ddd' };

  // Desglose apilado horizontal
  const parts = [['Partidas jugadas', 'pJugar'], ['Victorias', 'pVict'], ['Héroes FdC', 'pHer'], ['Secuaces FdC', 'pSec']];
  charts.b = new Chart($('#ch-break'), {
    type: 'bar',
    data: {
      labels: ranked.map(s => s.band.name),
      datasets: parts.map(([label, k], i) => ({ label, data: ranked.map(s => s[k]), backgroundColor: SERIES[i], borderColor: surf, borderWidth: { right: 2 }, borderSkipped: false, borderRadius: 0, barThickness: 18 })),
    },
    options: {
      indexAxis: 'y', maintainAspectRatio: false, animation: false,
      scales: { x: { stacked: true, grid: { color: grid }, border: { display: false }, title: { display: true, text: 'Puntos' } }, y: { stacked: true, grid: { display: false }, border: { display: false } } },
      plugins: { legend: { position: 'top', align: 'start', labels: { boxWidth: 12, boxHeight: 12 } },
        tooltip: { ...tooltip, mode: 'y', intersect: false, callbacks: { footer: items => 'Total: ' + items.reduce((a, i) => a + i.raw, 0) } } },
    },
  });

  // Evolución acumulada
  const ms = sortedMatches();
  const dates = [...new Set(ms.map(m => m.date))];
  const ds = S.evoSel.map((bid, i) => {
    let acc = 0;
    const data = dates.map(d => { ms.filter(m => m.date === d && (m.bandIds || []).includes(bid)).forEach(m => acc += matchPoints(m, bid)); return acc; });
    return { label: bandById(bid)?.name || '?', data, borderColor: SERIES[i], backgroundColor: SERIES[i], borderWidth: 2, pointRadius: 4, pointHoverRadius: 6, pointBorderColor: surf, pointBorderWidth: 2, tension: 0 };
  });
  charts.e = new Chart($('#ch-evo'), {
    type: 'line',
    data: { labels: dates.map(fmtDate), datasets: ds },
    options: {
      maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
      scales: { y: { beginAtZero: true, grid: { color: grid }, border: { display: false }, title: { display: true, text: 'Puntos acumulados' } }, x: { grid: { display: false } } },
      plugins: { legend: { position: 'top', align: 'start', labels: { boxWidth: 12, boxHeight: 2 } }, tooltip: { ...tooltip, itemSort: (a, b) => b.raw - a.raw } },
    },
  });
}

// ---------- Partidas ----------
function viewMatches() {
  const ms = sortedMatches().reverse();
  return `<section>
    <div class="head"><h2>Partidas</h2>${S.user ? `<button class="btn" data-action="new-match">+ Registrar partida</button>` : `<span class="hint">Entra para registrar partidas.</span>`}</div>
    ${ms.map(matchCard).join('') || `<div class="card empty">Aún no hay partidas.</div>`}
  </section>`;
}
function matchCard(m) {
  const wins = m.winnerBandIds || [];
  const rows = (m.bandIds || []).map(bid => {
    const b = bandById(bid); const r = resultFor(m.id, bid);
    const mine = b && canEditBand(b);
    return `<tr><td>${b ? `<a href="#" data-action="open-band" data-id="${bid}">${esc(b.name)}</a>` : '<i>banda borrada</i>'}${wins.includes(bid) ? ' <span class="tag win">Victoria</span>' : ''}
      <div class="sub">${b ? esc(userName(b.ownerUid)) : ''}</div></td>
      <td class="n">${r ? r.heroes : '–'}</td><td class="n">${r ? r.hench : '–'}</td>
      <td class="n pts">${matchPoints(m, bid)}${!r ? ` <span class="tag muted" title="Falta anotar las bajas">${mine ? '<a href="#" data-action="open-band" data-id="' + bid + '">anotar bajas</a>' : 'bajas pendientes'}</span>` : ''}</td></tr>`;
  }).join('');
  return `<div class="card match">
    <div class="mhead"><div><b>${fmtDate(m.date)}</b> · ${esc(m.scenario || 'Sin escenario')} ${m.bandIds.length > 2 ? '<span class="tag">multijugador</span>' : ''}${!wins.length ? ' <span class="tag muted">sin ganador</span>' : ''}</div>
      ${canEditMatch(m) ? `<div class="acts"><button class="btn ghost sm" data-action="edit-match" data-id="${m.id}">Editar</button><button class="btn ghost sm danger" data-action="del-match" data-id="${m.id}">Borrar</button></div>` : ''}</div>
    <table class="tbl sm"><thead><tr><th>Banda</th><th class="n">Héroes FdC</th><th class="n">Secuaces FdC</th><th class="n">Puntos</th></tr></thead><tbody>${rows}</tbody></table>
  </div>`;
}

function matchForm(m) {
  const editing = !!m;
  m = m || { date: today(), scenario: '', bandIds: [], winnerBandIds: [] };
  const bands = S.bands.filter(b => !b.retired || m.bandIds.includes(b.id)).sort((a, b) => a.name.localeCompare(b.name));
  openModal(`<h3>${editing ? 'Editar partida' : 'Registrar partida'}</h3>
    <form id="f-match">
      <div class="grid2"><label>Fecha<input type="date" name="date" value="${esc(m.date)}" required></label>
      <label>Escenario<input name="scenario" list="dl-esc" value="${esc(m.scenario)}" placeholder="Ej. Escaramuza"></label></div>
      <datalist id="dl-esc">${ESCENARIOS.map(e => `<option value="${esc(e)}">`).join('')}</datalist>
      <fieldset><legend>Bandas participantes (mínimo 2)</legend>
        ${bands.map(b => `<label class="chk"><input type="checkbox" name="band" value="${b.id}" ${m.bandIds.includes(b.id) ? 'checked' : ''}> ${esc(b.name)} <span class="sub">· ${esc(userName(b.ownerUid))}</span></label>`).join('') || '<p class="hint">No hay bandas registradas.</p>'}
      </fieldset>
      <fieldset><legend>Ganador</legend><p class="hint">Déjalo vacío si no hubo ganador. En partidas por equipos, marca todas las bandas ganadoras.</p>
        <div id="win-list"></div></fieldset>
      <p class="hint">Se aplican automáticamente ${PTS.jugar} punto por jugar y ${PTS.victoria} por ganar. Cada jugador anota después las bajas de su banda desde la ficha de la banda.</p>
      <div class="acts end"><button type="button" class="btn ghost" data-action="close-modal">Cancelar</button><button class="btn">Guardar</button></div>
    </form>`);
  const f = $('#f-match');
  const refreshWins = () => {
    const sel = [...f.querySelectorAll('[name=band]:checked')].map(i => i.value);
    const cur = new Set([...f.querySelectorAll('[name=win]:checked')].map(i => i.value).concat(refreshWins.first ? m.winnerBandIds : []));
    refreshWins.first = false;
    $('#win-list').innerHTML = sel.map(id => `<label class="chk"><input type="checkbox" name="win" value="${id}" ${cur.has(id) ? 'checked' : ''}> ${esc(bandById(id)?.name)}</label>`).join('') || '<p class="hint">Marca primero las bandas.</p>';
  };
  refreshWins.first = true; refreshWins();
  f.addEventListener('change', e => { if (e.target.name === 'band') refreshWins(); });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const bandIds = [...f.querySelectorAll('[name=band]:checked')].map(i => i.value);
    if (bandIds.length < 2) return toast('Marca al menos 2 bandas.', true);
    const winnerBandIds = [...f.querySelectorAll('[name=win]:checked')].map(i => i.value).filter(id => bandIds.includes(id));
    const data = {
      date: f.date.value, scenario: f.scenario.value.trim().slice(0, 80), bandIds, winnerBandIds,
      playerUids: [...new Set(bandIds.map(id => bandById(id).ownerUid))],
    };
    const ok = await guard(async () => {
      if (editing) await B.update('matches', m.id, data);
      else await B.add('matches', { ...data, createdBy: S.user.uid, createdAt: Date.now() });
    }, editing ? 'Partida actualizada' : 'Partida registrada');
    if (ok) { logAction(`${editing ? 'editó' : 'registró'} la partida del ${fmtDate(data.date)} (${bandIds.map(id => bandById(id).name).join(' vs ')})`); closeModal(); }
  });
}

// ---------- Bandas ----------
function viewBands() {
  const st = computeStats();
  const list = [...S.bands].sort((a, b) => (a.retired - b.retired) || st[b.id].total - st[a.id].total);
  return `<section>
    <div class="head"><h2>Bandas</h2>${S.user ? `<button class="btn" data-action="new-band">+ Nueva banda</button>` : `<span class="hint">Entra para crear tu banda.</span>`}</div>
    <div class="cards">${list.map(b => {
      const s = st[b.id];
      return `<div class="card band click ${b.retired ? 'retired' : ''}" data-action="open-band" data-id="${b.id}">
        <div class="bname">${esc(b.name)}</div><div class="sub">${esc(b.faction)} · ${esc(userName(b.ownerUid))}</div>
        <div class="bstats"><span><b>${s.total}</b> pts</span><span><b>${s.pj}</b> PJ</span><span><b>${s.v}</b> V</span><span>Valor <b>${bandRating(b)}</b></span></div>
        ${s.pending && canEditBand(b) ? `<div class="tag warn">Bajas pendientes en ${s.pending} partida${s.pending > 1 ? 's' : ''}</div>` : ''}
      </div>`;
    }).join('') || `<div class="card empty">Aún no hay bandas.</div>`}</div>
  </section>`;
}

function viewBand() {
  const b = bandById(S.bandId);
  if (!b) return `<section><p>Banda no encontrada.</p><button class="btn ghost" data-action="nav" data-view="bandas">Volver</button></section>`;
  const st = computeStats()[b.id];
  const edit = canEditBand(b);
  if (S.editingBand && edit) return bandEditor(b);
  const ms = sortedMatches().filter(m => (m.bandIds || []).includes(b.id)).reverse();
  const roster = (b.roster || []);
  return `<section>
    <div class="head"><div><button class="link" data-action="nav" data-view="bandas">← Bandas</button>
      <h2>${esc(b.name)} ${b.retired ? '<span class="tag muted">retirada</span>' : ''}</h2>
      <div class="sub">${esc(b.faction)} · Jugador: ${esc(userName(b.ownerUid))}</div></div>
      ${edit ? `<div class="acts"><button class="btn" data-action="edit-band">Editar banda</button></div>` : ''}</div>
    <div class="kpis">${kpi('Puntos', st.total)}${kpi('Partidas / victorias', st.pj + ' / ' + st.v)}${kpi('Héroes / secuaces FdC', st.heroes + ' / ' + st.hench)}${kpi('Valor de banda', bandRating(b))}</div>
    <div class="card"><h3>Tesorería</h3><p>Coronas de oro: <b>${int(b.crowns)}</b> · Piedra bruja: <b>${int(b.wyrdstone)}</b></p>${b.notes ? `<p class="notes">${esc(b.notes)}</p>` : ''}</div>
    <div class="card flush"><h3 class="pad">Miembros</h3>
      <table class="tbl"><thead><tr><th>Nombre</th><th>Tipo</th><th class="n">Nº</th><th class="n">Exp.</th><th>Equipo</th><th>Habilidades / heridas</th></tr></thead><tbody>
      ${roster.map(x => `<tr class="${x.dead ? 'dead' : ''}"><td><b>${esc(x.name)}</b>${x.dead ? ' <span class="tag muted">baja</span>' : ''}<div class="sub">${KIND_LABEL[x.kind] || ''}</div></td><td>${esc(x.type)}</td>
        <td class="n">${int(x.count) || 1}</td><td class="n">${int(x.xp)}</td><td>${esc(x.equipment)}</td><td>${esc(x.notes)}</td></tr>`).join('')
        || `<tr><td colspan="6" class="empty">Sin miembros.</td></tr>`}</tbody></table></div>
    <div class="card flush"><h3 class="pad">Partidas y bajas enemigas causadas</h3>
      ${edit ? `<p class="hint pad">Anota cuántos enemigos dejó fuera de combate tu banda en cada partida. Los puntos se suman solos.</p>` : ''}
      <table class="tbl"><thead><tr><th>Fecha</th><th>Rivales</th><th class="n">Héroes FdC</th><th class="n">Secuaces FdC</th><th class="n">Puntos</th>${edit ? '<th></th>' : ''}</tr></thead><tbody>
      ${ms.map(m => {
        const r = resultFor(m.id, b.id);
        const rivals = m.bandIds.filter(id => id !== b.id).map(id => esc(bandById(id)?.name || '?')).join(', ');
        const win = (m.winnerBandIds || []).includes(b.id);
        return `<tr><td>${fmtDate(m.date)}<div class="sub">${esc(m.scenario)}</div></td><td>${rivals}${win ? ' <span class="tag win">Victoria</span>' : ''}</td>
          ${edit
            ? `<td class="n"><input class="num" type="number" min="0" max="99" id="rh-${m.id}" value="${r ? r.heroes : ''}" placeholder="0"></td>
               <td class="n"><input class="num" type="number" min="0" max="99" id="rs-${m.id}" value="${r ? r.hench : ''}" placeholder="0"></td>
               <td class="n pts">${matchPoints(m, b.id)}</td><td><button class="btn sm ${r ? 'ghost' : ''}" data-action="save-result" data-mid="${m.id}">${r ? 'Actualizar' : 'Guardar'}</button></td>`
            : `<td class="n">${r ? r.heroes : '–'}</td><td class="n">${r ? r.hench : '–'}</td><td class="n pts">${matchPoints(m, b.id)}</td>`}</tr>`;
      }).join('') || `<tr><td colspan="6" class="empty">Esta banda aún no ha jugado.</td></tr>`}</tbody></table></div>
  </section>`;
}

function memberRow(x, i) {
  return `<tr data-i="${i}">
    <td><select name="kind">${Object.entries(KIND_LABEL).map(([k, l]) => `<option value="${k}" ${x.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
    <td><input name="name" value="${esc(x.name)}" placeholder="Nombre"></td>
    <td><input name="type" value="${esc(x.type)}" placeholder="Ej. Campeón"></td>
    <td><input name="count" type="number" min="1" max="20" class="num" value="${int(x.count) || 1}"></td>
    <td><input name="xp" type="number" min="0" max="999" class="num" value="${int(x.xp)}"></td>
    <td><input name="equipment" value="${esc(x.equipment)}"></td>
    <td><input name="notes" value="${esc(x.notes)}"></td>
    <td class="c"><input name="dead" type="checkbox" ${x.dead ? 'checked' : ''} title="Muerto / baja definitiva"></td>
    <td><button type="button" class="btn ghost sm danger" data-action="del-member" title="Quitar">✕</button></td></tr>`;
}

function bandEditor(b) {
  const isNew = !b.id;
  return `<section>
    <div class="head"><h2>${isNew ? 'Nueva banda' : 'Editar ' + esc(b.name)}</h2></div>
    <form id="f-band" class="card">
      <div class="grid2"><label>Nombre de la banda<input name="bname" value="${esc(b.name)}" required maxlength="60"></label>
      <label>Facción<input name="faction" list="dl-fac" value="${esc(b.faction)}" maxlength="60"></label></div>
      <datalist id="dl-fac">${FACCIONES.map(f => `<option value="${esc(f)}">`).join('')}</datalist>
      <div class="grid3"><label>Coronas de oro<input type="number" min="0" name="crowns" value="${int(b.crowns)}"></label>
      <label>Piedra bruja<input type="number" min="0" name="wyrdstone" value="${int(b.wyrdstone)}"></label>
      <label class="chk inline"><input type="checkbox" name="retired" ${b.retired ? 'checked' : ''}> Banda retirada</label></div>
      <label>Notas<textarea name="bnotes" rows="2" maxlength="1000">${esc(b.notes)}</textarea></label>
      <h3>Miembros</h3>
      <div class="scroll"><table class="tbl edit"><thead><tr><th>Clase</th><th>Nombre</th><th>Tipo</th><th>Nº</th><th>Exp.</th><th>Equipo</th><th>Habilidades / heridas</th><th>Baja</th><th></th></tr></thead>
        <tbody id="roster">${(b.roster || []).map(memberRow).join('')}</tbody></table></div>
      <div class="acts"><button type="button" class="btn ghost sm" data-action="add-member" data-kind="heroe">+ Héroe</button>
        <button type="button" class="btn ghost sm" data-action="add-member" data-kind="secuaz">+ Grupo de secuaces</button>
        <button type="button" class="btn ghost sm" data-action="add-member" data-kind="espada">+ Espada de alquiler</button></div>
      <div class="acts end">
        ${!isNew ? `<button type="button" class="btn ghost danger" data-action="del-band" data-id="${b.id}">Borrar banda</button><span class="grow"></span>` : ''}
        <button type="button" class="btn ghost" data-action="cancel-band">Cancelar</button><button class="btn">Guardar</button></div>
    </form></section>`;
}

function readBandForm() {
  const f = $('#f-band');
  const roster = [...f.querySelectorAll('#roster tr')].map(tr => {
    const g = n => tr.querySelector(`[name=${n}]`);
    return { kind: g('kind').value, name: g('name').value.trim().slice(0, 60), type: g('type').value.trim().slice(0, 60), count: int(g('count').value) || 1,
      xp: int(g('xp').value), equipment: g('equipment').value.trim().slice(0, 300), notes: g('notes').value.trim().slice(0, 300), dead: g('dead').checked };
  }).filter(x => x.name || x.type);
  return { name: f.bname.value.trim().slice(0, 60), faction: f.faction.value.trim().slice(0, 60), crowns: int(f.crowns.value), wyrdstone: int(f.wyrdstone.value),
    retired: f.retired.checked, notes: f.bnotes.value.trim().slice(0, 1000), roster };
}

// ---------- Historial ----------
function viewLog() {
  return `<section><div class="head"><h2>Historial de cambios</h2></div>
    <div class="card flush"><ul class="log">${S.log.map(l => `<li><span class="when">${fmtTime(l.at)}</span> <b>${esc(l.name)}</b> ${esc(l.text)}</li>`).join('') || '<li class="empty">Sin cambios todavía.</li>'}</ul></div>
    <p class="hint">Se muestran los últimos 150 cambios.</p></section>`;
}

// ---------- Modal ----------
function openModal(html) { $('#modal-body').innerHTML = html; $('#modal').classList.add('open'); }
function closeModal() { $('#modal').classList.remove('open'); $('#modal-body').innerHTML = ''; }

// ---------- Eventos ----------
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-action]'); if (!el) return;
  const a = el.dataset.action, id = el.dataset.id;
  if (el.tagName === 'A') e.preventDefault();
  switch (a) {
    case 'nav': S.view = el.dataset.view; S.editingBand = false; render(); break;
    case 'login': guard(() => B.signIn()); break;
    case 'logout': B.signOut(); break;
    case 'profile': {
      openModal(`<h3>Tu nombre en la campaña</h3><form id="f-prof"><label>Nombre<input name="name" maxlength="40" value="${esc(userName(S.user.uid))}" required></label>
        <div class="acts end"><button type="button" class="btn ghost" data-action="close-modal">Cancelar</button><button class="btn">Guardar</button></div></form>`);
      $('#f-prof').addEventListener('submit', async ev => {
        ev.preventDefault(); const name = ev.target.name.value.trim();
        if (await guard(() => B.set('users', S.user.uid, { name }), 'Nombre actualizado')) closeModal();
      });
      break;
    }
    case 'close-modal': closeModal(); break;
    case 'clasif-mode': S.clasifMode = el.dataset.mode; render(); break;
    case 'open-band': S.view = 'banda'; S.bandId = id; S.editingBand = false; render(); window.scrollTo(0, 0); break;
    case 'evo-toggle': {
      const i = S.evoSel.indexOf(id);
      if (i >= 0) S.evoSel.splice(i, 1); else if (S.evoSel.length < 5) S.evoSel.push(id); else return toast('Máximo 5 bandas a la vez.', true);
      render(); break;
    }
    case 'new-match': matchForm(); break;
    case 'edit-match': matchForm(S.matches.find(m => m.id === id)); break;
    case 'del-match': {
      const m = S.matches.find(m => m.id === id);
      if (el.dataset.confirm !== '1') { el.dataset.confirm = '1'; el.textContent = '¿Seguro?'; return; }
      if (await guard(() => B.remove('matches', id), 'Partida borrada')) logAction(`borró la partida del ${fmtDate(m.date)}`);
      break;
    }
    case 'new-band': S.view = 'banda'; S.bandId = null; S.editingBand = true;
      $('#main').innerHTML = bandEditor({ name: '', faction: '', crowns: 500, wyrdstone: 0, notes: '', roster: [] }); break;
    case 'edit-band': S.editingBand = true; render(); break;
    case 'cancel-band': S.editingBand = false; if (!S.bandId) S.view = 'bandas'; render(); break;
    case 'add-member': {
      const tb = $('#roster'); tb.insertAdjacentHTML('beforeend', memberRow({ kind: el.dataset.kind, name: '', type: '', count: 1, xp: 0, equipment: '', notes: '', dead: false }, tb.children.length));
      tb.lastElementChild.querySelector('[name=name]').focus(); break;
    }
    case 'del-member': el.closest('tr').remove(); break;
    case 'del-band': {
      const b = bandById(id);
      if (S.matches.some(m => (m.bandIds || []).includes(id))) return toast('Esta banda tiene partidas: márcala como "retirada" en vez de borrarla.', true);
      if (el.dataset.confirm !== '1') { el.dataset.confirm = '1'; el.textContent = '¿Seguro? Pulsa otra vez'; return; }
      if (await guard(() => B.remove('bands', id), 'Banda borrada')) { logAction(`borró la banda ${b.name}`); S.view = 'bandas'; S.editingBand = false; render(); }
      break;
    }
    case 'save-result': {
      const mid = el.dataset.mid, b = bandById(S.bandId), m = S.matches.find(x => x.id === mid);
      const heroes = Math.min(99, int($('#rh-' + mid).value)), hench = Math.min(99, int($('#rs-' + mid).value));
      const ok = await guard(() => B.set('results', mid + '_' + b.id, { matchId: mid, bandId: b.id, ownerUid: b.ownerUid, heroes, hench, updatedAt: Date.now() }), 'Bajas guardadas');
      if (ok) logAction(`anotó ${heroes} héroe(s) y ${hench} secuaz(es) fuera de combate para ${b.name} (partida del ${fmtDate(m.date)})`);
      break;
    }
  }
});

document.addEventListener('change', e => {
  if (e.target.matches('[data-action=demo-user]')) B.switchUser(e.target.value);
});

document.addEventListener('submit', async e => {
  if (e.target.id !== 'f-band') return;
  e.preventDefault();
  const data = readBandForm();
  if (!data.name) return toast('Pon un nombre a la banda.', true);
  const isNew = !S.bandId;
  const ok = await guard(async () => {
    if (isNew) S.bandId = await B.add('bands', { ...data, ownerUid: S.user.uid, createdAt: Date.now(), updatedAt: Date.now() });
    else await B.update('bands', S.bandId, { ...data, updatedAt: Date.now() });
  }, isNew ? 'Banda creada' : 'Banda guardada');
  if (ok) { logAction(`${isNew ? 'creó' : 'editó'} la banda ${data.name}`); S.editingBand = false; render(); }
});

$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

// ---------- Arranque ----------
(async function start() {
  document.title = NOMBRE_CAMPANA; $('#title').textContent = NOMBRE_CAMPANA;
  B = await initBackend();
  if (B.mode === 'demo') $('#demo-banner').hidden = false;
  let rerender = () => { clearTimeout(rerender._t); rerender._t = setTimeout(() => { const ae = document.activeElement;
      const typing = ae && ae.matches('#main input, #main textarea, #main select');
      if (!S.editingBand && !typing && !$('#modal').classList.contains('open')) render(); }, 30); };
  const onErr = err => { console.error(err); toast('No se pudieron cargar los datos: ' + err.message, true); };
  const ensureUser = () => {
    if (S.user && S.usersLoaded && B.mode === 'firebase' && !S.users[S.user.uid]) {
      S.users[S.user.uid] = { name: S.user.name };
      B.set('users', S.user.uid, { name: S.user.name }).catch(console.error);
    }
  };
  B.watch('users', arr => { S.users = Object.fromEntries(arr.map(u => [u.id, u])); S.usersLoaded = true; ensureUser(); rerender(); }, onErr);
  B.watch('admins', arr => { S.admins = new Set(arr.map(a => a.id)); rerender(); }, onErr);
  B.watch('bands', arr => { S.bands = arr; rerender(); }, onErr);
  B.watch('matches', arr => { S.matches = arr; rerender(); }, onErr);
  B.watch('results', arr => { S.results = arr; rerender(); }, onErr);
  B.watch('log', arr => { S.log = arr; if (S.view === 'historial') rerender(); }, onErr);
  B.onAuth(async u => {
    S.user = u; ensureUser(); S.editingBand = false;
    render();
  });
  document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => { S.view = b.dataset.view; S.editingBand = false; render(); }));
  render();
})();
