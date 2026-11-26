# 004: Copycat evidence from source records and functions

Finishes part of upgrade 8. Facts only: never "safe", never "scam" from these signals.

1. `GET /api/source?address=0x…` asks Sourcify (chain 4663). Returns verified yes/no and the recorded deployer, if any. Upstream failure is 502, never "not verified".
2. Only addresses that behave like tokens are looked up. Wallets and smart wallets are never sent.
3. `whatsabi` reads function selectors from bytecode. We match a fixed list of owner-power functions. No match is not proof of absence.
4. Proxies (EIP-1167, EIP-1967 beacon and implementation slots): say the functions live in other code and were not read. Any other code with DELEGATECALL says part of it was not read.
5. Verified source means the code can be read, not that it is honest.
6. A deployer equal to the one on the official beacon record is reported; it does not make a token official.

Not done: bytecode similarity, deployer clusters, list of bad deployers (none verified).
