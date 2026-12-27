// Loaded only by the loopback service. No network calls in the standalone app.
;(() => {
  const root = document.createElement('dialog')
  root.id = 'ledger'
  root.setAttribute('aria-labelledby', 'bookTitle')
  root.innerHTML = `
    <div class="binding">
     <div class="line"><h2 id="bookTitle">Lab book</h2><button id="shut">Close ×</button></div>
     <div class="bookTabs">
      <button id="shelfTab">Circuits</button>
      <button id="slipTab">Check sheet</button>
      <button id="courseTab">Lessons</button>
     </div>
    </div>
    <div id="paper">
     <p id="bookMessage" role="status"></p>
     <div id="page"></div>
     <p id="bookError" role="alert"></p>
     <div class="line" id="bookBase"><span id="sessionDate"></span><button id="refreshBook">Refresh</button></div>
    </div>`
  document.body.append(root)
  $('tools').insertAdjacentHTML(
    'beforebegin',
    '<button id="bookButton" aria-haspopup="dialog"><span aria-hidden="true"></span>Lab book</button>',
  )
  $('size').insertAdjacentHTML(
    'afterend',
    '<button id="verify" aria-haspopup="dialog">Check circuit</button>',
  )
  const page = $('page')
  let state,
    source,
    share,
    session,
    epoch = 0,
    busy = false,
    active = 'shelf',
    taskBoard = null,
    lastTask = null
  const escapeText = (s) =>
    String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
  const localDate = (t) =>
    new Date(t).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })
  const volts = (v) => (v == null ? '—' : fmt(v) + ' V')
  function mark(text = '') {
    $('bookMessage').textContent = text
  }
  function fail(text = '') {
    $('bookError').textContent = text
    if (text) $('bookError').scrollIntoView({ block: 'nearest' })
  }
  // A check belongs to one exact circuit, exercise and pair of probes. Book
  // metadata can be refreshed without replacing any in-progress wiring.
  let connection = 'pending',
    baseline = null,
    conflict = false,
    certificate = null,
    generation = 0,
    polling = false
  const snapshotKey = () =>
    JSON.stringify([board, probe, black, mode, index, share?.link])
  function display(element, value) {
    if (element.textContent !== value) element.textContent = value
  }
  function status() {
    const link = $('linkState'),
      save = $('saveState'),
      proof = $('proof')
    link.dataset.state = connection
    display(
      link,
      {
        online: 'Server online',
        lost: 'Offline',
        pending: 'Connecting',
        expired: 'Reload profile',
        busy: 'Server busy',
      }[connection],
    )
    const edited = source && baseline !== JSON.stringify(board)
    const label = conflict
      ? 'Revision conflict'
      : source
        ? (edited ? 'Edited' : source.link ? 'By link' : 'Saved') +
          ' r' +
          source.revision
        : share
          ? 'Shared copy'
          : 'Board unsaved'
    display(save, label)
    save.dataset.alert = String(conflict || !!edited)
    $('labState').title = conflict
      ? 'Another tab changed this save. Open Lab book to save a copy or restore the latest revision.'
      : connection !== 'online'
        ? 'Last known revision. Keep the board open or export JSON. Refresh Lab book to reconnect.'
        : source
          ? source.name +
            ' · ' +
            (edited
              ? 'Changes have not been saved.'
              : source.link
                ? 'Public by link on this computer.'
                : 'Private in this browser profile.')
          : 'Save privately using Lab book. No automatic saves.'
    if (
      certificate &&
      (certificate.key !== snapshotKey() || connection !== 'online')
    )
      certificate = null
    display(proof, certificate?.label || 'Simulated')
    proof.dataset.grade = certificate?.grade || 'local'
    proof.title =
      certificate?.detail ||
      'Browser simulation. Use Check circuit to verify the present wiring and probes on the local server.'
  }
  function recordCheck(key, r) {
    const v = probe ? voltage(probe) : dc.amps,
      ref = probe && black ? voltage(black) : 0
    const actual = probe ? r.sample?.volts : r.amps
    const comparable =
      [v, ref, actual].every(Number.isFinite) &&
      (!probe ||
        (r.sample.red === probe && r.sample.black === (black || 'V1−')))
    let label = '✓ Server verified',
      grade = 'verified',
      detail =
        'Server calculation agrees with this simulated ' +
        (probe ? 'voltage.' : 'source current.')
    if (
      r.error ||
      r.matched === false ||
      r.warnings.length ||
      !comparable ||
      Math.abs(v - ref - actual) > 1e-9 ||
      r.check.state !== 'balanced' ||
      (r.task && !r.task.success)
    ) {
      grade = 'review'
      label = r.error
        ? 'DC fault'
        : r.matched === false
          ? 'Mismatch'
          : r.warnings.length
            ? 'Warnings'
            : r.task && !r.task.success
              ? 'Probe due'
              : !comparable
                ? 'No reading'
                : 'Disagree'
      detail = 'Server check · ' + label + '. See Check circuit for details.'
    }
    certificate = { key, label, grade, detail }
    status()
    return key === snapshotKey() && label === 'Disagree'
  }
  document.addEventListener('bench-meter', status)
  status()
  async function api(route, method = 'GET', body, background = false) {
    const ticket = background ? generation : ++generation
    const current = () => ticket === generation
    let response, data
    try {
      response = await fetch('/api/' + route, {
        method,
        headers: {
          'X-Faraday': 'bench-v1',
          ...(state?.profile ? { 'X-Faraday-Profile': state.profile } : {}),
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(12000),
      })
      data = await response.json()
    } catch {
      if (current()) {
        connection = 'lost'
        status()
      }
      throw Error(
        'Cannot confirm the operation. Keep this board open, check the local service, then refresh the book before retrying.',
      )
    }
    if (current()) {
      const expired =
        response.status === 401 ||
        (response.status === 409 && data.error?.startsWith('Profile changed'))
      connection = expired
        ? 'expired'
        : response.status === 429 || response.status >= 500
          ? 'busy'
          : 'online'
      if (expired) certificate = null
      else if (
        source &&
        route.split('/')[1] === source.id &&
        [404, 409].includes(response.status)
      )
        conflict = true
      status()
    }
    if (!response.ok) throw Error(data.error || 'Lab unavailable.')
    return data
  }
  function sync(data, freshBook = true) {
    state = data
    if (freshBook && source)
      conflict =
        data.spaces.find((s) => s.id === source.id)?.revision !==
        source.revision
    status()
    $('sessionDate').textContent =
      'Local profile · expires ' + localDate(state.expires)
    const count = state.progress.filter((x) => x.measurement).length
    $('bookButton').title =
      count + ' of 5 measurements recorded on this browser'
    $('bookButton').dataset.count = count
    $('courseTab').textContent = 'Lessons ' + count + '/5'
  }
  async function connect() {
    const initiate = () => api('session', 'POST', {})
    if (!session)
      session = (
        navigator.locks
          ? navigator.locks.request('faraday-session', initiate)
          : initiate()
      )
        .then((data) => {
          sync(data)
          return true
        })
        .catch((e) => {
          session = null
          throw e
        })
    return session
  }
  function tabView(which) {
    active = which
    for (const name of ['shelf', 'slip', 'course'])
      $(name + 'Tab').setAttribute('aria-pressed', name === which)
    $('paper').scrollTop = 0
    fail()
    mark()
  }
  // Each asynchronous operation belongs to one dialog lifetime. A late reply
  // can never open a circuit over a new board or write into another dialog.
  async function operate(fn) {
    if (busy) return
    busy = true
    const ticket = epoch
    fail()
    root.setAttribute('aria-busy', 'true')
    $('page').inert = true
    try {
      await connect()
      if (ticket !== epoch) return
      await fn(() => ticket === epoch)
    } catch (e) {
      if (ticket === epoch) {
        mark()
        fail(e.message)
      }
    } finally {
      if (ticket === epoch) {
        root.removeAttribute('aria-busy')
        $('page').inert = false
        busy = false
      }
    }
  }
  function open(which) {
    if (!root.open) {
      root.showModal()
      page.replaceChildren()
    }
    if (which === 'slip') return check()
    tabView(which)
    mark('Reading local book…')
    operate(async (alive) => {
      const data = await api('book')
      if (!alive()) return
      sync(data)
      if (which === 'course') course()
      else shelf()
    })
  }
  root.addEventListener('close', () => {
    epoch++
    busy = false
    root.removeAttribute('aria-busy')
    page.inert = false
    openShared()
  })
  $('shut').onclick = () => root.close()
  $('bookButton').onclick = () => open('shelf')
  $('verify').onclick = () => open('slip')
  $('refreshBook').onclick = () => {
    if (!busy) open(active === 'course' ? 'course' : 'shelf')
  }
  for (const name of ['shelf', 'slip', 'course'])
    $(name + 'Tab').onclick = () => {
      if (!busy) open(name)
    }
  document.addEventListener('bench-start', ({ detail }) => {
    if (!detail.reset) {
      share = null
      source = null
    }
    lastTask = null
    certificate = null
    if (!source) {
      baseline = null
      conflict = false
    }
  })
  // A locator only aims the cursor. Students still place both probes.
  $('jump').insertAdjacentHTML(
    'beforebegin',
    '<button id="findPoint" hidden></button>',
  )
  function locateTarget() {
    $('locator')?.remove()
    const find = $('findPoint')
    find.hidden = true
    if (board !== taskBoard) lastTask = null
    if (!lastTask || tool !== 'probe') return
    const needCOM =
      lastTask.black !== 'V1−' &&
      (!black || netFor(black) !== netFor(lastTask.black))
    const address = needCOM ? lastTask.black : lastTask.red
    if (probe && netFor(probe) === netFor(address)) return
    const hole = $('board').querySelector(
      '[data-hole="' + address + '"] circle',
    )
    if (!hole) return
    const x = hole.getAttribute('cx'),
      y = hole.getAttribute('cy')
    $('board').insertAdjacentHTML(
      'beforeend',
      `<g id="locator" pointer-events="none" aria-hidden="true" transform="translate(${x} ${y})">
      <g fill="none" stroke-width="4">
      <circle r="19" stroke="#fff" stroke-width="7"/>
      <circle r="19" stroke="${needCOM ? '#133239' : '#bb341b'}" stroke-dasharray="22 8"/>
      <path d="M-26 0h10M16 0h10" stroke="#133239"/>
      </g></g>`,
    )
    find.dataset.address = address
    find.hidden = false
    find.textContent = 'Find ' + address
    find.onclick = () => {
      cursor = address
      focusCell(cursor)
      recenter()
      notice(
        'Aimed at ' +
          address +
          '. Press Enter or Read' +
          (needCOM ? ', then Pin as COM.' : ', then Check circuit.'),
      )
    }
  }
  document.addEventListener('bench-meter', locateTarget)
  function refreshAssignment() {
    locateTarget()
    if (share) {
      $('title').textContent = share.name
      $('mission').textContent =
        'Repair this shared challenge, then use Check circuit to record your solution.'
    }
    if (mode === 'guided' && !info.issues.length && !dc.error) {
      const verified = state?.progress.some(
        (x) => x.lesson === index && x.measurement,
      )
      $('mission').textContent = lastTask
        ? (lastTask.black === 'V1−'
            ? 'Use V1− for COM. '
            : 'Pin ' + lastTask.black + ' as COM. ') +
          'Probe ' +
          lastTask.red +
          ', then check the circuit again.'
        : verified
          ? 'Measurement recorded. Try another working placement or continue to the next lesson.'
          : 'Wiring matched. Choose Check circuit to get your measurement task.'
      const next = $('next')
      if (next && !verified && !$('logReading')) {
        next.classList.remove('primary')
        next.insertAdjacentHTML(
          'beforebegin',
          '<button id="logReading" class="primary wide">Check circuit & record</button>',
        )
        $('logReading').onclick = () => open('slip')
      }
    } else lastTask = null
  }
  document.addEventListener('bench-render', refreshAssignment)
  function title() {
    return (
      share?.name ||
      source?.name ||
      (mode === 'free' ? 'Untitled circuit' : $('title').textContent)
    )
  }
  function shelf(note = '') {
    status()
    tabView('shelf')
    mark(note)
    page.innerHTML = `
    <section class="saveLeaf">
      <small>${board.parts.length} parts · ${board.size * 10} contacts · ${board.parts[0].v} V</small>
      <h3>Keep this circuit</h3>
      <form id="saveSpace"><label for="spaceName">Circuit name</label>
      <div class="fileLine"><input id="spaceName" maxlength="56" required autocomplete="off"><button class="primary">Save new</button></div></form>
      ${conflict ? '<p class="warn">Revision conflict. Save new to keep these edits separately, or open the latest saved circuit below to replace the board.</p>' : source ? `<button id="revise">Update “${escapeText(source.name)}” · r${source.revision}</button>` : ''}
      <p>Private to this browser profile. Saves include the wiring and reference. Export JSON for a permanent copy.</p>
    </section>
    <div class="line sectionTitle"><h3>Saved circuits</h3><small>${state.spaces.length} / 40</small></div>
    ${
      state.spaces
        .map(
          (s, i) => `<section class="fileRow">
      <div class="line"><strong>${escapeText(s.name)}</strong><small>r${s.revision}</small></div>
      <p>${s.link ? 'Public by link · ' + s.solves + ' solve' + (s.solves === 1 ? '' : 's') : 'Private'} · ${localDate(s.updated)}</p>
      <div class="row">
        <button data-load="${i}">Open</button>
        <button data-access="${i}">${s.link ? 'Link & privacy' : 'Share challenge'}</button>
        <button data-delete="${i}" class="remove">Delete</button>
      </div>
    </section>`,
        )
        .join('') ||
      '<p>No saves yet. Try saving the first broken circuit and turning it into a challenge.</p>'
    }
    <details class="privacy"><summary>Profile & storage</summary><p>SQLite lives on this computer. Anyone using this browser profile can open your book. Clearing cookies removes access. Sessions and their links expire after 30 days. Export anything you want to keep.</p>
    <button id="erase" class="remove">Erase local profile</button></details>`
    $('spaceName').value = title()
    $('saveSpace').onsubmit = (e) => {
      e.preventDefault()
      storeBoard()
    }
    if ($('revise'))
      $('revise').onclick = () => {
        const name = $('spaceName').value
        confirmAction(
          'Replace saved wiring?',
          'This overwrites the saved revision and revokes any existing link. The new revision is private.',
          'Replace revision',
          () => storeBoard(source, name),
        )
      }
    $('erase').onclick = () =>
      confirmAction(
        'Erase this profile?',
        'All saves, progress and links in this profile will be deleted. This cannot be undone.',
        'Erase everything',
        () =>
          operate(async (alive) => {
            await api('session', 'DELETE', {})
            session = null
            state = null
            source = null
            share = null
            baseline = null
            conflict = false
            certificate = null
            status()
            if (!alive()) return
            await connect()
            if (alive()) shelf('Profile erased. A new private book is ready.')
          }),
      )
  }
  function confirmAction(heading, message, label, fn) {
    fail()
    mark()
    page.innerHTML =
      '<section class="confirm"><h3>' +
      escapeText(heading) +
      '</h3><p>' +
      escapeText(message) +
      '</p><div class="row"><button id="cancelBook">Cancel</button><button class="solid" id="proceed">' +
      escapeText(label) +
      '</button></div></section>'
    $('cancelBook').onclick = () => shelf()
    $('proceed').onclick = fn
    $('cancelBook').focus()
  }
  function storeBoard(previous = null, name = $('spaceName').value) {
    const input = { name, board }
    if (previous) input.revision = previous.revision
    operate(async (alive) => {
      const data = await api(
        previous ? 'workspaces/' + previous.id : 'workspaces',
        previous ? 'PUT' : 'POST',
        input,
      )
      if (!alive()) return
      sync(data)
      source = data.spaces.find((s) => s.id === data.id)
      baseline = JSON.stringify(input.board)
      conflict = false
      shelf('Saved privately · revision ' + source.revision)
    })
  }
  function access(s) {
    if (!s.link) {
      confirmAction(
        'Share “' + s.name + '”?',
        'Anyone with the link on this local service can see the saved name, circuit and reference. Solutions count once per profile. Copies can be kept after revocation. Only a valid, unsolved challenge can be shared.',
        'Make public by link',
        () => visibility(s, true),
      )
      return
    }
    mark()
    page.innerHTML = `<section class="confirm"><small>Public by link</small><h3>${escapeText(s.name)}</h3>
      <p>Open this URL in another browser profile on the same computer. The loopback service must be running.</p>
      <label>Local challenge URL<input readonly id="challengeURL"></label>
      <div class="row"><button class="primary" id="copyURL">Copy link</button><button id="revoke">Make private</button><button id="backShelf">Back</button></div>
      <p>Revoking the link clears its solve count. Previously downloaded copies are unaffected.</p></section>`
    $('challengeURL').value = location.origin + '/#challenge=' + s.link
    $('copyURL').onclick = async () => {
      $('challengeURL').select()
      try {
        await navigator.clipboard.writeText($('challengeURL').value)
        mark('Link copied.')
      } catch {
        mark('Copy the selected address manually.')
      }
    }
    $('revoke').onclick = () => visibility(s, false)
    $('backShelf').onclick = () => shelf()
  }
  function visibility(s, publish) {
    operate(async (alive) => {
      const data = await api('workspaces/' + s.id + '/access', 'PUT', {
        revision: s.revision,
        public: publish,
      })
      if (!alive()) return
      sync(data)
      const latest = data.spaces.find((x) => x.id === s.id)
      if (source?.id === latest.id && source.revision === s.revision) {
        source = latest
        conflict = false
        status()
      }
      if (publish) access(latest)
      else shelf('Link revoked. Only this profile can open the saved circuit.')
    })
  }
  page.addEventListener('click', (e) => {
    const btn = e.target.closest('button')
    if (!btn || busy) return
    const { load, access: accessIndex, delete: remove } = btn.dataset
    if (accessIndex != null) access(state.spaces[+accessIndex])
    if (load != null) {
      const s = state.spaces[+load]
      confirmAction(
        'Open “' + s.name + '”?',
        'This replaces the current board and undo history. The saved copy stays in your book.',
        'Open circuit',
        () =>
          operate(async (alive) => {
            const snapshot = await api('workspaces/' + s.id)
            if (!alive()) return
            start(snapshot.board, 'free')
            source = snapshot
            baseline = JSON.stringify(board)
            conflict = false
            status()
            root.close()
            notice(
              'Opened ' +
                snapshot.name +
                ' · use Lab book to update this save.',
            )
          }),
      )
    }
    if (remove != null) {
      const s = state.spaces[+remove]
      confirmAction(
        'Delete “' + s.name + '”?',
        'Deleting this revision also revokes its link. The open board stays on the bench.',
        'Delete save',
        () =>
          operate(async (alive) => {
            const data = await api('workspaces/' + s.id, 'DELETE', {
              revision: s.revision,
            })
            if (!alive()) return
            sync(data)
            if (source?.id === s.id) {
              source = null
              baseline = null
              conflict = false
            }
            shelf('Save deleted.')
          }),
      )
    }
  })

  // This view only consumes server-derived values. Files go to the bounded
  // worker before any labels or probe positions are shown to the reviewer.
  function experimentPage(study, reviewed = false) {
    tabView('course')
    const {
      record,
      expected,
      changes,
      initialAmps,
      initialError,
      maxError,
      task,
    } = study
    const n = record.lesson + 1
    const name = lessons[record.lesson][0]
    const start = initialError ? 'Short' : currentText(initialAmps * 1000)
    const finish = currentText(record.amps * 1000)
    const probes = record.red + ' − ' + record.black
    const measured = volts(record.volts)
    const moves = changes.map((c) => c.pin + '   ' + c.from + ' → ' + c.to)
    const subtitle = reviewed ? 'File reproduced' : 'Measurement recorded'
    const compare = [
      ['Probe difference', measured, volts(expected.volts)],
      ['Source current', finish, currentText(expected.amps * 1000)],
    ]
    const note =
      'Rechecks the final wiring and probes. This file cannot establish authorship or the sequence of edits.'
    page.innerHTML = `<section class="slip experiment">
      <div class="line"><small>EXP / 0${n}</small><small class="stamp">✓ ${subtitle}</small></div>
      <h3 tabindex="-1" id="studyTitle">${name}</h3>
      <div class="samplePlate">
        <small>RED ${record.red} &nbsp; − &nbsp; COM ${record.black}</small>
        <strong>${measured}</strong>
        <span>Source &nbsp; ${start} → ${finish}</span>
      </div>
      <h4>Changes from the starting circuit</h4>
      <div class="deltas">${moves.map((s) => '<div>' + s + '</div>').join('')}</div>
      <h4>Why the reading fits</h4>
      <p>${expected.reason}</p><code>${expected.formula}</code>
      <table aria-label="Solver and independent calculation"><thead><tr><th scope="col">Quantity</th><th scope="col">Solver</th><th scope="col">Formula</th></tr></thead>
      <tbody>${compare.map(([title, v, w]) => '<tr><th scope="row">' + title + '</th><td>' + v + '</td><td>' + w + '</td></tr>').join('')}</tbody></table>
      <p class="finePrint">Largest node imbalance &nbsp; ${maxError.toExponential(2)} A</p>
      <div class="row"><button id="exportExperiment" class="primary">Experiment JSON ↓</button><button id="teacherReport">Text report ↓</button></div>
      <p class="finePrint">${note}</p><button id="backCourse">Back to lessons</button>
    </section>`
    $('exportExperiment').onclick = () =>
      download(record, 'Faraday-experiment-0' + n + '.json')
    $('teacherReport').onclick = () => {
      const lines = [
        'Faraday-Live   /   Guided experiment 0' + n,
        '',
        name,
        task,
        '',
        subtitle,
        'Virtual DC model   /   ' + probes + '   ' + measured,
        'Source current   ' + start + ' → ' + finish,
        initialError || '',
        'Final placement changes from the lesson start',
        ...moves,
        '',
        'Comparison   /   solver   /   independent formula',
        ...compare.map((row) => row.join('   /   ')),
        expected.formula,
        expected.reason,
        'Largest node imbalance   ' + maxError.toExponential(2) + ' A',
        '',
        'Reproduce with Lab book → Lessons → Recheck file using the accompanying experiment JSON.',
        note,
        'No hardware measurement or safety assessment.',
      ]
      download(lines.join('\n'), 'Faraday-report-0' + n + '.txt', 'text/plain')
    }
    $('backCourse').onclick = course
    // A pending operation makes the contents inert until its finally block.
    requestAnimationFrame(() => {
      if (root.open && document.activeElement !== $('studyTitle'))
        $('studyTitle')?.focus({ preventScroll: true })
    })
  }
  function reproduce(read) {
    operate(async (alive) => {
      mark('Rebuilding the circuit and checking the measurements…')
      const record = await read()
      if (!alive()) return
      const data = await api('reproduce', 'POST', record)
      if (alive()) experimentPage(data, true)
    })
  }
  function course() {
    tabView('course')
    page.innerHTML = `<h3>Measurement record</h3>
      <p>Repair the circuit, then check the assigned probes. Open Evidence to export a completed experiment.</p>
      <form class="reviewFile" id="reviewForm">
      <label for="reviewFile">Reproduce an experiment</label>
      <p class="finePrint">Choose experiment JSON. Rechecking leaves your board and lesson record unchanged.</p>
      <input type="file" accept=".json" required id="reviewFile">
      <button>Recheck file</button></form>
      <ol class="records">${lessons
        .map(([name], lesson) => {
          const row = state.progress.find((x) => x.lesson === lesson)
          const m = row?.measurement
          return `<li class="${m ? 'measured' : row ? 'wired' : ''}">
        <div><small>0${lesson + 1} / ${m ? 'Measured' : row ? 'Wired' : 'Open'}</small>
        <h3>${name}</h3><p>${m ? escapeText(m.red + ' − ' + m.black + ' · ' + volts(m.volts)) : row ? 'Probe reading still needed' : 'No verified circuit yet'}</p>${m?.record ? '<button data-study="' + lesson + '">Evidence</button>' : ''}</div>
        <button data-lesson="${lesson}">${row ? 'Retry' : 'Start'}</button></li>`
        })
        .join('')}</ol>
      <p>Starting a lesson resets the board. Save your wiring first.</p>`
    $('reviewForm').onsubmit = (e) => {
      e.preventDefault()
      const file = $('reviewFile').files[0]
      reproduce(async () => {
        if (!file || file.size > 32768)
          throw Error('Choose experiment JSON up to 32 KiB.')
        try {
          return JSON.parse(await file.text())
        } catch {
          throw Error('Cannot read this experiment. Choose valid JSON.')
        }
      })
    }
    for (const button of page.querySelectorAll('[data-study]')) {
      const record = state.progress.find(
        (s) => s.lesson === +button.dataset.study,
      ).measurement.record
      button.onclick = () => reproduce(() => record)
    }
    for (const button of page.querySelectorAll('[data-lesson]'))
      button.onclick = () => {
        guided(+button.dataset.lesson)
        root.close()
      }
  }
  function check() {
    tabView('slip')
    page.innerHTML = ''
    mark('Checking the netlist and current balance…')
    certificate = null
    status()
    const key = snapshotKey()
    const input = { board, red: probe, black }
    if (mode === 'guided') input.lesson = index
    if (share) input.shared = share.link
    operate(async (alive) => {
      const report = await api('check', 'POST', input)
      if (!alive()) return
      mark()
      sync({ ...state, progress: report.progress }, false)
      const r = report.result
      const disagreement = recordCheck(key, r)
      const route = r.repair?.plans[0]
      const heading = r.task?.feedback
        ? 'Check probe placement'
        : disagreement
          ? 'Reading differs from browser'
          : r.error
            ? 'DC unresolved'
            : r.matched == null
              ? 'Free circuit'
              : !r.matched
                ? 'Connection fault'
                : r.task?.success
                  ? 'Reading verified'
                  : 'Wiring verified'
      const task = r.task
      if (task) {
        taskBoard = board
        lastTask = task.success ? null : task
        refreshAssignment()
        if (task.success) {
          $('logReading')?.remove()
          $('next')?.classList.add('primary')
        }
      }
      const step = task && !task.success
      const challenge = mode === 'challenge' && level < 2
      const lines = [
        ['Source', r.amps == null ? '—' : currentText(r.amps * 1000)],
        ['Absorbed power', r.watts == null ? '—' : fmt(r.watts * 1000) + ' mW'],
        [
          'Nets',
          r.nets.length + (r.floating ? ' · ' + r.floating + ' floating' : ''),
        ],
        [
          'Max imbalance',
          r.check.maxError == null
            ? '—'
            : r.check.maxError.toExponential(2) + ' A',
        ],
        [
          'Pair differences',
          r.matched == null ? 'No reference' : r.issues.length,
        ],
      ]
      if (r.sample)
        lines.push([
          r.sample.red + ' − ' + r.sample.black,
          volts(r.sample.volts),
        ])
      page.innerHTML = `<section class="slip">
        <div class="line"><small>LOCAL DC TEST / ${r.supply} V</small><small class="elapsed">${report.ms.toFixed(1)} ms</small></div>
        <h3>${heading}</h3>
        <p>${escapeText(title())}</p>
        ${r.error ? '<p class="warn">' + escapeText(r.error) + '</p>' : ''}
        ${r.warnings.map((w) => '<p class="warn">' + escapeText(w) + '</p>').join('')}
        <dl>${lines.map(([k, v]) => '<div><dt>' + escapeText(k) + '</dt><dd>' + escapeText(v) + '</dd></div>').join('')}</dl>
        ${
          route
            ? `<div class="routeNote"><small>${r.repair.minimum ? 'Minimum endpoint edits' : 'Limited search · route length only'} / ${route.steps.length}</small>
        <p>${r.repair.tested.toLocaleString()} candidates tested. ${challenge ? 'Use the hints in Diagnose to reveal the edits.' : route.steps.map((m) => m.pin + ' · ' + m.from + ' → ' + m.to).join(' / ')}</p>
        ${challenge ? '' : '<button id="usePlan">Trace first route</button>'}</div>`
            : ''
        }
        ${
          task
            ? `<section class="nextTest"><small>${step ? 'Wiring saved / probe task' : 'Measurement saved'}</small>
        <p>${task.text}</p>${task.feedback ? '<p class="warn">' + escapeText(task.feedback) + '</p>' : ''}${step ? '<b>Red ' + task.red + ' · COM ' + task.black + '</b><p>Equivalent contacts count. Then select Check circuit again.</p><button id="tryTest">Go to probes</button>' : '<div class="row"><button class="primary" id="showStudy">View evidence</button><button id="showCourse">Lesson record</button></div>'}</section>`
            : ''
        }
        ${share && r.matched && !r.error ? '<p>Solution counted once for this profile.</p>' : ''}
        <details><summary>Terminal list</summary>${r.nets.map((n, i) => '<p>N' + (i + 1) + ' · ' + volts(n.volts) + '<br>' + n.pins.join(' · ') + '</p>').join('')}</details>
        <p class="finePrint">Topology checked by graph traversal. Current balance uses the simulated DC voltages. No hardware safety assessment.</p>
        <button id="saveReport">Export report ↓</button></section>`
      window.getSelection()?.removeAllRanges()
      if ($('showCourse')) $('showCourse').onclick = course
      if ($('showStudy'))
        $('showStudy').onclick = () => experimentPage(r.experiment)
      if ($('tryTest'))
        $('tryTest').onclick = () => {
          root.close()
          $('measure').click()
          if (task.black === 'V1−' && black) $('ground').click()
          lastTask = task
          if (!probe && !$('findPoint').hidden) {
            cursor = $('findPoint').dataset.address
            pinControls()
            recenter()
          }
          notice(
            'Red ' +
              task.red +
              ' · COM ' +
              task.black +
              ' · then Check circuit.',
          )
          $('mat').scrollIntoView({ block: 'nearest' })
        }
      if ($('usePlan'))
        $('usePlan').onclick = () => {
          root.close()
          $('debug').click()
          preview(route.steps)
          notice(
            'Verified route · ' +
              route.steps.map((s) => s.from + ' → ' + s.to).join(' / '),
          )
          $('mat').scrollIntoView({ block: 'nearest' })
        }
      $('saveReport').onclick = () =>
        download(
          {
            kind: 'faraday-check-v1',
            board,
            at: report.at,
            ms: report.ms,
            result: r,
          },
          'Faraday-check.json',
        )
    })
  }
  function openShared() {
    const match = location.hash.match(/^#challenge=([a-zA-Z0-9_-]{24})$/)
    if (!match || root.open || $('dialog').open) return
    // Consume only a link we can process. A link entered above an existing
    // dialog stays pending until the user dismisses that dialog.
    history.replaceState(null, '', location.pathname)
    root.showModal()
    tabView('shelf')
    page.innerHTML = ''
    mark('Opening challenge…')
    const link = match[1]
    operate(async (alive) => {
      const data = await api('shared/' + link)
      if (!alive()) return
      confirmAction(
        data.name,
        'This replaces your current wiring with a public challenge. Solve it and use Check circuit to count your profile once.',
        'Play challenge',
        () => {
          index = -1
          start(data.board, 'challenge')
          share = { name: data.name, link }
          status()
          refreshAssignment()
          root.close()
          notice(
            'Shared challenge · ' +
              share.name +
              ' · Check circuit to record a solution.',
          )
        },
      )
    })
  }
  $('dialog').addEventListener('close', openShared)
  window.addEventListener('hashchange', openShared)
  // Avoid overwriting open dialog rows or racing a foreground operation.
  async function refreshStatus() {
    if (
      document.hidden ||
      busy ||
      root.open ||
      polling ||
      !state ||
      connection === 'expired'
    )
      return
    polling = true
    const ticket = generation
    try {
      const data = await api('book', 'GET', undefined, true)
      if (ticket === generation && !busy && !root.open) sync(data)
    } catch {
      /* api() has already marked the connection status. */
    } finally {
      polling = false
    }
  }
  setInterval(refreshStatus, 15000)
  document.addEventListener('visibilitychange', refreshStatus)
  window.addEventListener('focus', refreshStatus)
  connect().catch(() => {})
  openShared()
})()
