-- Fictional review data, loaded only into the standalone browser preview.
begin;
insert into companies(name,timezone,city,state,owner_id,lifecycle,temperature,campaigns,calling_window) values
('Mesa Panelworks','America/Phoenix','Mesa','AZ','30000000-0000-4000-8000-000000000001','samples_sent','hot','{estimating}','{"start":"00:00","end":"23:59","days":[1,2,3,4,5,6,7]}'),
('Alder Studio','America/Los_Angeles','Portland','OR','30000000-0000-4000-8000-000000000001','lead','warm','{design}',null),
('Cedar Sitework','America/Chicago','Austin','TX','30000000-0000-4000-8000-000000000001','lead','warm','{estimating}',null),
('Pine Creek Millwork','America/New_York','Albany','NY','30000000-0000-4000-8000-000000000001','samples_sent','warm','{estimating}',null);
insert into contacts(company_id,first_name,last_name,title,email,is_decision_maker)
select c.id,p.first_name,p.last_name,p.title,p.email,true from (values
('Mesa Panelworks','Alex','Reed','Owner','alex@mesapanel.example'),
('Alder Studio','Jules','Shaw','Principal','jules@alderstudio.example'),
('Cedar Sitework','Sam','Cole','Estimator','sam@cedarsite.example'),
('Pine Creek Millwork','Robin','Moss','Owner','robin@pinecreek.example')
) p(company,first_name,last_name,title,email) join companies c on c.name=p.company;
insert into followups(company_id,channel,purpose,due_date,is_triage) select id,'call',
case name when 'Mesa Panelworks' then 'Review the sample takeoff' when 'Cedar Sitework' then 'Set the real next step' else 'Ask about upcoming bids' end,
shift_day(now())+case name when 'Mesa Panelworks' then -2 when 'Cedar Sitework' then 1 else 0 end,name='Cedar Sitework'
from companies where name in ('Mesa Panelworks','Cedar Sitework','Pine Creek Millwork');
insert into followups(company_id,channel,purpose,due_at) select id,'call','Review the drawing request',now()+interval '50 minutes' from companies where name='Alder Studio';
insert into followups(company_id,channel,purpose,due_date,status,completed_at,completed_by)
select id,'email','Send the example drawing set',shift_day(now()),'done',now(),owner_id from companies where name='Alder Studio';
insert into activities(company_id,user_id,type,source,body,occurred_at) select id,owner_id,'call','mightycall','Captured call awaiting its outcome.',now()-interval '10 minutes' from companies where name='Mesa Panelworks';
insert into call_events(owner_id,event_type,call_id,remote_phone,received_at) values('30000000-0000-4000-8000-000000000001','ended','demo-shift-call','+1 212 555 0123',now()-interval '15 minutes');
commit;
