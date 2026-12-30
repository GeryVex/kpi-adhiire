import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildBlankAssessments,
  buildSeedAssessmentsAndLogs,
  buildSeedPriorYearRenewals,
  DEFAULT_YEAR,
  SEED_DIVISIONS,
  SEED_EMPLOYEES,
  SEED_PLACEMENT_TEMPLATES,
} from '../src/data/seedData.ts';
import type {
  AssessmentStatus,
  AttendancePolicyMode,
  DivisionSummary,
  DivisionTemplate,
  EmployeeRecord,
  PlacementCurrency,
  PlacementDealItem,
  PlacementDealStatus,
  PlacementDealType,
  PlacementLineOfBusiness,
  PlacementRenewalPoolQuarterStats,
  PortalRole,
  PriorYearRenewalItem,
  Quarter,
  QuarterlyAssessment,
  QuarterlyAttendanceRecord,
  UserAccountPublic,
  WorkLogItem,
  WorkLogVerificationStatus,
} from '../src/types/kpi.ts';
import { buildPlacementWorkbookBuffer } from './placementExcel.ts';
import {
  applyCompanyAchievementScore,
  buildDefaultAttendanceRecord,
  calculateQuarterlyAttendanceSummary,
  canUserAccessEmployee,
  canUserMutateWorkLog,
  computeDivisionSummaries,
  computeQuarterlyTrend,
  getIndicatorOwnerRole,
  getPriorYearBaselineKey,
  getVisibleDivisionsForUser,
  getVisibleEmployeesForUser,
  PLACEMENT_CURRENCIES,
  PLACEMENT_LINES_OF_BUSINESS,
  QUARTERS,
  recalculateAssessment,
  roundTo,
  sanitizeHttpsUrl,
  validateDivisionWeights,
} from '../src/utils/kpiEngine.ts';
import {
  isSupabaseConfigured,
  loadSnapshotFromSupabase,
  saveSnapshotToSupabase,
} from './supabaseBackend.ts';

export interface StoredUserRecord {
  id: string;
  username: string;
  displayName: string;
  role: PortalRole;
  assignedDivisionIds: string[];
  assignedEmployeeId: string | null;
  isActive: boolean;
  passwordHash: string | null;
  createdAtIso: string;
}

export interface ServerStateSnapshot {
  divisions: DivisionTemplate[];
  employees: EmployeeRecord[];
  assessments: QuarterlyAssessment[];
  workLogs: WorkLogItem[];
  placementDeals: PlacementDealItem[];
  priorYearRenewals: PriorYearRenewalItem[];
  priorYearRenewalOverrides: Record<string, number>;
  users: StoredUserRecord[];
}

export interface TokenPayload {
  uid: string;
  role: PortalRole;
  exp: number;
}

const IS_SERVERLESS_RUNTIME = Boolean(
  process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.AWS_LAMBDA_FUNCTION_NAME
);
// Local-dev disk cache only. In serverless (Vercel) persistence is Supabase-only;
// there is deliberately NO /tmp fallback (it is ephemeral and silently loses data).
const LOCAL_DATA_DIR = path.resolve(process.cwd(), '.data');

/**
 * Pluggable durable persistence (Supabase by default). Injectable for tests.
 * `load()` returns null when the store is empty (so the caller seeds it); it
 * throws on failure, so the caller keeps its current in-memory state rather than
 * overwriting real data with a seed.
 */
export interface PersistenceBackend {
  isConfigured(): boolean;
  load(): Promise<ServerStateSnapshot | null>;
  save(snapshot: ServerStateSnapshot): Promise<void>;
}

const supabasePersistence: PersistenceBackend = {
  isConfigured: isSupabaseConfigured,
  load: loadSnapshotFromSupabase,
  save: saveSnapshotToSupabase,
};

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32);

/**
 * Normalisasi tanggal Period of Insurance (POI). Menerima string tanggal ISO
 * (yyyy-mm-dd, atau timestamp penuh) dan mengembalikan bagian yyyy-mm-dd saja,
 * atau undefined bila kosong/tidak valid.
 */
function normalizePoiDate(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : undefined;
}

/**
 * Menormalkan kurs manual ke IDR untuk sebuah deal. IDR tidak pernah menyimpan kurs
 * (selalu 1 secara efektif) sehingga mengembalikan undefined. Untuk mata uang lain,
 * angka > 0 dibulatkan ke 2 desimal; nilai tak valid menghasilkan undefined agar sistem
 * jatuh ke kurs acuan default saat konversi.
 */
function normalizeIdrRate(
  currency: PlacementCurrency,
  value: unknown
): number | undefined {
  if (currency === 'IDR') return undefined;
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate <= 0) return undefined;
  return Math.round(rate * 100) / 100;
}

/**
 * Mengubah pool Renewal lama yang per-kuartal (satu akun terduplikasi di Q1–Q4)
 * menjadi pool TAHUNAN (satu baris per akun). Referensi priorYearRefId pada deal
 * dipetakan ulang ke id akun tahunan yang bertahan; klaim ganda lintas-kuartal
 * (bug lama) dilepas dari pool. Idempoten.
 */
function collapsePriorPoolToAnnual(
  prior: PriorYearRenewalItem[],
  deals: PlacementDealItem[]
): { prior: PriorYearRenewalItem[]; deals: PlacementDealItem[]; changed: boolean } {
  const placement = prior.filter((r) => r.divisionId === 'div_placement');
  const others = prior.filter((r) => r.divisionId !== 'div_placement');
  const byAccount = new Map<string, PriorYearRenewalItem>();
  const idRemap = new Map<string, string>();
  const annual: PriorYearRenewalItem[] = [];
  let changed = false;

  for (const item of placement) {
    const key = `${item.year}::${item.accountInsured.trim().toLowerCase()}`;
    const existing = byAccount.get(key);
    if (existing) {
      idRemap.set(item.id, existing.id);
      changed = true; // duplikat per-kuartal diciutkan
      continue;
    }
    const { quarter, ...rest } = item as PriorYearRenewalItem & { quarter?: Quarter };
    if (quarter !== undefined) changed = true; // field kuartal dilepas
    const annualItem: PriorYearRenewalItem = { ...rest };
    byAccount.set(key, annualItem);
    idRemap.set(item.id, annualItem.id);
    annual.push(annualItem);
  }

  if (!changed) {
    return { prior, deals, changed: false };
  }

  const claimedAnnual = new Set<string>();
  const nextDeals = deals.map((d) => {
    if (!d.priorYearRefId) return d;
    const mapped = idRemap.get(d.priorYearRefId);
    if (!mapped) return d;
    if (claimedAnnual.has(mapped)) {
      // Klaim ganda lintas-kuartal pada akun tahunan yang sama (bug lama) → lepaskan.
      return { ...d, priorYearRefId: undefined };
    }
    claimedAnnual.add(mapped);
    return d.priorYearRefId === mapped ? d : { ...d, priorYearRefId: mapped };
  });

  return { prior: [...annual, ...others], deals: nextDeals, changed: true };
}

function getSessionSecretKey(): Buffer {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  return EPHEMERAL_SESSION_SECRET;
}

export function normalizeUsername(raw: string): string {
  // Allows plain handles and email-style usernames (e.g. name@company.com).
  return raw.trim().toLowerCase().replace(/[^a-z0-9._@+-]/g, '');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  try {
    const expected = Buffer.from(hashHex, 'hex');
    const actual = crypto.scryptSync(password, salt, 64);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function verifyEnvMasterPassword(password: string): boolean {
  const configured = process.env.HR_MASTER_PASSWORD?.trim();
  if (!configured) return false;
  const digestA = crypto.createHash('sha256').update(password).digest();
  const digestB = crypto.createHash('sha256').update(configured).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function isEnvMasterOverrideActive(): boolean {
  return Boolean(process.env.HR_MASTER_PASSWORD?.trim());
}

export function signSessionToken(user: Pick<StoredUserRecord, 'id' | 'role'>): string {
  const payload: TokenPayload = {
    uid: user.id,
    role: user.role,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecretKey())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecretKey())
    .update(encoded)
    .digest('base64url');
  const bufActual = Buffer.from(sig, 'utf8');
  const bufExpected = Buffer.from(expectedSig, 'utf8');
  if (bufActual.length !== bufExpected.length) return null;
  if (!crypto.timingSafeEqual(bufActual, bufExpected)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as TokenPayload;
    if (!parsed.uid || !parsed.role || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function toPublicUser(user: StoredUserRecord): UserAccountPublic {
  const isMasterEnv =
    user.role === 'hr' && user.id === 'usr_hr_master' && isEnvMasterOverrideActive();
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    assignedDivisionIds: [...user.assignedDivisionIds],
    assignedEmployeeId: user.assignedEmployeeId,
    isActive: user.isActive,
    hasPassword: Boolean(user.passwordHash) || isMasterEnv,
    createdAtIso: user.createdAtIso,
  };
}

// Bootstrap login accounts for a brand-new, empty store only. Display names use
// generic role titles instead of real personal names (this repository is
// public). Real names live solely in the permanent database (Supabase) and are
// edited there via the HR Master "Accounts & Access" panel; on an existing
// store the persisted accounts are loaded from the database and these
// placeholders are ignored.
function buildInitialDirectoryUsers(): StoredUserRecord[] {
  const now = new Date().toISOString();
  const baseAccounts: StoredUserRecord[] = [
    {
      id: 'usr_hr_master',
      username: 'hr',
      displayName: 'HR Master',
      role: 'hr',
      assignedDivisionIds: [],
      assignedEmployeeId: null,
      isActive: true,
      passwordHash: null,
      createdAtIso: now,
    },
    {
      id: 'usr_direktur',
      username: 'direktur',
      displayName: 'Direktur Utama',
      role: 'director',
      assignedDivisionIds: [],
      assignedEmployeeId: null,
      isActive: true,
      passwordHash: null,
      createdAtIso: now,
    },
    {
      id: 'usr_mgr_erica',
      username: 'erica',
      displayName: 'CFO',
      role: 'manager',
      assignedDivisionIds: [
        'div_finance',
        'div_accounting',
        'div_hr_compliance',
        'div_general_affairs',
      ],
      assignedEmployeeId: null,
      isActive: true,
      passwordHash: null,
      createdAtIso: now,
    },
    {
      id: 'usr_mgr_syah',
      username: 'syah',
      displayName: 'Head of Placement',
      role: 'manager',
      assignedDivisionIds: ['div_placement', 'div_placement_admin'],
      assignedEmployeeId: null,
      isActive: true,
      passwordHash: null,
      createdAtIso: now,
    },
    {
      id: 'usr_mgr_juwita',
      username: 'juwita',
      displayName: 'Head of Claim',
      role: 'manager',
      assignedDivisionIds: ['div_claim'],
      assignedEmployeeId: null,
      isActive: true,
      passwordHash: null,
      createdAtIso: now,
    },
    {
      id: 'usr_mgr_elisha',
      username: 'elisha',
      displayName: 'Finance Division Head',
      role: 'manager',
      assignedDivisionIds: ['div_finance'],
      assignedEmployeeId: null,
      isActive: true,
      passwordHash: null,
      createdAtIso: now,
    },
    {
      id: 'usr_mgr_ade',
      username: 'ade',
      displayName: 'Accounting Division Head',
      role: 'manager',
      assignedDivisionIds: ['div_accounting'],
      assignedEmployeeId: null,
      isActive: true,
      passwordHash: null,
      createdAtIso: now,
    },
  ];

  const dualRoleEmployeeIds = new Set([
    'emp_syah_putra',
    'emp_juwita',
    'emp_elisha',
    'emp_ade',
  ]);

  const STAFF_USERNAMES: Record<string, string> = {
    emp_relic: 'relic',
    emp_hanzholah: 'hanzholah',
    emp_azmi_rizky: 'azmi.rizky',
    emp_audrey: 'audrey',
    emp_theresia: 'theresia',
    emp_meisya: 'meisya',
    emp_robby: 'robby',
    emp_felicia: 'felicia',
    emp_lidya: 'lidya',
    emp_andi: 'andi',
    emp_intan: 'intan',
    emp_muhammad_azmi: 'muhammad.azmi',
    emp_aan: 'aan',
    emp_widhia: 'widhia',
  };

  const employeeAccounts: StoredUserRecord[] = SEED_EMPLOYEES.filter(
    (emp) => !dualRoleEmployeeIds.has(emp.id)
  ).map((emp) => ({
    id: `usr_${emp.id}`,
    username:
      STAFF_USERNAMES[emp.id] ??
      emp.name.split(' ')[0].toLowerCase().replace(/[^a-z0-9]/g, ''),
    displayName: emp.name,
    role: 'employee',
    assignedDivisionIds: [],
    assignedEmployeeId: emp.id,
    isActive: true,
    passwordHash: null,
    createdAtIso: now,
  }));

  return [...baseAccounts, ...employeeAccounts];
}

export class KpiServerStore {
  private state: ServerStateSnapshot;
  private persistToDisk: boolean;
  private customDataDir: string | null;
  private persistence: PersistenceBackend;
  private remoteWriteQueue: Promise<void> = Promise.resolve();
  private activeRemoteSync: Promise<void> | null = null;
  private lastRemoteSyncMs = 0;

  constructor(
    options: {
      persistToDisk?: boolean;
      initialState?: ServerStateSnapshot;
      dataDir?: string;
      persistence?: PersistenceBackend;
    } = {}
  ) {
    this.persistToDisk = options.persistToDisk ?? true;
    this.customDataDir = options.dataDir ?? null;
    this.persistence = options.persistence ?? supabasePersistence;
    if (options.initialState) {
      this.state = options.initialState;
    } else {
      this.state = this.loadOrSeedState();
    }
  }

  private resolveStateDir(): string | null {
    // Disk is a local-dev cache only; serverless uses Supabase (no /tmp fallback).
    if (this.customDataDir) return this.customDataDir;
    return IS_SERVERLESS_RUNTIME ? null : LOCAL_DATA_DIR;
  }

  private resolveReadableStateFile(): string | null {
    const dir = this.resolveStateDir();
    if (!dir) return null;
    const file = path.join(dir, 'kpi-server-state.json');
    try {
      if (fs.existsSync(file)) return file;
    } catch {
      // Ignore inaccessible paths
    }
    return null;
  }

  private migrateParsedSnapshot(
    parsed: ServerStateSnapshot
  ): { snapshot: ServerStateSnapshot; mutated: boolean } | null {
    if (
      !parsed ||
      !Array.isArray(parsed.divisions) ||
      !Array.isArray(parsed.employees) ||
      !Array.isArray(parsed.assessments) ||
      !Array.isArray(parsed.users)
    ) {
      return null;
    }
    {
          const hasLegacyDivisions = parsed.divisions.some(
            (d) =>
              d.id === 'div_broking_placement' ||
              d.id === 'div_finance_accounting' ||
              d.id === 'div_it_operations'
          );
          const hasLegacyEmployees = parsed.employees.some(
            (e) => e.id === 'emp_raka' || e.id === 'emp_citra' || e.id === 'emp_hendra'
          );
          const placementAdminDiv = parsed.divisions.find(
            (d) => d.id === 'div_placement_admin'
          );
          const hasPlacementSupportSpecs = Boolean(
            placementAdminDiv?.indicators.find((i) => i.id === 'pa_2')
              ?.subIndicatorSpecs?.length
          );
          const HEAD_AND_SUPERVISOR_IDS = new Set([
            'emp_syah_putra',
            'emp_juwita',
            'emp_elisha',
            'emp_ade',
          ]);
          const hasHeadOrSupervisorInEmployees = parsed.employees.some((e) =>
            HEAD_AND_SUPERVISOR_IDS.has(e.id)
          );
          const hasHeadAssignedEmployee = parsed.users.some(
            (u) => u.assignedEmployeeId && HEAD_AND_SUPERVISOR_IDS.has(u.assignedEmployeeId)
          );
          const placementDiv = parsed.divisions.find((d) => d.id === 'div_placement');
          const hasPlacementSubSpecs =
            (placementDiv?.indicators.find((i) => i.id === 'plc_2')?.subIndicatorSpecs
              ?.length ?? 0) === 4;
          const hasPlacementDeals = Array.isArray(parsed.placementDeals);

          if (!hasLegacyDivisions && !hasLegacyEmployees && hasPlacementSupportSpecs) {
            let nextSnapshot: ServerStateSnapshot = {
              ...parsed,
              placementDeals: hasPlacementDeals ? parsed.placementDeals : [],
              priorYearRenewals: Array.isArray(parsed.priorYearRenewals)
                ? parsed.priorYearRenewals
                : [],
              priorYearRenewalOverrides:
                parsed.priorYearRenewalOverrides &&
                typeof parsed.priorYearRenewalOverrides === 'object'
                  ? parsed.priorYearRenewalOverrides
                  : {},
            };
            let mutated = false;

            if (hasHeadOrSupervisorInEmployees || hasHeadAssignedEmployee) {
              nextSnapshot = {
                ...nextSnapshot,
                employees: nextSnapshot.employees.filter(
                  (e) => !HEAD_AND_SUPERVISOR_IDS.has(e.id)
                ),
                assessments: nextSnapshot.assessments.filter(
                  (a) => !HEAD_AND_SUPERVISOR_IDS.has(a.employeeId)
                ),
                workLogs: (nextSnapshot.workLogs ?? []).filter(
                  (l) => !HEAD_AND_SUPERVISOR_IDS.has(l.employeeId)
                ),
                placementDeals: (nextSnapshot.placementDeals ?? []).filter(
                  (d) => !HEAD_AND_SUPERVISOR_IDS.has(d.employeeId)
                ),
                priorYearRenewals: (nextSnapshot.priorYearRenewals ?? []).filter(
                  (r) =>
                    !HEAD_AND_SUPERVISOR_IDS.has(
                      (r as { employeeId?: string }).employeeId ?? ''
                    )
                ),
                users: nextSnapshot.users.map((u) =>
                  u.assignedEmployeeId && HEAD_AND_SUPERVISOR_IDS.has(u.assignedEmployeeId)
                    ? { ...u, assignedEmployeeId: null }
                    : u
                ),
              };
              mutated = true;
            }

            const dealsNeedFourFields = nextSnapshot.placementDeals.some(
              (d) =>
                !d.lineOfBusiness ||
                !d.currency ||
                d.reinsurancePanel === undefined ||
                d.brokerReinsurance === undefined
            );
            const hasLegacyPerEmployeePriorPool =
              nextSnapshot.priorYearRenewals.some(
                (r) =>
                  Boolean((r as { employeeId?: string }).employeeId) ||
                  r.id.startsWith('pyren_emp_')
              ) ||
              Object.keys(nextSnapshot.priorYearRenewalOverrides ?? {}).some((k) =>
                k.startsWith('emp_')
              );
            const needsPriorYearSeed =
              !Array.isArray(parsed.priorYearRenewals) ||
              nextSnapshot.priorYearRenewals.length === 0 ||
              hasLegacyPerEmployeePriorPool;

            if (
              !hasPlacementSubSpecs ||
              !hasPlacementDeals ||
              nextSnapshot.placementDeals.length === 0 ||
              dealsNeedFourFields ||
              needsPriorYearSeed
            ) {
              const seedPlcDiv = SEED_DIVISIONS.find((d) => d.id === 'div_placement')!;
              const seedPlc2 = seedPlcDiv.indicators.find((i) => i.id === 'plc_2')!;
              const {
                placementDeals: seededDeals,
                priorYearRenewals: seededPriorRenewals,
              } = buildSeedAssessmentsAndLogs();
              const validEmpIds = new Set(nextSnapshot.employees.map((e) => e.id));
              const filteredSeedDeals = seededDeals.filter((d) => validEmpIds.has(d.employeeId));
              const templateByAccount = new Map(
                SEED_PLACEMENT_TEMPLATES.map((tpl) => [tpl.accountInsured, tpl])
              );

              const upgradedDivisions = nextSnapshot.divisions.map((div) =>
                div.id === 'div_placement'
                  ? {
                      ...div,
                      indicators: div.indicators.map((ind) =>
                        ind.id === 'plc_2' ? seedPlc2 : ind
                      ),
                    }
                  : div
              );
              const cleanedWorkLogs = (nextSnapshot.workLogs ?? []).filter(
                (l) => l.indicatorId !== 'plc_2'
              );
              const rawDeals =
                hasPlacementDeals && nextSnapshot.placementDeals.length > 0
                  ? nextSnapshot.placementDeals
                  : filteredSeedDeals;

              // Build shared pool: use clean shared seed + any non-legacy custom entries
              // deduplicated PER-AKUN (pool Renewal tahunan, bukan per-kuartal).
              let nextPriorRenewals: PriorYearRenewalItem[];
              if (needsPriorYearSeed) {
                const sharedPool = buildSeedPriorYearRenewals();
                const seenPoolKeys = new Set(
                  sharedPool.map((r) => r.accountInsured.trim().toLowerCase())
                );
                for (const oldItem of nextSnapshot.priorYearRenewals) {
                  if (oldItem.id.startsWith('pyren_emp_')) continue;
                  const k = oldItem.accountInsured.trim().toLowerCase();
                  if (seenPoolKeys.has(k)) continue;
                  seenPoolKeys.add(k);
                  const { employeeId: _legacyEmpId, ...rest } = oldItem as PriorYearRenewalItem & {
                    employeeId?: string;
                  };
                  sharedPool.push({
                    ...rest,
                    quarter: undefined,
                    divisionId: 'div_placement',
                    placementOwner: rest.placementOwner || 'Placement Team Pool',
                  });
                }
                nextPriorRenewals = sharedPool;
              } else {
                nextPriorRenewals = nextSnapshot.priorYearRenewals;
              }

              // Ensure overrides use division-wide keys (migrate legacy emp_*_Q* keys cleanly)
              const migratedOverrides: Record<string, number> = {};
              for (const [k, v] of Object.entries(
                nextSnapshot.priorYearRenewalOverrides ?? {}
              )) {
                if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) continue;
                // Semua override Renewal kini bermuara ke satu kunci tahunan per divisi
                // (hilangkan akhiran kuartal pada kunci lama emp_*_Qx maupun div_*_Qx).
                const annualKey = getPriorYearBaselineKey(undefined, 'div_placement');
                if (k.startsWith('emp_') || /_Q[1-4]$/.test(k)) {
                  migratedOverrides[annualKey] = Math.max(
                    migratedOverrides[annualKey] ?? 0,
                    Math.round(v)
                  );
                } else {
                  migratedOverrides[k] = Math.round(v);
                }
              }

              const poolLookupByName = new Map<string, PriorYearRenewalItem>();
              for (const poolItem of nextPriorRenewals) {
                const nameKey = poolItem.accountInsured.trim().toLowerCase();
                if (!poolLookupByName.has(nameKey)) {
                  poolLookupByName.set(nameKey, poolItem);
                }
              }
              const claimedPoolIdsSeen = new Set<string>();

              const nextDeals: PlacementDealItem[] = rawDeals.map((d) => {
                const tpl = templateByAccount.get(d.accountInsured);
                let nextRef = d.priorYearRefId;
                if (hasLegacyPerEmployeePriorPool || (nextRef && nextRef.startsWith('pyren_emp_'))) {
                  const matchedPool = poolLookupByName.get(
                    d.accountInsured.trim().toLowerCase()
                  );
                  if (matchedPool && !claimedPoolIdsSeen.has(matchedPool.id)) {
                    nextRef = matchedPool.id;
                    claimedPoolIdsSeen.add(matchedPool.id);
                  } else {
                    nextRef = undefined;
                  }
                }
                return {
                  ...d,
                  lineOfBusiness: d.lineOfBusiness ?? tpl?.lineOfBusiness ?? 'PAR',
                  currency: d.currency ?? tpl?.currency ?? 'IDR',
                  reinsurancePanel:
                    d.reinsurancePanel ?? tpl?.reinsurancePanel ?? 'Reinsurance Panel TBA',
                  brokerReinsurance:
                    d.brokerReinsurance ??
                    tpl?.brokerReinsurance ??
                    'PT Adhilintas Reinsurance Brokers',
                  priorYearRefId: nextRef,
                };
              });

              const upgradedPlcDiv = upgradedDivisions.find((d) => d.id === 'div_placement')!;
              const upgradedAssessments = nextSnapshot.assessments.map((a) =>
                a.divisionId === 'div_placement'
                  ? recalculateAssessment(
                      upgradedPlcDiv,
                      a,
                      cleanedWorkLogs,
                      nextDeals,
                      nextPriorRenewals,
                      migratedOverrides
                    )
                  : a
              );

              nextSnapshot = {
                ...nextSnapshot,
                divisions: upgradedDivisions,
                workLogs: cleanedWorkLogs,
                placementDeals: nextDeals,
                priorYearRenewals: nextPriorRenewals,
                priorYearRenewalOverrides: migratedOverrides,
                assessments: upgradedAssessments,
              };
              mutated = true;
            }

            // Ciutkan pool Renewal per-kuartal lama → pool TAHUNAN (satu baris per akun),
            // lalu petakan ulang referensi deal & lepas klaim ganda lintas-kuartal.
            {
              const collapsed = collapsePriorPoolToAnnual(
                nextSnapshot.priorYearRenewals,
                nextSnapshot.placementDeals
              );
              if (collapsed.changed) {
                const plcDiv = nextSnapshot.divisions.find((d) => d.id === 'div_placement');
                const recomputedAssessments = plcDiv
                  ? nextSnapshot.assessments.map((a) =>
                      a.divisionId === 'div_placement'
                        ? recalculateAssessment(
                            plcDiv,
                            a,
                            nextSnapshot.workLogs,
                            collapsed.deals,
                            collapsed.prior,
                            nextSnapshot.priorYearRenewalOverrides
                          )
                        : a
                    )
                  : nextSnapshot.assessments;
                nextSnapshot = {
                  ...nextSnapshot,
                  priorYearRenewals: collapsed.prior,
                  placementDeals: collapsed.deals,
                  assessments: recomputedAssessments,
                };
                mutated = true;
              }
            }

            // Self-heal: store yang sudah ter-seed versi lama (framework+karyawan+akun
            // tapi TANPA penilaian) bikin panel atasan & karyawan kosong. Isi kerangka
            // penilaian kosong (draft) bila belum ada, memakai divisi & karyawan snapshot.
            if (
              nextSnapshot.assessments.length === 0 &&
              nextSnapshot.employees.length > 0 &&
              nextSnapshot.divisions.length > 0
            ) {
              nextSnapshot = {
                ...nextSnapshot,
                assessments: buildBlankAssessments(
                  nextSnapshot.employees,
                  nextSnapshot.divisions
                ),
              };
              mutated = true;
            }

            return { snapshot: nextSnapshot, mutated };
          }

          // Migrate legacy seed snapshots to official 7 divisions & 14-staff PT Adhilintas roster
          // while preserving existing HR Master and Director credentials.
          const {
            assessments,
            workLogs,
            placementDeals,
            priorYearRenewals,
          } = buildSeedAssessmentsAndLogs();
          const freshUsers = buildInitialDirectoryUsers();
          const oldUsersById = new Map(parsed.users.map((u) => [u.id, u]));

          const migratedUsers = freshUsers.map((u) => {
            const existing = oldUsersById.get(u.id);
            if (!existing) return u;
            return {
              ...u,
              displayName: u.id === 'usr_hr_master' ? existing.displayName : u.displayName,
              username: u.id === 'usr_hr_master' ? existing.username : u.username,
              passwordHash: existing.passwordHash,
              isActive: existing.isActive,
              createdAtIso: existing.createdAtIso,
            };
          });

          const migrated: ServerStateSnapshot = {
            divisions: SEED_DIVISIONS,
            employees: SEED_EMPLOYEES,
            assessments,
            workLogs,
            placementDeals,
            priorYearRenewals,
            priorYearRenewalOverrides: {},
            users: migratedUsers,
          };
          return { snapshot: migrated, mutated: true };
    }
  }

  /**
   * A clean starting point used to seed an empty durable store: the KPI framework
   * (divisions + indicators), the employee directory and login accounts only —
   * with no draft assessments, work logs, placement deals or renewals.
   */
  private buildCleanInitialState(): ServerStateSnapshot {
    return {
      divisions: SEED_DIVISIONS,
      employees: SEED_EMPLOYEES,
      // Kerangka penilaian kosong (draft) per karyawan tiap kuartal agar panel
      // atasan & karyawan terisi baris siap-isi; tanpa data draft demo lainnya.
      assessments: buildBlankAssessments(),
      workLogs: [],
      placementDeals: [],
      priorYearRenewals: [],
      priorYearRenewalOverrides: {},
      users: buildInitialDirectoryUsers(),
    };
  }

  /**
   * HR Master: reset semua data draft/transaksi ke keadaan benar-benar kosong.
   * Mempertahankan kerangka KPI (divisi + indikator), direktori karyawan, dan
   * akun login. Mengganti seluruh penilaian dengan kerangka draft skor 0 dan
   * mengosongkan work logs, placement deals, serta renewal tahun sebelumnya.
   */
  public resetDraftData(actor: StoredUserRecord): { ok: true } {
    if (actor.role !== 'hr') {
      throw new HttpError(403, 'Only HR (Master) can reset data.');
    }
    this.saveState({
      ...this.state,
      assessments: buildBlankAssessments(this.state.employees, this.state.divisions),
      workLogs: [],
      placementDeals: [],
      priorYearRenewals: [],
      priorYearRenewalOverrides: {},
    });
    return { ok: true };
  }

  private loadOrSeedState(): ServerStateSnapshot {
    const stateFile = this.persistToDisk ? this.resolveReadableStateFile() : null;
    if (stateFile) {
      try {
        const raw = fs.readFileSync(stateFile, 'utf8');
        const parsed = JSON.parse(raw) as ServerStateSnapshot;
        const result = this.migrateParsedSnapshot(parsed);
        if (result) {
          if (result.mutated) {
            this.saveState(result.snapshot, false);
          }
          return result.snapshot;
        }
      } catch {
        // Re-seed if unreadable/corrupted
      }
    }

    const {
      assessments,
      workLogs,
      placementDeals,
      priorYearRenewals,
    } = buildSeedAssessmentsAndLogs();
    const fresh: ServerStateSnapshot = {
      divisions: SEED_DIVISIONS,
      employees: SEED_EMPLOYEES,
      assessments,
      workLogs,
      placementDeals,
      priorYearRenewals,
      priorYearRenewalOverrides: {},
      users: buildInitialDirectoryUsers(),
    };
    this.saveState(fresh, false);
    return fresh;
  }

  private writeStateToDiskSafe(serialized: string): void {
    const dir = this.resolveStateDir();
    if (!dir) return; // serverless: no disk cache, Supabase is the store of record
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(path.join(dir, 'kpi-server-state.json'), serialized, 'utf8');
    } catch {
      // Non-fatal: the disk cache is best-effort for local development
    }
  }

  private enqueueRemoteWrite(): void {
    if (!this.persistToDisk || !this.persistence.isConfigured()) return;
    const snapshotToWrite = this.state;
    this.remoteWriteQueue = this.remoteWriteQueue
      .catch(() => undefined)
      .then(async () => {
        await this.persistence.save(snapshotToWrite);
        this.lastRemoteSyncMs = Date.now();
      });
  }

  public async syncFromRemote(force = false): Promise<void> {
    if (!this.persistToDisk || !this.persistence.isConfigured()) return;

    await this.remoteWriteQueue.catch(() => undefined);

    if (!force && this.lastRemoteSyncMs > 0 && Date.now() - this.lastRemoteSyncMs < 1500) {
      return;
    }

    if (this.activeRemoteSync) {
      await this.activeRemoteSync;
      if (!force) return;
    }

    const runSync = async () => {
      try {
        const remote = await this.persistence.load();
        if (remote) {
          const migrated = this.migrateParsedSnapshot(remote);
          if (migrated) {
            this.state = migrated.snapshot;
            this.writeStateToDiskSafe(JSON.stringify(this.state));
            if (migrated.mutated) {
              this.enqueueRemoteWrite();
              await this.remoteWriteQueue.catch(() => undefined);
            }
          }
        } else {
          // Empty store: seed it with the clean initial state (KPI framework,
          // employees and login accounts only — no draft transactions).
          this.state = this.buildCleanInitialState();
          this.writeStateToDiskSafe(JSON.stringify(this.state));
          this.enqueueRemoteWrite();
          await this.remoteWriteQueue.catch(() => undefined);
        }
        this.lastRemoteSyncMs = Date.now();
      } catch {
        // Keep current in-memory state on a transient load/connection failure,
        // so we never overwrite real remote data with a seed.
      }
    };

    const syncPromise = runSync();
    this.activeRemoteSync = syncPromise;
    try {
      await syncPromise;
    } finally {
      if (this.activeRemoteSync === syncPromise) {
        this.activeRemoteSync = null;
      }
    }
  }

  public async flushPersistence(): Promise<void> {
    await this.remoteWriteQueue.catch(() => undefined);
  }

  private saveState(
    nextState: ServerStateSnapshot = this.state,
    syncRemote = true
  ): void {
    this.state = nextState;
    if (!this.persistToDisk) return;
    this.writeStateToDiskSafe(JSON.stringify(this.state, null, 2));
    if (syncRemote) {
      this.enqueueRemoteWrite();
    }
  }

  public getAuthStatus(): { masterClaimed: boolean; envOverrideActive: boolean } {
    const envOverrideActive = isEnvMasterOverrideActive();
    const hrMaster = this.state.users.find(
      (u) => u.role === 'hr' && u.passwordHash !== null
    );
    return {
      masterClaimed: envOverrideActive || Boolean(hrMaster),
      envOverrideActive,
    };
  }

  public claimHrMaster(input: {
    displayName: string;
    username: string;
    password: string;
  }): { user: UserAccountPublic; token: string } {
    const status = this.getAuthStatus();
    if (status.envOverrideActive) {
      throw new HttpError(
        409,
        'Password HR Master dikelola melalui Secrets environment (HR_MASTER_PASSWORD).'
      );
    }
    if (status.masterClaimed) {
      throw new HttpError(
        409,
        'The HR Master account has already been claimed. Please sign in via the login form.'
      );
    }

    const cleanUsername = normalizeUsername(input.username || 'hr');
    const cleanName = (input.displayName || 'HR Master').trim().slice(0, 100);
    if (cleanUsername.length < 2) {
      throw new HttpError(400, 'The HR username must be at least 2 alphanumeric characters.');
    }
    if (!input.password || input.password.length < 6) {
      throw new HttpError(400, 'The password must be at least 6 characters.');
    }

    const existingConflict = this.state.users.some(
      (u) => u.id !== 'usr_hr_master' && u.username === cleanUsername
    );
    if (existingConflict) {
      throw new HttpError(409, 'This username is already used by another account.');
    }

    const hashed = hashPassword(input.password);
    const updatedUsers = this.state.users.map((u) =>
      u.id === 'usr_hr_master'
        ? {
            ...u,
            username: cleanUsername,
            displayName: cleanName || 'HR Master',
            passwordHash: hashed,
            isActive: true,
          }
        : u
    );
    this.saveState({ ...this.state, users: updatedUsers });
    const master = updatedUsers.find((u) => u.id === 'usr_hr_master')!;
    return {
      user: toPublicUser(master),
      token: signSessionToken(master),
    };
  }

  public login(usernameRaw: string, password: string): {
    user: UserAccountPublic;
    token: string;
  } {
    const cleanUsername = normalizeUsername(usernameRaw);
    if (!cleanUsername || !password) {
      throw new HttpError(400, 'Username and password are required.');
    }

    const matched = this.state.users.find((u) => u.username === cleanUsername);
    if (!matched || !matched.isActive) {
      throw new HttpError(401, 'Incorrect username or password.');
    }

    let valid = false;
    if (matched.role === 'hr' && matched.id === 'usr_hr_master' && isEnvMasterOverrideActive()) {
      valid = verifyEnvMasterPassword(password);
    } else {
      valid = verifyPassword(password, matched.passwordHash);
    }

    if (!valid) {
      throw new HttpError(401, 'Incorrect username or password, or the account has not been activated by HR.');
    }

    return {
      user: toPublicUser(matched),
      token: signSessionToken(matched),
    };
  }

  public getUserById(uid: string): StoredUserRecord | null {
    const user = this.state.users.find((u) => u.id === uid && u.isActive);
    return user ?? null;
  }

  public getScopedBootstrap(user: StoredUserRecord) {
    const visibleDivisions = getVisibleDivisionsForUser(
      this.state.divisions,
      user,
      this.state.employees
    );
    const visibleEmployees = getVisibleEmployeesForUser(this.state.employees, user);
    const visibleEmpIds = new Set(visibleEmployees.map((e) => e.id));
    const visibleDivIds = new Set(visibleDivisions.map((d) => d.id));

    const availableYears = this.computeAvailableYears();

    if (user.role === 'director') {
      // Director strictly sees summary data across divisions — zero individual employee records or logs.
      // Dihitung PER-TAHUN agar direktur bisa melihat KPI tiap tahun (breakdown YTD).
      const byYear: Record<number, {
        quarterSummaries: Record<Quarter, DivisionSummary[]>;
        quarterTrendsByDiv: Record<string, ReturnType<typeof computeQuarterlyTrend>>;
        workLogCountsByQuarterAndDiv: Record<string, Record<string, number>>;
      }> = {};

      for (const year of availableYears) {
        const quarterSummaries = Object.fromEntries(
          QUARTERS.map((q) => [
            q,
            computeDivisionSummaries(
              this.state.divisions,
              this.state.employees,
              this.state.assessments,
              q,
              year
            ),
          ])
        ) as Record<Quarter, DivisionSummary[]>;

        const quarterTrendsByDiv: Record<string, ReturnType<typeof computeQuarterlyTrend>> = {
          all: computeQuarterlyTrend(this.state.assessments, year, 'all'),
        };
        for (const div of this.state.divisions) {
          quarterTrendsByDiv[div.id] = computeQuarterlyTrend(
            this.state.assessments,
            year,
            div.id
          );
        }

        const workLogCountsByQuarterAndDiv: Record<string, Record<string, number>> = {};
        for (const q of QUARTERS) {
          const byDiv: Record<string, number> = { all: 0 };
          for (const log of this.state.workLogs) {
            if (log.quarter === q && log.year === year) {
              byDiv.all = (byDiv.all || 0) + 1;
              byDiv[log.divisionId] = (byDiv[log.divisionId] || 0) + 1;
            }
          }
          for (const deal of this.state.placementDeals) {
            if (deal.quarter === q && deal.year === year) {
              byDiv.all = (byDiv.all || 0) + 1;
              byDiv[deal.divisionId] = (byDiv[deal.divisionId] || 0) + 1;
            }
          }
          workLogCountsByQuarterAndDiv[q] = byDiv;
        }

        byYear[year] = { quarterSummaries, quarterTrendsByDiv, workLogCountsByQuarterAndDiv };
      }

      return {
        user: toPublicUser(user),
        availableYears,
        divisions: visibleDivisions,
        employees: [] as EmployeeRecord[],
        assessments: [] as QuarterlyAssessment[],
        workLogs: [] as WorkLogItem[],
        placementDeals: [] as PlacementDealItem[],
        priorYearRenewals: [] as PriorYearRenewalItem[],
        priorYearRenewalOverrides: {} as Record<string, number>,
        placementRenewalPoolStatsByQuarter: {} as Partial<
          Record<Quarter, PlacementRenewalPoolQuarterStats>
        >,
        users: [] as UserAccountPublic[],
        directorSummary: { byYear },
      };
    }

    const scopedAssessments =
      user.role === 'hr'
        ? this.state.assessments
        : user.role === 'manager'
          ? this.state.assessments.filter((a) => visibleDivIds.has(a.divisionId))
          : this.state.assessments.filter((a) => visibleEmpIds.has(a.employeeId));

    const scopedWorkLogs =
      user.role === 'hr'
        ? this.state.workLogs
        : user.role === 'manager'
          ? this.state.workLogs.filter((l) => visibleDivIds.has(l.divisionId))
          : this.state.workLogs.filter((l) => visibleEmpIds.has(l.employeeId));

    const scopedPlacementDeals =
      user.role === 'hr'
        ? this.state.placementDeals
        : user.role === 'manager'
          ? this.state.placementDeals.filter((d) => visibleDivIds.has(d.divisionId))
          : this.state.placementDeals.filter((d) => visibleEmpIds.has(d.employeeId));

    const canAccessPlacementPool =
      user.role === 'hr' || visibleDivIds.has('div_placement');

    const scopedPriorYearRenewals = canAccessPlacementPool
      ? this.getEnrichedPriorYearRenewals()
      : [];

    const scopedOverrides: Record<string, number> = {};
    if (canAccessPlacementPool) {
      for (const [key, val] of Object.entries(this.state.priorYearRenewalOverrides ?? {})) {
        if (key.startsWith('div_placement_')) {
          scopedOverrides[key] = val;
        }
      }
    }

    const placementRenewalPoolStatsByQuarter = canAccessPlacementPool
      ? this.computePlacementPoolStatsByQuarter()
      : {};

    return {
      user: toPublicUser(user),
      availableYears,
      divisions: visibleDivisions,
      employees: visibleEmployees,
      assessments: scopedAssessments,
      workLogs: scopedWorkLogs,
      placementDeals: scopedPlacementDeals,
      priorYearRenewals: scopedPriorYearRenewals,
      priorYearRenewalOverrides: scopedOverrides,
      placementRenewalPoolStatsByQuarter,
      users: user.role === 'hr' ? this.state.users.map(toPublicUser) : [],
      directorSummary: null,
    };
  }

  /**
   * Daftar tahun yang punya data penilaian / sudah dibuka, urut menaik. Selalu
   * menyertakan DEFAULT_YEAR (tahun dasar) agar pemilih tahun tak pernah kosong.
   * Dipakai untuk fitur "lihat KPI per-tahun".
   */
  private computeAvailableYears(): number[] {
    const years = new Set<number>();
    years.add(DEFAULT_YEAR);
    for (const a of this.state.assessments) {
      if (Number.isFinite(a.year)) years.add(a.year);
    }
    for (const l of this.state.workLogs) {
      if (Number.isFinite(l.year)) years.add(l.year);
    }
    for (const d of this.state.placementDeals) {
      if (Number.isFinite(d.year)) years.add(d.year);
    }
    return [...years].sort((x, y) => x - y);
  }

  /**
   * HR Master membuka tahun penilaian baru: bila belum ada penilaian untuk tahun
   * itu, buat kerangka draft (skor 0) untuk seluruh karyawan di tiap kuartal.
   * Idempoten — memanggil ulang untuk tahun yang sudah ada tidak menduplikasi.
   */
  public openAssessmentYear(
    actor: StoredUserRecord,
    year: number
  ): { year: number; availableYears: number[]; assessments: QuarterlyAssessment[] } {
    if (actor.role !== 'hr') {
      throw new HttpError(403, 'Only HR (Master) can open a new assessment year.');
    }
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      throw new HttpError(400, 'Invalid year.');
    }
    const existing = this.state.assessments.filter((a) => a.year === year);
    if (existing.length > 0) {
      return {
        year,
        availableYears: this.computeAvailableYears(),
        assessments: existing,
      };
    }
    const newAssessments = buildBlankAssessments(
      this.state.employees,
      this.state.divisions,
      year
    );
    this.saveState({
      ...this.state,
      assessments: [...this.state.assessments, ...newAssessments],
    });
    return {
      year,
      availableYears: this.computeAvailableYears(),
      assessments: newAssessments,
    };
  }

  /**
   * HR Master menghapus tahun penilaian: membuang seluruh penilaian, work log,
   * dan placement deal pada tahun itu. Tahun dasar (DEFAULT_YEAR) dilindungi —
   * tidak dapat dihapus agar panel inti tak pernah kosong.
   */
  public deleteAssessmentYear(
    actor: StoredUserRecord,
    year: number
  ): { year: number; availableYears: number[]; removedAssessments: number } {
    if (actor.role !== 'hr') {
      throw new HttpError(403, 'Only HR (Master) can delete an assessment year.');
    }
    if (!Number.isInteger(year)) {
      throw new HttpError(400, 'Invalid year.');
    }
    if (year === DEFAULT_YEAR) {
      throw new HttpError(
        400,
        `Tahun dasar ${DEFAULT_YEAR} tidak dapat dihapus.`
      );
    }
    const removedAssessments = this.state.assessments.filter((a) => a.year === year).length;
    if (removedAssessments === 0) {
      throw new HttpError(404, `Tidak ada data penilaian untuk tahun ${year}.`);
    }
    this.saveState({
      ...this.state,
      assessments: this.state.assessments.filter((a) => a.year !== year),
      workLogs: this.state.workLogs.filter((l) => l.year !== year),
      placementDeals: this.state.placementDeals.filter((d) => d.year !== year),
    });
    return {
      year,
      availableYears: this.computeAvailableYears(),
      removedAssessments,
    };
  }

  private getEnrichedPriorYearRenewals(
    priorList: PriorYearRenewalItem[] = this.state.priorYearRenewals,
    deals: PlacementDealItem[] = this.state.placementDeals
  ): PriorYearRenewalItem[] {
    const claimByPoolId = new Map<string, PlacementDealItem>();
    for (const deal of deals) {
      if (deal.priorYearRefId && !claimByPoolId.has(deal.priorYearRefId)) {
        claimByPoolId.set(deal.priorYearRefId, deal);
      }
    }
    return priorList.map((item) => {
      const claim = claimByPoolId.get(item.id);
      if (!claim) {
        return {
          ...item,
          claimedByEmployeeId: null,
          claimedByName: null,
          claimedDealId: null,
          claimedDealStatus: null,
          claimedAtIso: null,
        };
      }
      return {
        ...item,
        claimedByEmployeeId: claim.employeeId,
        claimedByName: claim.placementOwner,
        claimedDealId: claim.id,
        claimedDealStatus: claim.status,
        claimedAtIso: claim.createdAtIso,
      };
    });
  }

  private computePlacementPoolStatsByQuarter(
    deals: PlacementDealItem[] = this.state.placementDeals,
    priorList: PriorYearRenewalItem[] = this.state.priorYearRenewals
  ): Partial<Record<Quarter, PlacementRenewalPoolQuarterStats>> {
    const enriched = this.getEnrichedPriorYearRenewals(priorList, deals);
    const result: Partial<Record<Quarter, PlacementRenewalPoolQuarterStats>> = {};
    // Pool Renewal bersifat tahunan — dipakai sama untuk setiap kuartal.
    const annualPool = enriched.filter((r) => r.divisionId === 'div_placement');
    for (const q of QUARTERS) {
      const qDeals = deals.filter(
        (d) =>
          d.divisionId === 'div_placement' &&
          d.quarter === q &&
          d.year === DEFAULT_YEAR &&
          d.indicatorId === 'plc_2' &&
          d.dealType === 'Renewal'
      );
      const qPool = annualPool;
      const claimedPoolCount = qPool.filter((r) => Boolean(r.claimedDealId)).length;
      result[q] = {
        teamRenewalBoundCount: qDeals.filter((d) => d.status === 'Bound').length,
        teamRenewalTotalCount: qDeals.length,
        claimedPoolCount,
        availablePoolCount: Math.max(0, qPool.length - claimedPoolCount),
      };
    }
    return result;
  }

  private recalculatePlacementQuarter(
    quarter: Quarter,
    nextDeals: PlacementDealItem[],
    nextPrior: PriorYearRenewalItem[],
    nextOverrides: Record<string, number>,
    preferredAssessmentId?: string
  ): {
    nextAssessments: QuarterlyAssessment[];
    primaryAssessment: QuarterlyAssessment | null;
    updatedDivisionAssessments: QuarterlyAssessment[];
  } {
    const plcDiv = this.state.divisions.find((d) => d.id === 'div_placement');
    if (!plcDiv) {
      return {
        nextAssessments: this.state.assessments,
        primaryAssessment: null,
        updatedDivisionAssessments: [],
      };
    }
    // Model A — bila Target Brokerage Income tahunan aktif, Brokerage Income Realization
    // bersifat kumulatif (YTD). Maka perubahan deal di kuartal Qn turut memengaruhi
    // Qn..Q4 (penyebut target tahunan, pembilang akumulasi). Recalc kuartal tsb & semua
    // kuartal sesudahnya pada tahun berjalan. Tanpa target tahunan: hanya kuartal itu.
    const annualTargetActive =
      (plcDiv.brokerageAnnualTargets?.[String(DEFAULT_YEAR)] ?? 0) > 0;
    const fromQuarterIdx = QUARTERS.indexOf(quarter);
    const updatedDivisionAssessments: QuarterlyAssessment[] = [];
    const nextAssessments = this.state.assessments.map((a) => {
      const inScope =
        a.divisionId === 'div_placement' &&
        a.year === DEFAULT_YEAR &&
        (annualTargetActive
          ? QUARTERS.indexOf(a.quarter) >= fromQuarterIdx
          : a.quarter === quarter);
      if (inScope) {
        const recalc = recalculateAssessment(
          plcDiv,
          a,
          this.state.workLogs,
          nextDeals,
          nextPrior,
          nextOverrides
        );
        updatedDivisionAssessments.push(recalc);
        return recalc;
      }
      return a;
    });
    const primaryAssessment = preferredAssessmentId
      ? updatedDivisionAssessments.find((a) => a.id === preferredAssessmentId) ??
        updatedDivisionAssessments[0] ??
        null
      : updatedDivisionAssessments[0] ?? null;
    return { nextAssessments, primaryAssessment, updatedDivisionAssessments };
  }

  /**
   * Recompute SELURUH kuartal Placement. Dipakai saat pool/baseline Renewal berubah,
   * karena baseline Renewal kini tahunan sehingga memengaruhi skor di semua kuartal.
   */
  private recalculateAllPlacementQuarters(
    nextDeals: PlacementDealItem[],
    nextPrior: PriorYearRenewalItem[],
    nextOverrides: Record<string, number>,
    preferredAssessmentId?: string
  ): {
    nextAssessments: QuarterlyAssessment[];
    primaryAssessment: QuarterlyAssessment | null;
    updatedDivisionAssessments: QuarterlyAssessment[];
  } {
    const plcDiv = this.state.divisions.find((d) => d.id === 'div_placement');
    if (!plcDiv) {
      return {
        nextAssessments: this.state.assessments,
        primaryAssessment: null,
        updatedDivisionAssessments: [],
      };
    }
    const updatedDivisionAssessments: QuarterlyAssessment[] = [];
    const nextAssessments = this.state.assessments.map((a) => {
      if (a.divisionId === 'div_placement' && a.year === DEFAULT_YEAR) {
        const recalc = recalculateAssessment(
          plcDiv,
          a,
          this.state.workLogs,
          nextDeals,
          nextPrior,
          nextOverrides
        );
        updatedDivisionAssessments.push(recalc);
        return recalc;
      }
      return a;
    });
    const primaryAssessment = preferredAssessmentId
      ? updatedDivisionAssessments.find((a) => a.id === preferredAssessmentId) ??
        updatedDivisionAssessments[0] ??
        null
      : updatedDivisionAssessments[0] ?? null;
    return { nextAssessments, primaryAssessment, updatedDivisionAssessments };
  }

  public saveAssessment(
    actor: StoredUserRecord,
    assessmentId: string,
    payload: {
      indicatorEntries?: QuarterlyAssessment['indicatorEntries'];
      managerNote?: string;
      status?: AssessmentStatus;
    }
  ): QuarterlyAssessment {
    if (actor.role === 'director') {
      throw new HttpError(403, 'The Director account only has summary access.');
    }
    const current = this.state.assessments.find((a) => a.id === assessmentId);
    if (!current) {
      throw new HttpError(404, 'KPI assessment not found.');
    }
    const emp = this.state.employees.find((e) => e.id === current.employeeId);
    if (!emp || !canUserAccessEmployee(actor, emp)) {
      throw new HttpError(403, "You do not have access to this employee's assessment.");
    }
    const division = this.state.divisions.find((d) => d.id === current.divisionId);
    if (!division) {
      throw new HttpError(404, 'Division not found.');
    }

    const isSelfAssessment =
      actor.role === 'manager' && actor.assignedEmployeeId === current.employeeId;

    if (actor.role === 'employee' || isSelfAssessment) {
      if (current.status === 'approved') {
        throw new HttpError(403, 'The assessment has been approved by the Manager and is locked.');
      }
      const nextStatus: AssessmentStatus =
        payload.status === 'submitted' ? 'submitted' : current.status;
      const updated = recalculateAssessment(
        division,
        {
          ...current,
          status: nextStatus,
          updatedAtIso: new Date().toISOString(),
        },
        this.state.workLogs,
        this.state.placementDeals,
        this.state.priorYearRenewals,
        this.state.priorYearRenewalOverrides
      );
      this.saveState({
        ...this.state,
        assessments: this.state.assessments.map((a) =>
          a.id === updated.id ? updated : a
        ),
      });
      return updated;
    }

    // Manager or HR
    if (actor.role === 'manager' && current.status === 'approved' && payload.status !== 'approved') {
      throw new HttpError(403, 'An approved assessment can only be changed by HR Master.');
    }

    const incomingMap = new Map(
      (payload.indicatorEntries ?? []).map((e) => [e.indicatorId, e])
    );

    const mergedEntries = current.indicatorEntries.map((existingEntry) => {
      const ind = division.indicators.find((i) => i.id === existingEntry.indicatorId);
      const incoming = incomingMap.get(existingEntry.indicatorId);
      if (!ind || !incoming) return existingEntry;

      const ownerRole = getIndicatorOwnerRole(ind);
      // Manager cannot alter HR indicator (#1)
      if (actor.role === 'manager' && ownerRole === 'hr') {
        return existingEntry;
      }

      return {
        ...existingEntry,
        actualValue:
          typeof incoming.actualValue === 'number' && Number.isFinite(incoming.actualValue)
            ? Math.max(0, incoming.actualValue)
            : existingEntry.actualValue,
        checkedCriteriaIndices: Array.isArray(incoming.checkedCriteriaIndices)
          ? incoming.checkedCriteriaIndices
          : existingEntry.checkedCriteriaIndices,
        feedbackAtasan:
          typeof incoming.feedbackAtasan === 'string'
            ? incoming.feedbackAtasan.slice(0, 500)
            : existingEntry.feedbackAtasan,
      };
    });

    const nextStatus: AssessmentStatus =
      payload.status === 'approved' ||
      payload.status === 'submitted' ||
      payload.status === 'draft'
        ? payload.status
        : current.status;

    const updated = recalculateAssessment(
      division,
      {
        ...current,
        indicatorEntries: mergedEntries,
        managerNote:
          typeof payload.managerNote === 'string'
            ? payload.managerNote.slice(0, 800)
            : current.managerNote,
        status: nextStatus,
        updatedAtIso: new Date().toISOString(),
      },
      this.state.workLogs,
      this.state.placementDeals,
      this.state.priorYearRenewals,
      this.state.priorYearRenewalOverrides
    );

    this.saveState({
      ...this.state,
      assessments: this.state.assessments.map((a) => (a.id === updated.id ? updated : a)),
    });
    return updated;
  }

  public addWorkLog(
    actor: StoredUserRecord,
    payload: Omit<WorkLogItem, 'id' | 'createdAtIso' | 'verificationStatus'> & {
      verificationStatus?: WorkLogVerificationStatus;
    }
  ): { workLog: WorkLogItem; assessment: QuarterlyAssessment } {
    if (actor.role === 'director') {
      throw new HttpError(403, 'The Director account only has summary access.');
    }
    if (!canUserMutateWorkLog(actor, payload.divisionId, payload.employeeId)) {
      throw new HttpError(403, 'You are not authorized to add evidence for this employee.');
    }

    const assessment = this.state.assessments.find((a) => a.id === payload.assessmentId);
    const division = this.state.divisions.find((d) => d.id === payload.divisionId);
    if (!assessment || !division || assessment.employeeId !== payload.employeeId) {
      throw new HttpError(404, 'Target KPI assessment not found.');
    }
    const ind = division.indicators.find((i) => i.id === payload.indicatorId);
    if (!ind) {
      throw new HttpError(404, 'KPI indicator not found.');
    }
    const isSelfUpload =
      actor.role === 'manager' && actor.assignedEmployeeId === payload.employeeId;

    if (actor.role === 'employee' || isSelfUpload) {
      if (assessment.status === 'approved') {
        throw new HttpError(403, 'The assessment has been approved by the Manager and is locked.');
      }
      if (getIndicatorOwnerRole(ind) !== 'employee') {
        throw new HttpError(403, 'Evidence can only be uploaded for Indicator #2.');
      }
    }

    const cleanTitle = String(payload.title || '').trim().slice(0, 200);
    const actualNum = Number(payload.metricActual);
    const targetNum = Number(payload.metricTarget);
    const urlCheck = sanitizeHttpsUrl(String(payload.attachmentUrl || ''));
    if (cleanTitle.length < 3) {
      throw new HttpError(400, 'The work title must be at least 3 characters.');
    }
    if (!Number.isFinite(actualNum) || actualNum < 0 || !Number.isFinite(targetNum) || targetNum <= 0) {
      throw new HttpError(400, 'The actual and target values must be valid numbers.');
    }
    if (!urlCheck.valid) {
      throw new HttpError(400, 'The document link must start with a valid https:// URL.');
    }

    const subIndicatorName = String(payload.subIndicatorName || '').slice(0, 300);
    const matchedSpec = ind.subIndicatorSpecs?.find(
      (sp) => sp.name === subIndicatorName
    );

    const newLog: WorkLogItem = {
      id: `log_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      assessmentId: assessment.id,
      employeeId: assessment.employeeId,
      divisionId: division.id,
      indicatorId: ind.id,
      subIndicatorName,
      quarter: assessment.quarter,
      year: assessment.year,
      title: cleanTitle,
      metricActual: roundTo(actualNum, 2),
      metricTarget: roundTo(targetNum, 2),
      unit: matchedSpec?.unit ?? ind.unit,
      evidenceNote: String(payload.evidenceNote || '').slice(0, 500),
      attachmentName: String(payload.attachmentName || '').slice(0, 160),
      attachmentType: String(payload.attachmentType || '').slice(0, 100),
      attachmentSize: Math.max(0, Math.min(25000000, Math.round(Number(payload.attachmentSize || 0)))),
      attachmentUrl: urlCheck.sanitized,
      verificationStatus:
        (actor.role === 'manager' && !isSelfUpload) || actor.role === 'hr'
          ? payload.verificationStatus ?? 'verified'
          : 'pending',
      createdAtIso: new Date().toISOString(),
    };

    const nextLogs = [...this.state.workLogs, newLog];
    const recalculated = recalculateAssessment(
      division,
      assessment,
      nextLogs,
      this.state.placementDeals,
      this.state.priorYearRenewals,
      this.state.priorYearRenewalOverrides
    );
    const nextAssessments = this.state.assessments.map((a) =>
      a.id === recalculated.id ? recalculated : a
    );
    this.saveState({ ...this.state, workLogs: nextLogs, assessments: nextAssessments });
    return { workLog: newLog, assessment: recalculated };
  }

  public deleteWorkLog(
    actor: StoredUserRecord,
    logId: string
  ): { deletedId: string; assessment: QuarterlyAssessment | null } {
    if (actor.role === 'director') {
      throw new HttpError(403, 'The Director account only has summary access.');
    }
    const targetLog = this.state.workLogs.find((l) => l.id === logId);
    if (!targetLog) {
      throw new HttpError(404, 'Work evidence not found.');
    }
    if (!canUserMutateWorkLog(actor, targetLog.divisionId, targetLog.employeeId)) {
      throw new HttpError(403, 'You are not authorized to delete this work evidence.');
    }
    const targetAsmt = this.state.assessments.find((a) => a.id === targetLog.assessmentId);
    if (actor.role === 'employee' && targetAsmt?.status === 'approved') {
      throw new HttpError(403, 'The assessment has been approved by the Manager and is locked.');
    }

    const nextLogs = this.state.workLogs.filter((l) => l.id !== logId);
    const targetDiv = this.state.divisions.find((d) => d.id === targetLog.divisionId);
    let recalculated: QuarterlyAssessment | null = null;
    let nextAssessments = this.state.assessments;

    if (targetAsmt && targetDiv) {
      const remainingForInd = nextLogs.filter(
        (l) =>
          l.assessmentId === targetAsmt.id &&
          l.indicatorId === targetLog.indicatorId
      );
      const patchedAsmt =
        remainingForInd.length === 0
          ? {
              ...targetAsmt,
              indicatorEntries: targetAsmt.indicatorEntries.map((e) =>
                e.indicatorId === targetLog.indicatorId ? { ...e, actualValue: 0 } : e
              ),
            }
          : targetAsmt;
      recalculated = recalculateAssessment(
        targetDiv,
        patchedAsmt,
        nextLogs,
        this.state.placementDeals,
        this.state.priorYearRenewals,
        this.state.priorYearRenewalOverrides
      );
      nextAssessments = this.state.assessments.map((a) =>
        a.id === recalculated!.id ? recalculated! : a
      );
    }

    this.saveState({
      ...this.state,
      workLogs: nextLogs,
      assessments: nextAssessments,
    });
    return { deletedId: logId, assessment: recalculated };
  }

  public verifyWorkLog(
    actor: StoredUserRecord,
    logId: string,
    verificationStatus: WorkLogVerificationStatus
  ): WorkLogItem {
    if (actor.role !== 'hr' && actor.role !== 'manager') {
      throw new HttpError(403, 'Only a Manager or HR can verify work evidence.');
    }
    const target = this.state.workLogs.find((l) => l.id === logId);
    if (!target) {
      throw new HttpError(404, 'Work evidence not found.');
    }
    if (
      actor.role === 'manager' &&
      !actor.assignedDivisionIds.includes(target.divisionId)
    ) {
      throw new HttpError(403, 'You cannot verify evidence from another division.');
    }
    if (actor.role === 'manager' && actor.assignedEmployeeId === target.employeeId) {
      throw new HttpError(403, 'You cannot verify your own work evidence.');
    }
    if (!['pending', 'verified', 'revision'].includes(verificationStatus)) {
      throw new HttpError(400, 'Invalid verification status.');
    }
    const updated: WorkLogItem = { ...target, verificationStatus };
    this.saveState({
      ...this.state,
      workLogs: this.state.workLogs.map((l) => (l.id === logId ? updated : l)),
    });
    return updated;
  }

  public addPlacementDeal(
    actor: StoredUserRecord,
    payload: {
      assessmentId: string;
      employeeId: string;
      divisionId: string;
      indicatorId: string;
      accountInsured: string;
      cedant: string;
      lineOfBusiness?: PlacementLineOfBusiness;
      placementOwner: string;
      dealType: PlacementDealType;
      currency?: PlacementCurrency;
      idrRate?: number;
      targetBrokerageIncome: number;
      actualBrokerageIncome: number;
      requestedCapacityPct: number;
      placedCapacityPct: number;
      reinsurancePanel?: string;
      brokerReinsurance?: string;
      status: PlacementDealStatus;
      remarks?: string;
      priorYearRefId?: string;
      poiStart?: string;
      poiEnd?: string;
    }
  ): {
    placementDeal: PlacementDealItem;
    assessment: QuarterlyAssessment;
    priorYearRenewals: PriorYearRenewalItem[];
    placementRenewalPoolStatsByQuarter: Partial<
      Record<Quarter, PlacementRenewalPoolQuarterStats>
    >;
    updatedDivisionAssessments: QuarterlyAssessment[];
  } {
    if (actor.role === 'director') {
      throw new HttpError(403, 'The Director account only has summary access.');
    }
    if (!canUserMutateWorkLog(actor, payload.divisionId, payload.employeeId)) {
      throw new HttpError(403, 'You are not authorized to add this placement evidence.');
    }

    const assessment = this.state.assessments.find((a) => a.id === payload.assessmentId);
    const division = this.state.divisions.find((d) => d.id === payload.divisionId);
    const employee = this.state.employees.find((e) => e.id === payload.employeeId);
    if (!assessment || !division || !employee || assessment.employeeId !== payload.employeeId) {
      throw new HttpError(404, 'Placement assessment data not found.');
    }
    if (division.id !== 'div_placement') {
      throw new HttpError(400, 'The Placement evidence table is specific to the Placement division.');
    }
    const ind = division.indicators.find((i) => i.id === payload.indicatorId);
    if (!ind || ind.id !== 'plc_2') {
      throw new HttpError(404, 'Placement Indicator #2 not found.');
    }
    if (actor.role === 'employee' && assessment.status === 'approved') {
      throw new HttpError(403, 'The assessment has been approved by the Manager and is locked.');
    }

    const accountInsured = String(payload.accountInsured || '').trim().slice(0, 200);
    const cedant = String(payload.cedant || '').trim().slice(0, 200);
    const lineOfBusiness: PlacementLineOfBusiness = PLACEMENT_LINES_OF_BUSINESS.includes(
      payload.lineOfBusiness as PlacementLineOfBusiness
    )
      ? (payload.lineOfBusiness as PlacementLineOfBusiness)
      : 'PAR';
    const placementOwner = String(payload.placementOwner || employee.name).trim().slice(0, 120);
    let dealType: PlacementDealType = payload.dealType === 'Renewal' ? 'Renewal' : 'New';
    const currency: PlacementCurrency = PLACEMENT_CURRENCIES.includes(
      payload.currency as PlacementCurrency
    )
      ? (payload.currency as PlacementCurrency)
      : 'IDR';
    const idrRate = normalizeIdrRate(currency, payload.idrRate);
    const status: PlacementDealStatus =
      payload.status === 'Bound' || payload.status === 'Lost' ? payload.status : 'In Progress';
    const targetBrokerageIncome = Number(payload.targetBrokerageIncome);
    const actualBrokerageIncome = Number(payload.actualBrokerageIncome);
    const requestedCapacityPct = Number(payload.requestedCapacityPct);
    const placedCapacityPct = Number(payload.placedCapacityPct);
    const reinsurancePanel = String(payload.reinsurancePanel || '').trim().slice(0, 300);
    const brokerReinsurance = String(payload.brokerReinsurance || '').trim().slice(0, 200);

    if (accountInsured.length < 2 || cedant.length < 2) {
      throw new HttpError(400, 'Account / Insured and Cedant are required.');
    }
    if (reinsurancePanel.length < 2) {
      throw new HttpError(400, 'Reinsurance Panel is required.');
    }
    if (brokerReinsurance.length < 2) {
      throw new HttpError(400, 'Broker Reinsurance is required.');
    }
    if (
      !Number.isFinite(targetBrokerageIncome) ||
      targetBrokerageIncome < 0 ||
      !Number.isFinite(actualBrokerageIncome) ||
      actualBrokerageIncome < 0 ||
      !Number.isFinite(requestedCapacityPct) ||
      requestedCapacityPct < 0 ||
      !Number.isFinite(placedCapacityPct) ||
      placedCapacityPct < 0
    ) {
      throw new HttpError(400, 'The brokerage income and capacity percentage values must be valid.');
    }

    // First-come, first-served shared-pool claim enforcement
    let resolvedPriorYearRefId =
      typeof payload.priorYearRefId === 'string' && payload.priorYearRefId.trim()
        ? payload.priorYearRefId.trim().slice(0, 120)
        : undefined;

    if (resolvedPriorYearRefId) {
      const poolItem = this.state.priorYearRenewals.find(
        (r) => r.id === resolvedPriorYearRefId
      );
      if (!poolItem) {
        throw new HttpError(404, 'The prior-year Renewal account was not found in the pool.');
      }
      // Pool Renewal bersifat TAHUNAN: kunci klaim berlaku lintas-kuartal. Sekali diambil
      // di kuartal mana pun, akun tidak dapat diambil lagi di kuartal lain dalam setahun.
      const existingClaim = this.state.placementDeals.find(
        (d) => d.priorYearRefId === poolItem.id
      );
      if (existingClaim) {
        if (existingClaim.employeeId !== employee.id) {
          throw new HttpError(
            409,
            `Akun renewal "${poolItem.accountInsured}" sudah diambil dan diproses oleh ${existingClaim.placementOwner}. Siapa cepat dia dapat — silakan pilih akun lain yang masih tersedia.`
          );
        }
        throw new HttpError(
          409,
          `Akun renewal "${poolItem.accountInsured}" sudah Anda ambil tahun ini (${existingClaim.quarter}) dan ada di pipeline Anda.`
        );
      }
      dealType = 'Renewal';
    } else if (dealType === 'Renewal') {
      const normalizedName = accountInsured.toLowerCase();
      const matchingPool = this.state.priorYearRenewals.find(
        (r) => r.accountInsured.trim().toLowerCase() === normalizedName
      );
      if (matchingPool) {
        const existingClaim = this.state.placementDeals.find(
          (d) => d.priorYearRefId === matchingPool.id
        );
        if (existingClaim) {
          if (existingClaim.employeeId !== employee.id) {
            throw new HttpError(
              409,
              `Akun renewal "${matchingPool.accountInsured}" sudah diambil dan diproses oleh ${existingClaim.placementOwner}. Tidak dapat diproses oleh staf lain.`
            );
          }
          throw new HttpError(
            409,
            `Akun renewal "${matchingPool.accountInsured}" sudah Anda proses di pipeline Anda.`
          );
        }
        resolvedPriorYearRefId = matchingPool.id;
      }
    }

    const now = new Date().toISOString();
    const newDeal: PlacementDealItem = {
      id: `pdeal_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      assessmentId: assessment.id,
      employeeId: assessment.employeeId,
      divisionId: division.id,
      indicatorId: ind.id,
      quarter: assessment.quarter,
      year: assessment.year,
      accountInsured,
      cedant,
      lineOfBusiness,
      placementOwner: placementOwner || employee.name,
      dealType,
      currency,
      ...(idrRate !== undefined ? { idrRate } : {}),
      targetBrokerageIncome: Math.round(targetBrokerageIncome),
      actualBrokerageIncome: Math.round(actualBrokerageIncome),
      requestedCapacityPct: roundTo(requestedCapacityPct, 1),
      placedCapacityPct: roundTo(placedCapacityPct, 1),
      reinsurancePanel,
      brokerReinsurance,
      status,
      remarks: String(payload.remarks || '').trim().slice(0, 500),
      priorYearRefId: resolvedPriorYearRefId,
      poiStart: normalizePoiDate(payload.poiStart),
      poiEnd: normalizePoiDate(payload.poiEnd),
      verificationStatus:
        actor.role === 'manager' || actor.role === 'hr' ? 'verified' : 'pending',
      createdAtIso: now,
      updatedAtIso: now,
    };

    const nextDeals = [...this.state.placementDeals, newDeal];
    const {
      nextAssessments,
      primaryAssessment,
      updatedDivisionAssessments,
    } = this.recalculatePlacementQuarter(
      assessment.quarter,
      nextDeals,
      this.state.priorYearRenewals,
      this.state.priorYearRenewalOverrides,
      assessment.id
    );
    const enrichedPrior = this.getEnrichedPriorYearRenewals(
      this.state.priorYearRenewals,
      nextDeals
    );
    const poolStats = this.computePlacementPoolStatsByQuarter(nextDeals, enrichedPrior);

    this.saveState({
      ...this.state,
      placementDeals: nextDeals,
      priorYearRenewals: enrichedPrior,
      assessments: nextAssessments,
    });
    return {
      placementDeal: newDeal,
      assessment: primaryAssessment ?? assessment,
      priorYearRenewals: enrichedPrior,
      placementRenewalPoolStatsByQuarter: poolStats,
      updatedDivisionAssessments,
    };
  }

  public updatePlacementDeal(
    actor: StoredUserRecord,
    dealId: string,
    payload: Partial<{
      accountInsured: string;
      cedant: string;
      lineOfBusiness: PlacementLineOfBusiness;
      placementOwner: string;
      dealType: PlacementDealType;
      currency: PlacementCurrency;
      idrRate: number;
      targetBrokerageIncome: number;
      actualBrokerageIncome: number;
      requestedCapacityPct: number;
      placedCapacityPct: number;
      reinsurancePanel: string;
      brokerReinsurance: string;
      status: PlacementDealStatus;
      remarks: string;
      poiStart: string;
      poiEnd: string;
    }>
  ): {
    placementDeal: PlacementDealItem;
    assessment: QuarterlyAssessment | null;
    priorYearRenewals: PriorYearRenewalItem[];
    placementRenewalPoolStatsByQuarter: Partial<
      Record<Quarter, PlacementRenewalPoolQuarterStats>
    >;
    updatedDivisionAssessments: QuarterlyAssessment[];
  } {
    if (actor.role === 'director') {
      throw new HttpError(403, 'The Director account only has summary access.');
    }
    const current = this.state.placementDeals.find((d) => d.id === dealId);
    if (!current) {
      throw new HttpError(404, 'The placement evidence row was not found.');
    }
    if (!canUserMutateWorkLog(actor, current.divisionId, current.employeeId)) {
      throw new HttpError(403, 'You are not authorized to change this placement evidence.');
    }
    const targetAsmt = this.state.assessments.find((a) => a.id === current.assessmentId);
    // Karyawan (termasuk manager yang menilai dirinya sendiri) bertindak sebagai pemilik baris.
    const isEditorTheOwner =
      actor.role === 'employee' ||
      (actor.role === 'manager' && actor.assignedEmployeeId === current.employeeId);
    if (isEditorTheOwner && targetAsmt?.status === 'approved') {
      throw new HttpError(403, 'The assessment has been approved by the Manager and is locked.');
    }
    // Setelah akun berstatus Bound diverifikasi atasan, karyawan tidak dapat mengedit
    // kembali — akses edit hanya untuk atasan (manager) atau HR.
    if (
      isEditorTheOwner &&
      current.status === 'Bound' &&
      current.verificationStatus === 'verified'
    ) {
      throw new HttpError(
        403,
        'This Bound account has been verified by the Manager and is locked. Only a Manager can change it.'
      );
    }

    const accountInsured =
      payload.accountInsured !== undefined
        ? String(payload.accountInsured).trim().slice(0, 200)
        : current.accountInsured;
    const cedant =
      payload.cedant !== undefined
        ? String(payload.cedant).trim().slice(0, 200)
        : current.cedant;
    const reinsurancePanel =
      payload.reinsurancePanel !== undefined
        ? String(payload.reinsurancePanel).trim().slice(0, 300)
        : current.reinsurancePanel;
    const brokerReinsurance =
      payload.brokerReinsurance !== undefined
        ? String(payload.brokerReinsurance).trim().slice(0, 200)
        : current.brokerReinsurance;

    if (accountInsured.length < 2 || cedant.length < 2) {
      throw new HttpError(400, 'Account / Insured and Cedant are required.');
    }
    if (reinsurancePanel.length < 2 || brokerReinsurance.length < 2) {
      throw new HttpError(400, 'Reinsurance Panel and Broker Reinsurance are required.');
    }

    const targetBrokerageIncome =
      payload.targetBrokerageIncome !== undefined
        ? Number(payload.targetBrokerageIncome)
        : current.targetBrokerageIncome;
    const actualBrokerageIncome =
      payload.actualBrokerageIncome !== undefined
        ? Number(payload.actualBrokerageIncome)
        : current.actualBrokerageIncome;
    const requestedCapacityPct =
      payload.requestedCapacityPct !== undefined
        ? Number(payload.requestedCapacityPct)
        : current.requestedCapacityPct;
    const placedCapacityPct =
      payload.placedCapacityPct !== undefined
        ? Number(payload.placedCapacityPct)
        : current.placedCapacityPct;

    if (
      !Number.isFinite(targetBrokerageIncome) ||
      targetBrokerageIncome < 0 ||
      !Number.isFinite(actualBrokerageIncome) ||
      actualBrokerageIncome < 0 ||
      !Number.isFinite(requestedCapacityPct) ||
      requestedCapacityPct < 0 ||
      !Number.isFinite(placedCapacityPct) ||
      placedCapacityPct < 0
    ) {
      throw new HttpError(400, 'The brokerage income and capacity values must be valid numbers.');
    }

    const nextDealType: PlacementDealType =
      payload.dealType === 'Renewal' || payload.dealType === 'New'
        ? payload.dealType
        : current.dealType;

    // Prevent hijacking another teammate's claimed pool account on edit
    let nextPriorYearRefId = nextDealType === 'Renewal' ? current.priorYearRefId : undefined;
    if (nextDealType === 'Renewal' && !nextPriorYearRefId) {
      const normalized = accountInsured.toLowerCase();
      const matchingPool = this.state.priorYearRenewals.find(
        (r) => r.accountInsured.trim().toLowerCase() === normalized
      );
      if (matchingPool) {
        const existingClaim = this.state.placementDeals.find(
          (d) => d.id !== current.id && d.priorYearRefId === matchingPool.id
        );
        if (existingClaim) {
          throw new HttpError(
            409,
            `Akun renewal "${matchingPool.accountInsured}" sudah diambil oleh ${existingClaim.placementOwner}.`
          );
        }
        nextPriorYearRefId = matchingPool.id;
      }
    }

    const nextCurrency: PlacementCurrency =
      payload.currency && PLACEMENT_CURRENCIES.includes(payload.currency)
        ? payload.currency
        : current.currency ?? 'IDR';
    // Kurs manual: untuk IDR selalu dilepas; untuk mata uang lain, pakai input baru bila ada,
    // selain itu pertahankan kurs yang tersimpan.
    const nextIdrRate =
      nextCurrency === 'IDR'
        ? undefined
        : payload.idrRate !== undefined
          ? normalizeIdrRate(nextCurrency, payload.idrRate)
          : normalizeIdrRate(nextCurrency, current.idrRate);

    const updatedDeal: PlacementDealItem = {
      ...current,
      accountInsured,
      cedant,
      lineOfBusiness:
        payload.lineOfBusiness &&
        PLACEMENT_LINES_OF_BUSINESS.includes(payload.lineOfBusiness)
          ? payload.lineOfBusiness
          : current.lineOfBusiness ?? 'PAR',
      placementOwner:
        payload.placementOwner !== undefined
          ? String(payload.placementOwner).trim().slice(0, 120) || current.placementOwner
          : current.placementOwner,
      dealType: nextDealType,
      currency: nextCurrency,
      idrRate: nextIdrRate,
      targetBrokerageIncome: Math.round(targetBrokerageIncome),
      actualBrokerageIncome: Math.round(actualBrokerageIncome),
      requestedCapacityPct: roundTo(requestedCapacityPct, 1),
      placedCapacityPct: roundTo(placedCapacityPct, 1),
      reinsurancePanel,
      brokerReinsurance,
      status:
        payload.status === 'Bound' ||
        payload.status === 'In Progress' ||
        payload.status === 'Lost'
          ? payload.status
          : current.status,
      remarks:
        payload.remarks !== undefined
          ? String(payload.remarks).trim().slice(0, 500)
          : current.remarks,
      priorYearRefId: nextPriorYearRefId,
      poiStart:
        payload.poiStart !== undefined
          ? normalizePoiDate(payload.poiStart)
          : current.poiStart,
      poiEnd:
        payload.poiEnd !== undefined ? normalizePoiDate(payload.poiEnd) : current.poiEnd,
      // Edit oleh pemilik baris (karyawan / manager-diri-sendiri) mengembalikan status
      // verifikasi ke 'pending' → muncul "Perlu Verifikasi" di panel atasan.
      verificationStatus: isEditorTheOwner
        ? 'pending'
        : current.verificationStatus ?? 'verified',
      updatedAtIso: new Date().toISOString(),
    };

    const nextDeals = this.state.placementDeals.map((d) =>
      d.id === dealId ? updatedDeal : d
    );
    const {
      nextAssessments,
      primaryAssessment,
      updatedDivisionAssessments,
    } = this.recalculatePlacementQuarter(
      current.quarter,
      nextDeals,
      this.state.priorYearRenewals,
      this.state.priorYearRenewalOverrides,
      current.assessmentId
    );
    const enrichedPrior = this.getEnrichedPriorYearRenewals(
      this.state.priorYearRenewals,
      nextDeals
    );
    const poolStats = this.computePlacementPoolStatsByQuarter(nextDeals, enrichedPrior);

    this.saveState({
      ...this.state,
      placementDeals: nextDeals,
      priorYearRenewals: enrichedPrior,
      assessments: nextAssessments,
    });
    return {
      placementDeal: updatedDeal,
      assessment: primaryAssessment,
      priorYearRenewals: enrichedPrior,
      placementRenewalPoolStatsByQuarter: poolStats,
      updatedDivisionAssessments,
    };
  }

  public verifyPlacementDeal(
    actor: StoredUserRecord,
    dealId: string,
    verificationStatus: WorkLogVerificationStatus
  ): PlacementDealItem {
    if (actor.role !== 'hr' && actor.role !== 'manager') {
      throw new HttpError(403, 'Only a Manager or HR can verify placement evidence.');
    }
    const target = this.state.placementDeals.find((d) => d.id === dealId);
    if (!target) {
      throw new HttpError(404, 'The placement evidence row was not found.');
    }
    if (actor.role === 'manager' && !actor.assignedDivisionIds.includes(target.divisionId)) {
      throw new HttpError(403, 'You cannot verify evidence from another division.');
    }
    if (!['pending', 'verified', 'revision'].includes(verificationStatus)) {
      throw new HttpError(400, 'Invalid verification status.');
    }
    const updated: PlacementDealItem = {
      ...target,
      verificationStatus,
      updatedAtIso: new Date().toISOString(),
    };
    this.saveState({
      ...this.state,
      placementDeals: this.state.placementDeals.map((d) => (d.id === dealId ? updated : d)),
    });
    return updated;
  }

  public deletePlacementDeal(
    actor: StoredUserRecord,
    dealId: string
  ): {
    deletedId: string;
    assessment: QuarterlyAssessment | null;
    priorYearRenewals: PriorYearRenewalItem[];
    placementRenewalPoolStatsByQuarter: Partial<
      Record<Quarter, PlacementRenewalPoolQuarterStats>
    >;
    updatedDivisionAssessments: QuarterlyAssessment[];
  } {
    if (actor.role === 'director') {
      throw new HttpError(403, 'The Director account only has summary access.');
    }
    const targetDeal = this.state.placementDeals.find((d) => d.id === dealId);
    if (!targetDeal) {
      throw new HttpError(404, 'The placement evidence row was not found.');
    }
    if (!canUserMutateWorkLog(actor, targetDeal.divisionId, targetDeal.employeeId)) {
      throw new HttpError(403, 'You are not authorized to delete this placement evidence.');
    }
    const targetAsmt = this.state.assessments.find((a) => a.id === targetDeal.assessmentId);
    if (actor.role === 'employee' && targetAsmt?.status === 'approved') {
      throw new HttpError(403, 'The assessment has been approved by the Manager and is locked.');
    }

    const nextDeals = this.state.placementDeals.filter((d) => d.id !== dealId);
    const {
      nextAssessments,
      primaryAssessment,
      updatedDivisionAssessments,
    } = this.recalculatePlacementQuarter(
      targetDeal.quarter,
      nextDeals,
      this.state.priorYearRenewals,
      this.state.priorYearRenewalOverrides,
      targetDeal.assessmentId
    );
    const enrichedPrior = this.getEnrichedPriorYearRenewals(
      this.state.priorYearRenewals,
      nextDeals
    );
    const poolStats = this.computePlacementPoolStatsByQuarter(nextDeals, enrichedPrior);

    this.saveState({
      ...this.state,
      placementDeals: nextDeals,
      priorYearRenewals: enrichedPrior,
      assessments: nextAssessments,
    });
    return {
      deletedId: dealId,
      assessment: primaryAssessment,
      priorYearRenewals: enrichedPrior,
      placementRenewalPoolStatsByQuarter: poolStats,
      updatedDivisionAssessments,
    };
  }

  public addPriorYearRenewal(
    actor: StoredUserRecord,
    payload: {
      employeeId?: string;
      quarter?: Quarter;
      accountInsured: string;
      cedant: string;
      lineOfBusiness?: PlacementLineOfBusiness;
      currency?: PlacementCurrency;
      priorYearBrokerageIncome: number;
      placementOwner?: string;
      reinsurancePanel?: string;
      brokerReinsurance?: string;
      poiStart?: string;
      poiEnd?: string;
      isTbaPlaceholder?: boolean;
      remarks?: string;
    }
  ): {
    priorYearRenewal: PriorYearRenewalItem;
    assessment: QuarterlyAssessment | null;
    placementRenewalPoolStatsByQuarter: Partial<
      Record<Quarter, PlacementRenewalPoolQuarterStats>
    >;
    updatedDivisionAssessments: QuarterlyAssessment[];
  } {
    if (actor.role !== 'hr' && actor.role !== 'manager') {
      throw new HttpError(
        403,
        'Only a Placement Manager or HR can manage the prior-year Renewal pool.'
      );
    }
    if (actor.role === 'manager' && !actor.assignedDivisionIds.includes('div_placement')) {
      throw new HttpError(403, 'You are not authorized to change Placement division data.');
    }

    const accountInsured = String(payload.accountInsured || '').trim().slice(0, 200);
    const cedant = String(payload.cedant || '').trim().slice(0, 200);
    const brokerage = Number(payload.priorYearBrokerageIncome);
    if (accountInsured.length < 2 || cedant.length < 2) {
      throw new HttpError(400, 'The prior-year Account and Cedant are required.');
    }
    if (!Number.isFinite(brokerage) || brokerage < 0) {
      throw new HttpError(400, 'The prior-year brokerage income value is invalid.');
    }

    // Pool Renewal bersifat TAHUNAN: satu akun hanya boleh terdaftar sekali per tahun.
    const duplicate = this.state.priorYearRenewals.find(
      (r) =>
        r.divisionId === 'div_placement' &&
        r.accountInsured.trim().toLowerCase() === accountInsured.toLowerCase()
    );
    if (duplicate) {
      throw new HttpError(
        409,
        `Akun "${accountInsured}" sudah terdaftar di pool Renewal ${DEFAULT_YEAR - 1} (pool tahunan).`
      );
    }

    const lineOfBusiness: PlacementLineOfBusiness = PLACEMENT_LINES_OF_BUSINESS.includes(
      payload.lineOfBusiness as PlacementLineOfBusiness
    )
      ? (payload.lineOfBusiness as PlacementLineOfBusiness)
      : 'PAR';
    const currency: PlacementCurrency = PLACEMENT_CURRENCIES.includes(
      payload.currency as PlacementCurrency
    )
      ? (payload.currency as PlacementCurrency)
      : 'IDR';

    const now = new Date().toISOString();
    const created: PriorYearRenewalItem = {
      id: `pyren_pool_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      divisionId: 'div_placement',
      year: DEFAULT_YEAR - 1,
      accountInsured,
      cedant,
      lineOfBusiness,
      currency,
      priorYearBrokerageIncome: Math.round(brokerage),
      placementOwner:
        String(payload.placementOwner || 'Placement Team Pool').trim().slice(0, 120) ||
        'Placement Team Pool',
      reinsurancePanel:
        String(payload.reinsurancePanel || 'Reinsurance Panel TBA').trim().slice(0, 300),
      brokerReinsurance:
        String(payload.brokerReinsurance || 'PT Adhilintas Reinsurance Brokers')
          .trim()
          .slice(0, 200),
      poiStart: normalizePoiDate(payload.poiStart),
      poiEnd: normalizePoiDate(payload.poiEnd),
      isTbaPlaceholder: Boolean(payload.isTbaPlaceholder),
      remarks: String(payload.remarks || '').trim().slice(0, 400),
      claimedByEmployeeId: null,
      claimedByName: null,
      claimedDealId: null,
      claimedDealStatus: null,
      claimedAtIso: null,
      createdAtIso: now,
      updatedAtIso: now,
    };

    const nextPrior = [...this.state.priorYearRenewals, created];
    const {
      nextAssessments,
      primaryAssessment,
      updatedDivisionAssessments,
    } = this.recalculateAllPlacementQuarters(
      this.state.placementDeals,
      nextPrior,
      this.state.priorYearRenewalOverrides
    );
    const poolStats = this.computePlacementPoolStatsByQuarter(
      this.state.placementDeals,
      nextPrior
    );

    this.saveState({
      ...this.state,
      priorYearRenewals: nextPrior,
      assessments: nextAssessments,
    });
    return {
      priorYearRenewal: created,
      assessment: primaryAssessment,
      placementRenewalPoolStatsByQuarter: poolStats,
      updatedDivisionAssessments,
    };
  }

  public deletePriorYearRenewal(
    actor: StoredUserRecord,
    itemId: string
  ): {
    deletedId: string;
    assessment: QuarterlyAssessment | null;
    placementRenewalPoolStatsByQuarter: Partial<
      Record<Quarter, PlacementRenewalPoolQuarterStats>
    >;
    updatedDivisionAssessments: QuarterlyAssessment[];
  } {
    if (actor.role !== 'hr' && actor.role !== 'manager') {
      throw new HttpError(
        403,
        'Only a Placement Manager or HR can delete prior-year Renewal data.'
      );
    }
    if (actor.role === 'manager' && !actor.assignedDivisionIds.includes('div_placement')) {
      throw new HttpError(403, 'You are not authorized to change Placement division data.');
    }
    const target = this.state.priorYearRenewals.find((r) => r.id === itemId);
    if (!target) {
      throw new HttpError(404, 'The prior-year Renewal account data was not found.');
    }
    const activeClaim = this.state.placementDeals.find((d) => d.priorYearRefId === target.id);
    if (activeClaim) {
      throw new HttpError(
        409,
        `Akun "${target.accountInsured}" sedang diproses oleh ${activeClaim.placementOwner}. Hapus/ubah pipeline terkait terlebih dahulu.`
      );
    }

    const nextPrior = this.state.priorYearRenewals.filter((r) => r.id !== itemId);
    const {
      nextAssessments,
      primaryAssessment,
      updatedDivisionAssessments,
    } = this.recalculateAllPlacementQuarters(
      this.state.placementDeals,
      nextPrior,
      this.state.priorYearRenewalOverrides
    );
    const poolStats = this.computePlacementPoolStatsByQuarter(
      this.state.placementDeals,
      nextPrior
    );

    this.saveState({
      ...this.state,
      priorYearRenewals: nextPrior,
      assessments: nextAssessments,
    });
    return {
      deletedId: itemId,
      assessment: primaryAssessment,
      placementRenewalPoolStatsByQuarter: poolStats,
      updatedDivisionAssessments,
    };
  }

  public setPriorYearBaselineOverride(
    actor: StoredUserRecord,
    payload: {
      employeeId?: string;
      quarter?: Quarter;
      baselineCount: number | null;
    }
  ): {
    priorYearRenewalOverrides: Record<string, number>;
    assessment: QuarterlyAssessment | null;
    updatedDivisionAssessments: QuarterlyAssessment[];
  } {
    if (actor.role !== 'hr' && actor.role !== 'manager') {
      throw new HttpError(
        403,
        'Only a Placement Manager or HR can set the TBA baseline target.'
      );
    }
    if (actor.role === 'manager' && !actor.assignedDivisionIds.includes('div_placement')) {
      throw new HttpError(403, 'You are not authorized to set the Placement division baseline.');
    }

    // Baseline Renewal kini tahunan: kunci override tidak lagi per-kuartal.
    const key = getPriorYearBaselineKey(undefined, 'div_placement');
    const nextOverrides = { ...(this.state.priorYearRenewalOverrides ?? {}) };
    if (payload.baselineCount === null || payload.baselineCount === 0) {
      delete nextOverrides[key];
    } else {
      const parsed = Math.round(Number(payload.baselineCount));
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 10000) {
        throw new HttpError(400, 'The TBA baseline count must be between 1 and 10,000 accounts.');
      }
      nextOverrides[key] = parsed;
    }

    const {
      nextAssessments,
      primaryAssessment,
      updatedDivisionAssessments,
    } = this.recalculateAllPlacementQuarters(
      this.state.placementDeals,
      this.state.priorYearRenewals,
      nextOverrides
    );

    this.saveState({
      ...this.state,
      priorYearRenewalOverrides: nextOverrides,
      assessments: nextAssessments,
    });
    return {
      priorYearRenewalOverrides: nextOverrides,
      assessment: primaryAssessment,
      updatedDivisionAssessments,
    };
  }

  /**
   * Model A — menetapkan Target Brokerage Income TAHUNAN divisi Placement (per tahun).
   * Hanya Atasan Placement / HR. Target disimpan di objek divisi (data jsonb, tanpa
   * migrasi skema). Setelah di-set, seluruh penilaian Placement tahun tsb di-recalc
   * agar skor Brokerage Income Realization memakai akumulasi YTD ÷ target tahunan.
   */
  public setBrokerageAnnualTarget(
    actor: StoredUserRecord,
    payload: { year?: number; target: number | null }
  ): {
    brokerageAnnualTargets: Record<string, number>;
    divisionId: string;
    year: number;
    assessment: QuarterlyAssessment | null;
    updatedDivisionAssessments: QuarterlyAssessment[];
  } {
    if (actor.role !== 'hr' && actor.role !== 'manager') {
      throw new HttpError(
        403,
        'Only a Placement Manager or HR can set the annual Brokerage Income Target.'
      );
    }
    if (actor.role === 'manager' && !actor.assignedDivisionIds.includes('div_placement')) {
      throw new HttpError(403, 'You are not authorized to set the Placement division target.');
    }

    const year = Number.isFinite(Number(payload.year))
      ? Math.round(Number(payload.year))
      : DEFAULT_YEAR;
    if (year < 2000 || year > 2200) {
      throw new HttpError(400, 'Invalid target year.');
    }

    const plcDiv = this.state.divisions.find((d) => d.id === 'div_placement');
    if (!plcDiv) {
      throw new HttpError(404, 'Placement division not found.');
    }

    const yearKey = String(year);
    const nextTargets: Record<string, number> = { ...(plcDiv.brokerageAnnualTargets ?? {}) };
    if (payload.target === null || Number(payload.target) === 0) {
      delete nextTargets[yearKey];
    } else {
      const parsed = Math.round(Number(payload.target));
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1_000_000_000_000_000) {
        throw new HttpError(
          400,
          'The annual Brokerage Income Target must be a reasonable number >= 0.'
        );
      }
      nextTargets[yearKey] = parsed;
    }

    const nextDivisions = this.state.divisions.map((d) =>
      d.id === 'div_placement' ? { ...d, brokerageAnnualTargets: nextTargets } : d
    );
    const nextPlcDiv = nextDivisions.find((d) => d.id === 'div_placement')!;

    const updatedDivisionAssessments: QuarterlyAssessment[] = [];
    const nextAssessments = this.state.assessments.map((a) => {
      if (a.divisionId === 'div_placement' && a.year === year) {
        const recalc = recalculateAssessment(
          nextPlcDiv,
          a,
          this.state.workLogs,
          this.state.placementDeals,
          this.state.priorYearRenewals,
          this.state.priorYearRenewalOverrides
        );
        updatedDivisionAssessments.push(recalc);
        return recalc;
      }
      return a;
    });

    this.saveState({
      ...this.state,
      divisions: nextDivisions,
      assessments: nextAssessments,
    });

    return {
      brokerageAnnualTargets: nextTargets,
      divisionId: 'div_placement',
      year,
      assessment: updatedDivisionAssessments[0] ?? null,
      updatedDivisionAssessments,
    };
  }

  public async exportPlacementExcel(
    actor: StoredUserRecord,
    options: { quarter: Quarter; employeeId?: string; year?: number }
  ): Promise<{ filename: string; buffer: Buffer }> {
    const exportYear = options.year ?? DEFAULT_YEAR;
    if (actor.role === 'director') {
      throw new HttpError(403, 'The Director account only has summary access.');
    }
    if (actor.role === 'manager' && !actor.assignedDivisionIds.includes('div_placement')) {
      throw new HttpError(403, 'You do not have access to export the Placement division Excel.');
    }
    if (actor.role === 'employee') {
      const ownEmp = this.state.employees.find((e) => e.id === actor.assignedEmployeeId);
      if (!ownEmp || ownEmp.divisionId !== 'div_placement') {
        throw new HttpError(403, 'This Excel export is specific to Placement division staff.');
      }
      if (options.employeeId && options.employeeId !== ownEmp.id) {
        throw new HttpError(403, 'You can only download your own Placement data.');
      }
    }

    const plcDiv = this.state.divisions.find((d) => d.id === 'div_placement');
    const plc2 = plcDiv?.indicators.find((i) => i.id === 'plc_2');
    if (!plcDiv || !plc2) {
      throw new HttpError(404, 'The Placement indicator configuration was not found.');
    }

    const effectiveEmployeeId =
      actor.role === 'employee' ? actor.assignedEmployeeId ?? undefined : options.employeeId;

    const targetEmp = effectiveEmployeeId
      ? this.state.employees.find((e) => e.id === effectiveEmployeeId)
      : undefined;
    if (effectiveEmployeeId && (!targetEmp || targetEmp.divisionId !== 'div_placement')) {
      throw new HttpError(404, 'Placement employee not found.');
    }

    const deals = this.state.placementDeals.filter(
      (d) =>
        d.divisionId === 'div_placement' &&
        d.quarter === options.quarter &&
        d.year === exportYear &&
        (!effectiveEmployeeId || d.employeeId === effectiveEmployeeId)
    );

    // Pool Renewal bersifat tahunan → sertakan seluruh akun divisi (tidak disaring per kuartal).
    const priorYearRenewals = this.getEnrichedPriorYearRenewals().filter(
      (r) => r.divisionId === 'div_placement'
    );
    const poolStats = this.computePlacementPoolStatsByQuarter();
    const teamRenewalBoundCount = poolStats[options.quarter]?.teamRenewalBoundCount ?? 0;

    const scopeLabel = targetEmp ? targetEmp.name : 'All Placement Team';
    const buffer = await buildPlacementWorkbookBuffer({
      quarter: options.quarter,
      year: exportYear,
      scopeLabel,
      deals,
      priorYearRenewals,
      priorYearOverrides: this.state.priorYearRenewalOverrides ?? {},
      teamRenewalBoundCount,
      indicator: plc2,
      employees: this.state.employees.filter((e) => e.divisionId === 'div_placement'),
    });

    const safeScope = scopeLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
    const filename = `Placement_Weekly_Evidence_${safeScope}_${options.quarter}_${exportYear}.xlsx`;
    return { filename, buffer };
  }

  public updateHrAttendanceDetail(
    actor: StoredUserRecord,
    employeeId: string,
    quarter: Quarter,
    detail: QuarterlyAttendanceRecord,
    year: number = DEFAULT_YEAR
  ): QuarterlyAssessment {
    if (actor.role !== 'hr') {
      throw new HttpError(403, 'Only HR (Master) can change attendance data (#1).');
    }
    const emp = this.state.employees.find((e) => e.id === employeeId);
    if (!emp) {
      throw new HttpError(404, 'Employee not found.');
    }
    const div = this.state.divisions.find((d) => d.id === emp.divisionId);
    const asmt = this.state.assessments.find(
      (a) => a.employeeId === employeeId && a.quarter === quarter && a.year === year
    );
    if (!div || !asmt) {
      throw new HttpError(404, 'Quarterly assessment not found.');
    }
    const hrInd =
      div.indicators.find((i) => getIndicatorOwnerRole(i) === 'hr') ?? div.indicators[0];
    if (!hrInd) {
      throw new HttpError(400, 'HR indicator not found.');
    }

    const summary = calculateQuarterlyAttendanceSummary(detail);
    const updatedEntries = asmt.indicatorEntries.map((entry) =>
      entry.indicatorId === hrInd.id
        ? {
            ...entry,
            actualValue: summary.attendancePercent,
            attendanceDetail: detail,
          }
        : entry
    );

    const logsForOther = this.state.workLogs.filter(
      (l) => l.assessmentId === asmt.id && l.indicatorId !== hrInd.id
    );
    const recalculated = recalculateAssessment(
      div,
      {
        ...asmt,
        indicatorEntries: updatedEntries,
        updatedAtIso: new Date().toISOString(),
      },
      logsForOther,
      this.state.placementDeals,
      this.state.priorYearRenewals,
      this.state.priorYearRenewalOverrides
    );

    this.saveState({
      ...this.state,
      assessments: this.state.assessments.map((a) =>
        a.id === recalculated.id ? recalculated : a
      ),
    });
    return recalculated;
  }

  public updateQuarterPolicyMode(
    actor: StoredUserRecord,
    quarter: Quarter,
    policyMode: AttendancePolicyMode,
    year: number = DEFAULT_YEAR
  ): QuarterlyAssessment[] {
    if (actor.role !== 'hr') {
      throw new HttpError(403, 'Only HR (Master) can change the attendance policy.');
    }
    const divMap = new Map(this.state.divisions.map((d) => [d.id, d]));
    const updatedQuarter: QuarterlyAssessment[] = [];

    const nextAssessments = this.state.assessments.map((asmt) => {
      if (asmt.quarter !== quarter || asmt.year !== year) return asmt;
      const div = divMap.get(asmt.divisionId);
      if (!div) return asmt;
      const hrInd =
        div.indicators.find((i) => getIndicatorOwnerRole(i) === 'hr') ?? div.indicators[0];
      if (!hrInd) return asmt;

      const updatedEntries = asmt.indicatorEntries.map((entry) => {
        if (entry.indicatorId !== hrInd.id) return entry;
        const baseRecord =
          entry.attendanceDetail && entry.attendanceDetail.months.length === 3
            ? entry.attendanceDetail
            : buildDefaultAttendanceRecord(quarter, entry.actualValue, policyMode);
        const nextDetail: QuarterlyAttendanceRecord = { ...baseRecord, policyMode };
        const summary = calculateQuarterlyAttendanceSummary(nextDetail);
        return {
          ...entry,
          actualValue: summary.attendancePercent,
          attendanceDetail: nextDetail,
        };
      });

      const logsForOther = this.state.workLogs.filter(
        (l) => l.assessmentId === asmt.id && l.indicatorId !== hrInd.id
      );
      const recalculated = recalculateAssessment(
        div,
        {
          ...asmt,
          indicatorEntries: updatedEntries,
          updatedAtIso: new Date().toISOString(),
        },
        logsForOther,
        this.state.placementDeals,
        this.state.priorYearRenewals,
        this.state.priorYearRenewalOverrides
      );
      updatedQuarter.push(recalculated);
      return recalculated;
    });

    this.saveState({ ...this.state, assessments: nextAssessments });
    return updatedQuarter;
  }

  public syncCompanyAchievement(
    actor: StoredUserRecord,
    quarter: Quarter,
    companyActualPct: number,
    year: number = DEFAULT_YEAR
  ): QuarterlyAssessment[] {
    if (actor.role !== 'hr' && actor.role !== 'manager') {
      throw new HttpError(403, 'Only HR or a Manager can sync the target.');
    }
    const syncedAll = applyCompanyAchievementScore(
      this.state.assessments,
      this.state.divisions,
      this.state.workLogs,
      quarter,
      year,
      companyActualPct,
      this.state.placementDeals,
      this.state.priorYearRenewals,
      this.state.priorYearRenewalOverrides
    );
    const allowedDivIds = new Set(actor.assignedDivisionIds);
    const nextAssessments = this.state.assessments.map((orig, idx) => {
      if (actor.role === 'hr') return syncedAll[idx];
      if (allowedDivIds.has(orig.divisionId)) return syncedAll[idx];
      return orig;
    });
    this.saveState({ ...this.state, assessments: nextAssessments });
    return actor.role === 'hr'
      ? nextAssessments
      : nextAssessments.filter((a) => allowedDivIds.has(a.divisionId));
  }

  public createEmployee(
    actor: StoredUserRecord,
    payload: { name: string; roleTitle: string; divisionId: string }
  ): { employee: EmployeeRecord; assessments: QuarterlyAssessment[] } {
    if (actor.role !== 'hr' && actor.role !== 'manager') {
      throw new HttpError(403, 'You are not authorized to add an employee.');
    }
    if (
      actor.role === 'manager' &&
      !actor.assignedDivisionIds.includes(payload.divisionId)
    ) {
      throw new HttpError(403, 'You can only add employees to your own division.');
    }
    const div = this.state.divisions.find((d) => d.id === payload.divisionId);
    if (!div) {
      throw new HttpError(404, 'Division not found.');
    }
    const cleanName = String(payload.name || '').trim().slice(0, 120);
    const cleanRoleTitle = String(payload.roleTitle || '').trim().slice(0, 120);
    if (cleanName.length < 2 || cleanRoleTitle.length < 2) {
      throw new HttpError(400, 'The employee name and position must be at least 2 characters.');
    }

    const empId = `emp_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const newEmp: EmployeeRecord = {
      id: empId,
      name: cleanName,
      roleTitle: cleanRoleTitle,
      divisionId: div.id,
      divisionName: div.name,
      status: 'active',
    };

    // Karyawan baru mendapat kerangka penilaian di SETIAP tahun yang sudah dibuka,
    // bukan hanya DEFAULT_YEAR, agar panel per-tahun tetap konsisten.
    const targetYears = this.computeAvailableYears();
    const newAssessments: QuarterlyAssessment[] = targetYears.flatMap((year) =>
      QUARTERS.map((q) => {
        const base: QuarterlyAssessment = {
          id: `asmt_${empId}_${year}_${q}`,
          employeeId: empId,
          divisionId: div.id,
          quarter: q,
          year,
          indicatorEntries: div.indicators.map((ind) => ({
            indicatorId: ind.id,
            actualValue: ind.inputMode === 'checklist' ? 0 : ind.defaultTargetValue,
            targetValue:
              ind.inputMode === 'checklist'
                ? ind.checklistCriteria?.length || 1
                : ind.defaultTargetValue,
            checkedCriteriaIndices: [],
            objectiveScore: 0,
            weightedScore: 0,
            feedbackAtasan: '',
          })),
          totalScore: 0,
          ratingCategory: 'Poor',
          managerNote: '',
          status: 'draft',
          updatedAtIso: new Date().toISOString(),
        };
        return recalculateAssessment(div, base, []);
      })
    );

    this.saveState({
      ...this.state,
      employees: [...this.state.employees, newEmp],
      assessments: [...this.state.assessments, ...newAssessments],
    });
    return { employee: newEmp, assessments: newAssessments };
  }

  public saveDivisionTemplate(
    actor: StoredUserRecord,
    updatedDiv: DivisionTemplate
  ): { division: DivisionTemplate; assessments: QuarterlyAssessment[] } {
    if (actor.role !== 'hr') {
      throw new HttpError(403, 'Only HR (Master) can change the division weight template.');
    }
    const exists = this.state.divisions.some((d) => d.id === updatedDiv.id);
    if (!exists) {
      throw new HttpError(404, 'Division not found.');
    }
    const weightCheck = validateDivisionWeights(updatedDiv.indicators);
    if (!weightCheck.valid) {
      throw new HttpError(
        400,
        `Total bobot indikator harus 100% (saat ini ${weightCheck.totalWeight}%).`
      );
    }

    const nextDivisions = this.state.divisions.map((d) =>
      d.id === updatedDiv.id ? updatedDiv : d
    );
    const nextAssessments = this.state.assessments.map((a) =>
      a.divisionId === updatedDiv.id
        ? recalculateAssessment(
            updatedDiv,
            a,
            this.state.workLogs,
            this.state.placementDeals,
            this.state.priorYearRenewals,
            this.state.priorYearRenewalOverrides
          )
        : a
    );
    this.saveState({
      ...this.state,
      divisions: nextDivisions,
      assessments: nextAssessments,
    });
    return { division: updatedDiv, assessments: nextAssessments };
  }

  public listUsers(actor: StoredUserRecord): UserAccountPublic[] {
    if (actor.role !== 'hr') {
      throw new HttpError(403, 'Only HR (Master) can view the account list.');
    }
    return this.state.users.map(toPublicUser);
  }

  public createUserAccount(
    actor: StoredUserRecord,
    payload: {
      username: string;
      displayName: string;
      role: PortalRole;
      assignedDivisionIds?: string[];
      assignedEmployeeId?: string | null;
      password: string;
    }
  ): UserAccountPublic {
    if (actor.role !== 'hr') {
      throw new HttpError(403, 'Only HR (Master) can create a new account.');
    }
    const cleanUsername = normalizeUsername(payload.username);
    const cleanName = String(payload.displayName || '').trim().slice(0, 120);
    if (cleanUsername.length < 2 || cleanName.length < 2) {
      throw new HttpError(400, 'The username and display name must be at least 2 characters.');
    }
    if (!payload.password || payload.password.length < 6) {
      throw new HttpError(400, 'The password must be at least 6 characters.');
    }
    if (!['hr', 'director', 'manager', 'employee'].includes(payload.role)) {
      throw new HttpError(400, 'Invalid role.');
    }
    if (this.state.users.some((u) => u.username === cleanUsername)) {
      throw new HttpError(409, `Username "${cleanUsername}" sudah terdaftar.`);
    }

    const validDivIds = new Set(this.state.divisions.map((d) => d.id));
    const assignedDivisionIds =
      payload.role === 'manager'
        ? (payload.assignedDivisionIds ?? []).filter((id) => validDivIds.has(id))
        : [];
    if (payload.role === 'manager' && assignedDivisionIds.length === 0) {
      throw new HttpError(400, 'A Division Manager must select at least 1 managed division.');
    }

    const assignedEmployeeId =
      payload.role === 'employee' || payload.role === 'manager'
        ? payload.assignedEmployeeId ?? null
        : null;
    if (
      payload.role === 'employee' &&
      (!assignedEmployeeId ||
        !this.state.employees.some((e) => e.id === assignedEmployeeId))
    ) {
      throw new HttpError(400, 'An Employee account must be linked to an employee profile.');
    }
    if (
      payload.role === 'manager' &&
      assignedEmployeeId &&
      !this.state.employees.some((e) => e.id === assignedEmployeeId)
    ) {
      throw new HttpError(400, 'The linked employee profile was not found.');
    }

    const created: StoredUserRecord = {
      id: `usr_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      username: cleanUsername,
      displayName: cleanName,
      role: payload.role,
      assignedDivisionIds,
      assignedEmployeeId,
      isActive: true,
      passwordHash: hashPassword(payload.password),
      createdAtIso: new Date().toISOString(),
    };
    this.saveState({ ...this.state, users: [...this.state.users, created] });
    return toPublicUser(created);
  }

  public updateUserAccount(
    actor: StoredUserRecord,
    userId: string,
    payload: {
      username?: string;
      displayName?: string;
      role?: PortalRole;
      assignedDivisionIds?: string[];
      assignedEmployeeId?: string | null;
      isActive?: boolean;
      newPassword?: string;
    }
  ): UserAccountPublic {
    if (actor.role !== 'hr') {
      throw new HttpError(403, 'Only HR (Master) can change account access.');
    }
    const target = this.state.users.find((u) => u.id === userId);
    if (!target) {
      throw new HttpError(404, 'Account not found.');
    }

    let nextUsername = target.username;
    if (payload.username !== undefined) {
      const cleanUsername = normalizeUsername(payload.username);
      if (cleanUsername.length < 2) {
        throw new HttpError(400, 'The username must be at least 2 alphanumeric characters.');
      }
      if (
        cleanUsername !== target.username &&
        this.state.users.some((u) => u.id !== target.id && u.username === cleanUsername)
      ) {
        throw new HttpError(409, `Username "${cleanUsername}" is already used by another account.`);
      }
      nextUsername = cleanUsername;
    }
    if (target.id === 'usr_hr_master' && payload.isActive === false) {
      throw new HttpError(400, 'The primary HR Master account cannot be deactivated.');
    }
    if (
      target.id === 'usr_hr_master' &&
      isEnvMasterOverrideActive() &&
      payload.newPassword !== undefined &&
      payload.newPassword.length > 0
    ) {
      throw new HttpError(
        409,
        'Password HR Master dikelola melalui Secrets environment (HR_MASTER_PASSWORD).'
      );
    }
    if (payload.newPassword !== undefined && payload.newPassword.length > 0 && payload.newPassword.length < 6) {
      throw new HttpError(400, 'The new password must be at least 6 characters.');
    }

    const nextRole =
      payload.role && ['hr', 'director', 'manager', 'employee'].includes(payload.role)
        ? payload.role
        : target.role;
    const validDivIds = new Set(this.state.divisions.map((d) => d.id));
    const nextDivisionIds =
      nextRole === 'manager'
        ? (payload.assignedDivisionIds ?? target.assignedDivisionIds).filter((id) =>
            validDivIds.has(id)
          )
        : [];
    if (nextRole === 'manager' && nextDivisionIds.length === 0) {
      throw new HttpError(400, 'A Division Manager must have at least 1 division.');
    }

    const nextEmpId =
      nextRole === 'employee' || nextRole === 'manager'
        ? payload.assignedEmployeeId !== undefined
          ? payload.assignedEmployeeId
          : target.assignedEmployeeId
        : null;
    if (
      nextRole === 'employee' &&
      (!nextEmpId || !this.state.employees.some((e) => e.id === nextEmpId))
    ) {
      throw new HttpError(400, 'An Employee account must be linked to an employee profile.');
    }
    if (
      nextRole === 'manager' &&
      nextEmpId &&
      !this.state.employees.some((e) => e.id === nextEmpId)
    ) {
      throw new HttpError(400, 'The linked employee profile was not found.');
    }

    const updated: StoredUserRecord = {
      ...target,
      username: nextUsername,
      displayName: payload.displayName
        ? payload.displayName.trim().slice(0, 120)
        : target.displayName,
      role: nextRole,
      assignedDivisionIds: nextDivisionIds,
      assignedEmployeeId: nextEmpId,
      isActive: typeof payload.isActive === 'boolean' ? payload.isActive : target.isActive,
      passwordHash:
        payload.newPassword && payload.newPassword.length >= 6
          ? hashPassword(payload.newPassword)
          : target.passwordHash,
    };

    this.saveState({
      ...this.state,
      users: this.state.users.map((u) => (u.id === userId ? updated : u)),
    });
    return toPublicUser(updated);
  }
}

export class HttpError extends Error {
  public statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}
