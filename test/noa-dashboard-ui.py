"""Offline UI smoke test. All network responses are synthetic or local files."""
import os
import secrets
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ASSETS = {"noa-dashboard.html", "assets/noa/dashboard.js", "assets/noa/dashboard.css"}
STAMP = "2026-01-01T08:00:00Z"


def fixture():
    def row(channel, cost):
        return {
            "channel": channel, "contacts": 2, "paid": 1, "checkout": 2,
            "economics": {
                "cutoff": STAMP, "target_ils": 60, "leads": 2, "buyers": 1, "new_buyers": 1,
                "paid_orders": 1, "checkouts": 2, "completed": 1, "unmatched": 0,
                "spend_ils": cost, "cpl_ils": cost / 2, "cost_per_order_ils": cost,
                "cac_ils": cost, "within_target": cost <= 60, "lead_to_paid_pct": 50,
                "checkout_to_paid_pct": 50,
            },
        }

    site = row("site_ad", 70)
    site.update(contacts=4, paid=2, checkout=4)
    site["economics"].update(leads=4, buyers=2, new_buyers=2, paid_orders=2,
                             checkouts=4, completed=2, spend_ils=140)
    return {
        "flights": [{"channel": "site_ad", "campaign": "fixture", "starts_at": "2026-01-01T06:00:00Z",
                     "ends_at": STAMP, "metrics_at": STAMP, "spend_ils": 140}],
        "routes": [site, row("site_ad_a", 60), row("site_ad_b", 80)],
        "generated_at": STAMP, "traffic": [],
    }


def check(browser, width):
    report = fixture()
    errors = []

    def serve(route):
        path = urlsplit(route.request.url).path.lstrip("/")
        if path == "api/noa/dashboard":
            return route.fulfill(status=401)
        if path == "api/admin/summary":
            return route.fulfill(json=report)
        if path in ASSETS:
            return route.fulfill(path=ROOT / path)
        route.fulfill(status=204)

    page = browser.new_page(viewport={"width": width, "height": 820})
    page.set_default_timeout(5000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/*", serve)
    page.goto("https://front.test/noa-dashboard.html")
    arms = page.locator("#armCosts")
    arms.locator("tr").first.wait_for()
    assert arms.locator("tr").nth(1).locator("td").all_inner_texts() == ["ביעד", "מעל היעד"]
    assert "50%" in arms.inner_text()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    page.get_by_text("תקרת רכישה לפי 30 הימים הראשונים", exact=True).click()
    result = page.locator("#acquisitionResult")
    assert "אין תקרה" in result.inner_text()
    page.locator("#acqCustomers").fill("2")
    page.locator("#acqRevenue").fill("1000")
    page.locator("#acqCosts").fill("800")
    assert "100 ₪" in result.inner_text()
    assert "הזן הוצאות מדיה" in result.inner_text()
    page.locator("#acqSpend").fill("180")
    assert "עלות גיוס בפועל 90 ₪" in result.inner_text()
    assert "יתרה אחרי רכישה והפקה 20 ₪" in result.inner_text()
    page.locator("#acqSpend").fill("200.01")
    assert "חסר לאיזון 0.01 ₪" in result.inner_text()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    page.locator("[data-view=market]").click()
    page.locator("#marketScope").select_option("orders")
    assert "גרסת אתר ב׳" in page.locator("#marketMetrics").inner_text()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    page.locator("[data-view=overview]").click()
    for arm in report["routes"][1:]:
        arm["economics"].update(spend_ils=None, cpl_ils=None, cac_ils=None,
                                cost_per_order_ils=None, within_target=None)
    page.locator("#refresh").click()
    arms.get_by_text("חסרה הוצאה", exact=True).first.wait_for()
    assert arms.locator("tr").first.locator("td").all_inner_texts() == ["—", "—"]
    assert "50%" in arms.inner_text()
    assert all(word not in page.locator("body").inner_text() for word in ["NaN", "Infinity"])
    report.update(fixture())
    report["flights"].append(dict(report["flights"][0], channel="wa_ad", campaign="wa",
                                  has_arms=True, experiment="fixture", starts_at="2026-01-01T06:10:00Z"))
    report["routes"].extend([dict(row, channel=row["channel"].replace("site_", "wa_"))
                             for row in report["routes"]])
    page.locator("#refresh").click()
    page.get_by_text("סרטון מול מסלול · ארבעת תאי הניסוי", exact=True).wait_for()
    assert arms.locator("tr").nth(1).locator("td").all_inner_texts() == ["ביעד", "ביעד", "מעל היעד", "מעל היעד"]
    page.get_by_text("לכל המספרים, כולל עלות לפנייה", exact=True).click()
    assert "הפעלה בפועל" in page.locator("#comparison").inner_text()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    report.update(flights=[], routes=[], issue="activation", sync=dict(state="access_required", started_at="2026-01-01T07:00:00Z"), currency="ILS", target_ils=60,
                  registered=[dict(arm=arm, ad=str(100000000000000000+i), campaign="100000000000000010", spend_ils=None)
                              for i, arm in enumerate(["wa_ad_a", "site_ad_a", "wa_ad_b", "site_ad_b"])])
    page.locator("#refresh").click()
    page.get_by_text("ממתינים לאימות ההפעלה", exact=False).wait_for()
    assert page.locator("#report").is_hidden()
    assert "72" in page.locator("#notice").inner_text()
    assert page.locator("#registeredAds tr").count() == 4
    assert page.locator("#registeredAds td:last-child").all_inner_texts() == ["טרם דווח"]*4
    assert "חסרה הרשאת קריאה" in page.locator("#syncState").inner_text()
    assert "60 ₪" in page.locator("#registrationGoal").inner_text()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    report["sync"]["state"]="waiting"
    for index, ad in enumerate(report["registered"]):
        ad["pending"]=dict(since="2026-01-01", until="2026-01-02",spend_ils=None if index else "0.00")
    page.locator("#refresh").click()
    page.get_by_text("אין סכום בדוח מטא", exact=True).first.wait_for()
    costs=page.locator("#registeredAds td:last-child").all_inner_texts()
    assert "0 ₪" in costs[0] and "מחוץ לחישוב הניסוי" in costs[0]
    assert costs[1:]==["אין סכום בדוח מטא"]*3
    assert "4 מתוך 4" in page.locator("#syncState").inner_text()
    report.update(flights=fixture()["flights"], routes=fixture()["routes"])
    report.pop("issue")
    report["sync"].update(state="access_required", ads_manager_at=STAMP)
    for ad in report["registered"]:
        ad.pop("pending")
        ad.update(spend_ils=20, impressions=135)
    page.locator("#refresh").click()
    page.get_by_text("540 חשיפות", exact=False).wait_for()
    assert "מנהל המודעות" in page.locator("#registrationNote").inner_text()
    assert "חסרה הרשאת קריאה" in page.locator("#syncState").inner_text()
    assert page.locator("#registeredAds").get_by_text("135 חשיפות",exact=True).count()==4
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    assert not errors, errors
    page.close()


def check_view_link(browser, width):
    # Synthetic key only. Never connect this browser to a real account.
    key = secrets.token_urlsafe(32)
    requests, errors = [], []
    enabled = True
    origin = "https://front.test"
    page = browser.new_page(viewport={"width": width, "height": 820})
    page.set_default_timeout(5000)
    page.on("pageerror", lambda exc: errors.append(str(exc)))

    def serve(route):
        req = route.request
        path = urlsplit(req.url).path.lstrip("/")
        headers = req.all_headers()
        requests.append((path, headers.get("authorization")))
        assert key not in req.url and key not in headers.get("referer", "")
        assert req.method == "GET"
        if path == "api/noa/dashboard":
            cookie = "__Secure-front_noa_view=" + key
            if enabled and headers.get("authorization") == "Bearer " + key:
                return route.fulfill(json=fixture(), headers={"Set-Cookie": cookie +
                    "; Path=/api/noa/dashboard; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000"})
            if enabled and cookie in headers.get("cookie", ""):
                return route.fulfill(json=fixture())
            return route.fulfill(status=401)
        assert "authorization" not in headers
        if path == "api/admin/summary":
            return route.fulfill(status=401)
        if path == "admin":
            return route.fulfill(path=ROOT / "admin.html")
        if path == "noa-dashboard":
            return route.fulfill(path=ROOT / "noa-dashboard.html", headers={
                "Content-Security-Policy": "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'"})
        if path in ASSETS:
            return route.fulfill(path=ROOT / path)
        route.fulfill(status=204)

    page.route("**/*", serve)
    page.goto(origin + "/noa-dashboard#view=" + key)
    page.locator("#readOnly").wait_for()
    assert page.url == origin + "/noa-dashboard"
    assert page.locator("#report").is_visible()
    assert page.locator("#adminDetail").is_hidden() and page.locator("#adminLink").is_hidden()
    assert not page.evaluate("document.cookie || sessionStorage.length || localStorage.length")
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    page.locator("#refresh").click()
    page.locator("#refresh:enabled").wait_for()
    page.reload()
    page.locator("#readOnly").wait_for()
    page.goto(origin + "/admin?next=noa")
    page.locator("#readOnly").wait_for()
    assert page.url == origin + "/noa-dashboard"
    assert [a for p,a in requests if p == "api/noa/dashboard"] == ["Bearer "+key, None, None, None]
    assert not any(p.startswith("api/admin/") for p,_ in requests)
    enabled = False
    page.locator("#refresh").click()
    page.locator("#signIn").wait_for()
    assert page.locator("#report").is_hidden() and page.locator("#registration").is_hidden()
    assert "#view=" not in page.url
    assert not errors, errors
    page.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        for width in (360, 1280):
            check(browser, width)
            check_view_link(browser, width)
            print(f"Dashboard passed at {width}px")
        browser.close()
