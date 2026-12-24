import { cfg } from '../../lib/config.js';
import { remindQuietNoaChats } from '../../lib/whatsapp.js';
import { json, handle, safeEqual, httpError } from '../../lib/util.js';

export const config = { maxDuration: 60 };

// Every two minutes: a customer who went quiet ten minutes after Noa's last message gets one follow-up.
export const GET = handle(async request => {
  if (!cfg.cronSecret || !safeEqual(request.headers.get('authorization') || '', `Bearer ${cfg.cronSecret}`))
    throw httpError(401, 'unauthorized');
  if (cfg.environment !== 'production') return json({ok:true,ran:false});
  return json({ok:true,ran:true,...await remindQuietNoaChats()});
});
