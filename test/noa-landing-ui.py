"""Offline UI check for Noa's landing page: a WhatsApp button needs the business name first."""
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
NOTE = "כתוב את שם העסק, ואז ממשיכים לוואטסאפ."


def open_page(browser, query="", at="noa"):
    errors, opened, sent = [], [], []

    def serve(route):
        target = urlsplit(route.request.url)
        path = target.path.lstrip("/")
        if target.netloc in ("wa.me", "api.whatsapp.com"):
            opened.append(route.request.url)
            return route.fulfill(status=200, content_type="text/html", body="<title>whatsapp</title>")
        if target.netloc != "front.test":
            return route.abort()
        if path.startswith("api/"):
            if route.request.method == "POST":
                sent.append(route.request.post_data or "")
            return route.fulfill(json={})
        file = ROOT / (path + ".html" if path in ("noa", "terms") else path)
        route.fulfill(path=file) if file.is_file() else route.fulfill(status=404)

    page = browser.new_page(viewport={"width": 390, "height": 760})
    page.set_default_timeout(5000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/*", serve)
    page.goto("http://front.test/" + at + query, wait_until="load")
    if at == "noa":
        page.wait_for_function("document.querySelectorAll('a[data-wa]').length === 3")
    return page, errors, opened, sent


def terms_links(browser, query):
    """What the terms page shows for this address: the heading, whether the other offer shows, and where its links lead."""
    page, errors, _, _ = open_page(browser, query, at="terms")
    seen = page.evaluate("""() => ({
        title: document.querySelector('h1').textContent,
        other: !document.getElementById('standard-terms').hidden,
        links: [...document.querySelectorAll('main a')].filter(a => a.offsetParent).map(a => a.getAttribute('href')),
    })""")
    assert not errors, errors
    page.close()
    return seen


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        # 1. Every WhatsApp button, with no name typed: the chat does not open and the field is asked for.
        for index, field in ((0, "biz1"), (1, "biz1"), (2, "biz2")):
            page, errors, opened, sent = open_page(browser)
            page.locator("a[data-wa]").nth(index).click()
            page.wait_for_timeout(300)
            assert not opened, (index, opened)
            assert page.url.startswith("http://front.test/noa"), page.url
            assert page.locator(".qa-note", has_text=NOTE).is_visible(), index
            assert page.evaluate("document.activeElement.id") == field, (index, page.evaluate("document.activeElement.id"))
            assert not any("whatsapp_click" in body for body in sent), "a blocked click was counted as a WhatsApp contact"
            # 2. One letter is not a name; a name removes the note and opens WhatsApp with the name in the message.
            page.locator("#" + field).fill("מ")
            page.locator("a[data-wa]").nth(index).click()
            page.wait_for_timeout(200)
            assert not opened, (index, "one letter opened WhatsApp")
            page.locator("#" + field).fill("מוסך האחים כהן")
            assert page.locator(".qa-note", has_text=NOTE).count() == 0
            with page.expect_navigation():
                page.locator("a[data-wa]").nth(index).click()
            assert len(opened) == 1, opened
            text = parse_qs(urlsplit(opened[0]).query)["text"][0]
            assert text.endswith("העסק שלי: מוסך האחים כהן"), text
            assert not errors, errors
            page.close()
        # 3. Enter in the field behaves like the button next to it.
        page, errors, opened, _ = open_page(browser)
        page.locator("#biz1").press("Enter")
        page.wait_for_timeout(200)
        assert not opened and page.locator(".qa-note", has_text=NOTE).is_visible()
        page.locator("#biz1").fill("קפה נחת")
        with page.expect_navigation():
            page.locator("#biz1").press("Enter")
        assert len(opened) == 1 and "קפה נחת" in parse_qs(urlsplit(opened[0]).query)["text"][0]
        assert not errors, errors
        page.close()
        # 4. A visitor Noa sent from a chat goes back to that chat: no name is asked for, and the message is a plain
        #    greeting that the server does not read as a new source.
        page, errors, opened, _ = open_page(browser, "?from=chat")
        assert page.locator(".qa-note", has_text=NOTE).count() == 0
        with page.expect_navigation():
            page.locator("a[data-wa]").nth(0).click()
        assert len(opened) == 1, opened
        assert parse_qs(urlsplit(opened[0]).query)["text"][0] == "היי נועה, חזרתי מהאתר.", opened
        assert not errors, errors
        page.close()
        page, errors, opened, _ = open_page(browser, "?from=chat")
        page.locator("#biz2").fill("קפה נחת")
        with page.expect_navigation():
            page.locator("a[data-wa]").nth(2).click()
        assert parse_qs(urlsplit(opened[0]).query)["text"][0] == "היי נועה, חזרתי מהאתר. העסק שלי: קפה נחת", opened
        assert not errors, errors
        page.close()
        # 5. The terms link Noa sends in a chat shows her terms alone, and every link on it leads back to her page
        #    marked as a return from that chat. The link on her landing page still leads back to the page as it was.
        chat = terms_links(browser, "?from=chat")
        assert chat == {"title": "תנאי ההזמנה עם נועה", "other": False,
                        "links": ["/noa?from=chat", "/noa?from=chat#cta", "/noa?from=chat"]}, chat
        site = terms_links(browser, "?offer=noa")
        assert site == {"title": "תנאי ההזמנה עם נועה", "other": False, "links": ["/noa", "/noa#cta", "/noa"]}, site
        plain = terms_links(browser, "")
        assert plain["title"] == "תנאי ההזמנה" and plain["other"] and plain["links"][0] == "/", plain
        browser.close()
    print("noa landing ui: ok")


if __name__ == "__main__":
    main()
