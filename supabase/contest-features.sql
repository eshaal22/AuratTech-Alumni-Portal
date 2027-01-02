-- AuratTech Alumni Portal: contest features
-- Peer messaging, company partners (industry access), forms & surveys,
-- freelancing gigs and skill-share teams.
--
-- Run this once in the Supabase SQL Editor AFTER supabase/setup.sql.
-- It is safe to run again: tables use "if not exists" and policies are
-- dropped and recreated. It does not change any existing table.

create schema if not exists private;

-- ---------------------------------------------------------------------
-- Helpers (security definer so policies can check roles without
-- recursive RLS lookups).
-- ---------------------------------------------------------------------
create or replace function private.is_admin()
returns boolean
language sql stable
as $$
    select coalesce((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

create or replace function private.is_approved_member(user_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
    select exists (
        select 1 from public.profiles
        where id = user_id and approval_status = 'approved' and profile_completed
    );
$$;

-- ---------------------------------------------------------------------
-- Company partners
-- ---------------------------------------------------------------------
create table if not exists public.company_accounts (
    id uuid primary key references auth.users (id) on delete cascade,
    company_name text not null check (char_length(company_name) between 2 and 120),
    website text,
    industry text,
    contact_name text not null default '',
    contact_role text,
    about text not null default '' check (char_length(about) <= 1000),
    status text not null default 'pending'
        check (status in ('pending', 'approved', 'rejected')),
    created_at timestamptz not null default now(),
    reviewed_at timestamptz
);

create or replace function private.is_approved_company(user_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
    select exists (select 1 from public.company_accounts where id = user_id and status = 'approved');
$$;

alter table public.company_accounts enable row level security;
grant select, insert, update on public.company_accounts to authenticated;

drop policy if exists "Companies register themselves" on public.company_accounts;
create policy "Companies register themselves"
on public.company_accounts for insert
to authenticated
with check (
    id = (select auth.uid())
    and status = 'pending'
    and not exists (select 1 from public.profiles where profiles.id = (select auth.uid()))
);

drop policy if exists "Companies, members and admins read company accounts" on public.company_accounts;
create policy "Companies, members and admins read company accounts"
on public.company_accounts for select
to authenticated
using (
    id = (select auth.uid())
    or private.is_admin()
    or (status = 'approved' and private.is_approved_member((select auth.uid())))
);

drop policy if exists "Companies edit their details and admins review" on public.company_accounts;
create policy "Companies edit their details and admins review"
on public.company_accounts for update
to authenticated
using (id = (select auth.uid()) or private.is_admin())
with check (id = (select auth.uid()) or private.is_admin());

-- Only admins can change a company's approval status.
create or replace function private.protect_company_status()
returns trigger
language plpgsql
as $$
begin
    if not private.is_admin() then
        new.status := old.status;
        new.reviewed_at := old.reviewed_at;
    elsif new.status is distinct from old.status then
        new.reviewed_at := now();
    end if;
    return new;
end;
$$;

drop trigger if exists protect_company_status on public.company_accounts;
create trigger protect_company_status
before update on public.company_accounts
for each row execute function private.protect_company_status();

-- Companies reach alumni only through a request the alumna accepts.
create table if not exists public.company_contact_requests (
    id uuid primary key default gen_random_uuid(),
    company_id uuid not null references public.company_accounts (id) on delete cascade,
    alumni_id uuid not null references public.profiles (id) on delete cascade,
    role_title text not null check (char_length(role_title) between 2 and 120),
    message text not null check (char_length(message) between 10 and 1000),
    status text not null default 'pending'
        check (status in ('pending', 'accepted', 'declined')),
    created_at timestamptz not null default now(),
    responded_at timestamptz,
    unique (company_id, alumni_id)
);

create index if not exists company_contact_requests_alumni_idx
    on public.company_contact_requests (alumni_id, created_at desc);

alter table public.company_contact_requests enable row level security;
grant select, insert, delete on public.company_contact_requests to authenticated;
grant update (status, responded_at) on public.company_contact_requests to authenticated;

drop policy if exists "Approved companies send contact requests" on public.company_contact_requests;
create policy "Approved companies send contact requests"
on public.company_contact_requests for insert
to authenticated
with check (
    company_id = (select auth.uid())
    and status = 'pending'
    and private.is_approved_company((select auth.uid()))
    and private.is_approved_member(alumni_id)
);

drop policy if exists "Both sides and admins read contact requests" on public.company_contact_requests;
create policy "Both sides and admins read contact requests"
on public.company_contact_requests for select
to authenticated
using (company_id = (select auth.uid()) or alumni_id = (select auth.uid()) or private.is_admin());

drop policy if exists "Alumni answer contact requests" on public.company_contact_requests;
create policy "Alumni answer contact requests"
on public.company_contact_requests for update
to authenticated
using (alumni_id = (select auth.uid()) or private.is_admin())
with check (status in ('accepted', 'declined') or private.is_admin());

drop policy if exists "Companies withdraw and admins remove requests" on public.company_contact_requests;
create policy "Companies withdraw and admins remove requests"
on public.company_contact_requests for delete
to authenticated
using ((company_id = (select auth.uid()) and status = 'pending') or private.is_admin());

-- ---------------------------------------------------------------------
-- Peer messaging
-- ---------------------------------------------------------------------
create table if not exists public.direct_messages (
    id uuid primary key default gen_random_uuid(),
    sender_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    recipient_id uuid not null references auth.users (id) on delete cascade,
    body text not null check (char_length(btrim(body)) between 1 and 2000),
    created_at timestamptz not null default now(),
    read_at timestamptz,
    check (sender_id <> recipient_id)
);

create index if not exists direct_messages_pair_idx
    on public.direct_messages (least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at);
create index if not exists direct_messages_recipient_idx
    on public.direct_messages (recipient_id, created_at desc);

-- Two approved alumni may message each other; a company and an alumna may
-- message each other only after she accepts the company's request.
create or replace function private.can_message(sender uuid, recipient uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
    select (private.is_approved_member(sender) and private.is_approved_member(recipient))
        or exists (
            select 1 from public.company_contact_requests r
            where r.status = 'accepted'
              and ((r.company_id = sender and r.alumni_id = recipient)
                or (r.company_id = recipient and r.alumni_id = sender))
              and private.is_approved_company(r.company_id)
        );
$$;

create table if not exists public.message_reports (
    id uuid primary key default gen_random_uuid(),
    message_id uuid not null references public.direct_messages (id) on delete cascade,
    reporter_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    reason text not null check (char_length(reason) between 3 and 500),
    status text not null default 'pending'
        check (status in ('pending', 'reviewed', 'dismissed')),
    created_at timestamptz not null default now(),
    unique (message_id, reporter_id)
);

alter table public.direct_messages enable row level security;
grant select, insert on public.direct_messages to authenticated;
grant update (read_at) on public.direct_messages to authenticated;
grant delete on public.direct_messages to authenticated;

drop policy if exists "People read their own conversations" on public.direct_messages;
create policy "People read their own conversations"
on public.direct_messages for select
to authenticated
using (
    sender_id = (select auth.uid())
    or recipient_id = (select auth.uid())
    -- Admins see a private message only once someone has reported it.
    or (private.is_admin() and exists (select 1 from public.message_reports mr where mr.message_id = direct_messages.id))
);

drop policy if exists "People send messages they are allowed to send" on public.direct_messages;
create policy "People send messages they are allowed to send"
on public.direct_messages for insert
to authenticated
with check (sender_id = (select auth.uid()) and private.can_message(sender_id, recipient_id));

drop policy if exists "Recipients mark messages read" on public.direct_messages;
create policy "Recipients mark messages read"
on public.direct_messages for update
to authenticated
using (recipient_id = (select auth.uid()))
with check (recipient_id = (select auth.uid()));

drop policy if exists "Admins remove reported messages" on public.direct_messages;
create policy "Admins remove reported messages"
on public.direct_messages for delete
to authenticated
using (private.is_admin() and exists (select 1 from public.message_reports mr where mr.message_id = direct_messages.id));

alter table public.message_reports enable row level security;
grant select, insert, update, delete on public.message_reports to authenticated;

drop policy if exists "Recipients report messages" on public.message_reports;
create policy "Recipients report messages"
on public.message_reports for insert
to authenticated
with check (
    reporter_id = (select auth.uid())
    and status = 'pending'
    and exists (
        select 1 from public.direct_messages m
        where m.id = message_id and m.recipient_id = (select auth.uid())
    )
);

drop policy if exists "Reporters and admins read message reports" on public.message_reports;
create policy "Reporters and admins read message reports"
on public.message_reports for select
to authenticated
using (reporter_id = (select auth.uid()) or private.is_admin());

drop policy if exists "Admins manage message reports" on public.message_reports;
create policy "Admins manage message reports"
on public.message_reports for update
to authenticated
using (private.is_admin())
with check (private.is_admin());

drop policy if exists "Admins delete message reports" on public.message_reports;
create policy "Admins delete message reports"
on public.message_reports for delete
to authenticated
using (private.is_admin());

-- Live updates for the Messages page (skipped quietly if already added).
do $$
begin
    alter publication supabase_realtime add table public.direct_messages;
exception when others then null;
end;
$$;

-- ---------------------------------------------------------------------
-- Forms & surveys
-- ---------------------------------------------------------------------
create table if not exists public.portal_forms (
    id uuid primary key default gen_random_uuid(),
    title text not null check (char_length(title) between 3 and 140),
    description text not null default '' check (char_length(description) <= 600),
    kind text not null default 'form' check (kind in ('form', 'survey', 'application')),
    url text not null check (url ~* '^https?://'),
    deadline date,
    status text not null default 'published' check (status in ('published', 'closed')),
    created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
    created_at timestamptz not null default now()
);

create table if not exists public.form_completions (
    form_id uuid not null references public.portal_forms (id) on delete cascade,
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    completed_at timestamptz not null default now(),
    primary key (form_id, user_id)
);

alter table public.portal_forms enable row level security;
grant select, insert, update, delete on public.portal_forms to authenticated;

drop policy if exists "Members read forms" on public.portal_forms;
create policy "Members read forms"
on public.portal_forms for select
to authenticated
using (private.is_admin() or private.is_approved_member((select auth.uid())));

drop policy if exists "Admins manage forms" on public.portal_forms;
create policy "Admins manage forms"
on public.portal_forms for all
to authenticated
using (private.is_admin())
with check (private.is_admin());

alter table public.form_completions enable row level security;
grant select, insert, delete on public.form_completions to authenticated;

drop policy if exists "Members track their own form completions" on public.form_completions;
create policy "Members track their own form completions"
on public.form_completions for all
to authenticated
using (user_id = (select auth.uid()) or private.is_admin())
with check (user_id = (select auth.uid()) and private.is_approved_member((select auth.uid())));

-- ---------------------------------------------------------------------
-- Freelancing gigs
-- ---------------------------------------------------------------------
create table if not exists public.gig_listings (
    id uuid primary key default gen_random_uuid(),
    created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
    kind text not null check (kind in ('offer', 'request')),
    title text not null check (char_length(title) between 3 and 120),
    description text not null default '' check (char_length(description) <= 1500),
    skills text[] not null default '{}',
    budget text not null default '' check (char_length(budget) <= 80),
    status text not null default 'open' check (status in ('open', 'closed')),
    created_at timestamptz not null default now()
);

create index if not exists gig_listings_status_created_idx on public.gig_listings (status, created_at desc);

alter table public.gig_listings enable row level security;
grant select, insert, update, delete on public.gig_listings to authenticated;

drop policy if exists "Members and approved companies read gigs" on public.gig_listings;
create policy "Members and approved companies read gigs"
on public.gig_listings for select
to authenticated
using (
    created_by = (select auth.uid())
    or private.is_admin()
    or private.is_approved_member((select auth.uid()))
    or (status = 'open' and kind = 'offer' and private.is_approved_company((select auth.uid())))
);

drop policy if exists "Members post gigs" on public.gig_listings;
create policy "Members post gigs"
on public.gig_listings for insert
to authenticated
with check (created_by = (select auth.uid()) and private.is_approved_member((select auth.uid())));

drop policy if exists "Owners and admins edit gigs" on public.gig_listings;
create policy "Owners and admins edit gigs"
on public.gig_listings for update
to authenticated
using (created_by = (select auth.uid()) or private.is_admin())
with check (created_by = (select auth.uid()) or private.is_admin());

drop policy if exists "Owners and admins remove gigs" on public.gig_listings;
create policy "Owners and admins remove gigs"
on public.gig_listings for delete
to authenticated
using (created_by = (select auth.uid()) or private.is_admin());

-- ---------------------------------------------------------------------
-- Skill-share teams (pair up for a gig and split the fee)
-- ---------------------------------------------------------------------
create table if not exists public.skill_teams (
    id uuid primary key default gen_random_uuid(),
    created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
    title text not null check (char_length(title) between 3 and 120),
    description text not null default '' check (char_length(description) <= 1000),
    needed_skills text[] not null default '{}',
    fee text not null default '' check (char_length(fee) <= 80),
    status text not null default 'open' check (status in ('open', 'full', 'closed')),
    created_at timestamptz not null default now()
);

create table if not exists public.skill_team_members (
    team_id uuid not null references public.skill_teams (id) on delete cascade,
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    role text not null default '' check (char_length(role) <= 80),
    share_percent integer not null default 0 check (share_percent between 0 and 100),
    status text not null default 'requested' check (status in ('requested', 'accepted', 'declined')),
    created_at timestamptz not null default now(),
    primary key (team_id, user_id)
);

create or replace function private.owns_team(team uuid, user_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
    select exists (select 1 from public.skill_teams where id = team and created_by = user_id);
$$;

-- Accepted shares in one team may not add up to more than 100%.
create or replace function private.check_team_shares()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if (select coalesce(sum(share_percent), 0) from public.skill_team_members
        where team_id = new.team_id and status = 'accepted') > 100 then
        raise exception 'Fee shares in this team add up to more than 100%%.';
    end if;
    return new;
end;
$$;

drop trigger if exists check_team_shares on public.skill_team_members;
create constraint trigger check_team_shares
after insert or update on public.skill_team_members
deferrable initially deferred
for each row execute function private.check_team_shares();

alter table public.skill_teams enable row level security;
grant select, insert, update, delete on public.skill_teams to authenticated;

drop policy if exists "Members read skill teams" on public.skill_teams;
create policy "Members read skill teams"
on public.skill_teams for select
to authenticated
using (private.is_admin() or private.is_approved_member((select auth.uid())));

drop policy if exists "Members start skill teams" on public.skill_teams;
create policy "Members start skill teams"
on public.skill_teams for insert
to authenticated
with check (created_by = (select auth.uid()) and private.is_approved_member((select auth.uid())));

drop policy if exists "Team owners and admins edit teams" on public.skill_teams;
create policy "Team owners and admins edit teams"
on public.skill_teams for update
to authenticated
using (created_by = (select auth.uid()) or private.is_admin())
with check (created_by = (select auth.uid()) or private.is_admin());

drop policy if exists "Team owners and admins remove teams" on public.skill_teams;
create policy "Team owners and admins remove teams"
on public.skill_teams for delete
to authenticated
using (created_by = (select auth.uid()) or private.is_admin());

alter table public.skill_team_members enable row level security;
grant select, insert, update, delete on public.skill_team_members to authenticated;

drop policy if exists "Members read team members" on public.skill_team_members;
create policy "Members read team members"
on public.skill_team_members for select
to authenticated
using (private.is_admin() or private.is_approved_member((select auth.uid())));

-- Members ask to join (status requested); the team owner adds herself as accepted.
drop policy if exists "Members request to join teams" on public.skill_team_members;
create policy "Members request to join teams"
on public.skill_team_members for insert
to authenticated
with check (
    user_id = (select auth.uid())
    and private.is_approved_member((select auth.uid()))
    and (status = 'requested' or private.owns_team(team_id, (select auth.uid())))
);

drop policy if exists "Team owners answer requests and set shares" on public.skill_team_members;
create policy "Team owners answer requests and set shares"
on public.skill_team_members for update
to authenticated
using (private.owns_team(team_id, (select auth.uid())) or private.is_admin())
with check (private.owns_team(team_id, (select auth.uid())) or private.is_admin());

drop policy if exists "Members leave and owners remove members" on public.skill_team_members;
create policy "Members leave and owners remove members"
on public.skill_team_members for delete
to authenticated
using (
    user_id = (select auth.uid())
    or private.owns_team(team_id, (select auth.uid()))
    or private.is_admin()
);

-- Let policies call the helpers.
grant usage on schema private to authenticated;
grant execute on function
    private.is_admin(),
    private.is_approved_member(uuid),
    private.is_approved_company(uuid),
    private.can_message(uuid, uuid),
    private.owns_team(uuid, uuid)
to authenticated;
