-- Decision 79, 10 Dec: before the "choose a password first" rule goes live, mark everyone who has
-- already signed in as done, so a sign-in-link session that is still open is not sent to the
-- "your link has run out" screen mid-shift. People who never signed in (Mursaleen, Jalen) are left
-- unmarked: their first link takes them to "Choose your password". Safe to run twice.
begin;
update auth.users
   set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || '{"password_set": true}'::jsonb
 where email in ('alizc@estiproglobal.com', 'adrianm@estiproglobal.com', 'donna@estiproglobal.com',
                 'john@estiproglobal.com', 'trevor@estiproglobal.com', 'leo@estiproglobal.com');
select email, raw_user_meta_data->>'password_set' as marked from auth.users order by email;
commit;
