import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageText, pageIssues, packPageReply, pageStatus, approvalOpen } from '../lib/noa-page.js';
import { roastPage, roastPrice } from '../lib/noa-roast-text.js';
import { scriptEnd } from '../lib/noa-warm.js';

const reply = extra => ({script:'', message:'', business:'', action:'', ownerNote:'', ...extra});
const taste = Array.from({length:12}, () => 'ירון שמעתי שאתה תמיד מבקש ביט').join('\n');

test('the roast has its own page, and the business page is what everyone else gets', () => {
  assert.equal(pageText('roast'), roastPage);
  assert.equal(pageText(), pageText('business'));
  assert.ok(!pageText().includes('מסיבת הרווקים') && !roastPage.includes('{{') && !roastPage.includes('990'));
  // No customer-facing name of whoever runs the studio, in either offer.
  assert.ok(!roastPage.includes('אלון'));
});
test('the roast names one price, or a share of it between the friends', () => {
  const issues = message => pageIssues(reply({message}), {offer:'roast'});
  assert.deepEqual(issues(roastPrice + ' ₪ לכל החבורה, 59 ₪ לאחד אם אתם עשרה'), []);
  assert.equal(issues('990 ₪ לסרטון').length, 1);
  assert.equal(pageIssues(reply({message:'59 ₪ לאחד'})).length, 1);
});
test('a taste may end on the date of the party; a business script always asks for the approval', () => {
  const draft = reply({script:taste, message:'מתי המסיבה?'});
  assert.deepEqual(pageIssues(draft, {offer:'roast'}), []);
  assert.ok(!packPageReply(draft, 'roast').text.includes('מאשר'));
  assert.ok(packPageReply(draft).text.includes('מאשר'));
});
test('a roast is approved only after she asked for it, so a party that is too close gets no payment link', () => {
  const chat = (...lines) => lines.map((content, i) => ({role:i % 2 ? 'assistant' : 'user', content}));
  const first = 'טעימה\n' + scriptEnd + 'מתי המסיבה?';
  const close = chat('היי', first, 'ברביעי הקרוב', 'קודם בודקים שמספיקים.', 'מאשר');
  const far = chat('היי', first, 'בפברואר', 'הצחיק? כתוב לי ״מאשר״ והקישור אצלך.', 'מאשר');
  assert.equal(approvalOpen(close, 'roast'), false);
  assert.equal(approvalOpen(far, 'roast'), true);
  // The word inside the taste itself is not a request, and a new taste starts over.
  assert.equal(approvalOpen(chat('היי', '״מאשר״ ' + first, 'מאשר'), 'roast'), false);
  assert.equal(approvalOpen(chat('היי', 'כתוב ״מאשר״', 'עוד אחת', first, 'מאשר'), 'roast'), false);
  assert.equal(approvalOpen(close), true);
  assert.match(pageStatus(close, {draftCode:'AB12CD34EF', offer:'roast'}), /עוד לא ביקשת אישור/u);
  assert.doesNotMatch(pageStatus(far, {draftCode:'AB12CD34EF', offer:'roast'}), /עוד לא ביקשת אישור/u);
  // The script shapes of the business advertisement never reach a roast.
  assert.doesNotMatch(pageStatus(far, {draftCode:'AB12CD34EF', offer:'roast'}), /צורת התסריט|הצורה של התסריט|ההודעה שאחרי התסריט הפעם/u);
});
