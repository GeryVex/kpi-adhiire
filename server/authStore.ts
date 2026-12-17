import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSeedAssessmentsAndLogs,
  DEFAULT_YEAR,
  SEED_DIVISIONS,
  SEED_EMPLOYEES,
  SEED_PLACEMENT_TEMPLATES,
} from '../src/data/seedData.ts';
import type {
  AssessmentStatus,
  AttendancePolicyMode,
  DivisionTemplate,
  EmployeeRecord,
  PlacementCurrency,
  PlacementDealItem,
  PlacementDealStatus,
  PlacementDealType,
  PlacementLineOfBusiness,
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

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STATE_FILE = path.join(DATA_DIR, 'kpi-server-state.json');

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32);

function getSessionSecretKey(): Buffer {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  return EPHEMERAL_SESSION_SECRET;
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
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
      displayName: 'Erica Gabrielle (CFO)',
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
      displayName: 'Syah Putra Muhamad Iqbal',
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
      displayName: 'Juwita Saputri',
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
      displayName: 'Elisha Lydia Sagara',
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
      displayName: 'Ade Muhammad Syarif',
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

  constructor(options: { persistToDisk?: boolean; initialState?: ServerStateSnapshot } = {}) {
    this.persistToDisk = options.persistToDisk ?? true;
    if (options.initialState) {
      this.state = options.initialState;
    } else {
      this.state = this.loadOrSeedState();
    }
  }

  private loadOrSeedState(): ServerStateSnapshot {
    if (this.persistToDisk && fs.existsSync(STATE_FILE)) {
      try {
        const raw = fs.readFileSync(STATE_FILE, 'utf8');
        const parsed = JSON.parse(raw) as ServerStateSnapshot;
        if (
          Array.isArray(parsed.divisions) &&
          Array.isArray(parsed.employees) &&
          Array.isArray(parsed.assessments) &&
          Array.isArray(parsed.users)
        ) {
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
                  (r) => !HEAD_AND_SUPERVISOR_IDS.has(r.employeeId)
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
            const needsPriorYearSeed =
              !Array.isArray(parsed.priorYearRenewals) ||
              nextSnapshot.priorYearRenewals.length === 0;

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

              const nextDeals: PlacementDealItem[] = rawDeals.map((d) => {
                const tpl = templateByAccount.get(d.accountInsured);
                return {
                  ...d,
                  lineOfBusiness: d.lineOfBusiness ?? tpl?.lineOfBusiness ?? 'PAR',
                  currency: d.currency ?? tpl?.currency ?? 'IDR',
                  reinsurancePanel:
                    d.reinsurancePanel ?? tpl?.reinsurancePanel ?? 'Panel Reasuransi TBA',
                  brokerReinsurance:
                    d.brokerReinsurance ??
                    tpl?.brokerReinsurance ??
                    'PT Adhilintas Reinsurance Brokers',
                };
              });

              const nextPriorRenewals = needsPriorYearSeed
                ? seededPriorRenewals.filter((r) => validEmpIds.has(r.employeeId))
                : nextSnapshot.priorYearRenewals;

              const upgradedPlcDiv = upgradedDivisions.find((d) => d.id === 'div_placement')!;
              const upgradedAssessments = nextSnapshot.assessments.map((a) =>
                a.divisionId === 'div_placement'
                  ? recalculateAssessment(
                      upgradedPlcDiv,
                      a,
                      cleanedWorkLogs,
                      nextDeals,
                      nextPriorRenewals,
                      nextSnapshot.priorYearRenewalOverrides
                    )
                  : a
              );

              nextSnapshot = {
                ...nextSnapshot,
                divisions: upgradedDivisions,
                workLogs: cleanedWorkLogs,
                placementDeals: nextDeals,
                priorYearRenewals: nextPriorRenewals,
                assessments: upgradedAssessments,
              };
              mutated = true;
            }

            if (mutated) {
              this.saveState(nextSnapshot);
            }
            return nextSnapshot;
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
          this.saveState(migrated);
          return migrated;
        }
      } catch {
        // Re-seed if corrupted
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
    this.saveState(fresh);
    return fresh;
  }

  private saveState(nextState: ServerStateSnapshot = this.state): void {
    this.state = nextState;
    if (!this.persistToDisk) return;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(this.state, null, 2), 'utf8');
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
        'Akun HR Master sudah diklaim. Silakan masuk melalui form login.'
      );
    }

    const cleanUsername = normalizeUsername(input.username || 'hr');
    const cleanName = (input.displayName || 'HR Master').trim().slice(0, 100);
    if (cleanUsername.length < 2) {
      throw new HttpError(400, 'Username HR minimal 2 karakter huruf/angka.');
    }
    if (!input.password || input.password.length < 6) {
      throw new HttpError(400, 'Password minimal 6 karakter.');
    }

    const existingConflict = this.state.users.some(
      (u) => u.id !== 'usr_hr_master' && u.username === cleanUsername
    );
    if (existingConflict) {
      throw new HttpError(409, 'Username sudah digunakan akun lain.');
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
      throw new HttpError(400, 'Username dan password wajib diisi.');
    }

    const matched = this.state.users.find((u) => u.username === cleanUsername);
    if (!matched || !matched.isActive) {
      throw new HttpError(401, 'Username atau password salah.');
    }

    let valid = false;
    if (matched.role === 'hr' && matched.id === 'usr_hr_master' && isEnvMasterOverrideActive()) {
      valid = verifyEnvMasterPassword(password);
    } else {
      valid = verifyPassword(password, matched.passwordHash);
    }

    if (!valid) {
      throw new HttpError(401, 'Username atau password salah, atau akun belum diaktifkan HR.');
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

    if (user.role === 'director') {
      // Director strictly sees summary data across divisions — zero individual employee records or logs
      const quarterSummaries = Object.fromEntries(
        QUARTERS.map((q) => [
          q,
          computeDivisionSummaries(
            this.state.divisions,
            this.state.employees,
            this.state.assessments,
            q,
            DEFAULT_YEAR
          ),
        ])
      );
      const quarterTrendsByDiv: Record<string, ReturnType<typeof computeQuarterlyTrend>> = {
        all: computeQuarterlyTrend(this.state.assessments, DEFAULT_YEAR, 'all'),
      };
      for (const div of this.state.divisions) {
        quarterTrendsByDiv[div.id] = computeQuarterlyTrend(
          this.state.assessments,
          DEFAULT_YEAR,
          div.id
        );
      }

      const workLogCountsByQuarterAndDiv: Record<string, Record<string, number>> = {};
      for (const q of QUARTERS) {
        const byDiv: Record<string, number> = { all: 0 };
        for (const log of this.state.workLogs) {
          if (log.quarter === q && log.year === DEFAULT_YEAR) {
            byDiv.all = (byDiv.all || 0) + 1;
            byDiv[log.divisionId] = (byDiv[log.divisionId] || 0) + 1;
          }
        }
        for (const deal of this.state.placementDeals) {
          if (deal.quarter === q && deal.year === DEFAULT_YEAR) {
            byDiv.all = (byDiv.all || 0) + 1;
            byDiv[deal.divisionId] = (byDiv[deal.divisionId] || 0) + 1;
          }
        }
        workLogCountsByQuarterAndDiv[q] = byDiv;
      }

      return {
        user: toPublicUser(user),
        divisions: visibleDivisions,
        employees: [] as EmployeeRecord[],
        assessments: [] as QuarterlyAssessment[],
        workLogs: [] as WorkLogItem[],
        placementDeals: [] as PlacementDealItem[],
        priorYearRenewals: [] as PriorYearRenewalItem[],
        priorYearRenewalOverrides: {} as Record<string, number>,
        users: [] as UserAccountPublic[],
        directorSummary: {
          quarterSummaries,
          quarterTrendsByDiv,
          workLogCountsByQuarterAndDiv,
        },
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

    const scopedPriorYearRenewals =
      user.role === 'hr'
        ? this.state.priorYearRenewals
        : user.role === 'manager'
          ? this.state.priorYearRenewals.filter((r) => visibleDivIds.has(r.divisionId))
          : this.state.priorYearRenewals.filter((r) => visibleEmpIds.has(r.employeeId));

    const scopedOverrides: Record<string, number> = {};
    for (const [key, val] of Object.entries(this.state.priorYearRenewalOverrides ?? {})) {
      const empId = key.replace(/_Q[1-4]$/, '');
      if (user.role === 'hr' || visibleEmpIds.has(empId)) {
        scopedOverrides[key] = val;
      }
    }

    return {
      user: toPublicUser(user),
      divisions: visibleDivisions,
      employees: visibleEmployees,
      assessments: scopedAssessments,
      workLogs: scopedWorkLogs,
      placementDeals: scopedPlacementDeals,
      priorYearRenewals: scopedPriorYearRenewals,
      priorYearRenewalOverrides: scopedOverrides,
      users: user.role === 'hr' ? this.state.users.map(toPublicUser) : [],
      directorSummary: null,
    };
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
      throw new HttpError(403, 'Akun Direktur hanya memiliki akses ringkasan.');
    }
    const current = this.state.assessments.find((a) => a.id === assessmentId);
    if (!current) {
      throw new HttpError(404, 'Penilaian KPI tidak ditemukan.');
    }
    const emp = this.state.employees.find((e) => e.id === current.employeeId);
    if (!emp || !canUserAccessEmployee(actor, emp)) {
      throw new HttpError(403, 'Anda tidak memiliki akses ke penilaian karyawan ini.');
    }
    const division = this.state.divisions.find((d) => d.id === current.divisionId);
    if (!division) {
      throw new HttpError(404, 'Divisi tidak ditemukan.');
    }

    const isSelfAssessment =
      actor.role === 'manager' && actor.assignedEmployeeId === current.employeeId;

    if (actor.role === 'employee' || isSelfAssessment) {
      if (current.status === 'approved') {
        throw new HttpError(403, 'Penilaian sudah disetujui atasan dan terkunci.');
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
      throw new HttpError(403, 'Penilaian yang sudah disetujui hanya dapat diubah HR Master.');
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
      throw new HttpError(403, 'Akun Direktur hanya memiliki akses ringkasan.');
    }
    if (!canUserMutateWorkLog(actor, payload.divisionId, payload.employeeId)) {
      throw new HttpError(403, 'Anda tidak berwenang menambahkan bukti untuk karyawan ini.');
    }

    const assessment = this.state.assessments.find((a) => a.id === payload.assessmentId);
    const division = this.state.divisions.find((d) => d.id === payload.divisionId);
    if (!assessment || !division || assessment.employeeId !== payload.employeeId) {
      throw new HttpError(404, 'Target penilaian KPI tidak ditemukan.');
    }
    const ind = division.indicators.find((i) => i.id === payload.indicatorId);
    if (!ind) {
      throw new HttpError(404, 'Indikator KPI tidak ditemukan.');
    }
    const isSelfUpload =
      actor.role === 'manager' && actor.assignedEmployeeId === payload.employeeId;

    if (actor.role === 'employee' || isSelfUpload) {
      if (assessment.status === 'approved') {
        throw new HttpError(403, 'Penilaian sudah disetujui atasan dan terkunci.');
      }
      if (getIndicatorOwnerRole(ind) !== 'employee') {
        throw new HttpError(403, 'Hanya dapat meng-upload bukti untuk Indikator #2.');
      }
    }

    const cleanTitle = String(payload.title || '').trim().slice(0, 200);
    const actualNum = Number(payload.metricActual);
    const targetNum = Number(payload.metricTarget);
    const urlCheck = sanitizeHttpsUrl(String(payload.attachmentUrl || ''));
    if (cleanTitle.length < 3) {
      throw new HttpError(400, 'Judul pekerjaan minimal 3 karakter.');
    }
    if (!Number.isFinite(actualNum) || actualNum < 0 || !Number.isFinite(targetNum) || targetNum <= 0) {
      throw new HttpError(400, 'Nilai realisasi dan target harus berupa angka valid.');
    }
    if (!urlCheck.valid) {
      throw new HttpError(400, 'Tautan dokumen harus diawali https:// yang valid.');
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
      throw new HttpError(403, 'Akun Direktur hanya memiliki akses ringkasan.');
    }
    const targetLog = this.state.workLogs.find((l) => l.id === logId);
    if (!targetLog) {
      throw new HttpError(404, 'Bukti kerja tidak ditemukan.');
    }
    if (!canUserMutateWorkLog(actor, targetLog.divisionId, targetLog.employeeId)) {
      throw new HttpError(403, 'Anda tidak berwenang menghapus bukti kerja ini.');
    }
    const targetAsmt = this.state.assessments.find((a) => a.id === targetLog.assessmentId);
    if (actor.role === 'employee' && targetAsmt?.status === 'approved') {
      throw new HttpError(403, 'Penilaian sudah disetujui atasan dan terkunci.');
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
      throw new HttpError(403, 'Hanya Atasan atau HR yang dapat memverifikasi bukti kerja.');
    }
    const target = this.state.workLogs.find((l) => l.id === logId);
    if (!target) {
      throw new HttpError(404, 'Bukti kerja tidak ditemukan.');
    }
    if (
      actor.role === 'manager' &&
      !actor.assignedDivisionIds.includes(target.divisionId)
    ) {
      throw new HttpError(403, 'Anda tidak dapat memverifikasi bukti divisi lain.');
    }
    if (actor.role === 'manager' && actor.assignedEmployeeId === target.employeeId) {
      throw new HttpError(403, 'Anda tidak dapat memverifikasi bukti kerja Anda sendiri.');
    }
    if (!['pending', 'verified', 'revision'].includes(verificationStatus)) {
      throw new HttpError(400, 'Status verifikasi tidak valid.');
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
      targetBrokerageIncome: number;
      actualBrokerageIncome: number;
      requestedCapacityPct: number;
      placedCapacityPct: number;
      reinsurancePanel?: string;
      brokerReinsurance?: string;
      status: PlacementDealStatus;
      remarks?: string;
      priorYearRefId?: string;
    }
  ): { placementDeal: PlacementDealItem; assessment: QuarterlyAssessment } {
    if (actor.role === 'director') {
      throw new HttpError(403, 'Akun Direktur hanya memiliki akses ringkasan.');
    }
    if (!canUserMutateWorkLog(actor, payload.divisionId, payload.employeeId)) {
      throw new HttpError(403, 'Anda tidak berwenang menambahkan bukti placement ini.');
    }

    const assessment = this.state.assessments.find((a) => a.id === payload.assessmentId);
    const division = this.state.divisions.find((d) => d.id === payload.divisionId);
    const employee = this.state.employees.find((e) => e.id === payload.employeeId);
    if (!assessment || !division || !employee || assessment.employeeId !== payload.employeeId) {
      throw new HttpError(404, 'Data penilaian Placement tidak ditemukan.');
    }
    if (division.id !== 'div_placement') {
      throw new HttpError(400, 'Tabel bukti Placement khusus untuk divisi Placement.');
    }
    const ind = division.indicators.find((i) => i.id === payload.indicatorId);
    if (!ind || ind.id !== 'plc_2') {
      throw new HttpError(404, 'Indikator Placement #2 tidak ditemukan.');
    }
    if (actor.role === 'employee' && assessment.status === 'approved') {
      throw new HttpError(403, 'Penilaian sudah disetujui atasan dan terkunci.');
    }

    const accountInsured = String(payload.accountInsured || '').trim().slice(0, 200);
    const cedant = String(payload.cedant || '').trim().slice(0, 200);
    const lineOfBusiness: PlacementLineOfBusiness = PLACEMENT_LINES_OF_BUSINESS.includes(
      payload.lineOfBusiness as PlacementLineOfBusiness
    )
      ? (payload.lineOfBusiness as PlacementLineOfBusiness)
      : 'PAR';
    const placementOwner = String(payload.placementOwner || employee.name).trim().slice(0, 120);
    const dealType: PlacementDealType = payload.dealType === 'Renewal' ? 'Renewal' : 'New';
    const currency: PlacementCurrency = PLACEMENT_CURRENCIES.includes(
      payload.currency as PlacementCurrency
    )
      ? (payload.currency as PlacementCurrency)
      : 'IDR';
    const status: PlacementDealStatus =
      payload.status === 'Bound' || payload.status === 'Lost' ? payload.status : 'In Progress';
    const targetBrokerageIncome = Number(payload.targetBrokerageIncome);
    const actualBrokerageIncome = Number(payload.actualBrokerageIncome);
    const requestedCapacityPct = Number(payload.requestedCapacityPct);
    const placedCapacityPct = Number(payload.placedCapacityPct);
    const reinsurancePanel = String(payload.reinsurancePanel || '').trim().slice(0, 300);
    const brokerReinsurance = String(payload.brokerReinsurance || '').trim().slice(0, 200);

    if (accountInsured.length < 2 || cedant.length < 2) {
      throw new HttpError(400, 'Account / Insured dan Cedant wajib diisi.');
    }
    if (reinsurancePanel.length < 2) {
      throw new HttpError(400, 'Reinsurance Panel wajib diisi.');
    }
    if (brokerReinsurance.length < 2) {
      throw new HttpError(400, 'Broker Reinsurance wajib diisi.');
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
      throw new HttpError(400, 'Nilai brokerage income dan persentase kapasitas harus valid.');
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
      targetBrokerageIncome: Math.round(targetBrokerageIncome),
      actualBrokerageIncome: Math.round(actualBrokerageIncome),
      requestedCapacityPct: roundTo(requestedCapacityPct, 1),
      placedCapacityPct: roundTo(placedCapacityPct, 1),
      reinsurancePanel,
      brokerReinsurance,
      status,
      remarks: String(payload.remarks || '').trim().slice(0, 500),
      priorYearRefId:
        typeof payload.priorYearRefId === 'string' && payload.priorYearRefId.trim()
          ? payload.priorYearRefId.trim().slice(0, 120)
          : undefined,
      verificationStatus:
        actor.role === 'manager' || actor.role === 'hr' ? 'verified' : 'pending',
      createdAtIso: now,
      updatedAtIso: now,
    };

    const nextDeals = [...this.state.placementDeals, newDeal];
    const recalculated = recalculateAssessment(
      division,
      assessment,
      this.state.workLogs,
      nextDeals,
      this.state.priorYearRenewals,
      this.state.priorYearRenewalOverrides
    );
    const nextAssessments = this.state.assessments.map((a) =>
      a.id === recalculated.id ? recalculated : a
    );
    this.saveState({
      ...this.state,
      placementDeals: nextDeals,
      assessments: nextAssessments,
    });
    return { placementDeal: newDeal, assessment: recalculated };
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
      targetBrokerageIncome: number;
      actualBrokerageIncome: number;
      requestedCapacityPct: number;
      placedCapacityPct: number;
      reinsurancePanel: string;
      brokerReinsurance: string;
      status: PlacementDealStatus;
      remarks: string;
    }>
  ): { placementDeal: PlacementDealItem; assessment: QuarterlyAssessment | null } {
    if (actor.role === 'director') {
      throw new HttpError(403, 'Akun Direktur hanya memiliki akses ringkasan.');
    }
    const current = this.state.placementDeals.find((d) => d.id === dealId);
    if (!current) {
      throw new HttpError(404, 'Baris bukti placement tidak ditemukan.');
    }
    if (!canUserMutateWorkLog(actor, current.divisionId, current.employeeId)) {
      throw new HttpError(403, 'Anda tidak berwenang mengubah bukti placement ini.');
    }
    const targetAsmt = this.state.assessments.find((a) => a.id === current.assessmentId);
    if (actor.role === 'employee' && targetAsmt?.status === 'approved') {
      throw new HttpError(403, 'Penilaian sudah disetujui atasan dan terkunci.');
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
      throw new HttpError(400, 'Account / Insured dan Cedant wajib diisi.');
    }
    if (reinsurancePanel.length < 2 || brokerReinsurance.length < 2) {
      throw new HttpError(400, 'Reinsurance Panel dan Broker Reinsurance wajib diisi.');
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
      throw new HttpError(400, 'Nilai brokerage income dan kapasitas harus berupa angka valid.');
    }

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
      dealType:
        payload.dealType === 'Renewal' || payload.dealType === 'New'
          ? payload.dealType
          : current.dealType,
      currency:
        payload.currency && PLACEMENT_CURRENCIES.includes(payload.currency)
          ? payload.currency
          : current.currency ?? 'IDR',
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
      verificationStatus:
        actor.role === 'employee' ? 'pending' : current.verificationStatus ?? 'verified',
      updatedAtIso: new Date().toISOString(),
    };

    const nextDeals = this.state.placementDeals.map((d) =>
      d.id === dealId ? updatedDeal : d
    );
    const targetDiv = this.state.divisions.find((d) => d.id === current.divisionId);
    let recalculated: QuarterlyAssessment | null = null;
    let nextAssessments = this.state.assessments;
    if (targetAsmt && targetDiv) {
      recalculated = recalculateAssessment(
        targetDiv,
        targetAsmt,
        this.state.workLogs,
        nextDeals,
        this.state.priorYearRenewals,
        this.state.priorYearRenewalOverrides
      );
      nextAssessments = this.state.assessments.map((a) =>
        a.id === recalculated!.id ? recalculated! : a
      );
    }

    this.saveState({
      ...this.state,
      placementDeals: nextDeals,
      assessments: nextAssessments,
    });
    return { placementDeal: updatedDeal, assessment: recalculated };
  }

  public verifyPlacementDeal(
    actor: StoredUserRecord,
    dealId: string,
    verificationStatus: WorkLogVerificationStatus
  ): PlacementDealItem {
    if (actor.role !== 'hr' && actor.role !== 'manager') {
      throw new HttpError(403, 'Hanya Atasan atau HR yang dapat memverifikasi bukti placement.');
    }
    const target = this.state.placementDeals.find((d) => d.id === dealId);
    if (!target) {
      throw new HttpError(404, 'Baris bukti placement tidak ditemukan.');
    }
    if (actor.role === 'manager' && !actor.assignedDivisionIds.includes(target.divisionId)) {
      throw new HttpError(403, 'Anda tidak dapat memverifikasi bukti divisi lain.');
    }
    if (!['pending', 'verified', 'revision'].includes(verificationStatus)) {
      throw new HttpError(400, 'Status verifikasi tidak valid.');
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
  ): { deletedId: string; assessment: QuarterlyAssessment | null } {
    if (actor.role === 'director') {
      throw new HttpError(403, 'Akun Direktur hanya memiliki akses ringkasan.');
    }
    const targetDeal = this.state.placementDeals.find((d) => d.id === dealId);
    if (!targetDeal) {
      throw new HttpError(404, 'Baris bukti placement tidak ditemukan.');
    }
    if (!canUserMutateWorkLog(actor, targetDeal.divisionId, targetDeal.employeeId)) {
      throw new HttpError(403, 'Anda tidak berwenang menghapus bukti placement ini.');
    }
    const targetAsmt = this.state.assessments.find((a) => a.id === targetDeal.assessmentId);
    if (actor.role === 'employee' && targetAsmt?.status === 'approved') {
      throw new HttpError(403, 'Penilaian sudah disetujui atasan dan terkunci.');
    }

    const nextDeals = this.state.placementDeals.filter((d) => d.id !== dealId);
    const targetDiv = this.state.divisions.find((d) => d.id === targetDeal.divisionId);
    let recalculated: QuarterlyAssessment | null = null;
    let nextAssessments = this.state.assessments;

    if (targetAsmt && targetDiv) {
      const remaining = nextDeals.filter(
        (d) =>
          d.assessmentId === targetAsmt.id &&
          d.indicatorId === targetDeal.indicatorId
      );
      const patchedAsmt =
        remaining.length === 0
          ? {
              ...targetAsmt,
              indicatorEntries: targetAsmt.indicatorEntries.map((e) =>
                e.indicatorId === targetDeal.indicatorId ? { ...e, actualValue: 0 } : e
              ),
            }
          : targetAsmt;
      recalculated = recalculateAssessment(
        targetDiv,
        patchedAsmt,
        this.state.workLogs,
        nextDeals,
        this.state.priorYearRenewals,
        this.state.priorYearRenewalOverrides
      );
      nextAssessments = this.state.assessments.map((a) =>
        a.id === recalculated!.id ? recalculated! : a
      );
    }

    this.saveState({
      ...this.state,
      placementDeals: nextDeals,
      assessments: nextAssessments,
    });
    return { deletedId: dealId, assessment: recalculated };
  }

  public addPriorYearRenewal(
    actor: StoredUserRecord,
    payload: {
      employeeId: string;
      quarter: Quarter;
      accountInsured: string;
      cedant: string;
      lineOfBusiness?: PlacementLineOfBusiness;
      currency?: PlacementCurrency;
      priorYearBrokerageIncome: number;
      placementOwner?: string;
      reinsurancePanel?: string;
      brokerReinsurance?: string;
      isTbaPlaceholder?: boolean;
      remarks?: string;
    }
  ): { priorYearRenewal: PriorYearRenewalItem; assessment: QuarterlyAssessment | null } {
    if (actor.role !== 'hr' && actor.role !== 'manager') {
      throw new HttpError(
        403,
        'Hanya Atasan Placement atau HR yang dapat mengelola data Renewal tahun lalu.'
      );
    }
    if (actor.role === 'manager' && !actor.assignedDivisionIds.includes('div_placement')) {
      throw new HttpError(403, 'Anda tidak berwenang mengubah data divisi Placement.');
    }
    const employee = this.state.employees.find(
      (e) => e.id === payload.employeeId && e.divisionId === 'div_placement'
    );
    if (!employee) {
      throw new HttpError(404, 'Karyawan Placement tidak ditemukan.');
    }
    if (!QUARTERS.includes(payload.quarter)) {
      throw new HttpError(400, 'Kuartal tidak valid.');
    }

    const accountInsured = String(payload.accountInsured || '').trim().slice(0, 200);
    const cedant = String(payload.cedant || '').trim().slice(0, 200);
    const brokerage = Number(payload.priorYearBrokerageIncome);
    if (accountInsured.length < 2 || cedant.length < 2) {
      throw new HttpError(400, 'Nama Account dan Cedant tahun lalu wajib diisi.');
    }
    if (!Number.isFinite(brokerage) || brokerage < 0) {
      throw new HttpError(400, 'Nilai brokerage income tahun lalu tidak valid.');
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
      id: `pyren_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      employeeId: employee.id,
      divisionId: employee.divisionId,
      year: DEFAULT_YEAR - 1,
      quarter: payload.quarter,
      accountInsured,
      cedant,
      lineOfBusiness,
      currency,
      priorYearBrokerageIncome: Math.round(brokerage),
      placementOwner:
        String(payload.placementOwner || employee.name).trim().slice(0, 120) ||
        employee.name,
      reinsurancePanel:
        String(payload.reinsurancePanel || 'Panel Reasuransi TBA').trim().slice(0, 300),
      brokerReinsurance:
        String(payload.brokerReinsurance || 'PT Adhilintas Reinsurance Brokers')
          .trim()
          .slice(0, 200),
      isTbaPlaceholder: Boolean(payload.isTbaPlaceholder),
      remarks: String(payload.remarks || '').trim().slice(0, 400),
      createdAtIso: now,
      updatedAtIso: now,
    };

    const nextPrior = [...this.state.priorYearRenewals, created];
    const plcDiv = this.state.divisions.find((d) => d.id === 'div_placement');
    const targetAsmt = this.state.assessments.find(
      (a) =>
        a.employeeId === employee.id &&
        a.quarter === payload.quarter &&
        a.year === DEFAULT_YEAR
    );
    let recalculated: QuarterlyAssessment | null = null;
    let nextAssessments = this.state.assessments;
    if (plcDiv && targetAsmt) {
      recalculated = recalculateAssessment(
        plcDiv,
        targetAsmt,
        this.state.workLogs,
        this.state.placementDeals,
        nextPrior,
        this.state.priorYearRenewalOverrides
      );
      nextAssessments = this.state.assessments.map((a) =>
        a.id === recalculated!.id ? recalculated! : a
      );
    }

    this.saveState({
      ...this.state,
      priorYearRenewals: nextPrior,
      assessments: nextAssessments,
    });
    return { priorYearRenewal: created, assessment: recalculated };
  }

  public deletePriorYearRenewal(
    actor: StoredUserRecord,
    itemId: string
  ): { deletedId: string; assessment: QuarterlyAssessment | null } {
    if (actor.role !== 'hr' && actor.role !== 'manager') {
      throw new HttpError(
        403,
        'Hanya Atasan Placement atau HR yang dapat menghapus data Renewal tahun lalu.'
      );
    }
    if (actor.role === 'manager' && !actor.assignedDivisionIds.includes('div_placement')) {
      throw new HttpError(403, 'Anda tidak berwenang mengubah data divisi Placement.');
    }
    const target = this.state.priorYearRenewals.find((r) => r.id === itemId);
    if (!target) {
      throw new HttpError(404, 'Data akun Renewal tahun lalu tidak ditemukan.');
    }

    const nextPrior = this.state.priorYearRenewals.filter((r) => r.id !== itemId);
    const plcDiv = this.state.divisions.find((d) => d.id === 'div_placement');
    const targetAsmt = this.state.assessments.find(
      (a) =>
        a.employeeId === target.employeeId &&
        a.quarter === target.quarter &&
        a.year === DEFAULT_YEAR
    );
    let recalculated: QuarterlyAssessment | null = null;
    let nextAssessments = this.state.assessments;
    if (plcDiv && targetAsmt) {
      recalculated = recalculateAssessment(
        plcDiv,
        targetAsmt,
        this.state.workLogs,
        this.state.placementDeals,
        nextPrior,
        this.state.priorYearRenewalOverrides
      );
      nextAssessments = this.state.assessments.map((a) =>
        a.id === recalculated!.id ? recalculated! : a
      );
    }

    this.saveState({
      ...this.state,
      priorYearRenewals: nextPrior,
      assessments: nextAssessments,
    });
    return { deletedId: itemId, assessment: recalculated };
  }

  public setPriorYearBaselineOverride(
    actor: StoredUserRecord,
    payload: {
      employeeId: string;
      quarter: Quarter;
      baselineCount: number | null;
    }
  ): {
    priorYearRenewalOverrides: Record<string, number>;
    assessment: QuarterlyAssessment | null;
  } {
    if (actor.role !== 'hr' && actor.role !== 'manager') {
      throw new HttpError(
        403,
        'Hanya Atasan Placement atau HR yang dapat mengatur target baseline TBA.'
      );
    }
    if (actor.role === 'manager' && !actor.assignedDivisionIds.includes('div_placement')) {
      throw new HttpError(403, 'Anda tidak berwenang mengatur baseline divisi Placement.');
    }
    const employee = this.state.employees.find(
      (e) => e.id === payload.employeeId && e.divisionId === 'div_placement'
    );
    if (!employee) {
      throw new HttpError(404, 'Karyawan Placement tidak ditemukan.');
    }
    if (!QUARTERS.includes(payload.quarter)) {
      throw new HttpError(400, 'Kuartal tidak valid.');
    }

    const key = getPriorYearBaselineKey(employee.id, payload.quarter);
    const nextOverrides = { ...(this.state.priorYearRenewalOverrides ?? {}) };
    if (payload.baselineCount === null || payload.baselineCount === 0) {
      delete nextOverrides[key];
    } else {
      const parsed = Math.round(Number(payload.baselineCount));
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 10000) {
        throw new HttpError(400, 'Jumlah baseline TBA harus antara 1 sampai 10.000 akun.');
      }
      nextOverrides[key] = parsed;
    }

    const plcDiv = this.state.divisions.find((d) => d.id === 'div_placement');
    const targetAsmt = this.state.assessments.find(
      (a) =>
        a.employeeId === employee.id &&
        a.quarter === payload.quarter &&
        a.year === DEFAULT_YEAR
    );
    let recalculated: QuarterlyAssessment | null = null;
    let nextAssessments = this.state.assessments;
    if (plcDiv && targetAsmt) {
      recalculated = recalculateAssessment(
        plcDiv,
        targetAsmt,
        this.state.workLogs,
        this.state.placementDeals,
        this.state.priorYearRenewals,
        nextOverrides
      );
      nextAssessments = this.state.assessments.map((a) =>
        a.id === recalculated!.id ? recalculated! : a
      );
    }

    this.saveState({
      ...this.state,
      priorYearRenewalOverrides: nextOverrides,
      assessments: nextAssessments,
    });
    return { priorYearRenewalOverrides: nextOverrides, assessment: recalculated };
  }

  public async exportPlacementExcel(
    actor: StoredUserRecord,
    options: { quarter: Quarter; employeeId?: string }
  ): Promise<{ filename: string; buffer: Buffer }> {
    if (actor.role === 'director') {
      throw new HttpError(403, 'Akun Direktur hanya memiliki akses ringkasan.');
    }
    if (actor.role === 'manager' && !actor.assignedDivisionIds.includes('div_placement')) {
      throw new HttpError(403, 'Anda tidak memiliki akses ekspor Excel divisi Placement.');
    }
    if (actor.role === 'employee') {
      const ownEmp = this.state.employees.find((e) => e.id === actor.assignedEmployeeId);
      if (!ownEmp || ownEmp.divisionId !== 'div_placement') {
        throw new HttpError(403, 'Ekspor Excel ini khusus untuk staf divisi Placement.');
      }
      if (options.employeeId && options.employeeId !== ownEmp.id) {
        throw new HttpError(403, 'Anda hanya dapat mengunduh data Placement milik Anda sendiri.');
      }
    }

    const plcDiv = this.state.divisions.find((d) => d.id === 'div_placement');
    const plc2 = plcDiv?.indicators.find((i) => i.id === 'plc_2');
    if (!plcDiv || !plc2) {
      throw new HttpError(404, 'Konfigurasi indikator Placement tidak ditemukan.');
    }

    const effectiveEmployeeId =
      actor.role === 'employee' ? actor.assignedEmployeeId ?? undefined : options.employeeId;

    const targetEmp = effectiveEmployeeId
      ? this.state.employees.find((e) => e.id === effectiveEmployeeId)
      : undefined;
    if (effectiveEmployeeId && (!targetEmp || targetEmp.divisionId !== 'div_placement')) {
      throw new HttpError(404, 'Karyawan Placement tidak ditemukan.');
    }

    const deals = this.state.placementDeals.filter(
      (d) =>
        d.divisionId === 'div_placement' &&
        d.quarter === options.quarter &&
        d.year === DEFAULT_YEAR &&
        (!effectiveEmployeeId || d.employeeId === effectiveEmployeeId)
    );

    const priorYearRenewals = this.state.priorYearRenewals.filter(
      (r) =>
        r.divisionId === 'div_placement' &&
        r.quarter === options.quarter &&
        (!effectiveEmployeeId || r.employeeId === effectiveEmployeeId)
    );

    const scopeLabel = targetEmp ? targetEmp.name : 'Semua Tim Placement';
    const buffer = await buildPlacementWorkbookBuffer({
      quarter: options.quarter,
      year: DEFAULT_YEAR,
      scopeLabel,
      deals,
      priorYearRenewals,
      priorYearOverrides: this.state.priorYearRenewalOverrides ?? {},
      indicator: plc2,
      employees: this.state.employees.filter((e) => e.divisionId === 'div_placement'),
    });

    const safeScope = scopeLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
    const filename = `Placement_Weekly_Evidence_${safeScope}_${options.quarter}_${DEFAULT_YEAR}.xlsx`;
    return { filename, buffer };
  }

  public updateHrAttendanceDetail(
    actor: StoredUserRecord,
    employeeId: string,
    quarter: Quarter,
    detail: QuarterlyAttendanceRecord
  ): QuarterlyAssessment {
    if (actor.role !== 'hr') {
      throw new HttpError(403, 'Hanya HR (Master) yang dapat mengubah data kehadiran (#1).');
    }
    const emp = this.state.employees.find((e) => e.id === employeeId);
    if (!emp) {
      throw new HttpError(404, 'Karyawan tidak ditemukan.');
    }
    const div = this.state.divisions.find((d) => d.id === emp.divisionId);
    const asmt = this.state.assessments.find(
      (a) => a.employeeId === employeeId && a.quarter === quarter && a.year === DEFAULT_YEAR
    );
    if (!div || !asmt) {
      throw new HttpError(404, 'Penilaian kuartalan tidak ditemukan.');
    }
    const hrInd =
      div.indicators.find((i) => getIndicatorOwnerRole(i) === 'hr') ?? div.indicators[0];
    if (!hrInd) {
      throw new HttpError(400, 'Indikator HR tidak ditemukan.');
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
    policyMode: AttendancePolicyMode
  ): QuarterlyAssessment[] {
    if (actor.role !== 'hr') {
      throw new HttpError(403, 'Hanya HR (Master) yang dapat mengubah kebijakan absensi.');
    }
    const divMap = new Map(this.state.divisions.map((d) => [d.id, d]));
    const updatedQuarter: QuarterlyAssessment[] = [];

    const nextAssessments = this.state.assessments.map((asmt) => {
      if (asmt.quarter !== quarter || asmt.year !== DEFAULT_YEAR) return asmt;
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
    companyActualPct: number
  ): QuarterlyAssessment[] {
    if (actor.role !== 'hr' && actor.role !== 'manager') {
      throw new HttpError(403, 'Hanya HR atau Atasan yang dapat menyinkronkan target.');
    }
    const syncedAll = applyCompanyAchievementScore(
      this.state.assessments,
      this.state.divisions,
      this.state.workLogs,
      quarter,
      DEFAULT_YEAR,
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
      throw new HttpError(403, 'Anda tidak berwenang menambah karyawan.');
    }
    if (
      actor.role === 'manager' &&
      !actor.assignedDivisionIds.includes(payload.divisionId)
    ) {
      throw new HttpError(403, 'Anda hanya dapat menambah karyawan di divisi Anda sendiri.');
    }
    const div = this.state.divisions.find((d) => d.id === payload.divisionId);
    if (!div) {
      throw new HttpError(404, 'Divisi tidak ditemukan.');
    }
    const cleanName = String(payload.name || '').trim().slice(0, 120);
    const cleanRoleTitle = String(payload.roleTitle || '').trim().slice(0, 120);
    if (cleanName.length < 2 || cleanRoleTitle.length < 2) {
      throw new HttpError(400, 'Nama dan jabatan karyawan minimal 2 karakter.');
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

    const newAssessments: QuarterlyAssessment[] = QUARTERS.map((q) => {
      const base: QuarterlyAssessment = {
        id: `asmt_${empId}_${DEFAULT_YEAR}_${q}`,
        employeeId: empId,
        divisionId: div.id,
        quarter: q,
        year: DEFAULT_YEAR,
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
        ratingCategory: 'Tidak Memuaskan (Poor)',
        managerNote: '',
        status: 'draft',
        updatedAtIso: new Date().toISOString(),
      };
      return recalculateAssessment(div, base, []);
    });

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
      throw new HttpError(403, 'Hanya HR (Master) yang dapat mengubah template bobot divisi.');
    }
    const exists = this.state.divisions.some((d) => d.id === updatedDiv.id);
    if (!exists) {
      throw new HttpError(404, 'Divisi tidak ditemukan.');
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
      throw new HttpError(403, 'Hanya HR (Master) yang dapat melihat daftar akun.');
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
      throw new HttpError(403, 'Hanya HR (Master) yang dapat membuat akun baru.');
    }
    const cleanUsername = normalizeUsername(payload.username);
    const cleanName = String(payload.displayName || '').trim().slice(0, 120);
    if (cleanUsername.length < 2 || cleanName.length < 2) {
      throw new HttpError(400, 'Username dan nama tampilan minimal 2 karakter.');
    }
    if (!payload.password || payload.password.length < 6) {
      throw new HttpError(400, 'Password minimal 6 karakter.');
    }
    if (!['hr', 'director', 'manager', 'employee'].includes(payload.role)) {
      throw new HttpError(400, 'Peran tidak valid.');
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
      throw new HttpError(400, 'Atasan divisi wajib memilih minimal 1 divisi binaan.');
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
      throw new HttpError(400, 'Akun Karyawan wajib dikaitkan dengan profil karyawan.');
    }
    if (
      payload.role === 'manager' &&
      assignedEmployeeId &&
      !this.state.employees.some((e) => e.id === assignedEmployeeId)
    ) {
      throw new HttpError(400, 'Profil karyawan yang dikaitkan tidak ditemukan.');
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
      displayName?: string;
      role?: PortalRole;
      assignedDivisionIds?: string[];
      assignedEmployeeId?: string | null;
      isActive?: boolean;
      newPassword?: string;
    }
  ): UserAccountPublic {
    if (actor.role !== 'hr') {
      throw new HttpError(403, 'Hanya HR (Master) yang dapat mengubah akses akun.');
    }
    const target = this.state.users.find((u) => u.id === userId);
    if (!target) {
      throw new HttpError(404, 'Akun tidak ditemukan.');
    }
    if (target.id === 'usr_hr_master' && payload.isActive === false) {
      throw new HttpError(400, 'Akun HR Master utama tidak dapat dinonaktifkan.');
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
      throw new HttpError(400, 'Password baru minimal 6 karakter.');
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
      throw new HttpError(400, 'Atasan divisi wajib memiliki minimal 1 divisi.');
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
      throw new HttpError(400, 'Akun Karyawan wajib dikaitkan dengan profil karyawan.');
    }
    if (
      nextRole === 'manager' &&
      nextEmpId &&
      !this.state.employees.some((e) => e.id === nextEmpId)
    ) {
      throw new HttpError(400, 'Profil karyawan yang dikaitkan tidak ditemukan.');
    }

    const updated: StoredUserRecord = {
      ...target,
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
