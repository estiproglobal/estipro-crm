# How Estipro Global sells

Read this before building anything. The CRM exists to run this process. If a screen or rule does not help a BDE move a prospect through these steps, or help a manager see where they are, it does not belong.

## 1. The business in one paragraph

Estipro Global, LLC sells construction cost estimating, quantity takeoffs, and (since late 2026) design and engineering services to US contractors, developers, owners and designers. The sales team works from Lahore, Pakistan, on US hours, and sells by phone. An average estimating sale is about $300. Repeat clients matter a lot at that ticket size. Design jobs are fewer and larger.

- Phone: (314) 877-8007
- Email: info@estiproglobal.com
- Website: www.estiproglobal.com
- Company name in text is "Estipro Global" (lowercase p). The capital P exists only in the logo artwork.

## 2. The team and who uses the CRM

| Role | Who | What they need from the CRM |
|---|---|---|
| BDE (business development executive) | 4 today (Zainab Ali, Mouzam Ali, Hassaan, Mursaleen), growing to about 6 | Never miss a follow-up. Log fast. Know who to call right now. See their own month. |
| Manager | Office manager or a team lead | See every pipeline, who is on track, which deals are closest, what is slipping. Coach. Reassign. |
| Admin | Ali (founder and CEO) | Everything a manager has, plus users, settings, commission rules, exports, integrations. |

BDEs are full-cycle (360) sellers. There is no SDR and closer split. The same BDE takes a prospect from the first call to payment.

Each BDE uses an anglicized calling name with clients (for example Zohaib calls himself Zach). The CRM stores both. Internal screens show the real name. Emails and texts to clients use the calling name.

Shift: 5:00 PM to about 2:00 AM Pakistan time (PKT, UTC+5), which covers US business hours. Dialing usually starts around 6:30 PM PKT. The shift crosses midnight, which matters for what "today" means (see DATA-MODEL, shift day).

## 3. Two campaigns

BDEs sell two campaigns. One company can buy from both.

1. **Estimating:** quantity takeoffs and priced cost estimates for GCs and trade subs, plus Bid Desk (screening and bid tracking for subs). Core service.
2. **Design and engineering:** architectural plans, drafting and remodel drawings, structural engineering, HVAC design, shop drawings, and PE stamping coordination. New since November 2026.

The eight-service menu:

| # | Service | Campaign |
|---|---|---|
| 1 | PE stamping (engineer review and seal, coordinated with licensed engineers) | Design |
| 2 | Structural engineering | Design |
| 3 | HVAC design | Design |
| 4 | Architectural plans | Design |
| 5 | Bid Desk / bid board for subcontractors | Estimating |
| 6 | Quantity takeoff and cost estimates | Estimating |
| 7 | Shop drawings | Design |
| 8 | Drafting and remodeling drawings | Design |

## 4. The funnel: four milestones

This is the founder's own description of how a deal works, and it is the spine of the CRM:

1. A BDE cold calls. When someone is interested, the BDE asks for the decision maker's email.
2. **Samples sent** (milestone 1). The BDE emails sample estimates (or design samples). The prospect now exists in the CRM.
3. The BDE follows up to get plans.
4. **Plans received** (milestone 2). The prospect sends drawings for a real job. A deal (one job) now exists.
5. **Price sent** (milestone 3). Estipro gives a fixed price.
6. **Won or lost** (milestone 4). Once plans are received, the deal either closes or it does not.

Then the cycle repeats: a client sends the next set of plans, which is a new deal.

```
Cold call ──> Samples sent ──> Plans received ──> Price sent ──> Won  (then: paid)
                  ^                                         └──> Lost (with a reason)
                  └──────────── follow up for the next plans ────────────┘
```

How this maps to records:

- **Company** = the prospect. Milestone 1 (samples sent) lives on the company, because there is no job yet.
- **Deal** = one job (one set of plans). Milestones 2 to 4 live on the deal. A company can have many deals over time, and more than one open at once.

### Lead stages and deal stages (decisions 31 to 33)

Before a job exists, the company carries a **lead stage** that describes the next job. Once plans arrive, the deal's stage takes over. Ali's own words are in brackets.

| Layer | Stage | Meaning |
|---|---|---|
| Company | New lead (opening) | Captured, samples not sent yet |
| Company | Samples sent | Samples emailed (milestone 1). Set automatically when samples are logged |
| Company | Project asked | A real conversation happened and the BDE asked for a job |
| Company | Awaiting project | The prospect said they will send plans. The BDE records when they expect to send them (decision 74) |
| Deal | Plans received (file sent) | The client sent drawings for a job (milestone 2) |
| Deal | Price sent (price given) | Milestone 3 |
| Deal | Won (closed) | The client said yes (milestone 4) |
| Deal | Delivered | Estipro delivered the preview or the file |
| Deal | Paid | Money received and checked |
| Deal | Lost (not closed) | With a reason, from any open deal stage |

- Clients use the lead stages too: after a job is paid, a client goes back to Project asked.
- Off-ramps on the company: Nurture (not now), Not a fit, Do not contact.
- On screen, BDEs see one Pipeline page: a lead table by stage, and a job board for the deal stages.

What counts as plans received: the prospect sends drawings, or a bid invite with drawings, for a specific job. A BDE asking for plans does not count. The prospect has to act.

### Won, and getting paid

Won means the client said yes to the price. The first job for a new client is usually **pay after preview**: Estipro does the work, the client sees a preview, then pays. After that, terms are usually 50% up front and 50% at delivery. Design jobs often take a deposit plus milestones.

So a won deal can still be unpaid. The CRM tracks payment on every won deal. **Revenue and commission count money received, not deals won.** Both numbers are shown everywhere so nobody confuses them.

### Lost

A deal is lost with a reason (see section 8). The company then goes back to "follow up for the next plans." Losing one job does not end the relationship.

## 5. The cold call

Calls start in the predictive dialer (VICIdial / Dialer360) or MightyCall manual dialing. Cold calls that go nowhere never enter the CRM. A dialer call that gets a name, a number, an email or some interest, but no yes to samples yet, is captured in **Dialer mode** in a few seconds (decision 55). The full company record starts at the moment someone agrees to receive samples; the BDE then turns the capture into a company with one click.

Opening (from the 2026 script):

> "[Name], this is [calling name] with Estipro Global, how are you? I'm reaching out because we support contractors with things like quantity takeoff and cost estimating, shop drawings and PE stamps, CAD and 3D models. Are you guys bidding anything right now, or sitting on a job you just won that still needs drawings or a stamp?"

The main call to action: permission to send samples to the decision maker's email.

### Discovery questions (estimating)

These become structured fields on the company record ("Discovery" panel):

1. Are you actively bidding new projects, or do you work off referrals mostly?
2. Who handles estimating right now? Yourself, a team, or do you outsource?
3. How many bids do you send out in a month?
4. How do you deal with multiple deadlines in a short time? Pass on jobs, or bring in outside help?

Also captured: the existing estimating setup, pain points, software they use, and objections raised.

### Qualifying questions (design leads)

Ask all seven before any price. These become required fields on design deals.

1. Where exactly is the project? City and state.
2. Home or commercial building?
3. New build, addition, remodel or repair?
4. What do you have today: plans, a sketch, photos?
5. What is it for: permit, bid or fabrication?
6. Has the city already sent comments? (A comment letter is a hot lead with a real deadline.)
7. When do you need it?

First move on every design lead: get the address, get the files, get the deadline, then hand it to the scope team.

### The offer (estimating)

> "Send me the drawings and I'll give you a flat, affordable price. If the price and turnaround work, we start without you paying anything. When the estimate is ready, you review it first, and if you like the quality you pay the invoice. Then we send the complete file."

A mid-size project with two or three trades is usually under $500.

## 6. Objections (picklist)

From the script and the old follow-up sheet. Stored as a multi-select on the company, with free text.

- We have an in-house team (rebuttal: backup support when deadlines stack up, not a replacement)
- Not interested (rebuttal: can I send a few samples so you have us in your back pocket)
- Already outsourcing
- How much do you charge?
- Where are you located? (offshore concern)
- Quality concern
- Owner does the estimates himself
- Mostly residential or small jobs
- Too busy, call later
- Just send info by email
- Other

## 7. Selling rules the CRM enforces

These come from the design services playbook and the estimating playbook. The CRM turns them into required fields and warnings.

| Rule | Enforced as |
|---|---|
| Address first: no price and no promise until we know city and state (design) | A design deal cannot move to Price sent without project city and state. |
| The scope team prices: price and delivery date come after file review, in writing | Price sent requires a delivery date. "Priced by" (scope team member) is a warning for the first month after go-live (decision 34). |
| Missing addenda means a wrong number (estimating) | Price sent asks for the checkbox "Drawings, specs and addenda confirmed complete." A warning for the first month after go-live (decision 34). |
| Deliver before the bid, with a buffer (bid due Thursday afternoon means deliver Tuesday morning) | Warning when the delivery date is less than 1 business day before the bid due date. |
| No permit guarantees, no "stamp only", no implied licenses | Template copy and AI drafts must never promise these (see INTEGRATIONS, AI rules). |
| Write the boundaries: inclusions, exclusions, revision rounds | Design deals have a "Scope notes" field required at Price sent. |

## 8. Reasons (picklists)

**Lost deal reasons:** No reply after price · Price too high · Turnaround too slow · Did it in-house · Went with another estimator or designer · Client did not bid the job, or project cancelled · Did not like the preview (pay after preview declined) · Outside our services · Other (note required).

**Not a fit reasons (company):** Does not bid or buy this kind of work · Residential only or too small · Outside our services · Cannot reach the decision maker · Asked not to be contacted · Duplicate · Other.

**Lead sources:** Cold call, predictive dialer · Cold call, MightyCall · Inbound call · Website plan upload · Website contact form · Facebook group · Facebook page · LinkedIn · Email outreach · Referral · Existing client · Bid Desk · Other.

**Company types:** General contractor · Subcontractor · Developer or owner · Homeowner · Architect or designer · Engineer · Fabricator · Supplier · Other.

**Trades (multi-select):** Concrete · Masonry · Structural steel · Misc metals · Rough carpentry and framing · Metal framing · Drywall · ACT and ceilings · Painting · Flooring · Roofing · Glazing and storefront · Doors and hardware · Division 10 specialties · Millwork and casework · Plumbing · HVAC and mechanical · Electrical · Fire protection · Sitework and excavation · Paving and striping · Landscaping · Fencing and railings · Restoration · Full GC (all trades) · Other.

## 9. Follow-up cadences

A cadence is a planned series of follow-ups. It never sends anything by itself. It suggests the next step (channel, date, template, purpose) each time the BDE logs the current one. The BDE can always change the date or channel. Dates that land on a US weekend move to Monday.

| Cadence | Starts when | Steps (days after start) |
|---|---|---|
| Samples follow-up | Samples sent | Day 2 call: did the samples land, what are you bidding. Day 5 email (template: Samples follow-up). Day 10 call. Day 20 email plus text. Day 35 call. Then moves to Nurture. |
| Nurture | Moved to Nurture, or Samples follow-up finished | Every 30 days, alternating call and email: "anything you are bidding this month?" |
| Price chase | Price sent | Day 1 call: confirm they got it, answer questions. Day 3 email. Day 7 call. Plus: one call the business day before the bid due date (if there is one). If the bid date passes with no decision, the BDE must mark the deal won or lost, or set a new decision date. |
| New lead | Company created without samples | Call within 1 working day. |
| Project asked | Moved to Project asked | Every 5 working days, call and email alternating. |
| Awaiting project | Moved to Awaiting project (with an expected date) | Call 1 working day after the expected date, then every 2 working days. 10 working days past the expected date with no plans: shows in Needs attention; the BDE sets a new date or moves back to Project asked. |
| Delivery check | Won with terms "pay after preview" | On the delivery date: confirm the preview went out, then mark Delivered. |
| Payment chase | Delivered with terms "pay after preview", or Won with other terms and a balance due (decision 33) | Day 2 email reminder. Day 5 call. Day 10 call plus email, and the manager is notified. |
| Design urgent | Design deal created with "city comments: yes" | Within 24 hours call. Day 2 email. Day 4 call. |
| Next plans (client) | A deal is won and paid, and no other deal is open | Day 7 email: thank you, what is next. Then a call every 14 days. |
| Lost recycle | A deal is lost and no other deal is open | Day 30 check-in call, then Nurture. |

## 10. Copy standards (templates, AI drafts, every word in the UI)

- Human and natural. Short sentences. Grade 5 to 6 reading level.
- No em dashes or en dashes. Ever. Use commas, colons or full stops.
- No jargon, fluff, hype, AI tone or corporate phrasing.
- Contractor-aware: talk about bids, plans, addenda, deadlines, trades.
- Optimize for replies and conversations, not for closing.
- Follow-ups must be specific (name the job, the bid date, the sample sent).
- Never promise permit approval, never say "stamp only", never imply a license Estipro does not hold.

## 11. Starter templates

Merge fields: `{first_name}`, `{company_name}`, `{trade}` (first trade on the company), `{deal_name}`, `{price}`, `{bid_due_date}`, `{delivery_date}`, `{samples_sent_date}`, `{sample_names}`, `{project_type}` (design deals: for example "remodel" or "addition"), `{calling_name}`, `{my_phone}` (defaults to (314) 877-8007). A template that uses a field with no value must show a visible gap the BDE fills in before sending, never the raw `{field}` text.

Signature on every email:

```
{calling_name}
Estipro Global
(314) 877-8007 · estiproglobal.com
```

**Email: Samples (estimating)**
Subject: Sample estimates for {company_name}
> Hi {first_name}, thanks for your time on the phone today. As promised, here are two sample estimates for {trade} work. You can see how we lay out the scope, quantities and pricing.
> If you are bidding something now, send me the plans. I will come back with a flat price. On your first job you only pay after you have seen the finished estimate.

**Email: Samples follow-up (day 5)**
Subject: Did the samples come through?
> Hi {first_name}, just checking you got the {trade} samples I sent on {samples_sent_date}. Is there a job on your desk right now that we could price for you?

**Email: Nurture (monthly)**
Subject: Anything bidding this month?
> Hi {first_name}, quick check in from Estipro Global. Are you bidding anything this month where an extra estimator would help? Send the plans and I will get you a flat price the same day.

**Email: Price sent (estimating)**
Subject: Fixed price for {deal_name}
> Hi {first_name}, thanks for sending the plans for {deal_name}. Our fixed price is {price}, and you will have it by {delivery_date}, ahead of your {bid_due_date} bid.
> As this is our first job together, you only pay after you have seen the finished estimate. Reply "go ahead" and we will start.

**Email: Price chase (day 3)**
Subject: {deal_name}: are we good to start?
> Hi {first_name}, following up on the price for {deal_name}. Your bid is due {bid_due_date}, so we would need to start soon to give you time to review. Want us to go ahead?

**Email: Payment reminder**
Subject: Invoice for {deal_name}
> Hi {first_name}, I hope the preview for {deal_name} was useful. The invoice is {price}. Once it is paid we will send the full estimate file right away. Any questions on the numbers, just reply here.

**Email: Next plans (client)**
Subject: What are you bidding next?
> Hi {first_name}, thanks again for trusting us with {deal_name}. What is the next job on your desk? Send the plans whenever you are ready.

**Email: Design discovery**
Subject: A few details for your {project_type} plans
> Hi {first_name}, thanks for reaching out. To give you a clear price I need a few details: the project address, what you have today (plans, a sketch or photos), what the drawings are for (permit, bid or fabrication), whether the city has sent any comments, and when you need it.

**Text: Samples check**
> Hi {first_name}, {calling_name} from Estipro Global. Did the {trade} samples come through? Happy to price anything you are bidding.

**Text: Price check**
> Hi {first_name}, {calling_name} from Estipro Global. Just checking you saw our price for {deal_name}. Want us to start?

## 12. Commission (shown in the CRM as an estimate; payroll is the source of truth)

Per BDE, per calendar month in PKT, on money received (checked by a manager):

- Below $1,000: nothing.
- At $1,000: PKR 20,000.
- Each further full $500: plus PKR 10,000. ($1,500: PKR 30,000. $2,000: PKR 40,000.)

Default: one combined line across both campaigns. The rule is stored in settings with an effective date so it can change later, including a per-campaign mode.

Base pay (PKR 60,000) is not tracked in the CRM.

## 13. Glossary

- **BDE:** business development executive, the sales rep.
- **Samples:** sample estimates (or design samples) emailed to show the quality of our work.
- **Plans:** the drawings for a specific job. Getting them is milestone 2.
- **ITB:** invitation to bid, often from BuildingConnected, PlanHub or Procore.
- **Bid due date:** the client's deadline to submit their bid. Our estimate must land before it.
- **Addendum:** a change to the bid documents issued before the bid date.
- **Takeoff:** measuring quantities from drawings. A priced estimate adds costs.
- **GC / sub:** general contractor / trade subcontractor.
- **Pay after preview:** first-job terms; the client pays after seeing the finished work.
- **Scope team:** the people who review files and set the price and delivery date.
- **PKT:** Pakistan Standard Time, UTC+5, no daylight saving.
- **Shift day:** the working day of the night shift, from 6:00 AM PKT to 6:00 AM PKT the next day.
