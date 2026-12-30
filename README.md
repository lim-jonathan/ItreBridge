# ItreBridge
Bridge Game for ItreApp

<img src="assets/logo.svg" alt="" width="96" />

Singapore Bridge (Floating Bridge): you against three computer players, in the browser.
The opponents use a local rule-based engine, so there is no API key, server or network call.

**[▶ Play ItreBridge](https://lim-jonathan.github.io/ItreBridge/)** against the local heuristic engine.

## Run it

The page uses JavaScript modules, so open it through a web server rather than as a file:

```sh
npm start      # serves the folder with `npx serve`
npm test       # plays 500 simulated rounds and checks the scoring
```

There is no build step. The play link is GitHub Pages serving the root of `main`, so merging to `main` updates it.

## Files

| File | What it does |
| --- | --- |
| `index.html`, `css/styles.css` | Page and styling |
| `js/engine.js` | Rules: dealing, bidding, partner call, tricks, scoring |
| `js/ai.js` | Rule-based opponents |
| `js/table.js` | Holds the match, applies moves, saves to `localStorage` |
| `js/main.js` | Drawing, animation and input |

Scores and the current round are saved in the browser you play in.
