# Plan: hide closed companies, and "Remove company"

Asked by Ali on 11 Dec 2026, after the QA pass. **Approved by Ali 11 Dec (decision 111), as written. Not built yet: build it in the next session.** Goes live with the rest of Stage 7 on 30 Dec (no extra Netlify build).

## Today

- A company closed as **Not a fit** or **Do not contact** leaves Today, Dialer mode and the Pipeline, but still shows in "My companies" and "All companies".
- There is no Delete button. The only way to take a company out is a script on the live database (how the 118 sheet companies were archived and the test records deleted, both on 10 Dec).
- The database already has a "removed" mark on every company (`deleted_at`). A removed company is hidden from every screen, every search and every report, and its follow-ups stop. Only the screens to set or clear the mark are missing.

## Part 1: closed companies hidden by default

1. "My companies", "All companies" and "Recently added" show **open companies only**: leads, nurture and clients.
2. The view "Not a fit" becomes **"Closed"**. It lists both Not a fit and Do not contact, with the reason in a column.
3. The search box at the top (Ctrl K) still finds closed companies, so nobody adds a closed company again by mistake. The duplicate guard also still sees them, as it does today.
4. A small line under the list says "12 closed companies hidden. Show them", which opens the Closed view.

Nothing changes for Today, Dialer mode, the Pipeline or Reports: they already leave closed companies out.

## Part 2: "Remove company" (admins only)

For junk, test records and true duplicates. Not for a real prospect who said no: that is still Not a fit, so the history stays in reports.

1. **Where:** a "Remove company" item at the bottom of the company page's stage menu. Admins see it; managers and BDEs do not.
2. **What it asks:** a reason, picked from a short list: Test record, Duplicate, Junk or bad data, Other (with a note).
3. **What it does:** marks the company removed. It disappears from every list, search, Today and report. Its open follow-ups are cancelled and any cadence stops. Nothing is erased: contacts, calls, notes and jobs stay in the database.
4. **What it refuses:** a company with a **won job** (paid or awaiting payment). Money and commission history must stay in the numbers. The message says to close it as Not a fit instead.
5. **Audit log:** every removal and every restore is written to the audit log with who, when and the reason.
6. **One at a time.** No bulk remove in "Update selected", so a wrong tick cannot take out 50 companies.

**Settings, "Removed companies"** (admins only): a list of removed companies with who removed them, when and why, and a **Restore** button.

- Restore brings the company back to its last BDE, with a "Set the next step" follow-up due today, so the follow-up rule holds. If that BDE is no longer active, it goes to the pool.
- If the same company was added again since it was removed, Restore says so and stops, so no duplicate is made.
- The 118 sheet companies archived on 10 Dec appear in this list too, marked "Sheet preload, archived 10 Dec". They can be restored one by one if a BDE wants one back.

## Build and test

- One database change (migration 39): `remove_company`, `restore_company`, `removed_companies`, with tests for: admin only, won-job refusal, follow-ups cancelled, restore with a new follow-up, restore blocked by a duplicate, audit rows.
- Screen changes in Companies, the company page and Settings, with browser tests and screenshots.
- Docs: a new decision, PRODUCT-SPEC, DATA-MODEL, GO-LIVE-STEPS (migrations 30 to 39).

## The test records on the live CRM now

"New test 07", "aacpbm" and any others can be removed in two ways:

- **After 30 Dec:** Ali removes them himself with the new button.
- **Before 30 Dec:** Claude removes them with a script, after a backup and Ali's OK on the exact list. This needs no Netlify build.

"Carpenter?s 290" is a real company with a broken apostrophe. Its BDE can fix the name on the record.
