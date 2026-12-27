# Faraday-Live · Verification report

**Scope.** This report covers the virtual DC workbench, beginning with the public revision 3f81cde through the final keyboard, graph and numerical audit. Measurements are from a cloud Linux environment with Node 24.24.0. Reproduce the tables with the scripts in the same revision as this report. Test cases are generated or analytical. No student outcomes, device measurements or performance on a physical phone were collected.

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

The optimized run examined 88.9% fewer candidates. In the final single pass the lower median was 0.95 ms, p95 7.14 ms and maximum 19.28 ms. For each seed in ascending order, `verify.js` times one call to `repairs` with `performance.now()`, then runs the uncompressed search outside that timer. Sorting the 200 durations gives the 100th, 190th and 200th observations reported here. These are Node timings around the compressed repair function only. There is no separate warm-up. Process load and runtime affect timing. The larger candidate counts for the other algorithm do not establish a measured wall-clock speedup. The search limit applies to each board. Completion on this sample gives no guarantee for unrelated designs.

The 200 boards span five lessons (41, 39, 40, 40 and 40 instances). A separate graph checker verifies final connectivity and every intermediate placement, including forced fallback. The additional audit uses 144 generated perturbations on three six-column designs. Four were already equivalent. Of 140 actual faults, 46 admitted a one-move repair. For the other 94, enumeration of every legal single endpoint move excluded a one-step fix and a valid two-step route established the upper bound. These cases may repeat electrical topologies.

## Reproduction

Run from the source root.

```sh
node verify.js
node audit.js
node test.js
python bundle.py
python workbench_test.py
python instrument_test.py
python browser_test.py
python capture.py
python demo.py
```

The browser suite needs Playwright and Chromium. Set CHROME to a compatible executable or install Playwright Chromium. Set AXE to a local axe-core script to include automated accessibility rules. The audit used axe-core 4.14.1 on the opening, measurement and expanded sweep views. The original lab regression suite covers 648 one-end relocations and 300 shuffled layouts. The updated UI checks use desktop Chromium and narrow touch emulation, keyboard controls, reduced motion, custom switches, replay after export, invalid inputs and recovery. Automated checks do not establish full accessibility compliance. See ENGINEERING.md for solver assumptions and README.md for setup.
