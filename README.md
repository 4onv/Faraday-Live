<img src="Faraday-Live.png" alt="Faraday-Live" width="300">

# One hole off

A student builds a series circuit and the LED stays dark. The blue jumper misses the anode by one strip. Find that break, try a different hole from the suggested one, and measure what changes.

**Faraday-Live** is a local, interactive DC breadboard workbench for introductory electronics students. Cosmo Hacks 2026 · College/University division.

![Faraday-Live shows the first ranked repair on the actual breadboard.](docs/bench.png)

[Judge checklist and two-minute walkthrough](JUDGES.md) · [Sample experiment](docs/First-light.json) · [Instructor report](docs/First-light.txt)

## Start the full lab

[Download the source ZIP](https://github.com/4onv/Faraday-Live/archive/refs/heads/main.zip), extract it and open a terminal in the folder containing **service.js**. Use Node 24 LTS and a recent browser.

```sh
node service.js
```

Open [127.0.0.1:4173](http://127.0.0.1:4173) and keep the terminal open. The service uses built-in SQLite and worker threads. It needs no package install, external connection or API key. Your lab book belongs to this browser profile and expires after 30 days. Use **Export** to keep a permanent copy.

**Offline file mode.** Open **index.html** directly for local editing, the solver, guided practice, challenges and JSON replay. Run `python bundle.py` to create a portable **Faraday-Live.html** with those features. To move a design into the local lab, export the JSON, open the service URL and choose **Import → Load board**. Use **Lab book → Save new** to persist it.

The strip under the board shows whether the local service is reachable and which revision is open. **Board unsaved** means the wiring has no private snapshot. **Simulated** means the meter is showing a browser calculation. **✓ Server verified** appears only after a matching, balanced server check for that exact wiring and probe setup. Changing a probe clears the mark. The lesson record survives those changes.

## Run a bench check

1. **Move** the blue end at D8. Try E9. The editor rejects an occupied contact and keeps the selection. Try A9 instead. The LED lights and the meter reads 4.286 mA.
2. Choose **Check circuit & record**, then **Go to probes**. **Measure** E9. Its net reads approximately 1.886 V relative to the negative supply terminal. The graph shows both LED pins, the supply, resistor and wire ends. Vertical lines are nets. Only dots indicate connections. Select **Check circuit** again and open the lesson record.
3. **Undo** and inspect **Diagnose**. Trace a ranked edit before applying it. D9 and A9 both share E9’s metal strip. Compare your answer with the lesson question.
4. Select **Challenge → Shuffle** and enter seed **421**. The current alone cannot prove the topology is correct. Compare intended nets, probe the board and optionally reveal two levels of help.
5. Choose **Design** to copy the current wiring. Edit components, create a blank board or resize it. Once you have a reference, select **Set reference**, introduce faults and export the exercise. Import the JSON on a different device. Export before switching modes or reloading.

The local lab verifies the netlist and probe positions on the server. In **Lab book**, save a private circuit and reopen it after a service restart. For a valid unsolved reference, choose **Share challenge** to enable a revocable link on this computer. Try it in a second browser profile. [Full two-profile walkthrough, API and storage limits](LOCAL-LAB.md).

On a phone layout the meter stays under the board. Use the row and column selectors to aim, then **Pick**, **To** or **Read**. Use **Zoom +**, **Center** and **Fit −** for a close view. The chevron folds the inspector, and **Tools** opens file actions.

Keyboard users can tab to the board and use arrows, Enter or Space, and Escape. The Parts inspector offers coordinate selectors as an alternative to tapping contacts. Use Zoom and scroll for dense layouts. Motion follows the browser’s reduced-motion preference.

<img src="docs/mobile.png" width="295" alt="A phone showing the probe, board, meter and large pin controls"> <img src="docs/receipt.png" width="295" alt="Verified student measurement on the local check sheet">

[Balanced bridge preview](docs/bridge.png) · [Engineering notes](ENGINEERING.md) · [Original LED lab](classic.html)

## Reproduce a student experiment

After a successful guided measurement, choose **View evidence**. The sheet compares the starting and final source currents, lists changed terminals and checks the solver against an independent formula. Choose **Experiment JSON** to export the placements, probe pair and observations. **Text report** gives a teacher-readable explanation. Reopen the latest successful record through **Lab book → Lessons → Evidence**.

In another profile, open **Lab book → Lessons**, select the experiment and choose **Recheck file**. The service rebuilds the lesson and recomputes the result without changing the open board or awarding progress. Try [the included example](docs/First-light.json). Its jumper ends at A9 instead of the proposed D9. Both share E9’s strip.

<img src="docs/aim-390.png" width="295" alt="A crosshair aims at E9 before the student takes a measurement"> <img src="docs/evidence-390.png" width="295" alt="The reviewer compares the solver with the LED equation and sees the changed endpoint">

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

Run from the repository root. Use Node 24 LTS for the service and engine checks. Browser scripts use Python 3.10+, Playwright and Chromium. Video generation also needs FFmpeg with libx264.

```sh
node test.js
node verify.js
node audit.js
node service_test.js
node experiment_audit.js
node concurrency.js
python -m pip install playwright
python -m playwright install chromium
python bundle.py
python workbench_test.py
python instrument_test.py
python browser_test.py
python lab_test.py
python handoff_test.py
python experiment_test.py
python parity.py
python capture.py
python showcase.py
```

Alternatively set CHROME to a compatible Chromium executable. Set AXE to the local path of axe.min.js for optional WCAG rule checks. No runtime dependencies are bundled. The standalone HTML includes the current bench. The original lab remains in the source directory. **showcase.py** generates the connected demo. The older **demo.py** and **classic_demo.py** scripts cover file mode and the original exercise. They each replace the same local MP4 output. See [the test report](BENCHMARK.md) for measurement methods.

## Demo narrative

The silent **2:40** walkthrough uses 20 captioned sequences of actual browser states. It starts with the division and the missed jumper. Two valid repairs lead to a checked voltage reading. A second profile reproduces the experiment from the exported JSON. The bridge demonstrates why two distinct nets can measure 0 V apart. An author then creates a fault, saves it, restarts the Node process and shares it. A second browser profile solves it using touch controls. The owner sees one solve and revokes the link. The final caption discloses AI use.

The [Cosmo Hacks requirements](https://cosmohacks.devpost.com/) and [builder guide](https://www.cosmohacks.com/builder-guide.html) call for a public code repository and a judge-accessible 2–3 minute video with the division at the start. Generating the local file leaves hosting and Devpost submission to the entrant.

## Scope and attribution

This educational model supports 6–30 split columns, one ideal 0.1–5 V DC source, resistors, jumpers, ideal switches and up to four simplified LEDs, with 16 components total. It does not recognize photos, operate instruments, model transients, simulate high-voltage systems or certify hardware. No classroom outcome or physical measurement is claimed.

4onv selected the idea and name and supplied the logo. OpenAI ChatGPT and Codex assisted ideation and generated the interface, engine, service, tests, documentation and demo capture scripts. The app uses deterministic local algorithms with no runtime AI. The earlier LED exercise was built during the same event and remains accessible. No earlier hackathon project code was imported. The screenshots show the working app. The SVG artwork and controls were drawn in code for this project.

[Official event](https://cosmohacks.devpost.com/) · [Rules](https://cosmohacks.devpost.com/rules) · [Judging](https://www.cosmohacks.com/judging.html)
