const NS = 'http://www.w3.org/2000/svg';
const RANGE = 3; // ±3% shown on the rail

function el(name: string, attrs: Record<string, string | number>): SVGElement {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}

/** Peg gauge: the centre line is the real stock price, the dot is where the token trades. Colours come from CSS tokens. */
export function gauge(gapPct: number): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'gauge';
  const clamped = Math.max(-RANGE, Math.min(RANGE, gapPct));
  const pct = (v: number) => ((v + RANGE) / (2 * RANGE)) * 100;
  const abs = Math.abs(gapPct);
  const level = abs < 0.5 ? 'fair' : abs < 2 ? 'slight' : 'far';

  const svg = el('svg', {
    viewBox: '0 0 100 18',
    preserveAspectRatio: 'none',
    role: 'img',
    'aria-label': `Token is ${abs.toFixed(2)}% ${gapPct >= 0 ? 'above' : 'below'} the real stock price`,
  });
  svg.appendChild(el('rect', { class: 'g-track', x: 0, y: 7, width: 100, height: 4, rx: 2 }));
  svg.appendChild(
    el('rect', { class: 'g-warn', x: pct(-2), y: 7, width: pct(2) - pct(-2), height: 4 }),
  );
  svg.appendChild(
    el('rect', { class: 'g-ok', x: pct(-0.5), y: 7, width: pct(0.5) - pct(-0.5), height: 4 }),
  );
  svg.appendChild(el('line', { class: 'g-mid', x1: 50, x2: 50, y1: 2, y2: 16 }));
  // Position through the CSSOM (not a style attribute) so the page can run a CSP without 'unsafe-inline'.
  const marker = el('g', { class: 'marker' }) as SVGGElement;
  marker.style.transform = 'translateX(50px)';
  marker.appendChild(el('circle', { class: `g-dot ${level}`, cx: 0, cy: 9, r: 3.2 }));
  svg.appendChild(marker);
  wrap.appendChild(svg);
  requestAnimationFrame(() =>
    requestAnimationFrame(() => (marker.style.transform = `translateX(${pct(clamped)}px)`)),
  );

  const cap = document.createElement('div');
  cap.className = 'cap';
  for (const t of [`-${RANGE}%`, 'real stock price', `+${RANGE}%`]) {
    const s = document.createElement('span');
    s.textContent = t;
    cap.appendChild(s);
  }
  wrap.appendChild(cap);
  return wrap;
}
