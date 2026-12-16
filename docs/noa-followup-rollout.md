# FRONT · Noa follow-up rollout

The preview button simulates consent and inactivity, and produces only a model-written draft in the lab. It does not call WhatsApp or create a real queue record. Contact-facing copy is generated from the same conversation; the consent and opt-out controls are fixed disclosure wording, not sales scripts.

## Live activation checklist

- Ship the selected follow-up files and schema migration to the **current production branch** independently of unrelated preview changes. Verify the Vercel plan supports the 15-minute Cron schedule, that the Cron is installed, and that CRON_SECRET is present. The endpoint otherwise does nothing without valid authentication and explicit production flags.
- Confirm the existing official WhatsApp channel, inbound echo/watermark and delivery status callbacks; verify the durable Noa revenue route is already approved for production. Follow-up does not promote the F6 experimental responder into the live channel. Existing payments and campaigns are unchanged.
- Test with an isolated controlled lead and mock transport before any live customer activity. Enable WA_NOA_FOLLOWUP_ENABLED=true only for production after completing the checks, or disable it as a kill switch. Do not backfill old leads.
- A draft reply offers an optional single reminder; only a fresh, explicit in-chat response schedules it. The next inbound message, withdrawal, a moved/closed route, human takeover, an existing order, expired service window, or missing delivery evidence for a draft suppresses the send. There is no approved template flow here and no send outside the service window.
- The worker runs during Israel business hours (09:00–19:59). The earliest attempt is 18 hours after the consent inbound, and the deadline is 23 hours 30 minutes. No after-hours catch-up once the window has closed. One queued reminder per conversation and no extra reminder to the same contact within seven days. If transport outcome is unknown, do not retry.
- To observe the rollout, aggregate only counts by status from noa_followups. Sent means accepted by Meta, not read. wa_messages/wa_delivery_receipts maintain delivery/read where available. Do not use reminders as new lead counts or open rates to infer sales.
