// Strat de acces la API-ul ZebraHack.
// - adaugă cheia în header
// - păstrează răspunsurile în cache (datele nu se schimbă în timpul evenimentului)
// - reîncearcă automat la 429 (prea multe cereri)
// - transformă erorile API ({ eroare: { cod, mesaj } }) în mesaje clare
(function () {
  const memCache = new Map();

  class ApiError extends Error {
    constructor(message, status, code) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }

  // Construiește query string-ul, sărind peste valorile goale
  function qs(params) {
    const p = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v === undefined || v === null || v === '') return;
      p.set(k, v);
    });
    const s = p.toString();
    return s ? '?' + s : '';
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function get(path, params, { persist = false } = {}) {
    const url = CONFIG.API_BASE + path + qs(params);
    if (memCache.has(url)) return memCache.get(url);

    // Pentru date mici care se folosesc pe mai multe pagini (fațete, statistici)
    // folosim și sessionStorage, ca navigarea între pagini să fie instantanee.
    if (persist) {
      try {
        const saved = sessionStorage.getItem('api:' + url);
        if (saved) {
          const data = JSON.parse(saved);
          memCache.set(url, Promise.resolve(data));
          return data;
        }
      } catch (e) { /* ignorăm */ }
    }

    const promise = (async () => {
      for (let attempt = 0; attempt < 4; attempt++) {
        let res;
        try {
          res = await fetch(url, { headers: { 'X-App-Key': CONFIG.API_KEY } });
        } catch (e) {
          throw new ApiError('Nu ne putem conecta la server. Verifică conexiunea la internet.', 0, 'retea');
        }
        if (res.status === 429) { await sleep(500 * (attempt + 1)); continue; }
        let body = null;
        try { body = await res.json(); } catch (e) { /* răspuns fără JSON */ }
        if (!res.ok) {
          if (res.status === 401) throw new ApiError('Cheia API lipsește sau nu e validă (vezi js/config.js).', 401, 'cheie');
          if (res.status === 404) throw new ApiError('Partida nu a fost găsită.', 404, 'negasit');
          const msg = body && body.eroare ? body.eroare.mesaj : 'Eroare de server (' + res.status + ')';
          throw new ApiError(msg, res.status, body && body.eroare && body.eroare.cod);
        }
        if (persist) {
          try { sessionStorage.setItem('api:' + url, JSON.stringify(body)); } catch (e) { /* plin */ }
        }
        return body;
      }
      throw new ApiError('Serverul e ocupat. Încearcă din nou în câteva secunde.', 429, 'limita');
    })();

    memCache.set(url, promise);
    promise.catch(() => memCache.delete(url)); // nu păstrăm erorile în cache
    return promise;
  }

  window.API = {
    ApiError,
    qs,
    // Lista de partizi (paginată cu cursor)
    partizi: (filtre) => get('/partizi', filtre),
    // Aceleași filtre, ca GeoJSON pentru hartă
    geo: (filtre) => get('/partizi/geo', filtre),
    // Valorile posibile pentru filtre, cu numărul de partizi
    fatete: () => get('/partizi/fatete', null, { persist: true }),
    // Fișa unei partizi
    partida: (id) => get('/partizi/' + encodeURIComponent(id)),
    // Statistici grupate (directie, ocol, judet, specie, tip_vanzare...)
    statistici: (grupare, filtre) => get('/partizi/statistici', Object.assign({ grupare }, filtre), { persist: true }),
    // Volumul disponibil Romsilva pe direcție silvică
    disponibil: () => get('/romsilva/disponibil', null, { persist: true }),
  };
})();
