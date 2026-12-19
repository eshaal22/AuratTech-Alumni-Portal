create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.profiles (
    id uuid primary key references auth.users (id) on delete cascade,
    full_name text not null default '',
    university text,
    education text,
    city text,
    cluster text,
    fellowship_year text,
    fellowship_track text,
    skills text[] not null default '{}',
    current_role text,
    work_mode text,
    bio text,
    linkedin_url text,
    github_url text,
    open_to text[] not null default '{}',
    profile_completed boolean not null default false,
    approval_status text not null default 'pending'
        check (approval_status in ('pending', 'approved', 'rejected')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.profile_private (
    id uuid primary key references auth.users (id) on delete cascade,
    email text not null unique,
    participant_id text not null unique,
    photo_path text,
    resume_path text,
    updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
grant select, insert, update on public.profiles to authenticated;
alter table public.profile_private enable row level security;
grant select, insert, update on public.profile_private to authenticated;

drop policy if exists "Users read own or approved profiles" on public.profiles;
create policy "Users read own or approved profiles"
on public.profiles for select
to authenticated
using (
    id = (select auth.uid())
    or (approval_status = 'approved' and profile_completed)
    or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);

drop policy if exists "Users create own pending profile" on public.profiles;
create policy "Users create own pending profile"
on public.profiles for insert
to authenticated
with check (id = (select auth.uid()) and approval_status = 'pending');

drop policy if exists "Users update own profile or admins update any" on public.profiles;
create policy "Users update own profile or admins update any"
on public.profiles for update
to authenticated
using (
    id = (select auth.uid())
    or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
)
with check (
    id = (select auth.uid())
    or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);

drop policy if exists "Users read own private profile or admins read all" on public.profile_private;
create policy "Users read own private profile or admins read all"
on public.profile_private for select
to authenticated
using (
    id = (select auth.uid())
    or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);

drop policy if exists "Users create own private profile" on public.profile_private;
create policy "Users create own private profile"
on public.profile_private for insert
to authenticated
with check (id = (select auth.uid()));

drop policy if exists "Users update own private profile or admins update any" on public.profile_private;
create policy "Users update own private profile or admins update any"
on public.profile_private for update
to authenticated
using (
    id = (select auth.uid())
    or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
)
with check (
    id = (select auth.uid())
    or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);

create or replace function private.protect_profile_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
        if tg_op = 'UPDATE' then
            if new.approval_status is distinct from old.approval_status then
                raise exception 'Only an Organization Admin can change approval status';
            end if;
        else
            new.approval_status := 'pending';
        end if;
    end if;
    new.updated_at := now();
    return new;
end;
$$;

revoke all on function private.protect_profile_fields() from public, anon, authenticated;
drop trigger if exists protect_profile_fields on public.profiles;
create trigger protect_profile_fields
before insert or update on public.profiles
for each row execute function private.protect_profile_fields();

create or replace function private.protect_private_profile_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if tg_op = 'INSERT'
        and (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
        new.email := (select auth.jwt() ->> 'email');
    end if;
    if tg_op = 'UPDATE'
        and (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin'
        and (new.email is distinct from old.email or new.participant_id is distinct from old.participant_id) then
        raise exception 'Email and participant ID are managed by account registration';
    end if;
    new.updated_at := now();
    return new;
end;
$$;

revoke all on function private.protect_private_profile_fields() from public, anon, authenticated;
drop trigger if exists protect_private_profile_fields on public.profile_private;
create trigger protect_private_profile_fields
before insert or update on public.profile_private
for each row execute function private.protect_private_profile_fields();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resumes', 'resumes', false, 5242880, array['application/pdf'])
on conflict (id) do update
set public = false, file_size_limit = 5242880, allowed_mime_types = array['application/pdf'];

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Users upload resumes to their folder" on storage.objects;
create policy "Users upload resumes to their folder"
on storage.objects for insert to authenticated
with check (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
);

drop policy if exists "Users read own resumes and admins read all" on storage.objects;
create policy "Users read own resumes and admins read all"
on storage.objects for select to authenticated
using (
    bucket_id = 'resumes'
    and (
        (storage.foldername(name))[1] = (select auth.uid()::text)
        or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    )
);

drop policy if exists "Users replace resumes in their folder" on storage.objects;
create policy "Users replace resumes in their folder"
on storage.objects for update to authenticated
using (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
)
with check (
    bucket_id = 'resumes'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
);

drop policy if exists "Users upload avatars to their folder" on storage.objects;
create policy "Users upload avatars to their folder"
on storage.objects for insert to authenticated
with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
);

drop policy if exists "Users read own avatars" on storage.objects;
create policy "Users read own avatars"
on storage.objects for select to authenticated
using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
);

drop policy if exists "Users replace avatars in their folder" on storage.objects;
create policy "Users replace avatars in their folder"
on storage.objects for update to authenticated
using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
)
with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
);

create table if not exists public.portal_content (
    id uuid primary key default gen_random_uuid(),
    type text not null check (type in (
        'announcement', 'opportunity', 'event', 'community_post', 'project',
        'feature_suggestion', 'discussion_thread', 'discussion_reply', 'safety_review'
    )),
    created_by uuid not null references auth.users (id) on delete cascade,
    title text not null,
    body text not null default '',
    status text not null default 'published'
        check (status in ('published', 'pending', 'approved', 'rejected')),
    metadata jsonb not null default '{}'::jsonb
        check (jsonb_typeof(metadata) = 'object'),
    created_at timestamptz not null default now()
);

create index if not exists portal_content_type_status_created_idx
    on public.portal_content (type, status, created_at desc);
create index if not exists portal_content_created_by_idx
    on public.portal_content (created_by, created_at desc);

alter table public.portal_content enable row level security;
grant select, insert, update, delete on public.portal_content to authenticated;

drop policy if exists "Approved members read published portal content" on public.portal_content;
create policy "Approved members read published portal content"
on public.portal_content for select
to authenticated
using (
    created_by = (select auth.uid())
    or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or (
        status in ('published', 'approved')
        and exists (
            select 1
            from public.profiles
            where id = (select auth.uid())
              and approval_status = 'approved'
              and profile_completed
        )
    )
);

drop policy if exists "Approved members submit portal content" on public.portal_content;
create policy "Approved members submit portal content"
on public.portal_content for insert
to authenticated
with check (
    created_by = (select auth.uid())
    and exists (
        select 1
        from public.profiles
        where id = (select auth.uid())
          and approval_status = 'approved'
          and profile_completed
    )
    and (
        (type = 'project' and status = 'pending')
        or (
            type in (
                'community_post', 'feature_suggestion', 'discussion_thread',
                'discussion_reply', 'safety_review'
            )
            and status = 'published'
        )
    )
);

drop policy if exists "Admins manage portal content" on public.portal_content;
create policy "Admins manage portal content"
on public.portal_content for all
to authenticated
using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Owners may edit their own projects. Edits to pending/rejected projects go
-- (back) to 'pending'; edits to an already-approved project may stay 'approved'.
drop policy if exists "Project owners update pending projects" on public.portal_content;
drop policy if exists "Project owners update their projects" on public.portal_content;
create policy "Project owners update their projects"
on public.portal_content for update
to authenticated
using (
    created_by = (select auth.uid())
    and type = 'project'
)
with check (
    created_by = (select auth.uid())
    and type = 'project'
    and status in ('pending', 'approved')
);

-- Authors may update their own published discussion threads, e.g. to mark a
-- Peer Q&A question as solved (metadata.solved).
drop policy if exists "Thread owners update their threads" on public.portal_content;
create policy "Thread owners update their threads"
on public.portal_content for update
to authenticated
using (
    created_by = (select auth.uid())
    and type = 'discussion_thread'
)
with check (
    created_by = (select auth.uid())
    and type = 'discussion_thread'
    and status = 'published'
);

-- RLS cannot compare old and new rows, so this trigger makes sure only an
-- admin can move a project INTO 'approved'. Owners can keep an approved
-- project approved, but can never self-approve a pending or rejected one.
-- It also stops non-admins from changing a row's type or owner on update
-- (owner update policies are permissive and would otherwise combine).
create or replace function public.guard_project_self_approval()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if (select auth.role()) = 'authenticated'
        and coalesce((select auth.jwt() -> 'app_metadata' ->> 'role'), '') <> 'admin'
        and (new.type is distinct from old.type or new.created_by is distinct from old.created_by)
    then
        raise exception 'Only an admin can change the type or owner of portal content.'
            using errcode = '42501';
    end if;

    if new.type = 'project'
        and new.status = 'approved'
        and old.status is distinct from 'approved'
        and (select auth.role()) = 'authenticated'
        and coalesce((select auth.jwt() -> 'app_metadata' ->> 'role'), '') <> 'admin'
    then
        raise exception 'Only an admin can approve a project.'
            using errcode = '42501';
    end if;
    return new;
end;
$$;

drop trigger if exists portal_content_guard_project_approval on public.portal_content;
create trigger portal_content_guard_project_approval
before update on public.portal_content
for each row
execute function public.guard_project_self_approval();

create table if not exists public.event_rsvps (
    event_id uuid not null references public.portal_content (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (event_id, user_id)
);
create index if not exists event_rsvps_user_idx on public.event_rsvps (user_id);
alter table public.event_rsvps enable row level security;
grant select, insert, delete on public.event_rsvps to authenticated;

drop policy if exists "Approved members read event RSVPs" on public.event_rsvps;
create policy "Approved members read event RSVPs"
on public.event_rsvps for select
to authenticated
using (
    exists (
        select 1 from public.profiles
        where id = (select auth.uid())
          and approval_status = 'approved'
          and profile_completed
    )
    or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);
drop policy if exists "Members manage their own event RSVPs" on public.event_rsvps;
create policy "Members manage their own event RSVPs"
on public.event_rsvps for insert
to authenticated
with check (
    user_id = (select auth.uid())
    and exists (
        select 1 from public.profiles
        where id = (select auth.uid())
          and approval_status = 'approved'
          and profile_completed
    )
    and exists (
        select 1 from public.portal_content
        where id = event_id and type = 'event' and status = 'published'
    )
);
drop policy if exists "Members remove their own event RSVPs" on public.event_rsvps;
create policy "Members remove their own event RSVPs"
on public.event_rsvps for delete
to authenticated
using (user_id = (select auth.uid()));

create table if not exists public.saved_opportunities (
    opportunity_id uuid not null references public.portal_content (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (opportunity_id, user_id)
);
create index if not exists saved_opportunities_user_idx on public.saved_opportunities (user_id);
alter table public.saved_opportunities enable row level security;
grant select, insert, delete on public.saved_opportunities to authenticated;

drop policy if exists "Members manage their saved opportunities" on public.saved_opportunities;
create policy "Members manage their saved opportunities"
on public.saved_opportunities for all
to authenticated
using (user_id = (select auth.uid()))
with check (
    user_id = (select auth.uid())
    and exists (
        select 1 from public.portal_content
        where id = opportunity_id and type = 'opportunity' and status = 'published'
    )
);

create table if not exists public.portal_reactions (
    content_id uuid not null references public.portal_content (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (content_id, user_id)
);
create index if not exists portal_reactions_user_idx on public.portal_reactions (user_id);
alter table public.portal_reactions enable row level security;
grant select, insert, delete on public.portal_reactions to authenticated;

drop policy if exists "Approved members read portal reactions" on public.portal_reactions;
create policy "Approved members read portal reactions"
on public.portal_reactions for select
to authenticated
using (
    exists (
        select 1 from public.profiles
        where id = (select auth.uid())
          and approval_status = 'approved'
          and profile_completed
    )
);
drop policy if exists "Members manage their own portal reactions" on public.portal_reactions;
create policy "Members manage their own portal reactions"
on public.portal_reactions for insert
to authenticated
with check (
    user_id = (select auth.uid())
    and exists (
        select 1 from public.portal_content
        where id = content_id
          and type in ('feature_suggestion', 'discussion_thread')
          and status = 'published'
    )
);
drop policy if exists "Members remove their own portal reactions" on public.portal_reactions;
create policy "Members remove their own portal reactions"
on public.portal_reactions for delete
to authenticated
using (user_id = (select auth.uid()));

create table if not exists public.study_circle_memberships (
    circle_id text not null check (circle_id in ('circle-data', 'circle-ai', 'circle-careers')),
    user_id uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (circle_id, user_id)
);

create table if not exists public.content_reports (
    id uuid primary key default gen_random_uuid(),
    content_id uuid not null references public.portal_content (id) on delete cascade,
    reporter_id uuid not null references auth.users (id) on delete cascade,
    reason text not null check (char_length(reason) between 3 and 500),
    details text not null default '',
    status text not null default 'pending'
        check (status in ('pending', 'reviewed', 'dismissed')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (content_id, reporter_id)
);

-- Backward-compatible migration for databases that predate content_id.
do $$
begin
    if not exists (
        select 1
        from information_schema.columns
        where table_schema = 'public'
          and table_name = 'content_reports'
          and column_name = 'content_id'
    ) then
        alter table public.content_reports
            add column content_id uuid references public.portal_content (id) on delete cascade;

        if exists (
            select 1
            from information_schema.columns
            where table_schema = 'public'
              and table_name = 'content_reports'
              and column_name = 'post_id'
        ) then
            execute 'update public.content_reports set content_id = post_id where content_id is null';
        end if;
    end if;
end;
$$;

create index if not exists content_reports_status_created_idx
    on public.content_reports (status, created_at desc);
alter table public.content_reports enable row level security;
grant usage on schema public to authenticated;
grant select, insert, update on public.content_reports to authenticated;

drop policy if exists "Members read their own content reports" on public.content_reports;
create policy "Members read their own content reports"
on public.content_reports for select
to authenticated
using (
    reporter_id = (select auth.uid())
    or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);

drop policy if exists "Approved members report portal content" on public.content_reports;
create policy "Approved members report portal content"
on public.content_reports for insert
to authenticated
with check (
    reporter_id = (select auth.uid())
    and exists (
        select 1 from public.profiles
        where id = (select auth.uid())
          and approval_status = 'approved'
          and profile_completed
    )
);

drop policy if exists "Admins manage content reports" on public.content_reports;
create policy "Admins manage content reports"
on public.content_reports for update
to authenticated
using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
create index if not exists study_circle_memberships_user_idx
    on public.study_circle_memberships (user_id);
alter table public.study_circle_memberships enable row level security;
grant select, insert, delete on public.study_circle_memberships to authenticated;

drop policy if exists "Members manage their study circle memberships" on public.study_circle_memberships;
create policy "Members manage their study circle memberships"
on public.study_circle_memberships for all
to authenticated
using (user_id = (select auth.uid()))
with check (
    user_id = (select auth.uid())
    and exists (
        select 1 from public.profiles
        where id = (select auth.uid())
          and approval_status = 'approved'
          and profile_completed
    )
);
