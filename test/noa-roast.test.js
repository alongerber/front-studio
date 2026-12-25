import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageText, pageIssues, packPageReply } from '../lib/noa-page.js';
import { roastPage, roastPrice } from '../lib/noa-roast-text.js';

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
