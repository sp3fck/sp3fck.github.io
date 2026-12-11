/* Strona Meshtastic: przełącznik nodów, kafelek statusu, telemetria, lista bramek, graf ścieżek, wykresy SNR i RSSI, tabela pakietów
   i porównanie wybranych nodów (sekcja z własnym wyborem nodów i okresu).
   Dane: window.MESH_DATA z data/mesh.latest.js (workflow mesh-sync.yml, co ok. 30 min, źródło: lorastats.pl).
   Czas w danych jest w UTC; na stronie pokazujemy czas lokalny przeglądarki.
   Przełącznik na górze strony wybiera node — wszystkie sekcje poniżej pokazują dane tylko dla niego. */
(function () {
  const D = window.MESH_DATA;
  const root = document.getElementById('mesh');
  if (!root) return;
  const $ = id => document.getElementById(id);
  const t = (en, pl) => `<span lang="en">${en}</span><span lang="pl">${pl}</span>`;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Format danych: "nodes" (moje nody); starszy plik miał jeden "node", a raporty i ścieżki bez pola "from".
  const NODES = D && D.nodes ? Object.entries(D.nodes).map(([id, n]) => ({ ...n, id })) : D && D.node ? [D.node] : [];
  if (!NODES.length) {
    $('mesh-state').innerHTML = t('No data yet', 'Brak danych');
    return;
  }
  const MINE = new Map(NODES.map(n => [n.id, n]));
  const ALL = (D.reports || []).map(r => ({ ...r, from: r.from || NODES[0].id, ms: Date.parse(r.t) })).filter(r => !Number.isNaN(r.ms));
  const ALL_ROUTES = (D.routes || []).map(r => ({ ...r, from: r.from || NODES[0].id }));
  const names = D.names || D.gateways || {}; // "gateways" to stary format danych (sprzed grafu ścieżek)
  const info = id => MINE.get(id) || names[id] || {};
  const gwName = id => { const g = info(id); return esc(g.longName || g.shortName || id); };

  const ACTIVE_MS = 6 * 3600e3; // node nadaje co kilka godzin
  const DAY = 864e5;
  const ROLES = { 0: 'client', 1: 'client mute', 2: 'router', 4: 'repeater', 5: 'tracker', 6: 'sensor', 11: 'router late', 12: 'client base' };
  const num = (v, digits = 1) => {
    const s = Math.abs(v).toFixed(digits), sign = v < 0 ? '−' : '';
    return t(sign + s, sign + s.replace('.', ','));
  };
  const snr = v => v == null ? '—' : `${num(v, 2)} dB`;
  const rssi = v => v == null ? '—' : `${num(v, 0)} dBm`;
  const hops = h => h == null ? '—' : h === 0 ? t('direct', 'bezpośrednio') : String(h);
  const TYPES = { position: ['position', 'pozycja'], nodeinfo: ['node info', 'dane noda'], text: ['message', 'wiadomość'], telemetry: ['telemetry', 'telemetria'], traceroute: ['traceroute', 'traceroute'] };
  const type = k => TYPES[k] ? t(...TYPES[k]) : esc(k || '—');
  const stamp = (ms, year = false) => {
    const d = new Date(ms), o = { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }), hour: '2-digit', minute: '2-digit' };
    return t(d.toLocaleString('en-GB', o), d.toLocaleString('pl-PL', o));
  };
  function ago(ms) {
    const m = Math.max(0, Math.round((Date.now() - ms) / 60e3));
    if (m < 1) return t('just now', 'przed chwilą');
    if (m < 60) return t(`${m} min ago`, `${m} min temu`);
    const h = Math.floor(m / 60), r = m % 60;
    if (h < 48) return t(`${h} h ${r} min ago`, `${h} h ${r} min temu`);
    const d = Math.floor(h / 24);
    return t(`${d} days ago`, `${d} dni temu`);
  }
  const seenOf = id => {
    let m = Date.parse((MINE.get(id) || {}).lastSeen) || 0;
    for (const r of ALL) if (r.from === id && r.ms > m) m = r.ms;
    return m;
  };
  const isActive = ms => !!ms && Date.now() - ms < ACTIVE_MS;

  // Bieżący node i jego dane; view: 'node' (sekcje jednego noda) albo 'compare' (porównanie nodów)
  let cur, node, reports = [], routes = [], view = 'node';
  const COMPARE = 'compare';
  const canCompare = NODES.length > 1 && !!$('mesh-compare');

  // ---- zwijane sekcje: przycisk w nagłówku chowa treść; wybór zapamiętujemy, domyślnie otwarte są te z data-open
  const FOLD_KEY = 'sp3fck-mesh-folds';
  const folds = (() => { try { return JSON.parse(localStorage.getItem(FOLD_KEY)) || {}; } catch (e) { return {}; } })();
  document.querySelectorAll('[data-fold]').forEach(btn => {
    const key = btn.dataset.fold, body = $(btn.getAttribute('aria-controls'));
    const host = btn.closest('.mesh-fold') || btn.closest('section');
    const set = open => {
      btn.setAttribute('aria-expanded', String(open));
      body.hidden = !open;
      host.classList.toggle('is-folded', !open);
    };
    set(typeof folds[key] === 'boolean' ? folds[key] : btn.hasAttribute('data-open'));
    btn.addEventListener('click', () => {
      const open = btn.getAttribute('aria-expanded') !== 'true';
      set(open);
      folds[key] = open;
      try { localStorage.setItem(FOLD_KEY, JSON.stringify(folds)); } catch (e) {}
    });
  });

  // ---- przełącznik nodów (+ przycisk porównania na końcu)
  const sw = $('mesh-switch');
  function buildSwitch() {
    if (!sw) return;
    sw.hidden = NODES.length < 2;
    sw.innerHTML = NODES.map(n => `<button type="button" data-node="${esc(n.id)}" aria-pressed="false">` +
      `<span class="mesh-dot" aria-hidden="true"></span><b>${esc(n.longName || n.id)}</b>` +
      `<small>${ROLES[n.role] ? `${esc(ROLES[n.role])} · ` : ''}<span class="mesh-sw-state"></span></small></button>`).join('') +
      (canCompare ? `<button type="button" class="mesh-sw-cmp" data-node="${COMPARE}" aria-pressed="false">` +
        `<span class="mesh-sw-ico" aria-hidden="true"></span><b>${t('Compare', 'Porównanie')}</b>` +
        `<small>${t(`${NODES.length} nodes side by side`, `${NODES.length} ${NODES.length % 10 >= 2 && NODES.length % 10 <= 4 && (NODES.length % 100 < 10 || NODES.length % 100 >= 20) ? 'nody' : 'nodów'} obok siebie`)}</small></button>` : '');
    sw.addEventListener('click', e => {
      const b = e.target.closest('[data-node]');
      if (!b) return;
      const id = b.dataset.node;
      if (id === COMPARE ? view !== COMPARE : view === COMPARE || id !== cur) select(id, true);
    });
  }
  function refreshSwitch() {
    if (!sw) return;
    sw.querySelectorAll('[data-node]').forEach(b => {
      const id = b.dataset.node;
      b.setAttribute('aria-pressed', String(view === COMPARE ? id === COMPARE : id === cur));
      if (id === COMPARE) return;
      const on = isActive(seenOf(id));
      b.querySelector('.mesh-dot').classList.toggle('is-on', on);
      b.querySelector('.mesh-sw-state').innerHTML = on ? t('active', 'aktywny') : t('quiet', 'cisza');
    });
  }
  const store = {
    get() { try { return localStorage.getItem('sp3fck-mesh-node'); } catch (e) { return null; } },
    set(v) { try { localStorage.setItem('sp3fck-mesh-node', v); } catch (e) {} }
  };

  // ---- kafelek statusu, bramki i ostatnie pakiety
  function renderStatus() {
    const seen = seenOf(cur), active = isActive(seen);
    root.classList.toggle('is-active', active);
    $('mesh-state').innerHTML = active ? t('Active', 'Aktywny') : t('Quiet', 'Cisza');
    $('mesh-seen').innerHTML = seen ? `${t('Last heard', 'Ostatnio słyszany')} ${ago(seen)}` : t('Not heard yet', 'Jeszcze nie słyszany');
    $('mesh-seen-at').innerHTML = seen ? stamp(seen) : '';
  }
  function renderNode() {
    const last = reports[reports.length - 1];
    $('mesh-name').textContent = node.longName || node.id;
    // opis sprzętu: tylko karta wybranego noda (node bez karty — cały blok znika)
    const about = $('mesh-about');
    if (about) {
      let any = false;
      about.querySelectorAll('[data-about]').forEach(a => { a.hidden = a.dataset.about !== cur; any = any || !a.hidden; });
      about.hidden = !any;
    }
    const src = $('mesh-src-link');
    if (src) src.href = `https://lorastats.pl/Node/${encodeURIComponent(cur)}`;
    renderStatus();
    $('mesh-gw').innerHTML = last ? gwName(last.gw) : '—';
    // SNR i RSSI ostatniego odbioru w jednym kafelku (RSSI mają tylko raporty od grudnia 2026)
    $('mesh-snr').innerHTML = !last ? '—' : last.rssi != null ? `${snr(last.snr)} · ${rssi(last.rssi)}` : snr(last.snr);
    $('mesh-count').textContent = reports.filter(r => r.ms > Date.now() - DAY).length;

    const byGw = new Map();
    for (const r of reports) {
      const g = byGw.get(r.gw) || { n: 0, sum: 0, k: 0, best: -Infinity, rsum: 0, rk: 0, hops: new Set(), last: 0 };
      g.n++;
      if (r.snr != null) { g.sum += r.snr; g.k++; g.best = Math.max(g.best, r.snr); }
      if (r.rssi != null) { g.rsum += r.rssi; g.rk++; }
      if (r.hops != null) g.hops.add(r.hops);
      g.last = Math.max(g.last, r.ms);
      byGw.set(r.gw, g);
    }
    $('mesh-gateways').innerHTML = [...byGw].sort((a, b) => b[1].n - a[1].n).map(([id, g]) => `
      <tr><td>${gwName(id)}</td><td>${g.n}</td><td>${g.k ? snr(g.sum / g.k) : '—'}</td><td>${g.k ? snr(g.best) : '—'}</td>
      <td>${g.rk ? rssi(g.rsum / g.rk) : '—'}</td>
      <td>${g.hops.size ? [...g.hops].sort().map(hops).join(', ') : '—'}</td><td>${ago(g.last)}</td></tr>`).join('')
      || `<tr><td colspan="7">${t('No gateway has reported this node yet.', 'Żadna bramka nie zgłosiła jeszcze tego noda.')}</td></tr>`;

    // tabela ostatnich pakietów (widok tabelaryczny wykresów SNR i RSSI)
    $('mesh-packets').innerHTML = reports.slice(-20).reverse().map(r =>
      `<tr><td>${stamp(r.ms)}</td><td>${gwName(r.gw)}</td><td>${snr(r.snr)}</td><td>${rssi(r.rssi)}</td><td>${hops(r.hops)}</td><td>${type(r.type)}</td></tr>`).join('');
  }

  // ---- graf ścieżek: którędy pakiety wybranego noda docierają do bramek
  // Jeden odbiór (pakiet × bramka) = jedna ścieżka. Pełną ścieżkę daje traceroute; z raportu znamy liczbę skoków
  // i ostatni bajt ID przekaźnika — rozpoznajemy go, gdy pasuje do dokładnie jednego znanego noda.
  // Odcinki, których sieć nie zgłosiła, rysujemy przerywaną linią.
  const graph = (function () {
    const box = $('mesh-graph'), svg = $('mesh-graph-svg'), gtip = $('mesh-graph-tip');
    if (!box) return { update() {} };
    const UNK = 'ffffffff';
    const pl = () => document.documentElement.lang === 'pl';
    const plural = (n, one, few, many) => n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many;
    const packets = n => [`${n} packet${n === 1 ? '' : 's'}`, `${n} ${plural(n, 'pakiet', 'pakiety', 'pakietów')}`];
    const hopsTxt = n => [`${n} hop${n === 1 ? '' : 's'}`, `${n} ${plural(n, 'skok', 'skoki', 'skoków')}`];
    const db = v => { const s = `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`; return [`${s} dB`, `${s.replace('.', ',')} dB`]; };
    const short = id => info(id).shortName || id.slice(-4);
    const long = id => info(id).longName || short(id);
    const r1 = v => Math.round(v * 10) / 10;

    let ME, nodes = new Map(), edges = new Map(), E = [], cols = [], dist = new Map(), maxN = 1;
    let xy = new Map(), vert = false, lastW = 0;

    function build() {
      ME = cur;
      const ids = new Set([...MINE.keys(), ...Object.keys(names)]);
      routes.forEach(r => r.paths.forEach(p => p.forEach(id => { if (id !== UNK) ids.add(id); })));
      const byByte = new Map();
      ids.forEach(id => { const b = id.slice(-2); byByte.set(b, byByte.has(b) ? null : id); });

      const recs = new Map();
      for (const r of routes) {
        const ms = Date.parse(r.t);
        for (const p of r.paths) if (p[p.length - 1] !== UNK) recs.set(`${r.id}|${p[p.length - 1]}`, { trail: p, ms, snr: null });
      }
      for (const r of reports) {
        const key = `${r.id}|${r.gw}`, have = recs.get(key);
        if (have) { have.ms = r.ms; have.snr = r.snr; continue; }
        const relay = r.relay ? byByte.get(r.relay) : null;
        let trail;
        if (r.hops === 0 || relay === ME) trail = [ME, r.gw];
        else if (r.hops == null || !('relay' in r)) continue; // raport sprzed zapisu przekaźników: nie wiadomo, którędy szedł
        else if (relay && relay !== r.gw) trail = [ME, ...Array(r.hops - 1).fill(UNK), relay, r.gw];
        else trail = [ME, ...Array(r.hops).fill(UNK), r.gw];
        recs.set(key, { trail, ms: r.ms, snr: r.snr });
      }

      nodes = new Map();
      edges = new Map();
      const rows = new Map();
      const nodeOf = id => {
        if (!nodes.has(id)) nodes.set(id, { id, heard: 0, snrSum: 0, snrN: 0, relayed: 0, on: new Set() });
        return nodes.get(id);
      };
      for (const { trail, ms, snr: s } of recs.values()) {
        const hopIds = [], used = [];
        let prev = null, gap = 0;
        for (const id of trail) {
          if (id === UNK) { gap++; continue; }
          if (id === prev) continue;
          nodeOf(id);
          hopIds.push(id);
          if (prev) {
            const key = `${prev}>${id}${gap ? '?' : ''}`;
            const e = edges.get(key) || { key, a: prev, b: id, n: 0, gaps: new Set(), last: 0 };
            e.n++;
            if (gap) e.gaps.add(gap);
            e.last = Math.max(e.last, ms);
            edges.set(key, e);
            used.push(key);
          }
          prev = id;
          gap = 0;
        }
        if (hopIds.length < 2) continue;
        const gw = nodes.get(hopIds[hopIds.length - 1]);
        gw.heard++;
        if (s != null) { gw.snrSum += s; gw.snrN++; }
        hopIds.slice(1, -1).forEach(id => nodes.get(id).relayed++);
        hopIds.forEach(id => used.forEach(k => nodes.get(id).on.add(k)));
        const rk = trail.join(',');
        const row = rows.get(rk) || { trail, n: 0, last: 0 };
        row.n++;
        row.last = Math.max(row.last, ms);
        rows.set(rk, row);
      }
      E = [...edges.values()];
      maxN = Math.max(1, ...E.map(e => e.n));

      // Kolumny = najkrótsza liczba skoków od noda (nieznany odcinek liczy się jako tyle skoków, ile zgłosił raport).
      dist = new Map([[ME, 0]]);
      for (let i = 0, changed = true; changed && i < 40; i++) {
        changed = false;
        for (const e of E) {
          const d = dist.get(e.a);
          if (d == null) continue;
          const nd = d + 1 + (e.gaps.size ? Math.min(...e.gaps) : 0);
          if (!(dist.get(e.b) <= nd)) { dist.set(e.b, nd); changed = true; }
        }
      }
      const layers = [];
      dist.forEach((d, id) => { if (nodes.has(id)) (layers[d] = layers[d] || []).push(id); });
      cols = layers.filter(Boolean);
      const busy = id => nodes.get(id).heard + nodes.get(id).relayed;
      cols.forEach(c => c.sort((a, b) => busy(b) - busy(a)));
      // Kolejność w kolumnie: kilka przebiegów barycentrum, żeby linie mniej się krzyżowały.
      const pos = new Map();
      const spread = c => c.forEach((id, i) => pos.set(id, c.length > 1 ? i / (c.length - 1) : .5));
      cols.forEach(spread);
      for (let it = 0; it < 8; it++) {
        const fwd = it % 2 === 0;
        for (const c of fwd ? cols.slice(1) : cols.slice(0, -1).reverse()) {
          const bc = new Map(c.map(id => {
            let sum = 0, w = 0;
            for (const e of E) {
              const o = fwd ? (e.b === id ? e.a : null) : (e.a === id ? e.b : null);
              if (o && o !== id && pos.has(o)) { sum += pos.get(o) * e.n; w += e.n; }
            }
            return [id, w ? sum / w : pos.get(id)];
          }));
          c.sort((a, b) => bc.get(a) - bc.get(b));
          spread(c);
        }
      }

      // tabela (widok tabelaryczny grafu)
      $('mesh-paths').innerHTML = [...rows.values()].sort((a, b) => b.n - a.n || b.last - a.last).map(r =>
        `<tr><td>${r.trail.map(id => id === UNK ? '?' : esc(short(id))).join(' → ')}</td><td>${r.n}</td><td>${ago(r.last)}</td></tr>`).join('');
    }

    const kind = id => id === ME ? 'me' : nodes.get(id).heard ? 'gw' : 'relay';
    function facts(id) {
      const n = nodes.get(id), out = [];
      const role = info(id).role;
      if (id === ME) out.push(['my node', 'mój node']);
      else if (MINE.has(id)) out.push(['my other node', 'mój drugi node']);
      else if (ROLES[role]) out.push([`role: ${ROLES[role]}`, `rola: ${ROLES[role]}`]);
      if (n.heard) {
        const [en, plTxt] = packets(n.heard);
        let line = [`gateway – heard ${en}`, `bramka – odebrała ${plTxt}`];
        if (n.snrN) { const [a, b] = db(n.snrSum / n.snrN); line = [`${line[0]}, avg SNR ${a}`, `${line[1]}, średni SNR ${b}`]; }
        out.push(line);
      }
      if (n.relayed) { const [en, plTxt] = packets(n.relayed); out.push([`relayed ${en}`, `przekazał ${plTxt}`]); }
      if (id !== ME) { const [en, plTxt] = hopsTxt(dist.get(id)); out.push([`shortest path: ${en}`, `najkrótsza droga: ${plTxt}`]); }
      return out;
    }
    function edgeFacts(e) {
      const [en, plTxt] = packets(e.n), out = [[en, plTxt]];
      if (e.gaps.size) {
        const g = [...e.gaps].sort((a, b) => a - b), span = g.length > 1 ? `${g[0]}–${g[g.length - 1]}` : String(g[0]);
        const many = g[g.length - 1];
        out.push([`+ ${span} unreported hop${many === 1 ? '' : 's'} in between`, `+ ${span} ${plural(many, 'niezgłoszony skok', 'niezgłoszone skoki', 'niezgłoszonych skoków')} po drodze`]);
      }
      return out;
    }

    // ---- rysowanie (układ poziomy na szerokim ekranie, pionowy na wąskim)
    function curve(a, b) {
      const [x1, y1] = xy.get(a), [x2, y2] = xy.get(b);
      if (!vert) {
        if (x2 - x1 > 1) { const m = r1((x1 + x2) / 2); return `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`; }
        const k = r1(40 + Math.abs(y2 - y1) * .3);
        return `M${x1} ${y1}C${r1(x1 + k)} ${y1} ${r1(x2 + k)} ${y2} ${x2} ${y2}`;
      }
      if (y2 - y1 > 1) { const m = r1((y1 + y2) / 2); return `M${x1} ${y1}C${x1} ${m} ${x2} ${m} ${x2} ${y2}`; }
      const k = r1(34 + Math.abs(x2 - x1) * .3);
      return `M${x1} ${y1}C${x1} ${r1(y1 + k)} ${x2} ${r1(y2 + k)} ${x2} ${y2}`;
    }
    function render(force) {
      const W = Math.round(box.clientWidth);
      if (!W) { lastW = 0; return; } // sekcja zwinięta: narysujemy po rozwinięciu (ResizeObserver)
      if (!E.length || (W === lastW && !force)) return;
      lastW = W;
      vert = W < 640;
      const most = Math.max(...cols.map(c => c.length));
      xy = new Map();
      let H;
      if (!vert) {
        const gap = 62, top = 22, padL = 34, padR = 70;
        H = top + (most - 1) * gap + 40;
        cols.forEach((c, ci) => c.forEach((id, i) => xy.set(id, [
          r1(cols.length > 1 ? padL + ci * (W - padL - padR) / (cols.length - 1) : W / 2),
          r1(top + (most - 1) * gap / 2 + (i - (c.length - 1) / 2) * gap)])));
      } else {
        const gap = 92, top = 22, pad = 30;
        H = top + (cols.length - 1) * gap + 50;
        cols.forEach((c, ci) => {
          const step = c.length > 1 ? Math.min(86, (W - 2 * pad - 30) / (c.length - 1)) : 0;
          c.forEach((id, i) => xy.set(id, [r1(W / 2 - 15 + (i - (c.length - 1) / 2) * step), top + ci * gap]));
        });
      }
      const isPl = pl();
      let s = '<g>';
      for (const e of [...E].sort((a, b) => b.n - a.n)) {
        const w = (1.5 + 4.5 * Math.sqrt(e.n / maxN)).toFixed(1);
        s += `<path class="mg-edge${e.gaps.size ? ' is-gap' : ''}" data-e="${esc(e.key)}" d="${curve(e.a, e.b)}" stroke-width="${w}"/>`;
      }
      s += '</g><g>' + E.map(e => `<path class="mg-hit" data-e="${esc(e.key)}" d="${curve(e.a, e.b)}"/>`).join('') + '</g><g>';
      for (const [id, [x, y]] of xy) {
        const k = kind(id);
        const shape = k === 'me' ? '<circle class="mg-halo" r="15"/><circle class="mg-me" r="9"/>'
          : k === 'gw' ? '<rect class="mg-gw" x="-7.5" y="-7.5" width="15" height="15" rx="3"/>'
          : '<circle class="mg-relay" r="6.5"/>';
        const label = vert ? `x="${k === 'me' ? 20 : 13}" y="4" text-anchor="start"` : `y="${k === 'me' ? 31 : 26}" text-anchor="middle"`;
        const aria = `${long(id)} (${short(id)}): ${facts(id).map(f => f[isPl ? 1 : 0]).join('; ')}`;
        s += `<g class="mg-node" data-n="${esc(id)}" tabindex="0" role="img" aria-label="${esc(aria)}" transform="translate(${x} ${y})">` +
          `<circle class="mg-pad" r="16"/><circle class="mg-ring" r="${k === 'me' ? 19 : 13}"/>${shape}<text ${label}>${esc(short(id))}</text></g>`;
      }
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.setAttribute('width', W);
      svg.setAttribute('height', H);
      svg.innerHTML = s + '</g>';
      clear();
    }

    // ---- podświetlenie i dymek (mysz, dotyk i klawiatura)
    function clear() {
      svg.classList.remove('is-focus');
      svg.querySelectorAll('.on').forEach(el => el.classList.remove('on'));
      gtip.hidden = true;
    }
    function light(edgeKeys) {
      svg.classList.add('is-focus');
      const lit = new Set();
      edgeKeys.forEach(k => { const e = edges.get(k); lit.add(e.a); lit.add(e.b); });
      svg.querySelectorAll('.mg-edge').forEach(el => el.classList.toggle('on', edgeKeys.has(el.dataset.e)));
      svg.querySelectorAll('.mg-node').forEach(el => el.classList.toggle('on', lit.has(el.dataset.n)));
    }
    function tipAt(html, el) {
      gtip.innerHTML = html;
      gtip.hidden = false;
      const b = box.getBoundingClientRect(), c = el.getBoundingClientRect(), half = gtip.offsetWidth / 2;
      gtip.style.left = `${Math.min(Math.max(c.left + c.width / 2 - b.left, half + 4), b.width - half - 4)}px`;
      gtip.style.top = `${c.top - b.top - 4}px`;
    }
    function show(target) {
      const n = target.closest('[data-n]'), h = target.closest('[data-e]');
      if (n) {
        const id = n.dataset.n;
        light(nodes.get(id).on);
        tipAt(`<b>${esc(long(id))}</b>${facts(id).map(f => `<span>${t(...f)}</span>`).join('')}`, n);
      } else if (h) {
        const e = edges.get(h.dataset.e);
        light(new Set([e.key]));
        tipAt(`<b>${esc(short(e.a))} → ${esc(short(e.b))}</b>${edgeFacts(e).map(f => `<span>${t(...f)}</span>`).join('')}<span>${t('last', 'ostatnio')} ${stamp(e.last)}</span>`, svg.querySelector(`.mg-node[data-n="${e.b}"]`));
      }
    }
    svg.addEventListener('pointerover', e => { if (e.target.closest('[data-n],[data-e]')) show(e.target); });
    svg.addEventListener('pointerout', e => { if (e.pointerType !== 'touch' && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('[data-n],[data-e]'))) clear(); });
    svg.addEventListener('focusin', e => show(e.target));
    svg.addEventListener('focusout', clear);
    document.addEventListener('pointerdown', e => { if (!svg.contains(e.target)) clear(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') clear(); });
    document.addEventListener('langchange', () => render(true));
    if (window.ResizeObserver) new ResizeObserver(() => render()).observe(box);
    else window.addEventListener('resize', () => render());

    return {
      update() {
        build();
        box.closest('section').hidden = !E.length;
        render(true);
      }
    };
  })();

  // ---- wykresy SNR i RSSI: punkt = jeden odbiór pakietu przez bramkę
  // Opcje: key, fmt, scale, more (druga wartość w dymku); dla porównania nodów także points (własny zbiór punktów),
  // range (stały przedział czasu), cls (kolor serii), head (nazwa noda w dymku) i onEmpty (komunikat zamiast chowania wykresu).
  // Opcje czytamy przy każdym rysowaniu, więc wywołujący może je zmieniać (np. SNR ↔ RSSI).
  const SNR_SCALE = (min, max) => {
    const lo = Math.floor(min / 5) * 5, hi = Math.max(lo + 5, Math.ceil(max / 5) * 5);
    return { lo, hi, step: (hi - lo) / 5 <= 2 ? 2.5 : 5 };
  };
  const RSSI_SCALE = (min, max) => {
    const step = max - min <= 20 ? 5 : max - min <= 50 ? 10 : 20;
    const lo = Math.floor(min / step) * step;
    return { lo, hi: Math.max(lo + step, Math.ceil(max / step) * step), step };
  };
  function scatter(chart, tip, o) {
    let pts = [];
    function draw() {
      pts = o.points ? o.points() : reports.filter(r => r[o.key] != null);
      tip.hidden = true;
      const few = pts.length < (o.points ? 1 : 2);
      if (o.onEmpty) { chart.hidden = few; o.onEmpty(few); } else chart.closest('figure').hidden = few;
      if (few) { chart.innerHTML = ''; return; }
      const W = 760, H = 260, L = 46, R = 14, T = 14, B = 34;
      const [x0, x1] = o.range ? o.range() : [pts[0].ms, Math.max(pts[pts.length - 1].ms, pts[0].ms + 3600e3)];
      const { lo, hi, step } = o.scale(Math.min(...pts.map(p => p[o.key])), Math.max(...pts.map(p => p[o.key])));
      const X = ms => L + (ms - x0) / (x1 - x0) * (W - L - R);
      const Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
      let s = '';
      for (let v = lo; v <= hi + 1e-9; v += step) {
        s += `<line class="mc-grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/>` +
          `<text class="mc-axis" x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${String(v).replace('-', '−')}</text>`;
      }
      [0, .5, 1].forEach((f, i) => {
        const ms = x0 + f * (x1 - x0), d = new Date(ms), od = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
        const a = ['start', 'middle', 'end'][i];
        s += `<text class="mc-axis" lang="en" x="${X(ms)}" y="${H - 10}" text-anchor="${a}">${d.toLocaleString('en-GB', od)}</text>` +
          `<text class="mc-axis" lang="pl" x="${X(ms)}" y="${H - 10}" text-anchor="${a}">${d.toLocaleString('pl-PL', od)}</text>`;
      });
      s += pts.map((p, i) => `<circle class="mc-dot${o.cls ? ` ${o.cls(p)}` : ''}" cx="${X(p.ms)}" cy="${Y(p[o.key])}" r="4.5"/>` +
        `<circle class="mc-hit" data-i="${i}" cx="${X(p.ms)}" cy="${Y(p[o.key])}" r="13" tabindex="0"/>`).join('');
      chart.setAttribute('viewBox', `0 0 ${W} ${H}`);
      chart.innerHTML = s;
    }
    function showPoint(el) {
      const p = pts[el.dataset.i], box = chart.parentElement.getBoundingClientRect(), c = el.getBoundingClientRect();
      tip.innerHTML = `<b>${o.fmt(p[o.key])}</b>${o.head ? o.head(p) : ''}${o.more(p)}<span>${stamp(p.ms)}</span><span>${gwName(p.gw)} · ${hops(p.hops)}</span>`;
      tip.hidden = false;
      const x = c.left + c.width / 2 - box.left, half = tip.offsetWidth / 2;
      tip.style.left = `${Math.min(Math.max(x, half + 4), box.width - half - 4)}px`;
      tip.style.top = `${c.top - box.top - 4}px`;
    }
    const hide = () => { tip.hidden = true; };
    chart.addEventListener('pointerover', e => { if (e.target.dataset.i) showPoint(e.target); });
    chart.addEventListener('pointerout', hide);
    chart.addEventListener('focusin', e => { if (e.target.dataset.i) showPoint(e.target); });
    chart.addEventListener('focusout', hide);
    window.addEventListener('resize', hide);
    return { draw };
  }
  const SIGNAL = {
    snr: { key: 'snr', fmt: snr, scale: SNR_SCALE, more: p => p.rssi != null ? `<span>RSSI ${rssi(p.rssi)}</span>` : '' },
    rssi: { key: 'rssi', fmt: rssi, scale: RSSI_SCALE, more: p => p.snr != null ? `<span>SNR ${snr(p.snr)}</span>` : '' }
  };
  const snrChart = scatter($('mesh-chart'), $('mesh-tip'), { ...SIGNAL.snr });
  const rssiFig = $('mesh-chart-rssi');
  const rssiChart = rssiFig ? scatter(rssiFig, $('mesh-tip-rssi'), { ...SIGNAL.rssi }) : { draw() {} };

  // ---- telemetria: kafelki z ostatnimi odczytami, wykresy z 30 dni i tabela pomiarów
  // Jeden rekord = jeden pakiet: środowisko (temp, pres), urządzenie (bat, ch, air) albo zasilanie (v, ma).
  const TELE = (D.telemetry || []).map(r => ({ ...r, ms: Date.parse(r.t) })).filter(r => !Number.isNaN(r.ms));
  const FIELDS = {
    bat: { d: 0, u: '%', label: ['battery', 'bateria'] },
    v: { d: 2, u: ' V' },
    ma: { d: 0, u: ' mA' },
    temp: { d: 1, u: ' °C' },
    pres: { d: 0, u: ' hPa' },
    ch: { d: 2, u: '%', label: ['ChUtil', 'ChUtil'] },
    air: { d: 2, u: '%', label: ['AirUtilTx', 'AirUtilTx'] }
  };
  // Bateria > 100% to w Meshtastic zasilanie zewnętrzne, a nie poziom naładowania.
  const fmt = (k, v) => k === 'bat' && v > 100 ? t('external power', 'zasilanie zewn.') : `${num(v, FIELDS[k].d)}${FIELDS[k].u}`;
  const GAP_MS = 2 * 3600e3; // dłuższa cisza przerywa linię wykresu
  let tele = [];

  function lineChart(svg) {
    const tip = svg.parentElement.querySelector('.mesh-tip'), fig = svg.closest('figure');
    const W = 760, H = 220, L = 46, R = 14, T = 14, B = 34;
    let pts = [], fmtV, x0, x1, X, Y, at = -1;
    function draw(points, o) {
      pts = points;
      fmtV = o.fmt;
      hide();
      fig.hidden = pts.length < 2;
      if (fig.hidden) { pts = []; svg.innerHTML = ''; return; }
      x0 = pts[0].ms;
      x1 = Math.max(pts[pts.length - 1].ms, x0 + 3600e3);
      let lo = Math.min(...pts.map(p => p.v)), hi = Math.max(...pts.map(p => p.v));
      if (hi - lo < o.minSpan) { const mid = (lo + hi) / 2; lo = mid - o.minSpan / 2; hi = mid + o.minSpan / 2; }
      if (o.max != null && hi > o.max) { lo -= hi - o.max; hi = o.max; }
      if (o.min != null && lo < o.min) { hi += o.min - lo; lo = o.min; }
      const step = [1, 2, 5, 10, 20, 50].find(s => (hi - lo) / s <= 5) || 100;
      lo = Math.floor(lo / step) * step;
      hi = Math.ceil(hi / step) * step;
      X = ms => L + (ms - x0) / (x1 - x0) * (W - L - R);
      Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
      const r1 = v => Math.round(v * 10) / 10;
      let s = '';
      for (let v = lo; v <= hi + 1e-9; v += step) {
        s += `<line class="mc-grid" x1="${L}" x2="${W - R}" y1="${r1(Y(v))}" y2="${r1(Y(v))}"/>` +
          `<text class="mc-axis" x="${L - 8}" y="${r1(Y(v)) + 4}" text-anchor="end">${String(v).replace('-', '−')}</text>`;
      }
      [0, .5, 1].forEach((f, i) => {
        const ms = x0 + f * (x1 - x0), d = new Date(ms), od = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
        const a = ['start', 'middle', 'end'][i];
        s += `<text class="mc-axis" lang="en" x="${r1(X(ms))}" y="${H - 10}" text-anchor="${a}">${d.toLocaleString('en-GB', od)}</text>` +
          `<text class="mc-axis" lang="pl" x="${r1(X(ms))}" y="${H - 10}" text-anchor="${a}">${d.toLocaleString('pl-PL', od)}</text>`;
      });
      // Linia przerywa się po ciszy dłuższej niż GAP_MS; pojedynczy pomiar między przerwami rysujemy kropką.
      let path = '', dots = '';
      pts.forEach((p, i) => {
        const joinPrev = i > 0 && p.ms - pts[i - 1].ms <= GAP_MS;
        const joinNext = i < pts.length - 1 && pts[i + 1].ms - p.ms <= GAP_MS;
        path += `${joinPrev ? 'L' : 'M'}${r1(X(p.ms))} ${r1(Y(p.v))}`;
        if (!joinPrev && !joinNext) dots += `<circle class="mc-solo" cx="${r1(X(p.ms))}" cy="${r1(Y(p.v))}" r="2.5"/>`;
      });
      s += `<path class="mc-line" d="${path}"/>${dots}` +
        `<g class="mc-at" style="display:none"><line class="mc-cursor" y1="${T}" y2="${H - B}"/><circle class="mc-dot" r="4.5"/></g>`;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.innerHTML = s;
    }
    function show(i) {
      if (!pts.length) return;
      at = Math.max(0, Math.min(pts.length - 1, i));
      const p = pts[at], x = X(p.ms), y = Y(p.v), g = svg.querySelector('.mc-at');
      g.style.display = '';
      g.querySelector('line').setAttribute('x1', x);
      g.querySelector('line').setAttribute('x2', x);
      g.querySelector('circle').setAttribute('cx', x);
      g.querySelector('circle').setAttribute('cy', y);
      tip.innerHTML = `<b>${fmtV(p.v)}</b><span>${stamp(p.ms)}</span>`;
      tip.hidden = false;
      const box = svg.getBoundingClientRect(), half = tip.offsetWidth / 2;
      tip.style.left = `${Math.min(Math.max(x / W * box.width, half + 4), box.width - half - 4)}px`;
      tip.style.top = `${y / H * box.height - 8}px`;
    }
    function hide() {
      at = -1;
      tip.hidden = true;
      const g = svg.querySelector('.mc-at');
      if (g) g.style.display = 'none';
    }
    // najbliższy pomiar w poziomie od kursora (piksele → współrzędne viewBox → czas)
    function nearest(e) {
      const box = svg.getBoundingClientRect();
      const ms = x0 + ((e.clientX - box.left) / box.width * W - L) / (W - L - R) * (x1 - x0);
      let best = 0;
      pts.forEach((p, i) => { if (Math.abs(p.ms - ms) < Math.abs(pts[best].ms - ms)) best = i; });
      return best;
    }
    svg.addEventListener('pointermove', e => { if (pts.length) show(nearest(e)); });
    svg.addEventListener('pointerdown', e => { if (pts.length) show(nearest(e)); });
    svg.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') hide(); });
    // fokus z klawiatury pokazuje ostatni pomiar; przy kliknięciu punkt wybrał już pointerdown
    svg.addEventListener('focus', () => { if (at < 0) show(pts.length - 1); });
    svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', e => {
      const last = pts.length - 1, from = at < 0 ? last + 1 : at; // bez wybranego punktu ← zaczyna od ostatniego
      const moves = { ArrowLeft: from - 1, ArrowRight: Math.min(from + 1, last), Home: 0, End: last };
      if (!(e.key in moves) || !pts.length) return;
      e.preventDefault();
      show(moves[e.key]);
    });
    document.addEventListener('pointerdown', e => { if (!svg.contains(e.target)) hide(); });
    window.addEventListener('resize', hide);
    return { draw };
  }
  const teleCharts = {
    bat: $('tele-chart-bat') && lineChart($('tele-chart-bat')),
    temp: $('tele-chart-temp') && lineChart($('tele-chart-temp')),
    pres: $('tele-chart-pres') && lineChart($('tele-chart-pres'))
  };

  function renderTeleTiles() {
    for (const k of Object.keys(FIELDS)) {
      const el = $(`tele-${k}`);
      if (!el) continue;
      let last = null;
      for (let i = tele.length - 1; i >= 0 && !last; i--) if (tele[i][k] != null) last = tele[i];
      el.innerHTML = last ? `${fmt(k, last[k])}<small>${ago(last.ms)}</small>` : '—';
    }
  }
  function renderTelemetry() {
    const box = $('mesh-tele');
    if (!box) return;
    tele = TELE.filter(r => r.from === cur);
    box.hidden = !tele.length;
    if (!tele.length) return;
    renderTeleTiles();
    $('tele-rows').innerHTML = tele.slice(-20).reverse().map(r => `<tr><td>${stamp(r.ms)}</td><td>${Object.keys(FIELDS).filter(k => r[k] != null)
      .map(k => FIELDS[k].label ? `${t(...FIELDS[k].label)} ${fmt(k, r[k])}` : fmt(k, r[k])).join(' · ')}</td></tr>`).join('');
    const series = (k, keep = () => true) => tele.filter(r => r[k] != null && keep(r[k])).map(r => ({ ms: r.ms, v: r[k] }));
    if (teleCharts.bat) teleCharts.bat.draw(series('bat', v => v <= 100), { minSpan: 10, min: 0, max: 100, fmt: v => fmt('bat', v) });
    if (teleCharts.temp) teleCharts.temp.draw(series('temp'), { minSpan: 5, fmt: v => fmt('temp', v) });
    if (teleCharts.pres) teleCharts.pres.draw(series('pres'), { minSpan: 5, fmt: v => fmt('pres', v) });
  }

  // ---- porównanie nodów: własny wybór nodów i okresu, niezależny od przełącznika na górze strony
  // Sygnał (SNR, RSSI) liczymy tylko z odbiorów bezpośrednich (hops = 0) — przy pakiecie podanym dalej
  // opisuje on ostatni odcinek, od przekaźnika do bramki, a nie mój node.
  // Kolor idzie za nodem (kolejność w NODES), nie za wyborem. Paleta: 3 kolory sprawdzone walidatorem
  // (daltonizm, kontrast z tłem karty) dla wykresu punktowego; czwarty nod wymagałby innego rozwiązania (np. kształtów).
  const cmp = (function () {
    if (!canCompare) return { update() {}, tick() {} };
    const slot = id => NODES.findIndex(n => n.id === id) + 1;
    const nameOf = id => esc((MINE.get(id) || {}).longName || id);
    const sw = id => `<span class="sw cmp-sw s${slot(id)}" aria-hidden="true"></span>`;
    const RANGES = [1, 7, 30];
    const KEY = 'sp3fck-mesh-compare';
    let st = { nodes: NODES.map(n => n.id), days: 7, metric: 'snr' };
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s) {
        const nodes = (s.nodes || []).filter(id => MINE.has(id));
        st = { nodes: nodes.length ? nodes : st.nodes, days: RANGES.includes(s.days) ? s.days : st.days, metric: s.metric in SIGNAL ? s.metric : st.metric };
      }
    } catch (e) {}
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
    const selected = () => NODES.map(n => n.id).filter(id => st.nodes.includes(id)); // zawsze w kolejności NODES
    let since = 0, now = 0;

    // ---- przyciski
    const nodeBox = $('cmp-nodes');
    nodeBox.innerHTML = NODES.map(n => `<button type="button" class="cmp-chip" data-node="${esc(n.id)}" aria-pressed="false">` +
      `${sw(n.id)}${esc(n.longName || n.id)}</button>`).join('');
    nodeBox.addEventListener('click', e => {
      const b = e.target.closest('[data-node]');
      if (!b) return;
      const id = b.dataset.node, on = st.nodes.includes(id);
      if (on && st.nodes.length === 1) return; // co najmniej jeden node zostaje wybrany
      st.nodes = on ? st.nodes.filter(x => x !== id) : [...st.nodes, id];
      save();
      update();
    });
    $('cmp-range').addEventListener('click', e => {
      const b = e.target.closest('[data-range]');
      if (!b) return;
      st.days = Number(b.dataset.range);
      save();
      update();
    });
    $('cmp-metric').addEventListener('click', e => {
      const b = e.target.closest('[data-metric]');
      if (!b) return;
      st.metric = b.dataset.metric;
      save();
      drawChart();
      pressed();
    });
    function pressed() {
      nodeBox.querySelectorAll('[data-node]').forEach(b => b.setAttribute('aria-pressed', String(st.nodes.includes(b.dataset.node))));
      $('cmp-range').querySelectorAll('[data-range]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.range) === st.days)));
      $('cmp-metric').querySelectorAll('[data-metric]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.metric === st.metric)));
    }

    // ---- statystyki jednego noda w wybranym okresie
    const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    const pct = (a, q) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
    const pkt = r => r.id || r.t; // starsze dane bez ID pakietu: każdy raport osobno
    function stats(id) {
      const rs = ALL.filter(r => r.from === id && r.ms >= since);
      const direct = rs.filter(r => r.hops === 0);
      const packets = new Set(rs.map(pkt)).size;
      const sn = direct.map(r => r.snr).filter(v => v != null), rv = direct.map(r => r.rssi).filter(v => v != null);
      const first = rs.length ? Math.min(...rs.map(r => r.ms)) : now;
      let bat = null;
      for (const r of TELE) if (r.from === id && r.bat != null && (!bat || r.ms > bat.ms)) bat = { v: r.bat, ms: r.ms };
      return {
        seen: seenOf(id), packets, perHour: packets / Math.max(1, (now - first) / 3600e3),
        directPackets: new Set(direct.map(pkt)).size,
        directPct: packets ? 100 * new Set(direct.map(pkt)).size / packets : null,
        snrMed: median(sn), snrLo: pct(sn, .1), snrHi: pct(sn, .9), snrN: sn.length,
        rssiMed: median(rv), rssiLo: pct(rv, .1), rssiHi: pct(rv, .9), rssiN: rv.length,
        gwPerPacket: packets ? rs.length / packets : null,
        gateways: new Set(rs.map(r => r.gw)).size, directGateways: new Set(direct.map(r => r.gw)).size,
        bat
      };
    }
    const span = (lo, hi, d, u) => lo == null ? '—' : `${num(lo, d)} … ${num(hi, d)} ${u}`;
    const ROWS = [
      { label: ['Last heard', 'Ostatnio słyszany'], val: s => s.seen ? ago(s.seen) : '—' },
      { label: ['Packets', 'Pakiety'], val: s => s.packets ? `${s.packets} <small>(${num(s.perHour, 1)}/h)</small>` : '0' },
      { label: ['Heard directly', 'Odebrane bezpośrednio'], v: s => s.directPct, best: true,
        val: s => s.packets ? `${Math.round(s.directPct)}% <small>(${s.directPackets} ${t('of', 'z')} ${s.packets})</small>` : '—' },
      { label: ['SNR direct · median', 'SNR bezpośrednio · mediana'], v: s => s.snrMed, best: true, val: s => snr(s.snrMed) },
      { label: ['SNR direct · range', 'SNR bezpośrednio · zakres'], val: s => span(s.snrLo, s.snrHi, 2, 'dB') },
      // RSSI zapisujemy od grudnia 2026 — gdy odczytów jest mniej niż SNR, pokazujemy z ilu jest mediana
      { label: ['RSSI direct · median', 'RSSI bezpośrednio · mediana'], v: s => s.rssiMed, best: true,
        val: s => s.rssiMed != null && s.rssiN < s.snrN ? `${rssi(s.rssiMed)} <small>${t(`(only ${s.rssiN} of ${s.snrN})`, `(tylko ${s.rssiN} z ${s.snrN})`)}</small>` : rssi(s.rssiMed) },
      { label: ['RSSI direct · range', 'RSSI bezpośrednio · zakres'], val: s => span(s.rssiLo, s.rssiHi, 0, 'dBm') },
      { label: ['Gateways per packet', 'Bramki na pakiet'], val: s => s.gwPerPacket == null ? '—' : num(s.gwPerPacket, 1) },
      { label: ['Gateways (of them direct)', 'Bramki (w tym bezpośrednio)'], val: s => `${s.gateways} <small>(${s.directGateways})</small>` },
      { label: ['Battery', 'Bateria'], val: s => s.bat ? `${fmt('bat', s.bat.v)} <small>${ago(s.bat.ms)}</small>` : '—' }
    ];
    const BEST = `<span class="cmp-best" aria-hidden="true">◆</span>`;
    function renderTable() {
      const ids = selected(), all = ids.map(stats);
      $('cmp-head').innerHTML = `<tr><th>${t('Parameter', 'Parametr')}</th>${ids.map(id => `<th>${sw(id)}${nameOf(id)}</th>`).join('')}</tr>`;
      $('cmp-rows').innerHTML = ROWS.map(row => {
        // najlepsza wartość: największa, o ile co najmniej dwa nody mają odczyt i nie wszystkie są równe
        const vals = row.best ? all.map(row.v).filter(v => v != null) : [];
        const top = vals.length > 1 && Math.max(...vals) !== Math.min(...vals) ? Math.max(...vals) : null;
        return `<tr><th scope="row">${t(...row.label)}</th>${all.map(s => top != null && row.v(s) === top
          ? `<td class="is-best">${BEST}${row.val(s)}<span class="sr-only">${t(' (best)', ' (najlepszy)')}</span></td>`
          : `<td>${row.val(s)}</td>`).join('')}</tr>`;
      }).join('');
    }
    function renderGateways() {
      const ids = selected(), byGw = new Map();
      for (const r of ALL) {
        if (r.hops !== 0 || r.ms < since || !ids.includes(r.from)) continue;
        const g = byGw.get(r.gw) || { n: 0, by: new Map() };
        const c = g.by.get(r.from) || { n: 0, snr: [], rssi: [] };
        c.n++; g.n++;
        if (r.snr != null) c.snr.push(r.snr);
        if (r.rssi != null) c.rssi.push(r.rssi);
        g.by.set(r.from, c);
        byGw.set(r.gw, g);
      }
      $('cmp-gw-head').innerHTML = `<tr><th>${t('Gateway', 'Bramka')}</th>${ids.map(id => `<th>${sw(id)}${nameOf(id)}</th>`).join('')}</tr>`;
      $('cmp-gw-rows').innerHTML = [...byGw].sort((a, b) => b[1].by.size - a[1].by.size || b[1].n - a[1].n).map(([gw, g]) =>
        `<tr><td>${gwName(gw)}</td>${ids.map(id => {
          const c = g.by.get(id);
          if (!c) return '<td>—</td>';
          const r = median(c.rssi);
          return `<td>${snr(median(c.snr))}${r != null ? ` · ${rssi(r)}` : ''} <small>${c.n}×</small></td>`;
        }).join('')}</tr>`).join('')
        || `<tr><td colspan="${ids.length + 1}">${t('No gateway heard the selected nodes directly in this period.', 'W tym okresie żadna bramka nie słyszała wybranych nodów bezpośrednio.')}</td></tr>`;
    }

    // ---- wykres: punkty z odbioru bezpośredniego, kolor = node
    const opts = {
      points() {
        const ids = selected(), k = st.metric;
        const ps = ALL.filter(r => r.hops === 0 && r.ms >= since && r[k] != null && ids.includes(r.from));
        const n = {};
        ps.forEach(p => { n[p.from] = (n[p.from] || 0) + 1; });
        return ps.sort((a, b) => n[b.from] - n[a.from] || a.ms - b.ms); // rzadsze serie na wierzchu
      },
      range: () => [since, now],
      cls: p => `s${slot(p.from)}`,
      head: p => `<span>${sw(p.from)}${nameOf(p.from)}</span>`,
      onEmpty(empty) {
        $('cmp-empty').hidden = !empty;
        $('cmp-legend').hidden = empty;
      }
    };
    const chart = scatter($('cmp-chart'), $('cmp-tip'), opts);
    function drawChart() {
      Object.assign(opts, SIGNAL[st.metric]);
      chart.draw();
      $('cmp-unit').textContent = st.metric === 'snr' ? 'SNR (dB)' : 'RSSI (dBm)';
      const ids = selected(), k = st.metric;
      $('cmp-legend').innerHTML = ids.map(id => {
        const n = ALL.filter(r => r.from === id && r.hops === 0 && r.ms >= since && r[k] != null).length;
        return `<li>${sw(id)}${nameOf(id)} <small>(${n})</small></li>`;
      }).join('');
    }

    function update() {
      now = Date.now();
      since = now - st.days * DAY;
      pressed();
      renderTable();
      renderGateways();
      drawChart();
    }
    return { update, tick: renderTable };
  })();

  // czas ostatniego zapisu danych przez synchronizację (wspólny dla wszystkich nodów)
  if ($('mesh-updated') && Date.parse(D.updated)) {
    $('mesh-updated').innerHTML = ` (${t('last update', 'ostatnia aktualizacja')}: ${stamp(Date.parse(D.updated), true)})`;
  }

  // ---- wybór noda albo porównania: ?node=<id|compare> w adresie, potem ostatni wybór, potem pierwszy node
  // Sekcje z data-view="node" pokazujemy dla noda, z data-view="compare" dla porównania; reszta (O nodach) zostaje zawsze.
  function select(id, byUser) {
    view = id === COMPARE && canCompare ? COMPARE : 'node';
    document.querySelectorAll('[data-view]').forEach(s => { s.hidden = s.dataset.view !== view; });
    if (view === 'node' || !cur) {
      cur = MINE.has(id) ? id : cur || NODES[0].id;
      node = MINE.get(cur);
      reports = ALL.filter(r => r.from === cur);
      routes = ALL_ROUTES.filter(r => r.from === cur);
    }
    if (byUser) {
      const v = view === COMPARE ? COMPARE : cur;
      store.set(v);
      try {
        const u = new URL(location.href);
        u.searchParams.set('node', v);
        history.replaceState(null, '', u);
      } catch (e) {}
    }
    refreshSwitch();
    if (view === COMPARE) { cmp.update(); return; }
    renderNode();
    renderTelemetry();
    graph.update(); // może schować sekcję ścieżek, gdy node nie ma żadnej
    snrChart.draw();
    rssiChart.draw();
  }
  buildSwitch();
  select(new URLSearchParams(location.search).get('node') || store.get(), false);
  setInterval(() => { renderStatus(); refreshSwitch(); renderTeleTiles(); if (view === COMPARE) cmp.tick(); }, 60e3);
})();
