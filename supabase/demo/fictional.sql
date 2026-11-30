-- Development fixture only. Never run against a live workspace.
begin;
insert into auth.users(id,email) values ('30000000-0000-4000-8000-000000000001','demo.rep@estiproglobal.com'),
('30000000-0000-4000-8000-000000000002','demo.rep2@estiproglobal.com'),
('30000000-0000-4000-8000-000000000003','demo.manager@estiproglobal.com'),
('30000000-0000-4000-8000-000000000004','demo.inactive@estiproglobal.com');
insert into users(id,email,full_name,calling_name,role,is_active) values
('30000000-0000-4000-8000-000000000001','demo.rep@estiproglobal.com','Demo Rep','Demo Rep','bde',true),
('30000000-0000-4000-8000-000000000002','demo.rep2@estiproglobal.com','Second Rep','Second Rep','bde',true),
('30000000-0000-4000-8000-000000000003','demo.manager@estiproglobal.com','Demo Manager','Demo Manager','manager',true),
('30000000-0000-4000-8000-000000000004','demo.inactive@estiproglobal.com','Inactive Rep','Inactive Rep','bde',false);
update users set manager_id='30000000-0000-4000-8000-000000000003' where id in ('30000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002');
insert into companies(id,name,timezone,city,state,owner_id,lifecycle,temperature) values
('30000000-0000-4000-8000-000000000005','Ridgeline Drywall & Acoustics','America/Chicago','Nashville','TN','30000000-0000-4000-8000-000000000001','samples_sent','hot'),
('30000000-0000-4000-8000-000000000006','Northgate Glazing','America/New_York','Columbus','OH','30000000-0000-4000-8000-000000000002','samples_sent','warm'),
('30000000-0000-4000-8000-000000000007','Cobalt Mechanical','America/Phoenix','Phoenix','AZ','30000000-0000-4000-8000-000000000001','samples_sent','warm');
insert into contacts(company_id,first_name,last_name,is_decision_maker,email) values
('30000000-0000-4000-8000-000000000005','Riley','Stone',true,'riley@example.com'),('30000000-0000-4000-8000-000000000006','Jules','West',true,'jules@northgate.example'),('30000000-0000-4000-8000-000000000007','Robin','Vale',true,'robin@cobalt.example');
insert into deals(id,company_id,name,campaign,drawings_link,bid_due_date) values
('30000000-0000-4000-8000-000000000008','30000000-0000-4000-8000-000000000005','Harbor Point Medical Office','estimating','https://example.com/demo/harbor',current_date+5),
('30000000-0000-4000-8000-000000000009','30000000-0000-4000-8000-000000000005','Lakeview Addition','estimating','https://example.com/demo/lake',current_date+12);
update deals set stage='price_sent',price_amount=450,delivery_date=current_date+2,priced_by='Demo scope team',package_confirmed=true where id='30000000-0000-4000-8000-000000000008';
insert into followups(company_id,deal_id,channel,purpose,due_date) values
('30000000-0000-4000-8000-000000000005','30000000-0000-4000-8000-000000000008','call','Confirm the price arrived',shift_day(now())),
('30000000-0000-4000-8000-000000000005','30000000-0000-4000-8000-000000000009','email','Confirm the drawing package',shift_day(now())+1),
('30000000-0000-4000-8000-000000000006',null,'call','Check that samples arrived',shift_day(now())),
('30000000-0000-4000-8000-000000000007',null,'call','Ask about the next set of plans',shift_day(now())-1);
commit;
