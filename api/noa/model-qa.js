import { generateNoaReply, writeWorkshopTurn } from '../../lib/noa-agent.js';
import { q } from '../../lib/db.js';
import { json, handle } from '../../lib/util.js';

const cases = {
  price: [{role:'user',content:'כמה עולה סרטון אם אני לא מצטלם?'}],
  opening: [{role:'user',content:'אני בעל מוסך, תני לי פתיחה שתביא אנשים שמזניחים טיפול תקופתי'}],
  objection: [
    {role:'user',content:'אני מוכר בגדי נשים בחנות'},
    {role:'assistant',content:'אכתוב ואצלם סרטון ב־590 ₪. התסריט שלך לאישור מראש.'},
    {role:'user',content:'כבר שילמתי פעם על סרטון וקיבלתי אפס לקוחות. איך אדע שלא אזרוק שוב כסף?'}
  ],
  checkout: [
    {role:'user',content:'אני מוכר כלי נגינה'},
    {role:'assistant',content:'נפתח בגיטרה שנשארה בארון. רוצה שאשלח לך קישור להזמנת הסרטון ב־590 ₪?'},
    {role:'user',content:'כן, שלחי לי קישור לתשלום'}
  ],
  workshop: null
};

// This file is only committed to the isolated QA branch.
export const GET = handle(async request => {
  if (process.env.VERCEL_ENV !== 'preview') return json({error:'not_found'},404);
  const key = new URL(request.url).searchParams.get('case');
  if (!Object.hasOwn(cases,key)) return json({error:'unknown_case'},400);
  const claimed = await q("INSERT INTO rate_limits (bucket,win_start,hits) VALUES ($1,'2026-12-14 00:00:00+00',1) ON CONFLICT DO NOTHING RETURNING hits",['noa-sol-migration-qa-v1:'+key]);
  if (!claimed.length) return json({error:'already_run'},409);
  const start=Date.now();
  const result=key==='workshop'
    ? await writeWorkshopTurn({business_name:'מוסך בדיקה',promote:'טיפול תקופתי לרכב'},{draft:'',turns:[]},'תציעי שני רעיונות מצחיקים שאפשר לצלם מול מצלמה אחת')
    : await generateNoaReply(cases[key]);
  return json({case:key,elapsed_ms:Date.now()-start,result});
});
