-- KPI Pulse — Skema Supabase (Postgres)
-- Jalankan di Supabase SQL Editor (atau via migrasi) pada project yang terhubung ke Vercel.
--
-- Desain: setiap entitas = satu tabel, satu baris per objek. Kolom-kolom "mirror"
-- (nullable) disediakan agar data bisa di-query/di-laporkan langsung dari SQL,
-- sedangkan kolom `data jsonb` menyimpan objek domain lengkap (sumber rekonstruksi
-- di aplikasi) sehingga tidak ada risiko kehilangan field saat (de)serialisasi.
--
-- Catatan: sengaja TANPA foreign key constraint. Aplikasi menjaga integritas di
-- memori dan menulis-ulang (write-through) seluruh snapshot per perubahan; FK yang
-- ketat akan menyulitkan operasi tulis-massal. Integritas tetap terjaga lewat aplikasi.

create table if not exists users (
  id text primary key,
  username text,
  role text,
  is_active boolean,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists users_username_idx on users (username);
create index if not exists users_role_idx on users (role);

create table if not exists divisions (
  id text primary key,
  name text,
  code text,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists employees (
  id text primary key,
  name text,
  division_id text,
  status text,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists employees_division_idx on employees (division_id);

create table if not exists assessments (
  id text primary key,
  employee_id text,
  division_id text,
  quarter text,
  year int,
  total_score numeric,
  rating_category text,
  status text,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists assessments_employee_idx on assessments (employee_id);
create index if not exists assessments_period_idx on assessments (year, quarter);

create table if not exists work_logs (
  id text primary key,
  assessment_id text,
  employee_id text,
  division_id text,
  quarter text,
  year int,
  verification_status text,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists work_logs_assessment_idx on work_logs (assessment_id);
create index if not exists work_logs_employee_idx on work_logs (employee_id);

create table if not exists placement_deals (
  id text primary key,
  employee_id text,
  division_id text,
  quarter text,
  year int,
  deal_type text,
  status text,
  actual_brokerage_income numeric,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists placement_deals_employee_idx on placement_deals (employee_id);
create index if not exists placement_deals_period_idx on placement_deals (year, quarter);

create table if not exists prior_year_renewals (
  id text primary key,
  division_id text,
  quarter text,
  year int,
  claimed_by_employee_id text,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists prior_year_renewals_period_idx on prior_year_renewals (year, quarter);

create table if not exists prior_year_renewal_overrides (
  key text primary key,
  value int not null,
  updated_at timestamptz not null default now()
);
