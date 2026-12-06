begin;

create table public.comparison_runs (
  id uuid primary key,
  created_at timestamptz not null,
  prompt_source text not null check (prompt_source in ('prepared', 'custom')),
  prompt_id text,
  prompt text not null,
  model text not null,
  status text not null check (status in ('completed', 'inconclusive')),
  recommendation jsonb not null,
  recommended_attempt jsonb not null,
  baseline_attempt jsonb not null,
  recommended_verdict text not null default 'pending' check (recommended_verdict in ('pending', 'pass', 'fail')),
  baseline_verdict text not null default 'pending' check (baseline_verdict in ('pending', 'pass', 'fail')),
  check ((prompt_source = 'prepared') = (prompt_id is not null))
);

alter table public.comparison_runs enable row level security;
revoke all on table public.comparison_runs from public, anon, authenticated, service_role;
grant insert on table public.comparison_runs to service_role;
grant select (id), update (recommended_verdict, baseline_verdict) on table public.comparison_runs to service_role;

commit;
