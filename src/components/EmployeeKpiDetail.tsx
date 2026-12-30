import {
  ArrowLeft,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  Clock,
  ExternalLink,
  FileDown,
  Lock,
  Paperclip,
  Plus,
  RefreshCw,
  Save,
  Square,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  AssessmentStatus,
  DivisionTemplate,
  EmployeeRecord,
  IndicatorEntry,
  PlacementDealItem,
  PriorYearRenewalItem,
  Quarter,
  QuarterlyAssessment,
  WorkLogItem,
  WorkLogVerificationStatus,
} from '../types/kpi';
import {
  calculateObjectiveScoreFromRatio,
  calculateWeightedScore,
  computeCumulativeBrokerageIdr,
  evaluatePlacementDealBreakdown,
  evaluateSubIndicatorBreakdown,
  formatFileSize,
  formatRupiah,
  getIndicatorOwnerLabel,
  getIndicatorOwnerRole,
  getPriorYearBaselineKey,
  RATING_SCALE,
  recalculateAssessment,
} from '../utils/kpiEngine';
import {
  PlacementDealsPanel,
  type PlacementDealFormPayload,
  type PriorYearRenewalFormPayload,
} from './PlacementDealsPanel';
import { RatingLabel } from './RatingLabel';

interface EmployeeKpiDetailProps {
  employees: EmployeeRecord[];
  selectedEmployee: EmployeeRecord;
  division: DivisionTemplate;
  assessment: QuarterlyAssessment;
  workLogs: WorkLogItem[];
  placementDeals?: PlacementDealItem[];
  priorYearRenewals?: PriorYearRenewalItem[];
  priorYearRenewalOverrides?: Record<string, number>;
  teamRenewalBoundCount?: number;
  selectedQuarter: Quarter;
  onSelectEmployee: (employeeId: string) => void;
  onBackToOverview: () => void;
  onOpenHrPanel: () => void;
  onSaveAssessment: (updated: QuarterlyAssessment) => void;
  onSyncCompanyAchievement: (companyActualPct: number) => void;
  onAddWorkLog: (log: WorkLogItem) => void;
  onVerifyWorkLog: (logId: string, status: WorkLogVerificationStatus) => void;
  onAddPlacementDeal?: (
    indicatorId: string,
    payload: PlacementDealFormPayload
  ) => Promise<void> | void;
  onUpdatePlacementDeal?: (
    dealId: string,
    payload: PlacementDealFormPayload
  ) => Promise<void> | void;
  onDeletePlacementDeal?: (dealId: string) => Promise<void> | void;
  onVerifyPlacementDeal?: (
    dealId: string,
    status: WorkLogVerificationStatus
  ) => Promise<void> | void;
  onAddPriorYearRenewal?: (
    quarter: Quarter,
    payload: PriorYearRenewalFormPayload
  ) => Promise<void> | void;
  onDeletePriorYearRenewal?: (itemId: string) => Promise<void> | void;
  onSetPriorYearBaselineOverride?: (
    quarter: Quarter,
    baselineCount: number | null
  ) => Promise<void> | void;
  onSetBrokerageAnnualTarget?: (target: number | null) => Promise<void> | void;
  onDownloadPlacementExcel?: (scope: 'employee' | 'team') => Promise<void> | void;
  onRefreshPool?: () => Promise<void> | void;
  onExportPdf: () => void;
  allowOpenHrPanel?: boolean;
  allowTeamPlacementExcel?: boolean;
  isViewingSelfAsManager?: boolean;
}

export function EmployeeKpiDetail({
  employees,
  selectedEmployee,
  division,
  assessment,
  workLogs,
  placementDeals = [],
  priorYearRenewals = [],
  priorYearRenewalOverrides = {},
  teamRenewalBoundCount,
  selectedQuarter,
  onSelectEmployee,
  onBackToOverview,
  onOpenHrPanel,
  onSaveAssessment,
  onSyncCompanyAchievement,
  onAddWorkLog,
  onVerifyWorkLog,
  onAddPlacementDeal,
  onUpdatePlacementDeal,
  onDeletePlacementDeal,
  onVerifyPlacementDeal,
  onAddPriorYearRenewal,
  onDeletePriorYearRenewal,
  onSetPriorYearBaselineOverride,
  onSetBrokerageAnnualTarget,
  onDownloadPlacementExcel,
  onRefreshPool,
  onExportPdf,
  allowOpenHrPanel = false,
  allowTeamPlacementExcel = false,
  isViewingSelfAsManager = false,
}: EmployeeKpiDetailProps) {
  const [draft, setDraft] = useState<QuarterlyAssessment>(assessment);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  // Detail Placement (panel 14 kolom + target brokerage) disembunyikan default
  // supaya Manager Panel tidak jadi gulungan raksasa; dibuka lewat toggle atau
  // tautan "Manage & Verify Placement Table" di matriks indikator.
  const [placementOpen, setPlacementOpen] = useState(false);
  // Tabel referensi skala nilai (statis) juga disembunyikan default.
  const [ratingScaleOpen, setRatingScaleOpen] = useState(false);

  const openPlacementDetail = () => {
    setPlacementOpen(true);
    window.setTimeout(() => {
      document
        .getElementById('placement-deals-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  // Quick work log form state
  const [logModalIndicatorId, setLogModalIndicatorId] = useState<string | null>(null);
  const [logTitle, setLogTitle] = useState('');
  const [logSubIndicator, setLogSubIndicator] = useState('');
  const [logActual, setLogActual] = useState('');
  const [logTarget, setLogTarget] = useState('');
  const [logNote, setLogNote] = useState('');
  const [logError, setLogError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(assessment);
  }, [assessment]);

  const indicatorLogs = workLogs.filter((l) => l.assessmentId === assessment.id);
  const assessmentDeals = placementDeals.filter((d) => d.assessmentId === assessment.id);
  const quarterPriorRenewals = priorYearRenewals.filter(
    (r) => r.quarter === selectedQuarter
  );
  const divisionPriorBaselineOverride =
    priorYearRenewalOverrides[
      getPriorYearBaselineKey(selectedQuarter, division.id)
    ] ?? null;
  const computedTeamRenewalBoundCount =
    typeof teamRenewalBoundCount === 'number'
      ? teamRenewalBoundCount
      : placementDeals.filter(
          (d) =>
            d.divisionId === 'div_placement' &&
            d.quarter === selectedQuarter &&
            d.year === assessment.year &&
            d.indicatorId === 'plc_2' &&
            d.dealType === 'Renewal' &&
            d.status === 'Bound'
        ).length;
  const plc2Indicator =
    division.id === 'div_placement'
      ? division.indicators.find((i) => i.id === 'plc_2')
      : undefined;
  const plc2Deals = plc2Indicator
    ? assessmentDeals.filter((d) => d.indicatorId === plc2Indicator.id)
    : [];
  const plc2BoundCount = plc2Deals.filter((d) => d.status === 'Bound').length;

  // Model A — Target Brokerage Income TAHUNAN (per tahun) + akumulasi income YTD
  // (seluruh deal tim divisi s/d kuartal terpilih). Dipakai kartu realisasi & skor.
  const brokerageAnnualTarget =
    division.id === 'div_placement'
      ? Math.max(
          0,
          Number(division.brokerageAnnualTargets?.[String(assessment.year)]) || 0
        )
      : 0;
  const brokerageCumulativeActualIdr =
    plc2Indicator && brokerageAnnualTarget > 0
      ? computeCumulativeBrokerageIdr(
          placementDeals,
          division.id,
          plc2Indicator.id,
          assessment.year,
          selectedQuarter
        )
      : 0;
  const entryMap = new Map(draft.indicatorEntries.map((e) => [e.indicatorId, e]));

  const updateEntryAndRecalculate = (
    indicatorId: string,
    updater: (current: IndicatorEntry) => IndicatorEntry
  ) => {
    const updatedEntries = draft.indicatorEntries.map((entry) =>
      entry.indicatorId === indicatorId ? updater(entry) : entry
    );
    const next = recalculateAssessment(
      division,
      { ...draft, indicatorEntries: updatedEntries, updatedAtIso: new Date().toISOString() },
      indicatorLogs,
      assessmentDeals,
      priorYearRenewals,
      priorYearRenewalOverrides,
      computedTeamRenewalBoundCount
    );
    setDraft(next);
    onSaveAssessment(next);
  };

  const handleToggleCriterion = (indicatorId: string, criterionIdx: number) => {
    updateEntryAndRecalculate(indicatorId, (entry) => {
      const exists = entry.checkedCriteriaIndices.includes(criterionIdx);
      const nextIndices = exists
        ? entry.checkedCriteriaIndices.filter((i) => i !== criterionIdx)
        : [...entry.checkedCriteriaIndices, criterionIdx];
      return { ...entry, checkedCriteriaIndices: nextIndices };
    });
  };

  const handleMetricChange = (indicatorId: string, rawVal: string) => {
    const parsed = Number(rawVal);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const ind = division.indicators.find((i) => i.id === indicatorId);
    if (!ind) return;

    const updatedEntries = draft.indicatorEntries.map((entry) => {
      if (entry.indicatorId !== indicatorId) return entry;
      const objectiveScore = calculateObjectiveScoreFromRatio(
        parsed,
        entry.targetValue || ind.defaultTargetValue,
        ind.direction
      );
      return {
        ...entry,
        actualValue: parsed,
        objectiveScore,
        weightedScore: calculateWeightedScore(ind.weight, objectiveScore),
      };
    });

    const totalScore = Number(
      updatedEntries.reduce((s, e) => s + e.weightedScore, 0).toFixed(2)
    );
    const next = recalculateAssessment(
      division,
      { ...draft, indicatorEntries: updatedEntries, totalScore, updatedAtIso: new Date().toISOString() },
      indicatorLogs,
      assessmentDeals,
      priorYearRenewals,
      priorYearRenewalOverrides,
      computedTeamRenewalBoundCount
    );
    setDraft(next);
    onSaveAssessment(next);
  };

  const handleFeedbackChange = (indicatorId: string, text: string) => {
    setDraft((prev) => ({
      ...prev,
      indicatorEntries: prev.indicatorEntries.map((e) =>
        e.indicatorId === indicatorId ? { ...e, feedbackAtasan: text } : e
      ),
    }));
  };

  const handleSave = (nextStatus?: AssessmentStatus) => {
    const toSave: QuarterlyAssessment = {
      ...draft,
      status: nextStatus ?? draft.status,
      updatedAtIso: new Date().toISOString(),
    };
    setDraft(toSave);
    onSaveAssessment(toSave);
    setSaveNotice(
      nextStatus === 'approved'
        ? 'Assessment approved by Manager and saved in real time.'
        : 'KPI changes and automatic weights saved successfully.'
    );
    window.setTimeout(() => setSaveNotice(null), 3500);
  };

  const openLogModal = (indicatorId: string) => {
    const ind = division.indicators.find((i) => i.id === indicatorId);
    const firstSub = ind?.subIndicatorSpecs?.[0]?.name ?? ind?.subIndicators?.[0] ?? '';
    const firstSpec = ind?.subIndicatorSpecs?.[0];
    setLogModalIndicatorId(indicatorId);
    setLogTitle('');
    setLogSubIndicator(firstSub);
    setLogActual(
      firstSpec
        ? String(firstSpec.defaultTargetValue)
        : ind
          ? String(ind.defaultTargetValue)
          : '100'
    );
    setLogTarget(
      firstSpec
        ? String(firstSpec.defaultTargetValue)
        : ind
          ? String(ind.defaultTargetValue)
          : '100'
    );
    setLogNote('');
    setLogError(null);
  };

  const handleLogSubIndicatorChange = (nextSub: string) => {
    setLogSubIndicator(nextSub);
    const ind = division.indicators.find((i) => i.id === logModalIndicatorId);
    const spec = ind?.subIndicatorSpecs?.find((sp) => sp.name === nextSub);
    if (spec) {
      setLogActual(String(spec.defaultTargetValue));
      setLogTarget(String(spec.defaultTargetValue));
    }
  };

  const submitWorkLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!logModalIndicatorId) return;
    const ind = division.indicators.find((i) => i.id === logModalIndicatorId);
    if (!ind) return;

    const cleanTitle = logTitle.trim();
    const actualNum = Number(logActual);
    const targetNum = Number(logTarget);
    if (cleanTitle.length < 3) {
      setLogError('Activity name must be at least 3 characters.');
      return;
    }
    if (
      !Number.isFinite(actualNum) ||
      actualNum < 0 ||
      !Number.isFinite(targetNum) ||
      targetNum <= 0
    ) {
      setLogError('Actual and target values must be valid numbers.');
      return;
    }

    const resolvedSubName =
      logSubIndicator || ind.subIndicatorSpecs?.[0]?.name || ind.subIndicators?.[0] || '';
    const resolvedSpec = ind.subIndicatorSpecs?.find((sp) => sp.name === resolvedSubName);

    const newLog: WorkLogItem = {
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      assessmentId: assessment.id,
      employeeId: selectedEmployee.id,
      divisionId: division.id,
      indicatorId: ind.id,
      subIndicatorName: resolvedSubName,
      quarter: selectedQuarter,
      year: assessment.year,
      title: cleanTitle,
      metricActual: actualNum,
      metricTarget: targetNum,
      unit: resolvedSpec?.unit ?? ind.unit,
      evidenceNote: logNote.trim() || 'Recorded in quarterly tracking',
      attachmentName: '',
      attachmentType: '',
      attachmentSize: 0,
      attachmentUrl: '',
      verificationStatus: 'verified',
      createdAtIso: new Date().toISOString(),
    };

    onAddWorkLog(newLog);
    setLogModalIndicatorId(null);
    setSaveNotice('Quarterly activity added and objective score updated.');
    window.setTimeout(() => setSaveNotice(null), 3500);
  };

  const activeModalIndicator = division.indicators.find(
    (i) => i.id === logModalIndicatorId
  );
  const activeModalSpec = activeModalIndicator?.subIndicatorSpecs?.find(
    (sp) => sp.name === logSubIndicator
  );
  const activeModalUnit = activeModalSpec?.unit ?? activeModalIndicator?.unit ?? '%';

  return (
    <div className="space-y-6">
      {/* Context Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onBackToOverview}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Overview</span>
          </button>

          <div className="flex items-center gap-2">
            <label htmlFor="detail-employee-select" className="text-sm font-medium text-slate-600">
              Employee:
            </label>
            <select
              id="detail-employee-select"
              value={selectedEmployee.id}
              onChange={(e) => onSelectEmployee(e.target.value)}
              className="text-sm font-medium text-slate-900 bg-white border border-slate-200 rounded-lg px-3 py-1.5 focus:outline-none focus:border-blue-600"
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} — {emp.divisionName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {saveNotice && (
            <span role="status" className="text-sm font-medium text-emerald-700">
              {saveNotice}
            </span>
          )}
          {!isViewingSelfAsManager && (
            <>
              <button
                type="button"
                onClick={() => handleSave()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save Assessment</span>
              </button>
              <button
                type="button"
                onClick={() => handleSave('approved')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
              >
                <span>Approve (Manager)</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
          >
            <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export Employee PDF</span>
          </button>
        </div>
      </div>

      {isViewingSelfAsManager && (
        <div
          role="status"
          className="bg-amber-50 border border-amber-200 text-amber-900 text-sm px-4 py-3 rounded-xl flex items-center gap-2"
        >
          <Lock className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
          <span>
            You are viewing your own KPI profile. Indicators #3–#7 and the final approval are assessed by the Director / HR Master to maintain objectivity; please use the{' '}
            <strong>My KPI</strong> tab to upload Indicator #2 work evidence.
          </span>
        </div>
      )}

      {/* Employee Header Card (Excel Identity + Live Score) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="text-sm font-medium text-blue-700">
            Manager Panel · Key Performance Indicator (KPI) · {selectedQuarter} {draft.year}
          </div>
          <h1 className="text-xl font-bold text-slate-900">{selectedEmployee.name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span>{selectedEmployee.roleTitle}</span>
            <span aria-hidden="true">·</span>
            <span>Division {division.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-sm text-slate-500">
              Status:{' '}
              {draft.status === 'approved'
                ? 'Approved by Manager'
                : draft.status === 'submitted'
                  ? 'Awaiting Review'
                  : 'Draft'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-6 shrink-0 border-t md:border-t-0 md:border-l border-slate-200 pt-4 md:pt-0 md:pl-6">
          <div>
            <div className="text-sm text-slate-500">Total Automatic Weighted Score</div>
            <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {draft.totalScore.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="text-sm text-slate-500 mb-1">Assessment Category</div>
            <RatingLabel category={draft.ratingCategory} />
          </div>
        </div>
      </section>

      {/* Main Excel-Structured KPI Assessment Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Performance Indicator Matrix & Role Separation (HR · Employee · Manager)
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Indicator #1 is filled by HR, Indicator #2 & its sub-indicators are uploaded by the Employee, and Indicators #3–#7 are objectively assessed by the Manager
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-sm font-semibold text-slate-600">
                <th className="py-3 px-3 w-10 text-center">No</th>
                <th className="py-3 px-4 min-w-[240px]">Performance Indicator & Data Source</th>
                <th className="py-3 px-3 w-20 text-center">Weight</th>
                <th className="py-3 px-4 min-w-[200px]">Target / Objective Criteria</th>
                <th className="py-3 px-4 min-w-[240px]">Actual & Work Evidence</th>
                <th className="py-3 px-3 w-20 text-right">Score</th>
                <th className="py-3 px-3 w-32 text-right">Final Score (Weight x Score)</th>
                <th className="py-3 px-4 min-w-[200px]">Manager Feedback</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {division.indicators.map((ind) => {
                const entry = entryMap.get(ind.id);
                const logsForInd = indicatorLogs.filter((l) => l.indicatorId === ind.id);
                const ownerRole = getIndicatorOwnerRole(ind);
                const isHrLocked = ownerRole === 'hr';
                const isEmployeeOwned = ownerRole === 'employee';
                const isCompanyTarget = ind.name
                  .toLowerCase()
                  .includes('company achievement');

                return (
                  <tr key={ind.id} className="align-top hover:bg-slate-50/60">
                    <td className="py-3.5 px-3 text-center font-mono font-medium text-slate-500">
                      {ind.no}
                    </td>
                    <td className="py-3.5 px-4 space-y-1.5">
                      <div className="text-slate-900 font-medium leading-relaxed">
                        {ind.name}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        {isHrLocked ? (
                          <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                            <Lock className="w-3 h-3 text-slate-500" aria-hidden="true" />
                            <span>{getIndicatorOwnerLabel(ownerRole)}</span>
                          </span>
                        ) : isEmployeeOwned ? (
                          <span className="inline-flex items-center gap-1 font-medium text-blue-700">
                            <span>{getIndicatorOwnerLabel(ownerRole)}</span>
                          </span>
                        ) : (
                          <span className="font-medium text-emerald-700">
                            {getIndicatorOwnerLabel(ownerRole)}
                          </span>
                        )}
                      </div>
                      {ind.subIndicatorSpecs && ind.subIndicatorSpecs.length > 0 ? (
                        <ul className="space-y-1 pt-1 text-[11px] text-slate-600">
                          {ind.subIndicatorSpecs.map((sp, spIdx) => (
                            <li key={sp.name} className="flex items-start justify-between gap-2">
                              <span>
                                2.{spIdx + 1} {sp.name}
                              </span>
                              <span className="font-mono font-semibold text-slate-700 shrink-0">
                                {sp.weight}%
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        ind.subIndicators &&
                        ind.subIndicators.length > 0 && (
                          <div className="text-[11px] text-slate-500 pt-0.5">
                            Sub-indicators: {ind.subIndicators.join(' · ')}
                          </div>
                        )
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-center font-mono tabular-nums font-semibold text-slate-800">
                      {ind.weight}%
                    </td>
                    <td className="py-3.5 px-4 space-y-1">
                      <div className="text-slate-700 leading-relaxed">
                        {ind.targetDescription}
                      </div>
                      {ind.objectiveGuidance && (
                        <div className="text-[11px] text-slate-500 leading-relaxed">
                          {ind.objectiveGuidance}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 space-y-2">
                      {ind.inputMode === 'checklist' && ind.checklistCriteria ? (
                        <div className="space-y-1.5">
                          {ind.checklistCriteria.map((criterion, cIdx) => {
                            const checked =
                              entry?.checkedCriteriaIndices.includes(cIdx) ?? false;
                            return (
                              <button
                                key={cIdx}
                                type="button"
                                disabled={isViewingSelfAsManager}
                                onClick={() => handleToggleCriterion(ind.id, cIdx)}
                                className="w-full flex items-start gap-2 text-left text-sm text-slate-700 hover:text-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
                              >
                                {checked ? (
                                  <CheckSquare
                                    className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Square
                                    className="w-4 h-4 text-slate-400 shrink-0 mt-0.5"
                                    aria-hidden="true"
                                  />
                                )}
                                <span className={checked ? 'text-slate-900' : 'text-slate-500'}>
                                  {criterion}
                                </span>
                              </button>
                            );
                          })}
                          <div className="text-[11px] font-mono text-slate-500 pt-1">
                            Met: {entry?.actualValue ?? 0}/
                            {entry?.targetValue ?? ind.checklistCriteria.length} criteria
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {division.id === 'div_placement' && ind.id === 'plc_2' ? (
                            (() => {
                              const plcBreakdown = evaluatePlacementDealBreakdown(
                                ind,
                                plc2Deals,
                                {
                                  priorYearDeals: quarterPriorRenewals,
                                  priorYearOverrideCount: divisionPriorBaselineOverride,
                                  teamRenewalBoundCount: computedTeamRenewalBoundCount,
                                }
                              );
                              return (
                                <div className="space-y-1.5">
                                  <div className="text-[11px] font-medium text-slate-700">
                                    Pipeline Summary ({plcBreakdown.totalAccounts} accounts ·{' '}
                                    {formatRupiah(plcBreakdown.totalActualBrokerage, true)}):
                                  </div>
                                  <div className="space-y-1 bg-slate-50 border border-slate-200 rounded-md p-2">
                                    {plcBreakdown.items.map((item, itemIdx) => (
                                      <div
                                        key={item.key}
                                        className="flex items-center justify-between gap-2 text-[11px]"
                                      >
                                        <span
                                          className="text-slate-600 truncate max-w-[140px]"
                                          title={item.name}
                                        >
                                          2.{itemIdx + 1} ({item.weight}%)
                                        </span>
                                        <span className="font-mono tabular-nums text-slate-800 shrink-0">
                                          {item.actualValue !== null
                                            ? `${item.actualValue.toFixed(1)}% → ${item.weightedScore.toFixed(2)}`
                                            : '0 accounts'}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={openPlacementDetail}
                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:text-blue-800"
                                  >
                                    <span>
                                      Manage &amp; Verify Placement Table ({plc2Deals.length} accounts) ↓
                                    </span>
                                  </button>
                                </div>
                              );
                            })()
                          ) : ind.subIndicatorSpecs &&
                            ind.subIndicatorSpecs.length > 0 &&
                            logsForInd.length > 0 ? (
                            (() => {
                              const breakdown = evaluateSubIndicatorBreakdown(ind, logsForInd);
                              return breakdown ? (
                                <div className="space-y-1.5">
                                  <div className="text-[11px] font-medium text-slate-700">
                                    Component Achievement ({breakdown.coveredWeight}% / {breakdown.totalSubWeight}% weight filled):
                                  </div>
                                  <div className="space-y-1 bg-slate-50 border border-slate-200 rounded-md p-2">
                                    {breakdown.items.map((item, itemIdx) => (
                                      <div
                                        key={item.name}
                                        className="flex items-center justify-between gap-2 text-[11px]"
                                      >
                                        <span className="text-slate-600 truncate max-w-[140px]" title={item.name}>
                                          2.{itemIdx + 1} ({item.weight}%)
                                        </span>
                                        <span className="font-mono tabular-nums text-slate-800 shrink-0">
                                          {item.actualValue !== null
                                            ? `${item.actualValue} ${item.unit} → ${item.weightedScore.toFixed(2)}`
                                            : '0 evidence'}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ) : null;
                            })()
                          ) : (
                            <div className="flex items-center gap-2">
                              <label
                                htmlFor={`actual-${ind.id}`}
                                className="text-[11px] text-slate-500 shrink-0"
                              >
                                Actual:
                              </label>
                              <input
                                id={`actual-${ind.id}`}
                                type="number"
                                step="0.1"
                                min="0"
                                disabled={isHrLocked || isViewingSelfAsManager}
                                value={entry?.actualValue ?? 0}
                                onChange={(e) => handleMetricChange(ind.id, e.target.value)}
                                className="w-20 px-2 py-1 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
                              />
                              <span className="text-[11px] text-slate-500">{ind.unit}</span>
                            </div>
                          )}

                          {isHrLocked &&
                            (allowOpenHrPanel ? (
                              <button
                                type="button"
                                onClick={onOpenHrPanel}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-blue-700"
                              >
                                <Lock className="w-3 h-3" aria-hidden="true" />
                                <span>Locked · Edit in HR Panel</span>
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                                <Lock className="w-3 h-3" aria-hidden="true" />
                                <span>Locked · Filled by HR</span>
                              </span>
                            ))}

                          {isEmployeeOwned &&
                            !(division.id === 'div_placement' && ind.id === 'plc_2') && (
                              <button
                                type="button"
                                onClick={() => openLogModal(ind.id)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:text-blue-800"
                              >
                                <Plus className="w-3 h-3" aria-hidden="true" />
                                <span>Record / Review Evidence ({logsForInd.length})</span>
                              </button>
                            )}

                          {isCompanyTarget && entry && !isViewingSelfAsManager && (
                            <button
                              type="button"
                              onClick={() => {
                                onSyncCompanyAchievement(entry.actualValue);
                                setSaveNotice(
                                  `Company Achievement (${entry.actualValue}%) applied to all employees for ${selectedQuarter}.`
                                );
                                window.setTimeout(() => setSaveNotice(null), 3500);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:text-emerald-800"
                            >
                              <RefreshCw className="w-3 h-3" aria-hidden="true" />
                              <span>Apply to All Employees ({selectedQuarter})</span>
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {entry ? entry.objectiveScore.toFixed(1) : '0.0'}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums font-bold text-blue-700">
                      {entry ? entry.weightedScore.toFixed(2) : '0.00'}
                    </td>
                    <td className="py-3.5 px-4">
                      <label htmlFor={`fb-${ind.id}`} className="sr-only">
                        Manager feedback for indicator {ind.no}
                      </label>
                      <textarea
                        id={`fb-${ind.id}`}
                        rows={2}
                        disabled={isViewingSelfAsManager}
                        value={entry?.feedbackAtasan ?? ''}
                        onChange={(e) => handleFeedbackChange(ind.id, e.target.value)}
                        placeholder="Manager objective notes..."
                        className="w-full px-2.5 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:bg-white focus:outline-none focus:border-blue-600 disabled:opacity-70"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 border-t border-slate-200 text-sm font-bold text-slate-900">
                <td className="py-3 px-3" />
                <td className="py-3 px-4">TOTAL WEIGHT & FINAL SCORE</td>
                <td className="py-3 px-3 text-center font-mono tabular-nums">100%</td>
                <td className="py-3 px-4 font-normal text-slate-600" colSpan={2}>
                  Final Category: {draft.ratingCategory}
                </td>
                <td className="py-3 px-3 text-right font-mono text-slate-500">—</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums text-sm text-blue-700">
                  {draft.totalScore.toFixed(2)}
                </td>
                <td className="py-3 px-4" />
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Placement 14-Column Evidence & Sub-Weight Panel (Placement Division Only) */}
      {plc2Indicator && (
        <section
          id="placement-deals-section"
          aria-label="Placement Pipeline & Brokerage Detail"
          className="space-y-5 scroll-mt-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setPlacementOpen((v) => !v)}
              aria-expanded={placementOpen}
              className="w-full flex items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900">
                  Placement Pipeline &amp; Brokerage Detail
                </h2>
                <p className="text-sm text-slate-500 mt-0.5">
                  14-column weekly pipeline, brokerage target, and prior-year Renewal pool for Indicator #2
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="hidden sm:block text-sm font-mono tabular-nums text-slate-500">
                  {plc2Deals.length} accounts · {plc2BoundCount} Bound
                </span>
                <span className="inline-flex items-center gap-1 text-sm font-medium text-blue-700">
                  <span className="hidden sm:inline">
                    {placementOpen ? 'Hide' : 'Show'}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform motion-reduce:transition-none ${
                      placementOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </span>
              </div>
            </button>
          </div>

          {placementOpen && (
          <PlacementDealsPanel
            indicator={plc2Indicator}
            employee={selectedEmployee}
            assessment={draft}
            deals={plc2Deals}
            priorYearRenewals={quarterPriorRenewals}
            priorYearBaselineOverride={divisionPriorBaselineOverride}
            teamRenewalBoundCount={computedTeamRenewalBoundCount}
            brokerageAnnualTarget={brokerageAnnualTarget}
            brokerageCumulativeActualIdr={brokerageCumulativeActualIdr}
            selectedQuarter={selectedQuarter}
            canEdit={!isViewingSelfAsManager && Boolean(onAddPlacementDeal)}
            canVerify={!isViewingSelfAsManager && Boolean(onVerifyPlacementDeal)}
            canManageBrokerageTarget={
              !isViewingSelfAsManager && Boolean(onSetBrokerageAnnualTarget)
            }
            onSetBrokerageAnnualTarget={(target) =>
              onSetBrokerageAnnualTarget?.(target)
            }
            canManagePriorYear={
              !isViewingSelfAsManager &&
              Boolean(onSetPriorYearBaselineOverride)
            }
            allowTeamExcelExport={allowTeamPlacementExcel}
            onAddDeal={(payload) => onAddPlacementDeal?.(plc2Indicator.id, payload)}
            onUpdateDeal={(dealId, payload) => onUpdatePlacementDeal?.(dealId, payload)}
            onDeleteDeal={(dealId) => onDeletePlacementDeal?.(dealId)}
            onVerifyDeal={(dealId, status) => onVerifyPlacementDeal?.(dealId, status)}
            onAddPriorYearRenewal={(payload) =>
              onAddPriorYearRenewal?.(selectedQuarter, payload)
            }
            onDeletePriorYearRenewal={(itemId) => onDeletePriorYearRenewal?.(itemId)}
            onSetPriorYearBaselineOverride={(baselineCount) =>
              onSetPriorYearBaselineOverride?.(selectedQuarter, baselineCount)
            }
            onDownloadExcel={(scope) => onDownloadPlacementExcel?.(scope)}
            onRefreshPool={onRefreshPool}
          />
          )}
        </section>
      )}

      {/* Bottom Grid: Work Log History + Rating Scale Reference & Manager Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Work Evidence & Employee Uploads ({selectedQuarter} {draft.year})
              </h2>
              <p className="text-sm text-slate-500 mt-0.5">
                Verify the work results uploaded by the employee under Indicator #2 and the HR attendance summary
              </p>
            </div>
            <span className="text-sm font-mono text-slate-500 tabular-nums">
              {indicatorLogs.length} records
            </span>
          </div>

          {indicatorLogs.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
              No work evidence has been uploaded for this quarter yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {indicatorLogs.map((log) => {
                const ind = division.indicators.find((i) => i.id === log.indicatorId);
                return (
                  <div key={log.id} className="py-3.5 flex items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">{log.title}</span>
                        {log.verificationStatus === 'verified' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Verified</span>
                          </span>
                        ) : log.verificationStatus === 'revision' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Needs Revision</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Awaiting Verification</span>
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] text-slate-500">
                        Indicator #{ind?.no ?? '-'}
                        {log.subIndicatorName ? ` · ${log.subIndicatorName}` : ''} ·{' '}
                        {log.evidenceNote}
                      </div>

                      {(log.attachmentName || log.attachmentUrl) && (
                        <div className="flex flex-wrap items-center gap-3 text-[11px]">
                          {log.attachmentName && (
                            <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                              <Paperclip className="w-3 h-3 text-slate-500" aria-hidden="true" />
                              {log.attachmentLocalPreviewUrl ? (
                                <a
                                  href={log.attachmentLocalPreviewUrl}
                                  download={log.attachmentName}
                                  className="text-blue-700 hover:underline"
                                >
                                  {log.attachmentName}
                                  {log.attachmentSize
                                    ? ` (${formatFileSize(log.attachmentSize)})`
                                    : ''}
                                </a>
                              ) : (
                                <span>
                                  {log.attachmentName}
                                  {log.attachmentSize
                                    ? ` (${formatFileSize(log.attachmentSize)})`
                                    : ''}
                                </span>
                              )}
                            </span>
                          )}
                          {log.attachmentUrl && (
                            <a
                              href={log.attachmentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium"
                            >
                              <span>Open Link</span>
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          )}
                        </div>
                      )}

                      {ind && getIndicatorOwnerRole(ind) === 'employee' && !isViewingSelfAsManager && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => onVerifyWorkLog(log.id, 'verified')}
                            className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                              log.verificationStatus === 'verified'
                                ? 'bg-emerald-700 text-white border-emerald-700'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            Verify
                          </button>
                          <button
                            type="button"
                            onClick={() => onVerifyWorkLog(log.id, 'revision')}
                            className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                              log.verificationStatus === 'revision'
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            Request Revision
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="text-right shrink-0 font-mono tabular-nums text-sm">
                      <div className="font-semibold text-slate-900">
                        {log.metricActual} {log.unit}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Target: {log.metricTarget} {log.unit}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div>
            <button
              type="button"
              onClick={() => setRatingScaleOpen((v) => !v)}
              aria-expanded={ratingScaleOpen}
              className="w-full flex items-center justify-between gap-2 mb-3 text-left focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
            >
              <h2 className="text-sm font-semibold text-slate-900">
                Performance Rating Scale (Excel Standard)
              </h2>
              <span className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 shrink-0">
                <span className="hidden sm:inline">
                  {ratingScaleOpen ? 'Hide' : 'Show'}
                </span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform motion-reduce:transition-none ${
                    ratingScaleOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </span>
            </button>
            {ratingScaleOpen && (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 font-semibold">Score</th>
                  <th className="py-2 font-semibold">Category</th>
                  <th className="py-2 font-semibold">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {RATING_SCALE.map((row) => (
                  <tr key={row.range}>
                    <td className="py-2 font-mono tabular-nums font-semibold text-slate-800 whitespace-nowrap pr-3">
                      {row.range}
                    </td>
                    <td className="py-2 font-medium text-slate-900 pr-3 whitespace-nowrap">
                      {row.category}
                    </td>
                    <td className="py-2 text-slate-600">{row.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            )}
          </div>

          <div>
            <label
              htmlFor="manager-overall-note"
              className="block text-sm font-semibold text-slate-900 mb-1.5"
            >
              Evaluation Summary & Manager Direction
            </label>
            <textarea
              id="manager-overall-note"
              rows={3}
              disabled={isViewingSelfAsManager}
              value={draft.managerNote}
              onChange={(e) => setDraft({ ...draft, managerNote: e.target.value })}
              placeholder="Write the quarterly performance conclusion and development plan..."
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:border-blue-600 disabled:opacity-70"
            />
          </div>
        </section>
      </div>

      {/* Add Work Log Modal */}
      {logModalIndicatorId && activeModalIndicator && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="worklog-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div>
              <h3 id="worklog-modal-title" className="text-base font-semibold text-slate-900">
                Record Quarterly Activity ({selectedQuarter})
              </h3>
              <p className="text-sm text-slate-500 mt-1">
                Indicator #{activeModalIndicator.no}: {activeModalIndicator.name}
              </p>
            </div>

            <form onSubmit={submitWorkLog} className="space-y-3.5">
              {activeModalIndicator.subIndicators &&
                activeModalIndicator.subIndicators.length > 0 && (
                  <div>
                    <label
                      htmlFor="worklog-sub"
                      className="block text-sm font-medium text-slate-700 mb-1"
                    >
                      Sub-Indicator
                    </label>
                    <select
                      id="worklog-sub"
                      value={logSubIndicator}
                      onChange={(e) => handleLogSubIndicatorChange(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-600"
                    >
                      {activeModalIndicator.subIndicators.map((sub) => {
                        const sp = activeModalIndicator.subIndicatorSpecs?.find(
                          (item) => item.name === sub
                        );
                        return (
                          <option key={sub} value={sub}>
                            {sp ? `${sub} (${sp.weight}%)` : sub}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}

              <div>
                <label
                  htmlFor="worklog-title"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Activity Name / Deliverable
                </label>
                <input
                  id="worklog-title"
                  type="text"
                  value={logTitle}
                  onChange={(e) => setLogTitle(e.target.value)}
                  placeholder="e.g. Preparing the Q2 Treaty Offering Slip"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="worklog-actual"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Actual ({activeModalUnit})
                  </label>
                  <input
                    id="worklog-actual"
                    type="number"
                    step="0.1"
                    min="0"
                    value={logActual}
                    onChange={(e) => setLogActual(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="worklog-target"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Target ({activeModalUnit})
                  </label>
                  <input
                    id="worklog-target"
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={logTarget}
                    onChange={(e) => setLogTarget(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="worklog-note"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Evidence Notes / Document Number
                </label>
                <textarea
                  id="worklog-note"
                  rows={2}
                  value={logNote}
                  onChange={(e) => setLogNote(e.target.value)}
                  placeholder="e.g. Slip number OS-2026-041 completed in 2 business days."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              {logError && (
                <p role="alert" className="text-sm text-red-600 font-medium">
                  {logError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLogModalIndicatorId(null)}
                  className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                >
                  Save & Calculate Score
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
