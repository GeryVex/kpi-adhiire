import {
  CheckCircle2,
  Clock,
  ExternalLink,
  FileDown,
  FileText,
  Lock,
  Paperclip,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  DivisionTemplate,
  EmployeeRecord,
  PlacementDealItem,
  PriorYearRenewalItem,
  Quarter,
  QuarterlyAssessment,
  WorkLogItem,
} from '../types/kpi';
import {
  canPortalEditIndicator,
  evaluateSubIndicatorBreakdown,
  formatFileSize,
  getIndicatorOwnerLabel,
  getIndicatorOwnerRole,
  getPriorYearBaselineKey,
  QUARTERS,
  sanitizeHttpsUrl,
} from '../utils/kpiEngine';
import { PanelSectionNav } from './PanelSectionNav';
import {
  PlacementDealsPanel,
  type PlacementDealFormPayload,
} from './PlacementDealsPanel';
import { RatingLabel } from './RatingLabel';

type PortalSection = 'entry' | 'locked';

interface EmployeePortalViewProps {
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
  onSelectQuarter: (quarter: Quarter) => void;
  onAddWorkLog: (log: WorkLogItem) => void;
  onDeleteWorkLog: (logId: string) => void;
  onAddPlacementDeal?: (
    indicatorId: string,
    payload: PlacementDealFormPayload
  ) => Promise<void> | void;
  onUpdatePlacementDeal?: (
    dealId: string,
    payload: PlacementDealFormPayload
  ) => Promise<void> | void;
  onDeletePlacementDeal?: (dealId: string) => Promise<void> | void;
  onDownloadPlacementExcel?: (scope: 'employee' | 'team') => Promise<void> | void;
  onRefreshPool?: () => Promise<void> | void;
  onSubmitForReview: (assessment: QuarterlyAssessment) => void;
  onExportPdf: () => void;
  lockEmployeeSelector?: boolean;
}

export function EmployeePortalView({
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
  onSelectQuarter,
  onAddWorkLog,
  onDeleteWorkLog,
  onAddPlacementDeal,
  onUpdatePlacementDeal,
  onDeletePlacementDeal,
  onDownloadPlacementExcel,
  onRefreshPool,
  onSubmitForReview,
  onExportPdf,
  lockEmployeeSelector = false,
}: EmployeePortalViewProps) {
  const employeeIndicator =
    division.indicators.find((ind) => getIndicatorOwnerRole(ind) === 'employee') ??
    division.indicators[1] ??
    division.indicators[0];

  const subSpecs = employeeIndicator?.subIndicatorSpecs;
  const subIndicators =
    subSpecs?.map((sp) => sp.name) ??
    employeeIndicator?.subIndicators ?? [
      `Primary Deliverable ${division.name}`,
    ];

  const firstSpec = subSpecs?.[0];
  const [selectedSub, setSelectedSub] = useState<string>(subIndicators[0] ?? '');
  const [title, setTitle] = useState('');
  const [metricActual, setMetricActual] = useState(
    firstSpec
      ? String(firstSpec.defaultTargetValue)
      : employeeIndicator
        ? String(employeeIndicator.defaultTargetValue)
        : '95'
  );
  const [metricTarget, setMetricTarget] = useState(
    firstSpec
      ? String(firstSpec.defaultTargetValue)
      : employeeIndicator
        ? String(employeeIndicator.defaultTargetValue)
        : '90'
  );
  const [evidenceNote, setEvidenceNote] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    type: string;
    size: number;
    previewUrl: string;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Master-detail: menu kiri memilih bagian, hanya bagian itu yang tampil.
  const [activeSection, setActiveSection] = useState<PortalSection>('entry');

  const isLockedApproved = assessment.status === 'approved';
  const canUpload = employeeIndicator
    ? canPortalEditIndicator('employee', getIndicatorOwnerRole(employeeIndicator), assessment.status)
    : false;

  const entryMap = new Map(assessment.indicatorEntries.map((e) => [e.indicatorId, e]));
  const empEntry = employeeIndicator ? entryMap.get(employeeIndicator.id) : undefined;
  const assessmentLogs = workLogs.filter((l) => l.assessmentId === assessment.id);
  const employeeOwnLogs = assessmentLogs.filter(
    (l) => l.indicatorId === employeeIndicator?.id
  );
  const isPlacementDealsIndicator =
    division.id === 'div_placement' && employeeIndicator?.id === 'plc_2';
  const employeeOwnDeals = placementDeals.filter(
    (d) =>
      d.assessmentId === assessment.id &&
      d.indicatorId === employeeIndicator?.id
  );
  const quarterPriorRenewals = priorYearRenewals.filter(
    (r) => r.quarter === selectedQuarter
  );
  const divisionPriorBaselineOverride =
    priorYearRenewalOverrides[
      getPriorYearBaselineKey(selectedQuarter, division.id)
    ] ?? null;
  const subBreakdown = employeeIndicator
    ? evaluateSubIndicatorBreakdown(employeeIndicator, employeeOwnLogs)
    : null;
  const lockedIndicators = division.indicators.filter(
    (ind) => ind.id !== employeeIndicator?.id
  );

  const activeSubValue = subIndicators.includes(selectedSub)
    ? selectedSub
    : subIndicators[0] ?? '';
  const activeSpec = subSpecs?.find((sp) => sp.name === activeSubValue);
  const activeUnit = activeSpec?.unit ?? employeeIndicator?.unit ?? '%';

  useEffect(() => {
    const defaultSub = subIndicators[0] ?? '';
    setSelectedSub(defaultSub);
    const spec = subSpecs?.find((sp) => sp.name === defaultSub);
    const defaultVal = spec
      ? String(spec.defaultTargetValue)
      : employeeIndicator
        ? String(employeeIndicator.defaultTargetValue)
        : '90';
    setMetricActual(defaultVal);
    setMetricTarget(defaultVal);
  }, [division.id, employeeIndicator?.id]);

  const handleSelectSub = (subName: string) => {
    setSelectedSub(subName);
    const spec = subSpecs?.find((sp) => sp.name === subName);
    if (spec) {
      setMetricActual(String(spec.defaultTargetValue));
      setMetricTarget(String(spec.defaultTargetValue));
    } else if (employeeIndicator) {
      setMetricActual(String(employeeIndicator.defaultTargetValue));
      setMetricTarget(String(employeeIndicator.defaultTargetValue));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setFormError('Maximum file size is 20 MB.');
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    setSelectedFile({
      name: file.name,
      type: file.type || 'application/octet-stream',
      size: file.size,
      previewUrl,
    });
    setFormError(null);
  };

  const handleUploadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeIndicator || !canUpload) return;

    const cleanTitle = title.trim();
    const actualNum = Number(metricActual);
    const targetNum = Number(metricTarget);
    const urlCheck = sanitizeHttpsUrl(externalUrl);

    if (cleanTitle.length < 3) {
      setFormError('Work title must be at least 3 characters.');
      return;
    }
    if (
      !Number.isFinite(actualNum) ||
      actualNum < 0 ||
      !Number.isFinite(targetNum) ||
      targetNum <= 0
    ) {
      setFormError('Actual and target values must be valid numbers.');
      return;
    }
    if (!urlCheck.valid) {
      setFormError('Document link must start with a valid https:// URL.');
      return;
    }

    const newLog: WorkLogItem = {
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      assessmentId: assessment.id,
      employeeId: selectedEmployee.id,
      divisionId: division.id,
      indicatorId: employeeIndicator.id,
      subIndicatorName: activeSubValue,
      quarter: selectedQuarter,
      year: assessment.year,
      title: cleanTitle,
      metricActual: actualNum,
      metricTarget: targetNum,
      unit: activeUnit,
      evidenceNote:
        evidenceNote.trim() ||
        `Work evidence for sub-indicator: ${activeSubValue}`,
      attachmentName: selectedFile?.name ?? '',
      attachmentType: selectedFile?.type ?? '',
      attachmentSize: selectedFile?.size ?? 0,
      attachmentUrl: urlCheck.sanitized,
      attachmentLocalPreviewUrl: selectedFile?.previewUrl,
      verificationStatus: 'pending',
      createdAtIso: new Date().toISOString(),
    };

    onAddWorkLog(newLog);
    setTitle('');
    setEvidenceNote('');
    setExternalUrl('');
    setSelectedFile(null);
    setFormError(null);
    setNotice('Work & evidence uploaded successfully. Indicator #2 weight updated automatically.');
    window.setTimeout(() => setNotice(null), 4000);
  };

  const handleSendToManager = () => {
    if (isLockedApproved) return;
    onSubmitForReview({
      ...assessment,
      status: 'submitted',
      updatedAtIso: new Date().toISOString(),
    });
    setNotice('Your quarterly KPI report has been submitted to your Manager for verification.');
    window.setTimeout(() => setNotice(null), 4000);
  };

  return (
    <div className="space-y-6">
      {/* Top Employee Selector & Quarter Switcher */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {lockEmployeeSelector ? (
            <div>
              <div className="text-[11px] font-medium text-slate-500 mb-1">
                Active Employee Account
              </div>
              <div className="text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                {selectedEmployee.name} — {selectedEmployee.divisionName}
              </div>
            </div>
          ) : (
            <div>
              <label
                htmlFor="employee-portal-select"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                Sign In as Employee
              </label>
              <select
                id="employee-portal-select"
                value={selectedEmployee.id}
                onChange={(e) => onSelectEmployee(e.target.value)}
                className="text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 focus:bg-white focus:outline-none focus:border-blue-600"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} — {emp.divisionName}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <div className="text-[11px] font-medium text-slate-500 mb-1">
              Quarter Period
            </div>
            <div
              role="group"
              aria-label="Select Employee Quarter"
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
                  {q} {assessment.year}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isLockedApproved && (
            <button
              type="button"
              onClick={handleSendToManager}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {assessment.status === 'submitted'
                  ? 'Resend to Manager'
                  : 'Request Manager Review'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download My PDF</span>
          </button>
        </div>
      </section>

      {notice && (
        <div
          role="status"
          className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-medium px-4 py-3 rounded-lg"
        >
          {notice}
        </div>
      )}

      {/* Employee KPI Score Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="text-sm font-medium text-blue-700">
            Employee Panel · {selectedQuarter} {assessment.year}
          </div>
          <h1 className="text-xl font-bold text-slate-900">{selectedEmployee.name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span>{selectedEmployee.roleTitle}</span>
            <span aria-hidden="true">·</span>
            <span>Division {division.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-700">
              Status:{' '}
              {assessment.status === 'approved'
                ? 'Approved by Manager (Locked)'
                : assessment.status === 'submitted'
                  ? 'Awaiting Manager Verification'
                  : 'Draft Entry'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-6 shrink-0 border-t md:border-t-0 md:border-l border-slate-200 pt-4 md:pt-0 md:pl-6">
          <div>
            <div className="text-sm text-slate-500">Provisional KPI Score</div>
            <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {assessment.totalScore.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="text-sm text-slate-500 mb-1">Category</div>
            <RatingLabel category={assessment.ratingCategory} />
          </div>
        </div>
      </section>

      {/* Master-detail: menu bagian di kiri, isi bagian terpilih di kanan */}
      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <PanelSectionNav
          ariaLabel="Employee Panel sections"
          activeId={activeSection}
          onSelect={(id) => setActiveSection(id as PortalSection)}
          items={[
            {
              id: 'entry',
              label: 'My KPI Entry',
              hint: 'Your Indicator #2 input & evidence',
              badge: assessment.totalScore.toFixed(2),
            },
            {
              id: 'locked',
              label: 'Other Indicators',
              hint: 'Filled by HR & Manager',
              badge: String(lockedIndicators.length),
            },
          ]}
        />

        <div className="min-w-0 space-y-6">
      {/* Active Employee Deliverable & Upload Section (Indicator #2 ONLY) */}
      {activeSection === 'entry' && (employeeIndicator && isPlacementDealsIndicator ? (
        <div className="space-y-4">
          {!canUpload && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-600 flex items-center gap-2">
              <Lock className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
              <span>
                This quarter's assessment has been approved by the Manager, so Placement account input/editing is locked. You can still download the Excel report (.xlsx).
              </span>
            </div>
          )}
          <PlacementDealsPanel
            indicator={employeeIndicator}
            employee={selectedEmployee}
            assessment={assessment}
            deals={employeeOwnDeals}
            priorYearRenewals={quarterPriorRenewals}
            priorYearBaselineOverride={divisionPriorBaselineOverride}
            teamRenewalBoundCount={teamRenewalBoundCount}
            selectedQuarter={selectedQuarter}
            canEdit={canUpload && Boolean(onAddPlacementDeal)}
            canVerify={false}
            canManagePriorYear={false}
            allowTeamExcelExport={false}
            onAddDeal={(payload) => onAddPlacementDeal?.(employeeIndicator.id, payload)}
            onUpdateDeal={(dealId, payload) => onUpdatePlacementDeal?.(dealId, payload)}
            onDeleteDeal={(dealId) => onDeletePlacementDeal?.(dealId)}
            onDownloadExcel={(scope) => onDownloadPlacementExcel?.(scope)}
            onRefreshPool={onRefreshPool}
          />
        </div>
      ) : (
        employeeIndicator && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bg-white border border-blue-200 rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-mono font-semibold text-blue-700">
                  INDICATOR #{employeeIndicator.no} · WEIGHT {employeeIndicator.weight}% (ACTIVE FOR EMPLOYEE)
                </div>
                <h2 className="text-sm font-semibold text-slate-900 mt-1 leading-relaxed">
                  {employeeIndicator.name}
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Target: {employeeIndicator.targetDescription}
                </p>
              </div>
            </div>

            {/* Live Indicator #2 Calculation Box */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 grid grid-cols-3 gap-3 text-sm">
              <div>
                <div className="text-[11px] text-slate-500">Actual</div>
                <div className="font-mono font-bold tabular-nums text-slate-900 mt-0.5">
                  {empEntry?.actualValue ?? 0} {employeeIndicator.unit}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Objective Score</div>
                <div className="font-mono font-bold tabular-nums text-slate-900 mt-0.5">
                  {empEntry ? empEntry.objectiveScore.toFixed(1) : '0.0'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Final Score</div>
                <div className="font-mono font-bold tabular-nums text-blue-700 mt-0.5">
                  {empEntry ? empEntry.weightedScore.toFixed(2) : '0.00'}
                </div>
              </div>
            </div>

            {/* Turunan Indikator selector chips */}
            <div className="space-y-1.5">
              <div className="text-sm font-semibold text-slate-800">
                Sub-Indicators to Complete:
              </div>
              <div className="space-y-1.5">
                {subIndicators.map((sub, idx) => {
                  const isSelected = activeSubValue === sub;
                  const specItem = subBreakdown?.items.find((it) => it.name === sub);
                  const logCount = employeeOwnLogs.filter(
                    (l) => l.subIndicatorName === sub
                  ).length;
                  return (
                    <button
                      key={sub}
                      type="button"
                      onClick={() => handleSelectSub(sub)}
                      className={`w-full text-left px-3 py-2 rounded-lg border text-sm transition-colors space-y-1 ${
                        isSelected
                          ? 'bg-blue-50 border-blue-300 text-blue-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className={isSelected ? 'font-semibold' : 'font-medium'}>
                          2.{idx + 1} {sub}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums shrink-0 text-slate-600">
                          {specItem ? `Weight ${specItem.weight}% · ` : ''}
                          {logCount} evidence
                        </span>
                      </div>
                      {specItem && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span>{specItem.targetDescription}</span>
                          <span className="font-mono tabular-nums font-medium text-blue-700">
                            {specItem.actualValue !== null
                              ? `${specItem.actualValue} ${specItem.unit} (Score ${specItem.weightedScore.toFixed(2)}/${(specItem.weight * 0.9).toFixed(2)})`
                              : 'No evidence yet'}
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Upload Form */}
            {canUpload ? (
              <form onSubmit={handleUploadSubmit} className="space-y-3 pt-2 border-t border-slate-100">
                <div className="text-sm font-semibold text-slate-900">
                  Upload Completed Work
                </div>

                <div>
                  <label
                    htmlFor="emp-sub-select"
                    className="block text-[11px] font-medium text-slate-700 mb-1"
                  >
                    Indicator #2 Sub-Indicator
                  </label>
                  <select
                    id="emp-sub-select"
                    value={activeSubValue}
                    onChange={(e) => handleSelectSub(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    {subIndicators.map((sub) => {
                      const sp = subSpecs?.find((item) => item.name === sub);
                      return (
                        <option key={sub} value={sub}>
                          {sp ? `${sub} (${sp.weight}%)` : sub}
                        </option>
                      );
                    })}
                  </select>
                  {activeSpec && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Criteria ({activeSpec.weight}%): {activeSpec.targetDescription}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="emp-work-title"
                    className="block text-[11px] font-medium text-slate-700 mb-1"
                  >
                    Work Title / Deliverable
                  </label>
                  <input
                    id="emp-work-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Fire Treaty Placement for PT Asuransi ABC"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="emp-work-actual"
                      className="block text-[11px] font-medium text-slate-700 mb-1"
                    >
                      Actual ({activeUnit})
                    </label>
                    <input
                      id="emp-work-actual"
                      type="number"
                      step="0.1"
                      min="0"
                      value={metricActual}
                      onChange={(e) => setMetricActual(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                      required
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="emp-work-target"
                      className="block text-[11px] font-medium text-slate-700 mb-1"
                    >
                      Target ({activeUnit})
                    </label>
                    <input
                      id="emp-work-target"
                      type="number"
                      step="0.1"
                      min="0.1"
                      value={metricTarget}
                      onChange={(e) => setMetricTarget(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="emp-work-note"
                    className="block text-[11px] font-medium text-slate-700 mb-1"
                  >
                    Notes / Slip Number / Reference
                  </label>
                  <textarea
                    id="emp-work-note"
                    rows={2}
                    value={evidenceNote}
                    onChange={(e) => setEvidenceNote(e.target.value)}
                    placeholder="e.g. Slip CS-2026-088 signed & entered into the system."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="emp-file-upload"
                    className="block text-[11px] font-medium text-slate-700"
                  >
                    Upload Evidence File (PDF, Excel, Word, or Image)
                  </label>
                  <label
                    htmlFor="emp-file-upload"
                    className="flex items-center justify-between gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer text-sm text-slate-700"
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <Upload className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {selectedFile
                          ? `${selectedFile.name} (${formatFileSize(selectedFile.size)})`
                          : 'Choose an evidence file from your device...'}
                      </span>
                    </span>
                    <span className="text-[11px] font-medium text-blue-700 shrink-0">
                      Choose File
                    </span>
                  </label>
                  <input
                    id="emp-file-upload"
                    type="file"
                    accept=".pdf,.xlsx,.xls,.csv,.doc,.docx,.png,.jpg,.jpeg"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </div>

                <div>
                  <label
                    htmlFor="emp-doc-url"
                    className="block text-[11px] font-medium text-slate-700 mb-1"
                  >
                    Cloud Document Link (Optional, starts with https://)
                  </label>
                  <input
                    id="emp-doc-url"
                    type="url"
                    value={externalUrl}
                    onChange={(e) => setExternalUrl(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>

                {formError && (
                  <p role="alert" className="text-sm font-medium text-red-600">
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Upload & Auto-Calculate Score</span>
                </button>
              </form>
            ) : (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-600 flex items-center gap-2">
                <Lock className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                <span>
                  This quarter's assessment has been approved by the Manager, so new uploads are locked.
                </span>
              </div>
            )}
          </div>

          {/* Right Column: Employee Uploaded Deliverables History */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Uploaded Work & Evidence List ({selectedQuarter} {assessment.year})
                </h2>
                <p className="text-sm text-slate-500 mt-0.5">
                  Each piece of evidence is averaged into Indicator #2 achievement and reviewed by the Manager
                </p>
              </div>
              <span className="text-sm font-mono text-slate-600 tabular-nums">
                {employeeOwnLogs.length} item
              </span>
            </div>

            {employeeOwnLogs.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
                No evidence has been uploaded for {selectedQuarter} yet. Please fill in the form on the side.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {employeeOwnLogs.map((log) => (
                  <div key={log.id} className="py-3.5 flex items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {log.title}
                        </span>
                        {log.verificationStatus === 'verified' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Verified by Manager</span>
                          </span>
                        ) : log.verificationStatus === 'revision' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Needs Revision</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Awaiting Review</span>
                          </span>
                        )}
                      </div>

                      {log.subIndicatorName && (
                        <div className="text-[11px] font-medium text-blue-700">
                          Sub-indicator: {log.subIndicatorName}
                        </div>
                      )}

                      <div className="text-sm text-slate-600">{log.evidenceNote}</div>

                      {(log.attachmentName || log.attachmentUrl) && (
                        <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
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
                              <FileText className="w-3 h-3" aria-hidden="true" />
                              <span>Open Evidence Link</span>
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="text-right shrink-0 space-y-2">
                      <div className="font-mono tabular-nums text-sm">
                        <div className="font-semibold text-slate-900">
                          {log.metricActual} {log.unit}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Target: {log.metricTarget} {log.unit}
                        </div>
                      </div>
                      {!isLockedApproved && (
                        <button
                          type="button"
                          onClick={() => onDeleteWorkLog(log.id)}
                          aria-label={`Delete activity ${log.title}`}
                          className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-red-600 transition-colors"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
        )
      ))}

      {/* Locked Indicators Table (HR #1 & Manager #3..#7) */}
      {activeSection === 'locked' && (
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Locked Indicators — Filled by HR & Manager (Real-Time Transparency)
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              The indicators below cannot be changed by the Employee to maintain assessment objectivity
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-3 w-10 text-center">No</th>
                <th className="py-3 px-4 min-w-[230px]">Performance Indicator</th>
                <th className="py-3 px-3 w-20 text-center">Weight</th>
                <th className="py-3 px-4 min-w-[200px]">Input Source (Locked)</th>
                <th className="py-3 px-3 w-28 text-right">Actual</th>
                <th className="py-3 px-3 w-20 text-right">Score</th>
                <th className="py-3 px-3 w-28 text-right">Final Score</th>
                <th className="py-3 px-4 min-w-[180px]">Manager Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lockedIndicators.map((ind) => {
                const entry = entryMap.get(ind.id);
                const ownerRole = getIndicatorOwnerRole(ind);
                return (
                  <tr key={ind.id} className="align-top bg-slate-50/40">
                    <td className="py-3 px-3 text-center font-mono text-slate-500">
                      {ind.no}
                    </td>
                    <td className="py-3 px-4 text-slate-900 font-medium leading-relaxed">
                      <div>{ind.name}</div>
                      <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                        Target: {ind.targetDescription}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center font-mono tabular-nums font-semibold text-slate-800">
                      {ind.weight}%
                    </td>
                    <td className="py-3 px-4">
                      <div className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                        <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                        <span>{getIndicatorOwnerLabel(ownerRole)}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {ind.lockReason ?? 'Locked on Employee Panel'}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">
                      {entry
                        ? ind.inputMode === 'checklist'
                          ? `${entry.actualValue}/${entry.targetValue} criteria`
                          : `${entry.actualValue} ${ind.unit}`
                        : '-'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {entry ? entry.objectiveScore.toFixed(1) : '0.0'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-blue-700">
                      {entry ? entry.weightedScore.toFixed(2) : '0.00'}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {entry?.feedbackAtasan || '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      )}
        </div>
      </div>
    </div>
  );
}
