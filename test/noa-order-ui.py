"""Offline UI smoke test for Noa's payment page. All network responses are synthetic or local files."""
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
HEADLINE = "זה הרגע שבו אתה מפסיק להתלבט ומתחיל להיראות גדול."
SUB = "אישרת את התסריט. 590\u00a0₪, ואני מתחילה הפקה."
CONFIG = {"environment": "production", "product": "noa_590", "amount": "590.00", "currency": "ILS", "test_mode": False,
          "delivery_time": "7 ימי עסקים מרגע ההזמנה", "checkout_open": True, "service_updates": True,
          "consent_mode": "opt_in", "page_protocol": 2}


def order(**changes):
    return {"order_id": "FR-TEST-1234", "product": "noa_590", "amount": 590, "currency": "ILS", "status": "created",
            "paid": False, "refunded": False, "noa_draft_approved": True,
            "brief": {"approved_script": "חם לך?\nזה לא אני. זה המזגן שלך."}, "contact": {"phone": "0501234567"}, **changes}


def open_page(browser, url, checkout, width=390, height=664):
    """checkout: the answer to the WhatsApp link, or a status code when the link is refused."""
    errors, saved = [], []

    def serve(route):
        target = urlsplit(route.request.url)
        path = target.path.lstrip("/")
        if target.netloc != "front.test":
            return route.abort()
        if path == "api/config":
            return route.fulfill(json=CONFIG)
        if path == "api/whatsapp/checkout":
            return route.fulfill(status=checkout, json={"error": "not_found"}) if isinstance(checkout, int) else route.fulfill(json=checkout)
        if path == "api/noa/prepare":
            saved.append(route.request.post_data_json)
            return route.fulfill(json={"saved": True})
        if path.startswith("api/"):
            return route.fulfill(json={})
        file = ROOT / ("noa-order.html" if path == "noa-order" else path)
        route.fulfill(path=file) if file.is_file() else route.fulfill(status=404)

    page = browser.new_page(viewport={"width": width, "height": height})
    page.set_default_timeout(5000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/*", serve)
    page.goto("https://front.test" + url)
    return page, errors, saved


def box(page, selector):
    return page.locator(selector).bounding_box()


def check_payable(browser, width, height):
    page, errors, saved = open_page(browser, "/noa-order#w=link", {"order_id": "FR-TEST-1234", "token": "tok", "order": order()}, width, height)
    page.locator("#details").wait_for()
    assert page.locator("#heading").inner_text().replace("\n", " ") == HEADLINE
    assert page.locator(".pay-sub").inner_text().replace("\n", " ") == SUB
    button = page.locator("#pay-now")
    assert button.inner_text() == "לשלם 590\u00a0₪" and button.is_enabled()
    # The payment button is whole inside the first screen, and nothing scrolls sideways.
    rect = box(page, "#pay-now")
    assert rect["y"] > 0 and rect["y"] + rect["height"] <= height, rect
    assert rect["height"] >= 60 and rect["width"] >= width - 48
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    assert page.locator(".pay-noa img").evaluate("img => img.complete && img.naturalWidth > 0")
    assert page.locator("#status").inner_text() == ""
    assert page.locator(".order-card").is_hidden()
    # The button leads to the details, and the details lead to payment on this same page.
    button.click()
    page.wait_for_function("document.activeElement && document.activeElement.name === 'business'")
    page.locator("[name=business]").fill("מוסך האחים כהן")
    page.locator("[name=name]").fill("דני כהן")
    page.locator("[name=email]").fill("dani@example.com")
    page.locator("[name=accepted]").check()
    page.locator("#details button[type=submit]").click()
    page.locator("#pay").wait_for()
    assert page.url.startswith("https://front.test/noa-order#o=FR-TEST-1234")
    assert saved[0]["accepted"] is True and saved[0]["order_id"] == "FR-TEST-1234"
    assert page.locator("#details").is_hidden()
    assert "590" in page.locator("#paytitle").inner_text()
    assert not errors, errors
    page.close()


def check_blocked(browser):
    # A tester's link and the test view show the page, and payment stays shut.
    for url, answer, text in [("/noa-order#w=link", {"test_mode": True}, "זה קישור של שיחת בדיקה. התשלום חסום כאן."),
                              ("/noa-order?test=1", {"test_mode": True}, "זו תצוגת בדיקה. התשלום חסום כאן.")]:
        page, errors, saved = open_page(browser, url, answer)
        page.get_by_text(text, exact=True).wait_for()
        assert page.locator("#pay-now").is_disabled()
        assert page.locator("#details").is_hidden() and page.locator("#pay").is_hidden() and page.locator("#slip").is_hidden()
        assert page.locator("#ppButtons").inner_html() == "" and not saved
        assert not errors, errors
        page.close()
    # A link that no longer opens an order offers the way back to the conversation, and no payment.
    page, errors, saved = open_page(browser, "/noa-order#w=link", 404)
    page.get_by_text("לכתוב לנועה בוואטסאפ", exact=True).wait_for()
    assert page.locator("#pay-now").is_hidden() and page.locator(".pay-sub").is_hidden()
    assert "הקישור להזמנה לא זמין" in page.locator("#status").inner_text()
    page.close()


def check_paid(browser):
    # A paid order keeps the customer view: no payment look, no payment button.
    page, errors, saved = open_page(browser, "/noa-order#w=link", {"order_id": "FR-TEST-1234", "token": "tok", "order": order(status="paid", paid=True)})
    page.get_by_text("התשלום התקבל", exact=True).wait_for()
    assert not page.evaluate("document.documentElement.classList.contains('pay')")
    assert page.locator("#pay-now").is_hidden() and page.locator(".pay-noa").is_hidden()
    assert page.locator("#approved-script").is_visible()
    assert not errors, errors
    page.close()


with sync_playwright() as p:
    browser = p.chromium.launch()
    for size in [(390, 664), (360, 600), (375, 548), (412, 780)]:
        check_payable(browser, *size)
    check_blocked(browser)
    check_paid(browser)
    browser.close()
print("noa order ui ok")
