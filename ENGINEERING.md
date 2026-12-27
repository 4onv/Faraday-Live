# Inside Faraday-Live

## Data flow

When served by **service.js**, the same bench gains **book.js** and **book.css**. The service validates submissions in workers, verifies routes and currents in **assessment.js**, and stores private snapshots, revocable challenge links, distinct solving profiles and lesson progress in SQLite. See [the local protocol and security boundary](LOCAL-LAB.md). Browser-only mode uses the same circuit engine with no server dependency.

The browser controller in **bench.js** validates a draft before accepting a board edit. Updates recompute connectivity and DC readings, invalidate the cached repair list and render the SVG, meter and inspector. Undo and redo use whole-board snapshots, capped at 100 undo entries. Hints and edit counts describe this attempt. They stay outside the downloaded exercise and are not a secure score.

**engine.js** is independent of the DOM. Example exported design with a single 1 kΩ load across 3.3 V:

```json
{
  "version": 2,
  "size": 12,
  "parts": [
    {"id": "V1", "p": ["A1","J12"], "v": 3.3},
    {"id": "R1", "p": ["B1","H12"], "v": 1000}
  ],
  "goal": null
}
```

Each part has two ordered holes. V1 comes first (+, −), followed by unique R, W, S or D identifiers numbered 1–99. D pins are anode then cathode. V and R values use volts and ohms. D and W use zero. S is an ideal switch with 0 for open or 1 for closed. A closed switch merges its strips. Its pins remain labelled for topology comparison. Its independent branch current is not inferred through a zero-resistance loop. A saved reference repeats the part array with matching identities, order and values. Only placements vary. Browser imports discard unknown fields. The HTTP service rejects unexpected board or component fields. Import rejects occupied or out-of-range pins, invalid numbers, invalid references and invalid identifiers. Files are limited to 32 KiB. Validation builds fresh objects before any SVG or HTML interpolation.

## From holes to an electrical graph

Each numbered column contains an A–E strip and a separate F–J strip. A union-find forest merges ideal jumper strips and closed switches. Resistors, LEDs and open switches keep their pins distinct unless the board joins them. Physical overlap in the drawing has no electrical effect. Each labelled non-wire terminal belongs to a net. A pair in the reference but separated on the board is an open pair. An unintended merged pair is a bridge. The count measures pair disagreements, which may share a single cause.

The acceptance test identifies nets by the multiset of attached terminals. A base-three digit records each resistor or switch identity zero, one or two times, so a resistor can be flipped. Each LED and supply pin has a distinct digit. With one source, four LEDs and eleven resistors, at most 21 digits are needed, inside JavaScript's exact integer range. A match requires the same incident net signatures at every component, allowing swapped resistor ends. Extra wire-only islands are ignored. Component identities still matter even for equal resistor values. For partially broken layouts a local overlap heuristic orients resistor labels for explanations. The displayed mismatches are diagnostic clues, not a unique causal proof.

## Ranked repairs

The unit of cost is one endpoint relocated to an unoccupied hole. The engine enumerates all one-edit destinations by strip, then distinct pairs of endpoints. A five-hole strip needs just one available representative per step. In two-edit search, initially empty strips are interchangeable for connectivity. The second destination may reuse the first or use another empty strip. A placement check orders moves so a vacated contact can be reused. Simultaneous swaps of two full strips require a spare hole and fall outside a two-edit proof.

For a completed search the first nonempty depth proves the minimum number of endpoint edits under this model. Within that depth the app shows up to three routes, preferring jumper moves and then short Manhattan travel among representatives. It does not optimize the physical shape of a wire. A two-edit depth limit or 60,000 tested candidates bounds synchronous work. On an incomplete search the UI labels the result limited. If no route was retained it restores reference positions, breaking permutations with a spare hole and stopping as soon as the graph agrees. That route has no minimum guarantee.

## DC model

The source fixes two boundary potentials. A short across the ideal source has no finite solution. Disconnected islands are excluded and shown without a referenced voltage. Each resistor contributes conductance 1/R, with 10 Ω ≤ R ≤ 1 MΩ. The signed LED current in amperes for anode-to-cathode voltage v is

```
I(v) = v / 100000000 + max(0, (v - 1.8) / 20)
```

For each of up to 16 LED active sets the solver stamps the corresponding affine branch equations into a nodal system, solves with partial pivoting and rejects inconsistent states. The state test allows 10⁻¹² V of roundoff at the knee. The meter switches to µA or nA for small signals and suppresses magnitudes below 1 pA. Display resolution does not imply physical accuracy. Accepted solutions require internal Kirchhoff residual ≤ 10⁻⁸ A and power disagreement ≤ 10⁻⁷ W. A floating component has no displayed reading. An LED lights above 0.1 mA. The 20 mA LED and 250 mW resistor alerts are illustrative exercise thresholds. This is a deliberately simplified DC model with no breakdown, thermal feedback, tolerances, source impedance, capacitance or physical measurement. A matched graph can still have a warning.

## Instrument and replay contracts

The public solver validates all inputs. Additional supplies, mutually inconsistent sources and out-of-model components are rejected. Floating networks are excluded before elimination. A pivot below 10⁻¹⁴ produces an error instead of a voltage. An out-of-bounds potential invalidates the candidate conduction state. Shorted ideal terminals, unsupported configurations and unstable numerical results have no displayed current. Switch positions are immutable for an active exercise.

Sweep uses the same circuit at 50 independent supply values. The large graph cursor follows the hypothetical setting. The small display stays at the nearest live-supply sample. Neither changes the board. COM pins a resolved node. Signed readings use the red probe minus COM. Direct net readings in the inspector always use V1−.

A faraday-run-v1 packet carries start (a v2 board with reference) and frames (up to 100 ordered arrays of pin addresses). The parser validates every placement against fixed parts and values before switching sessions. A puzzle is a packet with no frames. A run may be incomplete and each frame may include multiple moves. Attempts are local practice, not authenticated scores. A valid starting puzzle needs a mismatched topology, solvable reference with no floating nets, at least 0.1 µA of load, no LED over 20 mA or resistor over 250 mW, and a checked repair route. Unrestricted board exports remain available for open and otherwise unusual exercises.

## Reproducible evidence

See [the second-pass verification report](BENCHMARK.md) for separate analytical and minimum-distance tests.

Run `node verify.js`. One cloud run on Node 24.24.0 produced the following. Times vary by machine and load.

| Check | Result |
|---|---|
| Seed range 0–199 | 41, 39, 40, 40, 40 boards across lessons 1–5 |
| Uncompressed two-edit search, same cap | 4,706,905 candidates, 164 completed minimum searches |
| Empty-strip compression | 522,085 candidates, 200 completed minimum searches |
| Compressed wall time per board | Lower median 0.95 ms, p95 7.14 ms, maximum 19.28 ms |
| Independent numerical comparisons | 252 cases, max voltage discrepancy 6.38 × 10⁻¹⁰ V, max supply-current discrepancy 6.88 × 10⁻¹³ A |

The independent connectivity oracle explicitly walks a graph of holes and jumper edges. It compares sorted string signatures, validates each step of every returned route and also checks zero-budget fallback. A separate numerical oracle iterates one node at a time, bisecting the nonlinear current balance directly. It shares the model assumptions but uses neither matrix elimination nor LED state enumeration. The 252 cases cover five working references, 120 varied resistor bridges, 120 varied LED loads, six near-threshold or boundary examples and a four-LED branch case. This is numerical cross-checking, not validation against hardware.

Adversarial tests include a wire cycle, a floating load, shorted supply, invalid IDs and voltages, duplicate contacts, reversed resistors, a full-strip swap and forced search truncation on a 300-contact board. A brute-force single-move sweep excludes a one-edit fix for the reverse-bias lesson. The original exercise separately tests 648 single-end changes and 300 shuffled layouts.

**Browser coverage.** Chromium desktop at 1366 px, touch emulation at 390 and 320 px, plus the bundled HTML at 1280 px. The browser test exercises rejected occupied contacts, keyboard moves, answer feedback, probes, all five repairs, challenge hints, board resizing, component edits, undo/redo and JSON round trips with invalid import recovery. Optional axe-core checks cover the initial and measurement views. The browser setup does not test actual phones, all assistive technologies or other browser engines.

## Art direction

[Phenomenon Studio’s VR Education platform](https://dribbble.com/shots/20221682-VR-Education-platform-dashboard) informed the hierarchy of one large teaching object next to compact supporting information. [Mikita Melnikau’s Oscilloscope](https://dribbble.com/shots/1857743-Oscilloscope) supplied a reference palette for instrument displays. The bench pairs a pale case with a dark green mat and a high-contrast meter. The live graph, molded sockets, component bodies, wire arcs, probe highlights and numbered preview routes are original SVG and CSS. Meter motion follows the simulated reading. Reduced-motion mode disables the transitions. No third-party artwork, web fonts or remote scripts ship with the app.
