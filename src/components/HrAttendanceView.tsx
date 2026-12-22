import { Info, Lock, Save, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  AttendancePolicyMode,
  DivisionTemplate,
  EmployeeRecord,
  MonthlyAttendanceItem,
  Quarter,
  QuarterlyAssessment,
  QuarterlyAttendanceRecord,
} from '../types/kpi';
import {
  buildDefaultAttendanceRecord,
  calculateMonthlyAttendanceMetrics,
  calculateObjectiveScoreFromRatio,
  calculateQuarterlyAttendanceSummary,
  calculateWeightedScore,
  getDefaultWorkingDaysForMonth,
  getIndicatorOwnerRole,
  getQuarterMonthNames,
  QUARTERS,
} from '../utils/kpiEngine';

interface HrAttendanceViewProps {
  divisions: DivisionTemplate[];
  employees: EmployeeRecord[];
  assessments: QuarterlyAssessment[];
  selectedQuarter: Quarter;
  year: number;
  onSelectQuarter: (quarter: Quarter) => void;
  onUpdateAttendanceDetail: (
    employeeId: string,
    detail: QuarterlyAttendanceRecord
  ) => void;
  onUpdateQuarterPolicyMode: (policyMode: AttendancePolicyMode) => void;
}

type MonthViewMode = 0 | 1 | 2 | 'summary';

function resolveEmployeeAttendanceRecord(
  assessment: QuarterlyAssessment | undefined,
  attendanceIndicatorId: string | undefined,
  quarter: Quarter,
  fallbackPolicy: AttendancePolicyMode
): QuarterlyAttendanceRecord {
  const entry = attendanceIndicatorId
    ? assessment?.indicatorEntries.find((e) => e.indicatorId === attendanceIndicatorId)
    : undefined;
  if (
    entry?.attendanceDetail &&
    Array.isArray(entry.attendanceDetail.months) &&
    entry.attendanceDetail.months.length === 3
  ) {
    return entry.attendanceDetail;
  }
  return buildDefaultAttendanceRecord(quarter, entry?.actualValue ?? 95, fallbackPolicy);
}

function updateMonthItemSafely(
  current: MonthlyAttendanceItem,
  field: keyof Pick<
    MonthlyAttendanceItem,
    | 'totalWorkingDays'
    | 'presentDays'
    | 'sickDays'
    | 'unexcusedSickDays'
    | 'annualLeaveDays'
    | 'lateCount'
  >,
  rawValue: number
): MonthlyAttendanceItem {
  const clean = Number.isFinite(rawValue) ? Math.max(0, Math.round(rawValue)) : 0;
  const curUnexcusedSick = Math.max(0, Math.round(current.unexcusedSickDays || 0));

  if (field === 'lateCount') {
    return { ...current, unexcusedSickDays: curUnexcusedSick, lateCount: Math.min(31, clean) };
  }

  if (field === 'totalWorkingDays') {
    const nextTotal = Math.max(1, Math.min(31, clean || 1));
    const nextSick = Math.min(current.sickDays, nextTotal);
    const nextUnexcusedSick = Math.min(curUnexcusedSick, nextTotal - nextSick);
    const nextLeave = Math.min(
      current.annualLeaveDays,
      nextTotal - nextSick - nextUnexcusedSick
    );
    const nextPresent = Math.min(
      current.presentDays,
      nextTotal - nextSick - nextUnexcusedSick - nextLeave
    );
    return {
      ...current,
      totalWorkingDays: nextTotal,
      presentDays: nextPresent,
      sickDays: nextSick,
      unexcusedSickDays: nextUnexcusedSick,
      annualLeaveDays: nextLeave,
    };
  }

  const total = Math.max(1, current.totalWorkingDays);
  const clamped = Math.min(total, clean);

  // Helper to trim remaining fields in priority order if sum exceeds totalWorkingDays
  let present = field === 'presentDays' ? clamped : current.presentDays;
  let sick = field === 'sickDays' ? clamped : current.sickDays;
  let unexcusedSick = field === 'unexcusedSickDays' ? clamped : curUnexcusedSick;
  let leave = field === 'annualLeaveDays' ? clamped : current.annualLeaveDays;

  let excess = Math.max(0, present + sick + unexcusedSick + leave - total);
  if (excess > 0) {
    const order: Array<'present' | 'leave' | 'unexcusedSick' | 'sick'> =
      field === 'presentDays'
        ? ['leave', 'unexcusedSick', 'sick']
        : ['present', 'leave', 'unexcusedSick', 'sick'];
    for (const target of order) {
      if (excess <= 0) break;
      if (target === 'present' && field !== 'presentDays') {
        const cut = Math.min(present, excess);
        present -= cut;
        excess -= cut;
      } else if (target === 'leave' && field !== 'annualLeaveDays') {
        const cut = Math.min(leave, excess);
        leave -= cut;
        excess -= cut;
      } else if (target === 'unexcusedSick' && field !== 'unexcusedSickDays') {
        const cut = Math.min(unexcusedSick, excess);
        unexcusedSick -= cut;
        excess -= cut;
      } else if (target === 'sick' && field !== 'sickDays') {
        const cut = Math.min(sick, excess);
        sick -= cut;
        excess -= cut;
      }
    }
  }

  return {
    ...current,
    presentDays: present,
    sickDays: sick,
    unexcusedSickDays: unexcusedSick,
    annualLeaveDays: leave,
  };
}

export function HrAttendanceView({
  divisions,
  employees,
  assessments,
  selectedQuarter,
  year,
  onSelectQuarter,
  onUpdateAttendanceDetail,
  onUpdateQuarterPolicyMode,
}: HrAttendanceViewProps) {
  const [divisionFilter, setDivisionFilter] = useState<string>('all');
  const [monthTab, setMonthTab] = useState<MonthViewMode>(0);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const monthNames = getQuarterMonthNames(selectedQuarter);

  useEffect(() => {
    setMonthTab(0);
  }, [selectedQuarter]);

  const divMap = new Map(divisions.map((d) => [d.id, d]));

  const visibleEmployees = employees.filter(
    (emp) =>
      emp.status === 'active' &&
      (divisionFilter === 'all' || emp.divisionId === divisionFilter)
  );

  // Determine current active policy mode across quarter assessments (default: fair_excused)
  const sampleQuarterAsmt = assessments.find(
    (a) => a.quarter === selectedQuarter && a.year === year
  );
  const sampleDiv = sampleQuarterAsmt ? divMap.get(sampleQuarterAsmt.divisionId) : undefined;
  const sampleInd = sampleDiv
    ? sampleDiv.indicators.find((i) => getIndicatorOwnerRole(i) === 'hr') ??
      sampleDiv.indicators[0]
    : undefined;
  const sampleEntry = sampleInd
    ? sampleQuarterAsmt?.indicatorEntries.find((e) => e.indicatorId === sampleInd.id)
    : undefined;
  const activePolicyMode: AttendancePolicyMode =
    sampleEntry?.attendanceDetail?.policyMode ?? 'fair_excused';

  // Working days for currently viewed month tab
  const activeMonthIndex = monthTab === 'summary' ? 0 : monthTab;
  const activeMonthName = monthNames[activeMonthIndex];
  const firstEmp = visibleEmployees[0];
  const firstEmpDiv = firstEmp ? divMap.get(firstEmp.divisionId) : undefined;
  const firstEmpInd = firstEmpDiv
    ? firstEmpDiv.indicators.find((i) => getIndicatorOwnerRole(i) === 'hr') ??
      firstEmpDiv.indicators[0]
    : undefined;
  const firstEmpAsmt = firstEmp
    ? assessments.find(
        (a) =>
          a.employeeId === firstEmp.id &&
          a.quarter === selectedQuarter &&
          a.year === year
      )
    : undefined;
  const firstEmpRecord = resolveEmployeeAttendanceRecord(
    firstEmpAsmt,
    firstEmpInd?.id,
    selectedQuarter,
    activePolicyMode
  );
  const activeMonthWorkingDays =
    firstEmpRecord.months[activeMonthIndex]?.totalWorkingDays ??
    getDefaultWorkingDaysForMonth(activeMonthName);

  const handleWorkingDaysChangeAll = (newTotalRaw: number) => {
    const cleanTotal = Math.max(1, Math.min(31, Math.round(newTotalRaw || 1)));
    for (const emp of visibleEmployees) {
      const div = divMap.get(emp.divisionId);
      const hrInd =
        div?.indicators.find((i) => getIndicatorOwnerRole(i) === 'hr') ??
        div?.indicators[0];
      const asmt = assessments.find(
        (a) =>
          a.employeeId === emp.id &&
          a.quarter === selectedQuarter &&
          a.year === year
      );
      if (!hrInd || !asmt) continue;
      const record = resolveEmployeeAttendanceRecord(
        asmt,
        hrInd.id,
        selectedQuarter,
        activePolicyMode
      );
      const nextMonths = record.months.map((m, idx) =>
        idx === activeMonthIndex
          ? updateMonthItemSafely(m, 'totalWorkingDays', cleanTotal)
          : m
      );
      onUpdateAttendanceDetail(emp.id, { ...record, months: nextMonths });
    }
  };

  const handleSaveNotify = () => {
    setSavedNotice(
      `Manual attendance recap (${selectedQuarter} ${year}) has been synced to every employee's KPI weight.`
    );
    window.setTimeout(() => setSavedNotice(null), 4000);
  };

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-sm font-mono font-semibold text-blue-700">
            HR PANEL (MASTER) · INDICATOR #1 (ATTENDANCE & WORKING-HOURS COMPLIANCE)
          </div>
          <h1 className="text-xl font-bold text-slate-900 mt-1">
            Manual Monthly Attendance Entry ({selectedQuarter} {year})
          </h1>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">
            Record working days, sick leave, annual leave, and lateness each month. The quarterly average is automatically locked in the Employee Panel and drives 20%–25% of the KPI score.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {savedNotice && (
            <span role="status" className="text-sm font-medium text-emerald-700">
              {savedNotice}
            </span>
          )}
          <button
            type="button"
            onClick={handleSaveNotify}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Confirm HR Sync</span>
          </button>
        </div>
      </div>

      {/* Fair Policy Explanation & Toggle */}
      <section
        aria-label="Attendance objectivity policy"
        className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldCheck
              className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Objective Scoring Policy for Sick & Annual Leave
              </h2>
              <p className="text-sm text-slate-600 mt-0.5 leading-relaxed">
                {activePolicyMode === 'fair_excused' ? (
                  <>
                    <strong>Fair Mode active:</strong> Sick leave (Doctor's Note) & Annual Leave are{' '}
                    <strong>employee rights</strong> (do not reduce the KPI). Formula:{' '}
                    <span className="font-mono text-slate-800">
                      (Present + Excused Sick + Leave) ÷ Working Days − (Late × 0.5%)
                    </span>
                    . Only <strong>Unexcused Sick</strong>, <strong>Absent (Alpha)</strong>, &{' '}
                    <strong>Lateness</strong> reduce the percentage.
                  </>
                ) : (
                  <>
                    <strong>Strict Physical Mode active:</strong> Only physical attendance days count. Formula:{' '}
                    <span className="font-mono text-slate-800">
                      Present ÷ Working Days − (Late × 0.5%)
                    </span>
                    . All kinds of sick leave and leave lower the physical attendance percentage.
                  </>
                )}
              </p>
            </div>
          </div>

          <div
            role="group"
            aria-label="Select attendance policy mode"
            className="flex flex-wrap sm:inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg shrink-0 self-start lg:self-center max-w-full"
          >
            <button
              type="button"
              onClick={() => onUpdateQuarterPolicyMode('fair_excused')}
              aria-pressed={activePolicyMode === 'fair_excused'}
              className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                activePolicyMode === 'fair_excused'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Fair Mode (Sick & Leave Rights)
            </button>
            <button
              type="button"
              onClick={() => onUpdateQuarterPolicyMode('physical_strict')}
              aria-pressed={activePolicyMode === 'physical_strict'}
              className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                activePolicyMode === 'physical_strict'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Strict Physical Mode
            </button>
          </div>
        </div>
      </section>

      {/* Filters & Quarter/Month Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="hr-div-filter" className="text-sm font-medium text-slate-600">
              Division:
            </label>
            <select
              id="hr-div-filter"
              value={divisionFilter}
              onChange={(e) => setDivisionFilter(e.target.value)}
              className="text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 focus:bg-white focus:outline-none focus:border-blue-600"
            >
              <option value="all">All Divisions</option>
              {divisions.map((div) => (
                <option key={div.id} value={div.id}>
                  {div.name}
                </option>
              ))}
            </select>

            <div
              role="group"
              aria-label="Select HR Quarter"
              className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg"
            >
              {QUARTERS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onSelectQuarter(q)}
                  className={`px-2.5 py-1 text-sm font-mono font-medium rounded-md transition-colors ${
                    selectedQuarter === q
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 text-sm text-slate-500">
            <Info className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
            <span>Auto Alpha = Working Days − (Present + Excused Sick + Unexcused Sick + Leave)</span>
          </div>
        </div>

        {/* Monthly Sub-tabs + Working Days input */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label={`Months in ${selectedQuarter}`}
            className="flex flex-wrap items-center gap-1.5"
          >
            {monthNames.map((mName, idx) => {
              const selected = monthTab === idx;
              return (
                <button
                  key={mName}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setMonthTab(idx as 0 | 1 | 2)}
                  className={`px-3 py-1.5 text-sm font-medium rounded-lg border transition-colors ${
                    selected
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {mName}
                </button>
              );
            })}
            <button
              type="button"
              role="tab"
              aria-selected={monthTab === 'summary'}
              onClick={() => setMonthTab('summary')}
              className={`px-3 py-1.5 text-sm font-medium rounded-lg border transition-colors ${
                monthTab === 'summary'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {selectedQuarter} Recap (3 Months)
            </button>
          </div>

          {monthTab !== 'summary' && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="hr-month-working-days"
                className="text-sm font-medium text-slate-700"
              >
                Total Working Days {activeMonthName}:
              </label>
              <input
                id="hr-month-working-days"
                type="number"
                min={1}
                max={31}
                value={activeMonthWorkingDays}
                onChange={(e) => handleWorkingDaysChangeAll(Number(e.target.value))}
                className="w-16 px-2.5 py-1 text-sm font-mono tabular-nums font-semibold text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
              />
              <span className="text-sm text-slate-500">days</span>
            </div>
          )}
        </div>
      </div>

      {/* Table: Monthly Input OR 3-Month Summary */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {monthTab !== 'summary' ? (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4 min-w-[180px]">Employee & Division</th>
                  <th className="py-3 px-2 text-center">Present (Days)</th>
                  <th className="py-3 px-2 text-center">Sick (Excused)</th>
                  <th className="py-3 px-2 text-center">Sick (Unexcused)</th>
                  <th className="py-3 px-2 text-center">Annual Leave</th>
                  <th className="py-3 px-2 text-center">Late (x)</th>
                  <th className="py-3 px-2 text-center">Alpha (Auto)</th>
                  <th className="py-3 px-3 text-right">% {activeMonthName}</th>
                  <th className="py-3 px-3 text-right">% {selectedQuarter}</th>
                  <th className="py-3 px-4 text-right">Score & Weight #1</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleEmployees.map((emp) => {
                  const div = divMap.get(emp.divisionId);
                  const attendanceInd =
                    div?.indicators.find((i) => getIndicatorOwnerRole(i) === 'hr') ??
                    div?.indicators[0];
                  const asmt = assessments.find(
                    (a) =>
                      a.employeeId === emp.id &&
                      a.quarter === selectedQuarter &&
                      a.year === year
                  );
                  const record = resolveEmployeeAttendanceRecord(
                    asmt,
                    attendanceInd?.id,
                    selectedQuarter,
                    activePolicyMode
                  );
                  const currentMonth = record.months[activeMonthIndex];
                  const monthMetrics = calculateMonthlyAttendanceMetrics(
                    currentMonth,
                    record.policyMode
                  );
                  const quarterSummary = calculateQuarterlyAttendanceSummary(record);
                  const target = attendanceInd?.defaultTargetValue ?? 95;
                  const weight = attendanceInd?.weight ?? 20;
                  const score = calculateObjectiveScoreFromRatio(
                    quarterSummary.attendancePercent,
                    target,
                    'higher_is_better'
                  );
                  const weighted = calculateWeightedScore(weight, score);
                  const isApproved = asmt?.status === 'approved';

                  const updateField = (
                    field: keyof Pick<
                      MonthlyAttendanceItem,
                      | 'presentDays'
                      | 'sickDays'
                      | 'unexcusedSickDays'
                      | 'annualLeaveDays'
                      | 'lateCount'
                    >,
                    value: number
                  ) => {
                    const nextMonths = record.months.map((m, idx) =>
                      idx === activeMonthIndex ? updateMonthItemSafely(m, field, value) : m
                    );
                    onUpdateAttendanceDetail(emp.id, { ...record, months: nextMonths });
                  };

                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{emp.name}</span>
                          {isApproved && (
                            <Lock
                              className="w-3 h-3 text-slate-400"
                              aria-label="KPI Approved"
                            />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {emp.divisionName} · Weight {weight}%
                        </div>
                      </td>

                      <td className="py-3 px-2 text-center">
                        <label htmlFor={`hr-present-${emp.id}`} className="sr-only">
                          Present {emp.name}
                        </label>
                        <input
                          id={`hr-present-${emp.id}`}
                          type="number"
                          min={0}
                          max={currentMonth.totalWorkingDays}
                          value={currentMonth.presentDays}
                          onChange={(e) =>
                            updateField('presentDays', Number(e.target.value))
                          }
                          className="w-16 px-2 py-1 text-center font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                        />
                      </td>

                      <td className="py-3 px-2 text-center">
                        <label htmlFor={`hr-sick-${emp.id}`} className="sr-only">
                          Excused Sick {emp.name}
                        </label>
                        <input
                          id={`hr-sick-${emp.id}`}
                          type="number"
                          min={0}
                          max={currentMonth.totalWorkingDays}
                          value={currentMonth.sickDays}
                          onChange={(e) => updateField('sickDays', Number(e.target.value))}
                          className="w-14 px-2 py-1 text-center font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                        />
                      </td>

                      <td className="py-3 px-2 text-center">
                        <label htmlFor={`hr-unexcused-sick-${emp.id}`} className="sr-only">
                          Unexcused Sick {emp.name}
                        </label>
                        <input
                          id={`hr-unexcused-sick-${emp.id}`}
                          type="number"
                          min={0}
                          max={currentMonth.totalWorkingDays}
                          value={currentMonth.unexcusedSickDays ?? 0}
                          onChange={(e) =>
                            updateField('unexcusedSickDays', Number(e.target.value))
                          }
                          className="w-14 px-2 py-1 text-center font-mono tabular-nums bg-white border border-rose-200 rounded-md focus:outline-none focus:border-rose-600"
                        />
                      </td>

                      <td className="py-3 px-2 text-center">
                        <label htmlFor={`hr-leave-${emp.id}`} className="sr-only">
                          Annual Leave {emp.name}
                        </label>
                        <input
                          id={`hr-leave-${emp.id}`}
                          type="number"
                          min={0}
                          max={currentMonth.totalWorkingDays}
                          value={currentMonth.annualLeaveDays}
                          onChange={(e) =>
                            updateField('annualLeaveDays', Number(e.target.value))
                          }
                          className="w-14 px-2 py-1 text-center font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                        />
                      </td>

                      <td className="py-3 px-2 text-center">
                        <label htmlFor={`hr-late-${emp.id}`} className="sr-only">
                          Late {emp.name}
                        </label>
                        <input
                          id={`hr-late-${emp.id}`}
                          type="number"
                          min={0}
                          max={31}
                          value={currentMonth.lateCount}
                          onChange={(e) => updateField('lateCount', Number(e.target.value))}
                          className="w-14 px-2 py-1 text-center font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                        />
                      </td>

                      <td className="py-3 px-2.5 text-center font-mono tabular-nums">
                        <span
                          className={
                            monthMetrics.unexcusedAlphaDays > 0
                              ? 'font-bold text-rose-700'
                              : 'text-slate-400'
                          }
                        >
                          {monthMetrics.unexcusedAlphaDays}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {monthMetrics.attendancePercent.toFixed(1)}%
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-700">
                        {quarterSummary.attendancePercent.toFixed(1)}%
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <span className="font-semibold text-slate-900">
                          {score.toFixed(1)}
                        </span>
                        <span className="text-slate-400 mx-1">·</span>
                        <span className="font-bold text-blue-700">
                          {weighted.toFixed(2)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Employee & Division</th>
                  {monthNames.map((mName) => (
                    <th key={mName} className="py-3 px-3 text-right">
                      {mName} (%)
                    </th>
                  ))}
                  <th className="py-3 px-3 text-center">
                    P / S(Exc) / S(Unexc) / L / A / Late
                  </th>
                  <th className="py-3 px-3 text-right">% {selectedQuarter}</th>
                  <th className="py-3 px-3 text-right">Score #1</th>
                  <th className="py-3 px-4 text-right">Weighted Value #1</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleEmployees.map((emp) => {
                  const div = divMap.get(emp.divisionId);
                  const attendanceInd =
                    div?.indicators.find((i) => getIndicatorOwnerRole(i) === 'hr') ??
                    div?.indicators[0];
                  const asmt = assessments.find(
                    (a) =>
                      a.employeeId === emp.id &&
                      a.quarter === selectedQuarter &&
                      a.year === year
                  );
                  const record = resolveEmployeeAttendanceRecord(
                    asmt,
                    attendanceInd?.id,
                    selectedQuarter,
                    activePolicyMode
                  );
                  const quarterSummary = calculateQuarterlyAttendanceSummary(record);
                  const target = attendanceInd?.defaultTargetValue ?? 95;
                  const weight = attendanceInd?.weight ?? 20;
                  const score = calculateObjectiveScoreFromRatio(
                    quarterSummary.attendancePercent,
                    target,
                    'higher_is_better'
                  );
                  const weighted = calculateWeightedScore(weight, score);

                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{emp.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {emp.divisionName} · Weight {weight}%
                        </div>
                      </td>

                      {record.months.map((m) => {
                        const res = calculateMonthlyAttendanceMetrics(m, record.policyMode);
                        return (
                          <td
                            key={m.monthName}
                            className="py-3 px-3 text-right font-mono tabular-nums text-slate-700"
                          >
                            {res.attendancePercent.toFixed(1)}%
                          </td>
                        );
                      })}

                      <td className="py-3 px-3 text-center font-mono tabular-nums text-slate-600">
                        {quarterSummary.presentDays} / {quarterSummary.sickDays} /{' '}
                        <span
                          className={
                            quarterSummary.unexcusedSickDays > 0
                              ? 'font-bold text-rose-700'
                              : ''
                          }
                        >
                          {quarterSummary.unexcusedSickDays}
                        </span>{' '}
                        / {quarterSummary.annualLeaveDays} /{' '}
                        <span
                          className={
                            quarterSummary.unexcusedAlphaDays > 0
                              ? 'font-bold text-rose-700'
                              : ''
                          }
                        >
                          {quarterSummary.unexcusedAlphaDays}
                        </span>{' '}
                        / {quarterSummary.lateCount}
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {quarterSummary.attendancePercent.toFixed(1)}%
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {score.toFixed(1)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-blue-700">
                        {weighted.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
