export type Quarter = 'Q1' | 'Q2' | 'Q3' | 'Q4';

export type RatingCategory =
  | 'Baik (Good)'
  | 'Cukup (Fair)'
  | 'Kurang (Need Improvement)'
  | 'Tidak Memuaskan (Poor)';

export type AssessmentStatus = 'draft' | 'submitted' | 'approved';

export type ScoringDirection = 'higher_is_better' | 'lower_is_better';

export type IndicatorInputMode = 'metric' | 'checklist';

export type PortalRole = 'hr' | 'director' | 'manager' | 'employee';

export type IndicatorOwnerRole = 'hr' | 'employee' | 'manager';

export type WorkLogVerificationStatus = 'pending' | 'verified' | 'revision';

export interface UserAccountPublic {
  id: string;
  username: string;
  displayName: string;
  role: PortalRole;
  assignedDivisionIds: string[];
  assignedEmployeeId: string | null;
  isActive: boolean;
  hasPassword: boolean;
  createdAtIso: string;
}

export interface AuthSession {
  user: UserAccountPublic;
  token: string;
}

export interface AuthStatusResponse {
  masterClaimed: boolean;
  envOverrideActive: boolean;
}

export interface SubIndicatorSpec {
  name: string;
  weight: number; // Sub-bobot dalam %, total seluruh sub-indikator = weight indikator induk
  targetDescription: string;
  direction: ScoringDirection;
  defaultTargetValue: number;
  unit: string;
}

export interface KpiIndicator {
  id: string;
  no: number;
  name: string;
  weight: number; // Percentage, e.g. 20 means 20%
  targetDescription: string;
  inputMode: IndicatorInputMode;
  direction: ScoringDirection;
  defaultTargetValue: number;
  unit: string;
  checklistCriteria?: string[];
  ownerRole?: IndicatorOwnerRole;
  lockReason?: string;
  subIndicators?: string[];
  subIndicatorSpecs?: SubIndicatorSpec[];
  objectiveGuidance?: string;
}

export interface DivisionTemplate {
  id: string;
  name: string;
  code: string;
  description: string;
  indicators: KpiIndicator[];
  // Target Brokerage Income TAHUNAN (per tahun → nominal IDR), hanya relevan untuk
  // divisi Placement. Kunci = tahun sebagai string (mis. "2027"). Hanya Atasan/HR
  // yang boleh mengatur. Disimpan di `data jsonb` divisi (tanpa migrasi skema).
  brokerageAnnualTargets?: Record<string, number>;
}

export interface EmployeeRecord {
  id: string;
  name: string;
  roleTitle: string;
  divisionId: string;
  divisionName: string;
  status: 'active' | 'inactive';
}

export type AttendancePolicyMode = 'fair_excused' | 'physical_strict';

export interface MonthlyAttendanceItem {
  monthName: string;
  totalWorkingDays: number;
  presentDays: number;
  sickDays: number;
  unexcusedSickDays?: number;
  annualLeaveDays: number;
  lateCount: number;
}

export interface QuarterlyAttendanceRecord {
  policyMode: AttendancePolicyMode;
  months: MonthlyAttendanceItem[];
}

export interface IndicatorEntry {
  indicatorId: string;
  actualValue: number;
  targetValue: number;
  checkedCriteriaIndices: number[];
  objectiveScore: number; // 0 - 90 scale matching Excel rubric
  weightedScore: number; // (weight / 100) * objectiveScore
  feedbackAtasan: string;
  attendanceDetail?: QuarterlyAttendanceRecord;
}

export interface QuarterlyAssessment {
  id: string;
  employeeId: string;
  divisionId: string;
  quarter: Quarter;
  year: number;
  indicatorEntries: IndicatorEntry[];
  totalScore: number;
  ratingCategory: RatingCategory;
  managerNote: string;
  status: AssessmentStatus;
  updatedAtIso: string;
}

export type PlacementDealType = 'New' | 'Renewal';

export type PlacementDealStatus = 'Bound' | 'In Progress' | 'Lost';

export type PlacementLineOfBusiness =
  | 'PAR'
  | 'CAR'
  | 'MB'
  | 'MHL'
  | 'MOP'
  | 'CGL'
  | 'TS'
  | 'CPM';

export type PlacementCurrency = 'IDR' | 'USD' | 'SGD' | 'EUR';

export interface PlacementDealItem {
  id: string;
  assessmentId: string;
  employeeId: string;
  divisionId: string;
  indicatorId: string;
  quarter: Quarter;
  year: number;
  accountInsured: string;
  cedant: string;
  lineOfBusiness: PlacementLineOfBusiness;
  placementOwner: string;
  dealType: PlacementDealType;
  currency: PlacementCurrency;
  // Kurs manual ke IDR untuk mata uang non-IDR (1 unit mata uang = idrRate rupiah),
  // diinput karyawan saat menambah/mengubah deal. Opsional; bila kosong sistem memakai
  // kurs acuan default (CURRENCY_IDR_REFERENCE_RATES). Untuk IDR diabaikan (selalu 1).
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
  verificationStatus?: WorkLogVerificationStatus;
  // Period of Insurance (POI) — tanggal mulai & akhir masa pertanggungan (ISO yyyy-mm-dd)
  poiStart?: string;
  poiEnd?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface PriorYearRenewalItem {
  id: string;
  divisionId: string;
  year: number;
  // Pool Renewal dibuat PER-TAHUN (bukan per-kuartal). Field kuartal dipertahankan
  // opsional hanya untuk kompatibilitas data lama; item tahunan baru tidak mengisinya.
  quarter?: Quarter;
  accountInsured: string;
  cedant: string;
  lineOfBusiness: PlacementLineOfBusiness;
  currency: PlacementCurrency;
  priorYearBrokerageIncome: number;
  placementOwner: string;
  reinsurancePanel: string;
  brokerReinsurance: string;
  // Period of Insurance (POI) — tanggal mulai & akhir masa pertanggungan (ISO yyyy-mm-dd)
  poiStart?: string;
  poiEnd?: string;
  isTbaPlaceholder?: boolean;
  remarks: string;
  // Shared-pool first-come-first-served lock metadata (synced server-side from 2026 placementDeals)
  claimedByEmployeeId?: string | null;
  claimedByName?: string | null;
  claimedDealId?: string | null;
  claimedDealStatus?: PlacementDealStatus | null;
  claimedAtIso?: string | null;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface PlacementRenewalPoolQuarterStats {
  teamRenewalBoundCount: number;
  teamRenewalTotalCount: number;
  claimedPoolCount: number;
  availablePoolCount: number;
}

export interface WorkLogItem {
  id: string;
  assessmentId: string;
  employeeId: string;
  divisionId: string;
  indicatorId: string;
  subIndicatorName?: string;
  quarter: Quarter;
  year: number;
  title: string;
  metricActual: number;
  metricTarget: number;
  unit: string;
  evidenceNote: string;
  attachmentName?: string;
  attachmentType?: string;
  attachmentSize?: number;
  attachmentUrl?: string;
  attachmentLocalPreviewUrl?: string;
  verificationStatus?: WorkLogVerificationStatus;
  createdAtIso: string;
}

export interface DivisionSummary {
  divisionId: string;
  divisionName: string;
  divisionCode: string;
  employeeCount: number;
  averageScore: number;
  baikCount: number;
  cukupCount: number;
  kurangCount: number;
  poorCount: number;
}

export interface QuarterTrendPoint {
  quarter: Quarter;
  averageScore: number;
  assessedCount: number;
}
