import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EXAMPLE_BANK, NEGATIVE_EXAMPLE, EVAL_SCENARIOS, warmState, selectExamples, validateWarm, scoreEval, buildWarmPrompt, classifyObjection, detectBuyingSignal, explainsOffer, isCompliment } from '../lib/noa-warm-core.js';

const intro = 'היי, אני נועה. אני כותבת ומגישה פרסומות קצרות לעסקים. קודם שולחת תסריט בחינם לקריאה, ורק אם מאשרים אותו מפיקים סרטון. מה העסק שלך מוכר?';

test('example bank has 30+ tagged examples', () => {
  assert.ok(EXAMPLE_BANK.length >= 30, String(EXAMPLE_BANK.length));
  for (const e of EXAMPLE_BANK) assert.ok(e.stage && e.vertical && e.mechanism && e.why && e.text);
});

test('state machine: stage, price gate, script obligation', () => {
  let pass = 0;
  for (const sc of EVAL_SCENARIOS) {
    const st = warmState(sc.history);
    if (sc.expect.stage) assert.equal(st.stage, sc.expect.stage, sc.id);
    if (sc.expect.noPrice) assert.equal(st.priceAllowed, false, sc.id);
    if (sc.expect.mustScript) assert.equal(st.mustScript, true, sc.id);
    if (sc.expect.priceAllowed) assert.equal(st.priceAllowed, true, sc.id);
    if (sc.expect.noScriptOffer) assert.equal(st.scriptOfferAllowed, false, sc.id);
    if (sc.expect.objection) assert.equal(st.objection, sc.expect.objection, sc.id);
    if (sc.expect.buyingSignal) assert.equal(st.buyingSignal, sc.expect.buyingSignal, sc.id);
    if (sc.expect.vagueMove) assert.equal(st.vagueMove, sc.expect.vagueMove, sc.id);
    if ('budgetExhausted' in sc.expect) assert.equal(st.budgetExhausted, sc.expect.budgetExhausted, sc.id);
    if (sc.expect.needsIsolate) assert.equal(st.needsIsolate, true, sc.id);
    if (sc.expect.isolateConfirmed) assert.equal(st.isolateConfirmed, true, sc.id);
    assert.ok(st.maxQuestionsBeforeScript <= 2, sc.id);
    pass++;
  }
  assert.ok(pass >= 20);
});

test('examples injected are other-vertical and diverse', () => {
  const st = warmState([{role:'user',content:'יש לי מאפייה, חלות לשישי. תכתבי תסריט'}]);
  const ex = selectExamples(st);
  assert.equal(ex.length, 4);
  assert.ok(ex.every(e => e.vertical !== 'bakery'));
  assert.ok(new Set(ex.map(e => e.mechanism)).size >= 2);
  const prompt = buildWarmPrompt(st, ex);
  assert.ok(prompt.length < 5200, 'prompt short: ' + prompt.length);
  assert.ok(prompt.includes('למה זה עובד'));
});

test('validators catch generic, copy, invented, early price, forbidden', () => {
  const cases = [
    // early price + generic on opening
    [[{role:'user',content:'חיתולים למבוגרים'}], '590 ₪ לסרטון ערוך של 40 שניות בהגשה שלי. התסריט בחינם, משלמים רק אם אישרת אותו. מה העסק מוכר?', false],
    // forbidden + emoji
    [[{role:'user',content:'יקר לי'}], 'אשמח לעזור לך! זה פתרון מושלם 😀', false],
    // invented number/service in script
    [[{role:'user',content:'מאפייה, חלות לשישי. תכתבי תסריט'}],
      'בשישי בבוקר כולם רצים למאפייה שלנו כי החלות חמות ויש משלוח חינם תוך 20 דקות לכל בית שאן וגם אחריות לכל החיים על כל חלה שיוצאת מהתנור שלנו בבוקר מוקדם עם ריח שממלא את כל הרחוב וגורם לכולם לעצור ולהיכנס פנימה בלי לחשוב פעמיים על שום דבר אחר היום', true],
    // question instead of script
    [[{role:'user',content:'מוסך פוליש וננו, תכתבי תסריט'}], 'מה בדיוק אתה מוכר?', false],
    // two questions
    [[{role:'user',content:'יקר לי'}], 'יקר יחסית למה? ומה התקציב שלך?', false],
  ];
  for (const [history, text, isScript] of cases) {
    const st = warmState(history);
    const v = validateWarm(text, st, selectExamples(st), {isScript});
    assert.equal(v.ok, false, text.slice(0, 40) + ' -> ' + v.failures.join(','));
  }
  // copy: exact example text injected
  const st = warmState([{role:'user',content:'יקר לי'}]);
  const ex = selectExamples(st);
  const v = validateWarm(ex[0].text, st, ex);
  assert.equal(v.ok, false);
  assert.ok(v.failures.some(f => f.includes('העתקה')));
});

test('validators pass a clear introduction and a firm budget reply', () => {
  const good = [
    [[{role:'user',content:'חיתולים למבוגרים'}], intro, false],
    [[{role:'user',content:'יש לי מקסימום 350'}], 'אז לא היום. המחיר שלי 590 ולא אזיז אותו כדי לסגור. כשהתקציב יתאים, התסריט עדיין בחינם.', false],
  ];
  for (const [history, text, isScript] of good) {
    const st = warmState(history);
    const v = validateWarm(text, st, [], {isScript});
    assert.equal(v.ok, true, v.failures.join(','));
  }
});

test('pacing: no script fired in messages 1-2, delivered after signal', () => {
  const fired = 'הקונדום בארנק שלך בן יותר מהרבה נכדים. רוצה תסריט שמנקה את האבק מהשיחה אצלך בבית המרקחת?';
  // message 1: firing fails
  let st = warmState([{role:'user',content:'אמצעי מניעה לגיל הזהב'}]);
  let v = validateWarm(fired, st, []);
  assert.equal(v.ok, false);
  assert.ok(v.failures.some(f => f.includes('מוקדמת')), v.failures.join(','));
  // message 2 (after one answer): still fails, conversation first
  st = warmState([
    {role:'user',content:'אמצעי מניעה לגיל הזהב'},
    {role:'assistant',content:'מי מזמין אצלכם, הוא או הילדים שלו?'},
    {role:'user',content:'בדרך כלל הילדים מזמינים להורים, בדיסקרטיות'}]);
  assert.equal(st.stage, 'discovery');
  v = validateWarm(fired, st, []);
  assert.equal(v.ok, false);
  // conversational reply passes in both
  const chat = intro;
  assert.equal(validateWarm(chat, st, []).ok, true, validateWarm(chat, st, []).failures.join(','));
  // after interest + 2 exchanges: script obligation on
  st = warmState([
    {role:'user',content:'אמצעי מניעה לגיל הזהב'},
    {role:'assistant',content:'מי מזמין אצלכם, הוא או הילדים שלו?'},
    {role:'user',content:'הילדים מזמינים להורים'},
    {role:'assistant',content:'מה הכי חשוב להם, דיסקרטיות או מחיר?'},
    {role:'user',content:'דיסקרטיות. יאללה, מעניין אותי'}]);
  assert.equal(st.mustScript, true);
  assert.equal(st.scriptOfferAllowed, true);
});

test('eval scorer runs all scenarios', () => {
  assert.ok(EVAL_SCENARIOS.length >= 20);
  for (const sc of EVAL_SCENARIOS) {
    const r = scoreEval(sc, 'תשובה גנרית לגמרי בלי שום פרט');
    assert.ok(r.id && r.stage);
  }
});

test('restraint: discovery examples are mostly plain, objection examples sharp', () => {
  const disc = warmState([
    {role:'user',content:'אמצעי מניעה לגיל הזהב'},
    {role:'assistant',content:'מי מזמין אצלכם בדרך כלל?'},
    {role:'user',content:'הילדים מזמינים להורים'}]);
  const exD = selectExamples(disc);
  assert.ok(exD.every(e => e.mechanism === 'plain'),
    'discovery plain only: ' + exD.map(e => e.mechanism).join(','));
  const obj = warmState([{role:'user',content:'יקר לי'}]);
  const exO = selectExamples(obj);
  assert.ok(exO.filter(e => e.mechanism !== 'plain').length >= 2, 'objection sharp majority: ' + exO.map(e => e.mechanism).join(','));
  assert.ok(exO.some(e => e.mechanism === 'plain'), 'objection one plain follow-up example');
  const prompt = buildWarmPrompt(disc, exD);
  assert.ok(prompt.includes('יודעת איפה לשלוף'), 'restraint rule in prompt');
  assert.ok(prompt.length < 5200, 'prompt short: ' + prompt.length);
});

test('restraint validator: wit streak in conversation fails, plain passes', () => {
  const history = [
    {role:'user',content:'אמצעי מניעה לגיל הזהב'},
    {role:'assistant',content:'הקונדום בארנק שלך בן יותר מהרבה נכדים. מי מזמין אצלכם?'},
    {role:'user',content:'הילדים מזמינים להורים'}];
  const st = warmState(history);
  const witty = validateWarm('אצלי הוא נראה גדול גם כשהוא קטן. ומה הכי חשוב להם?', st, []);
  assert.equal(witty.ok, false);
  assert.ok(witty.failures.some(f => f.includes('פאנץ׳ בשלב שיחה')), witty.failures.join(','));
  const plain = validateWarm(intro, st, []);
  assert.equal(plain.ok, true, plain.failures.join(','));
  // key moment: wit allowed on objection even after a witty turn
  const obj = warmState([...history, {role:'user',content:'יקר לי'}]);
  assert.equal(obj.stage, 'objection');
  const sharp = validateWarm('מובן. רק שלא תשלם שקל לפני שקראת תסריט ואישרת אותו. זה הדבר היחיד שמפריע, או שיש עוד משהו?', obj, []);
  assert.equal(sharp.ok, true, sharp.failures.join(','));
});

test('objection classification and buying signals', () => {
  assert.equal(classifyObjection('לא הבנתי. למה אתם ככ יקרים?'), 'price');
  assert.equal(classifyObjection('לא הבנתי'), 'confused');
  assert.equal(classifyObjection('יש לי מקסימום 350'), 'hard-budget');
  assert.equal(classifyObjection('לא מעוניין'), 'not-interested');
  assert.equal(detectBuyingSignal('איך מתחילים?'), 'start');
  assert.equal(detectBuyingSignal('שלחי'), 'send');
  assert.equal(detectBuyingSignal('כמה עולה?'), 'price');
  const prompt = buildWarmPrompt(warmState([{role:'user',content:'יקר לי'}]),
    selectExamples(warmState([{role:'user',content:'יקר לי'}])));
  assert.ok(prompt.includes('התנגדות שזוהתה'), 'objection move injected');
  assert.ok(prompt.includes('לא ככה'), 'negative example named in prompt');
  assert.ok(prompt.length < 5200, 'prompt short: ' + prompt.length);
});

test('lizard regression: forced question and two questions fail, simple passes', () => {
  const sc = EVAL_SCENARIOS.find(x => x.id === 'lizard-price');
  const st = warmState(sc.history);
  assert.equal(st.stage, 'objection');
  assert.equal(st.objection, 'price');
  const forced = validateWarm(NEGATIVE_EXAMPLE, st, []);
  assert.equal(forced.ok, false);
  assert.ok(forced.failures.some(f => f.includes('מאולצת')), forced.failures.join(','));
  const two = validateWarm('יקר זה כשמשלמים לפני שמבינים. מה היית רוצה שיקרה אחרי סרטון כזה? איזו לטאה?', st, []);
  assert.equal(two.ok, false);
  assert.ok(two.failures.some(f => f.includes('יותר משאלה אחת')), two.failures.join(','));
  const simple = validateWarm('מובן. אצלי לא משלמים לפני שקוראים תסריט ומאשרים אותו, אז הסיכון אפס. זה הדבר היחיד שמפריע, או שיש עוד משהו?', st, []);
  assert.equal(simple.ok, true, simple.failures.join(','));
});

test('unknown business: no invented profession, neutral examples only', () => {
  const history = [
    {role:'assistant',content:'היי, אני נועה. ספר לי על העסק שלך.'},
    {role:'user',content:'מה קורה יפיפיה?'}];
  const st = warmState(history);
  assert.equal(st.facts.vertical, 'unknown');
  const ex = selectExamples(st);
  assert.ok(ex.every(e => e.vertical === 'any'), 'neutral examples: ' + ex.map(e => e.vertical).join(','));
  const bad = validateWarm('היי. לא יודעת אם יפיפיה זה קשור למנעולנות שלך או סתם סגנון דיבור, אבל נזרום. מה הכי הרבה שואלים אותך כשהם צריכים פריצה?', st, ex);
  assert.equal(bad.ok, false);
  assert.ok(bad.failures.some(f => f.includes('מקצוע מומצא') || f.includes('מנעולנות')), bad.failures.join(','));
  const good = validateWarm(intro, st, ex);
  assert.equal(good.ok, true, good.failures.join(','));
  const prompt = buildWarmPrompt(st, ex);
  assert.ok(prompt.includes('לא מנחשת'), 'no-guess rule in prompt');
  assert.ok(!prompt.includes('מנעול חכם'), 'no locksmith example leaked');
});


test('clear conversation regression: no quoted punch, explain offer, ask one question', () => {
  const opening = 'היי, אני נועה. אני כותבת ומגישה פרסומות קצרות לעסקים. קודם שולחת תסריט בחינם לקריאה, ורק אם מאשרים אותו מפיקים סרטון. מה העסק שלך מוכר?';
  assert.equal(explainsOffer(opening), true);
  const history = [
    {role:'assistant',content:opening},
    {role:'user',content:'חיתולים לסוסים'}];
  const st = warmState(history);
  assert.equal(st.stage, 'discovery');
  assert.equal(st.offerExplained, true);
  assert.equal(st.needsOfferExplanation, false);
  const punch = validateWarm('"הבטחתי לטייל בטבע בלי הפתעות. אולי חוץ מאחת, אבל יש לזה חיתול."', st, selectExamples(st));
  assert.equal(punch.ok, false);
  assert.ok(punch.failures.some(f => f.includes('אין שאלה ברורה')), punch.failures.join(','));
  assert.ok(punch.failures.some(f => f.includes('פאנץ׳ מצוטטת')), punch.failures.join(','));
  const clear = validateWarm('חיתולים לסוסים. מי קונה אצלך בדרך כלל, בעלי סוסים פרטיים או חוות?', st, selectExamples(st));
  assert.equal(clear.ok, true, clear.failures.join(','));
  assert.ok(selectExamples(st).every(e => e.mechanism === 'plain'));

  // Direct arrival with a business, before any opening explained the offer.
  const direct = warmState([{role:'user',content:'חיתולים לסוסים'}]);
  assert.equal(direct.needsOfferExplanation, true);
  const unexplained = validateWarm('חיתולים לסוסים. מי קונה אצלך בדרך כלל?', direct, []);
  assert.equal(unexplained.ok, false);
  assert.ok(unexplained.failures.some(f => f.includes('חסר הסבר הצעה')), unexplained.failures.join(','));
  const explained = validateWarm(intro, direct, []);
  assert.equal(explained.ok, true, explained.failures.join(','));
  const prompt = buildWarmPrompt(direct, selectExamples(direct));
  assert.ok(prompt.includes('מבנה התשובה קבוע'), 'clear structure in prompt');
  assert.ok(prompt.includes('אין פאנץ׳, הוק, סצנה'), 'no punch in prompt');
  assert.ok(prompt.length < 5200, 'prompt short: ' + prompt.length);
});

test('a compliment is not an answer about the business or a reason to reuse an older inquiry', () => {
  const old = [
    { role: 'user', content: 'אני מוכר חיתולים לסוסים' },
    { role: 'assistant', content: 'מי קונה אצלך בדרך כלל, רוכבים או חוות?' },
  ];
  const greeting = [{ role: 'user', content: 'שלום נועה' }, { role: 'assistant', content: intro }];
  const compliment = { role: 'user', content: 'את מהממת ❤️' };
  const invented = 'חיתולים לסוסים זה לא משהו שרואים כל יום. רוצה תסריט קצר בחינם שיפתיע גם את הרוכבים הכי ותיקים?';
  for (const history of [[...greeting, compliment], [...old, ...greeting, compliment]]) {
    const state = warmState(history);
    assert.equal(state.knows, false);
    assert.equal(state.hasBusinessSignal, false);
    assert.equal(state.answeredQuestion, false);
    assert.equal(state.vagueMove, null);
    assert.doesNotMatch(state.facts.joined, /מהממת|חיתולים לסוסים/u);
    assert.equal(validateWarm(invented, state, []).ok, false);
  }
  const honey = { role: 'user', content: 'את מהממת, מוכר דבש' };
  assert.equal(isCompliment(honey.content), false);
  const businessState = warmState([...old, ...greeting, compliment, honey]);
  assert.equal(businessState.hasBusinessSignal, true);
  assert.match(businessState.facts.joined, /מוכר דבש/u);
  assert.doesNotMatch(businessState.facts.joined, /חיתולים לסוסים/u);
  assert.equal(warmState([...old, {role:'user',content:'רוצה להמשיך עם התסריט'}]).knows, true);
});

test('fixed openings explain the offer before asking about the business', () => {
  const html = readFileSync(new URL('../noa-test.html', import.meta.url), 'utf8');
  const whatsapp = readFileSync(new URL('../lib/whatsapp.js', import.meta.url), 'utf8');
  for (const text of [html, whatsapp]) {
    assert.ok(text.includes('אני כותבת ומגישה פרסומות קצרות לעסקים'));
    assert.ok(text.includes('תסריט בחינם לקריאה'));
    assert.ok(text.includes('מה העסק שלך מוכר?'));
  }
});

test('hormozi: vague answer gets one closed choice, then assumption and move', () => {
  const opening = 'היי, אני נועה. אני כותבת ומגישה פרסומות קצרות לעסקים. קודם שולחת תסריט בחינם לקריאה, ורק אם מאשרים אותו מפיקים סרטון. מה העסק שלך מוכר?';
  let st = warmState([{role:'assistant',content:opening},{role:'user',content:'מסורת יבוסית'}]);
  assert.equal(st.vagueMove, 'closed-choice');
  const open = validateWarm('מסורת יבוסית? ספר לי עוד, מה העסק עושה בדיוק ולמי?', st, []);
  assert.equal(open.ok, false);
  assert.ok(open.failures.some(f => f.includes('בחירה סגורה')), open.failures.join(','));
  const closed = validateWarm('מסורת יבוסית, זה מוצר שאנשים קונים או שירות שמזמינים ממך?', st, selectExamples(st));
  assert.equal(closed.ok, true, closed.failures.join(','));
  // still vague: stated assumption for correction + script offer, no new question
  st = warmState([{role:'assistant',content:opening},{role:'user',content:'מסורת יבוסית'},
    {role:'assistant',content:'מסורת יבוסית, זה מוצר שאנשים קונים או שירות שמזמינים?'},
    {role:'user',content:'משהו כזה'}]);
  assert.equal(st.vagueMove, 'assume');
  const interrogate = validateWarm('משהו כזה מה? מי הלקוחות שלך?', st, []);
  assert.equal(interrogate.ok, false);
  const assume = validateWarm('אני מניחה שמסורת יבוסית נמכרת לאנשים פרטיים, תקן אותי אם טעיתי. רוצה תסריט בחינם לקריאה?', st, selectExamples(st));
  assert.equal(assume.ok, true, assume.failures.join(','));
  const prompt = buildWarmPrompt(st, selectExamples(st));
  assert.ok(prompt.includes('תקן אותי אם לא'), 'assume directive in prompt');
  assert.ok(prompt.length < 5200, 'prompt short: ' + prompt.length);
});

test('hormozi: expensive with no known business isolates, zero risk, no ROI', () => {
  const st = warmState([{role:'user',content:'יקר לי'}]);
  assert.equal(st.knows, false);
  assert.equal(st.needsIsolate, true);
  const good = validateWarm('מובן. רק שלא תשלם שקל לפני שקראת תסריט ואישרת אותו. זה הדבר היחיד שמפריע, או שיש עוד משהו?', st, []);
  assert.equal(good.ok, true, good.failures.join(','));
  const interrogate = validateWarm('מובן, אבל מה העסק שלך מוכר ולמי?', st, []);
  assert.equal(interrogate.ok, false);
  assert.ok(interrogate.failures.some(f => f.includes('בידוד')), interrogate.failures.join(','));
  const roi = validateWarm('זה יחזיר את עצמו תוך שני לקוחות. זה הדבר היחיד שמפריע?', st, []);
  assert.equal(roi.ok, false);
  assert.ok(roi.failures.some(f => f.includes('ROI')), roi.failures.join(','));
  const costQ = validateWarm('כמה שווה לך לקוח אחד? התסריט בחינם. זה הדבר היחיד שמפריע?', st, []);
  assert.equal(costQ.ok, false);
  assert.ok(costQ.failures.some(f => f.includes('שווי לקוח')), costQ.failures.join(','));
  // confirmed isolate with unknown business: reinforce + next step, no re-isolate
  const confirmed = warmState([{role:'user',content:'יקר לי'},
    {role:'assistant',content:'מובן. רק שלא תשלם שקל לפני שקראת תסריט ואישרת אותו. זה הדבר היחיד שמפריע, או שיש עוד משהו?'},
    {role:'user',content:'כן, רק זה'}]);
  assert.equal(confirmed.isolateConfirmed, true);
  const reinforce = validateWarm(intro, confirmed, []);
  assert.equal(reinforce.ok, true, reinforce.failures.join(','));
  const again = validateWarm('זה הדבר היחיד שמפריע?', confirmed, []);
  assert.equal(again.ok, false);
});

test('hormozi: max 2 discovery questions, then script offer (horse diapers)', () => {
  const opening = 'היי, אני נועה. אני כותבת ומגישה פרסומות קצרות לעסקים. קודם שולחת תסריט בחינם לקריאה, ורק אם מאשרים אותו מפיקים סרטון. מה העסק שלך מוכר?';
  let st = warmState([{role:'assistant',content:opening},{role:'user',content:'חיתולים לסוסים'}]);
  assert.equal(st.budgetExhausted, false);
  const label = validateWarm('חיתולים לסוסים. מי קונה אצלך בדרך כלל, בעלי סוסים פרטיים או חוות?', st, selectExamples(st));
  assert.equal(label.ok, true, label.failures.join(','));
  st = warmState([{role:'assistant',content:opening},{role:'user',content:'חיתולים לסוסים'},
    {role:'assistant',content:'חיתולים לסוסים. מי קונה אצלך בדרך כלל, בעלי סוסים פרטיים או חוות?'},
    {role:'user',content:'בעלי סוסים פרטיים'}]);
  assert.equal(st.discoveryQs, 2);
  assert.equal(st.budgetExhausted, true);
  const more = validateWarm('בעלי סוסים פרטיים. ומה הם שואלים לפני שהם קונים חיתולים?', st, []);
  assert.equal(more.ok, false);
  assert.ok(more.failures.some(f => f.includes('תקציב הגילוי')), more.failures.join(','));
  const offer = validateWarm('לכתוב לך תסריט בחינם שידבר לבעלי סוסים פרטיים?', st, selectExamples(st));
  assert.equal(offer.ok, true, offer.failures.join(','));
});

test('hormozi: price, discount and prompt carry value/zero-risk, no invented ROI', () => {
  const price = warmState([{role:'user',content:'כמה עולה?'}]);
  const goodPrice = validateWarm('590 ₪ לסרטון של כ־40 שניות. התסריט בחינם ומשלמים רק אחרי אישור. מה העסק שלך מוכר?', price, []);
  assert.equal(goodPrice.ok, true, goodPrice.failures.join(','));
  const barePrice = validateWarm('590 ₪.', price, []);
  assert.equal(barePrice.ok, false);
  const promotion = validateWarm('590 ₪ במקום 990 לעשרת הראשונים. התסריט בחינם ומשלמים רק אחרי אישור. מה העסק שלך מוכר?', price, []);
  assert.ok(promotion.failures.includes('ביטוי אסור: מבצע שלא הוגדר'));
  const discount = warmState([{role:'user',content:'תעשי לי הנחה ואני סוגר'}]);
  const goodDiscount = validateWarm('אין הנחות, המחיר קבוע. התסריט בחינם הוא ההוכחה. זה הדבר היחיד שמפריע, או שיש עוד משהו?', discount, []);
  assert.equal(goodDiscount.ok, true, goodDiscount.failures.join(','));
  for (const sc of EVAL_SCENARIOS) {
    const st = warmState(sc.history);
    const prompt = buildWarmPrompt(st, selectExamples(st));
    assert.ok(prompt.length < 5200, sc.id + ' prompt short: ' + prompt.length);
    assert.ok(prompt.includes('ערך לפני מחיר'), sc.id); assert.ok(!prompt.includes('CLOSER'), sc.id);
    assert.ok(prompt.includes('מקסימום 2 שאלות גילוי'), sc.id);
    assert.doesNotMatch(prompt, /990 לעשרת הראשונים/);
    if (st.needsIsolate) assert.ok(prompt.includes('הדבר היחיד שמפריע'), sc.id);
  }
});

test('fallback is stage-aware, never another discovery interrogation', () => {
  const agent = readFileSync(new URL('../lib/noa-agent.js', import.meta.url), 'utf8');
  assert.ok(agent.includes('warmFallback(state)'), 'stage-aware fallback wired');
  assert.ok(!agent.includes('ספר לי עוד קצת, מי קונה'), 'old interrogation fallback gone');
  assert.ok(agent.includes('הדבר היחיד שמפריע'), 'objection fallback isolates');
  assert.ok(agent.includes('תקן אותי אם לא'), 'vague fallback assumes and moves');
  const html = readFileSync(new URL('../noa-test.html', import.meta.url), 'utf8');
  assert.ok(html.includes('מסורת יבוסית') && html.includes('חיתולים לסוסים'), 'regression chips on test page');
});

test('final refinement: empty twice, second no, banned filler, script shape', () => {
  const empty = warmState([{role:'assistant',content:'מה העסק מוכר?'},{role:'user',content:'לא יודע'},
    {role:'assistant',content:'מה מוכרים?'},{role:'user',content:'סתם'}]);
  assert.equal(empty.stage,'parting');
  assert.equal(validateWarm('בלי עסק אין לי על מה לכתוב. כשיהיה שם ומה מוכרים, אני פה.',empty,[]).ok,true);
  assert.equal(validateWarm('מה העסק מוכר?',empty,[]).ok,false);
  const second = warmState([{role:'user',content:'יקר לי'},
    {role:'assistant',content:'קודם קוראים תסריט בחינם. זה הדבר היחיד שמפריע, או שיש עוד משהו?'},
    {role:'user',content:'עדיין יקר'}]);
  assert.equal(second.stage,'parting');
  assert.equal(validateWarm('בסדר, עוצרת כאן.',second,[]).ok,true);
  const price = warmState([{role:'user',content:'כמה עולה?'}]);
  assert.equal(validateWarm('מעולה, 590 ₪. התסריט בחינם ומשלמים רק אחרי אישור. מה העסק מוכר?',price,[]).ok,false);
  const scriptState = warmState([{role:'user',content:'מאפייה, חלות לשישי. תכתבי תסריט'}]);
  const short = validateWarm('חלות חמות בשישי בבוקר במאפייה שלנו. עמד בציפיות?',scriptState,[],{isScript:true});
  assert.equal(short.ok,false);
  const script = 'שישי בבוקר, אני נכנסת למאפייה ובטוחה שהחלות הן לארוחה. אני מרימה אחת ומגיעה לדלת. בדיוק שם אני חוזרת פנימה ולוקחת עוד אחת, כי אני כבר יודעת מה קורה בבית כשהחלה נשארת על השולחן. השם שלי כתוב על השקית, ככה אף אחד לא יוכל לטעון שהיא בשביל האורחים. אם גם אצלכם חלות של שישי נגמרות עוד לפני הארוחה, בואו למאפייה. עמד בציפיות?';
  assert.equal(validateWarm(script, scriptState, [], { isScript: true }).ok, false);
  assert.equal(validateWarm(script, scriptState, [], { isScript: true, minScriptWords: 60 }).ok, true);
  const invention = script.replace('בואו למאפייה', 'יש משלוח עד הבית');
  assert.equal(validateWarm(invention, scriptState, [], { isScript: true, minScriptWords: 60 }).ok, false);
  const reservation = script.replace('בואו למאפייה', 'אני שמה לכם חלה בצד');
  const messageOnly = warmState([{ role: 'user', content: 'מאפייה, חלות לשישי. שיכתבו לי בוואטסאפ כמה חלות הם צריכים. תכתבי תסריט.' }]);
  assert.ok(validateWarm(reservation, messageOnly, [], { isScript: true, minScriptWords: 60 }).failures
    .includes('שמירת מוצר או שריון שלא אושרו בבריף'));
  const saveProduct = warmState([{ role: 'user', content: 'מאפייה, חלות לשישי. אנחנו שומרים חלות בצד למי שכותב בוואטסאפ. תכתבי תסריט.' }]);
  assert.equal(validateWarm(reservation, saveProduct, [], { isScript: true, minScriptWords: 60 }).ok, true);
});
