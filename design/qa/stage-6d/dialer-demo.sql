-- Fictional Dialer mode captures for the standalone demo (Stage 6D). Never run against a live workspace.
begin;
insert into dialer_leads(owner_id, contact_name, company_name, phone, email, note, captured_at) values
('30000000-0000-4000-8000-000000000001', 'Rick Alvarez', 'Sunbelt Framing LLC', '(813) 555-0164', 'rick@sunbeltframing.example', 'Wants framing samples, call back after 3', now() - interval '3 minutes'),
('30000000-0000-4000-8000-000000000001', null, null, '(480) 555-0122', null, 'Gatekeeper. Owner in at 2 PM their time.', now() - interval '12 minutes'),
('30000000-0000-4000-8000-000000000001', 'Denise Cole', 'Cole and Sons Concrete', '(214) 555-0190', null, 'Bids on school jobs. Asked what we charge.', now() - interval '24 minutes'),
('30000000-0000-4000-8000-000000000001', 'Marco', null, null, 'marco@pinecrestbuilds.example', 'Send a sample by email', now() - interval '46 minutes'),
('30000000-0000-4000-8000-000000000001', 'Tom Becker', 'Becker Drywall', '(602) 555-0181', 'tom@beckerdrywall.example', 'Said yes to samples, send Monday', now() - interval '3 days'),
('30000000-0000-4000-8000-000000000001', 'Jenna Ruiz', 'Ruiz Electric', '(919) 555-0133', 'jenna@ruizelectric.example', 'Asked for pricing on panel jobs', now() - interval '3 days 2 hours'),
('30000000-0000-4000-8000-000000000001', 'Gary', 'Westline Glass', '(503) 555-0108', null, 'Call back next week', now() - interval '3 days 3 hours'),
('30000000-0000-4000-8000-000000000002', 'Lena Park', 'Park Masonry', '(704) 555-0177', null, 'Second rep''s capture', now() - interval '2 hours');
insert into dialer_leads(owner_id, contact_name, company_name, phone, note, captured_at, status, dropped_at, drop_reason) values
('30000000-0000-4000-8000-000000000001', 'Wrong Dial', null, '(312) 555-0144', null, now() - interval '1 day', 'dropped', now() - interval '1 day', 'Wrong number');
commit;
