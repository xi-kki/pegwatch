/** Every answer Pegwatch can give, and the words on its cards, in everyday language. */
export type Group =
  'Price' | 'Trade size' | 'Is it real?' | 'Wallet' | 'Other' | 'Words on the card';

export interface Entry {
  group: Group;
  label: string;
  meaning: string;
  action: string;
  /** Matches a card title once any "NVDA: " prefix is removed. Absent for card words. */
  match?: RegExp;
}

const e = (
  group: Group,
  label: string,
  meaning: string,
  action: string,
  match?: RegExp,
): Entry => ({ group, label, meaning, action, match });

export const GLOSSARY: Entry[] = [
  e(
    'Price',
    'Fair price',
    'The token costs within 0.5% of Robinhood’s price for it. This is only about price, not about whether buying is a good idea.',
    'Still check your trade size before you swap.',
    /^Fair price$/,
  ),
  e(
    'Price',
    'A little off',
    'The price is noticeably away from the comparison price, by 0.5% up to 2%. If the card says "at least", the real gap may be bigger.',
    'Look at which way it is off. Above costs a buyer more; below pays a seller less.',
    /^A little off$/,
  ),
  e(
    'Price',
    'Overpriced',
    'The token costs 2% or more above the real price. If the card says "at least", it is that far above even Robinhood’s highest quote.',
    'Think about waiting. Check again before you buy.',
    /^Overpriced$/,
  ),
  e(
    'Price',
    'Underpriced, check why',
    'The token costs 2% or more below the real price. Cheap is not always a bargain: the pool may be small or a price may be old.',
    'Find out why before you buy. Selling here would get you less.',
    /^Underpriced(, check why)?$/,
  ),
  e(
    'Price',
    'Warnings "vs Chainlink"',
    'Robinhood’s quote is too wide to judge, but a Chainlink price from the last hour differs from the token price by 0.5% or more. It is a second opinion, not proof.',
    'Treat it as a warning and check again before you trade.',
    /^(A little off|Overpriced|Underpriced) vs Chainlink$/,
  ),
  e(
    'Price',
    'Reference price unclear',
    'Robinhood’s buy and sell quotes are too far apart to know the real price. Pegwatch cannot tell: the token could still be overpriced or underpriced. This does not mean the price is fine.',
    'Read the possible gap on the card. Wait for closer quotes if you can.',
    /^Reference price unclear$/,
  ),
  e(
    'Price',
    'Pool price unavailable',
    'Pegwatch could not get a price for the token from a pool. The price service may be busy, or there may be no active pool.',
    'Try again soon. Do not assume the price is fine.',
    /^Pool price unavailable$/,
  ),
  e(
    'Price',
    'No reference price',
    'Pegwatch could not get Robinhood’s price, so it has nothing to compare with.',
    'Try again soon.',
    /^No reference price$/,
  ),
  e(
    'Price',
    'Trading is paused',
    'Robinhood reports a trading halt for this stock.',
    'Wait until trading resumes before relying on any price.',
    /^Trading is paused$/,
  ),
  e(
    'Price',
    'Price feed is paused',
    'The token has paused its price feed, usually while a dividend, split or similar event is processed.',
    'Wait. Do not rely on any price for now.',
    /^Price feed is paused$/,
  ),
  e(
    'Price',
    'Pool too thin to judge',
    'The pool is very small, so its price can move a lot on one small trade. Pegwatch will not call it fair.',
    'Be very careful. A small trade may get a much worse price.',
    /^Pool too thin to judge$/,
  ),
  e(
    'Price',
    'Price sources disagree',
    'Two sources show prices that differ by more than the allowed amount, so Pegwatch cannot tell which is right.',
    'Check again later before you trade.',
    /^Price sources disagree$/,
  ),
  e(
    'Price',
    'Pause check failed',
    'Pegwatch could not read from the blockchain whether the price feed is paused, so it will not call the price fair.',
    'Try again soon. Do not assume the price is fine.',
    /^Pause check failed$/,
  ),
  e(
    'Price',
    'Check failed',
    'Pegwatch’s own result did not pass its self-check, so it is hidden.',
    'Do not read anything into it. Try again.',
    /^Check failed$/,
  ),

  e(
    'Trade size',
    'Fine for this pool',
    'Your own trade should move the price by less than 0.5%. The pool fee and any price gap are extra.',
    'Check the price verdict too, and the price in your wallet before you confirm.',
    /^Fine for this pool$/,
  ),
  e(
    'Trade size',
    'Split it up',
    'Your trade would move the price by 0.5% up to 2%.',
    'Consider smaller swaps spread over time. Splitting does not promise a better price.',
    /^Split it up$/,
  ),
  e(
    'Trade size',
    'Too big for one swap',
    'Your trade would move the price by 2% or more, so you would get a clearly worse average price.',
    'Consider a smaller size or smaller swaps spread over time.',
    /^Too big for one swap$/,
  ),
  e(
    'Trade size',
    'No liquidity data',
    'Pegwatch could not see how much the pool can take.',
    'Do not assume a large trade will go through at a good price.',
    /^No liquidity data$/,
  ),
  e(
    'Trade size',
    'No price to size this trade',
    'Without a price, Pegwatch cannot turn your token amount into a trade size.',
    'Try again soon, or enter the amount in dollars.',
    /^no price to size this trade$/,
  ),

  e(
    'Is it real?',
    'Real',
    'The address is on Robinhood’s official Stock Token list. It does not mean the price is fair, and the token is still not a share.',
    'Check the price before you trade.',
    /^Real$/,
  ),
  e(
    'Is it real?',
    'Fake: lookalike ticker',
    'The address uses the ticker of an official Stock Token but is not the official address.',
    'Do not treat it as the real stock. Compare addresses carefully.',
    /^lookalike ticker$|^Fake: lookalike ticker$/,
  ),
  e(
    'Is it real?',
    'Not an official Stock Token',
    'The address is not on the official list. By itself this does not prove a scam.',
    'Do not treat it as a Robinhood Stock Token.',
    /^Not an official Stock Token$/,
  ),
  e(
    'Is it real?',
    'Not on the official list',
    'The ticker or address is not on the official list. If the card says it could not check further, Pegwatch does not know what the address is.',
    'Check the spelling or address, or try again soon.',
    /(^N|is n)ot on the official list$/,
  ),

  e(
    'Is it real?',
    'Official, but not active',
    'The token is on Robinhood’s official list but is not marked active there.',
    'Check with Robinhood before you trade it.',
    /^Official, but not active$/,
  ),
  e(
    'Other',
    'Official list unavailable',
    'Pegwatch could not load Robinhood’s official list, so it cannot say what is real or fake.',
    'Try again in a moment. Do not judge a token without the list.',
    /^Official list unavailable$/,
  ),

  e(
    'Wallet',
    'What you actually hold',
    'The official Stock Tokens found at this address, and how many shares they stand for. They are still not shares.',
    'Check any ticker on its own for its current price.',
    /^what you actually hold/i,
  ),
  e(
    'Wallet',
    'No official Stock Tokens here',
    'None were found at this address. Tokens inside pools or other contracts are not counted.',
    'Check that you pasted the right address.',
    /^No official Stock Tokens here$/,
  ),
  e(
    'Wallet',
    'No Stock Tokens found so far',
    'Some balances could not be read, so the answer is incomplete.',
    'Try again. Do not treat the wallet as empty.',
    /^No Stock Tokens found so far$/,
  ),
  e(
    'Wallet',
    'Could not read this wallet',
    'The blockchain did not answer. This says nothing about what the wallet holds.',
    'Try again soon.',
    /^Could not read this wallet$/,
  ),

  e(
    'Other',
    'Could not check right now',
    'A service Pegwatch needs did not answer.',
    'Wait a moment and try again.',
    /^Could not check right now$/,
  ),
  e(
    'Other',
    'I did not catch that',
    'Pegwatch did not understand the question.',
    'Type a ticker, paste an address, or ask in simpler words.',
    /^I did not catch that$/,
  ),

  e(
    'Words on the card',
    'Real stock (token-adjusted)',
    'Robinhood’s price for one token: the middle of its buy and sell quotes, including the multiplier.',
    'This is what the token price is compared with.',
  ),
  e(
    'Words on the card',
    'Robinhood quote (bid to ask)',
    'The lower figure is the bid and the higher is the ask. Shown instead of one price when they are far apart.',
    'The wider the range, the less certain the real price.',
  ),
  e(
    'Words on the card',
    'Token market price and pool gap',
    'What the token trades for in a pool, and how far that is from the comparison price. Plus means above, minus means below.',
    'A plus costs a buyer more.',
  ),
  e(
    'Words on the card',
    'Price not checked and value unknown',
    '"Price not checked" means this smaller holding got a value but no price warning check. "Value unknown" means no quote arrived, so it could be large.',
    'Type the ticker to check it.',
  ),
  e(
    'Words on the card',
    'At least',
    'Only the smallest possible gap is known.',
    'Assume the real gap could be bigger.',
  ),
  e(
    'Words on the card',
    'Pool liquidity',
    'A web price service’s figure for money in the token’s pools. It may add several pools together.',
    'Do not read it as the size you can trade.',
  ),
  e(
    'Words on the card',
    'Price impact',
    'How much your own trade pushes the average price against you.',
    'Smaller is better.',
  ),
  e(
    'Words on the card',
    'Fair buy size or fair sell size',
    'The estimated largest single buy or sale that keeps price impact within 0.5%. A "live quote" label names one pool; "rough" means a loose estimate.',
    'It is not a promise. Prices and pools change.',
  ),
  e(
    'Words on the card',
    'Swaps to split into',
    'A rough count of smaller trades. It assumes the pool recovers between them, which may not happen.',
    'Check each trade before you make it.',
  ),
  e(
    'Words on the card',
    'Chainlink feed (on-chain)',
    'A second price, published on the blockchain, and when it last changed. It can be old outside market hours.',
    'Check its age before you rely on it.',
  ),
  e(
    'Words on the card',
    'Multiplier and shares of exposure',
    'The multiplier is how many shares one token stands for. Tokens times multiplier gives your share exposure.',
    'A scheduled multiplier is a change that has not happened yet.',
  ),
  e(
    'Words on the card',
    'Robinhood session',
    'The trading period right now, such as regular, extended, overnight or closed. US market holidays through 2027 are included.',
    'Expect thinner trading outside regular hours.',
  ),
  e(
    'Words on the card',
    'Next corporate action',
    'An upcoming company event, such as a dividend or split.',
    'Expect prices or your exposure to change.',
  ),
  e(
    'Words on the card',
    'Rules used',
    'The version of Pegwatch’s own limits behind this answer. They are not Robinhood’s rules.',
    'Use it to see whether the rules have changed.',
  ),
  e(
    'Words on the card',
    'Safety scan (GoPlus)',
    'Warnings from an outside scanner about a token that is not on the list. No warnings does not mean it is trustworthy, and "No data" means it was not scanned.',
    'Treat every unlisted token with care.',
  ),
  e(
    'Words on the card',
    'Lighter perp or order book',
    'A different market that tracks the price. Its figures are not for the token itself.',
    'Do not expect the same result when swapping the token.',
  ),
];

/** The entry for a card title or headline, or null if there is none. */
export function explain(title: string): Entry | null {
  const bare = title.startsWith('Real: ')
    ? 'Real'
    : title.replace(/^(?!Fake:|What you)[A-Z.]{1,8}: /, '');
  return GLOSSARY.find((x) => x.match?.test(bare)) ?? null;
}
