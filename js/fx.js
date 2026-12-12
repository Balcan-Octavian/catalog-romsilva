// Efecte vizuale „de pădure":
//  - pe calculator: copăcei și frunze care apar în urma cursorului
//  - la click / atingere (și pe telefon): o mică explozie de frunze
//  - pe pagina de start: frunze care cad în fundal
// Totul se oprește dacă utilizatorul a cerut „reduce motion" din sistem.
(function () {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // Forme desenate în SVG (brad, copac rotund, frunze în culori diferite)
  const svg = (inner, vb) => '<svg viewBox="' + (vb || '0 0 24 24') + '" width="1em" height="1em" aria-hidden="true">' + inner + '</svg>';
  const brad = svg('<path d="M12 1l7 9h-4l5 8H4l5-8H5z" fill="none" stroke="#3F5E2C" stroke-width="1.4" stroke-linejoin="round"/><path d="M12 17v6" stroke="#B5532E" stroke-width="1.4"/>');
  const copac = svg('<circle cx="12" cy="9" r="7" fill="none" stroke="#3F5E2C" stroke-width="1.4"/><path d="M12 16v7" stroke="#B5532E" stroke-width="1.4"/>');
  const frunza = (c) => svg('<path d="M4 20C4 10 10 4 21 3c0 11-6 17-15 17z" fill="' + c + '"/><path d="M4 20l10-10" stroke="rgba(0,0,0,.25)" stroke-width="1.5"/>');
  const TREES = [brad, copac, brad, frunza('#3F5E2C'), frunza('#6E8A4A')];
  const LEAVES = [frunza('#3F5E2C'), frunza('#B5532E'), frunza('#6E8A4A'), frunza('#C9824F')];
  const MAX = 30;           // câte elemente pot fi pe ecran simultan
  let alive = 0;
  let last = { x: 0, y: 0, t: 0 };

  const layer = document.createElement('div');
  layer.className = 'fx-layer';
  layer.setAttribute('aria-hidden', 'true');
  document.addEventListener('DOMContentLoaded', () => document.body.appendChild(layer));

  function spawn(x, y, char, cls, dx, dy) {
    if (alive >= MAX || (window.App && App.Motion.off())) return;
    const el = document.createElement('span');
    el.className = 'fx ' + cls;
    el.innerHTML = char;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.setProperty('--dx', dx + 'px');
    el.style.setProperty('--dy', dy + 'px');
    el.style.setProperty('--rot', (Math.random() * 120 - 60) + 'deg');
    el.style.fontSize = (14 + Math.random() * 12) + 'px';
    layer.appendChild(el);
    alive++;
    el.addEventListener('animationend', () => { el.remove(); alive--; });
  }

  // Nu desenăm peste hartă (ar încurca tragerea ei) și nici peste câmpuri de text
  function blocked(target) {
    return target.closest && target.closest('.maplibregl-canvas-container, input, select, textarea, .no-fx');
  }

  // Urma cursorului: doar pe dispozitive cu mouse
  if (matchMedia('(pointer: fine)').matches) {
    document.addEventListener('mousemove', (e) => {
      const now = performance.now();
      const dist = Math.hypot(e.clientX - last.x, e.clientY - last.y);
      if (now - last.t < 45 || dist < 28 || blocked(e.target)) return;
      last = { x: e.clientX, y: e.clientY, t: now };
      const ch = TREES[Math.floor(Math.random() * TREES.length)];
      spawn(e.clientX, e.clientY, ch, 'fx-trail', Math.random() * 30 - 15, -30 - Math.random() * 30);
    }, { passive: true });
  }

  // Explozie de frunze la click / atingere pe butoane și carduri
  document.addEventListener('pointerdown', (e) => {
    if (blocked(e.target)) return;
    if (!e.target.closest('button, .btn, .lot, a, .chip')) return;
    for (let i = 0; i < 7; i++) {
      const a = (Math.PI * 2 * i) / 7 + Math.random() * 0.5;
      const r = 40 + Math.random() * 40;
      spawn(e.clientX, e.clientY, LEAVES[i % LEAVES.length], 'fx-burst', Math.cos(a) * r, Math.sin(a) * r);
    }
  }, { passive: true });

  // Frunze care cad în fundalul secțiunii .hero (pagina de start)
  document.addEventListener('DOMContentLoaded', () => {
    const hero = document.querySelector('.hero');
    if (!hero) return;
    const box = document.createElement('div');
    box.className = 'falling';
    box.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 14; i++) {
      const s = document.createElement('span');
      s.innerHTML = LEAVES[i % LEAVES.length];
      s.style.left = Math.random() * 100 + '%';
      s.style.animationDelay = (-Math.random() * 12) + 's';
      s.style.animationDuration = (9 + Math.random() * 8) + 's';
      s.style.fontSize = (14 + Math.random() * 14) + 'px';
      box.appendChild(s);
    }
    hero.prepend(box);
  });
})();

// ---------- Micro-interacțiuni ----------
(function () {
  // Steluța de favorite: mic „pop" la apăsare (funcționează la click, atingere și tastatură)
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act=fav], [data-act=cmp], #fav-btn, #cmp-btn, #pop-fav, [data-del]');
    if (!b) return;
    b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
  });

  // Titlul paginii de start apare cuvânt cu cuvânt (text reveal)
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-reveal-words]').forEach((el) => {
      if (App.Motion.off()) return;
      const words = el.textContent.trim().split(/\s+/);
      el.setAttribute('aria-label', el.textContent.trim());
      el.innerHTML = words.map((w, i) => '<span class="word" aria-hidden="true" style="--i:' + i + '">' + w + '</span>').join(' ');
    });
  });
})();
