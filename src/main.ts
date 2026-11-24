import './style.css';
import { answer, type Answer, type Deps } from './core/answer';
import { getAssets, getPool, getQuote, type Asset } from './core/api';
import { WELCOME } from './core/learn';
import { parseQuery } from './core/query';
import { gauge } from './ui/gauge';

const log = document.getElementById('log') as HTMLOListElement;
const form = document.getElementById('form') as HTMLFormElement;
const input = document.getElementById('q') as HTMLInputElement;
const chips = document.getElementById('chips') as HTMLDivElement;
const submit = form.querySelector('button') as HTMLButtonElement;

let assets: Asset[] = [];
const ready = getAssets().then((a) => (assets = a));

function li(cls: string): HTMLLIElement {
  const n = document.createElement('li');
  n.className = cls;
  log.appendChild(n);
  return n;
}

function renderCard(host: HTMLElement, a: Answer) {
  host.className = 'card';
  host.dataset.level = a.level;
  host.replaceChildren();
  const head = document.createElement('div');
  head.className = 'card-head';
  if (a.logo) {
    const img = document.createElement('img');
    img.src = a.logo;
    img.alt = '';
    img.width = 40;
    img.height = 40;
    img.referrerPolicy = 'no-referrer';
    img.loading = 'lazy';
    head.appendChild(img);
  }
  const h = document.createElement('h2');
  h.textContent = a.title;
  head.appendChild(h);
  host.appendChild(head);
  if (typeof a.gapPct === 'number') host.appendChild(gauge(a.gapPct));
  for (const line of a.lines) {
    const p = document.createElement('p');
    p.textContent = line;
    host.appendChild(p);
  }
  if (a.steps?.length) {
    const ol = document.createElement('ol');
    ol.className = 'steps';
    for (const s of a.steps) {
      const item = document.createElement('li');
      item.textContent = s;
      ol.appendChild(item);
    }
    host.appendChild(ol);
  }
  if (a.facts.length) {
    const dl = document.createElement('dl');
    dl.className = 'facts';
    for (const [k, v] of a.facts) {
      const box = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      box.append(dt, dd);
      dl.appendChild(box);
    }
    host.appendChild(dl);
  }
}

async function ask(text: string) {
  const q = text.trim();
  if (!q) return;
  submit.disabled = true;
  const u = li('msg-user');
  u.textContent = q;
  const out = li('card');
  out.innerHTML =
    '<div class="skel" role="status" aria-label="Checking"><i></i><i></i><i></i></div>';
  out.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  try {
    await ready;
    const deps: Deps = { assets, getQuote, getPool, now: () => new Date() };
    const intent = parseQuery(q, new Set(assets.map((a) => a.tokenSymbol)));
    renderCard(out, await answer(intent, deps));
  } catch {
    renderCard(out, {
      title: 'Could not check right now',
      level: 'info',
      lines: [
        'The price service did not answer. Wait a moment and try again. Nothing was traded or changed.',
      ],
      facts: [],
    });
  } finally {
    submit.disabled = false;
    out.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const v = input.value;
  input.value = '';
  void ask(v);
});

for (const text of [
  'Is NVDA fairly priced?',
  'Buy $50,000 of NVDA',
  'I hold 10 TSLA',
  'What is Robinhood?',
  'What is a Stock Token?',
  'What is a fair price?',
  'How do I buy?',
  'What can go wrong?',
]) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip';
  b.textContent = text;
  b.addEventListener('click', () => void ask(text));
  chips.appendChild(b);
}

renderCard(li('card'), { title: WELCOME.title, level: 'info', lines: WELCOME.lines, facts: [] });

document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-q]');
  if (!el?.dataset.q) return;
  document.getElementById('log')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  void ask(el.dataset.q);
});

void ready.catch(() => {
  renderCard(li('card'), {
    title: 'Price list unavailable',
    level: 'info',
    lines: ['Could not load Robinhood’s official token list. Refresh to retry.'],
    facts: [],
  });
});
