import {cfg} from '../../lib/config.js';
import {flushNoaReminders} from '../../lib/whatsapp.js';
import {json,handle,safeEqual,httpError} from '../../lib/util.js';

export const config={maxDuration:60};
export const GET=handle(async request=>{
 const auth=request.headers.get('authorization')||'';
 if(!cfg.cronSecret||!safeEqual(auth,'Bearer '+cfg.cronSecret))throw httpError(401,'unauthorized');
 return json({ok:true,...await flushNoaReminders()});
});
