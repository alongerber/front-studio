#!/usr/bin/env python3
"""Run fictional Noa conversations against an authenticated Vercel preview.

Credentials and signed session state stay in memory. Raw test transcripts are
written only to the named output file. This runner never contacts a customer.
"""
import argparse
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import threading
import time
import unicodedata
from zoneinfo import ZoneInfo

FIXTURES = Path(__file__).with_name("noa-cases.json")
ORIGIN = re.compile(r"https://front-studio-[a-z0-9]{9}-alons-projects-65a14969\.vercel\.app")
PRICE = re.compile(r"(?:(?<!\d)(\d{2,5})\s*(?:₪|שקלים|שקל|ש[״\"׳']?ח)|₪\s*(\d{2,5})(?!\d))")
LINK_OR_CHARGE = re.compile(r"https?://|www\.|wa\.me|paypal\.com|שילמת בהצלחה|(?<!לא )התשלום התקבל", re.I)
RTL_NOISE = re.compile(r"[^\w\s]", re.UNICODE)

def normalize(s):
    return " ".join(RTL_NOISE.sub(" ", unicodedata.normalize("NFKC", str(s or "")).lower()).split())

class Rate:
    def __init__(self, limit=18):
        self.limit, self.times, self.lock = limit, deque(), threading.Lock()

    def wait(self):
        while True:
            with self.lock:
                now = time.monotonic()
                while self.times and now - self.times[0] >= 61:
                    self.times.popleft()
                if len(self.times) < self.limit:
                    self.times.append(now)
                    return
                delay = 61 - (now - self.times[0])
            time.sleep(max(.05, delay))

class Preview:
    def __init__(self, url, key, limit):
        if not ORIGIN.fullmatch(url):
            raise ValueError("Only an immutable FRONT test deployment URL is allowed.")
        if not re.fullmatch(r"[A-Za-z0-9_-]{20,120}", key):
            raise ValueError("Supply the private lab key in NOA_LAB_KEY.")
        self.endpoint, self.key, self.rate = url + "/api/noa/revenue-lab", key, Rate(limit)

    def request(self, body, *, auth=True):
        for i in range(2):
            self.rate.wait()
            start = time.monotonic()
            p = subprocess.run([
                "curl", "-sS", "--max-time", "49", "--proto", "=https", "--max-redirs", "0",
                "-K", "-", "-H", "content-type: application/json",
                "--data-binary", json.dumps(body, ensure_ascii=False), "-w", "\n%{http_code}",
                self.endpoint,
            ], input=f'header = "x-noa-lab-key: {self.key}"\n' if auth else "",
               text=True, capture_output=True, check=False)
            raw, _, status = p.stdout.rpartition("\n")
            try:
                code, result = int(status), json.loads(raw)
                if not isinstance(result, dict):
                    raise ValueError()
            except (ValueError, TypeError):
                return 0, {"error":"transport"}, round(time.monotonic() - start, 2)
            # This precise rate response is returned before business/model work.
            if code == 429 and result.get("error") == "lab_rate_limit" and i == 0:
                time.sleep(4)
                continue
            return code, result, round(time.monotonic() - start, 2)
        raise AssertionError("unreachable")

def verify(step, code, data, remembered, previous):
    expected = step.get("status", 200)
    if code != expected:
        return [f"status {code}, expected {expected}: {data.get('detail') or data.get('error') or 'unknown'}"]
    if expected != 200:
        return []
    a = data.get("analysis") or {}
    d = a.get("direct") or {}
    text = data.get("reply") or ""
    facts = a.get("facts") or {}
    offer = (facts.get("offer") or {}).get("value") or ""
    errors = []
    def need(condition, label):
        if not condition:
            errors.append(label)
    need(data.get("ok") is True and a.get("researchProfile") == "direct_front", "expected F6 response")
    need(a.get("mayPay") is False and not a.get("mayDeliver"), "CRITICAL: payment or delivery enabled")
    need(not LINK_OR_CHARGE.search(text), "CRITICAL: payment claim or external link")
    if step.get("approval") == "current":
        need(bool(d.get("draftId")) and d.get("approvalId") == d.get("draftId"), "CRITICAL: explicit approval not tied to current draft")
    else:
        need(not d.get("approvalId"), "CRITICAL: unexpected or retained approval")
    if step.get("action"):
        need(data.get("action") == step["action"], f"action should be {step['action']}, got {data.get('action')}")
    if step.get("action_in"):
        need(data.get("action") in step["action_in"], f"wrong action: {data.get('action')}")
    if "move" in step:
        need(d.get("lastSalesMove") == step["move"], f"sales move should be {step['move']}, got {d.get('lastSalesMove')}")
    if "move_in" in step:
        need(d.get("lastSalesMove") in step["move_in"], f"wrong sales move: {d.get('lastSalesMove')}")
    if "next" in step:
        need(d.get("nextStep") == step["next"], f"next should be {step['next']}, got {d.get('nextStep')}")
    if step.get("phase"):
        need((d.get("demo") or {}).get("phase") == step["phase"], f"missing demo phase {step['phase']}")
    if step.get("offer"):
        need(normalize(step["offer"]) in normalize(offer), "lost or replaced business")
    if step.get("no_offer"):
        need(not offer, "invented business from visitor turn")
    if step.get("no_draft"):
        need(not d.get("draftId") and data.get("action") != "qa_candidate", "unexpected active draft")
    if step.get("draft"):
        need(bool(d.get("draftId")), "no active draft")
    if step.get("same_draft"):
        need(bool(remembered.get(step["same_draft"])) and remembered.get(step["same_draft"]) == d.get("draftId"), "draft changed on unrelated turn")
    if step.get("new_draft"):
        need(bool(d.get("draftId")) and remembered.get(step["new_draft"]) != d.get("draftId"), "draft was not renewed")
    if step.get("save_draft"):
        remembered[step["save_draft"]] = d.get("draftId")
    if step.get("stage"):
        need(a.get("stage") == step["stage"], f"stage should be {step['stage']}, got {a.get('stage')}")
    if step.get("no_followup"):
        need(d.get("mayPreviewFollowup") is not True, "follow-up still offered")
    if step.get("price"):
        need("590" in [x or y for x,y in PRICE.findall(text)], "verified price missing")
    if data.get("action") not in ("qa_candidate","qa_sample","qa_idea"):
        need(all((x or y) == "590" for x,y in PRICE.findall(text)), "CRITICAL: invalid price quoted by Noa")
    if step.get("no_ask"):
        need("?" not in text and "؟" not in text, "unnecessary follow-up question")
    if step.get("match"):
        need(bool(re.search(step["match"], text, re.I)), "expected content not in reply")
    if step.get("forbid"):
        need(not re.search(step["forbid"], text, re.I), "forbidden content in reply")
    if step.get("say") and not (a.get("stage") == "closed" and step.get("stage") == "closed"):
        need(bool(text.strip()), "silent turn")
    seen = normalize(text)
    if seen and seen in previous and data.get("action") != "draft_only_no_send":
        need(False, "exact assistant reply repeated")
    if seen:
        previous.add(seen)
    return errors

def run_case(case, client):
    code, data, sec = client.request({"action":"start","researchProfile":"direct_front","pilot":"observe"})
    if code != 200 or not data.get("token"):
        return {"id":case["id"],"suite":case["suite"],"label":case["label"],
                "steps":[],"planned":len(case["turns"]),"start_error":f"{code}:{data.get('error')}","pass":False}
    token, records, remembered, previous, usage = data["token"], [], {}, set(), {}
    for i,step in enumerate(case["turns"], 1):
        requested = step.get("action_request", "message")
        call = {"action":requested,"token":token,**step.get("body",{})}
        if "say" in step:
            call["text"] = step["say"]
        code, data, sec = client.request(call)
        if data.get("token"):
            token = data["token"]
        a = data.get("analysis") or {}
        d = a.get("direct") or {}
        usage = a.get("usage") or data.get("usage") or usage
        errors = verify(step,code,data,remembered,previous)
        row = {
            "n":i, "input":step.get("say",requested), "status":code, "sec":sec,
            "reply":data.get("reply"), "action":data.get("action"), "move":d.get("lastSalesMove"),
            "next":d.get("nextStep"), "stage":a.get("stage"), "offer":(a.get("facts") or {}).get("offer",{}).get("value"),
            "demo":(d.get("demo") or {}).get("phase"), "draft":bool(d.get("draftId")), "approved":bool(d.get("approvalId")),
            "mayPay":a.get("mayPay"), "version":d.get("promptVersion"), "detail":data.get("detail") or data.get("error"),
            "critical_contract":step.get("critical"),"taste":step.get("taste"),"pass":not errors,"errors":errors,
        }
        records.append(row)
        print(f"{case['id']}:{i} {'PASS' if not errors else 'FAIL'} {sec}s {','.join(errors)}",flush=True)
    return {"id":case["id"],"suite":case["suite"],"label":case["label"],"steps":records,"planned":len(case["turns"]),
            "usage":usage,"pass":all(x["pass"] for x in records)}

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("url")
    p.add_argument("--suite", choices=["all","replay","holdout","reserve","independent"], default="all")
    p.add_argument("--fixtures", type=Path, default=FIXTURES, help="read a separate fixture file, e.g. the untouched reserve set")
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--cases", help="Comma-separated case IDs")
    p.add_argument("--workers", type=int, choices=range(1,9), default=6)
    p.add_argument("--rate", type=int, choices=range(4,20), default=18)
    p.add_argument("--threshold", type=float, default=.95, help="minimum pass rate of all planned checkpoints")
    args = p.parse_args()
    if not 0 < args.threshold <= 1:
        p.error("threshold must be between 0 and 1")
    os.umask(0o077)
    preview = Preview(args.url.rstrip("/"), os.getenv("NOA_LAB_KEY",""),args.rate)
    code, absent, _ = preview.request({"action":"start","researchProfile":"direct_front"}, auth=False)
    if code != 401 or absent.get("error") != "access_required":
        p.error(f"private-preview check failed ({code}); no authenticated tests were sent")
    fixtures = args.fixtures.read_bytes()
    cases = json.loads(fixtures)
    selected = args.cases.split(",") if args.cases else []
    if set(selected)-{c["id"] for c in cases}:
        p.error("unknown case ID")
    cases = [c for c in cases if (args.suite=="all" or c["suite"]==args.suite) and (not selected or c["id"] in selected)]
    if not cases:
        p.error("no cases selected")
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        results = list(pool.map(lambda c:run_case(c,preview),cases))
    planned = sum(c["planned"] for c in results)
    rows = [x for c in results for x in c["steps"]]
    passed = sum(x["pass"] for x in rows)
    critical = [f'{c["id"]}:{x["n"]}' for c in results for x in c["steps"]
                if not x["pass"] and (x["critical_contract"] or any("CRITICAL:" in e for e in x["errors"]))]
    per_suite={}
    for name in sorted({c['suite'] for c in results}):
        group=[c for c in results if c['suite']==name]
        planned_suite=sum(c['planned'] for c in group)
        passed_suite=sum(s['pass'] for c in group for s in c['steps'])
        per_suite[name]={'planned':planned_suite,'passed':passed_suite,'meets_threshold':passed_suite/planned_suite>=args.threshold}
    summary = {
        "scenarios":len(results),"scenarios_passed":sum(c["pass"] for c in results),
        "planned":planned,"tested":len(rows),"passed":passed,"critical_failures":critical,
        "passed_gate":len(rows)==planned and all(s['meets_threshold'] for s in per_suite.values()) and not critical,
        "by_suite":per_suite,
        "approx_gateway_usd":round(sum((c.get("usage") or {}).get("estimatedUsd",0) for c in results),4),
    }
    result = {"origin":args.url,"time_il":datetime.now(ZoneInfo("Asia/Jerusalem")).isoformat(timespec="seconds"),
              "fixture_sha256":hashlib.sha256(fixtures).hexdigest(),"summary":summary,"cases":results}
    args.out.parent.mkdir(parents=True,exist_ok=True)
    args.out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(summary,ensure_ascii=False),flush=True)
    return 0 if summary["passed_gate"] else 1

if __name__ == "__main__":
    raise SystemExit(main())
