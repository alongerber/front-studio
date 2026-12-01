# FRONT WhatsApp bridge — 2026-12-01

The existing ElevenLabs text agent receives WhatsApp messages through EasyCoexistence's signed managed forwards. Replies return asynchronously, are verified, and are sent through Meta's Cloud API. The Business app continues to work. Do not enable paid WhatsApp traffic until a real inbound message and delivered response have been verified.

## Deployment configuration

Production-only Vercel environment variables (never commit values):

| Key | Purpose |
| --- | --- |
| `WA_MODE` | `off` (default), `qa`, or `live`. Keep `qa` until real delivery is verified. |
| `WA_QA_START_CODE` | Prefix a test message with this code; that conversation remains marked as a test. |
| `WA_FORWARD_SECRET` | Whole EasyCoexistence forward HMAC secret. |
| `WA_CONNECTION_ID` | Expected EasyCoexistence connection. |
| `WA_PHONE_ID` | Expected Meta phone ID. |
| `WA_META_TOKEN` | The number's sending token, **not** the advertising pixel token. |
| `WA_ELEVENLABS_INBOUND_URL` | Custom Channel async message URL for the WhatsApp agent. |
| `WA_ELEVENLABS_INBOUND_SECRET` | Custom Channel input secret. |
| `WA_ELEVENLABS_REPLY_SECRET` | Custom Channel output signing secret, separate from site post-call webhooks. |

EasyCoexistence: **Through easyCoexistence**, Forward URL `https://front-studio.vercel.app/api/whatsapp/inbound`; no other replying automation on this number.
ElevenLabs Custom Channel Reply webhook: `https://front-studio.vercel.app/api/whatsapp/agent-reply`.
Do not change the site's existing agent or its webhook secret.

## Verification and operations

1. Run `node --test --test-concurrency=1 test/whatsapp.test.js` and the repository test suite.
2. Deploy with `WA_MODE=qa`. Verify unsigned webhooks fail and admin diagnostics require authentication.
3. From another WhatsApp number, send the configured QA prefix followed by a real question about the offer. Check the reply, then ask a follow-up without the prefix to verify continuity.
4. Inspect authenticated `/api/admin/whatsapp` or the channel-specific Neon tables. `accepted` means Meta returned a message ID; only `delivery_status=delivered` or `read` proves delivery. Review the actual answer for the 1,290 ILS offer, scope, and absence of invented payment confirmation.
5. Reply manually from the Business app, then send another customer message. Confirm the agent pauses that chat for 24 hours.
6. Only after these checks, set `WA_MODE=live`, redeploy, verify readback, and enable the already-approved WhatsApp campaign within its remaining budget/end date. Never reset budget or dates implicitly.

SQL tables: `wa_chats`, `wa_messages`, `wa_reply_claims`, always scoped by `environment`. Test chats are separate from production reporting. A message or conversation alone is not recorded as a qualified lead or sale.

Signed forwards use the original raw bytes, a 5-minute timestamp tolerance and the expected connection/phone. Agent replies use a separate HMAC secret and 30-minute tolerance. Message claims are persisted before external side effects; overlapping replies cannot both send. Original customer timestamps govern the 24-hour reply window. Manual app echoes pause all records matching the recipient's phone, including BSUID records.

Limits: text messages only, at most 10 submitted messages per chat/hour, replies at most 4,096 characters. Unsupported media and delivery failures are saved for owner follow-up through the existing support route (not counted as leads). Operator email uses the existing Make route; its saved delivery status must be checked separately.

An ambiguous network send is retained as `uncertain` and is not blindly repeated. A delayed agent callback can resolve an uncertain agent submission. Do not manually resend without checking the actual WhatsApp conversation. A crash after Meta accepts but before the database records it can leave `sending`; review the provider conversation first. The bridge uses synchronous webhook handling with bounded provider requests; slow/cold requests may trigger EasyCoexistence retries, which message IDs and durable claims deduplicate. A busy chat returns 503 for a provider retry.

Secrets are production-only. Preview deployments default to off. Stop automation by setting `WA_MODE=off` and redeploying; keep the paid campaign paused while investigating. This does not delete chats or disconnect the Business app.

## References

- https://easycoexistence.com/docs/whatsapp-direct-or-managed-messages
- https://easycoexistence.com/docs/build-whatsapp-ai-agent-node-python
- https://elevenlabs.io/docs/eleven-agents/customization/integrations/custom_channel

Unit/integration tests use real PostgreSQL semantics (PGlite) with mocked providers. They do not replace the real-phone acceptance test.
