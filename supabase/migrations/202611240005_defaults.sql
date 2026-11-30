insert into settings(values_json) values('{
  "shift_day_cutoff": "06:00",
  "shift_start": "17:00",
  "shift_end": "02:00",
  "working_days": [
    1,
    2,
    3,
    4,
    5
  ],
  "calling_window": {
    "start": "08:00",
    "end": "17:00",
    "days": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  "stage_probability": {
    "plans_received": 0.25,
    "price_sent": 0.55
  },
  "default_deal_value": {
    "estimating": 300,
    "design": 300
  },
  "team_daily_targets": {
    "followups": 20,
    "calls": 40,
    "samples": 5
  },
  "pool_flag_days": 14,
  "pool_return_days": 30,
  "pool_auto_return": true,
  "pool_claims_per_day": 10,
  "snooze_warning_count": 3,
  "send_cap_per_user_per_day": 100,
  "digests": {
    "bde_time": "16:45",
    "manager_time": "15:00",
    "weekly_brief": "Mon 15:00"
  },
  "extra_allowed_emails": [],
  "free_email_domains": [
    "gmail.com",
    "yahoo.com",
    "hotmail.com",
    "outlook.com",
    "aol.com",
    "icloud.com",
    "me.com",
    "live.com",
    "msn.com",
    "comcast.net",
    "att.net",
    "sbcglobal.net",
    "verizon.net",
    "bellsouth.net",
    "protonmail.com",
    "ymail.com"
  ],
  "ai": {
    "enabled": true,
    "model_fast": "claude-haiku-5-5",
    "model_writing": "claude-sonnet-5-5",
    "monthly_cap_usd": 20
  }
}'::jsonb || jsonb_build_object('wallboard_token', gen_random_uuid()::text || gen_random_uuid()::text));
insert into commission_rules(effective_from,mode,threshold_usd,base_pkr,step_usd,step_pkr) values('-infinity','combined',1000,20000,500,10000);
insert into picklist_items(category,name) values
('trade','Concrete'),
('trade','Masonry'),
('trade','Structural steel'),
('trade','Misc metals'),
('trade','Rough carpentry and framing'),
('trade','Metal framing'),
('trade','Drywall'),
('trade','ACT and ceilings'),
('trade','Painting'),
('trade','Flooring'),
('trade','Roofing'),
('trade','Glazing and storefront'),
('trade','Doors and hardware'),
('trade','Division 10 specialties'),
('trade','Millwork and casework'),
('trade','Plumbing'),
('trade','HVAC and mechanical'),
('trade','Electrical'),
('trade','Fire protection'),
('trade','Sitework and excavation'),
('trade','Paving and striping'),
('trade','Landscaping'),
('trade','Fencing and railings'),
('trade','Restoration'),
('trade','Full GC (all trades)'),
('trade','Other'),
('source','Cold call, predictive dialer'),
('source','Cold call, MightyCall'),
('source','Inbound call'),
('source','Website plan upload'),
('source','Website contact form'),
('source','Facebook group'),
('source','Facebook page'),
('source','LinkedIn'),
('source','Email outreach'),
('source','Referral'),
('source','Existing client'),
('source','Bid Desk'),
('source','Other'),
('lost_reason','No reply after price'),
('lost_reason','Price too high'),
('lost_reason','Turnaround too slow'),
('lost_reason','Did it in-house'),
('lost_reason','Went with another estimator or designer'),
('lost_reason','Client did not bid the job, or project cancelled'),
('lost_reason','Did not like the preview (pay after preview declined)'),
('lost_reason','Outside our services'),
('lost_reason','Other'),
('not_a_fit_reason','Does not bid or buy this kind of work'),
('not_a_fit_reason','Residential only or too small'),
('not_a_fit_reason','Outside our services'),
('not_a_fit_reason','Cannot reach the decision maker'),
('not_a_fit_reason','Asked not to be contacted'),
('not_a_fit_reason','Duplicate'),
('not_a_fit_reason','Other'),
('company_type','General contractor'),
('company_type','Subcontractor'),
('company_type','Developer or owner'),
('company_type','Homeowner'),
('company_type','Architect or designer'),
('company_type','Engineer'),
('company_type','Fabricator'),
('company_type','Supplier'),
('company_type','Other'),
('objection','We have an in-house team'),
('objection','Not interested'),
('objection','Already outsourcing'),
('objection','How much do you charge?'),
('objection','Where are you located? (offshore concern)'),
('objection','Quality concern'),
('objection','Owner does the estimates himself'),
('objection','Mostly residential or small jobs'),
('objection','Too busy, call later'),
('objection','Just send info by email'),
('objection','Other');
insert into sample_sets(name,campaign) values
('00 - General Contractor (All Trades)','estimating'),
('03 - Concrete','estimating'),
('05 - Structural & Misc Steel','estimating'),
('06 - Rough Carpentry & Wood Framing','estimating'),
('07 - Roofing','estimating'),
('08 - Glass & Glazing','estimating'),
('09 - Drywall, Framing & Ceilings','estimating'),
('09 - Interior Finishes & Millwork','estimating'),
('09 - Painting','estimating'),
('21 - Fire Protection','estimating'),
('22 - Plumbing','estimating'),
('23 - HVAC & Mechanical Piping','estimating'),
('26 - Electrical','estimating'),
('31-32 - Sitework, Earthwork & Paving','estimating');
insert into templates(name,channel,subject,body) values
('Samples (estimating)','email','Sample estimates for {company_name}','Hi {first_name}, thanks for your time on the phone today. As promised, here are two sample estimates for {trade} work. You can see how we lay out the scope, quantities and pricing.
If you are bidding something now, send me the plans. I will come back with a flat price. On your first job you only pay after you have seen the finished estimate.

{calling_name}
Estipro Global
(314) 877-8007 · estiproglobal.com'),
('Samples follow-up (day 5)','email','Did the samples come through?','Hi {first_name}, just checking you got the {trade} samples I sent on {samples_sent_date}. Is there a job on your desk right now that we could price for you?

{calling_name}
Estipro Global
(314) 877-8007 · estiproglobal.com'),
('Nurture (monthly)','email','Anything bidding this month?','Hi {first_name}, quick check in from Estipro Global. Are you bidding anything this month where an extra estimator would help? Send the plans and I will get you a flat price the same day.

{calling_name}
Estipro Global
(314) 877-8007 · estiproglobal.com'),
('Price sent (estimating)','email','Fixed price for {deal_name}','Hi {first_name}, thanks for sending the plans for {deal_name}. Our fixed price is {price}, and you will have it by {delivery_date}, ahead of your {bid_due_date} bid.
As this is our first job together, you only pay after you have seen the finished estimate. Reply "go ahead" and we will start.

{calling_name}
Estipro Global
(314) 877-8007 · estiproglobal.com'),
('Price chase (day 3)','email','{deal_name}: are we good to start?','Hi {first_name}, following up on the price for {deal_name}. Your bid is due {bid_due_date}, so we would need to start soon to give you time to review. Want us to go ahead?

{calling_name}
Estipro Global
(314) 877-8007 · estiproglobal.com'),
('Payment reminder','email','Invoice for {deal_name}','Hi {first_name}, I hope the preview for {deal_name} was useful. The invoice is {price}. Once it is paid we will send the full estimate file right away. Any questions on the numbers, just reply here.

{calling_name}
Estipro Global
(314) 877-8007 · estiproglobal.com'),
('Next plans (client)','email','What are you bidding next?','Hi {first_name}, thanks again for trusting us with {deal_name}. What is the next job on your desk? Send the plans whenever you are ready.

{calling_name}
Estipro Global
(314) 877-8007 · estiproglobal.com'),
('Design discovery','email','A few details for your {project_type} plans','Hi {first_name}, thanks for reaching out. To give you a clear price I need a few details: the project address, what you have today (plans, a sketch or photos), what the drawings are for (permit, bid or fabrication), whether the city has sent any comments, and when you need it.

{calling_name}
Estipro Global
(314) 877-8007 · estiproglobal.com'),
('Samples check','text',null,'Hi {first_name}, {calling_name} from Estipro Global. Did the {trade} samples come through? Happy to price anything you are bidding.'),
('Price check','text',null,'Hi {first_name}, {calling_name} from Estipro Global. Just checking you saw our price for {deal_name}. Want us to start?');
insert into cadences(key,name,trigger,steps) values
('samples','Samples follow-up','samples_sent','[{"offset_days":2,"channel":"call","purpose":"Check the samples arrived"},{"offset_days":5,"channel":"email","purpose":"Follow up on samples","template_key":"Samples follow-up (day 5)"},{"offset_days":10,"channel":"call","purpose":"Ask for plans"},{"offset_days":20,"channel":"email","purpose":"Email and text about upcoming bids","template_key":null,"also_channel":"text"},{"offset_days":35,"channel":"call","purpose":"Check in before nurture"}]'),
('nurture','Nurture','nurture','[{"offset_days":30,"channel":"call","purpose":"Ask about upcoming bids"},{"offset_days":60,"channel":"email","purpose":"Ask about upcoming bids","template_key":"Nurture (monthly)"}]'),
('price','Price chase','price_sent','[{"offset_days":1,"channel":"call","purpose":"Confirm the price arrived"},{"offset_days":3,"channel":"email","purpose":"Follow up on the price","template_key":"Price chase (day 3)"},{"offset_days":7,"channel":"call","purpose":"Check the decision"}]'),
('payment','Payment chase','won_balance','[{"offset_days":2,"channel":"email","purpose":"Ask about payment","template_key":"Payment reminder"},{"offset_days":5,"channel":"call","purpose":"Check payment"},{"offset_days":10,"channel":"call","purpose":"Check payment and notify manager","template_key":null,"also_channel":"email"}]'),
('design','Design urgent','city_comments','[{"offset_days":1,"channel":"call","purpose":"Review city comments"},{"offset_days":2,"channel":"email","purpose":"Confirm requirements"},{"offset_days":4,"channel":"call","purpose":"Check the deadline"}]'),
('next','Next plans','settled','[{"offset_days":7,"channel":"email","purpose":"Ask about the next job","template_key":"Next plans (client)"},{"offset_days":21,"channel":"call","purpose":"Ask about new plans"}]'),
('lost','Lost recycle','lost','[{"offset_days":30,"channel":"call","purpose":"Check in after the lost job"}]');
