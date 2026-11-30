# Decisions log

Every decision that shapes the build, newest last. Add to this file whenever the founder approves or changes something during the build. Never delete entries; mark them superseded.

| # | Date | Decision | Why |
|---|---|---|---|
| 1 | 2026-11-24 | Build an in-house CRM to replace the Google Sheets follow-up and pipeline sheets for the estimating and design sales team. Model it on HubSpot's lead nurturing (stages, follow-ups, sequences, reporting), but faster to use. | Follow-ups slip in sheets. On 24 Nov the follow-up sheet had 119 prospects and only 11 had a next follow-up date. |
| 2 | 2026-11-24 | Build everything in one go (no phased releases). Internally it is still built in stages with screenshot check-ins and founder approval. | Founder's call. Stages keep quality and direction under control. |
| 3 | 2026-11-24 | The funnel has four milestones: Samples sent, Plans received, Price sent, Won or lost. Samples sent lives on the company; the rest live on deals (one deal per set of plans). | Founder's description of how a deal works. |
| 4 | 2026-11-24 | Won means the client said yes. Revenue and commission count money received and checked by a manager. Both figures are always shown. | First jobs are pay after preview, so won and paid are different moments. |
| 5 | 2026-11-24 | Design direction "Drawing Set": paper and ink, ruled lines, one orange redline color, ledger numbers. Hard ban on the generic AI-template look (DESIGN-SYSTEM section 12). | Founder requires a premium look that is not the typical AI design. |
| 6 | 2026-11-24 | Two themes. BDEs default to Night Shift (dark navy); managers and admin default to Paper. | BDEs work 5 PM to 2 AM PKT. |
| 7 | 2026-11-24 | Fonts: Archivo, IBM Plex Sans, IBM Plex Mono, the same as the website. | Website and CRM feel like one company. The founder is not a fan of these fonts but kept them on the website; revisit only if he asks. |
| 8 | 2026-11-24 | Static HTML reference screens (Today, Company record, Command center) in `design/reference/` define the look. | The builder copies a look instead of interpreting adjectives. |
| 9 | 2026-11-24 | Hosting starts free: Supabase free plus Netlify free (commercial use allowed). Own nightly encrypted backups. Move to Supabase Pro (about $25 a month) if the database grows past about 400 MB or a pause ever happens. Vercel's free plan is not allowed for commercial use. | Founder does not want more subscriptions. |
| 10 | 2026-11-24 | Commission: one combined line across both campaigns by default ($1,000 line, PKR 20,000, then PKR 10,000 per extra $500), on checked payments by month in PKT. Stored as an editable rule with effective dates and an optional per-campaign mode. | BDEs sell both campaigns as full-cycle reps; one line is simplest. The founder can switch modes later. |
| 11 | 2026-11-24 | Login is invite only with company email addresses (magic link or password). No Google sign-in. | Company email is hosted by Hostinger, not Google Workspace. |
| 12 | 2026-11-24 | Email logging by BCC to `log@estiproglobal.com`, plus sending from the CRM through each BDE's own mailbox. No open tracking. | Works with Hostinger. Tracking pixels hurt deliverability. |
| 13 | 2026-11-24 | "Today" is the shift day: 6:00 AM PKT to 6:00 AM PKT. | The shift crosses midnight; the queue must not roll over mid-shift. |
| 14 | 2026-11-24 | Out of scope: LeadsMerit floor, attendance and HR, invoicing, estimate production tracking, native app, SMS sending, dialer integration. | Keep the product focused on selling. |
| 15 | 2026-11-24 | Placeholder settings to be replaced by the founder or manager on day one: daily activity targets (20 follow-ups, 40 calls, 5 samples), monthly targets, design default deal value ($300). | No agreed numbers yet. |
| 16 | 2026-11-24 | Use US East for the development database. | Ali selected US Eastern. |
| 17 | 2026-11-24 | Reserve the faintest text color for disabled controls. Use the darker label token for information people read. | Readable text in both themes. |
| 18 | 2026-11-24 | Keep a payment follow-up on each unpaid won job. Pause collection while its reported payment awaits verification, and resume for any remaining balance. Start next-plans outreach once all balances are settled and no job is open. | Avoid asking a client twice for money already sent. |
| 19 | 2026-11-24 | Do not contact stops outreach immediately and flags open jobs for manager review. Resolve open jobs before marking a company Not a fit. | Respect the client's request and keep a manager accountable for unresolved jobs. |
| 20 | 2026-11-24 | Pooled records keep their follow-up dates in a manager-visible queue. Claiming transfers the follow-up with its due date intact. | Ownership changes must not hide overdue work. |
| 21 | 2026-11-24 | Record design drawings on arrival, flag missing qualifiers, and require all seven answers before pricing. | Capture the milestone when it happens. |
| 22 | 2026-11-24 | Only admins can invite BDEs. | Keep invitation authority with the admin. |
| 23 | 2026-11-24 | Ali approved the Stage 0 visual direction in Paper and Night Shift. | Founder reviewed the side-by-side screenshots. |
| 24 | 2026-11-24 | Continue building in the EPG CRM folder on the founder's PC. Ali will connect Netlify later. | Local development can proceed independently of hosting. |
| 25 | 2026-11-24 | Ali approved Stage 1 and authorized placeholder identities for Stage 2. | Build and review access before onboarding the team. |
| 26 | 2026-11-24 | Ali approved Stage 2 locally and authorized Stage 3 with placeholder records. | Review companies, contacts and the duplicate guard before follow-up logging. |
| 27 | 2026-11-25 | Ali approved Stage 3 and asked to keep the review copy on his PC. | Use a local browser preview with fictional records. |
| 28 | 2026-11-25 | Ali approved Stage 4 and authorized Stage 5. | Build and review Today, Focus mode and callback reminders on his PC. |
| 29 | 2026-11-30 | The code lives in the private GitHub repository `estiproglobal/estipro-crm` (branch `main`), owned by the company account. Commit at the end of every stage and push to GitHub. Hosting (Supabase, Netlify) is still decided at go-live. | The code existed only on one PC with no history. GitHub gives an off-PC backup and the history needed for the CI checks. |
