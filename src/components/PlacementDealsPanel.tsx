import {
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  History,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  EmployeeRecord,
  KpiIndicator,
  PlacementCurrency,
  PlacementDealItem,
  PlacementDealStatus,
  PlacementDealType,
  PlacementLineOfBusiness,
  PriorYearRenewalItem,
  Quarter,
  QuarterlyAssessment,
  WorkLogVerificationStatus,
} from '../types/kpi';
import {
  CURRENCY_IDR_REFERENCE_RATES,
  evaluatePlacementDealBreakdown,
  formatCurrencyAmount,
  formatRupiah,
  PLACEMENT_CURRENCIES,
  PLACEMENT_LINES_OF_BUSINESS,
} from '../utils/kpiEngine';

export interface PlacementDealFormPayload {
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

export interface PriorYearRenewalFormPayload {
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
  remarks?: string;
}

interface PlacementDealsPanelProps {
  indicator: KpiIndicator;
  employee: EmployeeRecord;
  assessment: QuarterlyAssessment;
  deals: PlacementDealItem[];
  priorYearRenewals?: PriorYearRenewalItem[];
  priorYearBaselineOverride?: number | null;
  teamRenewalBoundCount?: number;
  brokerageAnnualTarget?: number;
  brokerageCumulativeActualIdr?: number;
  selectedQuarter: Quarter;
  canEdit: boolean;
  canVerify: boolean;
  canManagePriorYear?: boolean;
  canManageBrokerageTarget?: boolean;
  allowTeamExcelExport?: boolean;
  onAddDeal: (payload: PlacementDealFormPayload) => Promise<void> | void;
  onUpdateDeal: (dealId: string, payload: PlacementDealFormPayload) => Promise<void> | void;
  onDeleteDeal: (dealId: string) => Promise<void> | void;
  onVerifyDeal?: (dealId: string, status: WorkLogVerificationStatus) => Promise<void> | void;
  onAddPriorYearRenewal?: (payload: PriorYearRenewalFormPayload) => Promise<void> | void;
  onDeletePriorYearRenewal?: (itemId: string) => Promise<void> | void;
  onSetPriorYearBaselineOverride?: (baselineCount: number | null) => Promise<void> | void;
  onSetBrokerageAnnualTarget?: (target: number | null) => Promise<void> | void;
  onDownloadExcel: (scope: 'employee' | 'team') => Promise<void> | void;
  onRefreshPool?: () => Promise<void> | void;
}

export function PlacementDealsPanel({
  indicator,
  employee,
  assessment,
  deals,
  priorYearRenewals = [],
  priorYearBaselineOverride = null,
  teamRenewalBoundCount,
  brokerageAnnualTarget = 0,
  brokerageCumulativeActualIdr = 0,
  selectedQuarter,
  canEdit,
  canVerify,
  canManagePriorYear = false,
  canManageBrokerageTarget = false,
  allowTeamExcelExport = false,
  onAddDeal,
  onUpdateDeal,
  onDeleteDeal,
  onVerifyDeal,
  onAddPriorYearRenewal,
  onDeletePriorYearRenewal,
  onSetPriorYearBaselineOverride,
  onSetBrokerageAnnualTarget,
  onDownloadExcel,
  onRefreshPool,
}: PlacementDealsPanelProps) {
  const [activeSubTab, setActiveSubTab] = useState<'pipeline' | 'prior_year'>('pipeline');
  const [statusFilter, setStatusFilter] = useState<'all' | PlacementDealStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | PlacementDealType>('all');
  const [lobFilter, setLobFilter] = useState<'all' | PlacementLineOfBusiness>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isExporting, setIsExporting] = useState<'employee' | 'team' | null>(null);
  const [panelNotice, setPanelNotice] = useState<string | null>(null);

  // Add / Edit 2026 deal modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDealId, setEditingDealId] = useState<string | null>(null);
  const [editingPriorYearRefId, setEditingPriorYearRefId] = useState<string | undefined>(
    undefined
  );
  const [accountInsured, setAccountInsured] = useState('');
  const [cedant, setCedant] = useState('');
  const [lineOfBusiness, setLineOfBusiness] = useState<PlacementLineOfBusiness>('PAR');
  const [placementOwner, setPlacementOwner] = useState(employee.name);
  const [dealType, setDealType] = useState<PlacementDealType>('Renewal');
  const [currency, setCurrency] = useState<PlacementCurrency>('IDR');
  const [idrRate, setIdrRate] = useState('');
  const [targetBrokerage, setTargetBrokerage] = useState('200000000');
  const [actualBrokerage, setActualBrokerage] = useState('0');
  const [requestedCap, setRequestedCap] = useState('100');
  const [placedCap, setPlacedCap] = useState('0');
  const [reinsurancePanel, setReinsurancePanel] = useState('');
  const [brokerReinsurance, setBrokerReinsurance] = useState(
    'PT Adhilintas Reinsurance Brokers'
  );
  const [status, setStatus] = useState<PlacementDealStatus>('In Progress');
  const [remarks, setRemarks] = useState('');
  const [poiStart, setPoiStart] = useState('');
  const [poiEnd, setPoiEnd] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Prior-year 2025 TBA baseline & account entry state
  const [tbaTargetInput, setTbaTargetInput] = useState(
    priorYearBaselineOverride ? String(priorYearBaselineOverride) : ''
  );
  const [isSavingBaseline, setIsSavingBaseline] = useState(false);
  // Target Brokerage Income TAHUNAN (Model A)
  const [brokerageTargetInput, setBrokerageTargetInput] = useState(
    brokerageAnnualTarget > 0 ? String(brokerageAnnualTarget) : ''
  );
  const [isSavingBrokerageTarget, setIsSavingBrokerageTarget] = useState(false);
  const [brokerageTargetError, setBrokerageTargetError] = useState<string | null>(null);
  const [showPriorForm, setShowPriorForm] = useState(false);
  const [pyAccount, setPyAccount] = useState('');
  const [pyCedant, setPyCedant] = useState('');
  const [pyLob, setPyLob] = useState<PlacementLineOfBusiness>('PAR');
  const [pyCurrency, setPyCurrency] = useState<PlacementCurrency>('IDR');
  const [pyBrokerage, setPyBrokerage] = useState('150000000');
  const [pyPanel, setPyPanel] = useState('');
  const [pyBroker, setPyBroker] = useState('PT Adhilintas Reinsurance Brokers');
  const [pyPoiStart, setPyPoiStart] = useState('');
  const [pyPoiEnd, setPyPoiEnd] = useState('');
  const [pyRemarks, setPyRemarks] = useState('');
  const [poolSearch, setPoolSearch] = useState('');
  const [pyError, setPyError] = useState<string | null>(null);
  const [isSavingPrior, setIsSavingPrior] = useState(false);

  useEffect(() => {
    setTbaTargetInput(priorYearBaselineOverride ? String(priorYearBaselineOverride) : '');
  }, [priorYearBaselineOverride, selectedQuarter]);

  useEffect(() => {
    setBrokerageTargetInput(brokerageAnnualTarget > 0 ? String(brokerageAnnualTarget) : '');
    setBrokerageTargetError(null);
  }, [brokerageAnnualTarget, assessment.year]);

  const brokerageCumulativeLabel =
    selectedQuarter === 'Q1' ? 'Q1' : `YTD s/d ${selectedQuarter}`;
  const breakdown = useMemo(
    () =>
      evaluatePlacementDealBreakdown(indicator, deals, {
        priorYearDeals: priorYearRenewals,
        priorYearOverrideCount: priorYearBaselineOverride,
        teamRenewalBoundCount,
        brokerageAnnualTarget,
        cumulativeActualBrokerageIdr: brokerageCumulativeActualIdr,
        brokerageCumulativeLabel,
      }),
    [
      indicator,
      deals,
      priorYearRenewals,
      priorYearBaselineOverride,
      teamRenewalBoundCount,
      brokerageAnnualTarget,
      brokerageCumulativeActualIdr,
      brokerageCumulativeLabel,
    ]
  );

  const filteredDeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return deals.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (typeFilter !== 'all' && d.dealType !== typeFilter) return false;
      if (lobFilter !== 'all' && d.lineOfBusiness !== lobFilter) return false;
      if (!q) return true;
      return (
        d.accountInsured.toLowerCase().includes(q) ||
        d.cedant.toLowerCase().includes(q) ||
        (d.lineOfBusiness ?? '').toLowerCase().includes(q) ||
        d.placementOwner.toLowerCase().includes(q) ||
        (d.reinsurancePanel ?? '').toLowerCase().includes(q) ||
        (d.brokerReinsurance ?? '').toLowerCase().includes(q) ||
        d.remarks.toLowerCase().includes(q)
      );
    });
  }, [deals, statusFilter, typeFilter, lobFilter, searchQuery]);

  const visiblePool = useMemo(() => {
    const q = poolSearch.trim().toLowerCase();
    if (!q) return priorYearRenewals;
    return priorYearRenewals.filter(
      (r) =>
        r.accountInsured.toLowerCase().includes(q) ||
        r.cedant.toLowerCase().includes(q) ||
        (r.lineOfBusiness ?? '').toLowerCase().includes(q) ||
        (r.reinsurancePanel ?? '').toLowerCase().includes(q) ||
        (r.brokerReinsurance ?? '').toLowerCase().includes(q) ||
        (r.claimedByName ?? '').toLowerCase().includes(q) ||
        (r.remarks ?? '').toLowerCase().includes(q)
    );
  }, [priorYearRenewals, poolSearch]);

  const priorYearYear = assessment.year - 1;

  const openAddModal = () => {
    setEditingDealId(null);
    setEditingPriorYearRefId(undefined);
    setAccountInsured('');
    setCedant('');
    setLineOfBusiness('PAR');
    setPlacementOwner(employee.name);
    setDealType('Renewal');
    setCurrency('IDR');
    setIdrRate('');
    setTargetBrokerage('200000000');
    setActualBrokerage('0');
    setRequestedCap('100');
    setPlacedCap('0');
    setReinsurancePanel('');
    setBrokerReinsurance('PT Adhilintas Reinsurance Brokers');
    setStatus('In Progress');
    setRemarks('');
    setPoiStart('');
    setPoiEnd('');
    setFormError(null);
    setModalOpen(true);
  };

  const defaultRateFor = (cur: PlacementCurrency): string =>
    cur === 'IDR' ? '' : String(CURRENCY_IDR_REFERENCE_RATES[cur] ?? '');

  const openRenewalFromPriorYear = (pyItem: PriorYearRenewalItem) => {
    if (pyItem.claimedByEmployeeId) {
      return;
    }
    setEditingDealId(null);
    setEditingPriorYearRefId(pyItem.id);
    setAccountInsured(pyItem.accountInsured);
    setCedant(pyItem.cedant);
    setLineOfBusiness(pyItem.lineOfBusiness);
    setPlacementOwner(employee.name);
    setDealType('Renewal');
    setCurrency(pyItem.currency);
    setIdrRate(defaultRateFor(pyItem.currency));
    setTargetBrokerage(String(pyItem.priorYearBrokerageIncome));
    setActualBrokerage('0');
    setRequestedCap('100');
    setPlacedCap('0');
    setReinsurancePanel(pyItem.reinsurancePanel);
    setBrokerReinsurance(pyItem.brokerReinsurance);
    setStatus('In Progress');
    setRemarks(`Renewal from the ${priorYearYear} pool (${pyItem.accountInsured})`);
    // Bawa POI dari pool sebagai acuan awal (dapat disesuaikan untuk periode baru).
    setPoiStart(pyItem.poiStart ?? '');
    setPoiEnd(pyItem.poiEnd ?? '');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (deal: PlacementDealItem) => {
    setEditingDealId(deal.id);
    setEditingPriorYearRefId(deal.priorYearRefId);
    setAccountInsured(deal.accountInsured);
    setCedant(deal.cedant);
    setLineOfBusiness(deal.lineOfBusiness ?? 'PAR');
    setPlacementOwner(deal.placementOwner);
    setDealType(deal.dealType);
    setCurrency(deal.currency ?? 'IDR');
    setIdrRate(
      (deal.currency ?? 'IDR') === 'IDR'
        ? ''
        : deal.idrRate && deal.idrRate > 0
          ? String(deal.idrRate)
          : defaultRateFor(deal.currency ?? 'IDR')
    );
    setTargetBrokerage(String(deal.targetBrokerageIncome));
    setActualBrokerage(String(deal.actualBrokerageIncome));
    setRequestedCap(String(deal.requestedCapacityPct));
    setPlacedCap(String(deal.placedCapacityPct));
    setReinsurancePanel(deal.reinsurancePanel ?? '');
    setBrokerReinsurance(deal.brokerReinsurance ?? 'PT Adhilintas Reinsurance Brokers');
    setStatus(deal.status);
    setRemarks(deal.remarks);
    setPoiStart(deal.poiStart ?? '');
    setPoiEnd(deal.poiEnd ?? '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleStatusPresetChange = (nextStatus: PlacementDealStatus) => {
    setStatus(nextStatus);
    if (nextStatus === 'Bound') {
      if (Number(actualBrokerage) === 0 && Number(targetBrokerage) > 0) {
        setActualBrokerage(targetBrokerage);
      }
      if (Number(placedCap) === 0 && Number(requestedCap) > 0) {
        setPlacedCap(requestedCap);
      }
    } else if (nextStatus === 'Lost') {
      setActualBrokerage('0');
      setPlacedCap('0');
    }
  };

  const handleCurrencyPresetChange = (nextCurrency: PlacementCurrency) => {
    setCurrency(nextCurrency);
    setIdrRate(defaultRateFor(nextCurrency));
    if (!editingDealId && !editingPriorYearRefId) {
      if (nextCurrency === 'IDR' && targetBrokerage === '15000') {
        setTargetBrokerage('200000000');
      } else if (nextCurrency !== 'IDR' && targetBrokerage === '200000000') {
        setTargetBrokerage('15000');
      }
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAccount = accountInsured.trim();
    const cleanCedant = cedant.trim();
    const cleanOwner = placementOwner.trim() || employee.name;
    const cleanPanel = reinsurancePanel.trim();
    const cleanBroker = brokerReinsurance.trim();
    const targetBrokNum = Number(targetBrokerage);
    const actualBrokNum = Number(actualBrokerage);
    const reqCapNum = Number(requestedCap);
    const placedCapNum = Number(placedCap);

    if (cleanAccount.length < 2) {
      setFormError('Account / Insured name must be at least 2 characters.');
      return;
    }
    if (cleanCedant.length < 2) {
      setFormError('Cedant name must be at least 2 characters.');
      return;
    }
    if (cleanPanel.length < 2) {
      setFormError('Reinsurance Panel is required (at least 2 characters).');
      return;
    }
    if (cleanBroker.length < 2) {
      setFormError('Broker Reinsurance is required (at least 2 characters).');
      return;
    }
    if (
      !Number.isFinite(targetBrokNum) ||
      targetBrokNum < 0 ||
      !Number.isFinite(actualBrokNum) ||
      actualBrokNum < 0
    ) {
      setFormError('Target and Actual Brokerage Income must be numbers >= 0.');
      return;
    }
    if (
      !Number.isFinite(reqCapNum) ||
      reqCapNum < 0 ||
      !Number.isFinite(placedCapNum) ||
      placedCapNum < 0
    ) {
      setFormError('Requested Capacity (%) and Placed Capacity (%) must be numbers >= 0.');
      return;
    }
    const idrRateNum = Number(idrRate);
    if (currency !== 'IDR' && (!Number.isFinite(idrRateNum) || idrRateNum <= 0)) {
      setFormError(
        `Enter the IDR exchange rate for ${currency} as a number greater than 0 (e.g. 16000).`
      );
      return;
    }
    if (status === 'Lost' && remarks.trim().length < 3) {
      setFormError('For a Lost status, please provide a reason in the Reason if Lost / Remarks field.');
      return;
    }

    const payload: PlacementDealFormPayload = {
      accountInsured: cleanAccount,
      cedant: cleanCedant,
      lineOfBusiness,
      placementOwner: cleanOwner,
      dealType,
      currency,
      ...(currency !== 'IDR' ? { idrRate: idrRateNum } : {}),
      targetBrokerageIncome: Math.round(targetBrokNum),
      actualBrokerageIncome: Math.round(actualBrokNum),
      requestedCapacityPct: reqCapNum,
      placedCapacityPct: placedCapNum,
      reinsurancePanel: cleanPanel,
      brokerReinsurance: cleanBroker,
      status,
      remarks: remarks.trim(),
      poiStart: poiStart.trim(),
      poiEnd: poiEnd.trim(),
      ...(editingPriorYearRefId ? { priorYearRefId: editingPriorYearRefId } : {}),
    };

    setIsSaving(true);
    setFormError(null);
    try {
      if (editingDealId) {
        await onUpdateDeal(editingDealId, payload);
        setPanelNotice('Placement account row updated and the Indicator #2 weight recalculated.');
      } else {
        await onAddDeal(payload);
        setPanelNotice('New Placement account added and the Indicator #2 weight updated automatically.');
      }
      setModalOpen(false);
      setActiveSubTab('pipeline');
      window.setTimeout(() => setPanelNotice(null), 4000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save Placement data.');
      void onRefreshPool?.();
    } finally {
      setIsSaving(false);
    }
  };

  const handleApplyBrokerageTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSetBrokerageAnnualTarget) return;
    const raw = brokerageTargetInput.trim();
    setBrokerageTargetError(null);
    if (!raw) {
      setIsSavingBrokerageTarget(true);
      try {
        await onSetBrokerageAnnualTarget(null);
        setPanelNotice(
          `Annual Brokerage Income target for ${assessment.year} removed — Brokerage Income Realization reverts to per-deal targets.`
        );
        window.setTimeout(() => setPanelNotice(null), 4000);
      } catch (err) {
        setBrokerageTargetError(
          err instanceof Error ? err.message : 'Gagal menghapus target.'
        );
      } finally {
        setIsSavingBrokerageTarget(false);
      }
      return;
    }

    const parsed = Math.round(Number(raw));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setBrokerageTargetError('The annual Brokerage Income target must be a number greater than 0.');
      return;
    }
    setIsSavingBrokerageTarget(true);
    try {
      await onSetBrokerageAnnualTarget(parsed);
      setPanelNotice(
        `Annual Brokerage Income target for ${assessment.year} set to ${formatRupiah(parsed, true)} — cumulative (YTD) realization updated automatically.`
      );
      window.setTimeout(() => setPanelNotice(null), 4000);
    } catch (err) {
      setBrokerageTargetError(
        err instanceof Error ? err.message : 'Failed to save the Brokerage Income target.'
      );
    } finally {
      setIsSavingBrokerageTarget(false);
    }
  };

  const handleClearBrokerageTarget = async () => {
    if (!onSetBrokerageAnnualTarget) return;
    setBrokerageTargetError(null);
    setIsSavingBrokerageTarget(true);
    try {
      await onSetBrokerageAnnualTarget(null);
      setBrokerageTargetInput('');
      setPanelNotice(
        `Annual Brokerage Income target for ${assessment.year} removed — reverting to per-deal targets.`
      );
      window.setTimeout(() => setPanelNotice(null), 4000);
    } catch (err) {
      setBrokerageTargetError(
        err instanceof Error ? err.message : 'Gagal menghapus target.'
      );
    } finally {
      setIsSavingBrokerageTarget(false);
    }
  };

  const brokerageProgressPct =
    brokerageAnnualTarget > 0
      ? Math.round((brokerageCumulativeActualIdr / brokerageAnnualTarget) * 1000) / 10
      : 0;

  const handleApplyBaselineOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSetPriorYearBaselineOverride) return;
    const raw = tbaTargetInput.trim();
    if (!raw) {
      setIsSavingBaseline(true);
      try {
        await onSetPriorYearBaselineOverride(null);
        setPanelNotice(
          `${priorYearYear} Renewal baseline restored to follow the account list (${priorYearRenewals.length} accounts).`
        );
        window.setTimeout(() => setPanelNotice(null), 4000);
      } catch (err) {
        setPanelNotice(err instanceof Error ? err.message : 'Failed to change the baseline.');
      } finally {
        setIsSavingBaseline(false);
      }
      return;
    }

    const parsed = Math.round(Number(raw));
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 10000) {
      setPyError('The TBA baseline count must be between 1 and 10,000 accounts.');
      return;
    }
    setPyError(null);
    setIsSavingBaseline(true);
    try {
      await onSetPriorYearBaselineOverride(parsed);
      setPanelNotice(
        `Annual ${priorYearYear} Renewal TBA baseline set to ${parsed} accounts — Renewal Hit Ratio updated automatically.`
      );
      window.setTimeout(() => setPanelNotice(null), 4000);
    } catch (err) {
      setPyError(err instanceof Error ? err.message : 'Failed to save the TBA target.');
    } finally {
      setIsSavingBaseline(false);
    }
  };

  const handleResetBaselineOverride = async () => {
    if (!onSetPriorYearBaselineOverride) return;
    setIsSavingBaseline(true);
    try {
      await onSetPriorYearBaselineOverride(null);
      setTbaTargetInput('');
      setPanelNotice(
        `TBA target removed; the system now uses the ${priorYearYear} account list (${priorYearRenewals.length} accounts).`
      );
      window.setTimeout(() => setPanelNotice(null), 4000);
    } finally {
      setIsSavingBaseline(false);
    }
  };

  const handleSubmitPriorYearAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddPriorYearRenewal) return;
    const cleanAcc = pyAccount.trim();
    const cleanCed = pyCedant.trim();
    const cleanPanel = pyPanel.trim() || 'Reinsurance Panel TBA';
    const cleanBroker = pyBroker.trim() || 'PT Adhilintas Reinsurance Brokers';
    const brokNum = Number(pyBrokerage);

    if (cleanAcc.length < 2 || cleanCed.length < 2) {
      setPyError('The prior-year Account and Cedant names must be at least 2 characters.');
      return;
    }
    if (!Number.isFinite(brokNum) || brokNum < 0) {
      setPyError('The prior-year Brokerage must be a number >= 0.');
      return;
    }

    setIsSavingPrior(true);
    setPyError(null);
    try {
      await onAddPriorYearRenewal({
        accountInsured: cleanAcc,
        cedant: cleanCed,
        lineOfBusiness: pyLob,
        currency: pyCurrency,
        priorYearBrokerageIncome: Math.round(brokNum),
        placementOwner: employee.name,
        reinsurancePanel: cleanPanel,
        brokerReinsurance: cleanBroker,
        poiStart: pyPoiStart.trim(),
        poiEnd: pyPoiEnd.trim(),
        remarks: pyRemarks.trim(),
      });
      setPyAccount('');
      setPyCedant('');
      setPyPanel('');
      setPyPoiStart('');
      setPyPoiEnd('');
      setPyRemarks('');
      setShowPriorForm(false);
      setPanelNotice(`${priorYearYear} Renewal reference account added to the system.`);
      window.setTimeout(() => setPanelNotice(null), 4000);
    } catch (err) {
      setPyError(
        err instanceof Error ? err.message : `Failed to add the ${priorYearYear} account.`
      );
    } finally {
      setIsSavingPrior(false);
    }
  };

  const handleDownload = async (scope: 'employee' | 'team') => {
    setIsExporting(scope);
    try {
      await onDownloadExcel(scope);
    } finally {
      setIsExporting(null);
    }
  };

  const matchPriorYearStatus = (pyItem: PriorYearRenewalItem) => {
    const pyName = pyItem.accountInsured.trim().toLowerCase();
    const matched = deals.find(
      (d) =>
        d.dealType === 'Renewal' &&
        (d.priorYearRefId === pyItem.id ||
          d.accountInsured.trim().toLowerCase() === pyName)
    );
    return matched ?? null;
  };

  const availablePoolCount = priorYearRenewals.filter((pyItem) => {
    const matched = matchPriorYearStatus(pyItem);
    return !pyItem.claimedByEmployeeId && !matched;
  }).length;

  const claimedPoolCount = Math.max(0, priorYearRenewals.length - availablePoolCount);

  const priorYearDisplayLabel = priorYearBaselineOverride
    ? `TBA: ${priorYearBaselineOverride} accounts`
    : `${priorYearRenewals.length} accounts · ${availablePoolCount} available`;

  return (
    <section
      aria-label="Indicator #2 Work Evidence & Placement Pipeline"
      className="space-y-5"
    >
      {/* 1. Formula & Automated Sub-Weight Breakdown Panel (40% Total) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-mono font-semibold text-blue-700">
              INDICATOR #2 · WEIGHT {indicator.weight}% · CALCULATED AUTOMATICALLY FROM PIPELINE EVIDENCE
            </div>
            <h2 className="text-base font-bold text-slate-900">
              Quarterly Weight Basis: Brokerage Income, Hit Ratio, &amp; Capacity Fulfillment ({selectedQuarter} {assessment.year})
            </h2>
            <p className="text-sm text-slate-600">
              Renewal Hit Ratio is calculated automatically from {assessment.year} Renewal Bound against the prior-year Renewal account baseline ({priorYearYear}).
            </p>
          </div>

          <div className="flex items-center gap-5 shrink-0 border-t sm:border-t-0 sm:border-l border-slate-200 pt-3 sm:pt-0 sm:pl-5">
            <div>
              <div className="text-[11px] text-slate-500">Objective Score #2</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                {breakdown.equivalentObjectiveScore.toFixed(1)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Final Score (Weight 40%)</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-blue-700">
                {breakdown.totalWeightedScore.toFixed(2)}
                <span className="text-sm font-normal text-slate-500">
                  {' '}
                  / {(indicator.weight * 0.9).toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 2.1 Brokerage Income Realization — Target TAHUNAN (Model A: kumulatif/YTD) */}
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-[11px] font-mono font-semibold text-emerald-700">
                2.1 BROKERAGE INCOME REALIZATION · ANNUAL TARGET
              </div>
              <h3 className="text-sm font-bold text-slate-900">
                Brokerage Income Target {assessment.year} (YTD cumulative)
              </h3>
              <p className="text-[11px] text-slate-600 max-w-xl">
                The target is set <strong>per year</strong> (Manager/HR only). Each quarter's
                percentage is <strong>cumulative</strong>: the total income accumulated from
                Q1 through the current quarter, divided by the annual target.
              </p>
            </div>
            {brokerageAnnualTarget > 0 && (
              <div className="text-right shrink-0">
                <div className="text-[11px] text-slate-500">
                  Realization {brokerageCumulativeLabel}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-emerald-700">
                  {brokerageProgressPct.toFixed(1)}%
                </div>
              </div>
            )}
          </div>

          {brokerageAnnualTarget > 0 ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-600">
                <span>
                  Accumulated: <strong>{formatRupiah(brokerageCumulativeActualIdr, true)}</strong>
                </span>
                <span>
                  Annual target: <strong>{formatRupiah(brokerageAnnualTarget, true)}</strong>
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-emerald-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${Math.min(100, Math.max(0, brokerageProgressPct))}%` }}
                />
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-slate-500 italic">
              No annual target set yet. Brokerage Income Realization temporarily uses
              the sum of per-deal targets.{' '}
              {canManageBrokerageTarget
                ? 'Enter a target below to switch to the cumulative model.'
                : ''}
            </p>
          )}

          {canManageBrokerageTarget && onSetBrokerageAnnualTarget && (
            <form
              onSubmit={handleApplyBrokerageTarget}
              className="flex flex-wrap items-end gap-2 pt-1"
            >
              <div className="flex-1 min-w-[180px]">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Brokerage Income Target {assessment.year} (IDR)
                </label>
                <input
                  type="number"
                  min={0}
                  step={1000000}
                  inputMode="numeric"
                  value={brokerageTargetInput}
                  onChange={(e) => setBrokerageTargetInput(e.target.value)}
                  placeholder="e.g. 38000000000"
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
              <button
                type="submit"
                disabled={isSavingBrokerageTarget}
                className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {isSavingBrokerageTarget ? 'Saving…' : 'Save Target'}
              </button>
              {brokerageAnnualTarget > 0 && (
                <button
                  type="button"
                  disabled={isSavingBrokerageTarget}
                  onClick={() => void handleClearBrokerageTarget()}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-60"
                >
                  Remove
                </button>
              )}
              {brokerageTargetError && (
                <p className="w-full text-[11px] text-rose-600">{brokerageTargetError}</p>
              )}
            </form>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {breakdown.items.map((item, idx) => {
            const metTarget =
              item.actualValue !== null && item.actualValue >= item.targetValue;
            return (
              <div
                key={item.key}
                className="bg-slate-50/80 border border-slate-200 rounded-lg p-3.5 flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      2.{idx + 1} {item.name}
                    </span>
                    <span className="font-mono text-sm font-bold text-blue-700 shrink-0">
                      {item.weight}%
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 leading-snug">
                    {item.formulaSummary}
                  </div>
                </div>

                <div className="space-y-1 pt-2 border-t border-slate-200/80">
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={`text-lg font-bold font-mono tabular-nums ${
                        item.actualValue === null
                          ? 'text-slate-400'
                          : metTarget
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {item.actualValue !== null ? `${item.actualValue.toFixed(1)}%` : '—'}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      Target ≥ {item.targetValue}%
                    </span>
                  </div>
                  <div
                    className="text-[11px] font-mono text-slate-600 truncate"
                    title={item.numeratorLabel}
                  >
                    {item.numeratorLabel}
                  </div>
                  {item.key === 'renewal_hit' && (
                    <div className="text-[11px] font-mono text-slate-500">
                      Team {breakdown.teamRenewalBoundAccounts} Bound ({employee.name}:{' '}
                      {breakdown.renewalBoundAccounts}) ·{' '}
                      {breakdown.renewalBaselineSource === 'prior_year_tba_target'
                        ? `TBA ${priorYearYear}: ${breakdown.priorYearRenewalBaseline}`
                        : breakdown.renewalBaselineSource === 'prior_year_list'
                          ? `Pool ${priorYearYear}: ${breakdown.priorYearRenewalBaseline}`
                          : 'Pipeline Renewal'}
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                    <span>Score: {item.objectiveScore.toFixed(1)}</span>
                    <span className="font-mono font-semibold text-slate-800 tabular-nums">
                      Weight: {item.weightedScore.toFixed(2)} / {(item.weight * 0.9).toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-sm text-slate-600">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-800">
              Pipeline Summary {selectedQuarter}:
            </span>
            <span className="font-mono tabular-nums">{breakdown.totalAccounts} accounts</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-emerald-700 font-medium">
              {breakdown.boundAccounts} Bound
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-amber-700 font-medium">
              {breakdown.inProgressAccounts} In Progress
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-rose-700 font-medium">
              {breakdown.lostAccounts} Lost
            </span>
          </div>
          <div className="font-mono tabular-nums text-slate-800 flex flex-wrap items-center gap-2">
            {breakdown.hasMixedCurrencies ? (
              <>
                <span>Brokerage:</span>
                {breakdown.currencyBreakdown.map((sub, i) => (
                  <span key={sub.currency}>
                    {i > 0 && <span className="text-slate-400 mr-2">|</span>}
                    <strong className="text-slate-900">
                      {formatCurrencyAmount(sub.actual, sub.currency)}
                    </strong>{' '}
                    / {formatCurrencyAmount(sub.target, sub.currency)}
                  </span>
                ))}
              </>
            ) : (
              <>
                Actual Brokerage:{' '}
                <strong className="text-slate-900">
                  {formatCurrencyAmount(breakdown.totalActualBrokerage, breakdown.primaryCurrency)}
                </strong>{' '}
                / Target{' '}
                {formatCurrencyAmount(breakdown.totalTargetBrokerage, breakdown.primaryCurrency)}
              </>
            )}
          </div>
        </div>
      </div>

      {panelNotice && (
        <div
          role="status"
          className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-medium px-4 py-2.5 rounded-lg"
        >
          {panelNotice}
        </div>
      )}

      {/* 2. 14-Column Spreadsheet Table Card + Prior-Year 2025 Reference Sub-Tab */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Placement Work Evidence Table — Weekly Meeting Format ({selectedQuarter} {assessment.year})
              </h3>
              <p className="text-sm text-slate-500 mt-0.5">
                Covers Land of Business (PAR, CAR, MB, MHL, MOP, CGL, TS, CPM), Currency, Reinsurance Panel, Broker Reinsurance, and {priorYearYear} Renewal references.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canEdit && (
                <button
                  type="button"
                  onClick={openAddModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Placement Account</span>
                </button>
              )}

              <button
                type="button"
                disabled={isExporting !== null}
                onClick={() => handleDownload('employee')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {isExporting === 'employee'
                    ? 'Preparing Excel...'
                    : 'Download Excel (.xlsx)'}
                </span>
              </button>

              {allowTeamExcelExport && (
                <button
                  type="button"
                  disabled={isExporting !== null}
                  onClick={() => handleDownload('team')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {isExporting === 'team'
                      ? 'Downloading...'
                      : 'All Placement Team Excel'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Sub-Tabs: Pipeline 2026 vs Prior-Year 2025 TBA Reference */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <div
              role="tablist"
              aria-label="Placement Data View"
              className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeSubTab === 'pipeline'}
                onClick={() => setActiveSubTab('pipeline')}
                className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeSubTab === 'pipeline'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pipeline Table {assessment.year} ({deals.length} accounts)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeSubTab === 'prior_year'}
                onClick={() => setActiveSubTab('prior_year')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeSubTab === 'prior_year'
                    ? 'bg-white text-blue-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <History className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {priorYearYear} Renewal Reference · Team Pool ({priorYearDisplayLabel})
                </span>
              </button>
            </div>

            {activeSubTab === 'pipeline' && (
              <div className="text-[11px] font-mono text-slate-500">
                14 standard weekly-meeting columns · Scroll horizontally for all columns
              </div>
            )}
          </div>

          {/* Search & Segmented Filters for Pipeline 2026 */}
          {activeSubTab === 'pipeline' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <label htmlFor="placement-deal-search" className="sr-only">
                  Search Account, Cedant, Panel, or Broker
                </label>
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="placement-deal-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Account / Cedant / Panel / Broker..."
                  className="w-full pl-8 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div>
                  <label htmlFor="placement-lob-filter" className="sr-only">
                    Filter Land of Business
                  </label>
                  <select
                    id="placement-lob-filter"
                    value={lobFilter}
                    onChange={(e) =>
                      setLobFilter(e.target.value as 'all' | PlacementLineOfBusiness)
                    }
                    className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:border-blue-600"
                  >
                    <option value="all">All LoB</option>
                    {PLACEMENT_LINES_OF_BUSINESS.map((lob) => (
                      <option key={lob} value={lob}>
                        {lob}
                      </option>
                    ))}
                  </select>
                </div>

                <div
                  role="group"
                  aria-label="Filter Account Type"
                  className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg"
                >
                  {(['all', 'New', 'Renewal'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTypeFilter(t)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                        typeFilter === t
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t === 'all' ? 'All Types' : t}
                    </button>
                  ))}
                </div>

                <div
                  role="group"
                  aria-label="Filter Placement Status"
                  className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg"
                >
                  {(['all', 'Bound', 'In Progress', 'Lost'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                        statusFilter === st
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {st === 'all' ? 'All Statuses' : st}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Tab 1: 14-Column Pipeline 2026 Table */}
        {activeSubTab === 'pipeline' ? (
          <div className="overflow-x-auto">
            <table
              data-testid="placement-deals-table"
              className="w-full text-left border-collapse text-sm"
            >
              <thead>
                <tr className="bg-[#1B365D] text-white border-b border-[#0F2342] text-[11px] leading-tight">
                  <th className="py-2.5 px-2.5 font-semibold min-w-[155px]">
                    Account / Insured
                  </th>
                  <th className="py-2.5 px-2.5 font-semibold min-w-[130px]">Cedant</th>
                  <th className="py-2.5 px-2 font-semibold text-center whitespace-nowrap">
                    Land of Business
                  </th>
                  <th className="py-2.5 px-2.5 font-semibold min-w-[105px]">
                    Placement Owner
                  </th>
                  <th className="py-2.5 px-2 font-semibold text-center w-24">
                    Type (New/Renewal)
                  </th>
                  <th className="py-2.5 px-2 font-semibold text-center whitespace-nowrap">
                    Currency
                  </th>
                  <th className="py-2.5 px-2.5 font-semibold text-right min-w-[120px]">
                    Target Brokerage Income
                  </th>
                  <th className="py-2.5 px-2.5 font-semibold text-right min-w-[120px]">
                    Actual Brokerage Income
                  </th>
                  <th className="py-2.5 px-2 font-semibold text-right w-24">
                    Requested Capacity (%)
                  </th>
                  <th className="py-2.5 px-2 font-semibold text-right w-24">
                    Placed Capacity (%)
                  </th>
                  <th className="py-2.5 px-2.5 font-semibold min-w-[165px]">
                    Reinsurance Panel
                  </th>
                  <th className="py-2.5 px-2.5 font-semibold min-w-[150px]">
                    Broker Reinsurance
                  </th>
                  <th className="py-2.5 px-2 font-semibold text-center whitespace-nowrap">
                    POI Start
                  </th>
                  <th className="py-2.5 px-2 font-semibold text-center whitespace-nowrap">
                    POI End
                  </th>
                  <th className="py-2.5 px-2 font-semibold text-center w-24">
                    Status
                  </th>
                  <th className="py-2.5 px-2.5 font-semibold min-w-[165px]">
                    Reason if Lost / Remarks
                  </th>
                  <th className="py-2.5 px-2.5 font-semibold text-right whitespace-nowrap">
                    Verification &amp; Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {filteredDeals.length === 0 ? (
                  <tr>
                    <td colSpan={17} className="py-10 px-4 text-center text-sm text-slate-500">
                      {deals.length === 0 ? (
                        <div className="space-y-2">
                          <p>
                            No Placement accounts have been entered for {selectedQuarter} {assessment.year} yet.
                          </p>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={openAddModal}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Enter the First Placement Account</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        'No account rows match the current search filter.'
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredDeals.map((deal, idx) => {
                    const rowCurrency = deal.currency ?? 'IDR';
                    // Akun Bound yang sudah diverifikasi atasan terkunci bagi karyawan
                    // (canVerify hanya true untuk atasan/HR) — hanya atasan yang bisa edit.
                    const ownerLocked =
                      !canVerify &&
                      deal.status === 'Bound' &&
                      deal.verificationStatus === 'verified';
                    return (
                      <tr
                        key={deal.id}
                        className={`align-top transition-colors hover:bg-blue-50/60 ${
                          idx % 2 === 1 ? 'bg-[#EBF1F8]/65' : 'bg-white'
                        }`}
                      >
                        <td className="py-2.5 px-2.5 font-medium text-slate-900">
                          {deal.accountInsured}
                        </td>
                        <td className="py-2.5 px-2.5 text-slate-700">{deal.cedant}</td>
                        <td className="py-2.5 px-2 text-center font-mono font-semibold text-blue-800 whitespace-nowrap">
                          {deal.lineOfBusiness ?? 'PAR'}
                        </td>
                        <td className="py-2.5 px-2.5 text-slate-700">
                          {deal.placementOwner}
                        </td>
                        <td className="py-2.5 px-2 text-center font-medium text-slate-800 whitespace-nowrap">
                          {deal.dealType}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono font-medium text-slate-700 whitespace-nowrap">
                          {rowCurrency}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {formatCurrencyAmount(deal.targetBrokerageIncome, rowCurrency)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatCurrencyAmount(deal.actualBrokerageIncome, rowCurrency)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {deal.requestedCapacityPct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {deal.placedCapacityPct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-2.5 text-slate-700 leading-relaxed">
                          {deal.reinsurancePanel || '—'}
                        </td>
                        <td className="py-2.5 px-2.5 text-slate-700 leading-relaxed">
                          {deal.brokerReinsurance || '—'}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-slate-700 whitespace-nowrap">
                          {deal.poiStart || '—'}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-slate-700 whitespace-nowrap">
                          {deal.poiEnd || '—'}
                        </td>
                        <td className="py-2.5 px-2 text-center whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              deal.status === 'Bound'
                                ? 'text-emerald-700'
                                : deal.status === 'Lost'
                                  ? 'text-rose-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {deal.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-2.5 text-slate-600 leading-relaxed">
                          {deal.remarks || '—'}
                        </td>
                        <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                          <div className="flex flex-col items-end gap-1.5">
                            <div className="inline-flex items-center gap-1 text-[11px]">
                              {deal.verificationStatus === 'verified' ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                  <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                  <span>Verified</span>
                                </span>
                              ) : deal.verificationStatus === 'revision' ? (
                                <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                                  <Clock className="w-3 h-3" aria-hidden="true" />
                                  <span>Revision</span>
                                </span>
                              ) : deal.status === 'Bound' ? (
                                <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                                  <Clock className="w-3 h-3" aria-hidden="true" />
                                  <span>Needs Verification</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-slate-500">
                                  <Clock className="w-3 h-3" aria-hidden="true" />
                                  <span>Pending</span>
                                </span>
                              )}
                            </div>

                            <div className="flex flex-col items-end gap-1">
                              {canVerify && onVerifyDeal && (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => onVerifyDeal(deal.id, 'verified')}
                                    aria-label={`Verify account ${deal.accountInsured}`}
                                    className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                                      deal.verificationStatus === 'verified'
                                        ? 'bg-emerald-700 text-white border-emerald-700'
                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                    }`}
                                  >
                                    Verify
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onVerifyDeal(deal.id, 'revision')}
                                    aria-label={`Request revision for account ${deal.accountInsured}`}
                                    className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                                      deal.verificationStatus === 'revision'
                                        ? 'bg-amber-600 text-white border-amber-600'
                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                    }`}
                                  >
                                    Revision
                                  </button>
                                </div>
                              )}

                              {canEdit && ownerLocked ? (
                                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                                  <Lock className="w-3 h-3" aria-hidden="true" />
                                  <span>Locked (manager only)</span>
                                </span>
                              ) : null}
                              {canEdit && !ownerLocked && (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(deal)}
                                    aria-label={`Edit account ${deal.accountInsured}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-blue-700 bg-white border border-slate-200 rounded hover:bg-blue-50"
                                  >
                                    <Pencil className="w-3 h-3" aria-hidden="true" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteDeal(deal.id)}
                                    aria-label={`Delete account ${deal.accountInsured}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-500 bg-white border border-slate-200 rounded hover:text-rose-700 hover:border-rose-200"
                                  >
                                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                                    <span>Delete</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {deals.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-100 border-t-2 border-[#1B365D] font-bold text-slate-900">
                    <td className="py-2.5 px-3" colSpan={4}>
                      QUARTER TOTAL {selectedQuarter} ({breakdown.totalAccounts} Accounts)
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-[11px] whitespace-nowrap">
                      {breakdown.newAccounts} New / {breakdown.renewalAccounts} Ren
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-[11px] whitespace-nowrap">
                      {breakdown.hasMixedCurrencies ? 'Multi' : breakdown.primaryCurrency}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                      {breakdown.hasMixedCurrencies
                        ? `${formatRupiah(breakdown.totalTargetBrokerage, true)} (Eqv)`
                        : formatCurrencyAmount(
                            breakdown.totalTargetBrokerage,
                            breakdown.primaryCurrency
                          )}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-blue-700 whitespace-nowrap">
                      {breakdown.hasMixedCurrencies
                        ? `${formatRupiah(breakdown.totalActualBrokerage, true)} (Eqv)`
                        : formatCurrencyAmount(
                            breakdown.totalActualBrokerage,
                            breakdown.primaryCurrency
                          )}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {breakdown.totalRequestedCapacity.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-blue-700 whitespace-nowrap">
                      {breakdown.totalPlacedCapacity.toFixed(1)}%
                    </td>
                    <td
                      className="py-2.5 px-2.5 text-[11px] font-mono font-medium text-slate-600"
                      colSpan={2}
                    >
                      Renewal {priorYearYear}: {breakdown.priorYearRenewalBaseline} accounts
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-emerald-700 whitespace-nowrap">
                      {breakdown.boundAccounts} Bound
                    </td>
                    <td className="py-2.5 px-2.5 text-sm font-medium text-slate-600" colSpan={2}>
                      Brokerage: {breakdown.items[0]?.actualValue ?? 0}% · Placement Hit:{' '}
                      {breakdown.items[1]?.actualValue ?? 0}% · Renewal Hit:{' '}
                      {breakdown.items[2]?.actualValue ?? 0}% · Capacity:{' '}
                      {breakdown.items[3]?.actualValue ?? 0}%
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        ) : (
          /* Tab 2: Shared Division Prior-Year 2025 Pool & TBA Baseline Control */
          <div className="p-4 sm:p-5 space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 max-w-2xl">
                  <div className="text-sm font-mono font-semibold text-blue-700">
                    PLACEMENT TEAM RENEWAL POOL ({priorYearYear}) · FIRST COME, FIRST SERVED
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    The {priorYearYear} Renewal account list is a{' '}
                    <strong>shared pool for the entire Placement team</strong> (not per individual).
                    Placement staff compete to process the accounts still available — an account
                    already claimed by another staff member is locked automatically. The{' '}
                    <strong>2.3 Renewal Hit Ratio</strong> is calculated from the total team Renewal Bound in{' '}
                    {assessment.year} divided by the overall {priorYearYear} baseline.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm shrink-0">
                  <div className="bg-white border border-slate-200 rounded-lg px-3 py-2">
                    <div className="text-[11px] text-slate-500">Available to Claim</div>
                    <div className="font-mono font-bold text-sm text-blue-700 tabular-nums">
                      {availablePoolCount} accounts
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {claimedPoolCount} already claimed
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg px-3 py-2">
                    <div className="text-[11px] text-slate-500">Team Bound {assessment.year}</div>
                    <div className="font-mono font-bold text-sm text-emerald-700 tabular-nums">
                      {breakdown.teamRenewalBoundAccounts} accounts
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {employee.name}: {breakdown.renewalBoundAccounts} Bound
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg px-3 py-2">
                    <div className="text-[11px] text-slate-500">Pool Baseline {priorYearYear}</div>
                    <div className="font-mono font-bold text-sm text-slate-900 tabular-nums">
                      {breakdown.priorYearRenewalBaseline} accounts
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Not yet Bound: {breakdown.priorYearRenewalGap}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg px-3 py-2">
                    <div className="text-[11px] text-slate-500">Renewal Hit Ratio (Team)</div>
                    <div className="font-mono font-bold text-sm text-blue-700 tabular-nums">
                      {breakdown.items[2]?.actualValue !== null
                        ? `${breakdown.items[2].actualValue.toFixed(1)}%`
                        : '—'}
                    </div>
                  </div>
                </div>
              </div>

              {canManagePriorYear && onSetPriorYearBaselineOverride && (
                <div className="flex flex-wrap items-end justify-between gap-3 pt-3 border-t border-slate-200">
                  <form
                    onSubmit={handleApplyBaselineOverride}
                    className="flex flex-wrap items-end gap-2.5"
                  >
                    <div>
                      <label
                        htmlFor="tba-baseline-count"
                        className="block text-[11px] font-medium text-slate-700 mb-1"
                      >
                        Overall {priorYearYear} Renewal Target for the Placement Team (TBA Override — Annual)
                      </label>
                      <input
                        id="tba-baseline-count"
                        type="number"
                        min="1"
                        max="10000"
                        value={tbaTargetInput}
                        onChange={(e) => setTbaTargetInput(e.target.value)}
                        placeholder={`e.g. 100 (pool: ${priorYearRenewals.length} accounts)`}
                        className="w-64 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isSavingBaseline}
                      className="px-3.5 py-1.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
                    >
                      {isSavingBaseline ? 'Saving...' : 'Apply TBA Baseline'}
                    </button>
                    {priorYearBaselineOverride !== null && (
                      <button
                        type="button"
                        disabled={isSavingBaseline}
                        onClick={handleResetBaselineOverride}
                        className="px-3 py-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                      >
                        Use Pool Count ({priorYearRenewals.length})
                      </button>
                    )}
                  </form>

                  {onAddPriorYearRenewal && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowPriorForm((prev) => !prev);
                        setPyError(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {showPriorForm
                          ? 'Close Form'
                          : `Add Account to ${priorYearYear} Pool`}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {showPriorForm && canManagePriorYear && onAddPriorYearRenewal && (
                <form
                  onSubmit={handleSubmitPriorYearAccount}
                  className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-3"
                >
                  <div className="text-sm font-semibold text-slate-900">
                    Add an Expiring {priorYearYear} Account Reference to the Placement Team Pool (annual)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label htmlFor="py-account" className="block text-[11px] text-slate-600 mb-1">
                        Account / Insured ({priorYearYear})
                      </label>
                      <input
                        id="py-account"
                        type="text"
                        value={pyAccount}
                        onChange={(e) => setPyAccount(e.target.value)}
                        placeholder="Insured name"
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
                        required
                      />
                    </div>
                    <div>
                      <label htmlFor="py-cedant" className="block text-[11px] text-slate-600 mb-1">
                        Cedant
                      </label>
                      <input
                        id="py-cedant"
                        type="text"
                        value={pyCedant}
                        onChange={(e) => setPyCedant(e.target.value)}
                        placeholder="Insurance company name"
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
                        required
                      />
                    </div>
                    <div>
                      <label htmlFor="py-lob" className="block text-[11px] text-slate-600 mb-1">
                        Land of Business
                      </label>
                      <select
                        id="py-lob"
                        value={pyLob}
                        onChange={(e) => setPyLob(e.target.value as PlacementLineOfBusiness)}
                        className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-lg"
                      >
                        {PLACEMENT_LINES_OF_BUSINESS.map((lob) => (
                          <option key={lob} value={lob}>
                            {lob}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor="py-cur" className="block text-[11px] text-slate-600 mb-1">
                          Currency
                        </label>
                        <select
                          id="py-cur"
                          value={pyCurrency}
                          onChange={(e) => setPyCurrency(e.target.value as PlacementCurrency)}
                          className="w-full px-2 py-1.5 text-sm bg-white border border-slate-200 rounded-lg"
                        >
                          {PLACEMENT_CURRENCIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="py-brok" className="block text-[11px] text-slate-600 mb-1">
                          Brokerage {priorYearYear}
                        </label>
                        <input
                          id="py-brok"
                          type="number"
                          min="0"
                          value={pyBrokerage}
                          onChange={(e) => setPyBrokerage(e.target.value)}
                          className="w-full px-2 py-1.5 text-sm font-mono border border-slate-200 rounded-lg"
                          required
                        />
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="py-panel" className="block text-[11px] text-slate-600 mb-1">
                        Reinsurance Panel
                      </label>
                      <input
                        id="py-panel"
                        type="text"
                        value={pyPanel}
                        onChange={(e) => setPyPanel(e.target.value)}
                        placeholder="Reasuransi Indonesia Utama, Marein..."
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="py-broker" className="block text-[11px] text-slate-600 mb-1">
                        Broker Reinsurance
                      </label>
                      <input
                        id="py-broker"
                        type="text"
                        value={pyBroker}
                        onChange={(e) => setPyBroker(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="py-remarks" className="block text-[11px] text-slate-600 mb-1">
                        Reference Notes
                      </label>
                      <input
                        id="py-remarks"
                        type="text"
                        value={pyRemarks}
                        onChange={(e) => setPyRemarks(e.target.value)}
                        placeholder="TBA / policy due date..."
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="py-poi-start" className="block text-[11px] text-slate-600 mb-1">
                        POI Start (Coverage Start)
                      </label>
                      <input
                        id="py-poi-start"
                        type="date"
                        value={pyPoiStart}
                        onChange={(e) => setPyPoiStart(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="py-poi-end" className="block text-[11px] text-slate-600 mb-1">
                        POI End (Coverage End)
                      </label>
                      <input
                        id="py-poi-end"
                        type="date"
                        value={pyPoiEnd}
                        onChange={(e) => setPyPoiEnd(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPriorForm(false)}
                      className="px-3 py-1.5 text-sm text-slate-600 bg-white border border-slate-200 rounded-lg"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingPrior}
                      className="px-3.5 py-1.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
                    >
                      {isSavingPrior ? 'Saving...' : `Save ${priorYearYear} Account`}
                    </button>
                  </div>
                </form>
              )}

              {pyError && (
                <p role="alert" className="text-sm font-medium text-rose-700">
                  {pyError}
                </p>
              )}
            </div>

            <div className="relative max-w-sm">
              <label htmlFor="prior-year-pool-search" className="sr-only">
                Search Renewal pool accounts
              </label>
              <Search
                className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="prior-year-pool-search"
                type="search"
                value={poolSearch}
                onChange={(e) => setPoolSearch(e.target.value)}
                placeholder="Search renewal accounts (name, cedant, panel, owner)..."
                className="w-full pl-8 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table
                data-testid="prior-year-renewals-table"
                className="w-full text-left border-collapse text-sm"
              >
                <thead>
                  <tr className="bg-[#1B365D] text-white border-b border-[#0F2342] text-[11px]">
                    <th className="py-2.5 px-3 font-semibold min-w-[165px]">
                      Account / Insured ({priorYearYear})
                    </th>
                    <th className="py-2.5 px-2.5 font-semibold min-w-[140px]">Cedant</th>
                    <th className="py-2.5 px-2 font-semibold text-center whitespace-nowrap">
                      Land of Business
                    </th>
                    <th className="py-2.5 px-2 font-semibold text-center whitespace-nowrap">
                      Currency
                    </th>
                    <th className="py-2.5 px-2.5 font-semibold text-right whitespace-nowrap">
                      Brokerage ({priorYearYear})
                    </th>
                    <th className="py-2.5 px-2.5 font-semibold min-w-[155px]">
                      Reinsurance Panel
                    </th>
                    <th className="py-2.5 px-2.5 font-semibold min-w-[150px]">
                      Broker Reinsurance
                    </th>
                    <th className="py-2.5 px-2 font-semibold text-center whitespace-nowrap">
                      POI Start
                    </th>
                    <th className="py-2.5 px-2 font-semibold text-center whitespace-nowrap">
                      POI End
                    </th>
                    <th className="py-2.5 px-2.5 font-semibold min-w-[160px] whitespace-nowrap">
                      Claimed / Processed By
                    </th>
                    <th className="py-2.5 px-2.5 font-semibold text-center whitespace-nowrap">
                      Renewal Status {assessment.year}
                    </th>
                    <th className="py-2.5 px-2.5 font-semibold text-right whitespace-nowrap">
                      Action (First Come, First Served)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {visiblePool.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="py-8 px-4 text-center text-sm text-slate-500">
                        {poolSearch.trim()
                          ? `No pool accounts match the search "${poolSearch.trim()}".`
                          : `The ${priorYearYear} Renewal pool (annual) is still TBA / empty.`}
                      </td>
                    </tr>
                  ) : (
                    visiblePool.map((pyItem, idx) => {
                      const localMatch = matchPriorYearStatus(pyItem);
                      const claimedByEmpId =
                        pyItem.claimedByEmployeeId ?? localMatch?.employeeId ?? null;
                      const claimedByName =
                        pyItem.claimedByName ?? localMatch?.placementOwner ?? null;
                      const claimedStatus =
                        pyItem.claimedDealStatus ?? localMatch?.status ?? null;
                      const isClaimed = Boolean(claimedByEmpId);
                      const isClaimedByCurrent = claimedByEmpId === employee.id;

                      const statusText = isClaimed
                        ? claimedStatus === 'Bound'
                          ? `Already Bound (${assessment.year})`
                          : claimedStatus === 'In Progress'
                            ? `In Progress (${assessment.year})`
                            : `Lost (${assessment.year})`
                        : 'Not Yet Processed';
                      const statusTone = isClaimed
                        ? claimedStatus === 'Bound'
                          ? 'text-emerald-700 font-semibold'
                          : claimedStatus === 'In Progress'
                            ? 'text-amber-700 font-semibold'
                            : 'text-rose-700 font-semibold'
                        : 'text-slate-500 font-medium';

                      return (
                        <tr
                          key={pyItem.id}
                          className={`align-top ${
                            isClaimed && !isClaimedByCurrent
                              ? 'bg-slate-50/90 opacity-85'
                              : idx % 2 === 1
                                ? 'bg-[#EBF1F8]/55'
                                : 'bg-white'
                          }`}
                        >
                          <td className="py-2.5 px-3 font-medium text-slate-900">
                            <div>{pyItem.accountInsured}</div>
                            {pyItem.remarks && (
                              <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                                {pyItem.remarks}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-700">{pyItem.cedant}</td>
                          <td className="py-2.5 px-2 text-center font-mono font-semibold text-blue-800 whitespace-nowrap">
                            {pyItem.lineOfBusiness}
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono text-slate-700 whitespace-nowrap">
                            {pyItem.currency}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                            {formatCurrencyAmount(
                              pyItem.priorYearBrokerageIncome,
                              pyItem.currency
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-700">
                            {pyItem.reinsurancePanel}
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-700">
                            {pyItem.brokerReinsurance}
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono text-slate-700 whitespace-nowrap">
                            {pyItem.poiStart || '—'}
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono text-slate-700 whitespace-nowrap">
                            {pyItem.poiEnd || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            {isClaimed ? (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${
                                  isClaimedByCurrent
                                    ? 'bg-blue-50 border-blue-200 text-blue-800'
                                    : 'bg-slate-100 border-slate-200 text-slate-700'
                                }`}
                              >
                                <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span>
                                  {isClaimedByCurrent
                                    ? `You (${claimedByName})`
                                    : `Claimed: ${claimedByName}`}
                                </span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded border bg-emerald-50 border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                                Available (Not Yet Claimed)
                              </span>
                            )}
                          </td>
                          <td className={`py-2.5 px-2.5 text-center whitespace-nowrap ${statusTone}`}>
                            {statusText}
                          </td>
                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {!isClaimed && canEdit ? (
                                <button
                                  type="button"
                                  onClick={() => openRenewalFromPriorYear(pyItem)}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-700 rounded hover:bg-blue-800 transition-colors"
                                >
                                  Claim &amp; Process Renewal {assessment.year}
                                </button>
                              ) : isClaimed ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                                  <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  <span>
                                    {isClaimedByCurrent
                                      ? 'Already in Your Pipeline'
                                      : `Locked (${claimedByName})`}
                                  </span>
                                </span>
                              ) : null}
                              {canManagePriorYear && onDeletePriorYearRenewal && !isClaimed && (
                                <button
                                  type="button"
                                  onClick={() => onDeletePriorYearRenewal(pyItem.id)}
                                  aria-label={`Delete reference ${pyItem.accountInsured}`}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-500 bg-white border border-slate-200 rounded hover:text-rose-700 hover:border-rose-200"
                                >
                                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                                  <span>Delete</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Placement Account Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="placement-deal-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div>
              <h3
                id="placement-deal-modal-title"
                className="text-base font-bold text-slate-900"
              >
                {editingDealId
                  ? 'Update Placement Account Row'
                  : `Add Placement Account (${selectedQuarter} ${assessment.year})`}
              </h3>
              <p className="text-sm text-slate-500 mt-0.5">
                Complete the 14 Placement pipeline columns; the Indicator #2 weight (40%) updates automatically once saved.
              </p>
            </div>

            <form onSubmit={handleSubmitForm} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="deal-account"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Account / Insured
                  </label>
                  <input
                    id="deal-account"
                    type="text"
                    value={accountInsured}
                    onChange={(e) => setAccountInsured(e.target.value)}
                    placeholder="e.g. PT Pertamina Hulu Energi - Offshore"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="deal-cedant"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Cedant
                  </label>
                  <input
                    id="deal-cedant"
                    type="text"
                    value={cedant}
                    onChange={(e) => setCedant(e.target.value)}
                    placeholder="e.g. PT Asuransi Tugu Pratama"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                <div>
                  <label
                    htmlFor="deal-lob"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Land of Business
                  </label>
                  <select
                    id="deal-lob"
                    value={lineOfBusiness}
                    onChange={(e) =>
                      setLineOfBusiness(e.target.value as PlacementLineOfBusiness)
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    {PLACEMENT_LINES_OF_BUSINESS.map((lob) => (
                      <option key={lob} value={lob}>
                        {lob}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="deal-type"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Type (New / Renewal)
                  </label>
                  <select
                    id="deal-type"
                    value={dealType}
                    onChange={(e) => setDealType(e.target.value as PlacementDealType)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    <option value="Renewal">Renewal</option>
                    <option value="New">New</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="deal-currency"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Currency
                  </label>
                  <select
                    id="deal-currency"
                    value={currency}
                    onChange={(e) =>
                      handleCurrencyPresetChange(e.target.value as PlacementCurrency)
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    {PLACEMENT_CURRENCIES.map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="deal-status"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Status
                  </label>
                  <select
                    id="deal-status"
                    value={status}
                    onChange={(e) =>
                      handleStatusPresetChange(e.target.value as PlacementDealStatus)
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    <option value="In Progress">In Progress</option>
                    <option value="Bound">Bound</option>
                    <option value="Lost">Lost</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="deal-poi-start"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    POI Start (Coverage Start)
                  </label>
                  <input
                    id="deal-poi-start"
                    type="date"
                    value={poiStart}
                    onChange={(e) => setPoiStart(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="deal-poi-end"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    POI End (Coverage End)
                  </label>
                  <input
                    id="deal-poi-end"
                    type="date"
                    value={poiEnd}
                    onChange={(e) => setPoiEnd(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label
                    htmlFor="deal-owner"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Placement Owner
                  </label>
                  <input
                    id="deal-owner"
                    type="text"
                    value={placementOwner}
                    onChange={(e) => setPlacementOwner(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="deal-panel"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Reinsurance Panel
                  </label>
                  <input
                    id="deal-panel"
                    type="text"
                    value={reinsurancePanel}
                    onChange={(e) => setReinsurancePanel(e.target.value)}
                    placeholder="e.g. Marein (Lead), Tugu Re, Swiss Re"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="deal-broker-re"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Broker Reinsurance
                  </label>
                  <input
                    id="deal-broker-re"
                    type="text"
                    value={brokerReinsurance}
                    onChange={(e) => setBrokerReinsurance(e.target.value)}
                    placeholder="e.g. PT Adhilintas Reinsurance Brokers"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="deal-target-brok"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Target Brokerage Income ({currency})
                  </label>
                  <input
                    id="deal-target-brok"
                    type="number"
                    min="0"
                    step={currency === 'IDR' ? '100000' : '100'}
                    value={targetBrokerage}
                    onChange={(e) => setTargetBrokerage(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="deal-actual-brok"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Actual Brokerage Income ({currency})
                  </label>
                  <input
                    id="deal-actual-brok"
                    type="number"
                    min="0"
                    step={currency === 'IDR' ? '100000' : '100'}
                    value={actualBrokerage}
                    onChange={(e) => setActualBrokerage(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
              </div>

              {currency !== 'IDR' && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5">
                  <label
                    htmlFor="deal-idr-rate"
                    className="block text-sm font-medium text-amber-900 mb-1"
                  >
                    IDR Exchange Rate — 1 {currency} = ... Rupiah
                  </label>
                  <input
                    id="deal-idr-rate"
                    type="number"
                    min="0"
                    step="1"
                    value={idrRate}
                    onChange={(e) => setIdrRate(e.target.value)}
                    placeholder={String(CURRENCY_IDR_REFERENCE_RATES[currency] ?? '')}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-amber-600"
                    required
                  />
                  <p className="mt-1.5 text-[11px] leading-snug text-amber-800">
                    The rate is entered manually when adding a deal. It is used to convert brokerage
                    into IDR when a division mixes several currencies.
                    {Number(idrRate) > 0 && Number(actualBrokerage) > 0 && (
                      <>
                        {' '}
                        Equivalent ±{' '}
                        {formatRupiah(
                          Math.round(Number(actualBrokerage) * Number(idrRate)),
                          true
                        )}{' '}
                        (actual).
                      </>
                    )}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="deal-req-cap"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Requested Capacity (%)
                  </label>
                  <input
                    id="deal-req-cap"
                    type="number"
                    min="0"
                    step="0.5"
                    value={requestedCap}
                    onChange={(e) => setRequestedCap(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="deal-placed-cap"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Placed Capacity (%)
                  </label>
                  <input
                    id="deal-placed-cap"
                    type="number"
                    min="0"
                    step="0.5"
                    value={placedCap}
                    onChange={(e) => setPlacedCap(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="deal-remarks"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Reason if Lost / Remarks
                </label>
                <textarea
                  id="deal-remarks"
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="e.g. Firm order 100% filled by the reinsurer panel; or state the reason if the status is Lost."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              {formError && (
                <p role="alert" className="text-sm font-medium text-rose-700">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
                >
                  {isSaving
                    ? 'Saving...'
                    : editingDealId
                      ? 'Save Changes'
                      : 'Save & Calculate Weight'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
