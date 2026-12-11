/* Strona MeshCore: status, zasięg advertów i kontakt (klucz + QR) każdego noda.
   Dane: window.MESHCORE_DATA z data/meshcore.latest.js (workflow mesh-sync.yml, co ok. 30 min; źródła: analyzer.marwoj.net i map.meshcore.io).
   "adverts" to adverty z 30 dni: "rx" = po jednym odbiorze na obserwatora (najkrótszą drogą), "first" = repeatery, które usłyszały node bezpośrednio.
   Czasy są w UTC. */
(function () {
  const box = document.getElementById('mc-nodes');
  if (!box) return;
  const D = window.MESHCORE_DATA;
  const t = (en, pl) => `<span lang="en">${en}</span><span lang="pl">${pl}</span>`;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const NODES = D && D.nodes ? Object.entries(D.nodes).map(([key, n]) => ({ ...n, key })) : [];
  if (!NODES.length) {
    box.querySelector('strong').innerHTML = t('No data yet', 'Brak danych');
    return;
  }
  const ANALYZER = 'https://analyzer.marwoj.net';
  const OBSERVERS = D.observers || {}, HOPS = D.hops || {};
  const DAY = 864e5;
  for (const n of NODES) n.adverts = (D.adverts || []).filter(a => a.from === n.key).map(a => ({ ...a, ms: Date.parse(a.t) }));

  // Companion wysyła advert ręcznie, repeater sam (domyślnie co 47 h). "heard" obejmuje też cudze pakiety, które repeater przekazał.
  const activeMs = n => (n.type === 2 ? 50 : 24) * 3600e3;
  const TYPES = { 1: 'Companion', 2: 'Repeater', 3: ['Room server', 'Room serwer'], 4: ['Sensor', 'Sensor'] };
  const type = v => { const x = TYPES[v]; return !x ? '—' : Array.isArray(x) ? t(...x) : x; };
  function radio(r) {
    if (!r || r.freq == null) return '—';
    // &nbsp; w środku, żeby na wąskim ekranie wiersz łamał się tylko na " · "
    const parts = [t(`${r.freq}&nbsp;MHz`, `${String(r.freq).replace('.', ',')}&nbsp;MHz`)];
    if (r.bw != null) parts.push(t(`BW&nbsp;${r.bw}&nbsp;kHz`, `BW&nbsp;${String(r.bw).replace('.', ',')}&nbsp;kHz`));
    if (r.sf != null) parts.push(`SF${r.sf}`);
    if (r.cr != null) parts.push(`CR${r.cr}`);
    return parts.join(' · ');
  }
  const COPY = t('Copy the key', 'Kopiuj klucz');
  const shortKey = k => `${k.slice(0, 8)}…${k.slice(-4)}`;
  const stamp = (ms, year = true) => {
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
  const minus = v => String(v).replace('-', '−');
  const avg = (list, digits, unit) => {
    const v = list.filter(x => x != null);
    if (!v.length) return '—';
    const s = minus((v.reduce((a, b) => a + b, 0) / v.length).toFixed(digits));
    return t(`${s}&nbsp;${unit}`, `${s.replace('.', ',')}&nbsp;${unit}`);
  };
  const hops = n => n === 0 ? t('direct', 'bezpośrednio') : String(n);
  const obsName = id => OBSERVERS[id] || id;
  // Przekaźnik znamy z początku jego klucza; bez nazwy zostaje sam ten prefiks (pasuje do kilku nodów albo do żadnego znanego).
  const hopName = h => HOPS[h] || `${h}…`;

  // ---- statystyki z analizatora
  const table = (head, rows) => `<div class="mesh-scroll"><table class="pins"><thead><tr>${head.map(h => `<th>${t(...h)}</th>`).join('')}</tr></thead><tbody>${
    rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const details = (title, body) => `<details class="mesh-details"><summary>${t(...title)}</summary>${body}</details>`;

  // Wiersz na obserwatora: ile advertów odebrał i którędy najkrócej.
  function observers(n) {
    const by = new Map();
    for (const a of n.adverts) for (const r of a.rx) {
      const o = by.get(r.o) || { id: r.o, n: 0, snr: [], rssi: [], path: r.path, last: 0 };
      o.n++;
      o.snr.push(r.snr);
      o.rssi.push(r.rssi);
      if (r.path.length <= o.path.length) o.path = r.path; // adverty są od najstarszego, więc przy remisie wygrywa nowsza droga
      o.last = Math.max(o.last, a.ms);
      by.set(r.o, o);
    }
    return [...by.values()].sort((a, b) => a.path.length - b.path.length || b.n - a.n || b.last - a.last);
  }
  // Kto słyszy node bezpośrednio: pierwsze przekaźniki i obserwatorzy, do których advert doszedł bez przekaźnika.
  function direct(n) {
    const by = new Map();
    const add = (name, ms) => { const d = by.get(name) || { name, n: 0, last: 0 }; d.n++; d.last = Math.max(d.last, ms); by.set(name, d); };
    for (const a of n.adverts) new Set([...a.first.map(hopName), ...a.rx.filter(r => !r.path.length).map(r => obsName(r.o))]).forEach(name => add(name, a.ms));
    return [...by.values()].sort((a, b) => b.n - a.n || b.last - a.last);
  }

  // Drzewo najkrótszych dróg do najbliższych obserwatorów: wspólny początek drogi to jedna gałąź.
  function tree(n, list) {
    const root = { name: n.name, kids: new Map(), kind: 'me' };
    for (const o of list) {
      let cur = root;
      for (const h of o.path) {
        if (!cur.kids.has(h)) cur.kids.set(h, { name: hopName(h), kids: new Map(), kind: 'relay' });
        cur = cur.kids.get(h);
      }
      cur.kids.set(`o:${o.id}`, { name: obsName(o.id), kids: new Map(), kind: 'gw' });
    }
    const deep = Math.max(...list.map(o => o.path.length)) + 1;
    const PAD = 76, W = Math.max(760, deep * 150 + 2 * PAD), ROW = 46, col = (W - 2 * PAD) / deep, fit = Math.floor(Math.min(col, 2 * PAD) / 7.4) - 1;
    const cut = s => { const c = [...s]; return c.length > fit ? `${c.slice(0, fit - 1).join('')}…` : s; };
    let row = 0, edges = '', dots = '';
    (function place(x, depth) {
      const kids = [...x.kids.values()];
      kids.forEach(k => place(k, depth + 1));
      x.x = PAD + depth * col;
      x.y = kids.length ? (kids[0].y + kids[kids.length - 1].y) / 2 : 20 + row++ * ROW;
      for (const k of kids) { const m = (x.x + k.x) / 2; edges += `<path class="mg-edge" stroke-width="2" d="M${x.x} ${x.y}C${m} ${x.y} ${m} ${k.y} ${k.x} ${k.y}"/>`; }
      const shape = x.kind === 'me' ? '<circle class="mg-halo" r="13"/><circle class="mg-me" r="8"/>' : x.kind === 'gw' ? '<rect class="mg-gw" x="-7" y="-7" width="14" height="14" rx="3"/>' : '<circle class="mg-relay" r="6"/>';
      dots += `<g class="mg-node" transform="translate(${x.x} ${x.y})"><title>${esc(x.name)}</title>${shape}<text y="${x.kind === 'me' ? 28 : 23}" text-anchor="middle">${esc(cut(x.name))}</text></g>`;
    })(root, 0);
    return `<div class="mesh-scroll"><svg class="mc-tree" viewBox="0 0 ${W} ${20 + row * ROW}" style="min-width:${W * .85}px" aria-hidden="true">${edges}${dots}</svg></div>`;
  }

  // Słupek = jeden advert, wysokość = ilu obserwatorów go odebrało.
  function reach(n) {
    const W = 760, H = 200, L = 34, R = 12, T = 12, B = 30;
    const x1 = Date.now(), x0 = Math.min(n.adverts[0].ms - DAY / 2, x1 - 7 * DAY);
    const most = Math.max(...n.adverts.map(a => a.rx.length)), step = [1, 2, 5, 10, 20, 50, 100].find(s => most / s <= 4) || 200, hi = Math.ceil(most / step) * step;
    const X = ms => L + 8 + (ms - x0) / (x1 - x0) * (W - L - R - 16), Y = v => T + (hi - v) / hi * (H - T - B);
    const gap = Math.min(...n.adverts.slice(1).map((a, i) => X(a.ms) - X(n.adverts[i].ms)), 99), w = Math.max(2, Math.min(14, gap - 2));
    let s = '';
    for (let v = 0; v <= hi; v += step) s += `<line class="mc-grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text class="mc-axis" x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
    [0, .5, 1].forEach((f, i) => {
      const d = new Date(x0 + f * (x1 - x0)), o = { day: 'numeric', month: 'short' }, at = `x="${L + f * (W - L - R)}" y="${H - 8}" text-anchor="${['start', 'middle', 'end'][i]}"`;
      s += `<text class="mc-axis" lang="en" ${at}>${d.toLocaleString('en-GB', o)}</text><text class="mc-axis" lang="pl" ${at}>${d.toLocaleString('pl-PL', o)}</text>`;
    });
    n.adverts.forEach((a, i) => {
      const x = X(a.ms) - w / 2, y = Y(a.rx.length), r = Math.min(4, w / 2, Y(0) - y);
      s += `<path class="mc-bar" d="M${x} ${Y(0)}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${Y(0)}Z"/>` +
        `<rect class="mc-hit" data-i="${i}" tabindex="0" x="${X(a.ms) - Math.max(w + 2, Math.min(gap, 24)) / 2}" y="${T}" width="${Math.max(w + 2, Math.min(gap, 24))}" height="${H - T - B}"/>`;
    });
    return `<figure class="mesh-chart"><figcaption>${t('Observers that received each advert', 'Ilu obserwatorów odebrało advert')}</figcaption>
      <div class="mesh-plot"><svg class="mc-reach" viewBox="0 0 ${W} ${H}" aria-hidden="true">${s}</svg><div class="mesh-tip" hidden></div></div></figure>`;
  }

  function stats(n) {
    if (!n.adverts.length) {
      return `<p class="mesh-src">${t('No observer has received an advert from this node yet. Once one does, this is where you will see who hears it and how far it reaches.',
        'Żaden obserwator nie odebrał jeszcze advertu tego noda. Gdy odbierze, zobaczysz tu, kto go słyszy i jak daleko dociera.')}</p>`;
    }
    const obs = observers(n), last = n.adverts[n.adverts.length - 1], near = obs.slice(0, 8);
    const route = p => p.length ? p.map(h => esc(hopName(h))).join(' → ') : t('direct', 'bezpośrednio');
    return `
      <dl class="station station-strip mc-stats">
        <div><dt>${t('Observers · last advert', 'Obserwatorzy · ostatni advert')}</dt><dd>${last.rx.length}</dd></div>
        <div><dt>${t('Observers · 30 days', 'Obserwatorzy · 30 dni')}</dt><dd>${obs.length}</dd></div>
        <div><dt>${t('Fewest relays', 'Najmniej przekaźników')}</dt><dd>${hops(obs[0].path.length)}</dd></div>
        ${n.relay24 != null ? `<div><dt>${t('Packets relayed · 24 h', 'Przekazane pakiety · 24 h')}</dt><dd>≈ ${n.relay24}</dd></div>`
          : `<div><dt>${t('Adverts · 30 days', 'Adverty · 30 dni')}</dt><dd>${n.adverts.length}</dd></div>`}
      </dl>
      ${reach(n)}
      <h3 class="cmp-sub">${t('Who hears it directly', 'Kto słyszy go bezpośrednio')}</h3>
      <div class="mc-direct">${table([['Node', 'Node'], ['Adverts', 'Adverty'], ['Last', 'Ostatnio']], direct(n).map(d => [esc(d.name), d.n, ago(d.last)]))}</div>
      ${details([`Shortest paths to the nearest observers`, `Najkrótsze drogi do najbliższych obserwatorów`], `
        <ul class="mg-legend">
          <li><svg viewBox="-11 -7 22 14" aria-hidden="true"><circle class="mg-halo" r="7"/><circle class="mg-me" r="4.5"/></svg>${t('my node', 'mój node')}</li>
          <li><svg viewBox="-11 -7 22 14" aria-hidden="true"><circle class="mg-relay" r="5"/></svg>${t('relay', 'przekaźnik')}</li>
          <li><svg viewBox="-11 -7 22 14" aria-hidden="true"><rect class="mg-gw" x="-5.5" y="-5.5" width="11" height="11" rx="2"/></svg>${t('observer', 'obserwator')}</li>
        </ul>${tree(n, near)}`)}
      ${details(['All observers', 'Wszyscy obserwatorzy'], table(
        [['Observer', 'Obserwator'], ['Adverts', 'Adverty'], ['Relays', 'Przekaźniki'], ['Avg SNR', 'Średni SNR'], ['Avg RSSI', 'Średni RSSI'], ['Last', 'Ostatnio'], ['Shortest path', 'Najkrótsza droga']],
        obs.map(o => [esc(obsName(o.id)), o.n, hops(o.path.length), avg(o.snr, 1, 'dB'), avg(o.rssi, 0, 'dBm'), ago(o.last), `<small>${route(o.path)}</small>`])) +
        `<p class="mesh-src">${t('SNR and RSSI describe the last leg, from the last relay to the observer, unless the observer hears the node directly.',
          'SNR i RSSI opisują ostatni odcinek, od ostatniego przekaźnika do obserwatora, chyba że obserwator słyszy node bezpośrednio.')}</p>`)}
      ${details(['Recent adverts', 'Ostatnie adverty'], table([['Time', 'Czas'], ['Observers', 'Obserwatorzy'], ['Fewest relays', 'Najmniej przekaźników'], ['Heard directly by', 'Bezpośrednio słyszał']],
        n.adverts.slice(-20).reverse().map(a => [stamp(a.ms, false), a.rx.length, hops(a.rx[0].path.length), a.first.map(h => esc(hopName(h))).join(', ') || '—'])))}`;
  }

  box.innerHTML = NODES.map(n => `
    <div class="mc-node" data-key="${esc(n.key)}">
      <div class="section-head">
        <div><span class="eyebrow">Status</span><h2>${esc(n.name || shortKey(n.key))}</h2></div>
        <a href="${ANALYZER}/#/nodes/${encodeURIComponent(n.key)}" target="_blank" rel="noopener">${t('Source: analyzer.marwoj.net →', 'Źródło: analyzer.marwoj.net →')}</a>
      </div>
      <div class="mesh-status" role="status">
        <span class="mesh-led" aria-hidden="true"></span>
        <div><strong class="mc-state"></strong><span class="mc-seen"></span><small class="mc-seen-at"></small></div>
      </div>
      <dl class="station station-strip mesh-strip">
        <div><dt>${t('Type', 'Typ')}</dt><dd>${type(n.type)}</dd></div>
        <div><dt>${t('Radio', 'Radio')}</dt><dd>${radio(n.radio)}</dd></div>
        <div><dt>${t('Public key', 'Klucz publiczny')}</dt><dd class="mono" title="${esc(n.key)}">${esc(shortKey(n.key))}</dd></div>
        <div><dt>${t('Locator', 'Lokator')}</dt><dd>JO72SG</dd></div>
      </dl>
      ${stats(n)}
      <p class="mesh-src"><a href="https://mapa.meshcorepolska.org/?node=${encodeURIComponent(n.key)}" target="_blank" rel="noopener">${t('MeshCore Polska map →', 'Mapa MeshCore Polska →')}</a></p>
      <div class="mc-contact">
        <div class="mc-qr" aria-hidden="true" hidden></div>
        <div>
          <h3>${t('Add this node to your contacts', 'Dodaj ten node do kontaktów')}</h3>
          <p class="mc-qr-hint" hidden>${t('Scan the code in the MeshCore app, or add the contact by its public key:', 'Zeskanuj kod w aplikacji MeshCore albo dodaj kontakt po kluczu publicznym:')}</p>
          <code class="mc-key">${esc(n.key)}</code>
          <button type="button" class="btn ghost mc-copy">${COPY}</button>
        </div>
      </div>
    </div>`).join('');

  // Opis sprzętu (karta z data-about="<klucz>" w meshcore.html) trafia nad status swojego noda.
  for (const n of NODES) {
    const about = document.querySelector(`.mesh-about[data-about="${n.key}"]`);
    if (!about) continue;
    box.querySelector(`[data-key="${n.key}"] .section-head`).after(about);
    about.hidden = false;
  }

  // ---- dymek wykresu zasięgu (mysz, dotyk i klawiatura)
  box.querySelectorAll('.mc-reach').forEach(svg => {
    const n = NODES.find(x => x.key === svg.closest('.mc-node').dataset.key), tip = svg.nextElementSibling;
    const hide = () => { tip.hidden = true; };
    const show = e => {
      if (!e.target.dataset.i) return;
      const a = n.adverts[e.target.dataset.i], b = svg.parentElement.getBoundingClientRect(), c = e.target.getBoundingClientRect();
      tip.innerHTML = `<b>${t(`Observers: ${a.rx.length}`, `Obserwatorzy: ${a.rx.length}`)}</b><span>${stamp(a.ms, false)}</span><span>${t('fewest relays', 'najmniej przekaźników')}: ${hops(a.rx[0].path.length)}</span>`;
      tip.hidden = false;
      const half = tip.offsetWidth / 2;
      tip.style.left = `${Math.min(Math.max(c.left + c.width / 2 - b.left, half + 4), b.width - half - 4)}px`;
      tip.style.top = `${c.top - b.top + 24}px`;
    };
    svg.addEventListener('pointerover', show);
    svg.addEventListener('focusin', show);
    svg.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') hide(); });
    svg.addEventListener('focusout', hide);
    document.addEventListener('pointerdown', e => { if (!svg.contains(e.target)) hide(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  });

  // Kod QR kontaktu (format: docs/qr_codes.md w repo MeshCore). Typ noda jest częścią linku, więc bez niego kodu nie ma.
  const contactUrl = n => `meshcore://contact/add?${new URLSearchParams({ name: n.name, public_key: n.key, type: n.type })}`;
  document.addEventListener('DOMContentLoaded', () => { // biblioteka QR ma "defer", więc jest już gotowa (o ile CDN odpowiedział)
    if (typeof qrcode !== 'function') return;
    for (const n of NODES) {
      if (!n.name || !TYPES[n.type]) continue;
      const el = box.querySelector(`[data-key="${n.key}"]`), qr = qrcode(0, 'M');
      qr.addData(contactUrl(n));
      qr.make();
      el.querySelector('.mc-qr').innerHTML = qr.createSvgTag({ scalable: true });
      el.querySelectorAll('.mc-qr, .mc-qr-hint').forEach(x => { x.hidden = false; });
    }
  });

  box.addEventListener('click', async e => {
    const btn = e.target.closest('.mc-copy');
    if (!btn) return;
    const key = btn.parentElement.querySelector('.mc-key');
    try {
      await navigator.clipboard.writeText(key.textContent);
      btn.innerHTML = t('Copied', 'Skopiowano');
      setTimeout(() => { btn.innerHTML = COPY; }, 2000);
    } catch (err) {
      getSelection().selectAllChildren(key); // bez dostępu do schowka: zaznaczamy klucz do ręcznego skopiowania
    }
  });

  function renderStatus() {
    for (const n of NODES) {
      const el = box.querySelector(`[data-key="${n.key}"]`);
      const advert = Date.parse(n.lastSeen) || 0, heard = Math.max(advert, Date.parse(n.heard) || 0), active = !!heard && Date.now() - heard < activeMs(n);
      el.classList.toggle('is-active', active);
      el.querySelector('.mc-state').innerHTML = active ? t('Active', 'Aktywny') : heard ? t('Quiet', 'Cisza') : t('No data yet', 'Brak danych');
      el.querySelector('.mc-seen').innerHTML = heard ? `${t('Last heard', 'Ostatnio słyszany')} ${ago(heard)}` : t('No advert reported yet', 'Nikt jeszcze nie zgłosił advertu');
      el.querySelector('.mc-seen-at').innerHTML = !heard ? '' : advert && advert < heard
        ? `${stamp(heard)} · ${t('last advert', 'ostatni advert')} ${stamp(advert)}` : stamp(heard);
    }
  }
  renderStatus();
  setInterval(renderStatus, 60e3);

  const upd = document.getElementById('mc-updated');
  if (upd && Date.parse(D.updated)) upd.innerHTML = `${t('Data last changed', 'Ostatnia zmiana danych')}: ${stamp(Date.parse(D.updated), false)}`;
})();
