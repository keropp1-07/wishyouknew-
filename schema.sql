-- Wish You Knew: database setup for Supabase.
-- Run this whole file in the Supabase SQL editor. It is safe to run again after an update (for example to add dev replies).
-- Before you run it, change YOUR-EMAIL-HERE (near the bottom) to the email you will use to log in to admin.html.

-- 1. Tables ---------------------------------------------------------------

create table if not exists public.admins (
  email text primary key
);
alter table public.admins enable row level security;
-- No policies on admins on purpose: nobody can read it from the website, only the is_admin() function below.

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  to_name text not null default 'someone' check (char_length(to_name) <= 40),
  body text not null check (char_length(body) between 1 and 500),
  color text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  song_title text check (char_length(song_title) <= 80),
  song_artist text check (char_length(song_artist) <= 60),
  song_art text check (song_art is null or (char_length(song_art) <= 300 and song_art ~ '^https://[a-z0-9.-]+\.mzstatic\.com/')),
  song_preview text check (song_preview is null or (char_length(song_preview) <= 300 and song_preview ~ '^https://[a-z0-9.-]+\.(mzstatic|apple)\.com/')),
  song_link text check (song_link is null or (char_length(song_link) <= 300 and song_link ~ '^https://[^ ]+$')),
  song_start integer check (song_start is null or song_start between 0 and 21600),
  status text not null default 'approved' check (status in ('approved', 'pending', 'hidden')),
  flag_reason text,
  reviewed_at timestamptz
);

-- Dev reply (added later, safe to run again)
alter table public.messages add column if not exists dev_reply text check (dev_reply is null or char_length(dev_reply) <= 300);
alter table public.messages add column if not exists replied_at timestamptz;

create index if not exists messages_status_created_idx on public.messages (status, created_at desc);

alter table public.messages enable row level security;

-- 2. Who is an admin ------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admins
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- 3. Automatic checking of new messages -------------------------------------
-- Every new message is checked here, on the database, so it can't be skipped from the browser.
-- A message that looks risky is held as 'pending' and does not show on the wall until you approve it.
-- Everything else goes live straight away as 'approved'. You can still hide any message later.

create or replace function public.messages_before_insert()
returns trigger
language plpgsql
as $$
declare
  t text := lower(coalesce(new.to_name, '') || ' ' || coalesce(new.body, '') || ' ' || coalesce(new.song_title, '') || ' ' || coalesce(new.song_artist, ''));
begin
  new.status := 'approved';
  new.flag_reason := null;
  new.reviewed_at := null;
  new.created_at := now();
  new.dev_reply := null;
  new.replied_at := null;

  if t ~ '(kill myself|kill yourself|end my life|want to die|suicid|self.harm|hurt myself|hurt you|kill you)' then
    new.status := 'pending';
    new.flag_reason := 'Worrying: mentions hurting someone or themselves';
  elsif t ~ '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' then
    new.status := 'pending';
    new.flag_reason := 'Looks like an email address';
  elsif t ~ '(https?://|www\.)' then
    new.status := 'pending';
    new.flag_reason := 'Contains a link';
  elsif new.body ~ '([0-9][ .()-]?){9,}' then
    new.status := 'pending';
    new.flag_reason := 'Looks like a phone number';
  elsif t ~ '\m(fuck|fucking|shit|bitch|cunt|slut|whore)\M' then
    new.status := 'pending';
    new.flag_reason := 'Strong language';
  end if;

  return new;
end;
$$;

drop trigger if exists messages_before_insert on public.messages;
create trigger messages_before_insert
  before insert on public.messages
  for each row execute function public.messages_before_insert();

-- 4. Who can do what --------------------------------------------------------

drop policy if exists "anyone reads approved" on public.messages;
create policy "anyone reads approved" on public.messages
  for select to anon, authenticated
  using (status = 'approved');

drop policy if exists "anyone can add" on public.messages;
create policy "anyone can add" on public.messages
  for insert to anon, authenticated
  with check (true);

drop policy if exists "admin reads all" on public.messages;
create policy "admin reads all" on public.messages
  for select to authenticated
  using (public.is_admin());

drop policy if exists "admin reviews" on public.messages;
create policy "admin reviews" on public.messages
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- There is no delete policy, and delete is switched off completely.
-- Updates are limited to the review and reply columns, so nobody can edit what someone wrote.
-- Only the admin can update at all (see the policy above), so only you can reply.
revoke delete, truncate on public.messages from anon, authenticated;
revoke update on public.messages from anon, authenticated;
grant update (status, flag_reason, reviewed_at, dev_reply, replied_at) on public.messages to authenticated;

-- 5. Your admin login -------------------------------------------------------
-- Change the email, then run. It must match the user you create under Authentication in Supabase.

insert into public.admins (email) values ('YOUR-EMAIL-HERE') on conflict do nothing;
