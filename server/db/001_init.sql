create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null unique,
  password_hash text not null,
  district text not null,
  created_at timestamptz not null default now()
);

create table if not exists runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  status text not null check (status in ('needs_clarification','understood','planned','running','awaiting_approval','completed','cancelled','failed')),
  input_text text not null default '',
  had_image boolean not null default false,
  understood jsonb not null,
  report jsonb,
  replan_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists runs_user_created_idx on runs (user_id, created_at desc);

create table if not exists run_steps (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references runs(id) on delete cascade,
  idx int not null,
  tool text not null,
  reason text not null default '',
  risk text not null check (risk in ('low','high')),
  status text not null default 'pending' check (status in ('pending','running','done','failed','awaiting_approval','rejected','skipped')),
  input jsonb,
  output jsonb,
  error text,
  attempts int not null default 0,
  duration_ms int,
  approved_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz
);
create index if not exists run_steps_run_idx on run_steps (run_id, idx);

create table if not exists trace_events (
  id bigint generated always as identity primary key,
  run_id uuid not null references runs(id) on delete cascade,
  type text not null check (type in ('understand','plan','tool_call','observation','retry','replan','approval','error','report')),
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists trace_events_run_idx on trace_events (run_id, id);

create table if not exists diseases (
  id int generated always as identity primary key,
  crop text not null,
  disease text not null,
  symptoms text not null,
  chemical text not null,
  dose_per_acre numeric not null,
  unit text not null check (unit in ('g','ml')),
  price_per_unit numeric not null,
  organic_alternative text not null,
  source text not null,
  unique (crop, disease)
);

create table if not exists districts (
  name text primary key,
  state text not null,
  lat double precision not null,
  lon double precision not null
);

create table if not exists escalations (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references runs(id) on delete cascade,
  step_id uuid not null unique references run_steps(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  summary text not null,
  farmer_phone text not null,
  status text not null default 'sent',
  created_at timestamptz not null default now()
);
create index if not exists escalations_user_idx on escalations (user_id);
create index if not exists escalations_run_idx on escalations (run_id);

-- The server connects with a privileged connection. RLS with no policies blocks the public Supabase API.
alter table users enable row level security;
alter table runs enable row level security;
alter table run_steps enable row level security;
alter table trace_events enable row level security;
alter table diseases enable row level security;
alter table districts enable row level security;
alter table escalations enable row level security;
