import { handle, json } from '../../lib/util.js';
import { receiveAgentReply } from '../../lib/whatsapp.js';
export const config = { maxDuration: 60 };
export const POST = handle(async request => json(await receiveAgentReply(request)));
