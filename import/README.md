# First data import

`followup-sheet-clean.csv` holds 127 rows ready for the import wizard (PRODUCT-SPEC section 11.4):

- 118 prospects from the Google Sheets "Updated Follow-up Sheet" (119 rows; one, Industrial Facilities Solutions, was merged with the client list).
- 9 existing estimating clients from "Estimating Clients.xlsx" (8 new rows plus the merged one).
- The pipeline sheet was empty (headers only), so nothing came from it.

Nothing was invented. Where the sheet was unclear, the row carries a note in `review_flags`.

## Columns

| Column | Meaning |
|---|---|
| source_row | where the row came from, for tracing |
| company_name, company_type, trades | trades separated by "; ", names match the trades picklist |
| contact_first_name, contact_last_name, contact_title, contact_is_decision_maker | parsed from the sheet's "Contact Name" (for example "Graig - Owner") |
| contact_email, contact_extra_emails | the first email, then any others from the same cell |
| contact_phone_e164, contact_phone_display | `+16152006870` and `(615) 200-6870` |
| city, state | empty: the sheet had no locations. The app infers the time zone from the phone area code until a BDE fills them in |
| source | "Cold call, MightyCall" for prospects, "Existing client" for clients. Change if Ali says otherwise |
| campaigns | `estimating` for all rows (the sheet predates the design campaign) |
| lifecycle | `samples_sent` or `client` |
| samples_sent_date | assumed equal to the first contacted date (flagged) |
| first_contacted_date, next_followup_date | ISO dates |
| notes | the sheet's "Status / Notes" text; import it as a note activity on the first contacted date |
| original_type_text | the raw "Type (GC / Sub)" text, kept for checking |
| owner_email | empty: the sheet has no owner column. Ali chooses owners in the wizard |
| review_flags | what a human should check |

## What the flags say (counts)

| Count | Flag |
|---|---|
| 108 | no next follow-up: the wizard creates triage follow-ups spread over the next working days |
| 98 | samples date assumed = first contacted date |
| 54 | company type and trades missing |
| 53 | contact has first name only |
| 40 | free email domain (gmail, yahoo and similar), so the company domain is unknown |
| 23 | no contact name: find the decision maker |
| 21 | no first contacted date |
| 8 | existing client with no email, phone or trades yet |
| 7 | no email |
| 4 | phone is not a 10-digit US number |
| 1 | notes say "proposal sent": create a deal at Price sent if it is still open |
| 1 | notes say "closed" (IFS, $550 plus $190 scope addition): add the won deal and payment |
| 1 | client spelled "Seve Hernandez" here and "Steve" elsewhere: confirm |
| 1 | "Raul Nunez" (Nova Spaces Group) may be the same person as "R Nunez" (Nova Concrete Management): check |

Also note: the follow-up sheet spells IFS's contact "Donny Gerret"; the client list says "Donny Garrett". Use Garrett.

## How to run it

1. Run it first on a test Supabase project, never straight into production.
2. Show Ali the preview (duplicates, flags) and get his OK and the owner assignment.
3. Import into production only after go-live approval (BUILD-PLAN stage 12).
