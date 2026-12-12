// Configurația aplicației.
// Cheia API a echipei: se trimite în header-ul X-App-Key la fiecare cerere.
// (Aplicația rulează doar în browser, deci cheia e oricum vizibilă publicului;
//  API-ul ZebraHack e read-only, deci nu e o problemă de securitate.)
window.CONFIG = {
  API_BASE: 'https://zebrahack.iqnox.tech/api/v1',
  API_KEY: 'zh4-f290a4c7cdbd43ec9851bda727365f24',

  // Stilul hărții (OpenFreeMap, gratuit, fără cheie)
  MAP_STYLE: 'https://tiles.openfreemap.org/styles/positron',
  MAP_CENTER: [25, 46],
  MAP_ZOOM: 5.3,

  // Câte partizi cerem pe o pagină din listă
  PAGE_SIZE: 50,

  // Câte partizi se pot compara simultan
  MAX_COMPARE: 3,
};
