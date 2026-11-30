# Integrations: email, MightyCall, website form, AI

All integration secrets live in server-only environment variables or in encrypted columns. Every webhook and job route is idempotent, logs its raw input, and fails safely (a failure never loses data and never blocks a BDE).

## 1. Hostinger email basics

Company email for estiproglobal.com is hosted by Hostinger (the domain's MX records point to `mx1.hostinger.pk` and `mx2.hostinger.pk`).

Usual Hostinger settings (confirm in Hostinger hPanel, Emails, the mailbox's configuration page, before coding against them):
- SMTP: `smtp.hostinger.com`, port 465, SSL.
- IMAP: `imap.hostinger.com`, port 993, SSL.

Mailboxes the founder creates in Hostinger:
- `crm@estiproglobal.com`: system sender (sign-in links, invites, notifications, digests). Also set as Supabase Auth custom SMTP.
- `log@estiproglobal.com`: the BCC logging inbox. Nobody reads it by hand.

Before enabling sending from the CRM, check that SPF, DKIM and DMARC records exist for estiproglobal.com (Hostinger provides them). Tell the founder in plain words if anything is missing.

Libraries: `nodemailer` (SMTP), `imapflow` (IMAP), `mailparser` (parsing, quoted-reply stripping).

## 2. BCC logging

Job: `/api/jobs/mail-poll`, every 5 minutes (section 6).

1. Connect to `log@` over IMAP, fetch unseen messages in INBOX (at most 50 per run).
2. Skip if `Message-ID` already exists in `email_messages`.
3. Identify the CRM user: the `From` address must be an active user's email. If not, move the message to an `Ignored` folder.
4. Work out direction:
   - Outbound (the user BCC'd log@ on their own email): the client addresses are `To` and `Cc`.
   - Forwarded reply (subject starts with `Fwd:` or `FW:`, or the body contains a forwarded header block): parse the original sender, date and body; direction inbound.
5. Match: exact contact email first; else company domain (ignoring free email domains); else unmatched.
6. Store `email_messages` (text body only, quoted history stripped, attachments listed by file name only, never stored). Create an `email` activity on the matched company and contact (source `bcc`), and update `last_touch_at` (and `last_inbound_at` for inbound).
7. If the BDE had an open follow-up on that record with channel email due today or earlier, show it in their Today as "Email logged. Mark this follow-up done?" with one click to complete and schedule next. Do not complete it automatically.
8. Unmatched: create an Inbox item for the sender ("File this email") with company search.
9. Move processed messages to a `Processed` folder.

## 3. Send from the CRM

- In personal settings, a BDE connects their own mailbox: email (prefilled) and mailbox password. The server tests an SMTP login before saving. The password is encrypted (Supabase Vault or AES-256-GCM with `MAIL_ENCRYPTION_KEY`) and never sent back to the browser.
- The Email tab renders the template with merge fields, lets the BDE edit, then sends through SMTP as the BDE, with `Reply-To` the BDE's address.
- On success: create the `email` activity (source `sent_from_crm`), store the message, and (if the BDE turned it on) append a copy to their IMAP `Sent` folder so it appears in their mail app.
- Enforce `send_cap_per_user_per_day` (default 100) and show the remaining count. Hostinger has its own sending limits by plan; keep the cap below it.
- No tracking pixels, no link tracking.

## 4. MightyCall

MightyCall can post call events to a webhook URL (MightyCall account, API integration, WebHooks). Documented events include `OutgoingCall`, `OutgoingCallConnected`, `OutgoingCallCompleted`, `IncomingCall`, `IncomingCallConnected`, `IncomingCallRinging`, `IncomingCallStopRinging`.

Endpoint: `POST /api/integrations/mightycall/<MIGHTYCALL_WEBHOOK_SECRET>` (secret in the path because MightyCall webhooks may not support custom headers; compare in constant time).

1. Store every payload in `call_events` first, then process.
2. **Verify the payload format against real events before writing the parser.** Turn the webhook on, make two test calls with the founder, and inspect the stored payloads. Field names in docs and reality can differ.
3. On a completed call: normalize both numbers to E.164; match the client number to contact phones, then company phones; map the MightyCall user (extension, user id or email) to a CRM user through `users.mightycall_user_key`.
4. Create a `call` activity (source `mightycall`, duration, direction, `external_id` = call id, outcome empty). If unmatched, create an Inbox item ("Call with (512) 555-0187, file it").
5. Calls with an empty outcome appear in the BDE's "Calls to tag" list. Tagging (pick the outcome, add a note, set next step) uses the normal composer.
6. While an outgoing call is connected for a user, the Live floor shows "On a call".
7. Phone numbers everywhere in the CRM are `tel:` links. If MightyCall's desktop app is the system handler for `tel:`, clicking dials directly.

Fallback if webhooks prove unreliable: CSV import of MightyCall call history (Settings, Integrations), matched the same way.

## 5. Website plan upload form

The website (static site on Hostinger cPanel) has a PHP plan upload page (`contact.php`). After its existing handler succeeds, it posts the submission to the CRM.

Endpoint: `POST /api/integrations/website-lead` with header `X-EPG-Secret: <WEBSITE_WEBHOOK_SECRET>` and JSON:

```json
{
  "name": "Tom Kessler",
  "email": "tom@example.com",
  "phone": "(615) 555-0142",
  "company": "Ridgeline Drywall & Acoustics",
  "service": "Quantity takeoff and cost estimates",
  "project_city": "Nashville",
  "project_state": "TN",
  "message": "Need drywall and ACT for a medical office, bid Thursday.",
  "file_links": ["https://..."],
  "page": "contact.php",
  "submitted_at": "2026-11-24T16:14:00Z"
}
```

Behavior:
1. Store the raw post in `inbound_leads`.
2. Run the duplicate guard. Matched company: add an inbound activity and notify the owner. New: create company (lifecycle `lead`, source "Website plan upload") and contact (decision maker unknown: mark the person as the contact and flag "confirm decision maker").
3. Campaign from the service chosen (design services map to design, estimating and Bid Desk to estimating).
4. If files or file links are included, create a deal at Plans received with what is known; missing required fields are allowed for inbound deals but flagged "complete on first call".
5. Assign the owner round robin among active BDEs with inbound turned on for that campaign; create a follow-up "Call within 1 hour" (timed, or at the next opening of the company's calling window).
6. Respond `200` quickly; never make the website wait for the CRM.

Give the founder a ready-to-paste PHP snippet (using `curl` with a 3 second timeout, errors ignored) for the website developer, matching the field names the form actually uses (see the website project's `docs/SOURCES.md`).

## 6. Scheduled jobs

Use Supabase `pg_cron` with `pg_net` to call secured Next.js routes (`Authorization: Bearer <CRON_SECRET>`). Pure SQL jobs run inside the database. Each route does a small batch and can be called again safely.

| Job | When (PKT) | What |
|---|---|---|
| mail-poll | every 5 min | BCC logging (section 2) |
| reminders | every 1 min, shift hours | timed callback notifications (10 min before and at time) |
| followup-repair | daily 06:05 | the invariant check in DATA-MODEL section 5 |
| snapshots | daily 06:00 | `pipeline_snapshots` for pipeline movement |
| pool | daily 06:10 | 14-day flags and 30-day returns |
| bid-watch | hourly | bid due in 48 h with no price: notify owner and manager |
| digests | 15:00 and 16:45 working days; Monday 15:00 | manager daily, BDE shift start, weekly brief |
| backup | nightly (GitHub Actions, see BUILD-PLAN) | encrypted database dump |

## 7. AI (Anthropic Claude API)

- SDK: `@anthropic-ai/sdk`. Key: `ANTHROPIC_API_KEY` (server only). Models from settings: `claude-haiku-5-5` for structuring and call prep, `claude-sonnet-5-5` for drafts and the weekly brief. Check the current model list in Anthropic's docs at build time and keep the model names editable in Settings.
- Every call is server side, logs tokens and estimated cost to `ai_usage`, and checks the monthly cap first.
- Outputs that change data are always proposals. The user accepts each change.
- Send the minimum context: the record's fields, the last 10 activities, the template. Never send other companies' data. Never send mailbox passwords or secrets.
- Use structured output (JSON schema / tool use) for anything the app parses.

### 7.1 Structure my notes (fast model)
System prompt:
```
You turn a sales rep's rough call notes into structured CRM updates for Estipro Global,
a construction estimating and design services company selling to US contractors.
Only use facts that are in the notes or the record. Never invent names, numbers, dates or prices.
If something is unclear, leave the field empty.
Return JSON matching the schema. Write the summary in plain English, short sentences,
Grade 5 to 6, no em dashes or en dashes.
```
Schema: `{summary, call_outcome, discovery: {bidding_mode, estimating_setup, estimators_count, bids_per_month, deadline_handling, pain_points, software}, objections: [..picklist], temperature_suggestion, next_step: {channel, when_text, date, time_local, purpose}, plans_mentioned: bool, bid_due_date_mentioned}`.

### 7.2 Draft follow-up (writing model)
System prompt:
```
You write short follow-up emails and texts for a sales rep at Estipro Global.
Estipro does quantity takeoffs, cost estimates and design and engineering drawings for US contractors.
Rules:
- Sound like a real person. Short sentences. Grade 5 to 6 reading level.
- Never use em dashes or en dashes.
- No hype, no corporate phrases, no "I hope this email finds you well".
- Be specific: name the job, the bid date, the samples, what happened on the last call.
- Ask one clear question that is easy to answer.
- Never promise permit approval. Never offer a "stamp only". Never imply licenses or credentials
  that are not in the context. Never invent prices, dates, past projects or names.
- Sign with the rep's calling name, "Estipro Global", and the phone number given.
- Texts: under 300 characters.
```
Input: channel, template body, record context, last 10 activities, rep calling name and phone. Output: `{subject, body}`.

### 7.3 Call prep (fast model)
Two lines, maximum 40 words: what happened last, what to ask now. Same style rules.

### 7.4 Weekly pipeline brief (writing model)
The server computes every number first (funnel, movement, closest to close, needs attention, per BDE). The model only writes the narrative:
```
You are writing a short weekly sales brief for the founder of Estipro Global.
Use only the numbers and facts in the JSON you are given. Do not calculate new numbers
and do not round differently. If something is not in the data, do not mention it.
Structure: three short paragraphs (what moved, what is at risk, who needs help this week),
then up to five bullet actions, each naming the deal or BDE. Plain English, no em dashes.
```
Validate after generation: every number in the output must appear in the input data; if not, regenerate once, then fall back to the numbers-only brief.

## 8. Environment variables

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY          server only
CRON_SECRET
MAIL_ENCRYPTION_KEY                32 bytes, base64
SYSTEM_SMTP_HOST / PORT / USER / PASSWORD      crm@ mailbox
BCC_IMAP_HOST / PORT / USER / PASSWORD         log@ mailbox
MIGHTYCALL_WEBHOOK_SECRET
WEBSITE_WEBHOOK_SECRET
ANTHROPIC_API_KEY
APP_URL                            https://crm.estiproglobal.com
```
Keep a committed `.env.example` with these names and no values.
