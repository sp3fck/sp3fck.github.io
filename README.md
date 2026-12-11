# SP3FCK — strona stacji krótkofalarskiej

Statyczna strona (HTML + CSS + vanilla JS) pod GitHub Pages. Dwujęzyczna: domyślnie EN, przełącznik PL w pasku u góry.

## Struktura

- `index.html` – strona główna (o mnie z animowanym globem QSO, pasek danych stacji, najnowsze filmy, pasek galerii)
- `ham-tools.html` – przegląd narzędzi i sekcja **Projekty IoT** (`#iot`, w podmenu „Ham Tools”): przystawka BT CW – ESP32-C3 SuperMini jako klucz Bluetooth, zdjęcia w `assets/img/iot/`, schemat połączeń jako SVG w HTML; w menu „Ham Tools” jest podmenu:
  - `ham-map.html` – pełna mapa łączności z filtrami i statystykami DXCC/WAZ/ITU
  - `propagation.html` – propagacja (N0NBH/HamQSL) i pogoda (Windy + wyszukiwarka Open-Meteo)
  - `q-codes.html` – ściąga: kody Q, skróty CW, znaki proceduralne i liczby skrócone z wyszukiwarką (dane w `data/cw-codes.js`, logika w `assets/js/cw-codes.js`)
  - `qrz-builder/` – kreator strony bio na QRZ.com
  - `cw-trainer.html` – gra do nauki CW: Koch, znaki wywoławcze, skróty i kody Q oraz gry Szybki palec, Morze Morse'a (klucz podwójny: Z/← kropka, X/→ kreska albo przyciski na ekranie, z zamianą stron dla leworęcznych; keyer jambiczny w JS) i Symulator pasma (strojenie gałką VFO po paśmie 80 m z panoramą, wodospadem i S-metrem; stacje mają prawdziwe znaki z logu – lista w `data/cw-calls.js` – coraz dłuższych w kolejnych etapach, od etapu 4 z raportem RST na kafelku i „bliźniakiem” – tym samym znakiem z innym raportem; poziom łatwy / średni / trudny; każda znaleziona stacja +30 s, pomyłka −10 s; gra na czas albo trening bez czasu, który nie liczy się do rekordów; opcja „na ślepo” – bez kafelków, znaki wszystkich stacji na paśmie wpisuje się w pole i zatwierdza OK) (`assets/js/cw-trainer.js`, Web Audio; ustawienia i rekordy w `localStorage` `sp3fck-cw`; wersja w stałej `VERSION` na początku skryptu, widoczna pod alfabetem – podbijaj przy każdej zmianie gry)
    - prawdziwy klucz (panel „Klucz” na górze ustawień: połączenie i zamiana łopatek; nadaje się w Morzu Morse'a): klawiatura (także lewy/prawy Ctrl), Arduino przez Web Serial (Chrome/Edge), ESP32 jako klawiatura Bluetooth (strzałki)
- `klucz/` – interfejsy klucza CW do pobrania ze strony trenera: `arduino/` (szkic `paddle_uno.ino` + README PL/EN), `esp32/` (szkic `paddle_ble.ino` – ESP32-C3 SuperMini jako klawiatura Bluetooth „CW Paddle”, strzałki ←/→ – + README PL/EN)
- `gallery.html`, `youtube.html`, `other.html`, `contact.html`, `privacy.html`, `404.html`
- `ham-map-embed.html` – sama mapa do osadzenia w ramce (zoom tylko Ctrl + kółko / dwa palce); obecnie nieużywana na stronie
- `ham-map-qrz.html` – statyczna mapa bez JS do osadzenia na QRZ.com (generowana)
- `qrz/` – materiały robocze do strony QRZ (`qrz_bio.html` itd.)
- `assets/js/components.js` – wspólny pasek stacji, header i footer (`<body data-page="...">` = aktywne menu)
- `assets/css/style.css` – motyw „Night Shack”; `assets/css/ham-map.css` – mapa
- `assets/js/qso-globe.js` – glob w hero strony głównej; lista łączności wpisana na stałe w `CONFIG` (wybrana raz z logu, nie synchronizuje się), kontury lądów w `data/qso-globe-world.js`

## Dwujęzyczność

Treść jest w HTML w obu językach, widoczny jest tylko język z `<html lang>`:

```html
<h2><span lang="en">Gallery</span><span lang="pl">Galeria</span></h2>
<p lang="en">…</p><p lang="pl">…</p>
```

Tytuł karty po polsku: `<meta name="title-pl" content="…">`. Atrybuty: `data-pl-placeholder`, `data-pl-alt` itd.
Wybór języka zapisuje się w `localStorage` (`sp3fck-lang`). Kontrolki samej mapy są po angielsku.

## Galeria i filmy

- `data/gallery.js` – lista zdjęć (`assets/img/gallery/`), kategorie `awards` / `station`, teksty `[EN, PL]`
- `data/youtube.js` – lista filmów, miniatury w `assets/img/youtube/{id}.jpg`

Zdjęcia i miniatury są skopiowane lokalnie (nie ciągniemy z QRZ/YouTube).

## Mapa łączności i synchronizacja z QRZ.com

Workflow `.github/workflows/qrz-sync.yml` (codziennie 00:07 UTC + ręcznie „Run workflow”):
pobiera log z QRZ Logbook API, zapisuje `data/qso.latest.json`, `data/qso.latest.js` i przebudowuje `ham-map-qrz.html`.

- Mapa pokazuje **tylko KF (160–10 m)** – łączności UKF (6 m, 2 m, 70 cm…) są odrzucane już w `scripts/qrz-sync.mjs`.
- Sekret repo: `QRZ_API_KEY` (wymagany), opcjonalnie `QRZ_FETCH_OPTIONS`.
- Opcjonalne sekrety `LOTW_USERNAME` i `LOTW_PASSWORD`: sync dociąga potwierdzenia z LoTW i oznacza QSO polem `lotw` (kafelek „DXCC confirmed (LoTW)" i mocniej wypełnione komórki macierzy).
- Przebudowa strony QRZ lokalnie bez API: `npm install --no-save d3-geo@3 topojson-client@3`, potem `node scripts/qrz-static-page.mjs`.
- Dane referencyjne (DXCC, strefy CQ/ITU) generuje jednorazowo `scripts/build-ham-reference.mjs`.

## Meshtastic

`meshtastic.html` (w menu: **LoRa → Meshtastic**) pokazuje moje nody: companion `9254eab8` (SP3FCK_companion)
i solarny node `c9fbdd4d` (SP3FCK_Ranch, lorastats.pl `/Node/437159`, od 3 grudnia 2026).
Dawna baza SP3FCK_Base (`ae75d195`, wcześniej `0e0f16cf` i `e0a76739`) od 8 grudnia 2026 działa w MeshCore, dziś jako repeater RPT_SP3FCK_FSW. Jej historia zostaje w `mesh.history.json`,
a nazwa trafia do `names` w `mesh.latest.js` przez 30 dni od ostatniej aktywności, bo baza przekazywała pakiety pozostałych nodów (graf ścieżek).
Przełącznik na górze strony wybiera node, a status, telemetria (ostatnie odczyty i wykresy baterii, temperatury i ciśnienia – tylko gdy node ją wysyła, dziś Ranch), bramki, graf ścieżek w meshu, wykresy SNR i RSSI oraz ostatnie pakiety pokazują dane tylko dla niego
(wybór trafia do adresu jako `?node=<id>`). Na początku sekcji Status jest opis sprzętu wybranego noda (karta z `data-about="<id>"`, zdjęcie w `assets/img/mesh/`);
nowy node dostaje swoją kartę w `meshtastic.html`, a bez niej blok opisu po prostu się nie pokazuje.
Ostatnie odczyty telemetrii są w statusie zawsze, a jej wykresy i tabela pomiarów – pod przyciskiem „Wykresy telemetrii”.
Sekcje (status, wykresy telemetrii, kto mnie słyszy, ścieżki) są zwijane; domyślnie rozwinięty jest tylko status,
a to, co ktoś rozwinął lub zwinął, przeglądarka pamięta w `localStorage` (`sp3fck-mesh-folds`).
Ostatni przycisk przełącznika, **Porównanie** (`?node=compare`), pokazuje zamiast sekcji noda porównanie wybranych nodów
w okresie 24 h / 7 dni / 30 dni: tabelę parametrów obok siebie (◆ = najlepsza wartość), wykres SNR albo RSSI i tabelę bramek, które słyszą je bezpośrednio.
Sygnał porównujemy tylko z odbioru bezpośredniego (`hops` = 0). Wybór nodów, okresu i parametru też trafia do `localStorage` (`sp3fck-mesh-compare`).
Kolory nodów (niebieski, pomarańczowy, morski) przeszły walidator palety (daltonizm, kontrast z tłem); dla czwartego noda trzeba by dobrać inne rozróżnienie, np. kształt punktów.
Listę nodów ustawia `MESH_NODE_IDS` w workflow. `MESH_NODE_SINCE` (`id=czas UTC`, po przecinku) czyści historię noda: raporty, ścieżki i telemetria sprzed tego czasu znikają z `mesh.history.json` i nie wracają z API. Dziś jest puste.

Graf ścieżek składa się z dwóch źródeł: pełnych ścieżek z pakietów traceroute (`routes`) i raportów odbioru – liczby skoków
oraz ostatniego bajtu ID przekaźnika (`relay`), rozpoznawanego, gdy pasuje do dokładnie jednego znanego noda.
Odcinki, których sieć nie zgłosiła, są rysowane przerywaną linią. Raporty sprzed zapisu przekaźników (bez pola `relay`) trafiają do grafu tylko wtedy, gdy były odebrane bezpośrednio.

Workflow `.github/workflows/mesh-sync.yml` (co 30 minut przez Cloudflare Worker, zapasowo harmonogram GitHuba, ręcznie „Run workflow”) uruchamia `scripts/mesh-sync.mjs`:
pobiera z API [lorastats.pl](https://lorastats.pl/API) status nodów, raporty odbioru (każdy raport ma pole `from` – ID mojego noda) i pomiary z pakietów telemetrii (`telemetry`),
dopisuje je do `data/mesh.history.json` (pełna historia – API oddaje tylko ostatnie 24 h)
i zapisuje `data/mesh.latest.js` (ostatnie 30 dni, czyta to strona). Commit powstaje tylko wtedy, gdy przybył raport lub pomiar albo zmienił się czas ostatniej aktywności;
czas tego zapisu (`updated`) strona pokazuje jako „ostatnia aktualizacja”. Obok jest czas ostatniego przebiegu workflow z API GitHuba (jak na stronie MeshCore).

- API nie wysyła nagłówków CORS, dlatego strona nie pyta go bezpośrednio z przeglądarki.
- Pozycji nodów ani treści wiadomości nie zapisujemy – na stronie jest tylko lokator. Ze ścieżek traceroute zapisujemy same ID nodów,
  a z pakietów telemetrii same liczby (lorastats podaje je jako tekst, np. `3.6 °C, 1007 hPa`; bateria powyżej 100% oznacza w Meshtastic zasilanie zewnętrzne).
- Każdy raport odbioru ma SNR (dB) i RSSI (`rssi`, w dBm). API podaje RSSI jako bajt bez znaku (np. `159` = −97 dBm), więc zapisujemy wartość − 256.
  Bramki, które nie mierzą sygnału, podają RSSI `0` i SNR `0` – zapisujemy wtedy oba jako `null`, a nie 0 dB.
  Pole `rssi` doszło w grudniu 2026: pierwszy przebieg po tej zmianie uzupełnił raporty z ostatnich 24 h (tyle oddaje API), starsze go nie mają.
  Przy pakiecie podanym dalej (`hops` > 0) SNR i RSSI opisują ostatni odcinek, od przekaźnika do bramki, a nie łącze mojego noda.
- Link lorastats.pl w postaci `/Node/<liczba>` to wewnętrzny numer serwisu; API przyjmuje go w `Nodes/JSON?node=` i zwraca właściwe ID noda (8 znaków hex), które wpisujemy do `MESH_NODE_IDS`.
- Nazwy bramek i przekaźników (`names`) są pobierane raz, przy pierwszym pojawieniu się noda.
- lorastats.pl prosi o nazwę narzędzia i kontakt w nagłówku `User-Agent` (`MESH_AGENT` w workflow) oraz zabrania scrapowania stron HTML – korzystamy wyłącznie z API.
- Lokalnie: `node scripts/mesh-sync.mjs` (bez zależności, Node 22+).

### Wyzwalanie co 30 minut (Cloudflare Worker)

Harmonogram (`schedule`) w GitHub Actions jest „best effort”: w listopadzie 2026 odpalał się 3–4 razy na dobę zamiast 48, z przerwami 4–10 h.
Dlatego `workers/mesh-sync-cron` (Cloudflare Worker z Cron Trigger `11,41 * * * *`, UTC) co 30 minut wywołuje workflow przez API
(`POST /repos/sp3fck/sp3fck.github.io/actions/workflows/mesh-sync.yml/dispatches`, `{"ref":"main"}`, odpowiedź 204).
Harmonogram w workflow zostaje jako zapas. Gdy oba trafią w ten sam czas, `concurrency` nie puści dwóch przebiegów naraz, a drugi nic nie zacommituje.
Worker nie ma adresu publicznego (`workers_dev = false`) i nie obsługuje zapytań HTTP – działa tylko z harmonogramu.

Wdrożenie (raz, z katalogu `workers/mesh-sync-cron`):

1. Token na GitHubie: Settings → Developer settings → Fine-grained tokens. Repository access: tylko `sp3fck/sp3fck.github.io`,
   Permissions: **Actions: Read and write**. Ustaw datę ważności i przypomnienie o odnowieniu.
2. `npx wrangler@4 login` (konto Cloudflare, plan darmowy wystarczy).
3. `npx wrangler@4 deploy`
4. `npx wrangler@4 secret put GITHUB_TOKEN` i wklej token (nie trafia do repo ani do `wrangler.toml`).
5. Po najbliższym :11 albo :41 w Actions powinien pojawić się przebieg z `workflow_dispatch`
   (`gh run list --workflow mesh-sync.yml --limit 3`). Błędy wywołań widać w Cloudflare: Workers → `sp3fck-mesh-sync-cron` → Logs.

Po wygaśnięciu tokenu wystarczy wygenerować nowy i powtórzyć krok 4.

## MeshCore

`meshcore.html` (w menu: **LoRa → MeshCore**) pokazuje moje nody MeshCore: repeater RPT_SP3FCK_FSW (`ac6db2f4…0c1e`, dawna baza Meshtastic) i SP3FCK_companion (`fa4d070f…25ad`).
Każdy ma status, typ i parametry radia, aktywność z 7 dni, sąsiadów, obserwatorów i statystyki advertów oraz pełny klucz z kodem QR kontaktu. Link „Źródło” w nagłówku noda prowadzi do analizatora, a pod statystykami jest link do [mapy MeshCore Polska](https://mapa.meshcorepolska.org).
Opis sprzętu to blok `.mesh-about` z `data-about="<klucz>"` w `meshcore.html`.

Ten sam workflow `mesh-sync.yml` uruchamia `scripts/meshcore-sync.mjs`, który zapisuje `data/meshcore.latest.js` (tylko gdy coś się zmieniło). Listę nodów ustawia `MESHCORE_NODE_KEYS` – pełne klucze publiczne (64 znaki hex).
Błąd tego kroku nie blokuje zapisu danych Meshtastic, a awaria jednego źródła – danych z drugiego.

- **[analyzer.marwoj.net](https://analyzer.marwoj.net)** ([CoreScope](https://github.com/Kpa-clawbot/CoreScope), `MESHCORE_ANALYZER`): `/api/nodes/<klucz>` oddaje 20 ostatnich advertów z odbiorami obserwatorów (SNR, RSSI, ścieżka).
  Zbieramy je przez 30 dni, po jednym odbiorze na obserwatora (najkrótszą drogą). `/analytics?days=7` daje pakiety na godzinę, ich rodzaje i obserwatorów wszystkich pakietów, a `/reach?days=7` sąsiadów.
  To prywatny serwer: trzy zapytania na node, a o nazwy przekaźników (`/api/resolve-hops`) pytamy tylko po nowym adwercie. Gdy liczy inne raporty, odpowiada 429 – wtedy zostają poprzednie dane.
  Zapasowo to samo API ma `https://mapa.routemeshcore.com`. Analizator meshcore-analyzer.eu zabrania automatom dostępu do `/api/`, więc go nie używamy.
- **map.meshcore.io** (`/api/v1/nodes/<klucz>`): parametry radia i czas ostatniego advertu na mapie. Node trafia tam z aplikacji („wyślij na mapę”), a repeater także przez obserwatorów.
  Czas to `updated_date` (zegar serwera mapy); `last_advert` bywa przesunięty o strefę czasową, więc go nie używamy.
- Nazwa i typ noda pochodzą z nowszego źródła. Po ich zmianie można poprawić wpis w `data/meshcore.latest.js` ręcznie: zostanie, dopóki nie przyjdzie nowszy advert.
- Pełny klucz nadawcy mają tylko adverty, więc odbiory, przekaźniki i drogi znamy z advertów. SNR i RSSI opisują ostatni odcinek, od ostatniego przekaźnika do obserwatora.
- Pozostałe pakiety analizator przypisuje nodowi po prefiksie klucza w ścieżce. Jeśli prefiks pasuje też do innego noda, pakiet jest „niepewny” (na wykresie aktywności jaśniejszy).
  „Ostatnio przekazał” to `last_certain_relay`, bo `last_relayed` liczy też takie niepewne pakiety. Analityka pomija część obserwatorów advertu, więc strona łączy obie listy.
- Sąsiedzi to nody, które stały na ścieżce tuż obok mojego: „słyszy ich” i „słyszą go” to liczba odbiorów w każdą stronę. Odległość liczy analizator; pozycji nie zapisujemy.
- Pierwszy przekaźnik ścieżki (`first`) to repeater, który usłyszał node bezpośrednio. Ścieżka zawiera tylko początki kluczy: 1 bajt pasuje zwykle do kilkunastu nodów, więc nazwy pokazujemy tylko przy jednoznacznym trafieniu.
  Dlatego warto ustawić na repeaterze ścieżki 2-bajtowe: `set path.hash.mode 1` (firmware 1.14+; starsze repeatery takich advertów nie przekażą).
- „Ostatnio słyszany” to `heard` z analizatora (`last_heard`): ostatni pakiet, w którym jednoznacznie rozpoznał mój node – advert albo cudzy pakiet, który repeater przekazał.
  Pod spodem jest czas ostatniego advertu. „Aktywny” znaczy, że node był słyszany w ciągu 24 h, a repeater w ciągu 50 h (domyślnie wysyła advert co 47 h).
- Pod opisem źródeł jest czas ostatniej zmiany danych i ostatniej synchronizacji. Drugi pochodzi z API GitHuba (ostatni zakończony przebieg `mesh-sync.yml`, pobierany przez `main.js`),
  bo dane zapisują się tylko po zmianie i ich data nie mówi, czy synchronizacja działa. API bez logowania pozwala na 60 zapytań na godzinę z jednego adresu IP; gdy odmówi, tego napisu po prostu nie ma.
- Kod QR kontaktu: `meshcore://contact/add?name=…&public_key=…&type=…` ([format](https://github.com/meshcore-dev/MeshCore/blob/main/docs/qr_codes.md)).
  Powstaje w przeglądarce z `data/meshcore.latest.js` (biblioteka `qrcode-generator` z jsDelivr), więc po zmianie typu noda aktualizuje się sam.
- Pozycji nodów ani linku `meshcore://` z advertu (zawiera pozycję) nie zapisujemy.
- Lokalnie: `node scripts/meshcore-sync.mjs` z ustawionym `MESHCORE_NODE_KEYS` (bez zależności, Node 22+).

## Lokalny podgląd

```powershell
python -m http.server 8090
```

i `http://localhost:8090/`.
