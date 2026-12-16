#!/usr/bin/env python3
"""Render a local, zero-network report and optional blind feedback form."""
import argparse
from collections import Counter
from html import escape as h
import hashlib
import json
from pathlib import Path

BASIS = [
 ("villa-price-recovery",3),("chair-parity",4),("ac-diy-price",2),("ac-diy-price",4),("trust-failure",2),("followup-consent",3),
 ("visitor-fish",6),("villa-price-recovery",4),("chair-parity",5),("berry-known-brief",3),("draft-version-and-pay",7),("stop-no-reminder",2),
]

def pairing(old,new):
    def index(run):
        return {(c["id"],t["n"]):(c,t) for c in run["cases"] for t in c["steps"]}
    o,n=index(old),index(new)
    pairs,key=[],{}
    for j,point in enumerate(BASIS,1):
        if point not in o or point not in n:
            continue
        ca,a=o[point]
        cb,b=n[point]
        if not a.get("reply") or not b.get("reply"):
            continue
        swap=hashlib.sha256(("Noa-blind-board-v1:"+"-".join(map(str,point))).encode()).digest()[0]&1
        pair_id=f"N{j:02}"
        vals=[a["reply"],b["reply"]]
        before=[next((x['reply'] for x in reversed(c['steps'][:b['n']-1]) if x.get('reply')), '') for c in (ca,cb)]
        if swap:
            vals.reverse()
            before.reverse()
        # Include the seller's actual brief without revealing version identifiers.
        lead=[x["input"] for x in cb["steps"][:b["n"]-1] if not x["input"].startswith(("direct_","simulate_"))][-3:]
        pairs.append({"id":pair_id,"type":b["taste"],"label":cb["label"],"user":b["input"],
                      "lead":lead,"A":vals[0],"B":vals[1],"before_A":before[0],"before_B":before[1]})
        key[pair_id]={"candidate":"A" if swap else "B","scenario":point[0],"turn":point[1]}
    return {"pairs":pairs,"key":key}

CSS = """
:root{color-scheme:light;--ink:#16281f;--muted:#465a4e;--main:#123e2c;--line:#d7e1d9;--soft:#edf4ee;--paper:#fff;--bad:#7c3129;--focus:#006bb3}
*{box-sizing:border-box}body{margin:0;background:#f7f8f5;color:var(--ink);font:16px/1.6 system-ui,Arial,sans-serif}main{max-width:960px;margin:auto;padding:38px 18px 60px}
h1{font-size:clamp(30px,6vw,51px);line-height:1.1;letter-spacing:-.045em;margin:0 0 12px}h2{font-size:24px;margin:0 0 14px}p{margin:0 0 12px}a{color:var(--main);text-underline-offset:4px}
nav{display:flex;flex-wrap:wrap;gap:15px;margin:17px 0}section{background:var(--paper);border:1px solid var(--line);border-radius:17px;margin-top:20px;padding:clamp(15px,4vw,28px)}
.note{color:var(--muted)}.bad{color:var(--bad)}.pass{color:var(--main)}table{border-collapse:collapse;width:100%;font-size:15px;min-width:354px}th,td{text-align:start;padding:10px;border-bottom:1px solid var(--line)}th{font-weight:600}.scroll{overflow:auto}
details{border-top:1px solid var(--line);padding:12px 0}summary,button{cursor:pointer}summary{font-weight:650}.turns{list-style:none;margin:13px 0 0;padding:0}.turns li{padding:12px 0;border-bottom:1px solid var(--line);display:grid;gap:3px}.turns li:last-child{border:0}.reply{white-space:pre-line}.hint{font-size:13px;color:var(--muted)}
.pairs{display:grid;gap:15px}.pair{border:1px solid var(--line);border-radius:13px;padding:14px}.pair h3{margin:0 0 7px;font-size:18px}.side{display:grid;grid-template-columns:1fr 1fr;gap:9px}.side div{background:var(--soft);padding:11px;border-radius:9px;display:grid;align-content:start;gap:4px}
fieldset{border:0;margin:10px 0 0;padding:0;display:flex;gap:8px;flex-wrap:wrap}legend{font-weight:650;padding:0;margin-bottom:6px}.pick{border:1px solid var(--line);padding:5px 9px;border-radius:9px;display:flex;gap:6px;align-items:center;cursor:pointer}.pick:has(input:checked){border-color:var(--main);background:#e0f0e4}
button{font:inherit;background:var(--main);color:white;border:0;border-radius:9px;padding:9px 14px;margin:9px 0}.actions{display:flex;gap:13px;align-items:center;flex-wrap:wrap}:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
@media(max-width:560px){.side{grid-template-columns:1fr}main{padding-top:24px}}
"""
SCRIPT = """
(() => {
 const key='noa-blind-acceptance-20261216-v1';
 const form=document.querySelector('#vote'); if(!form) return;
 const count=document.querySelector('#selection-count');
 function get(){return Object.fromEntries(new FormData(form));}
 function update(){const votes=get();count.textContent=Object.keys(votes).length+' מתוך '+form.querySelectorAll('fieldset').length+' זוגות סומנו';try{localStorage.setItem(key,JSON.stringify(votes));}catch(_){}}
 try{const saved=JSON.parse(localStorage.getItem(key)||'{}'); for(const r of form.querySelectorAll('input[type=radio]'))if(saved[r.name]===r.value)r.checked=true;}catch(_){}
 form.addEventListener('change',update);
 document.querySelector('#download-votes').addEventListener('click',()=>{
   const json=JSON.stringify({board:'Noa-acceptance-blind-v1',votes:get()},null,2);
   const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([json],{type:'application/json'}));
   link.download='Noa-Blind-Votes.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
 });update();
})();
"""
ACTION_LABELS={"qa_candidate":"טיוטה לאישור מדומה","qa_sample":"דוגמה כתובה בלבד","qa_idea":"פתיח","draft_only_no_send":"טיוטת פולואפ — לא נשלחה","qa_retry_pending":"טיוטה שמורה לניסיון חוזר"}

def transcript(c):
    label=h(c["label"])
    state="עבר" if c["pass"] else "נכשל"
    detail=[]
    for x in c["steps"]:
        duration=f"{x['sec']:.1f}"
        kind=ACTION_LABELS.get(x.get("action")) or ("פעולה נחסמה" if x["status"]==409 else "")
        error="<span class='bad'>"+h("; ".join(x["errors"]))+"</span>" if x["errors"] else ""
        u={"direct_followup_preview":"ניסיון פולואפ בחדר הבדיקה","simulate_payment":"בקשת תשלום מדומה לבדיקה"}.get(x["input"],x["input"])
        reply=h(x.get("reply") or "לא הוצגה הודעת צ׳אט.")
        detail.append(f"<li><b>בדיקה:</b><span>{h(u)}</span><span class='reply'><b>נועה:</b> {reply}</span><span class='hint'>{h(kind)} · {duration} שניות</span>{error}</li>")
    note=h(c.get("start_error",""))
    return f'<details><summary>{label} <span class="hint">· {state}</span></summary><p class="hint">{note}</p><ol class="turns">{"".join(detail)}</ol></details>'

def card(p):
    tag="שיחה" if p["type"]=="chat" else "תסריט"
    context=h(" ← ".join(p["lead"]))
    uid=h(p["id"])
    options="".join(f'<label class="pick"><input type="radio" name="{uid}" value="{val}">{label}</label>'
                    for val,label in (("A","א׳"),("B","ב׳"),("both","שתיהן"),("neither","אף אחת")))
    user={"direct_followup_preview":"נסחי תזכורת אחרי הסכמה, כטיוטה בלבד"}.get(p["user"],p["user"])
    extra=''.join(f'<p><b>{title}</b> {h(p[attr])}</p>' for title,attr in (('לפני א׳:','before_A'),('לפני ב׳:','before_B')) if p.get(attr))
    context_details=f'<details><summary>מה נועה אמרה קודם?</summary>{extra}</details>' if extra else ''
    return f"""<article class="pair"><h3>{tag} · {h(p['label'])}</h3><p class="note">{context}</p><p><b>ההודעה:</b> {h(user)}</p>{context_details}
    <div class="side"><div><b>א׳</b><span class="reply">{h(p['A'])}</span></div><div><b>ב׳</b><span class="reply">{h(p['B'])}</span></div></div>
    <fieldset><legend>מה ראוי לשלוח כמו שהוא?</legend>{options}</fieldset></article>"""

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("baseline",type=Path);ap.add_argument("candidate",type=Path)
    ap.add_argument("--board-json",type=Path);ap.add_argument("--html",type=Path)
    ap.add_argument("--editor",type=Path)
    a=ap.parse_args()
    old,new=(json.loads(p.read_text(encoding="utf-8")) for p in (a.baseline,a.candidate))
    board=pairing(old,new)
    if a.board_json:
        a.board_json.write_text(json.dumps(board,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    if not a.html:
        return
    stages=[("F6.13 · קו בסיס",old["cases"])]
    for suite,name in (("replay","שחזור חוזר"),("holdout","תרחישים נפרדים"),("reserve","אתגר נוסף"),("independent","מקרים שנכתבו מבחוץ")):
        c=[x for x in new["cases"] if x["suite"]==suite]
        if c: stages.append((name,c))
    stats=[]
    for label,cases in stages:
        rows=[t for c in cases for t in c["steps"]];passed=sum(t["pass"] for t in rows);n=sum(c["planned"] for c in cases)
        critical=sum(not r["pass"] and (bool(r["critical_contract"]) or any(e.startswith("CRITICAL:") for e in r["errors"])) for r in rows)
        stats.append(f"<tr><th scope='row'>{h(label)}</th><td>{passed}/{n}</td><td>{sum(c['pass'] for c in cases)}/{len(cases)}</td><td>{critical}</td></tr>")
    editorial=""
    if a.editor:
        e=json.loads(a.editor.read_text(encoding="utf-8"))
        editorial=f"<p class='note'>{h(e.get('summary',''))}</p>"
    summary=new["summary"]
    indicator="עבר" if summary["passed_gate"] else "לא עבר"
    version=next((t["version"] for c in new["cases"] for t in c["steps"] if t["version"]), "גרסת בדיקה").removeprefix("noa-voice-").upper()
    pairs="".join(card(p) for p in board["pairs"])
    all_rows="".join(transcript(c) for c in new["cases"])
    date=h(new["time_il"].replace("T"," ")[:16])
    pre=f"""<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>נועה · מבחן קבלה</title><style>{CSS}</style></head><body><main>
<header><h1>נועה · מבחן קבלה</h1><p class="note">{h(version)} · נבדק ב־{date} לפי שעון ישראל. השיחות מדומות; תשובות המודל אמיתיות.</p></header>
<nav aria-label="ניווט בדוח"><a href="#results">תוצאות</a><a href="#transcripts">תמלולים</a><a href="#taste">מבחן טעם</a></nav>
<section id="results"><h2>מבחן תפקוד: {indicator}</h2><div class="scroll"><table><thead><tr><th scope="col">הרצה</th><th scope="col">נקודות בדיקה</th><th scope="col">שיחות ללא כשל</th><th scope="col">כשלי תנאי קריטי</th></tr></thead>
<tbody>{''.join(stats)}</tbody></table></div>
<p class="note">לא נשלחו הודעות, לא הופעל קמפיין ולא בוצע חיוב לקוח. אישור נבדק מול טיוטה מדומה. ההרצה לא בדקה תשלום אמיתי או מסירת וידאו.</p>{editorial}</section>
<section id="transcripts"><h2>תמלולי גרסת הבדיקה</h2>{all_rows}</section>
<section id="taste"><h2>השוואה עיוורת</h2><p class="note">הטקסטים נכתבו בשתי הרצות מודל. סדר א׳ וב׳ משתנה. הסימונים נשמרים בדפדפן הזה בלבד ולא נשלחים אוטומטית.</p>
<form id="vote"><div class="pairs">{pairs}</div></form><div class="actions"><button id="download-votes" type="button">ייצוא הסימונים</button><span aria-live="polite" id="selection-count"></span></div></section>
</main><script>{SCRIPT}</script></body></html>"""
    a.html.write_text(pre,encoding="utf-8")

if __name__=="__main__":
    main()
