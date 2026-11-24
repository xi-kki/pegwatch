const RANGE = 3; // ±3% shown on the rail

function span(className: string, text?: string): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = className;
  if (text) {
    s.textContent = text;
  }
  return s;
}

/**
 * Peg gauge in plain HTML/CSS so the dot stays round at any width.
 * The centre line is the real stock price, the dot is where the token trades. Colours come from CSS tokens.
 */
export function gauge(gapPct: number): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'gauge';
  const clamped = Math.max(-RANGE, Math.min(RANGE, gapPct));
  const pct = (v: number) => ((v + RANGE) / (2 * RANGE)) * 100;
  const abs = Math.abs(gapPct);
  const level = abs < 0.5 ? 'fair' : abs < 2 ? 'slight' : 'far';

  const track = span('g-track');
  track.setAttribute('role', 'img');
  track.setAttribute(
    'aria-label',
    `Token is ${abs.toFixed(2)}% ${gapPct >= 0 ? 'above' : 'below'} the real stock price`,
  );

  const warn = span('g-band g-warn');
  warn.style.left = `${pct(-2)}%`;
  warn.style.width = `${pct(2) - pct(-2)}%`;
  const ok = span('g-band g-ok');
  ok.style.left = `${pct(-0.5)}%`;
  ok.style.width = `${pct(0.5) - pct(-0.5)}%`;
  const dot = span(`g-dot ${level}`);
  dot.style.left = `${pct(clamped)}%`;
  track.append(warn, ok, span('g-mid'), dot);

  const cap = document.createElement('div');
  cap.className = 'cap';
  cap.append(span('', `-${RANGE}%`), span('', 'real stock price'), span('', `+${RANGE}%`));

  wrap.append(track, cap);
  return wrap;
}
