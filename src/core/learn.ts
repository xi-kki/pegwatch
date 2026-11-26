import { GLOSSARY } from './glossary';

/** Plain-language lessons. Simple words on purpose. Facts checked against Robinhood docs, Nov 2026. */
export interface Topic {
  title: string;
  lines: string[];
  steps?: string[];
  facts?: Array<[string, string]>;
}

export const TOPICS: Record<string, Topic> = {
  robinhood: {
    title: 'What is Robinhood and Robinhood Chain?',
    lines: [
      'Robinhood is a US app where people buy stocks and crypto. In 2026 it also launched its own blockchain, called Robinhood Chain.',
      'A blockchain is a shared record book. Robinhood Chain sits on top of Ethereum and is built to hold real-world things, like shares of companies, as digital tokens.',
      'Anyone can use it and build on it. Robinhood runs the chain but does not check every token on it. Many tokens there are jokes or scams.',
    ],
    facts: [
      ['Chain name', 'Robinhood Chain'],
      ['Chain ID', '4663'],
      ['Pays fees in', 'ETH'],
      ['Launched', 'July 1, 2026'],
    ],
  },
  'stock-token': {
    title: 'What is a Stock Token?',
    lines: [
      'A Stock Token is a digital coin that follows the price of a real stock, like NVIDIA or Tesla. If the stock goes up 2%, the token should go up about 2%.',
      'It is not shares. You do not own part of the company, you get no vote, and you have no claim on the company. It is a debt note from Robinhood Assets (Jersey) Limited that copies the stock price.',
      'It is not offered to people in the US, Canada, the UK or Switzerland. Rules differ by country, so check yours before you buy.',
      'Dividends and stock splits do not send you new tokens. They change a hidden number called the multiplier, so the same tokens stand for more or fewer shares.',
    ],
  },
  'how-to-buy': {
    title: 'How to buy a Stock Token',
    lines: [
      'This is a guide, not advice. Only do this if Stock Tokens are allowed where you live. Start with a small amount.',
    ],
    steps: [
      'Get a wallet: Robinhood Wallet, MetaMask or Rabby. Keep your secret phrase offline and never share it.',
      'Add the network: Robinhood Chain, Chain ID 4663, RPC https://rpc.mainnet.chain.robinhood.com, coin ETH, explorer robinhoodchain.blockscout.com. Robinhood Wallet already has it.',
      'Put money on the chain: you need USDG (a dollar coin) or ETH on Robinhood Chain, plus a little ETH for fees. Money on Base, Arbitrum or Ethereum can be bridged over. Bridging costs a small fee.',
      'Find the real token: paste the address into Pegwatch first. Anyone can copy a ticker like NVDA, so only trust an address on the official list.',
      'Swap on Uniswap or in Robinhood Wallet: pay with USDG, receive the token. Pools against USDG are usually the deepest.',
      'Check the price before you confirm: if Pegwatch says the gap is small, fair. Buy when the US stock market is open for the tightest prices.',
      'To sell: swap the token back to USDG, then bridge out if you want. Stock Tokens cannot be bridged directly.',
    ],
  },
  'fair-price': {
    title: 'What is a fair price?',
    lines: [
      'A fair price means the token costs about the same as the real stock. The real stock price is the "peg". The gap is how far the token is from it.',
      'Under 0.5% is normal. Between 0.5% and 2% you are paying extra. Over 2% is a warning sign.',
      'Why gaps happen: the US stock market is closed on nights and weekends, so the real price is frozen while the token keeps trading. Gaps are more common when the market is closed.',
      'Pools can be thin. A small pool has few coins in it, so one buy moves the price. The token price can drift away from the stock.',
      'Only a few approved firms can create new tokens, so ordinary traders cannot quickly bring a high price back down.',
      'Costs add up: each swap pays a small pool fee, plus any gap and price impact.',
      'Tips: trade when the US market is open, use small amounts, and look at the gap before every trade.',
    ],
    facts: [
      ['Fair', 'under 0.5% gap'],
      ['A little off', '0.5% to 2%'],
      ['Warning', 'over 2%'],
      ['Our rule', 'Pegwatch bands, not Robinhood'],
    ],
  },
  'big-trades': {
    title: 'Can I trade big sizes?',
    lines: [
      'A pool holds a limited amount of money. A big trade uses up part of it and moves the price against you.',
      'Where it can, Pegwatch gets a live quote from one Uniswap v3 pool. Otherwise it shows a rough estimate and says so.',
      'For big sizes, split the order into smaller swaps over time, or look for a deeper venue. No figure is a promise, because prices and pools change.',
    ],
  },
  labels: {
    title: 'What do the labels mean?',
    lines: [
      'Price labels compare the token’s price with a reference price. Trade-size labels show how much your own trade would move the price.',
      '"Unclear" or "unavailable" means Pegwatch cannot tell. It never means the price is fine.',
    ],
    facts: GLOSSARY.map((e): [string, string] => [e.label, `${e.meaning} ${e.action}`]),
  },
  risks: {
    title: 'What can go wrong?',
    lines: [
      'Fake tokens: copycats use real tickers. Always check the contract address against the official list.',
      'Not shares: if Robinhood Assets (Jersey) Limited has a problem, a Stock Token holder is an ordinary creditor.',
      'Price gaps: closed markets and thin pools can make you overpay or sell too low.',
      'Rules: laws and taxes for these tokens are still unclear in many countries.',
      'Scams: fake apps, fake support numbers and "claim" links. Robinhood has no phone support for chain problems.',
      'Pegwatch is a free tool, not advice. Prices can be late or wrong.',
    ],
  },
};

/** Shown when the page first opens. */
export const WELCOME: Topic = {
  title: 'Welcome. Here is the 30-second version.',
  lines: [
    'Robinhood Chain is a blockchain made by Robinhood, the US investing app. It is where "Stock Tokens" live: digital coins that follow the price of real stocks like NVIDIA or Tesla.',
    'A Stock Token is not a share. You own no part of the company. It is a note from Robinhood that copies the stock price, and its price can drift away from the real one.',
    'Anyone can make a token on this chain, so fakes with real tickers exist. Pegwatch checks if a token is the real one, if its price is fair, and how big a trade the pool can take.',
    'Tap a card below, or type a ticker like NVDA.',
  ],
};

const RULES: Array<[string, RegExp]> = [
  [
    'labels',
    /\blabels?\b|what (does|do).*(unclear|unavailable|paused|overpriced|underpriced|little off|split it|chainlink|at least).*mean/i,
  ],
  ['big-trades', /\b(big|large|huge)\b.*\b(trade|size|order)s?\b|slippage|price impact/i],
  ['how-to-buy', /\bhow\b.*\b(buy|purchase|get|invest)\b|\bbuy(ing)?\b.*\bstock tokens?\b/i],
  ['fair-price', /fair( price)?|premium|discount|weekend|why.*(price|gap|differ)|peg\b|the gap/i],
  ['risks', /\brisk|safe\b|scam|danger|what can go wrong|trust/i],
  [
    'stock-token',
    /stock tokens?|tokeni[sz]ed (stock|share)|what('?s| is) (a )?(token|share)|multiplier|dividend|split/i,
  ],
  ['robinhood', /robinhood|blockchain|what is (the )?chain|layer ?2/i],
];

export function matchTopic(text: string): string | null {
  for (const [id, re] of RULES) if (re.test(text)) return id;
  return null;
}
