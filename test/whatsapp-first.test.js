import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('landing page has native WhatsApp links and a single offer checkout',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const checkout=[...html.matchAll(/<button[^>]*data-checkout="([^"]+)"[^>]*>([^<]+)<\/button>/g)];
  assert.deepEqual(checkout.map(x=>[x[1],x[2]]),[['offer','להזמנת פרסומת · 1,290 ₪']]);
  assert.doesNotMatch(html,/data-open="chat"|frontvid\.netlify\.app|בואו נדבר|לשאול את מיטל|לדבר עם מיטל/);
  const links=[...html.matchAll(/<a\b([^>]*\bdata-wa\b[^>]*)>([^<]+)<\/a>/g)];
  assert.equal(links.length,5);
  for(const [,attrs,label] of links){
    const url=new URL(attrs.match(/href="([^"]+)"/)[1]);
    assert.equal(url.origin,'https://wa.me');assert.equal(url.pathname,'/972559501280');
    assert.equal(url.searchParams.get('text'),'היי, ראיתי את פרסומת הטונה. העסק שלי: ');
    assert.equal(label,'ספרו בוואטסאפ מה העסק, תקבלו רעיון');
    assert.doesNotMatch(attrs,/\s(?:onclick|target)=/);
  }
  assert.match(html,/<a href="\/privacy">פרטיות<\/a>/);
  assert.match(readFileSync(new URL('../privacy.html',import.meta.url),'utf8'),/לחיצות על קישור וואטסאפ גם ללא אישור הבאנר/);
});
