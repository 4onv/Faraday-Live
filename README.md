<img src="Faraday-Live.png" alt="Faraday-Live" width="320">

# Find the missing connection

A virtual breadboard lab for students learning why a circuit that looks right can still be open. Built for Cosmo Hacks 2026, College/University division.

## Try it offline

Extract the source archive and open **index.html** in a browser. No install, account, keys or network access required. Alternatively run `python -m http.server 8000 --bind 127.0.0.1` and open http://127.0.0.1:8000.

1. Pick the blue endpoint at D8. The green highlight shows its entire electrical network.
2. Tap E9 to see why it cannot accept another wire. Try D9 instead.
3. Undo and try A9. It works because holes A–E on the same column share a metal strip.
4. Select Broken return, Bypassed resistor or Supply short. Use the suggested move, or use the six dropdowns to test your own wiring.

## How it works

The 120-hole SVG board has 24 independent strips. The centre gap separates A–E from F–J. Fixed terminals represent supply positive (A1), resistor (C4 and C7), LED (E9 and F9) and supply negative (J12). Only the jumper ends move.

Each edit rebuilds the networks with union-find in circuit.js. The graph displays the three required links. The diagnosis also checks for shorts and extra bridges between groups. The LED glows only when all six terminals form the three specified pairs. Wire colour and direction do not affect the result.

Three independent pairs need at least three jumpers. With exactly three available, each must join one required pair. The repair search considers six permutations and eight orientations, keeps already correct strips and proposes a free hole on each missing strip. The interface presents one move at a time and recalculates after each edit.

**Limits** — This is one educational series circuit. It checks topology only. It does not detect photos, simulate component behaviour or verify hardware safety. The LED polarity and resistor are fixed. Wire crossings do not create connections. Work only in the virtual lab for the fault examples. Refreshing discards changes.

## Reproduce the checks and walkthrough

- Run `node test.js` with Node 18+ for the five examples, invalid inputs, 648 single-end relocations and 300 deterministic shuffled layouts.
- Optional browser tools require Python 3.10+, `python -m pip install playwright` and `python -m playwright install chromium`. Alternatively set CHROME to a compatible Chromium executable.
- Run `python browser_test.py` for offline desktop and touch-viewport interactions at 1280, 390 and 320 pixels.
- With FFmpeg and libx264 installed, `python demo.py` generates Faraday-Live-demo.mp4 from actual browser states with captions. The silent walkthrough runs 2 minutes 16 seconds. The script replaces that local output when rerun.
- Run `python bundle.py` to make a portable, single-file HTML copy.

## Credits and AI disclosure

4onv selected the concept and product name and supplied the logo. OpenAI ChatGPT and Codex assisted with ideation and generated the prototype implementation, visual layout, circuit logic, tests, documentation and captioned walkthrough. The application uses no runtime AI. The code and examples were created for this event. No earlier project code was incorporated.

The app uses native browser APIs and system fonts. Development and validation use Node.js, Python, Playwright, Chromium and FFmpeg. These tools are not bundled. The supplied logo is included for this project.

[Event rules](https://cosmohacks.devpost.com/rules) · [Judging guide](https://www.cosmohacks.com/judging.html)
