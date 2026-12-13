// paper-kit site: norm filter, page preview over the index rows, copy buttons, current section in the header.
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// filter: rows and sample sections carry data-n
for (const b of $$('.filter button')) b.addEventListener('click', () => {
  const f = b.dataset.f;
  $$('.filter button').forEach(x => x.setAttribute('aria-pressed', x === b));
  $$('[data-n]').forEach(el => {
    (el.closest('li') || el).hidden = f !== 'all' && el.dataset.n !== f;
  });
});

// the page preview that follows the pointer
const peek = document.querySelector('.peek');
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
for (const r of $$('[data-peek]')) {
  new Image().src = r.dataset.peek;
  if (!fine) continue;
  r.addEventListener('pointerenter', () => { peek.src = r.dataset.peek; peek.classList.add('on'); });
  r.addEventListener('pointerleave', () => peek.classList.toggle('on', false));
  r.addEventListener('pointermove', e => {
    const w = peek.offsetWidth, h = peek.offsetHeight || w * 1.3;
    const x = Math.min(e.clientX + 24, innerWidth - w - 12);
    const y = Math.max(12, Math.min(e.clientY - h / 2, innerHeight - h - 12));
    peek.style.left = x + 'px'; peek.style.top = y + 'px';
  });
}

// copy a command
for (const b of $$('.copy')) b.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(b.previousElementSibling.textContent); b.textContent = 'Copied'; }
  catch { b.textContent = 'Select and copy'; }
  setTimeout(() => (b.textContent = 'Copy'), 1400);
});

// underline the section in view
const links = new Map($$('.top a[href^="#"]').filter(a => a.hash.length > 1).map(a => [a.hash.slice(1), a]));
const seen = new IntersectionObserver(es => {
  for (const e of es) if (e.isIntersecting) {
    links.forEach(a => a.removeAttribute('aria-current'));
    links.get(e.target.id)?.setAttribute('aria-current', 'true');
  }
}, { rootMargin: '-45% 0px -50% 0px' });
links.forEach((a, id) => { const el = document.getElementById(id); if (el) seen.observe(el); });

// colour variations: cycle Paper -> Ink -> Cream -> Blue -> Orange -> Green, remembered between visits
const COLORS = ['paper', 'ink', 'cream', 'blue', 'orange', 'green'];
const sw = document.querySelector('.swatch');
const show = c => {
  if (c === 'paper') delete document.documentElement.dataset.color; else document.documentElement.dataset.color = c;
  sw.querySelector('span').textContent = c[0].toUpperCase() + c.slice(1);
};
show(document.documentElement.dataset.color || 'paper');
sw.addEventListener('click', () => {
  const now = document.documentElement.dataset.color || 'paper';
  const next = COLORS[(COLORS.indexOf(now) + 1) % COLORS.length];
  show(next);
  try { localStorage.setItem('pk-color', next); } catch {}
});
