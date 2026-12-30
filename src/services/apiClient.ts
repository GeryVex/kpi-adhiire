import type {
  AttendancePolicyMode,
  AuthSession,
  AuthStatusResponse,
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
  QuarterTrendPoint,
  UserAccountPublic,
  WorkLogItem,
  WorkLogVerificationStatus,
} from '../types/kpi';

export interface DirectorYearSummary {
  quarterSummaries: Record<Quarter, DivisionSummary[]>;
  quarterTrendsByDiv: Record<string, QuarterTrendPoint[]>;
  workLogCountsByQuarterAndDiv: Record<string, Record<string, number>>;
}

export interface DirectorSummaryPayload {
  // Ringkasan direktur per-tahun. Kunci map = tahun (mis. 2026, 2027).
  byYear: Record<number, DirectorYearSummary>;
}

export interface BootstrapPayload {
  // Tahun-tahun yang memiliki data / sudah dibuka (urut menaik), untuk pemilih tahun.
  availableYears: number[];
  user: UserAccountPublic;
  divisions: DivisionTemplate[];
  employees: EmployeeRecord[];
  assessments: QuarterlyAssessment[];
  workLogs: WorkLogItem[];
  placementDeals: PlacementDealItem[];
  priorYearRenewals: PriorYearRenewalItem[];
  priorYearRenewalOverrides: Record<string, number>;
  placementRenewalPoolStatsByQuarter?: Partial<
    Record<Quarter, PlacementRenewalPoolQuarterStats>
  >;
  users: UserAccountPublic[];
  directorSummary: DirectorSummaryPayload | null;
}

async function apiFetch<T>(
  path: string,
  token: string | null,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(path, { ...init, headers });
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }
  if (!res.ok) {
    const errMsg =
      typeof data === 'object' &&
      data !== null &&
      'error' in data &&
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return apiFetch<AuthStatusResponse>('/api/auth/status', null);
}

export function claimHrMaster(payload: {
  displayName: string;
  username: string;
  password: string;
}): Promise<AuthSession> {
  return apiFetch<AuthSession>('/api/auth/claim-master', null, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginWithCredentials(payload: {
  username: string;
  password: string;
}): Promise<AuthSession> {
  return apiFetch<AuthSession>('/api/auth/login', null, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchScopedBootstrap(token: string): Promise<BootstrapPayload> {
  return apiFetch<BootstrapPayload>('/api/kpi/bootstrap', token);
}

export function resetDraftDataApi(token: string): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/api/admin/reset-draft', token, {
    method: 'POST',
  });
}

export function saveAssessmentApi(
  token: string,
  assessment: QuarterlyAssessment
): Promise<{ assessment: QuarterlyAssessment }> {
  return apiFetch<{ assessment: QuarterlyAssessment }>(
    `/api/kpi/assessments/${encodeURIComponent(assessment.id)}`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({
        indicatorEntries: assessment.indicatorEntries,
        managerNote: assessment.managerNote,
        status: assessment.status,
      }),
    }
  );
}

export function syncCompanyAchievementApi(
  token: string,
  quarter: Quarter,
  companyActualPct: number,
  year?: number
): Promise<{ assessments: QuarterlyAssessment[] }> {
  return apiFetch<{ assessments: QuarterlyAssessment[] }>(
    '/api/kpi/company-achievement',
    token,
    {
      method: 'POST',
      body: JSON.stringify({ quarter, companyActualPct, year }),
    }
  );
}

/**
 * HR Master membuka tahun penilaian baru: membuat kerangka penilaian kosong
 * (draft) untuk seluruh karyawan di tahun tersebut bila belum ada. Idempoten.
 */
export function openAssessmentYearApi(
  token: string,
  year: number
): Promise<{ year: number; availableYears: number[]; assessments: QuarterlyAssessment[] }> {
  return apiFetch<{ year: number; availableYears: number[]; assessments: QuarterlyAssessment[] }>(
    '/api/kpi/open-year',
    token,
    {
      method: 'POST',
      body: JSON.stringify({ year }),
    }
  );
}

/**
 * HR Master menghapus tahun penilaian (beserta work log & placement deal tahun
 * itu). Tahun dasar dilindungi di server. Mengembalikan daftar tahun terbaru.
 */
export function deleteAssessmentYearApi(
  token: string,
  year: number
): Promise<{ year: number; availableYears: number[]; removedAssessments: number }> {
  return apiFetch<{ year: number; availableYears: number[]; removedAssessments: number }>(
    `/api/kpi/years/${encodeURIComponent(String(year))}`,
    token,
    {
      method: 'DELETE',
    }
  );
}

export function addWorkLogApi(
  token: string,
  log: WorkLogItem
): Promise<{ workLog: WorkLogItem; assessment: QuarterlyAssessment }> {
  return apiFetch<{ workLog: WorkLogItem; assessment: QuarterlyAssessment }>(
    '/api/kpi/worklogs',
    token,
    {
      method: 'POST',
      body: JSON.stringify(log),
    }
  );
}

export function verifyWorkLogApi(
  token: string,
  logId: string,
  verificationStatus: WorkLogVerificationStatus
): Promise<{ workLog: WorkLogItem }> {
  return apiFetch<{ workLog: WorkLogItem }>(
    `/api/kpi/worklogs/${encodeURIComponent(logId)}/verification`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify({ verificationStatus }),
    }
  );
}

export function deleteWorkLogApi(
  token: string,
  logId: string
): Promise<{ deletedId: string; assessment: QuarterlyAssessment | null }> {
  return apiFetch<{ deletedId: string; assessment: QuarterlyAssessment | null }>(
    `/api/kpi/worklogs/${encodeURIComponent(logId)}`,
    token,
    {
      method: 'DELETE',
    }
  );
}

export function addPlacementDealApi(
  token: string,
  payload: {
    assessmentId: string;
    employeeId: string;
    divisionId: string;
    indicatorId: string;
    accountInsured: string;
    cedant: string;
    lineOfBusiness: PlacementLineOfBusiness;
    placementOwner: string;
    dealType: PlacementDealType;
    currency: PlacementCurrency;
    idrRate?: number;
    targetBrokerageIncome: number;
    actualBrokerageIncome: number;
    requestedCapacityPct: number;
    placedCapacityPct: number;
    reinsurancePanel: string;
    brokerReinsurance: string;
    status: PlacementDealStatus;
    remarks: string;
    priorYearRefId?: string;
    poiStart?: string;
    poiEnd?: string;
  }
): Promise<{
  placementDeal: PlacementDealItem;
  assessment: QuarterlyAssessment;
  priorYearRenewals?: PriorYearRenewalItem[];
  placementRenewalPoolStatsByQuarter?: Partial<
    Record<Quarter, PlacementRenewalPoolQuarterStats>
  >;
  updatedDivisionAssessments?: QuarterlyAssessment[];
}> {
  return apiFetch<{
    placementDeal: PlacementDealItem;
    assessment: QuarterlyAssessment;
    priorYearRenewals?: PriorYearRenewalItem[];
    placementRenewalPoolStatsByQuarter?: Partial<
      Record<Quarter, PlacementRenewalPoolQuarterStats>
    >;
    updatedDivisionAssessments?: QuarterlyAssessment[];
  }>(
    '/api/kpi/placement-deals',
    token,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function updatePlacementDealApi(
  token: string,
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
    priorYearRefId: string;
    poiStart: string;
    poiEnd: string;
  }>
): Promise<{
  placementDeal: PlacementDealItem;
  assessment: QuarterlyAssessment | null;
  priorYearRenewals?: PriorYearRenewalItem[];
  placementRenewalPoolStatsByQuarter?: Partial<
    Record<Quarter, PlacementRenewalPoolQuarterStats>
  >;
  updatedDivisionAssessments?: QuarterlyAssessment[];
}> {
  return apiFetch<{
    placementDeal: PlacementDealItem;
    assessment: QuarterlyAssessment | null;
    priorYearRenewals?: PriorYearRenewalItem[];
    placementRenewalPoolStatsByQuarter?: Partial<
      Record<Quarter, PlacementRenewalPoolQuarterStats>
    >;
    updatedDivisionAssessments?: QuarterlyAssessment[];
  }>(
    `/api/kpi/placement-deals/${encodeURIComponent(dealId)}`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
}

export function verifyPlacementDealApi(
  token: string,
  dealId: string,
  verificationStatus: WorkLogVerificationStatus
): Promise<{ placementDeal: PlacementDealItem }> {
  return apiFetch<{ placementDeal: PlacementDealItem }>(
    `/api/kpi/placement-deals/${encodeURIComponent(dealId)}/verification`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify({ verificationStatus }),
    }
  );
}

export function deletePlacementDealApi(
  token: string,
  dealId: string
): Promise<{
  deletedId: string;
  assessment: QuarterlyAssessment | null;
  priorYearRenewals?: PriorYearRenewalItem[];
  placementRenewalPoolStatsByQuarter?: Partial<
    Record<Quarter, PlacementRenewalPoolQuarterStats>
  >;
  updatedDivisionAssessments?: QuarterlyAssessment[];
}> {
  return apiFetch<{
    deletedId: string;
    assessment: QuarterlyAssessment | null;
    priorYearRenewals?: PriorYearRenewalItem[];
    placementRenewalPoolStatsByQuarter?: Partial<
      Record<Quarter, PlacementRenewalPoolQuarterStats>
    >;
    updatedDivisionAssessments?: QuarterlyAssessment[];
  }>(
    `/api/kpi/placement-deals/${encodeURIComponent(dealId)}`,
    token,
    {
      method: 'DELETE',
    }
  );
}

export function addPriorYearRenewalApi(
  token: string,
  payload: {
    employeeId?: string;
    quarter?: Quarter;
    accountInsured: string;
    cedant: string;
    lineOfBusiness: PlacementLineOfBusiness;
    currency: PlacementCurrency;
    priorYearBrokerageIncome: number;
    placementOwner?: string;
    reinsurancePanel?: string;
    brokerReinsurance?: string;
    poiStart?: string;
    poiEnd?: string;
    isTbaPlaceholder?: boolean;
    remarks?: string;
  }
): Promise<{
  priorYearRenewal: PriorYearRenewalItem;
  assessment: QuarterlyAssessment | null;
  placementRenewalPoolStatsByQuarter?: Partial<
    Record<Quarter, PlacementRenewalPoolQuarterStats>
  >;
  updatedDivisionAssessments?: QuarterlyAssessment[];
}> {
  return apiFetch<{
    priorYearRenewal: PriorYearRenewalItem;
    assessment: QuarterlyAssessment | null;
    placementRenewalPoolStatsByQuarter?: Partial<
      Record<Quarter, PlacementRenewalPoolQuarterStats>
    >;
    updatedDivisionAssessments?: QuarterlyAssessment[];
  }>('/api/kpi/placement-prior-renewals', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deletePriorYearRenewalApi(
  token: string,
  itemId: string
): Promise<{
  deletedId: string;
  assessment: QuarterlyAssessment | null;
  placementRenewalPoolStatsByQuarter?: Partial<
    Record<Quarter, PlacementRenewalPoolQuarterStats>
  >;
  updatedDivisionAssessments?: QuarterlyAssessment[];
}> {
  return apiFetch<{
    deletedId: string;
    assessment: QuarterlyAssessment | null;
    placementRenewalPoolStatsByQuarter?: Partial<
      Record<Quarter, PlacementRenewalPoolQuarterStats>
    >;
    updatedDivisionAssessments?: QuarterlyAssessment[];
  }>(
    `/api/kpi/placement-prior-renewals/${encodeURIComponent(itemId)}`,
    token,
    {
      method: 'DELETE',
    }
  );
}

export function setPriorYearBaselineOverrideApi(
  token: string,
  payload: {
    employeeId?: string;
    quarter: Quarter;
    baselineCount: number | null;
  }
): Promise<{
  priorYearRenewalOverrides: Record<string, number>;
  assessment: QuarterlyAssessment | null;
  updatedDivisionAssessments?: QuarterlyAssessment[];
}> {
  return apiFetch<{
    priorYearRenewalOverrides: Record<string, number>;
    assessment: QuarterlyAssessment | null;
    updatedDivisionAssessments?: QuarterlyAssessment[];
  }>('/api/kpi/placement-prior-renewals/baseline', token, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function setBrokerageAnnualTargetApi(
  token: string,
  payload: {
    year: number;
    target: number | null;
  }
): Promise<{
  brokerageAnnualTargets: Record<string, number>;
  divisionId: string;
  year: number;
  assessment: QuarterlyAssessment | null;
  updatedDivisionAssessments?: QuarterlyAssessment[];
}> {
  return apiFetch<{
    brokerageAnnualTargets: Record<string, number>;
    divisionId: string;
    year: number;
    assessment: QuarterlyAssessment | null;
    updatedDivisionAssessments?: QuarterlyAssessment[];
  }>('/api/kpi/placement/brokerage-annual-target', token, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function downloadPlacementExcelApi(
  token: string,
  quarter: Quarter,
  employeeId?: string,
  year?: number
): Promise<string> {
  const params = new URLSearchParams({ quarter });
  if (employeeId) {
    params.set('employeeId', employeeId);
  }
  if (typeof year === 'number') {
    params.set('year', String(year));
  }
  const res = await fetch(`/api/kpi/placement-deals/export-xlsx?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    const text = await res.text();
    let msg = `Failed to download Excel (${res.status})`;
    try {
      const parsed = JSON.parse(text) as { error?: string };
      if (parsed.error) msg = parsed.error;
    } catch {
      // ignore parse failure
    }
    throw new Error(msg);
  }

  const disposition = res.headers.get('Content-Disposition') || '';
  const match = /filename="([^"]+)"/.exec(disposition);
  const filename = match?.[1] || `Placement_Weekly_${quarter}.xlsx`;

  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
  return filename;
}

export function updateAttendanceDetailApi(
  token: string,
  employeeId: string,
  quarter: Quarter,
  detail: QuarterlyAttendanceRecord,
  year?: number
): Promise<{ assessment: QuarterlyAssessment }> {
  return apiFetch<{ assessment: QuarterlyAssessment }>(
    `/api/kpi/attendance/${encodeURIComponent(employeeId)}`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({ quarter, detail, year }),
    }
  );
}

export function updateQuarterPolicyModeApi(
  token: string,
  quarter: Quarter,
  policyMode: AttendancePolicyMode,
  year?: number
): Promise<{ assessments: QuarterlyAssessment[] }> {
  return apiFetch<{ assessments: QuarterlyAssessment[] }>(
    '/api/kpi/attendance/policy',
    token,
    {
      method: 'POST',
      body: JSON.stringify({ quarter, policyMode, year }),
    }
  );
}

export function createEmployeeApi(
  token: string,
  payload: { name: string; roleTitle: string; divisionId: string }
): Promise<{ employee: EmployeeRecord; assessments: QuarterlyAssessment[] }> {
  return apiFetch<{ employee: EmployeeRecord; assessments: QuarterlyAssessment[] }>(
    '/api/kpi/employees',
    token,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function saveDivisionTemplateApi(
  token: string,
  division: DivisionTemplate
): Promise<{ division: DivisionTemplate; assessments: QuarterlyAssessment[] }> {
  return apiFetch<{ division: DivisionTemplate; assessments: QuarterlyAssessment[] }>(
    `/api/kpi/divisions/${encodeURIComponent(division.id)}`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify(division),
    }
  );
}

export function createUserAccountApi(
  token: string,
  payload: {
    username: string;
    displayName: string;
    role: PortalRole;
    assignedDivisionIds: string[];
    assignedEmployeeId: string | null;
    password: string;
  }
): Promise<{ user: UserAccountPublic }> {
  return apiFetch<{ user: UserAccountPublic }>('/api/admin/users', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateUserAccountApi(
  token: string,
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
): Promise<{ user: UserAccountPublic }> {
  return apiFetch<{ user: UserAccountPublic }>(
    `/api/admin/users/${encodeURIComponent(userId)}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}
