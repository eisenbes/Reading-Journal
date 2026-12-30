-- Reading journal database. Each person can only see and change their own rows.

create table if not exists public.books (
  id text not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id) -- per reader: Goodreads imports use the same id for the same book in every account
);
create index if not exists books_user_id_idx on public.books(user_id);
alter table public.books enable row level security;
create policy "own books" on public.books for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table if not exists public.profiles (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  tags jsonb not null default '[]',
  warnings jsonb not null default '[]',
  genres jsonb not null default '[]',
  goals jsonb not null default '{}'
);
-- v11: yearly goals, for databases made before it
alter table public.profiles add column if not exists goals jsonb not null default '{}';
-- v30: the name a reader chose for their account page, and the newest version whose changes they have seen
alter table public.profiles add column if not exists name text not null default '' check (char_length(name) <= 40);
alter table public.profiles add column if not exists seen_version integer;
alter table public.profiles enable row level security;
create policy "own profile" on public.profiles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Cover photos: anyone with the link can view a cover; only the owner can add or remove files in their own folder.
insert into storage.buckets (id, name, public) values ('covers', 'covers', true) on conflict (id) do nothing;
create policy "upload own covers" on storage.objects for insert to authenticated
  with check (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "change own covers" on storage.objects for update to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "delete own covers" on storage.objects for delete to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- v21: feedback from readers, and an admin page.
-- An admin is a row in this table. The app can never add one: it is done by hand in the Supabase SQL editor, with
--   insert into public.admins (user_id) select id from auth.users where email = '<the admin''s email>';
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;
grant select on public.admins to authenticated;
create policy "see own admin row" on public.admins for select to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  kind text not null check (kind in ('idea', 'problem', 'other')),
  message text not null check (char_length(btrim(message)) between 1 and 4000),
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists feedback_user_id_idx on public.feedback(user_id);
create index if not exists feedback_done_idx on public.feedback(done, created_at desc);
alter table public.feedback enable row level security;
-- Readers can send a message as themselves and nothing else. Only admins can read messages or mark them done.
revoke all on public.feedback from anon, authenticated;
grant insert (kind, message) on public.feedback to authenticated;
grant select on public.feedback to authenticated;
grant update (done) on public.feedback to authenticated;
create policy "send own feedback" on public.feedback for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "admins read feedback" on public.feedback for select to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));
create policy "admins update feedback" on public.feedback for update to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));

-- At most 20 messages a day from one person. Runs with full rights because readers cannot see the table to count it.
create or replace function public.feedback_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.feedback f
      where f.user_id = new.user_id and f.created_at > now() - interval '1 day') >= 20 then
    raise exception 'feedback limit reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.feedback_limit() from public, anon, authenticated;
create or replace trigger feedback_limit before insert on public.feedback
  for each row execute function public.feedback_limit();

-- v29: when each reader last used the app, and deleting accounts nobody has used for 30 days.
-- Signing out erases the session, which is the only other record of someone just looking at their books,
-- so the app notes the visit here too.
alter table public.profiles add column if not exists last_seen timestamptz;
create or replace function public.mark_seen() returns void
language sql set search_path = '' as $$
  insert into public.profiles (user_id, last_seen) values ((select auth.uid()), now())
  on conflict (user_id) do update set last_seen = excluded.last_seen;
$$;
revoke execute on function public.mark_seen() from public, anon;
grant execute on function public.mark_seen() to authenticated;

-- The one place that decides whether an account is inactive. Opening the app, signing in, saving a book and
-- sending feedback all count as use. An account that was never used counts from the day it was made.
-- An admin's account is never inactive, so it can never be deleted from the app.
create or replace function public.account_activity() returns table (user_id uuid, last_active timestamptz, inactive boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, a.at,
    coalesce(a.at, u.created_at) < now() - interval '30 days'
      and not exists (select 1 from public.admins d where d.user_id = u.id)
  from auth.users u cross join lateral (select greatest(
    u.last_sign_in_at,
    (select p.last_seen from public.profiles p where p.user_id = u.id),
    (select max(greatest(s.created_at, s.refreshed_at at time zone 'utc')) from auth.sessions s where s.user_id = u.id),
    (select max(b.updated_at) from public.books b where b.user_id = u.id),
    (select max(f.created_at) from public.feedback f where f.user_id = u.id)
  ) as at) a;
$$;
revoke execute on function public.account_activity() from public, anon, authenticated;

-- Deletes one inactive account with its books and lists. Feedback stays, without a name. Refuses anyone who is not
-- an admin, and any account used in the last 30 days, whatever the page showed. False means it was already gone.
-- Saved covers are files, which SQL cannot delete: the delete-account function calls this and then removes them.
create or replace function public.delete_inactive_account(target uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.admins a where a.user_id = (select auth.uid())) then
    raise exception 'admins only' using errcode = '42501';
  end if;
  perform 1 from auth.users u where u.id = target for update; -- a sign-in at this moment waits, or is seen below
  if not found then
    return false;
  end if;
  if not exists (select 1 from public.account_activity() a where a.user_id = target and a.inactive) then
    raise exception 'account is in use' using errcode = 'P0001';
  end if;
  delete from auth.users u where u.id = target;
  return true;
end $$;
revoke execute on function public.delete_inactive_account(uuid) from public, anon;
grant execute on function public.delete_inactive_account(uuid) to authenticated;

-- Totals and the list of accounts for the admin page. Refuses anyone who is not an admin.
-- It returns counts only: never a title, rating or thought from someone's books.
create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.admins a where a.user_id = (select auth.uid())) then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return (
    with b as (
      select user_id, count(*) as books,
        count(*) filter (where coalesce(data->>'status', 'read') = 'read') as finished,
        count(*) filter (where data->>'format' = 'audio' or (data->>'format' is null and data->'tags' ? 'Audiobook')) as audio,
        count(*) filter (where id like 'gr-%') as goodreads
      from public.books group by user_id
    ), r as (
      select u.id, u.email, u.created_at as joined, u.email_confirmed_at is not null as confirmed,
        a.last_active, a.inactive,
        coalesce(b.books, 0) as books, coalesce(b.finished, 0) as finished,
        coalesce(b.audio, 0) as audio, coalesce(b.goodreads, 0) as goodreads
      from auth.users u join public.account_activity() a on a.user_id = u.id left join b on b.user_id = u.id
    )
    select jsonb_build_object(
      'accounts', count(*),
      'confirmed', count(*) filter (where confirmed),
      'joined30', count(*) filter (where joined > now() - interval '30 days'),
      'active7', count(*) filter (where last_active > now() - interval '7 days'),
      'active30', count(*) filter (where last_active > now() - interval '30 days'),
      'withBooks', count(*) filter (where books > 0),
      'imported', count(*) filter (where goodreads > 0),
      'books', coalesce(sum(books), 0),
      'finished', coalesce(sum(finished), 0),
      'audio', coalesce(sum(audio), 0),
      'dbBytes', pg_catalog.pg_database_size(pg_catalog.current_database()),
      'coverBytes', (select coalesce(sum((o.metadata->>'size')::bigint), 0) from storage.objects o where o.bucket_id = 'covers'),
      'readers', coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', email, 'joined', joined, 'confirmed', confirmed,
        'active', last_active, 'inactive', inactive, 'books', books) order by last_active desc nulls last), '[]')
    ) from r
  );
end $$;
revoke execute on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;

-- v38: settings for the whole app, in a single row. Every signed-in reader can read them; only an admin can change them.
-- `picker` is the version of "Pick my next read" that is live. The app uses the book wheel if this cannot be read.
create table if not exists public.app_settings (
  id boolean primary key default true check (id),
  picker text not null default 'book-wheel' check (picker in ('book-wheel', 'genre-wheel', 'whole-list', 'genre-then-book'))
);
insert into public.app_settings (id) values (true) on conflict (id) do nothing;
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select on public.app_settings to authenticated;
grant update (picker) on public.app_settings to authenticated;
create policy "readers see settings" on public.app_settings for select to authenticated using (true);
create policy "admins change settings" on public.app_settings for update to authenticated
  using (exists (select 1 from public.admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.admins a where a.user_id = (select auth.uid())));
