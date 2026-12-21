import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCompanyAchievementScore,
  buildDefaultAttendanceRecord,
  calculateMonthlyAttendanceMetrics,
  calculateObjectiveScoreFromRatio,
  calculateQuarterlyAttendanceSummary,
  calculateWeightedScore,
  canPortalEditIndicator,
  canUserAccessEmployee,
  canUserMutateWorkLog,
  computeCumulativeBrokerageIdr,
  computeDivisionSummaries,
  computeQuarterlyTrend,
  evaluateIndicatorEntry,
  evaluatePlacementDealBreakdown,
  evaluateSubIndicatorBreakdown,
  formatCurrencyAmount,
  getAllowedTabsForRole,
  getDefaultTabForRole,
  getDefaultWorkingDaysForMonth,
  getIndicatorOwnerRole,
  getQuarterMonthNames,
  getRatingCategory,
  getVisibleDivisionsForUser,
  getVisibleEmployeesForUser,
  PLACEMENT_CURRENCIES,
  PLACEMENT_LINES_OF_BUSINESS,
  recalculateAssessment,
  resolvePlacementIdrRate,
  resolvePriorYearRenewalCount,
  sanitizeHttpsUrl,
  validateDivisionWeights,
} from './kpiEngine';
import { buildSeedAssessmentsAndLogs, DEFAULT_YEAR, SEED_DIVISIONS, SEED_EMPLOYEES } from '../data/seedData';

test('all seed divisions have weights summing strictly to 100%', () => {
  for (const division of SEED_DIVISIONS) {
    const res = validateDivisionWeights(division.indicators);
    assert.equal(
      res.valid,
      true,
      `Division ${division.name} weight sum expected 100, got ${res.totalWeight}`
    );
    assert.equal(res.totalWeight, 100);
  }
});

test('rating category maps exactly to Excel Skala Penilaian Kinerja', () => {
  assert.equal(getRatingCategory(90), 'Baik (Good)');
  assert.equal(getRatingCategory(81), 'Baik (Good)');
  assert.equal(getRatingCategory(80.9), 'Cukup (Fair)');
  assert.equal(getRatingCategory(71), 'Cukup (Fair)');
  assert.equal(getRatingCategory(70.5), 'Kurang (Need Improvement)');
  assert.equal(getRatingCategory(61), 'Kurang (Need Improvement)');
  assert.equal(getRatingCategory(60), 'Tidak Memuaskan (Poor)');
  assert.equal(getRatingCategory(42), 'Tidak Memuaskan (Poor)');
});

test('objective score calculation handles higher_is_better and lower_is_better accurately', () => {
  assert.equal(calculateObjectiveScoreFromRatio(95, 95, 'higher_is_better'), 85);
  assert.equal(calculateObjectiveScoreFromRatio(100, 95, 'higher_is_better'), 90);
  assert.equal(calculateObjectiveScoreFromRatio(2, 3, 'lower_is_better'), 90);
  assert.equal(calculateObjectiveScoreFromRatio(3, 3, 'lower_is_better'), 85);
  assert.equal(calculateObjectiveScoreFromRatio(4, 3, 'lower_is_better'), 61);
});

test('weighted score and full assessment recalculation work end-to-end', () => {
  assert.equal(calculateWeightedScore(40, 85), 34);
  assert.equal(calculateWeightedScore(20, 90), 18);

  const placement = SEED_DIVISIONS.find((d) => d.id === 'div_placement')!;
  const { assessments, workLogs, placementDeals } = buildSeedAssessmentsAndLogs();
  const sample = assessments.find((a) => a.employeeId === 'emp_relic' && a.quarter === 'Q1')!;
  const updated = recalculateAssessment(placement, sample, workLogs, placementDeals);

  assert.ok(updated.totalScore >= 81 && updated.totalScore <= 90);
  assert.equal(updated.ratingCategory, 'Baik (Good)');
});

test('dashboard summaries and quarterly trends aggregate across all 7 divisions', () => {
  assert.equal(SEED_DIVISIONS.length, 7);
  assert.equal(SEED_EMPLOYEES.length, 14);
  for (const excludedId of ['emp_syah_putra', 'emp_juwita', 'emp_elisha', 'emp_ade']) {
    assert.equal(
      SEED_EMPLOYEES.some((e) => e.id === excludedId),
      false,
      `${excludedId} should not be in assessed employee roster`
    );
  }
  assert.deepEqual(
    SEED_DIVISIONS.map((d) => d.name),
    [
      'Placement',
      'Placement Admin',
      'Claim',
      'Finance',
      'Accounting',
      'HR & Compliance',
      'General Affairs',
    ]
  );

  const { assessments } = buildSeedAssessmentsAndLogs();
  const summaries = computeDivisionSummaries(
    SEED_DIVISIONS,
    SEED_EMPLOYEES,
    assessments,
    'Q4',
    DEFAULT_YEAR
  );
  assert.equal(summaries.length, 7);
  for (const s of summaries) {
    assert.ok(s.employeeCount > 0);
    assert.ok(s.averageScore > 0);
  }

  const trend = computeQuarterlyTrend(assessments, DEFAULT_YEAR, 'all');
  assert.equal(trend.length, 4);
  assert.deepEqual(
    trend.map((t) => t.quarter),
    ['Q1', 'Q2', 'Q3', 'Q4']
  );
});

test('indicator role locking enforces Employee (#2), Manager (#3-#7), Director (read-only), and HR Master portal', () => {
  const placement = SEED_DIVISIONS.find((d) => d.id === 'div_placement')!;
  assert.equal(getIndicatorOwnerRole(placement.indicators[0]), 'hr');
  assert.equal(getIndicatorOwnerRole(placement.indicators[1]), 'employee');
  assert.equal(getIndicatorOwnerRole(placement.indicators[2]), 'manager');
  assert.ok((placement.indicators[1].subIndicators?.length ?? 0) >= 3);

  // Director cannot edit any indicator
  assert.equal(canPortalEditIndicator('director', 'hr', 'draft'), false);
  assert.equal(canPortalEditIndicator('director', 'employee', 'draft'), false);
  assert.equal(canPortalEditIndicator('director', 'manager', 'draft'), false);

  // Employee can ONLY edit #2 before approval
  assert.equal(canPortalEditIndicator('employee', 'hr', 'draft'), false);
  assert.equal(canPortalEditIndicator('employee', 'employee', 'draft'), true);
  assert.equal(canPortalEditIndicator('employee', 'employee', 'submitted'), true);
  assert.equal(canPortalEditIndicator('employee', 'employee', 'approved'), false);
  assert.equal(canPortalEditIndicator('employee', 'manager', 'draft'), false);

  // HR acts as Master Portal across indicators
  assert.equal(canPortalEditIndicator('hr', 'hr', 'draft'), true);
  assert.equal(canPortalEditIndicator('hr', 'employee', 'draft'), true);
  assert.equal(canPortalEditIndicator('hr', 'manager', 'draft'), true);
  assert.equal(canPortalEditIndicator('hr', 'hr', 'approved'), true);
  assert.equal(canPortalEditIndicator('hr', 'manager', 'approved'), false);

  // Manager edits manager indicators
  assert.equal(canPortalEditIndicator('manager', 'manager', 'submitted'), true);
  assert.equal(canPortalEditIndicator('manager', 'hr', 'submitted'), false);
});

test('role scoping enforces self-only employee, division-only manager, summary-only director, and master HR', () => {
  const hrUser = { role: 'hr' as const, assignedDivisionIds: [], assignedEmployeeId: null };
  const dirUser = { role: 'director' as const, assignedDivisionIds: [], assignedEmployeeId: null };
  const syahMgr = {
    role: 'manager' as const,
    assignedDivisionIds: ['div_placement', 'div_placement_admin'],
    assignedEmployeeId: null,
  };
  const ericaMgr = {
    role: 'manager' as const,
    assignedDivisionIds: ['div_finance', 'div_accounting', 'div_hr_compliance', 'div_general_affairs'],
    assignedEmployeeId: null,
  };
  const empRelic = {
    role: 'employee' as const,
    assignedDivisionIds: [],
    assignedEmployeeId: 'emp_relic',
  };

  assert.equal(getDefaultTabForRole('hr'), 'hr_attendance');
  assert.equal(getDefaultTabForRole('director'), 'overview');
  assert.deepEqual(getAllowedTabsForRole('director'), ['overview']);
  assert.deepEqual(getAllowedTabsForRole('manager', false), ['overview', 'tracking', 'guide']);

  // HR sees all 7 divisions and all 14 staff employees (Head & Supervisors excluded)
  assert.equal(getVisibleDivisionsForUser(SEED_DIVISIONS, hrUser, SEED_EMPLOYEES).length, 7);
  assert.equal(getVisibleEmployeesForUser(SEED_EMPLOYEES, hrUser).length, 14);

  // Director sees all 7 division summaries, zero individual employee records
  assert.equal(getVisibleDivisionsForUser(SEED_DIVISIONS, dirUser, SEED_EMPLOYEES).length, 7);
  assert.equal(getVisibleEmployeesForUser(SEED_EMPLOYEES, dirUser).length, 0);
  assert.equal(canUserAccessEmployee(dirUser, SEED_EMPLOYEES[0]), false);

  // Syah Putra sees ONLY Placement & Placement Admin staff (6 employees), never Finance/Accounting/Claim
  const syahDivs = getVisibleDivisionsForUser(SEED_DIVISIONS, syahMgr, SEED_EMPLOYEES);
  assert.deepEqual(
    syahDivs.map((d) => d.id),
    ['div_placement', 'div_placement_admin']
  );
  const syahEmps = getVisibleEmployeesForUser(SEED_EMPLOYEES, syahMgr);
  assert.equal(syahEmps.length, 6);
  assert.ok(syahEmps.every((e) => e.divisionId === 'div_placement' || e.divisionId === 'div_placement_admin'));
  assert.equal(canUserMutateWorkLog(syahMgr, 'div_finance', 'emp_lidya'), false);
  assert.equal(canUserMutateWorkLog(ericaMgr, 'div_placement', 'emp_relic'), false);
  assert.equal(canUserMutateWorkLog(ericaMgr, 'div_accounting', 'emp_intan'), true);
  assert.equal(canUserMutateWorkLog(ericaMgr, 'div_hr_compliance', 'emp_muhammad_azmi'), true);

  // Employee (Relic) sees ONLY himself
  const relicEmps = getVisibleEmployeesForUser(SEED_EMPLOYEES, empRelic);
  assert.deepEqual(
    relicEmps.map((e) => e.id),
    ['emp_relic']
  );
  assert.equal(canUserAccessEmployee(empRelic, { id: 'emp_relic', divisionId: 'div_placement' }), true);
  assert.equal(canUserAccessEmployee(empRelic, { id: 'emp_audrey', divisionId: 'div_placement' }), false);
});

test('monthly attendance calculates fair_excused vs physical_strict accurately for Q4 Oktober (23 working days)', () => {
  assert.deepEqual(getQuarterMonthNames('Q4'), ['Oktober', 'November', 'Desember']);
  assert.equal(getDefaultWorkingDaysForMonth('Oktober'), 23);

  // Karyawan A: 22 hari kerja, 1 sakit -> 0 Alpha -> Fair 100.0%, Strict 95.7%
  const empAFair = calculateMonthlyAttendanceMetrics(
    { monthName: 'Oktober', totalWorkingDays: 23, presentDays: 22, sickDays: 1, annualLeaveDays: 0, lateCount: 0 },
    'fair_excused'
  );
  assert.equal(empAFair.unexcusedAlphaDays, 0);
  assert.equal(empAFair.attendancePercent, 100);

  const empAStrict = calculateMonthlyAttendanceMetrics(
    { monthName: 'Oktober', totalWorkingDays: 23, presentDays: 22, sickDays: 1, annualLeaveDays: 0, lateCount: 0 },
    'physical_strict'
  );
  assert.equal(empAStrict.attendancePercent, 95.7);

  // Karyawan B: 23 hari kerja -> 100.0% in both modes
  const empBFair = calculateMonthlyAttendanceMetrics(
    { monthName: 'Oktober', totalWorkingDays: 23, presentDays: 23, sickDays: 0, annualLeaveDays: 0, lateCount: 0 },
    'fair_excused'
  );
  assert.equal(empBFair.unexcusedAlphaDays, 0);
  assert.equal(empBFair.attendancePercent, 100);

  // Karyawan C: 20 hari kerja, 1 sakit, 1 cuti -> 1 Alpha -> Fair 95.7%, Strict 87.0%
  const empCFair = calculateMonthlyAttendanceMetrics(
    { monthName: 'Oktober', totalWorkingDays: 23, presentDays: 20, sickDays: 1, annualLeaveDays: 1, lateCount: 0 },
    'fair_excused'
  );
  assert.equal(empCFair.unexcusedAlphaDays, 1);
  assert.equal(empCFair.attendancePercent, 95.7);

  const empCStrict = calculateMonthlyAttendanceMetrics(
    { monthName: 'Oktober', totalWorkingDays: 23, presentDays: 20, sickDays: 1, annualLeaveDays: 1, lateCount: 0 },
    'physical_strict'
  );
  assert.equal(empCStrict.attendancePercent, 87);

  // Karyawan D: 22 hari kerja, 1 sakit tanpa keterangan -> 0 Alpha, tapi memotong persentase (95.7%) di kedua mode!
  const empDFair = calculateMonthlyAttendanceMetrics(
    {
      monthName: 'Oktober',
      totalWorkingDays: 23,
      presentDays: 22,
      sickDays: 0,
      unexcusedSickDays: 1,
      annualLeaveDays: 0,
      lateCount: 0,
    },
    'fair_excused'
  );
  assert.equal(empDFair.unexcusedSickDays, 1);
  assert.equal(empDFair.unexcusedAlphaDays, 0);
  assert.equal(empDFair.attendancePercent, 95.7);

  // Late penalty reduces by 0.5% per late arrival
  const empLate = calculateMonthlyAttendanceMetrics(
    { monthName: 'Oktober', totalWorkingDays: 23, presentDays: 23, sickDays: 0, unexcusedSickDays: 0, annualLeaveDays: 0, lateCount: 2 },
    'fair_excused'
  );
  assert.equal(empLate.attendancePercent, 99);
});

test('quarterly attendance summary aggregates 3 months cleanly', () => {
  const record = buildDefaultAttendanceRecord('Q4', 100, 'fair_excused');
  record.months[0] = {
    monthName: 'Oktober',
    totalWorkingDays: 23,
    presentDays: 20,
    sickDays: 1,
    unexcusedSickDays: 1,
    annualLeaveDays: 1,
    lateCount: 0,
  };
  const summary = calculateQuarterlyAttendanceSummary(record);
  assert.equal(summary.totalWorkingDays, 23 + 21 + 22);
  assert.equal(summary.unexcusedSickDays, 1);
  assert.equal(summary.unexcusedAlphaDays, 0);
  assert.ok(summary.attendancePercent > 98 && summary.attendancePercent < 99);
});

test('sanitizeHttpsUrl allows empty or https URLs and rejects unsafe schemes', () => {
  assert.deepEqual(sanitizeHttpsUrl(''), { valid: true, sanitized: '' });
  assert.deepEqual(sanitizeHttpsUrl('https://drive.google.com/file/d/123'), {
    valid: true,
    sanitized: 'https://drive.google.com/file/d/123',
  });
  assert.equal(sanitizeHttpsUrl('javascript:alert(1)').valid, false);
  assert.equal(sanitizeHttpsUrl('http://example.com/doc.pdf').valid, false);
});

test('applyCompanyAchievementScore syncs Pencapaian Perusahaan across all Q4 assessments while preserving Placement deals score', () => {
  const { assessments, workLogs, placementDeals, priorYearRenewals } = buildSeedAssessmentsAndLogs();
  const beforeRelicPlc2 = assessments
    .find((a) => a.employeeId === 'emp_relic' && a.quarter === 'Q4')!
    .indicatorEntries.find((e) => e.indicatorId === 'plc_2')!.weightedScore;
  const synced = applyCompanyAchievementScore(
    assessments,
    SEED_DIVISIONS,
    workLogs,
    'Q4',
    DEFAULT_YEAR,
    95,
    placementDeals,
    priorYearRenewals
  );
  const q4Relic = synced.find((a) => a.employeeId === 'emp_relic' && a.quarter === 'Q4')!;
  const companyEntry = q4Relic.indicatorEntries.find((e) => e.indicatorId === 'plc_3')!;
  const afterRelicPlc2 = q4Relic.indicatorEntries.find((e) => e.indicatorId === 'plc_2')!.weightedScore;
  assert.equal(companyEntry.actualValue, 95);
  assert.equal(companyEntry.objectiveScore, 90);
  assert.equal(afterRelicPlc2, beforeRelicPlc2);
});

test('Placement Admin Indicator #2 evaluates 7 weighted sub-indicators totaling 40%', () => {
  const divPa = SEED_DIVISIONS.find((d) => d.id === 'div_placement_admin')!;
  const pa2 = divPa.indicators.find((i) => i.id === 'pa_2')!;
  assert.equal(pa2.weight, 40);
  const specs = pa2.subIndicatorSpecs!;
  assert.equal(specs.length, 7);
  assert.deepEqual(
    specs.map((s) => s.weight),
    [7, 7, 8, 7, 4, 4, 3]
  );
  assert.equal(
    specs.reduce((sum, s) => sum + s.weight, 0),
    40
  );

  // Partial logs (only first 3 sub-indicators totaling 22% at exact target -> 0.22 * 85 = 18.7)
  const partialLogs = specs.slice(0, 3).map((sp, idx) => ({
    id: `log_partial_${idx}`,
    assessmentId: 'asmt_test',
    employeeId: 'emp_theresia',
    divisionId: 'div_placement_admin',
    indicatorId: 'pa_2',
    subIndicatorName: sp.name,
    quarter: 'Q4' as const,
    year: 2026,
    title: `Deliverable ${idx + 1}`,
    metricActual: sp.defaultTargetValue,
    metricTarget: sp.defaultTargetValue,
    unit: sp.unit,
    evidenceNote: 'Sesuai SLA',
    createdAtIso: '2026-10-10T09:00:00.000Z',
  }));
  const partialBreakdown = evaluateSubIndicatorBreakdown(pa2, partialLogs)!;
  assert.equal(partialBreakdown.coveredWeight, 22);
  assert.equal(partialBreakdown.totalWeightedScore, 18.7);
  assert.equal(partialBreakdown.completionPercent, 55);

  // Full 7 logs at exact target -> 0.40 * 85 = 34.0
  const fullLogs = specs.map((sp, idx) => ({
    id: `log_full_${idx}`,
    assessmentId: 'asmt_test',
    employeeId: 'emp_theresia',
    divisionId: 'div_placement_admin',
    indicatorId: 'pa_2',
    subIndicatorName: sp.name,
    quarter: 'Q4' as const,
    year: 2026,
    title: `Deliverable ${idx + 1}`,
    metricActual: sp.defaultTargetValue,
    metricTarget: sp.defaultTargetValue,
    unit: sp.unit,
    evidenceNote: 'Sesuai SLA',
    createdAtIso: '2026-10-10T09:00:00.000Z',
  }));
  const entry = evaluateIndicatorEntry(
    pa2,
    {
      indicatorId: 'pa_2',
      actualValue: 0,
      targetValue: 100,
      checkedCriteriaIndices: [],
      objectiveScore: 0,
      weightedScore: 0,
      feedbackAtasan: '',
    },
    fullLogs
  );
  assert.equal(entry.weightedScore, 34);
  assert.equal(entry.objectiveScore, 85);
  assert.equal(entry.actualValue, 100);

  // Seed data generates all 7 sub-indicator logs per quarter for Theresia & Meisya
  const { assessments, workLogs } = buildSeedAssessmentsAndLogs();
  const theresiaQ4Logs = workLogs.filter(
    (l) => l.employeeId === 'emp_theresia' && l.quarter === 'Q4' && l.indicatorId === 'pa_2'
  );
  assert.equal(theresiaQ4Logs.length, 7);
  const theresiaQ4 = assessments.find(
    (a) => a.employeeId === 'emp_theresia' && a.quarter === 'Q4'
  )!;
  assert.equal(theresiaQ4.ratingCategory, 'Baik (Good)');
  const meisyaQ4 = assessments.find(
    (a) => a.employeeId === 'emp_meisya' && a.quarter === 'Q4'
  )!;
  assert.ok(meisyaQ4.totalScore >= 81);
});

test('Placement Indicator #2 calculates 15% + 10% + 8% + 7% = 40% sub-weights directly from PlacementDealItem rows', () => {
  const divPlc = SEED_DIVISIONS.find((d) => d.id === 'div_placement')!;
  const plc2 = divPlc.indicators.find((i) => i.id === 'plc_2')!;
  assert.equal(plc2.weight, 40);
  assert.equal(plc2.subIndicatorSpecs?.length, 4);
  assert.deepEqual(
    plc2.subIndicatorSpecs!.map((s) => s.weight),
    [15, 10, 8, 7]
  );

  // Sample pipeline: 4 accounts (2 Renewal Bound, 1 New Bound, 1 New Lost)
  // Brokerage: 270 / 300 = 90.0% (at exact 90% target -> 85 score * 15% = 12.75)
  // Placement Hit: 3 / 4 = 75.0% (at exact 75% target -> 85 score * 10% = 8.50)
  // Renewal Hit: 2 / 2 = 100.0% (100/85 >= 1.05 -> 90 score * 8% = 7.20)
  // Capacity Fulfillment: 270 / 300 = 90.0% (at exact 90% target -> 85 score * 7% = 5.95)
  // Total weighted score = 12.75 + 8.50 + 7.20 + 5.95 = 34.40
  const deals = [
    {
      id: 'd1',
      assessmentId: 'asmt_test',
      employeeId: 'emp_relic',
      divisionId: 'div_placement',
      indicatorId: 'plc_2',
      quarter: 'Q4' as const,
      year: 2026,
      accountInsured: 'PT Energi Nusantara',
      cedant: 'PT Asuransi Tugu',
      lineOfBusiness: 'PAR' as const,
      placementOwner: 'Relic',
      dealType: 'Renewal' as const,
      currency: 'IDR' as const,
      targetBrokerageIncome: 100_000_000,
      actualBrokerageIncome: 100_000_000,
      requestedCapacityPct: 100,
      placedCapacityPct: 100,
      reinsurancePanel: 'Marein (Lead), Tugu Re',
      brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
      status: 'Bound' as const,
      remarks: 'Bound 100%',
      verificationStatus: 'verified' as const,
      createdAtIso: '2026-10-01T09:00:00.000Z',
      updatedAtIso: '2026-10-01T09:00:00.000Z',
    },
    {
      id: 'd2',
      assessmentId: 'asmt_test',
      employeeId: 'emp_relic',
      divisionId: 'div_placement',
      indicatorId: 'plc_2',
      quarter: 'Q4' as const,
      year: 2026,
      accountInsured: 'PT Pelayaran Armada',
      cedant: 'PT Asuransi Astra',
      lineOfBusiness: 'MHL' as const,
      placementOwner: 'Relic',
      dealType: 'Renewal' as const,
      currency: 'IDR' as const,
      targetBrokerageIncome: 100_000_000,
      actualBrokerageIncome: 100_000_000,
      requestedCapacityPct: 100,
      placedCapacityPct: 100,
      reinsurancePanel: 'Reasuransi Indonesia Utama, Swiss Re',
      brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
      status: 'Bound' as const,
      remarks: 'Renewed full panel',
      verificationStatus: 'verified' as const,
      createdAtIso: '2026-10-05T09:00:00.000Z',
      updatedAtIso: '2026-10-05T09:00:00.000Z',
    },
    {
      id: 'd3',
      assessmentId: 'asmt_test',
      employeeId: 'emp_relic',
      divisionId: 'div_placement',
      indicatorId: 'plc_2',
      quarter: 'Q4' as const,
      year: 2026,
      accountInsured: 'PT Logistik Raya',
      cedant: 'PT Asuransi Central Asia',
      lineOfBusiness: 'MOP' as const,
      placementOwner: 'Relic',
      dealType: 'New' as const,
      currency: 'IDR' as const,
      targetBrokerageIncome: 70_000_000,
      actualBrokerageIncome: 70_000_000,
      requestedCapacityPct: 70,
      placedCapacityPct: 70,
      reinsurancePanel: 'Nasional Re, Tugu Re',
      brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
      status: 'Bound' as const,
      remarks: 'New binding',
      verificationStatus: 'pending' as const,
      createdAtIso: '2026-10-10T09:00:00.000Z',
      updatedAtIso: '2026-10-10T09:00:00.000Z',
    },
    {
      id: 'd4',
      assessmentId: 'asmt_test',
      employeeId: 'emp_relic',
      divisionId: 'div_placement',
      indicatorId: 'plc_2',
      quarter: 'Q4' as const,
      year: 2026,
      accountInsured: 'PT Tambang Selatan',
      cedant: 'PT Asuransi Jasindo',
      lineOfBusiness: 'CPM' as const,
      placementOwner: 'Relic',
      dealType: 'New' as const,
      currency: 'IDR' as const,
      targetBrokerageIncome: 30_000_000,
      actualBrokerageIncome: 0,
      requestedCapacityPct: 30,
      placedCapacityPct: 0,
      reinsurancePanel: 'Marein (Quota)',
      brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
      status: 'Lost' as const,
      remarks: 'Rate kompetitor lebih rendah',
      verificationStatus: 'pending' as const,
      createdAtIso: '2026-10-12T09:00:00.000Z',
      updatedAtIso: '2026-10-12T09:00:00.000Z',
    },
  ];

  const breakdown = evaluatePlacementDealBreakdown(plc2, deals);
  assert.equal(breakdown.items[0].actualValue, 90);
  assert.equal(breakdown.items[0].weightedScore, 12.75);
  assert.equal(breakdown.items[1].actualValue, 75);
  assert.equal(breakdown.items[1].weightedScore, 8.5);
  assert.equal(breakdown.items[2].actualValue, 100);
  assert.equal(breakdown.items[2].weightedScore, 7.2);
  assert.equal(breakdown.items[3].actualValue, 90);
  assert.equal(breakdown.items[3].weightedScore, 5.95);
  assert.equal(breakdown.totalWeightedScore, 34.4);

  const entry = evaluateIndicatorEntry(
    plc2,
    {
      indicatorId: 'plc_2',
      actualValue: 0,
      targetValue: 100,
      checkedCriteriaIndices: [],
      objectiveScore: 0,
      weightedScore: 0,
      feedbackAtasan: '',
    },
    [],
    deals
  );
  assert.equal(entry.weightedScore, 34.4);
  assert.equal(entry.objectiveScore, 86);

  // Edge case: New deals only (no Renewal deals yet) -> Renewal Hit Ratio stays null & coveredWeight excludes 8%
  const newOnlyBreakdown = evaluatePlacementDealBreakdown(plc2, [deals[2]]);
  assert.equal(newOnlyBreakdown.items[2].actualValue, null);
  assert.equal(newOnlyBreakdown.coveredWeight, 32);

  // Seed data generates placement deals and a single shared division-wide ANNUAL 2025 renewal pool.
  const seed = buildSeedAssessmentsAndLogs();
  // Renewal diklaim sekali (Q1) lalu terkunci setahun; Q1 = 1 renewal + 3 new business.
  const relicQ1Deals = seed.placementDeals.filter(
    (d) => d.employeeId === 'emp_relic' && d.quarter === 'Q1'
  );
  assert.equal(relicQ1Deals.length, 4);
  assert.equal(relicQ1Deals.filter((d) => d.dealType === 'Renewal').length, 1);
  // Q4 tidak lagi mengklaim ulang akun renewal yang sama — hanya new business.
  const relicQ4Deals = seed.placementDeals.filter(
    (d) => d.employeeId === 'emp_relic' && d.quarter === 'Q4'
  );
  assert.equal(relicQ4Deals.length, 3);
  assert.equal(relicQ4Deals.filter((d) => d.dealType === 'Renewal').length, 0);
  // Pool Renewal bersifat tahunan: satu baris per akun (bukan diduplikasi per kuartal).
  const annualPool = seed.priorYearRenewals.filter((r) => r.divisionId === 'div_placement');
  assert.equal(annualPool.length, 6);
  assert.equal(annualPool.every((r) => r.quarter === undefined), true);
  assert.equal(annualPool.filter((r) => Boolean(r.claimedByEmployeeId)).length, 4);
  assert.equal(annualPool.filter((r) => !r.claimedByEmployeeId).length, 2);
  const oldPlc2Logs = seed.workLogs.filter((l) => l.indicatorId === 'plc_2');
  assert.equal(oldPlc2Logs.length, 0);
});

test('Placement prior-year TBA baseline (e.g. 20 / 100), multi-currency USD+IDR brokerage, and Land of Business codes work cleanly', () => {
  assert.deepEqual([...PLACEMENT_LINES_OF_BUSINESS], [
    'PAR',
    'CAR',
    'MB',
    'MHL',
    'MOP',
    'CGL',
    'TS',
    'CPM',
  ]);
  assert.deepEqual([...PLACEMENT_CURRENCIES], ['IDR', 'USD', 'SGD', 'EUR']);
  assert.equal(formatCurrencyAmount(15000, 'USD'), 'USD 15,000');
  const samplePriorList = Array.from({ length: 4 }, (_, idx) => ({
    id: `py_${idx}`,
    divisionId: 'div_placement',
    year: 2025,
    quarter: 'Q4' as const,
    accountInsured: `Prior Account ${idx + 1}`,
    cedant: 'PT Asuransi Tugu',
    lineOfBusiness: 'PAR' as const,
    currency: 'IDR' as const,
    priorYearBrokerageIncome: 100_000_000,
    placementOwner: 'Pool Tim Placement',
    reinsurancePanel: 'Marein',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
    remarks: '',
    createdAtIso: '2025-10-01T00:00:00.000Z',
    updatedAtIso: '2025-10-01T00:00:00.000Z',
  }));
  // Override baseline kini bersifat tahunan (kunci div_placement, tanpa kuartal).
  assert.equal(
    resolvePriorYearRenewalCount(
      'Q4',
      samplePriorList,
      { div_placement: 100 },
      'div_placement'
    ).baselineCount,
    100
  );
  assert.equal(
    resolvePriorYearRenewalCount('Q4', samplePriorList, {}, 'div_placement').baselineCount,
    4
  );

  const divPlc = SEED_DIVISIONS.find((d) => d.id === 'div_placement')!;
  const plc2 = divPlc.indicators.find((i) => i.id === 'plc_2')!;

  // 20 Team Renewal Bound accounts (e.g. 5 personal + 15 from teammates) vs TBA baseline 100 -> 20.0% Renewal Hit Ratio (gap 80)
  // Mix 4 IDR deals (Rp 10M target/actual) + 1 USD deal ($10,000 target/actual @ 16,000 = Rp 160M) -> 100% brokerage
  const personalRenewals = Array.from({ length: 5 }, (_, idx) => ({
    id: `ren_${idx}`,
    assessmentId: 'asmt_test',
    employeeId: 'emp_relic',
    divisionId: 'div_placement',
    indicatorId: 'plc_2',
    quarter: 'Q4' as const,
    year: 2026,
    accountInsured: `Account ${idx + 1}`,
    cedant: 'PT Asuransi Tugu',
    lineOfBusiness: (idx === 0 ? 'MHL' : 'PAR') as 'MHL' | 'PAR',
    placementOwner: 'Relic',
    dealType: 'Renewal' as const,
    currency: (idx === 0 ? 'USD' : 'IDR') as 'USD' | 'IDR',
    targetBrokerageIncome: idx === 0 ? 10_000 : 10_000_000,
    actualBrokerageIncome: idx === 0 ? 10_000 : 10_000_000,
    requestedCapacityPct: 100,
    placedCapacityPct: 100,
    reinsurancePanel: 'Marein (Lead)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
    status: 'Bound' as const,
    remarks: 'Renewed',
    verificationStatus: 'verified' as const,
    createdAtIso: '2026-10-01T09:00:00.000Z',
    updatedAtIso: '2026-10-01T09:00:00.000Z',
  }));

  const tbaBreakdown = evaluatePlacementDealBreakdown(plc2, personalRenewals, {
    priorYearOverrideCount: 100,
    teamRenewalBoundCount: 20,
  });
  assert.equal(tbaBreakdown.hasMixedCurrencies, true);
  assert.equal(tbaBreakdown.currencyBreakdown.length, 2);
  assert.equal(tbaBreakdown.items[0].actualValue, 100);
  assert.equal(tbaBreakdown.renewalBaselineSource, 'prior_year_tba_target');
  assert.equal(tbaBreakdown.priorYearRenewalBaseline, 100);
  assert.equal(tbaBreakdown.renewalBoundAccounts, 5);
  assert.equal(tbaBreakdown.teamRenewalBoundAccounts, 20);
  assert.equal(tbaBreakdown.priorYearRenewalGap, 80);
  assert.equal(tbaBreakdown.items[2].actualValue, 20);
  assert.match(tbaBreakdown.items[2].numeratorLabel, /20 \/ 100 akun 2025 \(sisa 80\)/);
});

test('Manual per-deal idrRate overrides the default reference rate for multi-currency IDR equivalent', () => {
  // resolvePlacementIdrRate: IDR selalu 1; manual rate dipakai bila > 0; selain itu fallback ke tabel.
  assert.equal(resolvePlacementIdrRate({ currency: 'IDR', idrRate: 99999 }), 1);
  assert.equal(resolvePlacementIdrRate({ currency: 'USD', idrRate: 17250 }), 17250);
  assert.equal(resolvePlacementIdrRate({ currency: 'USD' }), 16000); // fallback tabel
  assert.equal(resolvePlacementIdrRate({ currency: 'USD', idrRate: 0 }), 16000);
  assert.equal(resolvePlacementIdrRate({ currency: 'USD', idrRate: -5 }), 16000);

  const divPlc = SEED_DIVISIONS.find((d) => d.id === 'div_placement')!;
  const plc2 = divPlc.indicators.find((i) => i.id === 'plc_2')!;

  const baseDeal = {
    assessmentId: 'asmt_rate',
    employeeId: 'emp_rate',
    divisionId: 'div_placement',
    indicatorId: 'plc_2',
    quarter: 'Q4' as const,
    year: 2026,
    cedant: 'PT Asuransi Tugu',
    lineOfBusiness: 'PAR' as const,
    placementOwner: 'Rate Tester',
    requestedCapacityPct: 100,
    placedCapacityPct: 100,
    reinsurancePanel: 'Marein',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
    status: 'Bound' as const,
    remarks: '',
    verificationStatus: 'verified' as const,
    createdAtIso: '2026-10-01T09:00:00.000Z',
    updatedAtIso: '2026-10-01T09:00:00.000Z',
  };

  // 1 IDR deal (Rp 10jt) + 1 USD deal (USD 10.000). Kurs manual 20.000 -> USD setara Rp 200jt.
  const dealsManual = [
    {
      ...baseDeal,
      id: 'rate_idr',
      accountInsured: 'Akun IDR',
      dealType: 'New' as const,
      currency: 'IDR' as const,
      targetBrokerageIncome: 10_000_000,
      actualBrokerageIncome: 10_000_000,
    },
    {
      ...baseDeal,
      id: 'rate_usd',
      accountInsured: 'Akun USD',
      dealType: 'New' as const,
      currency: 'USD' as const,
      idrRate: 20_000,
      targetBrokerageIncome: 10_000,
      actualBrokerageIncome: 10_000,
    },
  ];

  const withManual = evaluatePlacementDealBreakdown(plc2, dealsManual);
  assert.equal(withManual.hasMixedCurrencies, true);
  // 10jt IDR + (10.000 * 20.000) = 10jt + 200jt = 210jt
  assert.equal(withManual.totalActualBrokerage, 210_000_000);
  assert.equal(withManual.totalTargetBrokerage, 210_000_000);

  // Tanpa kurs manual, USD jatuh ke kurs acuan default 16.000 -> 160jt, total 170jt.
  const dealsDefault = dealsManual.map((d) =>
    d.id === 'rate_usd' ? { ...d, idrRate: undefined } : d
  );
  const withDefault = evaluatePlacementDealBreakdown(plc2, dealsDefault);
  assert.equal(withDefault.totalActualBrokerage, 170_000_000);
});




test('Model A — Brokerage Income Realization memakai target TAHUNAN & akumulasi kumulatif (YTD)', () => {
  const divPlc = SEED_DIVISIONS.find((d) => d.id === 'div_placement')!;
  const plc2 = divPlc.indicators.find((i) => i.id === 'plc_2')!;

  const mkDeal = (id: string, quarter: 'Q1' | 'Q2', actual: number) => ({
    id,
    assessmentId: `asmt_${quarter}`,
    employeeId: 'emp_relic',
    divisionId: 'div_placement',
    indicatorId: 'plc_2',
    quarter,
    year: 2027,
    accountInsured: `Akun ${id}`,
    cedant: 'PT Asuransi X',
    lineOfBusiness: 'PAR' as const,
    placementOwner: 'Relic',
    dealType: 'New' as const,
    currency: 'IDR' as const,
    targetBrokerageIncome: actual,
    actualBrokerageIncome: actual,
    requestedCapacityPct: 100,
    placedCapacityPct: 100,
    reinsurancePanel: 'Panel',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
    status: 'Bound' as const,
    remarks: '',
    createdAtIso: '2027-01-01T00:00:00.000Z',
    updatedAtIso: '2027-01-01T00:00:00.000Z',
  });

  const q1Deal = mkDeal('b1', 'Q1', 3_000_000_000);
  const q2Deal = mkDeal('b2', 'Q2', 3_000_000_000);
  const allDeals = [q1Deal, q2Deal];
  const annualTarget = 38_000_000_000;

  // Akumulasi YTD: Q1 = 3M, Q2 = Q1+Q2 = 6M
  assert.equal(
    computeCumulativeBrokerageIdr(allDeals, 'div_placement', 'plc_2', 2027, 'Q1'),
    3_000_000_000
  );
  assert.equal(
    computeCumulativeBrokerageIdr(allDeals, 'div_placement', 'plc_2', 2027, 'Q2'),
    6_000_000_000
  );

  // Q1: 3M / 38M = 7,9%
  const q1 = evaluatePlacementDealBreakdown(plc2, [q1Deal], {
    brokerageAnnualTarget: annualTarget,
    cumulativeActualBrokerageIdr: 3_000_000_000,
  });
  assert.equal(q1.items[0].key, 'brokerage');
  assert.equal(q1.items[0].actualValue, 7.9);
  assert.equal(q1.brokerageAnnualTarget, annualTarget);

  // Q2 kumulatif: 6M / 38M = 15,8%
  const q2 = evaluatePlacementDealBreakdown(plc2, [q2Deal], {
    brokerageAnnualTarget: annualTarget,
    cumulativeActualBrokerageIdr: 6_000_000_000,
  });
  assert.equal(q2.items[0].actualValue, 15.8);

  // Tanpa target tahunan → perilaku lama per-deal (actual/target = 100%)
  const legacy = evaluatePlacementDealBreakdown(plc2, [q1Deal]);
  assert.equal(legacy.items[0].actualValue, 100);
  assert.equal(legacy.brokerageAnnualTarget, 0);

  // recalculateAssessment membaca target dari objek divisi & akumulasi lintas kuartal
  const divWithTarget = { ...divPlc, brokerageAnnualTargets: { '2027': annualTarget } };
  const mkAssessment = (quarter: 'Q1' | 'Q2') => ({
    id: `asmt_${quarter}`,
    employeeId: 'emp_relic',
    divisionId: 'div_placement',
    quarter,
    year: 2027,
    indicatorEntries: [],
    totalScore: 0,
    ratingCategory: 'Tidak Memuaskan (Poor)' as const,
    managerNote: '',
    status: 'draft' as const,
    updatedAtIso: '2027-01-01T00:00:00.000Z',
  });
  const recalcQ1 = recalculateAssessment(divWithTarget, mkAssessment('Q1'), [], allDeals);
  const recalcQ2 = recalculateAssessment(divWithTarget, mkAssessment('Q2'), [], allDeals);
  const q1Entry = recalcQ1.indicatorEntries.find((e) => e.indicatorId === 'plc_2')!;
  const q2Entry = recalcQ2.indicatorEntries.find((e) => e.indicatorId === 'plc_2')!;
  // Akumulasi Q2 > Q1 → skor objektif Q2 lebih tinggi (progress menuju target tahunan)
  assert.ok(q2Entry.objectiveScore > q1Entry.objectiveScore);
});
