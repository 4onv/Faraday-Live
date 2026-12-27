# The local lab service

Use Node 24 LTS. From the extracted repository, run `node service.js` and open the printed loopback address. Keep the process running. The default is http://127.0.0.1:4173. No dependency installation, account, cloud credentials or external network connection is needed to run the lab. Use the same URL, browser profile and data directory after restarting.

For an isolated session on a different port, the following works in a POSIX shell.

```sh
FARADAY_DATA="$HOME/another-faraday-book" FARADAY_PORT=4174 node service.js
```

## Try both sides of a lab assignment

1. In **First light**, select **Check circuit**. The server examines 276 single-end moves. Choose **Trace first route**. Try moving D8 to A9, a different contact on the same electrical strip as D9.
2. Select **Check circuit & record**. Wiring and measurement are separate milestones. Follow the probe task, read E9 relative to V1−, and select **Check circuit** again. The service derives the reading from the submitted wiring and probe addresses. Check **Lessons** for the recorded 1.886 V.
3. Use **Design** to copy the working circuit. Set a reference, move the jumper at A9 back to D8 and save a new circuit in **Lab book**. The initial save is private. Stop the service, restart it and open the same URL to retrieve it.
4. Choose **Share challenge** on the save. Review the disclosure before enabling public access by link. Paste the URL into a different browser profile on the same computer. A private window also works while it remains open. Repair the fault and select **Check circuit**. Refresh the owner's book to see the count.
5. Choose **Link & privacy → Make private**. New opens and checks with that link now fail. Already loaded or exported copies remain with the recipient. Use JSON export for a circuit that needs to travel to another machine.

A saved circuit is a wiring snapshot. Opening one enters Design. Run history, tool state, probe positions and lesson identity stay outside the snapshot. Use Replay to export a sequence of moves. Only checks made from Guided lessons can add lesson milestones.

## Restore, compare and keep edits

- **Offline** in a standalone file means that file never contacts the lab. Choose Export, open the local service in a browser, then Import the JSON. Use **Save new** for a private snapshot. Private progress, active probe positions, cookies and access links are excluded from the board export.
- **Server online** reflects the last successful service contact. While the connected page is visible and the book is closed, it checks the book index every 15 seconds and on returning to the tab. This reads metadata only. A connection loss clears the check mark, keeps the current circuit editable and leaves the last known revision visible. If a write was interrupted, use **Lab book → Refresh** before retrying. Export before reloading if the profile expired.
- **Saved r1** means this board matches the private first revision. **Edited r1** means the current wiring differs. Undoing to the saved state restores the saved label. **By link** marks a shared revision. Updating it revokes the link. **Revision conflict** means the saved revision changed or disappeared. Refresh, then **Save new** under a distinct name to preserve both versions, or **Open** the current saved version to discard the unsaved edit. A stale tab cannot overwrite a newer save.
- **Simulated** is the default meter state. **Check circuit** requests a fresh calculation. A verified mark requires a balanced server result, no model warning, a matching reference when present, any assigned probe task complete, and agreement with the current browser reading within 10⁻⁹ V or A. For a design without a reference the mark checks the calculation only. A different board, COM, red pin, exercise or lost connection invalidates the mark. A recorded lesson reading is separate from a saved design. Verification applies to the simplified model only.

## How a check works

`book.js` requests a local session and sends a version 2 board to `service.js`. Only the service entry point loads this controller. The standalone HTML and the file entry point make no API requests. Opening the lab book never saves the live wiring automatically.

The HTTP handler authenticates the cookie, validates the envelope and assigns the computation to one of two Node worker threads. The worker in `assessment.js` validates the board independently of the browser, including part values, occupied holes, reference structure, switch state and model size. Lesson checks bind the reference, component IDs, order, size and values to a canonical lesson. Shared checks use the server's saved reference. A caller cannot claim completion by sending a different goal, a voltage, or a grade.

The worker runs the same deterministic DC and search engine as the browser. It additionally traverses an adjacency list of named strips, reconstructs terminal multisets, checks reachability, evaluates branch laws at the returned potentials, and checks current at both supply terminals and every other net. Each proposed route is replayed against occupied contacts and checked by this independent traversal. These checks help detect inconsistencies in the common engine. The separate analytical and bisection comparisons are in [BENCHMARK.md](BENCHMARK.md).

For a matched lesson the server assigns actual test points on the submitted board. Electrically equivalent holes count. In the bridge lesson, measuring one net against itself also gives 0 V, so the service requires both distinct R5 nets. The service verifies a submitted state. It cannot prove who made the moves or whether the user consulted an answer.

## Reproducible guided experiments

When a guided probe task succeeds, the worker also evaluates a closed-form reference for that lesson. Both the computed voltage and current must match the independent calculation within 10⁻¹⁰ V and 10⁻¹⁰ A respectively. SQLite keeps the last successful record for each lesson in its existing measurement JSON. Earlier saved readings without a record remain readable. Repeat the measurement to obtain an export. A subsequent failed or wiring-only check leaves the last successful measurement intact.

The [example](docs/First-light.json) uses the versioned `faraday-experiment-v1` format. It contains a zero-based lesson number, a flat array of pin addresses in canonical component order, red and black contacts (V1− for default COM), voltage in volts and source current in amperes. The fixed lesson supplies part IDs, values, reference and dimensions. The record contains no profile, share capability, timestamp or claimed grade. Experiment files are distinct from board imports, move histories and general diagnostic exports.

A read-only review sends this record to the worker. It rebuilds the placements, rejects duplicate or invalid contacts and noncanonical fields, checks reference topology, probe nets, branch laws and node balance, and compares both claimed values against the recomputed quantities with the same absolute tolerances. The teacher sees fresh calculations and net changes from the original lesson. The review leaves saved work, progress and solve counts untouched. This is a consistency check. The file is editable and does not authenticate a student or document the exact edit history.

The LED comparison solves (supply − V) / R = (V − 1.8) / 20 + V / 10⁸ on the forward branch, including modeled leakage. The divider uses a resistance ratio, parallel loads use summed branch currents, and the balanced bridge uses equal midpoint voltages. These five formulas apply only to the fixed lessons. Custom designs retain normal DC, graph and balance checks.

## HTTP contract

All paths below start with `/api`. Use the exact printed origin. Send `X-Faraday: bench-v1` on every request, an Origin matching the service on writes, and JSON with a known content length on non-GET methods. The app keeps its HttpOnly cookie in the browser. It also echoes the non-secret profile tag from session initialization in `X-Faraday-Profile` to prevent a stale tab from writing after profile replacement. A tag alone cannot authenticate a request.

| Method and path | Request | Result |
|---|---|---|
| POST /session | `{}` | Initialize or reopen the browser's profile, returning expiry, saves and progress |
| GET /book | — | Current private index and lesson milestones |
| POST /check | `{board, lesson?, shared?, red?, black?}` | Recomputed readings, errors, netlist, mismatch list, checked repairs and progress. Use a zero-based lesson or shared ID, never both |
| POST /reproduce | Guided experiment JSON | Rechecked measurements, independent result, source before repair, endpoint differences and imbalance. No grade or save is written |
| POST /workspaces | `{name, board}` | 201, private circuit at revision 1 and the updated book |
| GET /workspaces/:id | — | Owner's JSON snapshot |
| PUT /workspaces/:id | `{name, board, revision}` | Replace a matching revision, clear sharing and advance revision |
| DELETE /workspaces/:id | `{revision}` | Remove one save and revoke its link |
| PUT /workspaces/:id/access | `{revision, public}` | Enable a challenge link or revoke it. Advances revision |
| GET /shared/:link | — | Name and board for any session with a live link |
| DELETE /session | `{}` | Delete this profile, its progress, saves and associated links |

The [board format](ENGINEERING.md) uses hole placements as the netlist input. Extracted nets are output. Empty COM uses V1−. Empty red has no sample. HTTP 200 can describe a physical-model fault such as a short, with a null source current and an explanatory error. The repair result distinguishes a certified minimum from a bounded fallback. Export report saves the board, result, check time and worker elapsed milliseconds locally. It omits cookies, owner identity, progress and share links.

Malformed requests return 400. Missing sessions return 401. Origin and host failures return 403. Private or revoked resources return 404. Stale revisions and profile conflicts return 409. Missing length, oversized and unsupported payloads return 411, 413 and 415. Invalid models return 422. Rate and capacity limits return 429. A saturated or interrupted worker can return 503. Refresh before retrying an ambiguous save.

## Storage and trust boundary

- The process binds only to IPv4 loopback and serves an explicit static file list. Database files, server scripts and tests are outside that list. The server sets a restrictive content security policy, disallows framing, sends no CORS permission and uses no-store responses. No external service or runtime AI receives data.
- SQLite defaults to `~/.faraday-live/lab.sqlite`, with WAL and foreign keys enabled. The CLI sets a private file creation mask where supported. Local storage is plaintext. A person with access to the operating-system account, browser profile or database can read data. This is a trusted personal-machine service. Browser cookies are host scoped across ports, so use a trusted loopback environment. Do not expose the process to a network or forward its port.
- Session credentials are 32 random bytes. SQLite stores their SHA-256 digest. Cookies use HttpOnly, SameSite Strict and the API path. Plain loopback HTTP has no TLS. Sessions expire after 30 days with no renewal. At startup and periodically, expired profiles and linked content are removed. Clearing browser cookies loses access. Delete a profile through the lab book to remove its rows immediately. Database deletion is logical and does not guarantee forensic erasure.
- Links use a separate 18-byte random capability. They are unlisted, public to link holders on this service, and never grant owner access. Link fragments are consumed on open. The link exposes the saved name, fault wiring and target to support local hints. Each solving profile contributes at most one count per link. Replacing a circuit, deleting it or revoking a link clears that count. No personal identities are collected.
- A transaction checks ownership and revision after any worker result and before modifying storage. The service also checks shared-link validity again before recording a solve. A losing competing update gets a conflict. Recover by exporting the open board, refreshing the book and reviewing the newer revision.
- The HTTP envelope is limited to 32 KiB, 1,024 visited JSON values and depth eight. Two workers accept eight additional queued checks and a four-second active-job timeout. Model limits are 16 two-terminal parts, up to four LEDs, one 0.1–5 V supply and 300 contacts. Search stops after two endpoint moves or 60,000 candidates and can return a verified fallback.
- The service allows 48 connections, 128 live profiles, 40 saves per profile, 30 new profiles per minute, 120 ordinary API calls per profile per minute and 600 API calls globally per minute. Rate windows are process-local. This is designed for a small local lab, without production hosting, multi-machine credentials, managed backups or public abuse protection.

## Verification

Run `node service_test.js` for HTTP boundaries and persistence. Run `python lab_test.py` for real browser work against a separate service process and `python parity.py` for browser-to-API comparisons. Run `python bundle.py` then `python handoff_test.py` to exercise file transfer, two-tab conflict recovery, restart, two-profile sharing and revocation. The Python tools require Playwright and Chromium. `node endurance.js 1` runs a one-minute process restart exercise. Supply a different duration in minutes for a longer test. Each suite creates a temporary database and discards it after the run.
