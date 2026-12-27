"""Offline transfer, live check validity, stale edits and cross-profile restore.
Run python bundle.py first. No external origin or permanent profile used.
"""
import json
import os
import tempfile
from pathlib import Path
from time import monotonic

from playwright.sync_api import expect, sync_playwright
from lab_test import LocalLab


def run(browser, lab, folder):
    start = monotonic()
    errors, external, requests = [], [], []
    profile = browser.new_context(viewport=dict(width=1366, height=940))
    original = profile.new_page()
    other = profile.new_page()
    guest = browser.new_page(viewport=dict(width=390, height=844), has_touch=True,
                             is_mobile=True, reduced_motion='reduce')
    base = lab.start()
    for page in (original, other, guest):
        page.set_default_timeout(7500)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: requests.append(r.url) if r.url.startswith('http') else None)
        page.on('request', lambda r: external.append(r.url) if r.url.startswith('http')
                and not r.url.startswith(base + '/') else None)

    def read(page, selector, value):
        expect(page.locator(selector)).to_have_text(value)

    def move(page, *pins):
        for pin in pins:
            page.click('[data-hole="' + pin + '"]')

    def save(page, name):
        page.fill('#spaceName', name)
        page.press('#spaceName', 'Enter')
        expect(page.locator('#bookMessage')).to_contain_text('revision 1')
        read(page, '#saveState', 'Saved r1')

    def restore(page, name):
        page.click('#bookButton')
        page.locator('.fileRow').filter(has_text=name).locator('[data-load]').click()
        page.click('#proceed')
        expect(page.locator('#hint')).to_contain_text('Opened ' + name)

    def export(page):
        with page.expect_download() as event:
            page.click('#save')
        return Path(event.value.path()).read_bytes()

    # The standalone artifact remains completely independent of the service.
    original.goto(Path('Faraday-Live.html').resolve().as_uri())
    read(original, '#linkState', 'Offline')
    assert original.locator('#verify,#bookButton').count() == 0
    move(original, 'D8', 'A8')
    transfer = Path(folder) / 'from-file.json'
    transfer.write_bytes(export(original))
    assert not requests
    original.goto(base)
    read(original, '#linkState', 'Server online')
    original.click('#open')
    original.set_input_files('#file', transfer)
    expect(original.locator('textarea')).to_have_value(transfer.read_text())
    original.click('form button.primary')
    assert transfer.read_bytes() == export(original)
    read(original, '#saveState', 'Board unsaved')
    original.click('#bookButton')
    save(original, 'Original')
    original.click('#shut')
    original.click('#verify')
    original.wait_for_selector('#usePlan')
    original.click('#usePlan')
    read(original, '#proof', 'Mismatch')
    expect(original.locator('[data-preview="0"]')).to_have_attribute('aria-pressed', 'true')
    for width, height in [(390, 844), (1366, 940)]:
        original.set_viewport_size(dict(width=width, height=height))
        expect(original.locator('#mat #meter' if width < 500 else 'aside #meter')).to_be_visible()
        for _ in range(2):
            original.click('#zoom')
            expect(original.locator('#route')).to_have_count(1)
            expect(original.locator('[data-preview="0"]')).to_have_attribute('aria-pressed', 'true')
    other.goto(base)
    restore(other, 'Original')
    read(other, '#saveState', 'Saved r1')
    move(original, 'A8', 'B9')
    read(original, '#saveState', 'Edited r1')
    read(original, '#proof', 'Simulated')
    original.press('#undo', 'Enter')
    read(original, '#saveState', 'Saved r1')
    original.press('#redo', 'Enter')
    original.click('#measure')
    move(original, 'E9')
    original.click('#verify')
    original.wait_for_selector('#saveReport')
    original.click('#shut')
    read(original, '#proof', '✓ Server verified')
    original.click('#hold')
    read(original, '#proof', 'Simulated')
    move(original, 'A1')
    for width, height in [(390, 844), (1366, 940)]:
        original.set_viewport_size(dict(width=width, height=height))
        expect(original.locator('#mat #meter' if width < 500 else 'aside #meter')).to_be_visible()
        read(original, '#readout', 'A1 − E9 · 1.414 V')
    read(original, '#jumpBtn', 'Read')
    original.click('#ground')
    original.click('#verify')
    original.wait_for_selector('#saveReport')
    original.click('#shut')
    read(original, '#proof', '✓ Server verified')
    move(original, 'C7')
    read(original, '#proof', 'Simulated')

    # Two live copies of r1. Keep the second confirmation open during the
    # winning update, which forces the actual revision guard to arbitrate.
    move(other, 'A8', 'D8')
    other.click('#bookButton')
    other.click('#revise')
    original.click('#bookButton')
    original.click('#revise')
    original.click('#proceed')
    read(original, '#saveState', 'Saved r2')
    original.click('#shut')
    with other.expect_response(lambda r: r.request.method == 'PUT') as race:
        other.click('#proceed')
    assert race.value.status == 409
    read(other, '#saveState', 'Revision conflict')
    other.click('#refreshBook')
    expect(other.locator('.saveLeaf')).to_contain_text('Revision conflict')
    assert not other.locator('#revise').count()
    save(other, 'Fork')
    other.click('#shut')
    fork = export(other)
    winner = export(original)
    assert json.loads(fork) != json.loads(winner)
    original.click('#verify')
    original.wait_for_selector('#saveReport')
    original.click('#shut')
    read(original, '#proof', '✓ Server verified')
    original.bring_to_front()
    lab.stop()
    stopped = monotonic()
    expect(original.locator('#linkState')).to_have_text('Offline', timeout=21000)
    noticed = round((monotonic() - stopped) * 1000)
    read(original, '#proof', 'Simulated')
    assert export(original) == winner
    restart = monotonic()
    assert lab.start() == base
    original.click('#bookButton')
    expect(original.locator('.fileRow')).to_have_count(2)
    read(original, '#linkState', 'Server online')
    elapsed = round((monotonic() - restart) * 1000)
    original.click('#shut')
    original.reload()
    restore(original, 'Original')
    read(original, '#saveState', 'Saved r2')
    assert export(original) == winner
    restore(original, 'Fork')
    assert export(original) == fork
    original.click('#bookButton')
    original.locator('.fileRow').filter(has_text='Fork').locator('[data-access]').click()
    original.click('#proceed')
    url = original.input_value('#challengeURL')
    read(original, '#saveState', 'By link r2')
    guest.goto(url)
    guest.tap('#proceed')
    read(guest, '#saveState', 'Shared copy')
    guest.tap('#bookButton')
    guest.wait_for_selector('#spaceName')
    assert not guest.locator('.fileRow').count()
    guest.tap('#shut')
    for pin in ('D8', 'A9'):
        guest.select_option('#letter', pin[0])
        guest.select_option('#column', pin[1:])
        guest.tap('#contact')
    guest.tap('#verify')
    expect(guest.locator('.slip')).to_contain_text('counted')
    guest.tap('#shut')
    read(guest, '#proof', '✓ Server verified')
    original.click('#revoke')
    read(original, '#saveState', 'Saved r3')
    guest.tap('#verify')
    expect(guest.locator('#bookError')).to_contain_text('private')
    read(guest, '#proof', 'Simulated')
    assert not errors and not external, (errors, external)
    print(json.dumps(dict(file_http=0, same_bytes=True, stale_put=race.value.status,
                          idle_outage_detected_ms=noticed,
                          revisions_restored=[2, 1], cli_restart_to_list_ms=elapsed,
                          browsers=1, profiles=2, revocation='recheck denied',
                          elapsed_s=round(monotonic() - start, 2))))


if __name__ == '__main__':
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as folder:
        lab = LocalLab(folder)
        browser = pw.chromium.launch(executable_path=os.getenv('CHROME'))
        try:
            run(browser, lab, folder)
        finally:
            browser.close()
            lab.stop()
