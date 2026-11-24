# Spec 002: dotted-bust hero, minimalist value delivery

## Objective
Replace the plain page with a full-screen WebGL hero of two dotted busts, then deliver Pegwatch's answers in a few calm blocks, with FAQs and popups that open and close.

## Core four
- Context: Robinhood `/rhj/*` (official), GeckoTerminal via `/api/pool`; two GLB models self-hosted in `public/models`.
- Model: none for answers (deterministic). Three.js renders dots.
- Prompt: `parseQuery` intent parser; one search bar routes to a check or a lesson popup.
- Tools: Vite + three (bundled, self-hosted, so CSP stays `script-src 'self'`).

## Experience
1. Loader ring shows real download of the female GLB, then dots fly from the ring into the botanist bust, one shine sweep, glint every 4.2s, cursor is a light, head turns toward it.
2. Search bar sits low and centre of the hero, always reachable (desktop and phone).
3. Scroll down: result block, "how it checks" lines, FAQ accordion, popups.
4. Scroll back to top: bust swaps to the male head with dotted glasses (dots dissolve to the ring, new cloud assembles). Each return to the top toggles.

## Rules
- Single dark theme (hero tokens), one accent, no section inversion.
- Lessons are popups (`<dialog>`) and accordions: Esc, backdrop, close button, one-open-at-a-time. Check results replace each other (no pile-up).
- Facts only from official Robinhood Chain docs or labelled as estimates. No third-party numbers in copy.
- Mobile: fewer dots (adaptive), pause render when hero is off screen, reduced-motion path, no horizontal scroll.

## Acceptance
- 66,000 dots desktop, adaptive on phone; no console errors; CSP unchanged (self + cdn.robinhood.com images).
- Search works from the hero on laptop and phone; lessons close; swap works down-then-up.
- `npm run check-all` green.

## Credits
Female bust: supplied by owner. Male head: Lee Perry-Smith head scan via three.js examples (CC BY 3.0, attribution in footer).
