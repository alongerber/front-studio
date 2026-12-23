import test from 'node:test';
import assert from 'node:assert/strict';
import { EVAL_SCENARIOS, EXAMPLE_BANK, buildWarmPrompt, currentConversation, isCompliment,
  scoreEval, selectExamples, validateWarm, warmState } from '../lib/noa-warm-core.js';
import { unpackWarmReply, warmFallback, warmNoaReply } from '../lib/noa-agent.js';
import { aiDisclosure, noaIntroduction, offerText } from '../lib/noa-warm.js';

const user = content => ({role:'user', content});
const noa = content => ({role:'assistant', content});
const opening = noa(noaIntroduction + ' מה העסק שלך מוכר?');
const nameQuestion = noa('יש לי עם מה לעבוד. איך קוראים לעסק?');
const business = user('אני מוכר אופניים חשמליים');
const ready = [opening, business, nameQuestion, user('דו גלגל')];

test('conversation states match the offer, customer question and last discovery turn', () => {
  assert.ok(EVAL_SCENARIOS.length >= 20);
  for (const scenario of EVAL_SCENARIOS) {
    const state = warmState(scenario.history);
    for (const [key, expected] of Object.entries(scenario.expect))
      assert.equal(state[key], expected, scenario.id + ' ' + key);
    assert.equal(scoreEval(scenario, 'תשובה כללית').id, scenario.id);
  }
});

test('script examples cover different industries and moves without leaking their facts', () => {
  assert.ok(EXAMPLE_BANK.length >= 30);
  for (const example of EXAMPLE_BANK) {
    assert.ok(example.stage && example.vertical && example.mechanism && example.why && example.text);
  }
  const state = warmState(ready);
  const examples = selectExamples(state);
  assert.equal(examples.length, 4);
  assert.ok(examples.every(example => example.vertical !== state.facts.vertical));
  assert.ok(new Set(examples.map(example => example.mechanism)).size >= 2);
  const prompt = buildWarmPrompt(state, examples);
  assert.ok(prompt.length < 5200);
  assert.match(prompt, /70–100 מילים/u);
  assert.match(prompt, /במשפט הבא נקבי במוצר או בשירות/u);
  assert.match(prompt, /מקום מכירה או שריון רק כשהלקוח כתב/u);
  assert.doesNotMatch(prompt, /CLOSER|תקן אותי אם לא/u);
});

test('the first two sentences ground the offer and buying moment across different businesses', () => {
  const cases = [
    {
      name:'סמרטוקדו', offer:'סמרטוטים בריח אבוקדו', buyer:'סמרטוט מסריח בבית',
      opening:'יש לך סמרטוט מסריח בבית? לספונג׳ה הזאת יש לי סמרטוט בריח אבוקדו של סמרטוקדו.',
      body:'זה הסמרטוט שבדלי, כן? תפסיקי להסתכל על בעלך. לי לקח רגע להבין למה אני מקרבת סמרטוט לאף מרצוני. בדרך כלל אני מרחיקה את הראש עוד כשאני פותחת את הארון שמתחת לכיור. עכשיו אני מנגבת את השולחן ונזכרת שלפחות כשאני מנקה אני יכולה לבחור איזה ריח בא לי. בפעם הבאה שבא לכם ספונג׳ה בריח אבוקדו, חפשו סמרטוקדו.'
    },
    {
      name:'תריס חוזר', offer:'תיקון תריסים חשמליים', buyer:'התריס תקוע פתוח',
      opening:'גם השכן ממול מכיר אותך בפיג׳מה? תיקון תריסים חשמליים בשביל הרגע שבו התריס תקוע פתוח והסלון נהיה שידור חי.',
      body:'ניסיתי ללחוץ על הכפתור עוד פעם, כאילו בפעם הקודמת הוא פשוט היה עסוק. אחר כך עמדתי עם שמיכה מול החלון וחישבתי אם יותר קל להחליף תריס או להחליף את השכנים. הספיק לי רגע אחד שבו השכנה נופפה לי מהמטבח שלה, עוד לפני הקפה. אם התריס שלכם תקוע, פנו לתריס חוזר לתיקון.'
    },
    {
      name:'מסודר', offer:'הנהלת חשבונות לעסקים קטנים', buyer:'התיקייה שלך בנויה מכיסים של מכנסיים',
      opening:'כמה קבלות יש לך במכנסיים? הנהלת חשבונות לעסקים קטנים כשכל התיקייה שלך בנויה מכיסים של מכנסיים.',
      body:'הכנסתי יד לכיס ומצאתי קבלה על חניה, חשבונית מקופלת ומסטיק ששילם את המחיר על שניהם. צילמתי הכול ושלחתי לעצמי, ועכשיו יש לי עוד תיקייה שקוראים לה תמונות. עוד רגע גם האלבום מהחופשה ייחשב אצלי הוצאה משרדית. בשלב מסוים תוותרי על התפקיד החשוב של מיון לפי המכנסיים שלבשת ביום העסקה. לפרטים על הנהלת חשבונות לעסק, פנו למסודר.'
    }
  ];
  for (const {name, offer, buyer, opening, body} of cases) {
    const history = [user(`שם העסק שלי ${name}, אנחנו מוכרים ${offer}`)];
    const fields = {reply:'',brief_quote:offer,buyer_quote:buyer};
    const script = `${opening} ${body} עמד בציפיות?`;
    const read = (overrides = {}) => unpackWarmReply(JSON.stringify({...fields,script,...overrides}),history,[]);
    const draft = read();
    assert.equal(draft?.invalid,undefined,`${name}: ${draft?.failures}`);
    assert.equal(draft?.text,script,name);
    assert.match(read({script:'רגע. בואו תראו. ' + script}).failures.join(' '),/הצעה בפתיחה/u,name);
    assert.match(read({buyer_quote:'עמד בציפיות'}).failures.join(' '),/רלוונטיות בפתיחה/u,name);
    assert.match(read({script:`גבירותיי ורבותיי, ${name}. תראו מה יש לי בשבילכם. ${script}`}).failures.join(' '),/הצעה בפתיחה/u,name);
    if (name === 'תריס חוזר') assert.match(read({script:script.replace('תיקון תריסים חשמליים','תריסים חשמליים')}).failures.join(' '),/הצעה בפתיחה/u);
  }
});

test('script and response validation reject generic writing, fabricated services, claims and false approval', () => {
  const state = warmState(ready);
  const cases = [
    ['אופניים חשמליים שלנו במשלוח תוך 20 דקות ואחריות לכל החיים. עמד בציפיות?', true, /שירות|מספר/u],
    ['האופניים מתקפלים בשנייה ואפשר להטעין אותם בלי שקע. עמד בציפיות?', true, /מפרט חשמל.*זמן פעולה/u],
    ['מכינים לחמים קריספיים שמגיעים טריים. עמד בציפיות?', true, /טריות.*מרקם/u],
    ['חפשו סמרטוקדו בכל סופר. עמד בציפיות?', true, /מקום מכירה/u],
    ['כתבו לנו ונשמור לכם חלה. עמד בציפיות?', true, /שריון/u],
    ['תיקון התריס לוקח שעה. עמד בציפיות?', true, /זמן שירות/u],
    ['יש לנו חלות עם קליפה מתפצחת. עמד בציפיות?', true, /מרקם/u],
    [Array(75).fill('משהו').join(' ') + ' עמד בציפיות?', true, /גנרי/u],
    [Array(100).fill('אופניים').join(' ') + ' עמד בציפיות?', true, /אורך/u],
    ['מה העסק מוכר? ואיך קוראים לו?', false, /יותר משאלה/u],
    ['אין מה להסביר. https://example.test/order', false, /קישור/u],
    ['מאשר את התסריט AABBCCDDEE', false, /קוד אישור/u],
    ['אשמח לעזור, ברור שזה יגביר לך מכירות 😀', false, /ביטוי אסור/u],
    ['אם תביא לקוח אחד שילמת, זה חצי לקוח.', false, /ROI/u],
    ['כמה שווה לך לקוח? כדאי שנחשב ביחד.', false, /שווי לקוח/u],
  ];
  for (const [candidate, isScript, reason] of cases) {
    const result = validateWarm(candidate, state, [], {isScript});
    assert.equal(result.ok, false, candidate.slice(0, 55));
    assert.match(result.failures.join(' '), reason);
  }
  const examples = selectExamples(state);
  assert.match(validateWarm(examples[0].text, state, examples).failures.join(' '), /העתקה/u);
  const rhetorical = 'מי שוב מאחר? ' + Array(36).fill('אופניים חשמליים').join(' ') + ' עמד בציפיות?';
  assert.doesNotMatch(validateWarm(rhetorical,state,[],{isScript:true}).failures.join(' '), /יותר משאלה/u);
});

test('after two distinct discovery questions, a known business receives the script immediately', () => {
  assert.equal(warmState([opening,business]).nextQuestion, 'name');
  assert.equal(warmState([opening,business]).mustScript, false);
  assert.equal(warmState(ready).mustScript, true);
  assert.equal(warmState(ready).discoveryQs, 2);
  assert.equal(warmState(ready).brief.name, 'דו גלגל');
  const both = warmState([user('שם העסק שלי דו גלגל, אנחנו מוכרים אופניים חשמליים')]);
  assert.equal(both.mustScript, true);
  assert.equal(both.brief.name, 'דו גלגל');
});

test('vague answers receive clarification and unusual offers receive a neutral question', async () => {
  const empty = await warmNoaReply([opening,user('הכול'),nameQuestion,user('שהוא טוב')]);
  assert.match(empty.text,/למשל/u);
  assert.doesNotMatch(empty.text,/בלי עסק|עוצרת כאן/u);
  const idea = [opening,user('עננים בצנצנת')];
  const check = await warmNoaReply(idea);
  assert.equal(check.script, false);
  assert.match(check.text,/מה מקבלים בפועל/u);
  assert.doesNotMatch(check.text,/מערכון|עסק פעיל/u);
  const clarification=await warmNoaReply([...idea,noa(check.text),user('מה הכוונה?')]);
  assert.match(clarification.text,/דוגמה/u);
  assert.doesNotMatch(clarification.text,/מערכון|עוצרת כאן/u);
  const no = await warmNoaReply([...idea,noa(check.text),user('לא')]);
  assert.doesNotMatch(no.text,/תסריט|\?/u);
  assert.match((await warmNoaReply([...idea,noa(check.text),user('לא'),noa(no.text),user('מי אתם?')])).text,/FRONT/u);
});

test('one-word discovery answer is grounded in the last question while an explicit price inquiry is answered', async () => {
  const history = [business,noa('מה הלקוחות שלך שואלים?')];
  const reply = await warmNoaReply([...history,user('מחיר')]);
  assert.doesNotMatch(reply.text,/590|990/u);
  assert.equal(warmState([...history,user('מחיר')]).facts.joined.includes('מחיר'), true);
  const price = await warmNoaReply([...history,user('מה המחיר?')]);
  assert.equal(price.text,offerText);
});

test('details and tools are answered even when discovery is interrupted or lacks a real business', async () => {
  const history = [opening,business,nameQuestion,user('אני צריך פרטים עליכם')];
  const details = await warmNoaReply(history);
  assert.match(details.text,/FRONT.*40 שניות.*עריכה.*כתוביות/u);
  assert.doesNotMatch(details.text,/אופניים|מניחה|\?|590/u);
  assert.equal((await warmNoaReply([...history,noa(details.text),user('באילו כלים אתם משתמשים?')])).text, aiDisclosure);
  const brief = await warmNoaReply([opening,business,user('חסרים פרטים לא?')]);
  assert.match(brief.text,/יש לי מה העסק מוכר.*איך קוראים לעסק\?/u);
});

test('money, trust, effort and delay receive separate replies and no second solicitation', async () => {
  const expensive = await warmNoaReply([user('מוגזם')]);
  assert.match(expensive.text,/תסריט קוראים בחינם/u);
  assert.doesNotMatch(expensive.text,/590|990|חצי לקוח/u);
  assert.equal((expensive.text.match(/\?/g) || []).length,1);
  const time = await warmNoaReply([user('אין לי זמן')]);
  assert.match(time.text,/אין צורך להצטלם.*אלון מפיק/u);
  const ai = await warmNoaReply([user('זה נראה AI')]);
  assert.match(ai.text,/אני דמות AI\. אלון מנהל את ההפקה.*https:\/\//u);
  assert.doesNotMatch(ai.text,/מצלמת בעצמי|לקוחות אומרים/u);
  const after = await warmNoaReply([user('מוגזם'),noa(expensive.text),user('לא')]);
  assert.match(after.text,/עוצרת כאן/u);
  assert.doesNotMatch(after.text,/\?|תסריט/u);
});

test('fresh familiar greeting discards old business and compliments do not advance discovery', async () => {
  const history = [business, nameQuestion, user('היי יפה'), opening, user('את אלופה')];
  assert.equal(currentConversation(history).length,3);
  assert.equal(warmState(history).knows,false);
  assert.equal(warmState(history).answeredQuestion,false);
  assert.doesNotMatch(warmFallback(warmState(history)), /אופניים|לכתוב לך/u);
  assert.equal(isCompliment('את אלופה, אני מוכר אופניים חשמליים'), false);
  assert.equal(warmState([opening,user('את אלופה, אני מוכר אופניים חשמליים')]).knows, true);
});

test('availability is checked before stating launch price', async () => {
  const price = await warmNoaReply([user('מה המחיר?')], {offerAvailable: async () => false});
  assert.match(price.text,/כל מקומות ההשקה תפוסים/u);
  assert.doesNotMatch(price.text,/590|990/u);
});
