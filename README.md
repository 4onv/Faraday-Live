<img src="Faraday-Live.png" alt="Faraday-Live" width="300">

# One hole off

A student builds a series circuit and the LED stays dark. The blue jumper misses the anode by one strip. Find that break, try a different hole from the suggested one, and measure what changes.

**Faraday-Live** is a local, interactive DC breadboard workbench for introductory electronics students. Cosmo Hacks 2026 · College/University division.

![Red probe at E9, COM pinned at A1. The meter shows −1.414 V.](docs/probe.png)

## Start in a minute

[Download the source ZIP](https://github.com/4onv/Faraday-Live/archive/refs/heads/main.zip), extract it, and open **index.html**. A current browser with structuredClone, ResizeObserver and SVG support is sufficient. No package install, account, API keys, upload, or server needed. For localhost, run `python -m http.server 8000 --bind 127.0.0.1` and visit http://127.0.0.1:8000.

1. **Move** the blue end at D8. Try E9. The editor rejects an occupied contact and keeps the selection. Try A9 instead. The LED lights and the meter reads 4.286 mA.
2. **Measure** E9. Its net reads approximately 1.886 V relative to the negative supply terminal. The graph shows both LED pins, the supply, resistor and wire ends. Vertical lines are nets. Only dots indicate connections.
3. **Undo** and inspect **Diagnose**. Trace a ranked edit before applying it. D9 and A9 both share E9’s metal strip. Compare your answer with the lesson question.
4. Select **Challenge → Shuffle** and enter seed **421**. The current alone cannot prove the topology is correct. Compare intended nets, probe the board and optionally reveal two levels of help.
5. Choose **Design** to copy the current wiring. Edit components, create a blank board or resize it. Once you have a reference, select **Set reference**, introduce faults and export the exercise. Import the JSON on a different device. Export before switching modes or reloading.

Keyboard users can tab to the board and use arrows, Enter or Space, and Escape. The Parts inspector offers coordinate selectors as an alternative to tapping contacts. Use Zoom and scroll for dense layouts. Motion follows the browser’s reduced-motion preference.

[Desktop fault preview](docs/bridge.png) · [Narrow touch layout](docs/mobile.png) · [Engineering notes and benchmark](ENGINEERING.md) · [Original LED lab](classic.html)

## What the repair proves

The workbench merges connected strips and compares the terminals on each electrical net with the reference. That lets A9, D9 and other equivalent placements pass. **Minimum edits** counts endpoint moves to free holes. **Limited search** means a route was found but its minimum length is unproven. Within a depth, jumper moves and short travel rank first.

The DC solver independently checks what the circuit would do. It balances currents at each unknown node and checks total power. In **Reverse bias**, the initial 33 nA comes from the LED model’s 100 MΩ leakage path. Compare that with the open wire in **First light**. Both LEDs look dark, for different reasons. See [model boundaries](ENGINEERING.md) and [measured test coverage](BENCHMARK.md).

## Instrument panel

- **Sweep** compares 50 steady-state DC solutions for the current wiring and the reference, where available. Drag the dial vertically, use the slider or press the step buttons. The hypothetical voltage changes by 0.1 V. The live board stays fixed.
- **Probe** A1, choose **Pin as COM**, then probe E9 on the corrected first lesson. The meter reads 1.886 − 3.300 = −1.414 V. Read the current explanation below the board. Use **Use V1−** to return to ground. For precise keyboard or touch placement, type a hole in **Pick** and press Enter. Repeat for the destination.
- **Design** accepts an ideal switch in addition to resistors, LEDs and jumpers. Edit the switch in Parts to open or close it. The reference locks its state.
- **Replay** validates an authored fault against a working reference. Choose **Play this fault** or **Save puzzle**. After making moves in Challenge, choose **Save run**. Import that file and step with Redo or Undo. A new move replaces the remaining path. Ordinary Export saves a board without the attempt history.

[Supply sweep](docs/sweep.png) · [Audit and benchmark](BENCHMARK.md)

## Five reproducible investigations

| Lesson | Initial failure | Expected result after correction |
|---|---|---|
| First light | Missing anode connection | 3.3 V supply, 330 Ω resistor, about 4.286 mA |
| Half supply | Open return | 5 V across two 1 kΩ resistors, 2.500 V midpoint |
| Parallel paths | Ideal source shorted | 3 V across two parallel 1 kΩ branches, 6 mA total |
| Reverse bias | LED orientation | Forward current near 6.25 mA |
| Balance the bridge | Two disconnected paths | Two 2.5 V midpoints and zero current through R5 |

## Reproduce

Run from the repository root. Node 18+ runs the engine checks. Browser scripts use Python 3.10+, Playwright and Chromium. Video generation also needs FFmpeg with libx264.

```sh
node test.js
node verify.js
node audit.js
python -m pip install playwright
python -m playwright install chromium
python bundle.py
python workbench_test.py
python instrument_test.py
python capture.py
python browser_test.py
python demo.py
```

Alternatively set CHROME to a compatible Chromium executable. Set AXE to the local path of axe.min.js for optional WCAG rule checks. No runtime dependencies are bundled. The standalone HTML includes the current bench. The original lab remains in the source directory. The two demonstration scripts each replace the same local MP4 output, so run only the one you want.

## Demo narrative

The silent 2:24 walkthrough uses 18 captioned captures of actual browser interactions. The video generated by **demo.py** opens with the division, then shows a rejected placement, an alternative valid fix, graph inspection and a real calculated reading. Switch to the divider and ask for the midpoint before probing it. Short the ideal supply in the virtual example and show why the meter refuses a reading. End by making a new fault in the balanced bridge and turning it into a custom challenge.

The [Cosmo Hacks requirements](https://cosmohacks.devpost.com/) and [builder guide](https://www.cosmohacks.com/builder-guide.html) call for a public code repository and a judge-accessible 2–3 minute video with the division at the start. Generating the local file leaves hosting and Devpost submission to the entrant.

## Scope and attribution

This educational model supports 6–30 split columns, one ideal 0.1–5 V DC source, resistors, jumpers, ideal switches and up to four simplified LEDs, with 16 components total. It does not recognize photos, operate instruments, model transients, simulate high-voltage systems or certify hardware. No classroom outcome or physical measurement is claimed.

4onv selected the idea and name and supplied the logo. OpenAI ChatGPT and Codex assisted ideation and generated the interface, engine, tests, documentation and demo capture scripts. The app uses deterministic local algorithms with no runtime AI. The earlier LED exercise was built during the same event and remains accessible. No earlier hackathon project code was imported. The screenshots show the working app. The SVG artwork and controls were drawn in code for this project.

[Official event](https://cosmohacks.devpost.com/) · [Rules](https://cosmohacks.devpost.com/rules) · [Judging](https://www.cosmohacks.com/judging.html)
