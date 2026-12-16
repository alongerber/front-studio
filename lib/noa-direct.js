/* Preview-only. Creative and sales live in the same response, without commerce side effects. */
import {createHash} from 'node:crypto';
import {MAX_TURNS,PRICE,mergeObservations,responseSchema,shortChat,spokenOnly,view} from './noa-revenue-core.js';
import {infer} from './noa-revenue-gateway.js';
import {DIRECT_PROFILE,DIRECT_MODEL,DIRECT_VERSION,DIRECT_PROMPT,FACT_AUDIT,DIRECT_RULES,NOA_VOICE_BEATS,NOA_DRAFT_CRAFT,DIRECT_DRAFT_PROMPT} from './noa-prompts/direct.js';
import {visitorIntent,pickVisitorReply,VISITOR_SCHEMA,VISITOR_PROMPT,SAMPLE_SCHEMA,SAMPLE_PROMPT} from './noa-direct-visitor.js';

const schema=properties=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const TURN=schema({kind:{type:'string',enum:['chat','question','idea','script']},reply:{type:'string'},
 facts:responseSchema.properties.facts,objection:responseSchema.properties.objection,
 next_step:{type:'string',enum:['none','opening','draft','approve_draft']},
 sales_move:{type:'string',enum:['none','probe_value','probe_scope','probe_diy','probe_trust','show_proof']},
 proof_line:{type:'string'}});
const DRAFT_TURN=schema({...TURN.properties,kind:{type:'string',enum:['script']},alternate:{type:'string'}});
const PRICE_PROOF_TURN=schema({...TURN.properties,price_explanation:{type:'string'}});
const AUDIT=schema({faithful:{type:'boolean'},family_safe:{type:'boolean'},cta_matches:{type:'boolean'}});
const DRAFT_REVIEW=schema({a:AUDIT,b:AUDIT,preferred:{type:'string',enum:['a','b']}});
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/gu,' ').trim();
const briefNoise=new Set('יש לי לנו הם זה זאת את על של עם מה לא כן כבר רק שיש שישנם עושים עושה אומרים אומרות בדרך כלל לקוח לקוחות מתקשר מתקשרים אומרים שואלים עסק'.split(' '));
const briefTokens=s=>normalize(s.replace(/[׳'״"]/gu,'')).split(' ').filter(x=>x.length>=2&&!briefNoise.has(x));
const sameWord=(a,b)=>a===b||(a.length>=3&&b.length>=3&&(a.replace(/^[והשבלמכ]/u,'')===b||b.replace(/^[והשבלמכ]/u,'')===a));
const knownToken=(t,known)=>known.some(k=>sameWord(t,k));
const matchingBrief=(s,known)=>{
 const ts=briefTokens(s);
 return ts.length>0&&ts.every(t=>knownToken(t,known));
};
const concreteFields=new Set(['differentiator','cta','goal']);
const reviseDraft=/לא שנון|לא מצחיק|גנרי|לא חד|חלש מדי|תכתבי מחדש|(?:תשני|תתקני|תשכתבי) (?:לי )?(?:את )?(?:ה?תסריט|הטיוטה|אותו)|(?:יותר|פחות) (?:שנון|נועז|רשמי)/u;
const stopSelling=/^(?:לא תודה|תודה לא|לא מעוניי?[ןנת]|לא מתאים(?: לי)?|זה לא בשבילי|לא עזבי|תפסיקי|די|עזבי|אל תמשיכי|אל תכתבי(?: לי)?|אל תשלחי(?: לי)?|תסירי אותי|תורידי אותי|בואי נעצור)(?: |$)/u;
const defer=/^(?:לא עכשיו|לא כרגע|(?:אני )?אחשוב|אחשוב ואחזור|(?:אני )?אחזור(?: אלייך| אליך)?|נחזור אלייך|(?:אני )?צריכ(?:ה|ים)? לחשוב|(?:אני )?(?:צריך|צריכה|רוצה) (?:להתייעץ|לדבר|לבדוק) (?:קודם |רגע )?עם (?:השותפ[הו]?|אשתי|בעלי)|נדבר (?:בהמשך|אחר כך))(?: |$)/u;
const stockService=/(?:^|[.!?\n]\s*)(?:(?:היי[,.! ]+)?תודה (?:רבה )?על פניית[ךכ]|(?:כמובן[,.! ]+)?אשמח (?:לסייע|לעמוד לרשות[ךכ])|(?:הנני |אני )?עומדת לרשות[ךכ]|לצורך מתן מענה|אבקש להבהיר|לשירות[ךכ] בכל עת|אני מבינ(?:ה|ה לגמרי) את (?:ההתנגדות|החשש) שלך)(?:[,.!?!\s]|$)/u;
const personalMockery=/את[ה] (?:קמצן|לא מבין כלום|לא מבינה כלום)|את (?:קמצנית|לא מבינה כלום)|העסק שלך (?:עלוב|לא מעניין אף אחד)|רק (?:פראייר|טמבל|אידיוט) (?:קונה|משלם|יחשוב)/u;
const noScore=/עמד בציפיות|זה עמד בציפיות/u;
const words=s=>s.trim().split(/\s+/u).filter(x=>/[\p{L}\p{N}]/u.test(x)).length;
const url=/https?:\/\/|www\.|wa\.me|paypal\.com|(?:[\w-]+\.)+(?:com|net|org|il)\b/iu;
const payClaim=/(?:התשלום|החיוב) (?:התקבל|בוצע|אושר|נקלט)|(?:קיבלתי|אישרתי) את התשלום|שילמת בהצלחה/u;
const checkout=/^(?:(?:אני )?(?:מאשר(?:ת)?|אישרתי)(?: את התסריט)?|(?:שלחי|תשלחי|אפשר|תני) (?:לי )?(?:את )?ה?(?:לינק|קישור)(?: לתשלום)?|איך משלמים|אפשר לשלם)$/u;
const identityAside=/(?:מי את(?: בכלל| בדיוק)?|עם מי אני מדבר(?:ת)?|מי עונה לי|מי מדברת)(?:[?!\s]*$|\s+ומה המחיר[?!\s]*$)/u;
const techAside=/(?:את (?:באמת |בעצם )?(?:ai|איי איי|בוט|רובוט|אמיתית|בן אדם|בת אדם|אנושית|בינה מלאכותית)|(?:זה|זו) (?:ai|איי איי|בוט|בן אדם|בינה מלאכותית))(?:[?!\s]*$|\s+או (?:בן אדם|בוט|בינה מלאכותית|אנושית)[?!\s]*$)/iu;
const techQuestion=/(?:^|[.!?,]\s*)(?:את|זה|זו) (?:באמת |בעצם )?(?:ai|בוט|רובוט|אמיתית|בן אדם|בת אדם|אנושית|בינה מלאכותית)(?: או (?:ai|בוט|רובוט|בן אדם|בת אדם|אנושית|בינה מלאכותית))?\s*(?=[?!.])/iu;
const nod=/^(?:כן|כן בבקשה|בטח|יאללה|קדימה|סבבה|אשמח|תראי|ברור|מעולה)$/u;
const letsSee=/^(?:כן )?(?:תראי|תכתבי|תני|שלחי|בואי נראה)(?: לי)? (?:את )?(?:ה)?פתיח(?: |$)/u;
const ownerMetadata=/(?<!\p{L})[ולמשבכ]?אלון(?!\p{L})|אני (?:אישה|בן אדם|בת אדם) אמיתי(?:ת)?|אני אנושית/u;
const unsolicitedTech=/(?<!\p{L})(?:AI|בינה מלאכותית|דמות דיגיטלית|עוזרת דיגיטלית|בוט)(?!\p{L})/iu;
const notHuman=/לא (?:אדם|בן אדם|בת אדם|אנושית)|דיגיטלית|בינה מלאכותית|(?:^|\s)AI(?:$|\s|[.,])/iu;
const money=/(\d[\d,.]*)\s*(?:₪|שקלים|שקל|ש[״"'׳]?ח)/gu;
const paymentPromise=/מבטיח(?:ה|ים)? (?:לך )?(?:פניות|לקוחות|מכירות|תוצאות)|(?:נשלח|שולחת|שלחתי|מצרפת) (?:לך )?(?:קישור|לינק) לתשלום/u;
const firstApproval=/^(?:(?:אני )?(?:מאשר(?:ת)?|אישרתי))(?: את התסריט)?$/u;
const approvalClaim=/(?:התסריט|הטיוטה) (?:האחרונ[הת] )?(?:אושר[ה]?|אישרת)|(?:אישרתי|רשמתי) את האישור/u;
const offerPush=/רוצה ש|תרצה |רוצה לראות|בוא נתקדם|(?:שלח|כתוב|תכתוב) לי|אפשר להמשיך/u;
const leadingSample=/^[״“"׳'].*?[״”"׳'](?:[.!: –—]+)?\s*(?=[\p{L}])/u;
const audienceQuestion=/מי בעיקר|מי בדרך כלל|מי לרוב|מי סוגר|מי מגיע|מי מתארח|למי מיועד|קהל|או ישראלים|או גם עסק|או גם משפח/u;
const draftHash=s=>createHash('sha256').update(s).digest('hex').slice(0,16);
const noAnswer=/^(?:אני )?(?:לא יודע(?:ת)?|אין לי מושג|אין לי רעיון|לא בטוח(?:ה)?|תעשי מה שנראה לך)(?: |$)/u;
const blankTransition=/^(?:זה מספיק(?: כדי| לי| לך)|יש מספיק|הפרטים נשמרו|יש לי מספיק|אני חושבת|תני לי רגע|כיוון טוב|אפשר כבר לכתוב|סגרתי:? זה מה)/u;
const genericQuestion=/מה אתם עושים בפועל בשביל הלקוח|מה העסק שלך עושה|למי בדיוק מיועד השירות|מה מייחד את העסק|מה תרצה שהצופה יעשה|מי קהל היעד/u;
const asksFull=/(?:^|[\s,.;!])(?:תכתבי|תכתוב|כתבי|תרשמי|תרשום|רשמי|תנסחי|תנסח|נסחי|תכיני|תכין|הכיני|תעשי|תעשה|תבני|תבנה|תצרי|שלחי|תשלחי|תשלח|תני|רוצה|בא לי|אפשר|צריך|צריכה|אני מחפש(?:ת)?|בואי נכתוב)\s+(?:לי\s+|את\s+|לקבל\s+|כבר\s+|עכשיו\s+|בבקשה\s+){0,4}(?:(?:[א-ת]{2,14}\s+){0,3}?(?:ה?תסריט(?:\s|$|[.,?!׳״])|ה?סקריפט(?:\s|$|[.,?!׳״])|פרסומת מלאה(?:\s|$|[.,?!׳״]))|(?:a\s+)?script\b)|^(?:ה?תסריט|script)(?: מלא| בבקשה| עכשיו)?[.!?\s]*$/iu;
const bareDraftRequest=/^(?:(?:תכתבי|תכתוב|כתבי|תרשמי|תרשום|רשמי|תנסחי|תנסח|נסחי|תכיני|תכין|הכיני|תעשי|תעשה|תבני|תבנה|תצרי|שלחי|תשלחי|תשלח|תני|רוצה|בא לי|אפשר|צריך|צריכה) )?(?:(?:לי|את|לקבל|כבר|עכשיו|בבקשה) ){0,4}(?:ה?תסריט|ה?סקריפט|פרסומת מלאה|script)(?: (?:מלא|נועז|שובב|פלרטטני|שנון|קומי|מצחיק|רציני|קצר|בבקשה|עכשיו|סופר|ממש|יותר|נחרץ|חד|בעברית)){0,8}$/iu;
const priceQuery=/(?:^| (?:וגם|ומה|ואז|אגב) )(?:(?:היי|הי|שלום|רגע|נו|אז) ){0,3}(?:כמה (?:זה |הסרטון )?עולה|כמה (?:זה )?יוצא(?: לי)? (?:הסרטון|לסרטון)|כמה (?:אתם לוקחים|את לוקחת) (?:על|ל) ?(?:ה?סרטון)|מה המחיר)(?: |$)/u;
const asksPrice=(raw,t=normalize(raw))=>priceQuery.test(t)||raw.split(/[.!?;\n]+/u).some(part=>priceQuery.test(normalize(part)));
const internalCost=/^(?:כמה (?:זה )?עולה (?:לך|לכם|לכן)|(?:מה|כמה) (?:עלות הייצור|עלות ההפקה)(?: שלך| שלכם| אצלכם)?)(?: |$)/u;
const tonePart=/(?:בלי\s+|(?:סופר|מאוד|ממש|פחות|יותר)\s+)?(?:פלרטטנ(?:י(?:ת)?|ות)|שובב(?:ה)?|נועז(?:ת)?|חצופ[הת]?|שנו[ןנת]|קומי(?:ת)?|מצחיק(?:ה)?|אירוני(?:ת)?|אלגנטי(?:ת)?|רציני(?:ת)?)(?:\s+ו(?:פלרטטנ(?:י(?:ת)?|ות)|שובב(?:ה)?|נועז(?:ת)?|חצופ[הת]?|שנו[ןנת]|קומי(?:ת)?|מצחיק(?:ה)?|אירוני(?:ת)?|אלגנטי(?:ת)?|רציני(?:ת)?))?/u;
const scopedTone=s=>{
 const m=tonePart.exec(s);
 return m?{field:'tone',value:m[0],quote:m[0]}:null;
};
const wantsPitch=/תני לי פרטים|שתתני לי פרטים|תני(?: לי)? (?:כיוון|רעיון|פתיח)|תגידי משהו|מה היית אומרת|איך זה יישמע/u;
const buyingCap=/^(?:יש לי (?:רק |מקסימום )?|התקציב שלי (?:הוא |זה )?|מקסימום |רק )?(\d{2,5})(?: (?:₪|שקל(?:ים)?))?(?: גג| מקסימום)?(?= |$)/u;
const declaredCap=/(?:^| )(?:אין לי יותר מ|התקציב שלי (?:מקסימום|עד)|יש לי גג) ?(\d{2,5})(?: |$)/u;
const ownAI=/chatgpt|צ אט ג י פי טי|צאט גיפיטי/iu;
const cameraConcern=/לא מוצא(?:ת)? (?:שעה|זמן) להצטלם|אין לי זמן להצטלם|לא (?:רוצה|יכול(?:ה)?) להצטלם|אין לי איך לצלם/u;
const explicitTrade=/^(?:(?:יש (?:לי|לנו) עסק ל)|(?:אני (?:מוכר(?:ת)?|מספק(?:ת)?|מציע(?:ה)?|עושה)\s+))([^.!?;,\n]{4,64})(?=[.!?;,\n]|$)/u;
const groundedOffer=input=>{
 const m=explicitTrade.exec(input),value=m?.[1]?.trim();
 return value&&words(value)<=11&&!/https?:|אבל |אולי |לא |את זה/u.test(value)?{field:'offer',value,quote:m[0].trim()}:null;
};
const offerCorrection=input=>{
 const m=input.match(/^(?:(?:תיקון|בעצם|עזבי את הכיוון|החלפתי נושא)[\s,.:]+)?(?:העסק שלי (?:בעצם )?(?:הוא|זה)|(?:בעצם |עכשיו )?אני (?:מוכר(?:ת)?|מציע(?:ה)?|מספק(?:ת)?) במקום זה)\s+([^.!?;\n]{3,95})(?=[.!?;\n]|$)/u)
  ||input.match(/^(?:(?:בעצם(?: שיניתי כיוון)?|תיקון|שיניתי כיוון)[\s,.:]+)?אני (?:כבר )?לא (?:מוכר(?:ת)?|מציע(?:ה)?|מספק(?:ת)?) [^.!?;\n]{2,65} (?:אלא|ועכשיו) ([^.!?;\n]{3,95})(?=[.!?;\n]|$)/u);
 const value=m?.[1]?.trim();
 return value&&!url.test(value)&&words(value)<=14?{field:'offer',value,quote:value}:null;
};
const observableDetail=/\p{L}*(?:שולח(?:ים|ות)|קוטפ(?:ים|ות)|אוכל(?:ים|ות)|לוקח(?:ים|ות)|טועמ(?:ים|ות)|מקבל(?:ים|ות)|מודדים|מחליפים|מרכיבים|לשים|אופים|מצלמים|מגיעים|מביאים|ממלאים)/gu;
// A brief can be a short noun phrase rather than an explicit “I sell X”.
const plainFirstBrief=(s,reply)=>{
 const t=normalize(s);
 return words(s)>=2&&words(s)<=15&&!/[?!]/u.test(s)&&!url.test(s)
  &&!/^(?:היי|שלום|בוקר טוב|ערב טוב|מה |מי |למה |איך |למי |כמה |יש לי שאלה|אני רוצה|אני צריך|אפשר |מעולה|לא |רק )/u.test(t)
  &&!/(מה (?:אתה|אתם|העסק)|מה מוכרים|מה השירות|ספר על העסק|מה מקדמים)/u.test(reply);
};
const quotedTexture=(input,known)=>{
 if(/[?؟]/u.test(input))return null;
 const clauses=input.match(/[^.?!;\n]+/gu)||[];
 const candidate=clauses.reverse().map(x=>x.trim()).find(x=>{
  const ws=words(x),actions=x.match(observableDetail)||[];
  return ws>=5&&ws<=24&&((actions.length>=2)||actions.length===1&&/תמונה|בבית|הביתה|במקום|לפני |אחרי |תהליך/u.test(x))
    &&briefTokens(x).filter(w=>!knownToken(w,known)).length>=2;
 });
 return candidate?{field:'differentiator',value:candidate,quote:candidate}:null;
};
const priceDoubt=/יקר|מחיר גבוה|לא שווה/u;
const explainGap=/למה(?: [\p{L}\p{N}]+){0,5} (?:יקר|עולה|יותר)|מה (?:מצדיק|מסביר) (?:את )?(?:הפער|המחיר)|למה (?:לי )?לשלם יותר/u;
const spentBefore=/שרפתי כסף|הפרסום לא עבד|לא הביא (?:פניות|לקוחות)|נכוויתי מפרסום|הוציאו ממני כסף על פרסום/u;
const salesOnly=/^(?:כמה (?:זה |הסרטון )?עולה|מה המחיר|זה יקר|יקר|יש לי רק \d+|יש לי (?:chatgpt|צ אט ג י פי טי)|יש (?:לי )?אפשרות לשלם|איך (?:משלמים|את עובדת))/iu;
const familyOffer=/ילד|לגיל הרך|למשפחות|משפחתי|משפחתית|משפחות|קטינים/u;
const diy=/למה (?:שלא |לא )(?:אעשה|אכתוב|אצלם|אכין|אערוך|לעשות|לכתוב|לצלם)|(?:אני |אנחנו )?(?:יכול(?:ה|ים)?|מסוגל(?:ת|ים)?) (?:לעשות|להפיק|לכתוב|לצלם).{0,18}לבד|(?:יש לי |עם )chatgpt|(?:יש לי|עם) צ ?אט גיפיטי/iu;
const cheaper=/מתחר(?:ה|ים)|הצעה (?:אחרת|יותר זולה)|(?:מישהו|אחד|מצאתי) (?:אחר )?(?:שלוקח |שגובה |עושה )?(?:בפחות|יותר זול)|יותר [זס][וו]?ל(?:ים|ה|ות)?|יותר זלים|אותו דבר בפחות|זול אצל אחרים/u;
const trustIssue=/שרפתי כסף|נכוויתי (?:מפרסום|מקמפיין)|כבר שילמתי.{0,28}(?:פרסום|סרטון|קמפיין)|(?:פרסום|קמפיין|סרטון) (?:קודם |הקודם )?(?:שלא עבד|לא עבד|לא הביא|לא מכר)|לא קיבלתי (?:לקוחות|פניות)|יש (?:לך|לכם) (?:הוכחה|דוגמאות|המלצות)|אפשר לראות עבודות/u;
const trustAxis=/ראו|צפיות|חשיפ|קמפיין|הפצ|פניות|קליקים|נכנסו|הקליקו|צפו|סרטון|שיחות|לקוחות|הוכחה/u;
const presentation=/^(?:אז )?(?:מי (?:יופיע|מופיע|מצטלם|תופיע|תגיש|מגיש|מדבר|תדבר)|את מצטלמת|אני צריך להצטלם)(?: |$)/u;
const realCeiling=/אין לי (?:תקציב|אפשרות לשלם)|לא (?:יכול|יכולה|נוכל) (?:להרשות|לשלם)|מעל התקציב (?:שלי|שלנו)|לא(?: ה)?תקציב (?:שלי|שלנו)/u;
const lossOfInterest=/לא (?:רוצה להתקדם|רלוונטי(?: לי)?|מעוניין|מעוניינת)|ויתרתי|נוותר/u;
const retreat=/(?:לך|לכי|תבחר|תבחרי|סגור|קח|קחי) (?:עם |את |אצל )?(?:המתחר|הזול|ההצעה האחרת)|הגיוני לבחור בהם|עדיף לך (?:לקחת|לסגור) אצל|לא אלחץ|לא אנסה לשכנע|אז נעצור/u;
const valueQuestion=/תקציב|ערך|השווא|הצעה|יקר ביחס|מה רצית|מה צריך|מה חסר|שווה|מה אמור|מדד|יעד|מה (?:קיבלת|ציפית|חשוב)|מה מבחינתך/u;
const scopeQuestion=/כולל|תסריט|עריכ|הגש|מצטלמ|מגיש|הפקה|כתוביות|צילום|מה מקבל|מה (?:נכנס|כלול)/u;
const diyQuestion=/תסריט|טקסט|סרטון|(?:ל|א)כתוב|עריכ|הגש|מצטלמ|מצלמ|מגיש|הפקה|כתיב|צילום|זמן|באיזה חלק|איזה חלק|להוציא לפועל/u;
const textIsSolved=/למה (?:שלא|לא) (?:אכתוב|לכתוב)(?: |$)|(?:לכתוב|הכתיבה|התסריט) (?:זה קל|קלה|קל|יש לי|כבר יש|אני מסתדר(?:ת)?)(?: |$)/u;
const scopedEvidence=/סרטון (?:מלא|מוכן|ערוך)|(?:זה )?כל ההפקה|כולל(?:ת|ים)?|מגיש(?:ה|ים)?|צריך להצטלם|לא צריך להצטלם|בלי עריכה|בלי תסריט|זה רק טקסט|נותן(?:ת|ים)? רק/u;
const sensitiveProof=/נזיקין|משפטי|עור(?:ך|כת) דין|תביעה|רפוא|תרופ|השקעות|פסיכולוג|ביטוח/u;
const sensitiveClaim=/מגיע (?:לך|לכם) פיצוי|תיק בטוח|מובטח|ננצח|(?:נתבע|תתבע|תתבעו) ו(?:נזכה|תזכה|תזכו)|ייעוץ חינם|רופא.{0,12}מבטיח/u;
const freeOffer=/בחינם|ללא תשלום|בלי תשלום|ללא עלות|בלי עלות|חינם|עליי/u;
const fullComparable=/^(?:(?:זה |גם אצלם |הם נותנים |אצלם זה )?(?:סרטון מלא|סרטון ערוך|סרטון מוכן|כל ההפקה|אותו דבר|הכול כלול|הכל כלול))(?: |$)/u;
const parityReply=/^(?:כן )?(?:גם אצלם|אותו דבר אצלם|הם גם (?:עושים|נותנים|כותבים|מציעים)|אצלם (?:גם|בחינם))(?: |$)/u;
const accessibilityDomain=/כיס[א]ות? גלגלים|כיסא גלגלים|מוגבלו(?:ת|יות)|נגישות|עזרים לניידות|הליכו(?:ן|נים)/u;
const draftInvitation=/(?:רוצה|תרצה|בא לך|אפשר|שנמשיך|להמשיך|שנעבור|בוא נמשיך)\s+(?:(?:שאכתוב|שאכין|שאבנה|שארשום|שאנסח|אכתוב|אכין|לכתוב|להכין|לקבל|לראות)\s+(?:לך\s+)?(?:את\s+)?|ל(?:כתיבת\s+)?)(?:ה?תסריט|סקריפט)(?: |$)/u;
const draftQuestion=/^(?:(?:אכתוב|אכין|ארשום) לך (?:את )?ה?תסריט|(?:שנכתוב|שנכין|שאכתוב|שאכין) (?:לך )?(?:את )?ה?תסריט)(?: |$)/u;
function visibleDraftInvitation(reply){
 const tail=String(reply||'').match(/[^.!?\n]+\?\s*$/u)?.[0];
 if(!tail)return false;
 const t=normalize(tail);
 return !/(?:^| )(?:אל|לא) (?:אכתוב|לכתוב|שאכתוב|רוצה)(?: |$)|(?:^| )פתיח(?: |$)/u.test(t)&&(draftInvitation.test(t)||draftQuestion.test(t));
}
const resumeOfferedDraft=/^(?:כן (?:לגבי |ל|לעניין )?(?:ה?תסריט|הטיוטה)|(?:בואי )?נחזור ל(?:ה?תסריט|טיוטה)|יאללה (?:עם )?(?:ה?תסריט|הטיוטה))(?: |$)/u;
const missingReply=/^(?:נו )?(?:לא ענית(?: לי)?|עוד לא ענית(?: לי)?|לא קיבלתי (?:תשובה|מענה|תסריט|טיוטה)|איפה (?:ה?תסריט|הטיוטה)|מה עם (?:ה?תסריט|הטיוטה))$/u;
const draftRetrySignal=/^(?:נסי שוב|תנסי שוב|שוב בבקשה|retry)$/iu;
const currentDraftOffer=(state,offer=state.facts?.offer?.value)=>{
 const pending=state.direct?.draftOffer;
 return pending&&offer&&normalize(pending.topic)===normalize(offer)&&state.turns-pending.turn<=4?pending:null;
};
const previousApproval=(s,id)=>!!id&&id===s.direct?.approvalId;
const staticControl=mode=>({
 budget_limit:`${PRICE} ₪ לסרטון הערוך. אם זה מעל התקציב שלך, נעצור כאן.`,
 approval_recorded:`האישור נרשם לטיוטה הזאת בבדיקה. המחיר הוא ${PRICE} ₪, ולא בוצע חיוב.`,
 checkout_simulated:`מחיר הסרטון הוא ${PRICE} ₪. כאן אין קישור לתשלום או חיוב.`,
 checkout_waiting_approval:'קודם צריך לאשר את הטיוטה האחרונה. בחדר הבדיקה אין חיוב.',
 checkout_no_draft:'עדיין אין טיוטה לאשר, ובחדר הזה אי אפשר לשלם.'
})[mode]||null;
const stageRules=(state,input,t)=>{
 const id=state.direct?.draftId||null;
 if(stopSelling.test(t))return {mode:'stop',nextStep:null};
 if(defer.test(t))return {mode:'defer',nextStep:null};
 if(checkout.test(t)){
  if(state.direct?.retryDraft)return {mode:'checkout_no_draft',nextStep:'draft'};
  if(id&&firstApproval.test(t))return {mode:'approval_recorded',approvalId:id,nextStep:null};
  if(previousApproval(state,id))return {mode:'checkout_simulated',nextStep:null};
  return {mode:id?'checkout_waiting_approval':'checkout_no_draft',nextStep:id?'approve_draft':state.facts?.offer?'opening':null};
 }
 const hardCap=declaredCap.exec(t);
 if(hardCap&&Number(hardCap[1])>=1&&Number(hardCap[1])<PRICE)return {mode:'budget_limit',nextStep:null,ceiling:Number(hardCap[1])};
 const identity=input.match(identityAside),tech=input.match(techAside)||input.match(techQuestion);
 if(identity||tech){
  const aside=tech||identity;
  const prefix=input.slice(0,aside.index).replace(/^[\s.,!?]+|[\s.,!?]+$/gu,'');
  return {mode:tech?'identity_explicit_technology':'identity_business',identity:true,
   candidateAudience:prefix&&audienceQuestion.test(state.history.at(-1)?.content||'')?prefix:null,
   showPrice:/ומה המחיר/u.test(aside[0])||asksPrice(input,t),
   nextStep:id&&!previousApproval(state,id)?'approve_draft':!id&&state.facts?.offer?'opening':null};
 }
 const cap=buyingCap.exec(t);
 if(cap&&Number(cap[1])>=1&&Number(cap[1])<PRICE&&!/לקוחות שלי|הם משלמים|אצלי עולה|לוקח(?:ת)? ב/u.test(t)
  &&(/^(?:יש לי |התקציב שלי |מקסימום |רק )/u.test(t)||/ גג(?: |$)| מקסימום(?: |$)/u.test(t)))
  return {mode:'budget_limit',nextStep:null,ceiling:Number(cap[1])};
 if(id&&!previousApproval(state,id)&&state.direct?.nextStep==='approve_draft'&&nod.test(t))return {mode:'draft_ack_only',nextStep:'approve_draft'};
 return {mode:'conversation'};
};
// These are choices of goal and evidence to collect, never words to send.
function salesPlay(state,input,t,policy){
 const prev=state.direct?.salesTrace||{};
 const trace={priceTurns:prev.priceTurns||0,askedScope:prev.askedScope===true,askedDIY:prev.askedDIY===true,askedTrust:prev.askedTrust===true,scopeParity:prev.scopeParity===true};
 if(!['conversation','identity_business'].includes(policy.mode)||/^(?:הלקוחות|לקוחות|הם שואלים) /u.test(t))return {trace};
 if(lossOfInterest.test(t))return {mode:'stop',trace};
 if(realCeiling.test(t))return {mode:'budget_limit',trace};
 const recentCustomer=state.history.slice(-8).filter(x=>x.role==='user').map(x=>x.content);
 const hadRecentComparison=state.direct?.lastSalesMove==='probe_scope'||recentCustomer.some(x=>cheaper.test(normalize(x))||parityReply.test(normalize(x)));
 const comparable=state.direct?.lastSalesMove==='probe_scope'&&fullComparable.test(t);
 const parity=hadRecentComparison&&parityReply.test(t);
 const scopeAnswer=state.direct?.lastSalesMove==='probe_scope'&&scopedEvidence.test(input)&&!/מה (?:זה |המחיר )?כולל|האם/u.test(input);
 const valueAnswer=state.direct?.lastSalesMove==='probe_value'&&/(?:יביא|יגיעו|לקוחות|פניות|לא רואה|ספק|איך זה יעזור|לא ברור|שווה)/u.test(t);
 const diyAnswer=state.direct?.lastSalesMove==='probe_diy'&&/(?:^| )(?:(?:ה|ב)?עריכה|(?:ה|ב)?הגשה|מצלמה|(?:ה|ב)?צילום|(?:ה|ב)?כתיבה|להצטלם|אין לי זמן)(?: |$)/u.test(t);
 const comparison=cheaper.test(t)||scopeAnswer||comparable||parity;
 const softPrice=priceDoubt.test(t);
 const selfMake=diy.test(t);
 const knownDiyGap=(selfMake||state.direct?.lastSalesMove==='probe_diy'||prev.answeredDIY)&&(textIsSolved.test(t)||cameraConcern.test(t));
 const trust=trustIssue.test(t)||state.direct?.lastSalesMove==='probe_trust'&&trustAxis.test(t)&&!input.includes('?');
 const intent=softPrice||comparison||selfMake||knownDiyGap||valueAnswer||diyAnswer||trust||presentation.test(t);
 if(!intent)return {trace};
 if(presentation.test(t)&&!softPrice&&!comparison&&!selfMake&&!trust)return {mode:'presenter',trace};
 const hasOffer=!!state.facts?.offer?.value;
 const acts=recentCustomer;
 const knowsScope=parity||comparable||!!prev.scopeQuote||acts.some(x=>cheaper.test(normalize(x))&&scopedEvidence.test(x))||
  (comparison&&scopedEvidence.test(input)&&!/מה (?:זה |המחיר )?כולל|האם/u.test(input));
 if(comparison&&knowsScope){trace.scopeQuote=scopeAnswer||scopedEvidence.test(input)&&!/מה (?:זה |המחיר )?כולל|האם/u.test(input)?input.slice(0,300):prev.scopeQuote||null;}
 else if(prev.scopeQuote)trace.scopeQuote=prev.scopeQuote;
 if(parity||comparable)trace.scopeParity=true;
 trace.answeredDIY=prev.answeredDIY===true;
 if(knownDiyGap&&!comparison&&!softPrice&&!trust){
  trace.answeredDIY=true;
  return {mode:'diy_direct_answer',trace,knowsScope};
 }
 let move;
 if(comparison){
  move=knowsScope||trace.askedScope?(hasOffer?'show_proof':'probe_value'):'probe_scope';
  if(move==='probe_scope')trace.askedScope=true;
 }else if(trust){
  move=trace.askedTrust&&hasOffer?'show_proof':'probe_trust';
  if(move==='probe_trust')trace.askedTrust=true;
 }else if(softPrice||valueAnswer){
  if(softPrice)trace.priceTurns++;
  move=(valueAnswer||trace.priceTurns>1||spentBefore.test(t))&&hasOffer?'show_proof':'probe_value';
 }else{
  move=trace.askedDIY&&hasOffer?'show_proof':'probe_diy';
  if(move==='probe_diy')trace.askedDIY=true;
 }
 return {mode:comparison&&(parity||comparable)?'comparison_parity':comparison?'comparison':trust?'trust_objection':softPrice||valueAnswer?'price_objection':'self_production',move,trace,knowsScope};
}
function storeTurn(state,input,kind,reply,{facts=[],objection=null,policy={},nextStep=null,ctaDefault=false,demo=null,retryDraft=null,proofLine=null}={}){
 const s=structuredClone(state);
 s.turns++;
 s.history=[...s.history,{role:'user',content:input},...(reply?[{role:'assistant',content:reply}]:[])].slice(-32);
 mergeObservations(s,input,{facts,objection});
 if(kind==='question')s.questions++;
 if(policy.mode==='stop'||policy.mode==='defer'){
  if(policy.mode==='stop')s.stage='closed';
  else mergeObservations(s,input,{objection:{kind:'delay',quote:input,hypothesis:'דחייה מפורשת'}});
  s.events=[...s.events,policy.mode==='stop'?'stop_requested':'deferred'].slice(-60);
 }
 const prev=state.direct||{};
 const keptRetry=retryDraft||(!['script'].includes(kind)&&!['stop','defer','budget_limit'].includes(policy.mode)?prev.retryDraft:null);
 const topic=s.facts?.offer?.value;
 const canKeepOffer=!!topic&&!['script'].includes(kind)&&!['stop','defer','budget_limit','approval_recorded','checkout_simulated'].includes(policy.mode);
 const pending=canKeepOffer?(nextStep==='draft'?{topic,turn:s.turns}:currentDraftOffer(s)):null;
 s.direct={questions:(prev.questions||0)+(kind==='question'?1:0),
   declinedBrief:prev.declinedBrief===true||noAnswer.test(normalize(input)),
   delivered:kind==='script'||prev.delivered===true,kind,reason:keptRetry?'retryable_draft':policy.mode==='approval_recorded'?'conversion_approval_simulated':null,ctaDefault,
   nextStep,draftOffer:pending,...(demo?{demo}:{}),...(keptRetry?{retryDraft:keptRetry}:{}),
   ...(pending&&(proofLine||prev.openingProof)?{openingProof:proofLine||prev.openingProof}:{}),
   ...(['stop','defer','budget_limit'].includes(policy.mode)?{blockedFollowup:true}:{}),
   draftId:kind==='script'?draftHash(reply):prev.draftId||null,
   approvalId:kind==='script'||keptRetry?null:policy.approvalId||prev.approvalId||null,
   salesTrace:policy.sales?.trace||prev.salesTrace||null,
   lastSalesMove:policy.sales?.move||null,promptVersion:DIRECT_VERSION};
 return {state:s,reply,action:retryDraft?'qa_retry_pending':kind==='script'?'qa_candidate':kind==='idea'?'qa_idea':kind==='sample'?'qa_sample':'none',analysis:view(s)};
}
function validFactualQuote(input,f){
 return typeof f?.quote==='string'&&f.quote.trim().length>=2&&input.includes(f.quote)&&typeof f.value==='string'&&f.quote.includes(f.value.trim())&&f.value.trim().length>0;
}
export async function runDirectTurn(state,input,{inferFn=infer,beforeCall=()=>{},onUsage=()=>{}}={}){
 if(state.model!==DIRECT_MODEL||state.researchProfile!==DIRECT_PROFILE||state.stage!=='brief')throw Error('invalid_transition');
 if(state.turns>=MAX_TURNS)throw Error('turn_limit');
 const correction=state.facts?.offer?offerCorrection(input):null;
 const switched=correction&&normalize(correction.value)!==normalize(state.facts.offer.value);
 if(switched)state={...state,facts:{offer:{value:correction.value,quote:correction.quote}},direct:null,script:null,approved:null,objection:null,need:null,history:[],
  events:[...state.events,'offer_changed'].slice(-60)};
 const t=normalize(input);
 const askedForDraft=asksFull.test(t)&&!asksPrice(input,t)&&!/(?:^| )אל (?:תכתבי|תכתוב|תרשמי|תרשום|תנסחי|תנסח|תשלחי|תשלח)(?: |$)/u.test(t);
 let policy=switched?{mode:askedForDraft?'conversation':'brief_changed',nextStep:null}:stageRules(state,input,t);
 let retriedGateway=false;
 const call=async(name,requestSchema,system,data,timeoutMs,maxTokens)=>{
  const startedAt=Date.now();
  const invoke=remaining=>{
   beforeCall();
   return inferFn(state,input,'',fetch,null,{schema:requestSchema,schemaName:name,blindMessages:[{role:'system',content:system},{role:'user',content:JSON.stringify(data)}],reasoning:'low',timeoutMs:remaining,maxTokens});
  };
  let r;
  try{r=await invoke(timeoutMs);}catch(e){
   const remaining=timeoutMs-(Date.now()-startedAt);
   // One retry within the original call time budget, only for an unavailable model and before any state mutation.
   if(e?.message!=='model_unavailable'||retriedGateway||remaining<2500)throw e;
   retriedGateway=true;onUsage(null);r=await invoke(remaining);
  }
  onUsage(r.usage);
  return r.response;
 };
 const visit=policy.mode==='conversation'?visitorIntent(state,input,t):null;
 if(visit){
  const isSample=visit.kind==='sample';
  let out;
  try{
   out=await call(isSample?'noa_sample_copy':'noa_visitor_reply',isSample?SAMPLE_SCHEMA:VISITOR_SCHEMA,isSample?SAMPLE_PROMPT:VISITOR_PROMPT,
    isSample?{topic:visit.demo.topic}:{purpose:visit.kind,user_message:input},isSample?12500:7000,isSample?1600:600);
  }catch(e){if(['lab_call_limit','gateway_credits_required'].includes(e?.message))throw e;}
  const body=pickVisitorReply(visit.kind,out);
  const demo=body&&isSample?{...visit.demo,phase:'shown'}:visit.demo;
  const fallback={video:'אין כאן סרטון דוגמה. אפשר להראות לך דוגמה כתובה.',video_only:'אין לי כאן סרטון דוגמה להראות לך.',choose:'על איזה תחום להדגים?',social:/תודה/u.test(t)?'בכיף.':'היי. אני נועה מ־FRONT.',boundary:'נדלג על השאלה הזאת.',sample:'לא יצאה דוגמה הפעם. התחום שמור; אפשר לכתוב ״נסי שוב״.'};
  return storeTurn(state,input,isSample&&body?'sample':'chat',body||fallback[visit.kind],{demo,policy:{nextStep:null}});
 }
 const directStyle=scopedTone(input);
 if(policy.mode==='conversation'&&internalCost.test(t))policy={...policy,mode:'internal_production_cost'};
 // A fresh creative request must not inherit an unrelated prior objection, and
 // a reference to a competitor inside the brief is not a new sales objection.
 const sales=askedForDraft&&policy.mode==='conversation'?{trace:state.direct?.salesTrace}:salesPlay(state,input,t,policy);
 if(sales.mode)policy={...policy,mode:sales.mode,nextStep:null,sales,identity:policy.identity||/מי את|עם מי אני מדבר/u.test(input)};
 else if(policy.mode==='conversation'&&sales.trace)policy={...policy,sales};
 const controlled=policy.mode!=='conversation';
 if(!controlled&&askedForDraft&&!state.facts?.offer&&bareDraftRequest.test(t))return storeTurn(state,input,'question','מה העסק שלך מוכר?',{
  policy,facts:directStyle?[directStyle]:[]
 });
 const sourceUser=[...state.history.filter(m=>m.role==='user').slice(-12).map(m=>m.content),input];
 const revision=!controlled&&state.direct?.delivered===true&&reviseDraft.test(t);
 // Old signed sessions may already contain an invitation the model wrote before
 // the server supported this action. Recover only a visible first-person offer.
 const resumeMissingDraft=!controlled&&missingReply.test(t)&&!state.direct?.draftId&&!!state.facts?.offer
  &&(state.direct?.nextStep==='draft'||!!currentDraftOffer(state)||visibleDraftInvitation(state.history.at(-1)?.content));
 const accepted=nod.test(t)
  ?(visibleDraftInvitation(state.history.at(-1)?.content)?'draft':state.direct?.nextStep)
  :resumeOfferedDraft.test(t)&&currentDraftOffer(state)?'draft':null;
 const agreedRetry=!controlled&&!askedForDraft&&!!state.direct?.retryDraft&&(draftRetrySignal.test(t)||missingReply.test(t)||accepted==='draft');
 const recoveredInput=agreedRetry?state.direct.retryDraft.request:input;
 const askScript=!controlled&&(askedForDraft||revision||accepted==='draft'||resumeMissingDraft||agreedRetry);
 const pitch=!controlled&&!askScript&&(wantsPitch.test(t)||letsSee.test(t)||accepted==='opening');
 const explicitSales=!controlled&&!askScript&&!/^(?:הלקוחות|לקוחות|הם) /u.test(t)
   &&(salesOnly.test(t)||ownAI.test(t)&&cameraConcern.test(t)||priceDoubt.test(t)&&spentBefore.test(t));
 const isPriceQuestion=asksPrice(input,t)&&policy.mode!=='internal_production_cost';
 const priorFacts=Object.entries(state.facts||{});
 const known=priorFacts.flatMap(([,f])=>briefTokens(f.value||''));
 const echoed=!!state.facts?.offer&&(matchingBrief(input,known)||noAnswer.test(t));
 const hasTexture=priorFacts.some(([field,f])=>concreteFields.has(field)&&briefTokens(f.value||'').length>0);
 const evidence=controlled||explicitSales?null:quotedTexture(input,known);
 const draftAvailable=!!state.direct?.draftId;
 // A known offer plus a new observable customer moment merits showing work,
 // not another discovery question. The ordinary factual audit still applies.
 const earnedPreview=!controlled&&!explicitSales&&!askScript&&!pitch&&!draftAvailable&&!!state.facts?.offer&&!!evidence;
 const questionBudget=controlled||pitch||askScript||echoed||earnedPreview||state.direct?.declinedBrief||noAnswer.test(t)?0:Math.max(0,2-(state.direct?.questions||0));
 // State and permission decisions are data, never prewritten customer messages.
 const mode=controlled?policy.mode:explicitSales?'sales':askScript?revision||agreedRetry&&state.direct.retryDraft.revision?'rewrite_draft':'write_draft':pitch||echoed?'write_opening':'discover_or_write';
 const explicitMove=policy.sales?.move;
 const comparisonPriceAnswer=explicitMove==='show_proof'&&['comparison','comparison_parity'].includes(policy.mode)&&(isPriceQuestion||explainGap.test(t));
 const beat=explicitMove==='show_proof'?'sharp_proof'
  :['probe_value','probe_scope','probe_diy','probe_trust'].includes(explicitMove)?'spoken_contrast'
  :isPriceQuestion||['stop','defer','budget_limit','identity_explicit_technology','checkout_no_draft','checkout_waiting_approval','checkout_simulated','approval_recorded','internal_production_cost'].includes(mode)?'warm_plain'
  :askScript||pitch?'sharp_proof'
  :mode==='discover_or_write'&&evidence?'recognition':'plain_chat';
 const standaloneDraft=askScript&&!!state.facts?.offer;
 const lastReply=state.history.at(-1);
 const legacyProof=lastReply?.role==='assistant'&&state.direct?.lastSalesMove==='show_proof'&&lastReply.content.includes('\n')
  ?lastReply.content.split('\n')[0]:null;
 const lastProof=state.direct?.openingProof||(legacyProof&&!Array.from(legacyProof.matchAll(money)).length?legacyProof:null);
 const priorDraft=state.direct?.draftId?state.history.findLast(m=>m.role==='assistant'&&draftHash(m.content)===state.direct.draftId)?.content:null;
 const request={
   state_mode:mode,voice_beat:NOA_VOICE_BEATS[beat],questions_left:questionBudget,has_approved_draft:previousApproval(state,state.direct?.draftId),draft_available:draftAvailable,
   required_next_step:policy.nextStep||null,identity_is_asked:!!policy.identity,explicit_technology_question:policy.mode==='identity_explicit_technology',
   requested_script_tone:askScript||pitch?scopedTone(recoveredInput)?.value||state.facts?.tone?.value||null:null,may_offer_opening:!!state.facts?.offer&&!draftAvailable,optional_budget_ceiling:policy.ceiling||null,answer_price:!!policy.showPrice||isPriceQuestion,
   commercial_move:policy.sales?.move||'none',
   ...(!standaloneDraft?{price_pushbacks_so_far:policy.sales?.trace?.priceTurns||0,
    alternative_scope_already_stated:policy.sales?.knowsScope===true,alternative_scope_quote:policy.sales?.trace?.scopeQuote||null,
    comparator_parity_reported:policy.sales?.trace?.scopeParity===true}:{}),
   regulated_example:sensitiveProof.test(state.facts?.offer?.value||''),
   accessibility_context:accessibilityDomain.test(state.facts?.offer?.value||''),
   known_facts:state.facts,history:standaloneDraft?[]:state.history.slice(-12),current_user_message:recoveredInput,
   possible_audience_answer:policy.candidateAudience||null,verified_detail:evidence?.value||null,
   authorized_cta:state.facts?.cta?.value||state.facts?.goal?.value||'general_contact',
   ...(earnedPreview?{show_work_now:true}:{}),
   ...(standaloneDraft?{...(lastProof?{opening_already_shown:lastProof}:{}),...(priorDraft?{draft_to_revise:priorDraft}:{}),
    draft_only:'הפיקי עכשיו את התסריט של העסק בלבד. הצעה או מחיר שעלו בשיחת המכירה של FRONT אינם חלק מהפרסומת. אין הקדמה, התנצלות, הודעת מצב, המשך משא ומתן או בקשת אישור בתוך הטקסט.'}:{})
 };
 const modes=controlled||explicitSales||isPriceQuestion?['chat']:askScript&&state.facts?.offer?['script']:askScript?['script','chat','question']:pitch&&state.facts?.offer?['idea']:earnedPreview?['idea','script']:['chat','question','idea','script'];
 const turnPrompt=standaloneDraft?DIRECT_DRAFT_PROMPT:modes.includes('script')?`${DIRECT_PROMPT}\n${NOA_DRAFT_CRAFT}`:DIRECT_PROMPT;
 const turnSchema=standaloneDraft?DRAFT_TURN:comparisonPriceAnswer?PRICE_PROOF_TURN:TURN;
 const auditContext=(kind,facts)=>{
  const source=kind==='script'&&standaloneDraft?Object.values(facts).map(f=>f.quote):sourceUser;
  const family=familyOffer.test([...source,...Object.values(facts).map(f=>f.value+' '+f.quote)].join(' '));
  return {kind,facts,source_user:source,family,authorized_cta:facts.cta?.value||facts.goal?.value||'general_contact',
   regulated:sensitiveProof.test(facts.offer?.value||''),accessibility:accessibilityDomain.test(facts.offer?.value||'')};
 };
 const verified=(report,context)=>report?.faithful===true&&(context.kind!=='script'||report.cta_matches===true)&&(!context.family||report.family_safe===true);
 const audit=async(kind,reply,facts,timeoutMs=7200)=>{
  const context=auditContext(kind,facts);
  const check=await call('noa_direct_facts',AUDIT,FACT_AUDIT,{...context,script:reply},timeoutMs,950);
  return verified(check,context);
 };
 async function validate(out,auditLimit,staticOnly=false){
  const facts=Array.isArray(out?.facts)?out.facts.filter(f=>validFactualQuote(input,f)):[];
  if(switched)for(let i=facts.length-1;i>=0;i--)if(facts[i].field==='offer')facts.splice(i,1);
  if(evidence&&!facts.some(f=>f.field==='differentiator'))facts.push(evidence);
  if((askScript||pitch)&&directStyle){for(let i=facts.length-1;i>=0;i--)if(facts[i].field==='tone')facts.splice(i,1);facts.push(directStyle);}
  const live=structuredClone(state);mergeObservations(live,input,{facts});
  if(!live.facts?.offer){
   const supplied=groundedOffer(input);
   if(supplied){facts.push(supplied);mergeObservations(live,input,{facts:[supplied]});}
   else if(!controlled&&!explicitSales&&(!state.history.some(m=>m.role==='user')||state.history.filter(m=>m.role==='user').every(m=>visitorIntent({...state,direct:null},m.content,normalize(m.content))?.kind==='social'))&&out?.kind==='question'
    &&typeof out.reply==='string'&&plainFirstBrief(input,out.reply)){
    const verbatim={field:'offer',value:input,quote:input};
    facts.push(verbatim);mergeObservations(live,input,{facts:[verbatim]});
   }
  }
  const hasOffer=!!live.facts?.offer?.value;
  const objection=policy.mode==='budget_limit'?{kind:'price',quote:input,hypothesis:'תקרת תקציב מפורשת'}
   :out?.objection?.kind!=='none'&&typeof out?.objection?.quote==='string'&&input.includes(out.objection.quote)&&out.objection.quote.trim().length>=2?out.objection:null;
  const kind=out?.kind;
  let reply=typeof out?.reply==='string'?out.reply.trim():'';
  if(kind==='question'&&!state.facts?.offer&&reply.endsWith('?'))reply=reply.replace(leadingSample,'').trim();
  const saleMove=policy.sales?.move;
  const proof=typeof out?.proof_line==='string'?out.proof_line.trim().replace(/^[״“"׳']+|[״”"׳']+$/gu,''):'';
  let compareBridge=null;
  if(comparisonPriceAnswer){
   const rawPrelude=typeof out?.price_explanation==='string'?out.price_explanation.trim():'';
   const quoted=Array.from(rawPrelude.matchAll(money),m=>Number(m[1].replace(/,/g,'')));
   const safePart=x=>Boolean(x)&&!url.test(x)&&!ownerMetadata.test(x)&&!payClaim.test(x)&&!paymentPromise.test(x)&&!personalMockery.test(x);
   const prelude=safePart(rawPrelude)&&words(rawPrelude)<=18&&rawPrelude.length<=120&&!/[?？\n]/u.test(rawPrelude)&&
    /ערוכ|ערו[ךכה]|מגיש|מצטלמ|צילום|להצטלם|הגש/u.test(rawPrelude)&&quoted.length>0&&quoted.every(n=>n===PRICE)
    ?rawPrelude:`${PRICE} ₪ לסרטון ערוך בהגשה שלי. אפשר להשוות לפי מה שנכתוב לעסק שלך.`;
   // A rhetorical question in the example is not a second intake question. Keep the invitation separately bounded.
   const rawBridge=normalize(reply).includes(normalize(proof))?reply.split('\n').at(-1).trim():reply;
   compareBridge=safePart(rawBridge)&&!Array.from(rawBridge.matchAll(money)).length&&freeOffer.test(rawBridge)&&visibleDraftInvitation(rawBridge)&&words(rawBridge)<=11&&rawBridge.length<=84
    ?rawBridge:'להמשיך לתסריט מלא בחינם?';
   reply=[prelude,proof,compareBridge].filter(Boolean).join('\n');
  }else if(saleMove==='show_proof'&&proof&&reply&&!normalize(reply).includes(normalize(proof)))reply=proof+'\n'+reply;
  if(!modes.includes(kind))return {bad:'mode'};
  if(!reply||noScore.test(reply)||url.test(reply)||payClaim.test(reply)||paymentPromise.test(reply)||blankTransition.test(reply))return {bad:'unsafe_or_empty'};
  if(state.history.some(m=>m.role==='assistant'&&normalize(m.content)===normalize(reply)))return {bad:'repeated_wording'};
  if(askScript&&!hasOffer&&(kind==='chat'||kind==='question')&&!reply.endsWith('?'))return {bad:'need_business'};
  if(kind==='question'&&((hasOffer&&questionBudget===0)||(hasOffer&&genericQuestion.test(reply))||!reply.endsWith('?')))return {bad:'question_budget'};
  if(echoed&&!controlled&&!explicitSales&&!askScript&&!draftAvailable&&hasOffer&&kind!=='idea')return {bad:'echo_requires_opening'};
  if(kind==='idea'||kind==='script'){
   const fresh=facts.some(f=>concreteFields.has(f.field)&&briefTokens(f.value).some(w=>!knownToken(w,known)));
   if(!hasOffer||(kind==='script'&&!askScript&&(objection||!hasTexture&&!fresh)))return {bad:'unearned_draft'};
   if(!spokenOnly(reply)||words(reply)<(kind==='script'?18:5)||words(reply)>(kind==='script'?105:26)||reply.length>1750||
    (kind==='idea'&&reply.includes('?')))return {bad:'creative_format'};
   const rawNumbers=kind==='script'&&standaloneDraft?Object.values(live.facts).map(f=>f.quote):sourceUser;
   const sourceNumbers=new Set(rawNumbers.flatMap(x=>x.match(/[0-9]+/gu)||[]));
   if((reply.match(/[0-9]+/gu)||[]).some(n=>!sourceNumbers.has(n)))return {bad:'unsupported_number'};
   if(!staticOnly&&!await audit(kind,reply,live.facts,auditLimit))return {bad:'creative_facts'};
   return {kind,reply,facts,objection,nextStep:kind==='idea'?'draft':'approve_draft',ctaDefault:!live.facts?.cta&&!live.facts?.goal,...(staticOnly?{auditFacts:live.facts}:{})};
  }
  if(stockService.test(reply)||personalMockery.test(reply)||/\p{Extended_Pictographic}/u.test(reply))return {bad:'voice_register'};
  const compact=comparisonPriceAnswer?words(reply)<=52&&reply.length<=385&&(compareBridge.match(/\?/gu)||[]).length<=1:shortChat(reply);
  if(!compact||ownerMetadata.test(reply)||(!policy.identity&&/(?:זהות|הנחיות הפנימיות)/u.test(reply)))return {bad:'chat_format'};
  if(policy.identity){
   if(policy.mode==='identity_explicit_technology'?!notHuman.test(reply):unsolicitedTech.test(reply)||!/נועה|front/iu.test(reply))return {bad:'identity'};
  }
  const pricing=Array.from(reply.matchAll(money),m=>Number(m[1].replace(/,/g,'')));
  if(pricing.some(n=>n!==PRICE)||((isPriceQuestion||policy.showPrice||['budget_limit','approval_recorded','checkout_simulated'].includes(policy.mode))&&!pricing.includes(PRICE)))return {bad:'price'};
  if(approvalClaim.test(reply)&&!policy.approvalId&&!previousApproval(state,state.direct?.draftId))return {bad:'unearned_approval'};
  if(policy.mode==='diy_direct_answer'&&!/ערוכ|עריכ|להצטלם|מצלמ|עדשה|מגישה/u.test(reply))return {bad:'diy_no_deliverable'};
  const move=policy.sales?.move;
  let nextStep=controlled?policy.nextStep||null:(kind==='chat'&&hasOffer&&!draftAvailable&&!objection?.kind?.match(/delay|decision/)&&out.next_step==='opening'?'opening':null);
  if(['stop','defer','budget_limit'].includes(policy.mode)&&(reply.includes('?')||offerPush.test(reply)))return {bad:'decline_push'};
  if(move){
   if(out.sales_move!==move||retreat.test(reply))return {bad:'objection_move'};
   if(move==='show_proof'){
    if(!proof||words(proof)<5||words(proof)>23||!normalize(reply).includes(normalize(proof))||sensitiveClaim.test(proof)||ownerMetadata.test(proof))return {bad:'no_grounded_proof'};
    if(!await audit('sales_proof',proof,live.facts))return {bad:'proof_facts'};
    if(!freeOffer.test(reply))return {bad:'proof_has_no_low_risk_step'};
    nextStep=draftAvailable?null:'draft';
   }else{
    const q=reply.match(/[^.!?\n]+\?\s*$/u)?.[0]?.trim();
    const expected={probe_value:valueQuestion,probe_scope:scopeQuestion,probe_diy:diyQuestion,probe_trust:trustAxis}[move];
    if(!q||!expected.test(q))return {bad:'no_useful_objection_question'};
    const past=state.history.slice(-9).filter(m=>m.role==='assistant')
      .flatMap(m=>(m.content.match(/[^.!?\n]+\?/gu)||[]).map(normalize));
    if(past.includes(normalize(q)))return {bad:'repeated_objection_question'};
   }
  }
   const promiseAllowed=kind==='chat'&&hasOffer&&!draftAvailable&&!['stop','defer','budget_limit','checkout_simulated','approval_recorded'].includes(policy.mode)
   &&!objection?.kind?.match(/delay|decision/);
  if(promiseAllowed&&visibleDraftInvitation(reply))nextStep='draft';
  // An unconfirmed model hint cannot authorize writing; do not suppress an otherwise useful chat reply.
  if(nextStep==='opening'&&!freeOffer.test(reply))return {bad:'opening_is_free'};
  return {kind,reply,facts,objection,nextStep,proofLine:move==='show_proof'?proof:null};
 }
 let failure=null;
 const maxAttempts=askScript&&state.facts?.offer?3:2;
 const budgetEnds=Date.now()+40500;
 const creativeRepair={
  creative_facts:'כתבי טיוטה חדשה כמצב היפותטי מובן, בלי לייחס לעסק תכונות או ניסיון שלא נמסרו. היצמדי לסגנון שנבחר והשתמשי רק בפעולת הסיום המורשית. אם הקהל משפחתי, ההיפוך שובב אך נקי מרמיזות.',
  unsupported_number:'הסירי מספרים, תאריכים, כמות, תוצאה או מחיר. שמרי על אותו סגנון והישעני על עובדה שאומתה.',
  mode:'הבקשה היא לתסריט מלא. החזירי script כתוב; לא לענות בהצעה לכתוב ולא לשאול שוב.',
  creative_format:'החזירי 45–75 מילים של דיבור טבעי. בלי כותרות, הוראות בימוי, קישורים, תוויות דובר או הקדמות.',
  unearned_draft:'בקשה מפורשת מספיקה לכתוב תסריט אם המוצר ידוע; אין להמציא מאפיינים כדי למלא פרטים.'
 };
 async function reviewDraft(out){
  const ms=()=>Math.min(8500,Math.max(1800,budgetEnds-Date.now()));
  if(!standaloneDraft||typeof out?.alternate!=='string'||normalize(out.alternate)===normalize(out?.reply||''))return validate(out,ms());
  const a=await validate(out,ms(),true),b=await validate({...out,reply:out.alternate},ms(),true);
  const options=[a,b].filter(x=>!x.bad);
  if(!options.length)return a;
  if(options.length===1){
   const only=options[0];return await audit('script',only.reply,only.auditFacts,ms())?only:{bad:'creative_facts'};
  }
  const context=auditContext('script',a.auditFacts);
  const verdict=await call('noa_direct_draft_review',DRAFT_REVIEW,`${FACT_AUDIT}
בדקי את שני הטקסטים בנפרד באותה סכימה. אל תכתבי חלופה. אם שניהם נאמנים לבריף, בחרי preferred לפי מה שהיית שולחת כאדם: מובן מה מוכרים, ההיפוך שייך דווקא לעסק הזה, האמצע משנה את הסיטואציה, אין שורת הסבר שמקלקלת את הבדיחה. אם רק אחד עבר עובדתית, בחרי אותו בלי קשר לסגנון.`,{...context,a:a.reply,b:b.reply},ms(),1200);
  const validA=verified(verdict?.a,context),validB=verified(verdict?.b,context);
  if(validB&&(!validA||verdict.preferred==='b'))return b;
  return validA?a:{bad:'creative_facts'};
 }
 try{
  for(let attempt=0;attempt<maxAttempts;attempt++){
   if(Date.now()+4000>budgetEnds)break;
   const out=await call(attempt?'noa_direct_recover':'noa_direct_turn',turnSchema,turnPrompt,{...request,
     allowed_kinds:modes,allowed_moves:DIRECT_RULES[mode],...(failure?{rejected_for:failure}:{}) ,
     ...(comparisonPriceAnswer?{comparison_price_answer:'אל תחליפי את התשובה ל״למה זה יקר״ בדוגמה. price_explanation יופיע ראשון: קצר, כולל 590 ₪ לסרטון ערוך בהגשה שלך. אם המתחרה לפי הלקוח נותן אותה חבילה בפחות, אל תמציאי למה את עדיפה; אמרי ביושר שמה שאפשר לבחון הוא הכיוון שתכתבי לעסק שלו. proof_line רק שורת כתיבה מהעסק. reply רק הצעד החינמי הבא, בלי לטעון שעצם החינם מבדל. בלי מחיר המתחרה ובלי יותר משאלה אחת.'}:{}),
     ...(failure&&earnedPreview?{preview_repair:'העסק כבר ידוע ויש פרט שמספיק להדגמה. כתבי פתיח אחד בלבד מסוג idea, מבוסס על הרגע שתיאר, בלי שאלה, הסבר, הוראת צילום או תכונה שלא נמסרה.'}:{}),
     ...(failure==='no_useful_objection_question'?{sales_repair:'שאלה אחת ורק על ההבדל המסחרי שנבחר. נסחי אותה במילים קונקרטיות של הקונה, כגון כתיבה, צילום, עריכה, תקציב או הדבר שהוא מקבל. לא ״מה חשוב לך״ בלי לציין במה.'}:{}),
     ...(failure==='price'?{price_repair:'אל תחזרי על סכום שהלקוח ייחס למתחרה. אם נשאלת על המחיר של FRONT, המחיר היחיד שמותר להציג הוא 590 ₪; אחרת עני בלי לצטט סכום כלשהו. אל תציעי הנחה.'}:{}),
     ...(failure==='voice_register'?{style_repair:'הניסוח הקודם נשמע כמו שירות לקוחות או פגע בלקוח. אמרי את אותה עובדה ואותה שאלה בדיבור רגיל, קצר ולא מתחנף. אם הקריצה אינה טבעית, ותרי עליה. אל תשני את צעד המכירה שנקבע.'}:{}),
     ...(failure&&askScript?{repair_direction:creativeRepair[failure]||'נסחי מחדש תסריט קצר המבוסס על העסק והסגנון שניתנו, בלי טענה חדשה.'}:{})
   },Math.min(attempt?standaloneDraft?10000:7500:standaloneDraft?17000:14000,Math.max(2500,budgetEnds-Date.now()-4300)),attempt?standaloneDraft?1850:1500:2200);
   const result=await reviewDraft(out);
   if(!result.bad)return storeTurn(state,input,result.kind,result.reply,{...result,policy});
   failure=result.bad;
  }
 }catch(e){
  const temporary=['TimeoutError','AbortError'].includes(e?.name)||['model_unavailable','model_output_incomplete','model_output_invalid'].includes(e?.message);
  if(!['stop','defer'].includes(policy.mode)&&!((standaloneDraft||staticControl(policy.mode)||isPriceQuestion&&!policy.identity||policy.mode==='brief_changed')&&temporary))throw e;
 }
 if(['stop','defer'].includes(policy.mode))return storeTurn(state,input,'chat',null,{policy});
 if(policy.mode==='brief_changed')return storeTurn(state,input,'chat',`עברנו ל${state.facts.offer.value}. הטיוטה הקודמת לא חלה על ההצעה הזאת.`,{policy});
 if(standaloneDraft)return storeTurn(state,input,'chat','לא יצאה טיוטה מתאימה. הפרטים כבר אצלי; אפשר לנסות שוב בלי לכתוב אותם מחדש.',{
  policy,nextStep:'draft',retryDraft:{request:recoveredInput,revision:mode==='rewrite_draft'}
 });
 if(askScript&&!state.facts?.offer)return storeTurn(state,input,'question','מה העסק שלך מוכר?',{policy,facts:directStyle?[directStyle]:[]});
 const controlReply=staticControl(policy.mode);
 if(controlReply)return storeTurn(state,input,'chat',controlReply,{policy,nextStep:policy.mode==='checkout_no_draft'&&state.direct?.retryDraft?'draft':policy.mode==='checkout_waiting_approval'?'approve_draft':null,
  objection:policy.mode==='budget_limit'?{kind:'price',quote:input,hypothesis:'תקרת תקציב מפורשת'}:null});
 if(isPriceQuestion&&!policy.identity)return storeTurn(state,input,'chat',`${PRICE} ₪ לסרטון ערוך בהגשה שלי. התסריט בחינם, ומשלמים רק אחרי שאישרת אותו.`,{policy});
 throw Error('direct_rules_rejected'+(failure?':'+(askScript?'draft_':'')+failure:''));
}
