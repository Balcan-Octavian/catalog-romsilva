# Lemn de vânzare · Catalogul Romsilva 2026

ZebraHack 4.0 · Tema E. Aplicație web pentru cumpărătorii de lemn: găsesc, compară și urmăresc partizile scoase la vânzare de Romsilva în 2026.

**Demo:** https://balcan-octavian.github.io/catalog-romsilva/

## Ce face
- **Caută** (`catalog.html`): filtre după direcție, ocol, specie, mod de vânzare, volum, preț/m³, zonă protejată, servitute. Rezultatele apar simultan pe hartă (cu clustere) și în listă. Filtrele sunt în URL, deci un link cu căutarea se poate trimite. Opțiune „doar zona vizibilă pe hartă" și „lângă mine" (geolocație + distanță).
- **Fișa partizii** (`partida.html?id=…`): volum, preț, valoare estimată, preț față de media direcției și a speciei, specii (sau „specie necunoscută"), zone protejate și restricții, documente, hartă cu punctul și platforma, buton de navigație.
- **Favorite + comparație** (`favorite.html`): salvate în `localStorage`, note personale, comparație 2–3 partizi cu cea mai bună valoare evidențiată, rezumat „pe scurt", export CSV.
- **Pe direcții** (`directii.html`): volum, preț mediu și cât din volumul disponibil a ajuns în catalog, pe fiecare direcție silvică; hartă cu bule, grafic, tabel sortabil, prețuri pe specii.

## Structură
```
index.html        pagina de start (problema, sursa datelor, cifre-cheie)
catalog.html      căutare: hartă + listă
partida.html      fișa unei partizi
favorite.html     favorite și comparație
directii.html     privire de ansamblu pe direcții
css/style.css     tot stilul (mobil întâi: sub 760px navigația e jos)
js/config.js      URL-ul API, cheia, stilul hărții
js/api.js         apelurile la API (cache, reîncercare la 429, mesaje de eroare)
js/common.js      formatare, favorite/comparație (localStorage), navigație, stări
js/catalog.js     logica paginii de căutare
js/partida.js     logica fișei
js/favorite.js    logica favoritelor și comparației
js/directii.js    logica paginii pe direcții
```

## Tehnologii
HTML, CSS și JavaScript simplu, fără build. Librării din CDN: MapLibre GL JS (hartă, clustering), Chart.js (grafic). Harta de fundal: OpenFreeMap.

## Date
API-ul ZebraHack 4.0 (`/partizi`, `/partizi/geo`, `/partizi/fatete`, `/partizi/{id}`, `/partizi/statistici`, `/romsilva/disponibil`): catalogul Romsilva 2026 și volumul disponibil pe direcții (MMAP).

## Rulare locală
Orice server static, de ex. `python3 -m http.server` în folderul proiectului, apoi http://localhost:8000.
