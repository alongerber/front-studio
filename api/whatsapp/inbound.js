import { handle, json } from '../../lib/util.js';
import { receiveForward } from '../../lib/whatsapp.js';
// The answer to WhatsApp takes up to a minute; drawing a customer's film goes on after it.
export const config = { maxDuration: 300 };
export const POST = handle(async request => json(await receiveForward(request)));
