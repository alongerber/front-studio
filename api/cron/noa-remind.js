import { cfg } from '../../lib/config.js';
import { finishDrawings, remindQuietNoaChats } from '../../lib/whatsapp.js';
import { sendAdEvents } from '../../lib/noa-ad-events.js';
import { settleSumit } from '../../lib/sumit-check.js';
import { json, handle, safeEqual, httpError } from '../../lib/util.js';

export const config = { maxDuration: 60 };

// Every two minutes: a customer who went quiet ten minutes after Noa's last message gets one follow-up.
export const GET = handle(async request => {
  if (!cfg.cronSecret || !safeEqual(request.headers.get('authorization') || '', `Bearer ${cfg.cronSecret}`))
    throw httpError(401, 'unauthorized');
  if (cfg.environment !== 'production') return json({ok:true,ran:false});
  // The same run settles a card payment whose answer never arrived, so a customer waits minutes and not a day.
  let settled = [];
  try { settled = await settleSumit(); } catch (e) { console.error('[sumit check]', e.message); }
  const drawn = await finishDrawings();
  const result = {...await remindQuietNoaChats(), ...(drawn ? {drawn} : {}), ...(settled.length ? {settled} : {})};
  // One line per run, so the log shows that the job fires and what it did.
  console.info('[noa remind]', JSON.stringify(result));
  const events = await sendAdEvents().catch(error => ({state:'error', error:error?.name || 'unavailable'}));
  if (events.state !== 'off') console.info('[ad events]', JSON.stringify(events));
  return json({ok:true,ran:true,...result});
});
