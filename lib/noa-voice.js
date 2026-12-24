// A customer's WhatsApp voice note, turned into the words that were said.
// Meta holds the recording; the gateway that already serves Noa's model transcribes it.
// Nothing here is kept: the recording is read into memory, sent once and dropped.
import { getVercelOidcToken } from '@vercel/oidc';

// Stored in front of the transcript. Approval, opt-out and price shortcuts all match a whole typed
// message, so words that were only spoken can never approve a script or open a payment link by themselves.
export const voiceMark = '[הודעה קולית] ';

const MAX_BYTES = 2 * 1024 * 1024;   // several minutes of Opus speech; a business description needs seconds
const MAX_CHARS = 1500;
const metaHost = /(?:^|\.)(?:fbsbx\.com|facebook\.com|fbcdn\.net|whatsapp\.net)$/u;

export const voiceEnabled = () => process.env.NOA_VOICE !== 'off';
const models = () => [...new Set([process.env.NOA_VOICE_MODEL || 'elevenlabs/scribe-v2',
  process.env.NOA_VOICE_BACKUP_MODEL || 'google/gemini-3.5-transcribe'])];

function failure(step, status) {
  const error = new Error(step);
  error.step = step;
  if (status) error.status = status;
  return error;
}

async function recording(id, token, signal) {
  if (typeof id !== 'string' || !/^[\w.-]{1,128}$/u.test(id)) throw failure('no_media_id');
  const found = await fetch('https://graph.facebook.com/v25.0/' + id, {signal, redirect:'error',
    headers:{authorization:'Bearer ' + token}});
  if (!found.ok) throw failure('media_lookup', found.status);
  const info = await found.json();
  let url;
  try { url = new URL(info.url); } catch { throw failure('media_address'); }
  if (url.protocol !== 'https:' || !metaHost.test(url.hostname)) throw failure('media_address');
  if (Number(info.file_size) > MAX_BYTES) throw failure('too_long');
  const file = await fetch(url, {signal, headers:{authorization:'Bearer ' + token}});
  if (!file.ok) throw failure('media_download', file.status);
  if (Number(file.headers.get('content-length')) > MAX_BYTES) throw failure('too_long');
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!bytes.length) throw failure('media_empty');
  if (bytes.length > MAX_BYTES) throw failure('too_long');
  const type = String(info.mime_type || file.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  return {bytes, type: /^audio\/[\w.+-]+$/u.test(type) ? type : 'audio/ogg'};
}

async function transcribe(model, credential, audio, signal) {
  const result = await fetch('https://ai-gateway.vercel.sh/v4/ai/transcription-model', {
    method:'POST', signal, redirect:'error',
    headers:{authorization:'Bearer ' + credential, 'content-type':'application/json', 'ai-gateway-protocol-version':'0.0.1',
      'ai-transcription-model-specification-version':'4', 'ai-model-id':model},
    body:JSON.stringify({audio:audio.bytes.toString('base64'), mediaType:audio.type}),
  });
  if (!result.ok) throw failure('transcribe', result.status);
  const data = await result.json();
  const text = typeof data.text === 'string' ? data.text.replace(/[\u0000-\u001f\u007f\u200e\u200f]+/gu,' ').replace(/\s+/gu,' ').trim() : '';
  if (!text) throw failure('no_words');
  const seconds = Number(data.durationInSeconds);
  return {text:text.slice(0, MAX_CHARS), seconds:Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : null};
}

// Returns {text} when the words were understood and {error} when they were not. Never throws:
// a voice note that cannot be read is answered with a request to write, like any other media.
export async function voiceNoteText(audio, token) {
  const started = Date.now(), log = {ok:false};
  const signal = AbortSignal.timeout(25000);
  let out;
  try {
    const credential = process.env.AI_GATEWAY_API_KEY || await getVercelOidcToken().catch(() => null);
    if (!credential || !token) throw failure('not_configured');
    const file = await recording(audio?.id, token, signal);
    log.bytes = file.bytes.length; log.type = file.type;
    let last;
    for (const model of models()) {
      try {
        const heard = await transcribe(model, credential, file, signal);
        Object.assign(log, {ok:true, model, seconds:heard.seconds, chars:heard.text.length});
        out = {text:heard.text};
        break;
      } catch (error) { last = error; log.tried = [...(log.tried || []), model + ':' + (error.step || error.name) + (error.status ? ':' + error.status : '')]; }
    }
    if (!out) throw last || failure('transcribe');
  } catch (error) {
    log.error = error.step || error.name || 'unavailable';
    if (error.status) log.status = error.status;
    out = {error:log.error};
  }
  log.ms = Date.now() - started;
  // Sizes and outcome only: never the words, the sender or the recording.
  console.info('[noa voice]', JSON.stringify(log));
  return out;
}
