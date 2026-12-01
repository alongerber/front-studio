import { handle, json } from '../../lib/util.js';
import { requireAdmin } from '../../lib/admin.js';
import { whatsappStatus } from '../../lib/whatsapp.js';
export const GET = handle(async request => { await requireAdmin(request); return json({ok:true,...await whatsappStatus()}); });
