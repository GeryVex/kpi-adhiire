import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  DivisionTemplate,
  EmployeeRecord,
  PlacementDealItem,
  PriorYearRenewalItem,
  QuarterlyAssessment,
  WorkLogItem,
} from '../src/types/kpi.ts';
import type { ServerStateSnapshot, StoredUserRecord } from './authStore.ts';

/**
 * Supabase persistence backend for the KPI server state.
 *
 * Design: one table per entity, one row per object. Typed "mirror" columns make
 * the data queryable from SQL, while a `data jsonb` column stores the full domain
 * object and is the source of truth when rebuilding the in-memory snapshot. This
 * avoids any lossy field-by-field mapping between camelCase domain objects and
 * snake_case columns, and keeps reconstruction exact.
 */

function readEnv(...names: string[]): string {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return '';
}

function getSupabaseUrl(): string {
  return readEnv('SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'VITE_SUPABASE_URL').replace(
    /\/+$/,
    ''
  );
}

function getServiceKey(): string {
  // Prefer the service role key (server-side, bypasses RLS). Fall back to other
  // common names the Vercel/Supabase integration may inject.
  return readEnv(
    'SUPABASE_SERVICE_ROLE_KEY',
    'SUPABASE_SERVICE_KEY',
    'SUPABASE_SECRET_KEY'
  );
}

export function isSupabaseConfigured(): boolean {
  return Boolean(getSupabaseUrl() && getServiceKey());
}

let cachedClient: SupabaseClient | null = null;

function getClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (cachedClient) return cachedClient;
  cachedClient = createClient(getSupabaseUrl(), getServiceKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedClient;
}

// --- Pure mapping helpers (no network; unit-tested) ---------------------------

export interface EntityRow {
  id: string;
  data: unknown;
  [column: string]: unknown;
}

export interface OverrideRow {
  key: string;
  value: number;
  [column: string]: unknown;
}

export interface TableRows {
  users: EntityRow[];
  divisions: EntityRow[];
  employees: EntityRow[];
  assessments: EntityRow[];
  work_logs: EntityRow[];
  placement_deals: EntityRow[];
  prior_year_renewals: EntityRow[];
  prior_year_renewal_overrides: OverrideRow[];
}

/** Build the table rows (typed mirror columns + full `data`) for a snapshot. */
export function snapshotToTableRows(snapshot: ServerStateSnapshot): TableRows {
  return {
    users: snapshot.users.map((u) => ({
      id: u.id,
      username: u.username,
      role: u.role,
      is_active: u.isActive,
      data: u,
    })),
    divisions: snapshot.divisions.map((d) => ({
      id: d.id,
      name: d.name,
      code: d.code,
      data: d,
    })),
    employees: snapshot.employees.map((e) => ({
      id: e.id,
      name: e.name,
      division_id: e.divisionId,
      status: e.status,
      data: e,
    })),
    assessments: snapshot.assessments.map((a) => ({
      id: a.id,
      employee_id: a.employeeId,
      division_id: a.divisionId,
      quarter: a.quarter,
      year: a.year,
      total_score: a.totalScore,
      rating_category: a.ratingCategory,
      status: a.status,
      data: a,
    })),
    work_logs: snapshot.workLogs.map((w) => ({
      id: w.id,
      assessment_id: w.assessmentId,
      employee_id: w.employeeId,
      division_id: w.divisionId,
      quarter: w.quarter,
      year: w.year,
      verification_status: w.verificationStatus ?? null,
      data: w,
    })),
    placement_deals: snapshot.placementDeals.map((p) => ({
      id: p.id,
      employee_id: p.employeeId,
      division_id: p.divisionId,
      quarter: p.quarter,
      year: p.year,
      deal_type: p.dealType,
      status: p.status,
      actual_brokerage_income: p.actualBrokerageIncome,
      data: p,
    })),
    prior_year_renewals: snapshot.priorYearRenewals.map((r) => ({
      id: r.id,
      division_id: r.divisionId,
      quarter: r.quarter ?? null,
      year: r.year,
      claimed_by_employee_id: r.claimedByEmployeeId ?? null,
      data: r,
    })),
    prior_year_renewal_overrides: Object.entries(snapshot.priorYearRenewalOverrides).map(
      ([key, value]) => ({ key, value })
    ),
  };
}

/** Rebuild a snapshot from the `data` payloads loaded out of each table. */
export function tableDataToSnapshot(input: {
  users: StoredUserRecord[];
  divisions: DivisionTemplate[];
  employees: EmployeeRecord[];
  assessments: QuarterlyAssessment[];
  workLogs: WorkLogItem[];
  placementDeals: PlacementDealItem[];
  priorYearRenewals: PriorYearRenewalItem[];
  overrides: OverrideRow[];
}): ServerStateSnapshot {
  const priorYearRenewalOverrides: Record<string, number> = {};
  for (const row of input.overrides) {
    priorYearRenewalOverrides[row.key] = row.value;
  }
  return {
    users: input.users,
    divisions: input.divisions,
    employees: input.employees,
    assessments: input.assessments,
    workLogs: input.workLogs,
    placementDeals: input.placementDeals,
    priorYearRenewals: input.priorYearRenewals,
    priorYearRenewalOverrides,
  };
}

// --- Write-through: replace a table's contents with the given rows ------------

async function replaceTable(
  client: SupabaseClient,
  table: string,
  rows: Array<Record<string, unknown>>,
  keyColumn: string
): Promise<void> {
  const keepKeys = new Set(rows.map((r) => String(r[keyColumn])));
  // Upsert and the existing-keys select are independent (rows we keep are never
  // deletion candidates, whether or not the upsert has landed), so run them
  // concurrently to halve the round trips for this table.
  const [upsertRes, selectRes] = await Promise.all([
    rows.length > 0
      ? client.from(table).upsert(rows, { onConflict: keyColumn })
      : Promise.resolve(null),
    client.from(table).select(keyColumn),
  ]);
  if (upsertRes?.error) {
    throw new Error(`Supabase upsert ${table} failed: ${upsertRes.error.message}`);
  }
  if (selectRes.error) {
    throw new Error(`Supabase select ${table} failed: ${selectRes.error.message}`);
  }
  const toDelete = (selectRes.data ?? [])
    .map((row) => String((row as unknown as Record<string, unknown>)[keyColumn]))
    .filter((key) => !keepKeys.has(key));
  if (toDelete.length > 0) {
    const { error } = await client.from(table).delete().in(keyColumn, toDelete);
    if (error) throw new Error(`Supabase delete ${table} failed: ${error.message}`);
  }
}

export async function saveSnapshotToSupabase(snapshot: ServerStateSnapshot): Promise<void> {
  const client = getClient();
  if (!client) throw new Error('Supabase is not configured.');
  const rows = snapshotToTableRows(snapshot);
  // Each table is independent, so write them all in parallel instead of one
  // after another. This turns a chain of ~20+ sequential round trips into a few
  // concurrent ones, which is the main cause of the save lag the user noticed.
  await Promise.all([
    replaceTable(client, 'users', rows.users, 'id'),
    replaceTable(client, 'divisions', rows.divisions, 'id'),
    replaceTable(client, 'employees', rows.employees, 'id'),
    replaceTable(client, 'assessments', rows.assessments, 'id'),
    replaceTable(client, 'work_logs', rows.work_logs, 'id'),
    replaceTable(client, 'placement_deals', rows.placement_deals, 'id'),
    replaceTable(client, 'prior_year_renewals', rows.prior_year_renewals, 'id'),
    replaceTable(
      client,
      'prior_year_renewal_overrides',
      rows.prior_year_renewal_overrides,
      'key'
    ),
  ]);
}

async function loadTableData<T>(client: SupabaseClient, table: string): Promise<T[]> {
  const { data, error } = await client.from(table).select('data');
  if (error) throw new Error(`Supabase load ${table} failed: ${error.message}`);
  return (data ?? []).map((row) => (row as { data: T }).data);
}

/**
 * Loads the full snapshot from Supabase. Returns null ONLY when the backing store
 * is empty (no users and no divisions) so the caller can seed it. On a connection
 * or query failure it throws, so the caller can keep its current in-memory state
 * instead of overwriting real data with a seed.
 */
export async function loadSnapshotFromSupabase(): Promise<ServerStateSnapshot | null> {
  const client = getClient();
  if (!client) return null;

  const [
    users,
    divisions,
    employees,
    assessments,
    workLogs,
    placementDeals,
    priorYearRenewals,
    overrides,
  ] = await Promise.all([
    loadTableData<StoredUserRecord>(client, 'users'),
    loadTableData<DivisionTemplate>(client, 'divisions'),
    loadTableData<EmployeeRecord>(client, 'employees'),
    loadTableData<QuarterlyAssessment>(client, 'assessments'),
    loadTableData<WorkLogItem>(client, 'work_logs'),
    loadTableData<PlacementDealItem>(client, 'placement_deals'),
    loadTableData<PriorYearRenewalItem>(client, 'prior_year_renewals'),
    (async (): Promise<OverrideRow[]> => {
      const { data, error } = await client
        .from('prior_year_renewal_overrides')
        .select('key,value');
      if (error) throw new Error(`Supabase load overrides failed: ${error.message}`);
      return (data ?? []) as OverrideRow[];
    })(),
  ]);

  if (users.length === 0 && divisions.length === 0) {
    return null; // empty store — let the caller seed it
  }

  return tableDataToSnapshot({
    users,
    divisions,
    employees,
    assessments,
    workLogs,
    placementDeals,
    priorYearRenewals,
    overrides,
  });
}
