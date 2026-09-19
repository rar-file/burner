#!/usr/bin/env python3
"""End-to-end: load Burner in Chromium, open the fixture signup page, check the
in-page offer card appears, drive the real popup's Autofill button, and assert
the form got filled correctly — including the address and employer fields.

Two patches are applied to the extension copy used here:
  * host_permissions for 127.0.0.1 — activeTab (the production grant for the
    popup path) needs a real toolbar click, which automation can't produce.
  * the offer card's shadow root is switched to "open" so Playwright can reach
    inside it. In production it stays closed, precisely so pages can't.
Everything else is identical to what ships.
"""
import http.server
import json
import os
import re
import shutil
import sys
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent.parent
# Scratch space for the patched extension copy, the browser profile and the
# screenshots this run produces. Honours TMPDIR so sandboxes can redirect it.
SCRATCH = Path(os.environ.get("BURNER_E2E_DIR") or Path(tempfile.gettempdir()) / "burner-e2e")

def build_test_extension():
    ext = SCRATCH / "extension"
    if ext.exists():
        shutil.rmtree(ext)
    shutil.copytree(ROOT / "extension", ext)
    manifest = json.loads((ext / "manifest.json").read_text())
    manifest["host_permissions"] = ["http://127.0.0.1/*", "<all_urls>"]
    (ext / "manifest.json").write_text(json.dumps(manifest, indent=2))
    content = (ext / "content.js").read_text()
    patched = content.replace("attachShadow({ mode: 'closed' })", "attachShadow({ mode: 'open' })")
    assert patched != content, "shadow-root patch did not apply — did the call change?"
    (ext / "content.js").write_text(patched)
    return ext

def serve_fixtures():
    handler = lambda *a, **kw: http.server.SimpleHTTPRequestHandler(
        *a, directory=str(ROOT / "test"), **kw)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv

def main():
    ext = build_test_extension()
    srv = serve_fixtures()
    port = srv.server_address[1]
    # a fresh browser profile each run: extension storage lives in there, and a
    # remembered card dismissal from last run would hide the card under test
    profile = SCRATCH / "profile"
    if profile.exists():
        shutil.rmtree(profile)
    profile.mkdir(parents=True, exist_ok=True)
    failures = []
    def check(name, ok):
        print(f"  {'PASS' if ok else 'FAIL'}  {name}")
        if not ok:
            failures.append(name)

    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(profile),
            channel="chromium",  # full chromium's new headless; headless_shell can't load extensions
            headless=True,
            args=[
                f"--disable-extensions-except={ext}",
                f"--load-extension={ext}",
            ],
        )
        try:
            sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
            ext_id = sw.url.split("/")[2]
            print(f"extension loaded: {ext_id}")

            page = ctx.new_page()
            page.goto(f"http://127.0.0.1:{port}/signup.html")

            # --- the in-page offer card ------------------------------------
            card = page.locator('[data-burner=offer]')
            expect(card).to_be_attached(timeout=10000)
            expect(card.locator(".title")).to_have_text("Use a burner identity?")
            card_name = card.locator(".name").inner_text()
            card_mail = card.locator(".mail").inner_text()
            print(f"offer card: {card_name} <{card_mail}>")
            check("card offers a name", bool(card_name.strip()))
            check("card offers an email", "@" in card_mail)
            card.locator(".expand").click()
            expect(card.locator(".row")).not_to_have_count(0)
            page.wait_for_timeout(450)
            page.screenshot(path=str(SCRATCH / "offer-card.png"))

            # shuffling from the card swaps the identity in place
            card.locator(".shuffle").click()
            page.wait_for_timeout(600)
            check("card shuffle changes identity", card.locator(".name").inner_text() != card_name)

            # dismissing is remembered, so no card on reload
            card.locator(".btn.ghost").click()
            expect(card).not_to_be_attached(timeout=4000)
            page.reload()
            page.wait_for_timeout(2200)
            check("dismiss is remembered", page.locator('[data-burner=offer]').count() == 0)

            # --- no false positives on a plain login form -------------------
            login = ctx.new_page()
            login.goto(f"http://127.0.0.1:{port}/login.html")
            login.wait_for_timeout(2500)
            check("no card on a login page", login.locator('[data-burner=offer]').count() == 0)
            login.close()

            # --- the popup --------------------------------------------------
            popup = ctx.new_page()
            popup.add_init_script("""
              if (chrome?.tabs?.query) {
                const orig = chrome.tabs.query.bind(chrome.tabs);
                chrome.tabs.query = async (q) => {
                  const tabs = await orig({});
                  const hit = tabs.filter(t => t.url && t.url.startsWith('http'));
                  return hit.length ? hit : orig(q);
                };
              }
            """)
            popup.goto(f"chrome-extension://{ext_id}/popup/popup.html")
            expect(popup.locator("#site")).to_have_text("127.0.0.1")
            expect(popup.locator("#fields .row")).to_have_count(17)  # one row per FIELD_SPECS entry
            email_before = popup.locator("#pc-mail").inner_text()
            print(f"persona email: {email_before}")
            popup.screenshot(path=str(SCRATCH / "popup.png"))

            # determinism across popup reloads
            popup.reload()
            expect(popup.locator("#pc-mail")).not_to_be_empty()
            check("deterministic across reloads",
                  popup.locator("#pc-mail").inner_text() == email_before)

            # --- the actual product action ----------------------------------
            popup.click("#fill")
            expect(popup.locator("#status")).to_contain_text("Filled", timeout=8000)
            print(f"popup status: {popup.locator('#status').inner_text()}")

            v = lambda sel: page.eval_on_selector(sel, "el => el.value")
            for name, ok in {
                "first name":     v("[name=fname]") != "",
                "last name":      v("[name=lname]") != "",
                "email":          "@" in v("[name=email]"),
                "confirm email":  v("[name=email_confirm]") == v("[name=email]"),
                "email matches persona": v("[name=email]") == email_before,
                "username":       len(v("#username")) >= 4,
                "password len":   len(v("[name=password]")) == 16,
                "confirm pass":   v("[name=password_repeat]") == v("[name=password]"),
                "phone":          any(c.isdigit() for c in v("[type=tel]")),
                "dob day":        v("[name=dob_day]") != "",
                "dob month":      v("[name=dob_month]") != "",
                "dob year":       int(v("[name=dob_year]") or 0) in range(1970, 2006),
                "date input":     v("[name=bday]").count("-") == 2,
                "gender radio":   page.eval_on_selector_all(
                                      "[name=gender]", "els => els.some(e => e.checked)"),
                "street address": bool(re.match(r"^\d+ \w", v("[name=address1]"))),
                "city":           v("[name=city]") != "",
                "state select":   v("[name=state]") != "",
                "zip":            bool(re.fullmatch(r"\d{5}", v("[name=zip]"))),
                "country select": v("[name=country]") == "US",
                "company":        v("[name=company]") != "",
                "job title":      v("[name=jobtitle]") != "",
                "tos untouched":  not page.eval_on_selector("[name=tos]", "el => el.checked"),
            }.items():
                check(name, ok)

            page.screenshot(path=str(SCRATCH / "filled-form.png"), full_page=True)

            # --- editing, shuffling, history --------------------------------
            popup.click("#edit-toggle")
            city_row = popup.locator("#fields .row").filter(has_text="City").locator("input")
            city_row.fill("Testville")
            city_row.blur()
            popup.wait_for_timeout(400)
            check("edit is kept", popup.locator("#pc-tag").inner_text().startswith("1"))
            popup.reload()
            popup.wait_for_timeout(400)
            edited_city = popup.locator("#fields .row").filter(has_text="City").locator(".v").inner_text()
            check("edit survives reload", edited_city == "Testville")
            popup.screenshot(path=str(SCRATCH / "popup-edited.png"))

            popup.click("#shuffle")
            popup.wait_for_timeout(400)
            check("shuffle changes persona", popup.locator("#pc-mail").inner_text() != email_before)
            check("shuffle drops the edit", popup.locator("#pc-tag").is_hidden())

            # --- profiles ----------------------------------------------------
            popup.click('.seg[data-view=profiles]')
            popup.click("#new-profile")
            popup.fill("#editor-name", "Alter Ego")
            first = popup.locator("#editor-fields .row").filter(has_text="First name").locator("input")
            first.fill("Ada")
            popup.locator("#editor-fields .row").filter(has_text="Last name").locator("input").fill("Lovelace")
            popup.locator("#editor-fields .row").filter(has_text="Email").locator("input").fill("ada@example.com")
            popup.click("#editor-save")
            expect(popup.locator("#profiles-list .entry")).to_have_count(1)
            check("profile saved", popup.locator("#profiles-list .d").inner_text() == "Alter Ego")
            popup.locator("#profiles-list .pin").click()
            popup.wait_for_timeout(300)
            popup.click('.seg[data-view=persona]')
            popup.wait_for_timeout(300)
            check("pinned profile drives the identity",
                  popup.locator("#pc-name").inner_text() == "Ada Lovelace")
            popup.click('.seg[data-view=profiles]')
            popup.screenshot(path=str(SCRATCH / "popup-profiles.png"))

            # "Save As" hands the current identity to the profile editor
            popup.click('.seg[data-view=persona]')
            popup.click("#to-profile")
            popup.wait_for_timeout(300)
            seeded = popup.locator("#editor-fields .row").filter(
                has_text="First name").locator("input").input_value()
            check("Save As prefills the editor", seeded != "")
            popup.click("#editor-cancel")

            popup.click('.seg[data-view=sites]')
            expect(popup.locator("#sites-list .entry")).to_have_count(1)
            check("sites history recorded", True)
            popup.screenshot(path=str(SCRATCH / "popup-sites.png"))

            popup.click('.seg[data-view=settings]')
            popup.wait_for_timeout(250)
            popup.screenshot(path=str(SCRATCH / "popup-settings.png"))
        finally:
            ctx.close()
            srv.shutdown()

    if failures:
        print(f"\nE2E FAILED: {failures}")
        sys.exit(1)
    print("\nE2E: all checks passed")
    print(f"screenshots in {SCRATCH}")

if __name__ == "__main__":
    main()
