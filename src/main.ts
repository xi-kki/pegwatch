import './style.css';
import { answer, type Answer, type Deps } from './core/answer';
import {
  getAssets,
  getCorpActions,
  getDex,
  getLighter,
  getPool,
  getQuote,
  getSecurity,
  getSource,
  type Asset,
} from './core/api';
import type { ChainDeps } from './core/chain-types';
import type { CorpAction } from './core/depth';
import { explain } from './core/glossary';
import { TOPICS } from './core/learn';
import { parseQuery } from './core/query';
import { startHero } from './hero/scene';
import { gauge } from './ui/gauge';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- theme (dark by default, light on request) ----------
const root = document.documentElement;
const themeBtn = $<HTMLButtonElement>('theme');
let light = localStorage.getItem('pw-theme') === 'light';
const paintTheme = () => {
  root.dataset.theme = light ? 'light' : 'dark';
  themeBtn.textContent = light ? 'Dark' : 'Light';
  themeBtn.setAttribute('aria-label', light ? 'Switch to dark mode' : 'Switch to light mode');
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', light ? '#f3f1ea' : '#0f110d');
};
paintTheme();

const hero = startHero(
  {
    hero: $('hero'),
    page: $('page'),
    stage: $('stage'),
    loader: $('loader'),
    ring: document.getElementById('ring') as unknown as SVGElement,
    count: $('count'),
    label: $('label'),
  },
  light,
);
themeBtn.addEventListener('click', () => {
  light = !light;
  localStorage.setItem('pw-theme', light ? 'light' : 'dark');
  paintTheme();
  hero.setTheme(light);
});

// ---------- small DOM helpers ----------
function facts(list: Array<[string, string]>): HTMLElement {
  const dl = document.createElement('dl');
  dl.className = 'facts';
  for (const [k, v] of list) {
    const box = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = v;
    box.append(dt, dd);
    dl.appendChild(box);
  }
  return dl;
}
function steps(list: string[]): HTMLElement {
  const ol = document.createElement('ol');
  ol.className = 'steps';
  for (const s of list) {
    const li = document.createElement('li');
    li.textContent = s;
    ol.appendChild(li);
  }
  return ol;
}

// ---------- answers ----------
let assets: Asset[] = [];
let corp: CorpAction[] = [];
// Loaded on demand so the first paint does not wait for the chain library.
let chain: Promise<ChainDeps | undefined> | null = null;
const loadChain = () =>
  (chain ??= import('./chain/reads')
    .then((m) => m.chainDeps(undefined, '/cl/feeds'))
    .catch(() => {
      chain = null;
      return undefined;
    }));
const loadAssets = () => getAssets().then((a) => (assets = a));
const ready = Promise.all([loadAssets(), getCorpActions().then((c) => (corp = c))]);
const result = $('result');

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
    head.appendChild(img);
  }
  const h = document.createElement('h3');
  h.textContent = a.title;
  head.appendChild(h);
  host.appendChild(head);
  // Closed until asked for, so it never crowds the answer.
  const meaning = explain(a.title);
  if (meaning) {
    const box = document.createElement('details');
    box.className = 'meaning';
    const s = document.createElement('summary');
    s.textContent = 'What does this mean?';
    const what = document.createElement('p');
    what.textContent = meaning.meaning;
    const todo = document.createElement('p');
    todo.textContent = `What to do: ${meaning.action}`;
    const all = document.createElement('button');
    all.type = 'button';
    all.className = 'chip';
    all.textContent = 'See all labels';
    all.addEventListener('click', () => openLesson('labels'));
    box.append(s, what, todo, all);
    host.appendChild(box);
  }
  if (typeof a.gapPct === 'number') {
    host.appendChild(gauge(a.gapPct));
  }
  for (const line of a.lines) {
    const p = document.createElement('p');
    p.textContent = line;
    host.appendChild(p);
  }
  if (a.steps?.length) {
    host.appendChild(steps(a.steps));
  }
  if (a.facts.length) {
    const list = facts(a.facts);
    list.classList.toggle('wide', Boolean(a.wide));
    host.appendChild(list);
  }
}

// ---------- lessons: closable popup and accordion ----------
const dialog = $<HTMLDialogElement>('lesson');
let opener: HTMLElement | null = null;
function lessonBody(id: string): HTMLElement | null {
  const t = TOPICS[id];
  if (!t) {
    return null;
  }
  const wrap = document.createElement('div');
  for (const line of t.lines) {
    const p = document.createElement('p');
    p.textContent = line;
    wrap.appendChild(p);
  }
  if (t.steps) {
    wrap.appendChild(steps(t.steps));
  }
  if (t.facts?.length) {
    const list = facts(t.facts);
    list.classList.toggle('wide', id === 'labels');
    wrap.appendChild(list);
  }
  return wrap;
}
function openLesson(id: string) {
  const t = TOPICS[id];
  const body = lessonBody(id);
  if (!t || !body) {
    return;
  }
  opener = document.activeElement as HTMLElement | null;
  $('lesson-title').textContent = t.title;
  $('lesson-content').replaceChildren(body);
  if (!dialog.open) {
    dialog.showModal();
  }
}
$('lesson-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) {
    dialog.close();
  }
});
dialog.addEventListener('close', () => opener?.focus?.());

const acc = $('acc');
for (const id of [
  'labels',
  'robinhood',
  'stock-token',
  'fair-price',
  'big-trades',
  'how-to-buy',
  'risks',
]) {
  const t = TOPICS[id];
  const body = lessonBody(id);
  if (!t || !body) {
    continue;
  }
  const d = document.createElement('details');
  d.setAttribute('name', 'faq');
  const s = document.createElement('summary');
  s.textContent = t.title;
  const b = document.createElement('div');
  b.className = 'body';
  b.appendChild(body);
  d.append(s, b);
  acc.appendChild(d);
}

// ---------- one search for checks and questions ----------
async function ask(text: string, from: 'hero' | 'faq') {
  const q = text.trim();
  if (!q) {
    return;
  }
  await ready.catch(() => undefined);
  // A failed first load is retried on the next question.
  if (!assets.length) {
    await loadAssets().catch(() => undefined);
  }
  const intent = parseQuery(q, new Set(assets.map((a) => a.tokenSymbol)));
  if (intent.kind === 'topic' || intent.kind === 'help') {
    openLesson(intent.kind === 'topic' ? intent.topic : 'robinhood');
    return;
  }
  result.replaceChildren();
  const out = document.createElement('div');
  out.className = 'card';
  out.innerHTML =
    '<div class="skel" role="status" aria-label="Checking"><i></i><i></i><i></i></div>';
  result.appendChild(out);
  if (from === 'hero') {
    $('answers').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }
  try {
    const deps: Deps = {
      assets,
      getQuote,
      getPool,
      getDex,
      getSecurity,
      getSource,
      getLighter,
      corp,
      chain: await loadChain(),
      chainRequired: true,
      now: () => new Date(),
    };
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
  }
}

$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const i = $<HTMLInputElement>('q');
  const v = i.value;
  i.value = '';
  i.blur();
  void ask(v, 'hero');
});
$('ask').addEventListener('submit', (e) => {
  e.preventDefault();
  const i = $<HTMLInputElement>('aq');
  const v = i.value;
  i.value = '';
  void ask(v, 'faq');
});

const chips = $('chips');
for (const text of ['NVDA', 'Buy $50,000 of NVDA', 'I hold 10 TSLA', 'What is a Stock Token?']) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip';
  b.textContent = text;
  b.addEventListener('click', () => void ask(text, 'hero'));
  chips.appendChild(b);
}

// ---------- token strip: Robinhood's own list, sliding ----------
void ready
  .catch(() => undefined)
  .then(() => {
    const strip = $('strip');
    const list = assets.filter((a) => a.logoUrl && a.status === 'ASSET_STATUS_ACTIVE').slice(0, 48);
    if (!list.length) {
      strip.parentElement?.setAttribute('hidden', '');
      return;
    }
    for (let copy = 0; copy < 2; copy++) {
      for (const a of list) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tok';
        if (copy === 1) {
          b.tabIndex = -1;
          b.setAttribute('aria-hidden', 'true');
        }
        const img = document.createElement('img');
        img.src = a.logoUrl!;
        img.alt = '';
        img.width = 22;
        img.height = 22;
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        const s = document.createElement('span');
        s.textContent = a.tokenSymbol;
        b.append(img, s);
        b.addEventListener('click', () => void ask(a.tokenSymbol, 'hero'));
        strip.appendChild(b);
      }
    }
  });
