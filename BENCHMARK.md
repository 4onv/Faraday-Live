# Faraday-Live · Verification report

**Scope.** This report covers the virtual DC workbench, beginning with the public revision 3f81cde through the SQLite service and compact mobile layout. Measurements are from a cloud Linux environment with Node 24.24.0. Reproduce the tables with the scripts in the same revision as this report. Test cases are generated or analytical. No student outcomes, device measurements or performance on a physical phone were collected.

## What the audit found

The previous UI rejected a second voltage source, but calling the solver directly with a second, conflicting source returned a plausible 2.5 mA divider current. The solver now validates its input first and returns an unsupported-input error without numeric readings. Three second-source voltages, including an identical source, are rejected. The UI retains the old board on a failed import.

The UI now preserves the case of mA and mW, distinguishes the pinned COM potential from V1−, and separates the hypothetical sweep cursor from the live supply marker. An unconnected strip and a disconnected island both have undefined voltage. A passive branch tied at only one end can have a definite potential with zero current.

## Numerical checks

| Evidence | Coverage | Result |
|---|---|---|
| Independent scalar bisection and nonlinear current balance | 252 DC cases | Max absolute discrepancies 6.38 × 10⁻¹⁰ V and 6.88 × 10⁻¹³ A |
| Closed-form comparisons | 208 scalar assertions across current, drop and sweep values | Largest absolute error 8.89 × 10⁻¹⁶ in the assertion’s own units (A, V or mA), tolerance 10⁻⁸ |
| Electrical boundaries | Floating islands, passive dangling chains, closed and open switches, source short, contradictory or duplicate supply, unsupported capacitor | Passed |

The independent solver evaluates branch currents directly and bisects each unknown voltage. The production solver enumerates conducting LED sets and uses pivoted elimination. Both use the same simplified LED model. Agreement checks implementation, not physical accuracy.

The analytical suite includes the following calculations.

- A 470 Ω switched load follows I = V / 470 when closed and draws zero when open. All 50 points from 0.1 to 5.0 V were checked.
- Divider output is V × R2 / (R1 + R2). Sixteen value pairs include 10 Ω and 1 MΩ extremes.
- For N identical parallel LEDs after a series resistor R, the off-state node voltage is V / (1 + RN / 10⁸). Above the knee the solution is (V + RN × 1.8 / 20) / (1 + RN × (1/20 + 10⁻⁸)). The suite checks node voltage and source current for 60 combinations, including four simultaneous LEDs.

## Final regression checks

Separate from the 208 comparisons, `audit.js` tests a diode clamped 0.9 nV below, at and 0.9 nV above 1.8 V. The earlier 1 nV state tolerance accepted the off branch for all three. The solver now allows 1 pV of roundoff and matches the analytic current within 10⁻¹⁵ A in these three examples. The reverse-bias lesson yields 3.3 V / (100 MΩ + 220 Ω) ≈ 33.0 nA at the source and −33.0 nA through D1. These digits describe the simplified model. Sparse part, pin and replay arrays from direct JavaScript callers are rejected before topology construction.

The browser suite checks the distinction between an open wire, 33.0 nA of leakage and a 5.0 µA load. It exercises Undo while measuring, keyboard focus through hint and repair actions, an accessible dialog name, graph fit on narrow screens and automatic panning to a probed net on a 12-net board.

## Repair search

| Same 200 seeded boards, seeds 0–199 | Candidate assignments tested | Searches certifying minimum edit depth |
|---|---:|---:|
| Direct enumeration, 60,000-candidate cap | 4,706,905 | 164 |
| Grouping interchangeable empty strips, same cap | 522,085 | 200 |

The optimized run examined 88.9% fewer candidates. In the earlier file-mode pass the lower median was 0.95 ms, p95 7.14 ms and maximum 19.28 ms. For each seed in ascending order, `verify.js` times one call to `repairs` with `performance.now()`, then runs the uncompressed search outside that timer. Sorting the 200 durations gives the 100th, 190th and 200th observations reported here. These are Node timings around the compressed repair function only. There is no separate warm-up. Process load and runtime affect timing. The larger candidate counts for the other algorithm do not establish a measured wall-clock speedup. The search limit applies to each board. Completion on this sample gives no guarantee for unrelated designs.

The 200 boards span five lessons (41, 39, 40, 40 and 40 instances). A separate graph checker verifies final connectivity and every intermediate placement, including forced fallback. The additional audit uses 144 generated perturbations on three six-column designs. Four were already equivalent. Of 140 actual faults, 46 admitted a one-move repair. For the other 94, enumeration of every legal single endpoint move excluded a one-step fix and a valid two-step route established the upper bound. These cases may repeat electrical topologies.

## Local service checks

The connected workbench uses a loopback Node 24.24.0 process on Linux. Tests below use throwaway SQLite databases and synthetic profiles. Browser tests use Chromium 158.0.8127.0. A successful check attests to the submitted board state, under the model described in [ENGINEERING.md](ENGINEERING.md).

| Test | Workload | Result |
|---|---|---|
| `node service_test.js` | 158 HTTP requests with two profiles | Private saves, concurrent revision conflict, sharing, revocation, restart, expiry, rate and capacity limits, invalid boards, overload flags and a three-move fallback passed |
| `python lab_test.py` | Node CLI, three profiles, a second tab, real process stop and restart | Recovered the saved circuit and measurement record. Stale profile detection, denied access, revocation during an open dialog, check sheet export and board transfer were exercised |
| `python handoff_test.py` | Standalone file, two tabs in one profile, one touch profile | No HTTP from file mode, byte-identical JSON transfer, HTTP 409 on the stale write, revisions 2 and 1 restored separately after a process restart, access revoked on recheck |
| `python parity.py` | 24 bridges, 30 LED networks, 60 challenge seeds | Maximum analytical discrepancy 1.34 × 10⁻¹⁵ V and 9.72 × 10⁻¹⁷ A. Across the seeded cases, browser and service agreed on readings, completion status of the search, route ordering and 161,633 candidates |
| `node concurrency.js` | Two profiles sending 12 simultaneous 300-contact boards, each with a 60,000-candidate budget | One run completed 10 and returned busy for 2. Both book reads completed in 23 ms or less and a subsequent small check succeeded |

The 24 bridge cases use exact rational coefficients and a two-by-two determinant for the two midpoint voltages. The 30 LED cases use series-current formulas for five supplies, three resistances and both polarities. The script compares both the browser and service to those analytical results, then compares the server response to the in-page engine on seeds 0–59. These particular seeds contained no ideal-source shorts. Separate service and browser tests cover shorts. The server and client share solver code. Direct parity is an integration test. The rational formulas, scalar bisection and independent graph traversal supply distinct checks on the shared implementation.

The phone regression uses a 320 × 640 initial viewport, rotates to 568 × 320 and 844 × 390 with the bench scrolled into view, then returns to desktop. It checks visibility of the board, meter and contact button and preservation of a 3.300 V reading. The 390 × 844 touch profile solves a shared circuit using the row and column selectors, exercises Zoom and Center, and verifies a −1.414 V probe difference. Automated axe rules found no violations in six connected states including the desktop bench, lab book, fault report, lesson record, touch view and narrow check sheet. This does not establish support for every assistive technology or hardware device.

## Timing method

`parity.py` starts a fresh CLI service with its own SQLite file and Chromium process. It submits the 54 analytical cases first. For each subsequent seed, the test computes the in-page answer before starting the round-trip timer. Browser time covers the local fetch through response JSON parsing. Server compute time covers worker queueing, transfer, validation, solving, route search and independent checks. It excludes request parsing, the final SQLite transaction and response delivery. Reported percentiles are nearest ranks from the 60 per-seed observations. The two-worker service and browser share the test machine. This measures loopback latency without a WAN or physical handset.

A fresh engine-only rerun reproduced the same candidate counts and numerical agreement, with 1.10 ms lower median, 8.06 ms p95 and 35.69 ms maximum. These measurements are distinct from HTTP latency. The service test uses two competing writes at the same revision and requires exactly one success and one HTTP 409. A dense 16-part board with three displaced endpoints exhausts 60,000 candidates and returns a verified route with no minimum claim. Concurrent workload timing depends on scheduling. The test permits different admission counts and requires explicit busy responses and successful recovery.

## Endurance and handoff

On 27 December 2026, `node endurance.js 175` finished 117 cycles in 175 minutes, making 1,058 HTTP requests and restarting the Node CLI 20 times. Two synthetic sessions repeatedly updated the same private save, shared and opened a challenge, checked the fault and a valid answer concurrently, confirmed one solve and an empty second book, revoked the link and verified denial. The final delete and empty-book assertion passed. Every sixth cycle starting with the first included a restart before reading back the solve count. The nearest-rank p95 of the 117 fault-check worker times was **80.87 ms**. This includes queueing. It excludes the full HTTP round trip.

This run began during development. Restarts picked up changes on disk. It exercises persistence across process changes with approximately 90 seconds between cycles. It does not measure sustained throughput or uninterrupted service availability.

Six separate trials launched fresh `python parity.py` and `node concurrency.js` processes 25 minutes apart. The service, numerical engine and trial scripts were identical in ef1eb73 and 56026f2. The interface changed between the first and last three trials. All six passed the same 54 analytical and 60 seeded cases. Times in the table are milliseconds. The last column measures a small request after each separate burst of 12 maximum-size requests. Each burst completed 10 and returned busy for two, then recovered.

| Start (Eastern) | Browser median | Browser p95 | Browser max | Worker p95 | Recovery |
|---|---:|---:|---:|---:|---:|
| 02:06 | 14.7 | 41.8 | 192.0 | 21.16 | 9 |
| 02:31 | 8.4 | 17.4 | 34.8 | 12.91 | 14 |
| 02:56 | 11.4 | 30.4 | 48.2 | 16.08 | 16 |
| 03:21 | 13.8 | 44.0 | 102.4 | 30.52 | 7 |
| 03:46 | 21.0 | 59.3 | 94.3 | 25.33 | 43 |
| 04:11 | 30.7 | 86.8 | 279.0 | 51.64 | 18 |

These are six samples on a shared cloud machine. An earlier development pass outside this series reached a 1,190 ms maximum and 114.7 ms p95. The observed variation precludes a response-time guarantee.

The release browser run of `handoff_test.py` transferred the standalone JSON byte for byte, received HTTP 409 on the second tab's stale update and preserved both edits. The visible page noticed a service stop after 10.357 s on its 15 s status poll. Restart to displaying both saved circuits took 230 ms in that run. Both snapshots were re-exported and compared byte for byte. A second Chromium profile could solve the shared copy, could not list the private saves and lost permission to recheck when the owner revoked the link. Both profiles used one computer. No separate device or network service was used.

## Experiment review regression

`node experiment_audit.js` runs a fresh in-memory HTTP service with a student and reviewer. It compares all five lessons to fixed independent voltage and current fixtures, including an equivalent jumper location, a reversed passive resistor and a bridge measurement in reverse order. It verifies that two contacts on one net fail the bridge task despite a zero reading. The 77 requests include 56 expected rejections, covering missing authentication, unknown fields, invalid placements and incorrect probe or numeric claims. The reviewer’s private index remains identical before and after.

`python experiment_test.py` starts the CLI with a temporary file-backed database. It exercises a short, repairs a different open circuit, tries an occupied hole, measures the wrong net and corrects it. The resulting First light JSON is 196 bytes. After restart the saved record exports byte for byte. Another profile rejects malformed JSON and a modified voltage, reproduces the original and exports a text summary while retaining zero lesson progress. The script uses keyboard input at 1440 pixels and touch emulation at 390 and 320 pixels. Set CAPTURE to a writable output directory to retain screenshots and the example files. The earlier 175-minute run predates this review endpoint.

## Reproduction

Run from the source root.

```sh
node verify.js
node audit.js
node test.js
node service_test.js
node experiment_audit.js
node concurrency.js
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
node endurance.js 1
```

The browser suite needs Playwright and Chromium. Set CHROME to a compatible executable or install Playwright Chromium. Set AXE to a local axe-core script to include automated accessibility rules. The audit used axe-core 4.14.1 on the opening, measurement and expanded sweep views. The original lab regression suite covers 648 one-end relocations and 300 shuffled layouts. The updated UI checks use desktop Chromium and narrow touch emulation, keyboard controls, reduced motion, custom switches, replay after export, invalid inputs and recovery. Automated checks do not establish full accessibility compliance. See ENGINEERING.md for solver assumptions and README.md for setup.
