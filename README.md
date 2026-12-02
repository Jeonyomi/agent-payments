# The Agent Payment Explosion

A 23-slide animated deck about stablecoins and payments made by software agents. An AI agent wrote it from one prompt.

**Open the deck: https://agent-payments-explosion.vercel.app/**

[![Title slide of the deck](public/og.png)](https://agent-payments-explosion.vercel.app/)

Add `#` and a slide number to the address to open on that slide. The calculator is slide 17: https://agent-payments-explosion.vercel.app/#17

## The prompt

> make a presentation on the future of Stablecoin and basically the agent payment explosion. You can go full no anchor bias, like things are going to get crazy because they are. I want this presentation to be the most elaborately, insanely amazing presentation you've ever seen, with all sorts of graphics, transitions, whatever you want. I believe you can make it amazing because you have taste and you have the ability. Good luck, Claude.

That was the only human message in the run.

| | |
|---|---|
| Model | Claude, model ID `claude-fable-5-2` |
| Harness | Hermes Agent (Nous Research) |
| Run | 2026-12-01, 17:10 to 18:45 KST (95 minutes) |
| Work | 191 model turns, 235 tool calls |

In those 95 minutes the agent looked up the figures and kept a source ledger (`FACTS.md`), wrote about 180 KB of HTML, CSS and JavaScript with no JavaScript library, and tested the deck in a browser. The run ended at the agent's tool-call limit, with a list of what it had not verified.

## What is in it

- **Prologue.** HTTP status 402, "Payment Required", was reserved for future use in 1997. Micropayments then failed for thirty years because the payer was a person.
- **Act I.** Stablecoin supply has stalled near $280B while payment flow kept growing, and the US GENIUS Act takes effect on January 18, 2027.
- **Act II.** Most internet traffic is no longer human, card fees cannot price a one-cent call, and x402 puts the payment in an HTTP header. The deck shows x402's real numbers, including the memecoin spike.
- **Act III.** The unanchored part: "Visa is 12 doublings away", a calculator you can drag, eight second-order effects, a 2027 to 2035 scenario, what could break it, and who captures the value.

Slides labelled scenario, arithmetic or calculator are illustrations, not forecasts. Every baseline figure has a source on the last slide and in `FACTS.md`, which also names the weaker sources. Nothing here is investment advice.

## Controls

- Keyboard: arrows or space to advance, `G` for the overview, `F` for full screen, `S` for sound, Home and End.
- Touch: swipe or tap to advance, tap the left edge to go back.

The deck is laid out for a 16:9 screen. On a phone, turn it sideways.

## What changed after the run

`original/deck.html` is the file the agent delivered, byte for byte (SHA-256 `d7cbe2c3617d4f2dce16ba72cc52cfad520ccafd8ef61d9355ac754ae3144e85`). Download it and open it in a browser to see exactly what the prompt produced.

The live build differs from it in the ways below. The same agent made these changes on 2026-12-02, in a second session, before the deck went online.

1. **Touch.** Dragging a calculator slider with a finger also changed the slide. A swipe that starts on a control no longer moves the deck, the sliders have a taller touch area, and a sideways swipe no longer triggers the browser's back gesture.
2. **Phones.** Touch devices get touch wording in place of the keyboard hints, and a portrait screen shows a hint to rotate.
3. **Link preview.** Open Graph tags, a preview image and a page icon.
4. **World GDP in the calculator.** About $128 trillion (the IMF's October 2026 estimate for 2026) in place of a rounded $120 trillion.
5. **Wording on the scenario slide.** "This deck's bet" in place of "our bet".
6. **Build.** The output goes to `public/index.html`, the build time stamp can be fixed so that a rebuild is reproducible, and the site address comes from `site.json`.

Commit `b90e47d` is the source as generated. `git diff b90e47d HEAD -- src` shows every source change since.

## Build

    bash tools/b.sh        # checks the scripts with node, then writes public/index.html
    bash tools/check.sh    # confirms public/index.html is exactly what the sources build

Both need Python 3 and Node.js and install nothing. `tools/build.py` inlines the CSS, the three scripts, the fonts and the chart data into one HTML file, which makes no network request when it runs. Vercel serves `public/` as it is, with no build step.

| Path | Contents |
|---|---|
| `src/` | slides, styles, the WebGL background (`engine.js`), the deck controller (`deck.js`), charts and per-slide behaviour (`fx.js`) |
| `data/deck_data.json` | chart series and the land outline |
| `fonts/` | the three embedded typefaces and their licenses |
| `public/` | the deployed files |
| `original/deck.html` | the deck as generated |
| `FACTS.md` | every figure with its source and date |
| `tools/` | build and check scripts, and the two scripts that fetched the assets and derived the data |

## Third-party material

- Fonts: Archivo, Instrument Serif and JetBrains Mono, each under the SIL Open Font License 1.1. The license texts are in `fonts/licenses/`.
- Land outline: Natural Earth, public domain.
- Chart data: DefiLlama (stablecoin supply) and agenteconomy.to (x402 payments). Only the derived series the charts need are stored here.
