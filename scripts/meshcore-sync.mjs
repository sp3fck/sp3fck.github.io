// MeshCore: dane moich nodów -> data/meshcore.latest.js. Dwa źródła:
// 1. analizator CoreScope (analyzer.marwoj.net): ostatnie 20 advertów noda z odbiorami obserwatorów (SNR, RSSI, ścieżka), aktywność repeatera,
//    a z 7 dni: pakiety na godzinę, ich rodzaje, obserwatorzy wszystkich pakietów i sąsiedzi na ścieżkach,
// 2. oficjalna mapa (map.meshcore.io): parametry radia i czas ostatniego advertu na mapie.
// Analizator to prywatny serwer, więc pytamy go oszczędnie: trzy zapytania na node, a o nazwy przekaźników tylko po nowym adwercie.
// Adverty z ostatnich 30 dni zbieramy w tym samym pliku. Plik jest zapisywany tylko wtedy, gdy coś się zmieniło.
// Pozycji nodów ani linku meshcore:// celowo nie zapisujemy.
import fs from "node:fs/promises";
import path from "node:path";

const API = process.env.MESHCORE_API || "https://map.meshcore.io/api/v1/nodes";
const ANALYZER = process.env.MESHCORE_ANALYZER || "https://analyzer.marwoj.net";
// Pełne klucze publiczne (64 znaki hex), w kolejności wyświetlania na stronie. Pusta lista = sync wstrzymany.
const NODE_KEYS = (process.env.MESHCORE_NODE_KEYS || "")
  .split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
const AGENT = process.env.MESH_AGENT || "static-site-mesh-sync/1.0";
const LATEST = path.join("data", "meshcore.latest.js");
const KEY_RE = /^[0-9a-f]{64}$/;
const HOP_RE = /^([0-9A-F]{2}){1,3}$/;
const PREFIX = "window.MESHCORE_DATA = ";
const KEEP_DAYS = 30;
const ADVERT = 4; // typ pakietu MeshCore
const WEEK = 7; // dni: okno analityki i sąsiadów w analizatorze
const ROLES = { companion: 1, repeater: 2, room: 3, sensor: 4 };

const iso = ms => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");
const isoOrNull = s => { const ms = Date.parse(s); return Number.isNaN(ms) ? null : iso(ms); };
const num = v => Number.isFinite(v) ? v : null;
const round = (v, digits) => Number.isFinite(v) ? +v.toFixed(digits) : null;

async function readLatest() {
  try {
    const txt = await fs.readFile(LATEST, "utf8");
    return JSON.parse(txt.slice(PREFIX.length).trim().replace(/;$/, ""));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    return { nodes: {} };
  }
}

// null = serwer nie zna noda (404) — wtedy zostają ostatnie znane dane.
async function getJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(30e3) });
  if (res.status === 404) return null;
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  return res.json();
}

// Czas ostatniej aktywności bierzemy z "updated_date" (zegar serwera mapy). "last_advert" pochodzi z advertu i na mapie bywa
// przesunięty o strefę czasową (zwykle 1–2 h wstecz), więc go nie używamy.
// Nazwę i typ bierzemy z nowszego źródła: po ich zmianie mapa trzyma stare dane, dopóki nie dostanie kolejnego advertu.
export function pick(n, prev = {}) {
  const p = n.params || {};
  const seen = isoOrNull(n.updated_date);
  if (seen && prev.lastSeen && seen <= prev.lastSeen) {
    // Starszy wpis z mapy uzupełnia tylko radio, którego analizator nie podaje.
    return prev.radio?.freq != null ? prev : { ...prev, radio: { freq: num(p.freq), bw: num(p.bw), sf: num(p.sf), cr: num(p.cr) } };
  }
  return {
    ...prev,
    name: n.adv_name || prev.name || "",
    type: Number.isInteger(n.type) ? n.type : prev.type ?? null,
    lastSeen: seen || prev.lastSeen || null,
    firstSeen: prev.firstSeen || isoOrNull(n.inserted_date) || null,
    source: n.source || prev.source || null,
    radio: { freq: num(p.freq), bw: num(p.bw), sf: num(p.sf), cr: num(p.cr) }
  };
}

const hopsOf = o => {
  try {
    const p = JSON.parse(o.path_json || "[]");
    return Array.isArray(p) ? p.map(h => String(h).toUpperCase()) : null;
  } catch { return null; }
};

// Jeden advert dociera do obserwatora wieloma drogami. Zapisujemy po jednym odbiorze na obserwatora: najkrótszą drogą,
// a przy równych — z lepszym SNR. "first" to wszystkie pierwsze przekaźniki, czyli repeatery, które usłyszały mój node bezpośrednio.
export function parseAdvert(a, key, observers = {}) {
  let from;
  try { from = String(JSON.parse(a.decoded_json).pubKey).toLowerCase(); } catch { return null; }
  const t = isoOrNull(a.first_seen || a.timestamp);
  if (a.payload_type !== ADVERT || from !== key || !a.hash || !t) return null;
  const best = new Map(), first = new Set();
  for (const o of a.observations || []) {
    const hops = hopsOf(o);
    if (!o.observer_id || !hops || !hops.every(h => HOP_RE.test(h))) continue;
    const id = String(o.observer_id).slice(0, 12).toLowerCase();
    if (o.observer_name) observers[id] = o.observer_name;
    if (hops.length) first.add(hops[0]);
    const rx = { o: id, snr: num(o.snr), rssi: num(o.rssi), path: hops };
    const old = best.get(id);
    if (!old || hops.length < old.path.length || (hops.length === old.path.length && (rx.snr ?? -99) > (old.snr ?? -99))) best.set(id, rx);
  }
  if (!best.size) return null;
  return { t, from: key, id: a.hash, first: [...first].sort(), rx: [...best.values()].sort((x, y) => x.path.length - y.path.length || x.o.localeCompare(y.o)) };
}

// Nazwa przekaźnika tylko wtedy, gdy prefiks pasuje do jednego znanego noda. Przy 1-bajtowych prefiksach pasuje ich zwykle kilkanaście.
export function hopName(r) {
  return r && r.name && !r.ambiguous && (r.candidates || []).length === 1 ? r.name : null;
}

// Analityka z 7 dni. "hours": [godzina, pakiety, w tym na pewno od tego noda] — reszta pasuje tylko prefiksem, który node dzieli z innymi.
// "obs": obserwatorzy wszystkich pakietów noda (także przekazanych przez repeater), nie tylko advertów.
// "since": analizator trzyma dane w pamięci, więc po jego restarcie historia bywa krótsza niż 7 dni.
export function parseWeek(a, observers = {}) {
  const hours = [], types = {}, obs = [];
  for (const b of a.activityTimeline || []) {
    const at = isoOrNull(b.bucket), c = num(b.count) || 0;
    if (at && c > 0) hours.push([at, c, Math.min(num(b.certain) ?? c, c)]);
  }
  for (const x of a.packetTypeBreakdown || []) if (Number.isInteger(x.payload_type) && num(x.count) > 0) types[x.payload_type] = x.count;
  for (const o of a.observerCoverage || []) {
    if (!o.observer_id || !(num(o.packetCount) > 0)) continue;
    const id = String(o.observer_id).slice(0, 12).toLowerCase();
    if (o.observer_name) observers[id] = o.observer_name;
    obs.push({ o: id, n: o.packetCount, snr: round(o.avgSnr, 1), rssi: round(o.avgRssi, 0), last: isoOrNull(o.lastSeen) });
  }
  const range = a.timeRange || {};
  return {
    since: range.partial ? isoOrNull(range.dataFrom) : null,
    hours: hours.sort((x, y) => x[0].localeCompare(y[0])),
    types,
    obs: obs.sort((x, y) => y.n - x.n || x.o.localeCompare(y.o))
  };
}

// Sąsiedzi z 7 dni: nody, które stały na ścieżkach pakietów tuż obok mojego. "we" = mój node słyszy ich, "they" = oni słyszą mój node
// (w odbiorach obserwatorów). Odległość liczy analizator z pozycji nodów; samych pozycji nie zapisujemy.
export function parseLinks(r) {
  const two = l => (l.we > 0 && l.they > 0 ? 1 : 0);
  return (r.links || [])
    .map(l => ({ key: String(l.pubkey || "").toLowerCase(), name: l.name || "", type: ROLES[l.role] ?? null, we: num(l.we_hear) || 0, they: num(l.they_hear) || 0, km: round(l.distance_km, 1) }))
    .filter(l => KEY_RE.test(l.key) && (l.we || l.they))
    .sort((a, b) => two(b) - two(a) || Math.min(b.we, b.they) - Math.min(a.we, a.they) || b.we + b.they - a.we - a.they || a.name.localeCompare(b.name));
}

async function resolveHops(adverts) {
  const ids = [...new Set(adverts.flatMap(a => [...a.first, ...a.rx.flatMap(r => r.path)]))].sort();
  const out = {};
  for (let i = 0; i < ids.length; i += 80) {
    const j = await getJson(`${ANALYZER}/api/resolve-hops?hops=${ids.slice(i, i + 80).join(",")}`);
    for (const [hop, r] of Object.entries(j?.resolved || {})) { const name = hopName(r); if (name) out[hop.toUpperCase()] = name; }
  }
  return out;
}

async function main() {
  // Bez nodów nie ruszamy pliku z danymi — ostatni stan zostaje do czasu, aż pojawi się nowy klucz.
  if (!NODE_KEYS.length) {
    console.log("No MeshCore nodes configured (MESHCORE_NODE_KEYS is empty), skipping");
    return;
  }
  const bad = NODE_KEYS.filter(k => !KEY_RE.test(k));
  if (bad.length) throw new Error(`Not a 64-hex public key: ${bad.join(", ")}`);

  const old = await readLatest();
  // Awaria jednego źródła nie blokuje drugiego; krok workflow kończy się wtedy błędem, ale dane z drugiego są zapisane.
  const attempt = async (what, fn) => {
    try { return await fn(); } catch (e) { console.warn(`${what}: ${e.message}`); process.exitCode = 1; return undefined; }
  };
  // Analitykę i sąsiadów analizator liczy na żądanie; zajęty odpowiada 429. Wtedy zostają poprzednie dane, bez błędu kroku.
  const extra = async (what, url) => {
    try { return await getJson(url); } catch (e) {
      if (e.status === 429) { console.log(`${what}: analyzer busy, keeping previous data`); return undefined; }
      console.warn(`${what}: ${e.message}`); process.exitCode = 1; return undefined;
    }
  };

  const nodes = {}, observers = { ...old.observers };
  const adverts = new Map((old.adverts || []).map(a => [`${a.from}|${a.id}`, a]));
  for (const key of NODE_KEYS) {
    const tag = key.slice(0, 8);
    let node = old.nodes?.[key];

    const an = await attempt(`${tag} analyzer`, () => getJson(`${ANALYZER}/api/nodes/${key}`));
    if (an === null) console.warn(`${tag}: not in the analyzer yet`);
    if (an?.node) {
      const list = (an.recentAdverts || []).map(a => parseAdvert(a, key, observers)).filter(Boolean);
      for (const a of list) {
        // Odbiory spływają jeszcze przez chwilę po adwercie, a po czasie serwer może je usuwać: zostaje pełniejsza wersja.
        const k = `${key}|${a.id}`, have = adverts.get(k);
        if (!have || a.rx.length >= have.rx.length) adverts.set(k, a);
      }
      const seen = list.map(a => a.t).sort().pop() || null;
      if (seen && !(node?.lastSeen > seen)) {
        node = { ...node, name: an.node.name || node?.name || "", type: ROLES[an.node.role] ?? node?.type ?? null, lastSeen: seen, firstSeen: node?.firstSeen || seen, source: "analyzer" };
      }
      // Node znany analizatorowi, ale bez advertu w jego pamięci: nazwa i typ z analizatora, czas advertu poda mapa.
      if (!node) node = { name: an.node.name || "", type: ROLES[an.node.role] ?? null, lastSeen: null, firstSeen: null, source: "analyzer" };
      // "heard": ostatni pakiet, w którym analizator jednoznacznie rozpoznał mój node — advert albo cudzy pakiet, który przekazał.
      // Repeater wysyła advert rzadko, więc bez tego strona pokazywałaby go jako dawno niesłyszany.
      // "hash": ile bajtów klucza node wpisuje do ścieżek (path.hash.mode).
      const { relayLast, ...rest } = node; // stare pole, zastąpione przez "heard"
      node = { ...rest, heard: isoOrNull(an.node.last_heard) || node.heard || null, hash: num(an.node.hash_size) ?? node.hash ?? null };
      if (node.type === 2) {
        // Pakiety innych nodów przekazane przez mój repeater w ciągu doby (bez advertów).
        node.relay24 = num(an.node.relay_count_24h);
        // Ostatnie pewne przekazanie. "last_relayed" liczy też ścieżki z 1-bajtowym prefiksem, który może należeć do innego noda.
        node.relayed = isoOrNull(an.node.last_certain_relay) || node.relayed || null;
      }
      const week = await extra(`${tag} analytics`, `${ANALYZER}/api/nodes/${key}/analytics?days=${WEEK}`);
      if (week) node.week = parseWeek(week, observers);
      const reach = await extra(`${tag} reach`, `${ANALYZER}/api/nodes/${key}/reach?days=${WEEK}`);
      if (reach) node.links = parseLinks(reach);
    }

    const map = await attempt(`${tag} map`, () => getJson(`${API}/${key}`));
    if (map === null) console.warn(`${tag}: not on the map yet`);
    if (map) node = pick(map, node);
    if (node) nodes[key] = node;
  }

  const since = iso(Date.now() - KEEP_DAYS * 864e5);
  const kept = [...adverts.values()].filter(a => a.t >= since && NODE_KEYS.includes(a.from)).sort((a, b) => a.t.localeCompare(b.t));
  let hops = old.hops || {};
  if (JSON.stringify(kept) !== JSON.stringify(old.adverts || [])) hops = await attempt("hop names", () => resolveHops(kept)) || hops;
  const used = new Set([...kept.flatMap(a => a.rx.map(r => r.o)), ...Object.values(nodes).flatMap(n => (n.week?.obs || []).map(o => o.o))]);
  const names = Object.fromEntries(Object.entries(observers).filter(([id]) => used.has(id)).sort(([a], [b]) => a.localeCompare(b)));

  const data = { nodes, adverts: kept, observers: names, hops };
  const { updated, ...before } = old;
  if (JSON.stringify(data) === JSON.stringify({ nodes: before.nodes, adverts: before.adverts, observers: before.observers, hops: before.hops })) {
    console.log("No changes in MeshCore data");
    return;
  }

  await fs.mkdir("data", { recursive: true });
  await fs.writeFile(LATEST, `${PREFIX}${JSON.stringify({ updated: iso(Date.now()), ...data })};\n`);
  for (const [key, n] of Object.entries(nodes)) {
    const mine = kept.filter(a => a.from === key);
    console.log(`${key.slice(0, 8)} ${n.name}: last advert ${n.lastSeen}, ${mine.length} adverts heard by ${new Set(mine.flatMap(a => a.rx.map(r => r.o))).size} observers in the last ${KEEP_DAYS} days; ${n.week?.obs.length ?? 0} observers and ${n.links?.length ?? 0} neighbours in ${WEEK} days`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))) {
  main().catch(e => {
    console.error(e);
    process.exit(1);
  });
}
