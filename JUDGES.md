# Faraday-Live · Judge checklist

**College/University division · Cosmo Hacks 2026**

Can a student distinguish a wiring mistake from a measurement mistake? Start with an unlit LED, repair it in a different way from the suggestion and reproduce the reading as another browser profile.

## Run the local demo

Extract the [public source](https://github.com/4onv/Faraday-Live/archive/refs/heads/main.zip). Use Node 24 LTS and a recent browser. In the directory containing `service.js`, run `node service.js` and open [the local bench](http://127.0.0.1:4173). Keep the terminal open. The app needs no hardware, external API, account or package installation. The address only works on the computer running the service.

For the review step, use a separate browser profile on the same computer. A second tab in the same profile shares the private book. File mode runs the solver without server features. Choose Export and Import to move wiring from file mode to the service.

## Two-minute live walkthrough

- [ ] **0–20 s · Predict.** In First light, inspect the open connection. Sweep the supply. The simulated source current stays zero through the open path. Close Sweep.
- [ ] **20–40 s · Repair.** Select D8, then try occupied E9. The selection survives the error. Choose A9 instead. The upper strip connects A9 to E9, so the LED lights and current becomes 4.286 mA. D9 was another valid answer.
- [ ] **40–65 s · Measure.** Check circuit, then Go to probes. The crosshair aims at E9. Read A1 first for 3.300 V and check again. The wiring is correct, but the probe is on the supply. Return to probes and choose Find E9. Take the actual reading with Enter or Read. It should be 1.886 V with V1− as COM.
- [ ] **65–95 s · Reproduce.** Check circuit → View evidence → Experiment JSON. In the other profile, choose Lab book → Lessons → Reproduce an experiment. Select the JSON and press Recheck file. The reconstructed wiring, measured values and independent calculation appear together. The reviewer's progress stays unchanged. Try the [sample file](docs/First-light.json) from the extracted source if time is short.
- [ ] **95–120 s · Challenge the result.** Change the exported voltage in a copy to 3.3 and recheck. The service rejects it. A valid record can be rechecked after a restart. It shows consistency under the model, without establishing authorship or the actual route taken.

**Optional follow-up.** In Parallel paths the starting jumper shorts an ideal supply. No finite current is shown. Apply a repair to obtain 6 mA. In Balance the bridge compare D5 and F7 after repair. The service accepts the two distinct 2.5 V nets and rejects two probes placed on one net even though both readings are 0 V.

## What judges can inspect

| Rubric area | Evidence |
|---|---|
| Student impact and theme | A novice can test a prediction and send an experiment to an instructor for independent review. Physical validation and learning outcomes are unmeasured. |
| Functionality | Error recovery, equivalent repairs, an assigned measurement and a second profile reproducing it. |
| Technical implementation | [Solver and search](ENGINEERING.md), [bounded worker and SQLite service](LOCAL-LAB.md), [benchmarks](BENCHMARK.md) and the [reproduction tests](experiment_audit.js). |
| Creativity | Two different wiring placements can both be valid. Two identical numerical readings can have different meanings. |
| Presentation | Trace the missed strip, light the LED, then demonstrate exactly what the submitted measurement proves. |

## Entrant checks before submission

The [Devpost requirements](https://cosmohacks.devpost.com/), [rules](https://cosmohacks.devpost.com/rules), [builder guide](https://www.cosmohacks.com/builder-guide.html) and [judging guide](https://www.cosmohacks.com/judging.html) were reviewed on December 27, 2026.

- [ ] Submit by **January 18, 2027 at 5 p.m. Waterloo time** (4 p.m. CST). The build window opened December 19 at 11 a.m. Waterloo time. Verify one team, one entry, one to four members in the same division, Discord membership and the division and country registration answers for prize eligibility.
- [ ] Provide the public repository, explain the problem, users, solution, tools and teammates, and disclose prior work, resources and AI assistance. Be prepared to explain the code. This repository credits ChatGPT and Codex for extensive implementation and testing assistance.
- [ ] Provide a judge-accessible **2–3 minute video** with **College/University** at the start. Explain the idea, implementation and working product. Test the final hosted video signed out. A local MP4 does not provide a public video link.
- [ ] A hosted application link is optional in the builder guide. The published requirements do not specify a mandatory synchronous presentation. Do not offer the loopback URL as a public link.
- [ ] Workshop credit requires verified attendance, with a recording and takeaway route for time-zone conflicts. Each of seven eligible workshops can earn three points per team, up to 21. Submit the required forms by the same deadline. No attendance or bonus is claimed here.

The published base rubric gives 20 points to each of the five areas. Tie-breaks prioritize impact and theme fit, then functionality, then technical implementation. No submission, hosted demo or prize eligibility is implied.
