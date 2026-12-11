/* Strona MeshCore: status, aktywność, sąsiedzi, obserwatorzy i kontakt (klucz + QR) każdego noda.
   Dane: window.MESHCORE_DATA z data/meshcore.latest.js (workflow mesh-sync.yml, co ok. 30 min; źródła: analyzer.marwoj.net i map.meshcore.io).
   "adverts" to adverty z 30 dni: "rx" = po jednym odbiorze na obserwatora (najkrótszą drogą), "first" = repeatery, które usłyszały node bezpośrednio.
   W nodzie: "week" = 7 dni z analizatora (pakiety na godzinę, rodzaje pakietów, obserwatorzy wszystkich pakietów), "links" = sąsiedzi na ścieżkach.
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
  // Rodzaje pakietów MeshCore (payload type).
  const PACKETS = { 0: ['Requests', 'Żądania'], 1: ['Responses', 'Odpowiedzi'], 2: ['Direct messages', 'Wiadomości prywatne'], 3: ['Acks', 'Potwierdzenia'],
    4: ['Adverts', 'Adverty'], 5: ['Channel messages', 'Wiadomości na kanałach'], 6: ['Channel data', 'Dane na kanałach'], 7: ['Anonymous requests', 'Żądania anonimowe'],
    8: ['Path returns', 'Zwroty ścieżki'], 9: ['Traces', 'Trace'], 10: ['Multipart', 'Wieloczęściowe'], 11: ['Control', 'Sterujące'], 15: ['Custom', 'Własne'] };

  // ---- statystyki z analizatora
  const table = (head, rows) => `<div class="mesh-scroll"><table class="pins"><thead><tr>${head.map(h => `<th>${t(...h)}</th>`).join('')}</tr></thead><tbody>${
    rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const details = (title, body) => `<details class="mesh-details"><summary>${t(...title)}</summary>${body}</details>`;

  // Wiersz na obserwatora: pakiety z 7 dni (z analityki) oraz adverty z 30 dni i ich najkrótsza droga.
  // Analityka pomija część obserwatorów, którzy odebrali advert, więc "pakiety" to co najmniej liczba advertów z tych 7 dni.
  function observers(n) {
    const by = new Map(), week = Date.now() - 7 * DAY;
    const get = id => { if (!by.has(id)) by.set(id, { id, adv: 0, adv7: 0, pk: 0, snr: [], rssi: [], path: null, last: 0 }); return by.get(id); };
    for (const a of n.adverts) for (const r of a.rx) {
      const o = get(r.o);
      o.adv++;
      if (a.ms >= week) o.adv7++;
      o.snr.push(r.snr);
      o.rssi.push(r.rssi);
      if (!o.path || r.path.length <= o.path.length) o.path = r.path; // adverty są od najstarszego, więc przy remisie wygrywa nowsza droga
      o.last = Math.max(o.last, a.ms);
    }
    for (const w of (n.week && n.week.obs) || []) {
      const o = get(w.o);
      o.pk = w.n;
      o.week = w; // średnie ze wszystkich pakietów: tylko dla obserwatorów bez advertu
      o.last = Math.max(o.last, Date.parse(w.last) || 0);
    }
    for (const o of by.values()) o.pk = Math.max(o.pk, o.adv7);
    const len = o => (o.path ? o.path.length : 99);
    return [...by.values()].sort((a, b) => len(a) - len(b) || b.pk - a.pk || b.adv - a.adv || b.last - a.last);
  }
  // Kto słyszy node bezpośrednio: pierwsze przekaźniki i obserwatorzy, do których advert doszedł bez przekaźnika.
  function direct(n) {
    const by = new Map();
    const add = (name, ms) => { const d = by.get(name) || { name, n: 0, last: 0 }; d.n++; d.last = Math.max(d.last, ms); by.set(name, d); };
    for (const a of n.adverts) new Set([...a.first.map(hopName), ...a.rx.filter(r => !r.path.length).map(r => obsName(r.o))]).forEach(name => add(name, a.ms));
    return [...by.values()].sort((a, b) => b.n - a.n || b.last - a.last);
  }

  // ---- wykresy. Treść dymków leży w TIPS, a przezroczysty prostokąt nad słupkiem wskazuje swoją przez data-tip.
  const TIPS = [], tip = html => TIPS.push(html) - 1;
  const W = 760, H = 200, L = 34, R = 12, T = 12, B = 30, HOUR = 3600e3;
  // Oś Y z podziałką 1/2/5/10… (najwyżej 4 kreski), na osi X daty na początku, w środku i na końcu.
  function frame(x0, x1, most) {
    const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(v => most / v <= 4) || 1000, hi = Math.ceil(most / step) * step;
    const X = ms => L + (ms - x0) / (x1 - x0) * (W - L - R), Y = v => T + (hi - v) / hi * (H - T - B);
    let s = '';
    for (let v = 0; v <= hi; v += step) s += `<line class="mc-grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text class="mc-axis" x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
    [0, .5, 1].forEach((f, i) => {
      const d = new Date(x0 + f * (x1 - x0)), o = { day: 'numeric', month: 'short' }, at = `x="${L + f * (W - L - R)}" y="${H - 8}" text-anchor="${['start', 'middle', 'end'][i]}"`;
      s += `<text class="mc-axis" lang="en" ${at}>${d.toLocaleString('en-GB', o)}</text><text class="mc-axis" lang="pl" ${at}>${d.toLocaleString('pl-PL', o)}</text>`;
    });
    return { X, Y, s };
  }
  const figure = (cls, caption, svg, legend = '', after = '') => `<figure class="mesh-chart"><figcaption>${caption}</figcaption>${legend}
      <div class="mesh-plot"><svg class="mc-chart ${cls}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${svg}</svg><div class="mesh-tip" hidden></div></div>${after}</figure>`;
  const hit = (x, w, html) => `<rect class="mc-hit" data-tip="${tip(html)}" tabindex="0" x="${x}" y="${T}" width="${w}" height="${H - T - B}"/>`;
  const swatch = (cls, label) => `<li><svg viewBox="-11 -7 22 14" aria-hidden="true"><rect class="${cls}" x="-5.5" y="-5.5" width="11" height="11" rx="2"/></svg>${t(...label)}</li>`;

  // Pakiety na godzinę z 7 dni. Pełny kolor: na pewno ten node; jaśniejszy: pakiet pasuje tylko prefiksem, który node dzieli z innymi.
  function activity(n) {
    const wk = n.week, x1 = Math.ceil(Date.now() / HOUR) * HOUR, x0 = x1 - 7 * DAY;
    const list = (wk ? wk.hours : []).map(([at, c, sure]) => ({ ms: Date.parse(at), c, sure })).filter(h => h.ms >= x0 && h.ms < x1);
    if (!list.length) return '';
    const { X, Y, s: axes } = frame(x0, x1, Math.max(...list.map(h => h.c)));
    const slot = X(x0 + HOUR) - X(x0), w = Math.max(1.5, slot - 1), hw = Math.max(slot, 12), since = Date.parse(wk.since) || 0;
    const clock = ms => new Date(ms).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
    let s = (since > x0 ? `<rect class="mc-nodata" x="${L}" y="${T}" width="${X(since) - L}" height="${H - T - B}"/>` : '') + axes;
    for (const h of list) {
      const x = X(h.ms) + (slot - w) / 2;
      if (h.c > h.sure) s += `<rect class="mc-bar mc-maybe" x="${x}" y="${Y(h.c)}" width="${w}" height="${Y(h.sure) - Y(h.c)}"/>`;
      if (h.sure) s += `<rect class="mc-bar" x="${x}" y="${Y(h.sure)}" width="${w}" height="${Y(0) - Y(h.sure)}"/>`;
      s += hit(X(h.ms) + slot / 2 - hw / 2, hw, `<b>${t(`Packets: ${h.c}`, `Pakiety: ${h.c}`)}</b><span>${stamp(h.ms, false)}–${clock(h.ms + HOUR)}</span><span>${t(`certainly this node: ${h.sure}`, `na pewno ten node: ${h.sure}`)}</span>`);
    }
    const legend = `<ul class="mg-legend">${swatch('mc-bar', ['certainly this node', 'na pewno ten node'])}${swatch('mc-bar mc-maybe', ['possibly another node with the same prefix', 'możliwe, że inny node z tym samym prefiksem'])}${
      since > x0 ? swatch('mc-nodata', ['no analyzer data yet', 'analizator nie ma jeszcze danych']) : ''}</ul>`;
    const types = Object.entries(wk.types || {}).sort((a, b) => b[1] - a[1]).map(([k, c]) => `<li>${PACKETS[k] ? t(...PACKETS[k]) : `#${esc(k)}`} <b>${c}</b></li>`).join('');
    return figure('mc-activity', t('Packets per hour · 7 days', 'Pakiety na godzinę · 7 dni'), s, legend,
      types ? `<ul class="mc-types"><li>${t('Packet types', 'Rodzaje pakietów')}:</li>${types}</ul>` : '');
  }

  // Sąsiedzi z 7 dni: nody, które stały na ścieżce pakietu tuż obok tego. Najpierw łączność w obie strony.
  function neighbours(n) {
    const km = v => (v == null ? '—' : t(`${v}&nbsp;km`, `${String(v).replace('.', ',')}&nbsp;km`));
    return `<h3 class="cmp-sub">${t('Neighbours · 7 days', 'Sąsiedzi · 7 dni')}</h3>
      <div class="mc-direct">${table([['Node', 'Node'], ['Type', 'Typ'], ['Link', 'Łączność'], ['It hears them', 'Słyszy ich'], ['They hear it', 'Słyszą go'], ['Distance', 'Odległość']],
        n.links.map(l => [`<a href="${ANALYZER}/#/nodes/${encodeURIComponent(l.key)}" target="_blank" rel="noopener">${esc(l.name || shortKey(l.key))}</a>`, type(l.type),
          l.we && l.they ? t('two-way', 'w obie strony') : t('one-way', 'w jedną stronę'), l.we, l.they, km(l.km)]))}</div>
      <p class="mesh-src">${t('Nodes that sat right next to this one in a packet path. The numbers count observer receptions in each direction; a two-way link is the most reliable.',
        'Nody, które stały na ścieżce pakietu tuż obok tego. Liczby to odbiory obserwatorów w każdą stronę; łączność w obie strony jest najpewniejsza.')}</p>`;
  }

  function stats(n) {
    const wk = n.week, links = n.links || [], adv = n.adverts;
    if (!adv.length && !(wk && (wk.hours.length || wk.obs.length)) && !links.length) {
      return `<p class="mesh-src">${t('No observer has received a packet from this node yet. Once one does, this is where you will see who hears it and how far it reaches.',
        'Żaden obserwator nie odebrał jeszcze pakietu tego noda. Gdy odbierze, zobaczysz tu, kto go słyszy i jak daleko dociera.')}</p>`;
    }
    const obs = observers(n), last = adv[adv.length - 1];
    const fewest = adv.length ? Math.min(...adv.map(a => a.rx[0].path.length)) : null, two = links.filter(l => l.we && l.they).length;
    const route = p => p.length ? p.map(h => esc(hopName(h))).join(' → ') : t('direct', 'bezpośrednio');
    const cell = (label, value, cls) => `<div><dt>${t(...label)}</dt><dd${cls ? ` class="${cls}"` : ''}>${value}</dd></div>`;
    const cells = [
      wk ? cell(['Observers · 7 days', 'Obserwatorzy · 7 dni'], obs.filter(o => o.pk).length) : adv.length && cell(['Observers · 30 days', 'Obserwatorzy · 30 dni'], obs.length),
      last && cell(['Observers · last advert', 'Obserwatorzy · ostatni advert'], last.rx.length),
      fewest != null && cell(['Fewest relays', 'Najmniej przekaźników'], hops(fewest)),
      links.length && cell(['Neighbours · 7 days', 'Sąsiedzi · 7 dni'], t(`${links.length} (${two} two-way)`, `${links.length} (${two} w obie strony)`)),
      n.relay24 != null && cell(['Packets relayed · 24 h', 'Przekazane pakiety · 24 h'], `≈ ${n.relay24}`),
      n.relayed && cell(['Last relayed', 'Ostatnio przekazał'], '', 'mc-relayed'),
      cell(['Adverts · 30 days', 'Adverty · 30 dni'], adv.length),
      n.hash && cell(['Prefix in paths', 'Prefiks w ścieżkach'], `<span class="mono">${esc(n.key.slice(0, n.hash * 2).toUpperCase())}</span> · ${n.hash}&nbsp;B`)
    ].filter(Boolean).join('');
    return `
      <dl class="station station-strip mc-stats">${cells}</dl>
      ${activity(n)}
      ${links.length ? neighbours(n) : adv.length ? `<h3 class="cmp-sub">${t('Who hears it directly', 'Kto słyszy go bezpośrednio')}</h3>
      <div class="mc-direct">${table([['Node', 'Node'], ['Adverts', 'Adverty'], ['Last', 'Ostatnio']], direct(n).map(d => [esc(d.name), d.n, ago(d.last)]))}</div>` : ''}
      ${obs.length ? details(['All observers', 'Wszyscy obserwatorzy'], table(
        [['Observer', 'Obserwator'], ['Packets · 7 days', 'Pakiety · 7 dni'], ['Adverts · 30 days', 'Adverty · 30 dni'], ['Relays', 'Przekaźniki'], ['Avg SNR', 'Średni SNR'], ['Avg RSSI', 'Średni RSSI'], ['Last', 'Ostatnio'], ['Shortest path', 'Najkrótsza droga']],
        obs.map(o => [esc(obsName(o.id)), o.pk || '—', o.adv || '—', o.path ? hops(o.path.length) : '—', avg(o.adv ? o.snr : [o.week.snr], 1, 'dB'), avg(o.adv ? o.rssi : [o.week.rssi], 0, 'dBm'),
          o.last ? ago(o.last) : '—', o.path ? `<small>${route(o.path)}</small>` : '—'])) +
        `<p class="mesh-src">${t('SNR and RSSI are averaged over the adverts, or over all packets from the last 7 days for observers that heard no advert. They describe the last leg, from the last relay to the observer, unless the observer hears the node directly. Relays and paths come from adverts only.',
          'SNR i RSSI to średnia z advertów, a u obserwatorów bez advertu – ze wszystkich pakietów z 7 dni. Opisują ostatni odcinek, od ostatniego przekaźnika do obserwatora, chyba że obserwator słyszy node bezpośrednio. Przekaźniki i drogi znamy tylko z advertów.')}</p>`) : ''}
      ${adv.length ? details(['Recent adverts', 'Ostatnie adverty'], table([['Time', 'Czas'], ['Observers', 'Obserwatorzy'], ['Fewest relays', 'Najmniej przekaźników'], ['Heard directly by', 'Bezpośrednio słyszał']],
        adv.slice(-20).reverse().map(a => [stamp(a.ms, false), a.rx.length, hops(a.rx[0].path.length), a.first.map(h => esc(hopName(h))).join(', ') || '—']))) : ''}`;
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

  // ---- dymki wykresów (mysz, dotyk i klawiatura)
  box.querySelectorAll('.mc-chart').forEach(svg => {
    const tipEl = svg.nextElementSibling;
    const hide = () => { tipEl.hidden = true; };
    const show = e => {
      const i = e.target.dataset && e.target.dataset.tip;
      if (i == null) return;
      const b = svg.parentElement.getBoundingClientRect(), c = e.target.getBoundingClientRect();
      tipEl.innerHTML = TIPS[i];
      tipEl.hidden = false;
      const half = tipEl.offsetWidth / 2;
      tipEl.style.left = `${Math.min(Math.max(c.left + c.width / 2 - b.left, half + 4), b.width - half - 4)}px`;
      tipEl.style.top = `${c.top - b.top + 24}px`;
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
      const relayed = el.querySelector('.mc-relayed');
      if (relayed) relayed.innerHTML = ago(Date.parse(n.relayed));
    }
  }
  renderStatus();
  setInterval(renderStatus, 60e3);

  const upd = document.getElementById('mc-updated');
  if (upd && Date.parse(D.updated)) upd.innerHTML = `${t('Data last changed', 'Ostatnia zmiana danych')}: ${stamp(Date.parse(D.updated))}`;
})();
