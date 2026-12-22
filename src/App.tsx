import { useCallback, useEffect, useMemo, useState } from 'react';
import { AddEmployeeModal } from './components/AddEmployeeModal';
import { ChartsSection } from './components/ChartsSection';
import { ConfirmDialog } from './components/ConfirmDialog';
import { DirectorSummaryView } from './components/DirectorSummaryView';
import { DivisionTemplatesView } from './components/DivisionTemplatesView';
import { EmployeeKpiDetail } from './components/EmployeeKpiDetail';
import { EmployeePortalView } from './components/EmployeePortalView';
import { EmployeeTable, type EmployeePerformanceRow } from './components/EmployeeTable';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FilterToolbar } from './components/FilterToolbar';
import { Header, type ActiveTab } from './components/Header';
import { HrAttendanceView } from './components/HrAttendanceView';
import { KpiWorkflowGuide } from './components/KpiWorkflowGuide';
import { LoginView } from './components/LoginView';
import type {
  PlacementDealFormPayload,
  PriorYearRenewalFormPayload,
} from './components/PlacementDealsPanel';
import { UserAccessManagementView } from './components/UserAccessManagementView';
import {
  YearBreakdownPanel,
  type YearBreakdownItem,
} from './components/YearBreakdownPanel';
import { DEFAULT_YEAR } from './data/seedData';
import {
  addPlacementDealApi,
  addPriorYearRenewalApi,
  addWorkLogApi,
  createEmployeeApi,
  createUserAccountApi,
  deleteAssessmentYearApi,
  deletePlacementDealApi,
  deletePriorYearRenewalApi,
  deleteWorkLogApi,
  type DirectorSummaryPayload,
  downloadPlacementExcelApi,
  fetchAuthStatus,
  fetchScopedBootstrap,
  openAssessmentYearApi,
  resetDraftDataApi,
  saveAssessmentApi,
  saveDivisionTemplateApi,
  setPriorYearBaselineOverrideApi,
  setBrokerageAnnualTargetApi,
  syncCompanyAchievementApi,
  updateAttendanceDetailApi,
  updatePlacementDealApi,
  updateQuarterPolicyModeApi,
  updateUserAccountApi,
  verifyPlacementDealApi,
  verifyWorkLogApi,
} from './services/apiClient';
import type {
  AttendancePolicyMode,
  AuthSession,
  AuthStatusResponse,
  DivisionTemplate,
  EmployeeRecord,
  PlacementDealItem,
  PlacementRenewalPoolQuarterStats,
  PortalRole,
  PriorYearRenewalItem,
  Quarter,
  QuarterlyAssessment,
  QuarterlyAttendanceRecord,
  UserAccountPublic,
  WorkLogItem,
  WorkLogVerificationStatus,
} from './types/kpi';
import {
  computeDivisionSummaries,
  computeQuarterlyTrend,
  getDefaultTabForRole,
  getVisibleDivisionsForUser,
  getVisibleEmployeesForUser,
  roundTo,
} from './utils/kpiEngine';
// The PDF stack (jspdf + html2canvas, ~380 kB) is loaded on demand via dynamic
// import() inside the export handlers, so it never weighs down the first paint.

function KpiDashboardContent() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  // Bearer session token stays strictly in React memory (never persisted to localStorage)
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);

  const [divisions, setDivisions] = useState<DivisionTemplate[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [assessments, setAssessments] = useState<QuarterlyAssessment[]>([]);
  const [workLogs, setWorkLogs] = useState<WorkLogItem[]>([]);
  const [placementDeals, setPlacementDeals] = useState<PlacementDealItem[]>([]);
  const [priorYearRenewals, setPriorYearRenewals] = useState<PriorYearRenewalItem[]>([]);
  const [priorYearRenewalOverrides, setPriorYearRenewalOverrides] = useState<
    Record<string, number>
  >({});
  const [placementRenewalPoolStatsByQuarter, setPlacementRenewalPoolStatsByQuarter] =
    useState<Partial<Record<Quarter, PlacementRenewalPoolQuarterStats>>>({});
  const [users, setUsers] = useState<UserAccountPublic[]>([]);
  const [directorSummary, setDirectorSummary] = useState<DirectorSummaryPayload | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [selectedDivisionId, setSelectedDivisionId] = useState<string | 'all'>('all');
  const [selectedQuarter, setSelectedQuarter] = useState<Quarter>('Q4');
  const [selectedYear, setSelectedYear] = useState<number>(DEFAULT_YEAR);
  const [availableYears, setAvailableYears] = useState<number[]>([DEFAULT_YEAR]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [showAddEmployee, setShowAddEmployee] = useState(false);
  const [showDeleteYearConfirm, setShowDeleteYearConfirm] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 6000);
  }, []);

  const loadInitialAuthStatus = useCallback(() => {
    setBootError(null);
    return fetchAuthStatus()
      .then((status) => {
        setAuthStatus(status);
      })
      .catch((err) => {
        setBootError(
          err instanceof Error ? err.message : 'Gagal menghubungi server autentikasi.'
        );
      });
  }, []);

  // Load initial auth status
  useEffect(() => {
    void loadInitialAuthStatus();
  }, [loadInitialAuthStatus]);

  // Load strictly role-scoped workspace data whenever session changes
  useEffect(() => {
    if (!session) {
      setDivisions([]);
      setEmployees([]);
      setAssessments([]);
      setWorkLogs([]);
      setPlacementDeals([]);
      setPriorYearRenewals([]);
      setPriorYearRenewalOverrides({});
      setPlacementRenewalPoolStatsByQuarter({});
      setUsers([]);
      setDirectorSummary(null);
      setSelectedEmployeeId('');
      setSelectedDivisionId('all');
      return;
    }

    let active = true;
    setIsLoadingWorkspace(true);
    setActiveTab(getDefaultTabForRole(session.user.role));
    setSelectedDivisionId('all');
    setSearchQuery('');

    fetchScopedBootstrap(session.token)
      .then((data) => {
        if (!active) return;
        setDivisions(data.divisions);
        setEmployees(data.employees);
        setAssessments(data.assessments);
        setWorkLogs(data.workLogs);
        setPlacementDeals(data.placementDeals ?? []);
        setPriorYearRenewals(data.priorYearRenewals ?? []);
        setPriorYearRenewalOverrides(data.priorYearRenewalOverrides ?? {});
        setPlacementRenewalPoolStatsByQuarter(
          data.placementRenewalPoolStatsByQuarter ?? {}
        );
        setUsers(data.users);
        setDirectorSummary(data.directorSummary);
        const years =
          data.availableYears && data.availableYears.length > 0
            ? data.availableYears
            : [DEFAULT_YEAR];
        setAvailableYears(years);
        setSelectedYear(years.includes(DEFAULT_YEAR) ? DEFAULT_YEAR : years[years.length - 1]);
        setSelectedEmployeeId(data.employees[0]?.id ?? '');
      })
      .catch((err) => {
        if (!active) return;
        notify(err instanceof Error ? err.message : 'Gagal memuat data KPI.');
        setSession(null);
      })
      .finally(() => {
        if (active) setIsLoadingWorkspace(false);
      });

    return () => {
      active = false;
    };
  }, [session, notify]);

  const handleAuthenticated = async (newSession: AuthSession) => {
    setSession(newSession);
    const updatedStatus = await fetchAuthStatus().catch(() => authStatus);
    if (updatedStatus) setAuthStatus(updatedStatus);
  };

  const handleLogout = async () => {
    setSession(null);
    setToastMessage(null);
  };

  const refreshScopedBootstrap = useCallback(async () => {
    if (!session) return;
    try {
      const data = await fetchScopedBootstrap(session.token);
      setDivisions(data.divisions);
      setEmployees(data.employees);
      setAssessments(data.assessments);
      setWorkLogs(data.workLogs);
      setPlacementDeals(data.placementDeals ?? []);
      setPriorYearRenewals(data.priorYearRenewals ?? []);
      setPriorYearRenewalOverrides(data.priorYearRenewalOverrides ?? {});
      setPlacementRenewalPoolStatsByQuarter(
        data.placementRenewalPoolStatsByQuarter ?? {}
      );
      setUsers(data.users);
      setDirectorSummary(data.directorSummary);
      const years =
        data.availableYears && data.availableYears.length > 0
          ? data.availableYears
          : [DEFAULT_YEAR];
      setAvailableYears(years);
      setSelectedYear((prev) =>
        years.includes(prev)
          ? prev
          : years.includes(DEFAULT_YEAR)
            ? DEFAULT_YEAR
            : years[years.length - 1]
      );
    } catch {
      // ignore transient refresh failure
    }
  }, [session]);

  // Client-side defense-in-depth scoping mirroring server scope
  const currentUser = session?.user ?? null;
  const scopedDivisions = useMemo(() => {
    if (!currentUser) return [];
    return getVisibleDivisionsForUser(divisions, currentUser, employees);
  }, [divisions, currentUser, employees]);

  const scopedEmployees = useMemo(() => {
    if (!currentUser) return [];
    return getVisibleEmployeesForUser(employees, currentUser);
  }, [employees, currentUser]);

  // Ringkasan direktur untuk tahun yang sedang dipilih (null utk non-direktur).
  const directorYearSummary = useMemo(
    () => directorSummary?.byYear[selectedYear] ?? null,
    [directorSummary, selectedYear]
  );

  // Derived summaries & filtered rows
  const divisionSummaries = useMemo(() => {
    if (currentUser?.role === 'director' && directorYearSummary) {
      return directorYearSummary.quarterSummaries[selectedQuarter] ?? [];
    }
    return computeDivisionSummaries(
      scopedDivisions,
      scopedEmployees,
      assessments,
      selectedQuarter,
      selectedYear
    );
  }, [
    currentUser?.role,
    directorYearSummary,
    scopedDivisions,
    scopedEmployees,
    assessments,
    selectedQuarter,
    selectedYear,
  ]);

  const quarterTrend = useMemo(() => {
    if (currentUser?.role === 'director' && directorYearSummary) {
      return (
        directorYearSummary.quarterTrendsByDiv[selectedDivisionId] ??
        directorYearSummary.quarterTrendsByDiv.all ??
        []
      );
    }
    const allowedDivIds = new Set(scopedDivisions.map((d) => d.id));
    const scopedAssessments = assessments.filter((a) => allowedDivIds.has(a.divisionId));
    return computeQuarterlyTrend(scopedAssessments, selectedYear, selectedDivisionId);
  }, [
    currentUser?.role,
    directorYearSummary,
    scopedDivisions,
    assessments,
    selectedDivisionId,
    selectedYear,
  ]);

  // Rincian KPI antar-tahun (untuk panel Rekap Tahunan / YTD). Untuk setiap tahun
  // yang tersedia, ambil tren per-triwulan pada lingkup divisi aktif, lalu hitung
  // rata-rata tahunan dari triwulan yang sudah dinilai.
  const yearBreakdown: YearBreakdownItem[] = useMemo(() => {
    const trendForYear = (year: number) => {
      if (currentUser?.role === 'director' && directorSummary) {
        const ys = directorSummary.byYear[year];
        return (
          ys?.quarterTrendsByDiv[selectedDivisionId] ??
          ys?.quarterTrendsByDiv.all ??
          []
        );
      }
      const allowedDivIds = new Set(scopedDivisions.map((d) => d.id));
      const scoped = assessments.filter((a) => allowedDivIds.has(a.divisionId));
      return computeQuarterlyTrend(scoped, year, selectedDivisionId);
    };
    return availableYears.map((year) => {
      const quarters = trendForYear(year);
      const scored = quarters.filter((p) => p.assessedCount > 0);
      const annualAvg =
        scored.length > 0
          ? roundTo(scored.reduce((s, p) => s + p.averageScore, 0) / scored.length, 2)
          : 0;
      return { year, quarters, annualAvg, assessedQuarters: scored.length };
    });
  }, [
    availableYears,
    currentUser?.role,
    directorSummary,
    scopedDivisions,
    assessments,
    selectedDivisionId,
  ]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedEmployees.filter((emp) => {
      if (selectedDivisionId !== 'all' && emp.divisionId !== selectedDivisionId) {
        return false;
      }
      if (!q) return true;
      return (
        emp.name.toLowerCase().includes(q) ||
        emp.roleTitle.toLowerCase().includes(q) ||
        emp.divisionName.toLowerCase().includes(q)
      );
    });
  }, [scopedEmployees, selectedDivisionId, searchQuery]);

  const employeeRows: EmployeePerformanceRow[] = useMemo(() => {
    return filteredEmployees.map((emp) => {
      const asmt = assessments.find(
        (a) =>
          a.employeeId === emp.id &&
          a.quarter === selectedQuarter &&
          a.year === selectedYear
      );
      const logsCount = workLogs.filter(
        (l) =>
          l.employeeId === emp.id &&
          l.quarter === selectedQuarter &&
          l.year === selectedYear
      ).length;
      const dealsCount = placementDeals.filter(
        (d) =>
          d.employeeId === emp.id &&
          d.quarter === selectedQuarter &&
          d.year === selectedYear
      ).length;
      return { employee: emp, assessment: asmt, workLogCount: logsCount + dealsCount };
    });
  }, [filteredEmployees, assessments, workLogs, placementDeals, selectedQuarter, selectedYear]);

  const overallStats = useMemo(() => {
    if (currentUser?.role === 'director') {
      const visibleSummaries =
        selectedDivisionId === 'all'
          ? divisionSummaries
          : divisionSummaries.filter((d) => d.divisionId === selectedDivisionId);
      const totalEmp = visibleSummaries.reduce((s, d) => s + d.employeeCount, 0);
      const weightedSum = visibleSummaries.reduce(
        (s, d) => s + d.averageScore * d.employeeCount,
        0
      );
      const avg = totalEmp > 0 ? roundTo(weightedSum / totalEmp, 2) : 0;
      const baikCount = visibleSummaries.reduce((s, d) => s + d.baikCount, 0);
      const totalLogs =
        directorYearSummary?.workLogCountsByQuarterAndDiv[selectedQuarter]?.[
          selectedDivisionId
        ] ?? 0;
      return {
        avgScore: avg,
        baikCount,
        totalEmployees: totalEmp,
        totalLogs,
      };
    }

    const validScores = employeeRows
      .map((r) => r.assessment?.totalScore)
      .filter((s): s is number => typeof s === 'number');
    const avg =
      validScores.length > 0
        ? roundTo(validScores.reduce((sum, s) => sum + s, 0) / validScores.length, 2)
        : 0;
    const baikCount = employeeRows.filter(
      (r) => r.assessment?.ratingCategory === 'Baik (Good)'
    ).length;
    const totalLogs = employeeRows.reduce((sum, r) => sum + r.workLogCount, 0);
    return {
      avgScore: avg,
      baikCount,
      totalEmployees: employeeRows.length,
      totalLogs,
    };
  }, [
    currentUser?.role,
    selectedDivisionId,
    selectedQuarter,
    divisionSummaries,
    directorYearSummary,
    employeeRows,
  ]);

  const activeEmployee =
    scopedEmployees.find((e) => e.id === selectedEmployeeId) ?? scopedEmployees[0];
  const activeEmployeeDivision = scopedDivisions.find(
    (d) => d.id === activeEmployee?.divisionId
  );
  const activeEmployeeAssessment = assessments.find(
    (a) =>
      a.employeeId === activeEmployee?.id &&
      a.quarter === selectedQuarter &&
      a.year === selectedYear
  );

  // Personal KPI profile when an Atasan/Head is also KPI-assessed
  const ownEmployee = currentUser?.assignedEmployeeId
    ? scopedEmployees.find((e) => e.id === currentUser.assignedEmployeeId)
    : undefined;
  const ownEmployeeDivision = scopedDivisions.find(
    (d) => d.id === ownEmployee?.divisionId
  );
  const ownEmployeeAssessment = assessments.find(
    (a) =>
      a.employeeId === ownEmployee?.id &&
      a.quarter === selectedQuarter &&
      a.year === selectedYear
  );

  // Handlers backed by authenticated server endpoints
  const handleInspectEmployee = (employeeId: string) => {
    if (currentUser?.role === 'director' || currentUser?.role === 'employee') return;
    setSelectedEmployeeId(employeeId);
    setActiveTab('tracking');
  };

  const handleSaveAssessment = async (updated: QuarterlyAssessment) => {
    if (!session) return;
    try {
      const { assessment: saved } = await saveAssessmentApi(session.token, updated);
      setAssessments((prev) => {
        const exists = prev.some((a) => a.id === saved.id);
        return exists
          ? prev.map((a) => (a.id === saved.id ? saved : a))
          : [...prev, saved];
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan penilaian.');
    }
  };

  const handleAddWorkLog = async (newLog: WorkLogItem) => {
    if (!session) return;
    try {
      const { workLog: savedLog, assessment: savedAsmt } = await addWorkLogApi(
        session.token,
        newLog
      );
      const mergedLog: WorkLogItem = newLog.attachmentLocalPreviewUrl
        ? { ...savedLog, attachmentLocalPreviewUrl: newLog.attachmentLocalPreviewUrl }
        : savedLog;
      setWorkLogs((prev) => [...prev, mergedLog]);
      setAssessments((prev) =>
        prev.map((a) => (a.id === savedAsmt.id ? savedAsmt : a))
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal meng-upload bukti kerja.');
    }
  };

  const handleDeleteWorkLog = async (logId: string) => {
    if (!session) return;
    try {
      const { deletedId, assessment: savedAsmt } = await deleteWorkLogApi(
        session.token,
        logId
      );
      setWorkLogs((prev) => prev.filter((l) => l.id !== deletedId));
      if (savedAsmt) {
        setAssessments((prev) =>
          prev.map((a) => (a.id === savedAsmt.id ? savedAsmt : a))
        );
      }
      notify('Bukti pekerjaan dihapus dan skor diperbarui.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus bukti kerja.');
    }
  };

  const handleVerifyWorkLog = async (
    logId: string,
    verificationStatus: WorkLogVerificationStatus
  ) => {
    if (!session) return;
    try {
      const { workLog: updated } = await verifyWorkLogApi(
        session.token,
        logId,
        verificationStatus
      );
      setWorkLogs((prev) =>
        prev.map((l) =>
          l.id === logId
            ? {
                ...updated,
                attachmentLocalPreviewUrl: l.attachmentLocalPreviewUrl,
              }
            : l
        )
      );
      notify(
        verificationStatus === 'verified'
          ? 'Bukti kerja karyawan ditandai Terverifikasi.'
          : 'Bukti kerja ditandai Perlu Revisi.'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memverifikasi bukti.');
    }
  };

  const mergeAssessmentUpdates = useCallback(
    async (
      primary: QuarterlyAssessment | null,
      divisionUpdates?: QuarterlyAssessment[]
    ) => {
      const updates =
        divisionUpdates && divisionUpdates.length > 0
          ? divisionUpdates
          : primary
            ? [primary]
            : [];
      if (updates.length > 0) {
        const updateMap = new Map(updates.map((a) => [a.id, a]));
        setAssessments((prev) => prev.map((a) => updateMap.get(a.id) ?? a));
      }
    },
    []
  );

  const handleAddPlacementDeal = async (
    targetAssessment: QuarterlyAssessment,
    indicatorId: string,
    payload: PlacementDealFormPayload
  ) => {
    if (!session) return;
    const {
      placementDeal,
      assessment: savedAsmt,
      priorYearRenewals: nextPrior,
      placementRenewalPoolStatsByQuarter: nextPoolStats,
      updatedDivisionAssessments,
    } = await addPlacementDealApi(session.token, {
      assessmentId: targetAssessment.id,
      employeeId: targetAssessment.employeeId,
      divisionId: targetAssessment.divisionId,
      indicatorId,
      ...payload,
    });
    setPlacementDeals((prev) => [...prev, placementDeal]);
    if (nextPrior) setPriorYearRenewals(nextPrior);
    if (nextPoolStats) setPlacementRenewalPoolStatsByQuarter(nextPoolStats);
    await mergeAssessmentUpdates(savedAsmt, updatedDivisionAssessments);
  };

  const handleUpdatePlacementDeal = async (
    dealId: string,
    payload: PlacementDealFormPayload
  ) => {
    if (!session) return;
    const {
      placementDeal,
      assessment: savedAsmt,
      priorYearRenewals: nextPrior,
      placementRenewalPoolStatsByQuarter: nextPoolStats,
      updatedDivisionAssessments,
    } = await updatePlacementDealApi(session.token, dealId, payload);
    setPlacementDeals((prev) =>
      prev.map((d) => (d.id === placementDeal.id ? placementDeal : d))
    );
    if (nextPrior) setPriorYearRenewals(nextPrior);
    if (nextPoolStats) setPlacementRenewalPoolStatsByQuarter(nextPoolStats);
    await mergeAssessmentUpdates(savedAsmt, updatedDivisionAssessments);
  };

  const handleVerifyPlacementDeal = async (
    dealId: string,
    verificationStatus: WorkLogVerificationStatus
  ) => {
    if (!session) return;
    try {
      const { placementDeal } = await verifyPlacementDealApi(
        session.token,
        dealId,
        verificationStatus
      );
      setPlacementDeals((prev) =>
        prev.map((d) => (d.id === placementDeal.id ? placementDeal : d))
      );
      notify(
        verificationStatus === 'verified'
          ? 'Baris akun Placement ditandai Terverifikasi.'
          : 'Baris akun Placement ditandai Perlu Revisi.'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memverifikasi akun Placement.');
    }
  };

  const handleDeletePlacementDeal = async (dealId: string) => {
    if (!session) return;
    try {
      const {
        deletedId,
        assessment: savedAsmt,
        priorYearRenewals: nextPrior,
        placementRenewalPoolStatsByQuarter: nextPoolStats,
        updatedDivisionAssessments,
      } = await deletePlacementDealApi(session.token, dealId);
      setPlacementDeals((prev) => prev.filter((d) => d.id !== deletedId));
      if (nextPrior) setPriorYearRenewals(nextPrior);
      if (nextPoolStats) setPlacementRenewalPoolStatsByQuarter(nextPoolStats);
      await mergeAssessmentUpdates(savedAsmt, updatedDivisionAssessments);
      notify('Baris akun Placement dihapus, kunci pool dilepas jika Renewal, dan bobot diperbarui.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus akun Placement.');
    }
  };

  const handleAddPriorYearRenewal = async (
    quarter: Quarter,
    payload: PriorYearRenewalFormPayload
  ) => {
    if (!session) return;
    const {
      priorYearRenewal,
      assessment: savedAsmt,
      placementRenewalPoolStatsByQuarter: nextPoolStats,
      updatedDivisionAssessments,
    } = await addPriorYearRenewalApi(session.token, {
      quarter,
      ...payload,
    });
    setPriorYearRenewals((prev) => [...prev, priorYearRenewal]);
    if (nextPoolStats) setPlacementRenewalPoolStatsByQuarter(nextPoolStats);
    await mergeAssessmentUpdates(savedAsmt, updatedDivisionAssessments);
  };

  const handleDeletePriorYearRenewal = async (itemId: string) => {
    if (!session) return;
    try {
      const {
        deletedId,
        assessment: savedAsmt,
        placementRenewalPoolStatsByQuarter: nextPoolStats,
        updatedDivisionAssessments,
      } = await deletePriorYearRenewalApi(session.token, itemId);
      setPriorYearRenewals((prev) => prev.filter((r) => r.id !== deletedId));
      if (nextPoolStats) setPlacementRenewalPoolStatsByQuarter(nextPoolStats);
      await mergeAssessmentUpdates(savedAsmt, updatedDivisionAssessments);
      notify('Data referensi Renewal tahun lalu dihapus dari pool tim.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus data tahun lalu.');
    }
  };

  const handleSetPriorYearBaselineOverride = async (
    quarter: Quarter,
    baselineCount: number | null
  ) => {
    if (!session) return;
    const {
      priorYearRenewalOverrides: nextOverrides,
      assessment: savedAsmt,
      updatedDivisionAssessments,
    } = await setPriorYearBaselineOverrideApi(session.token, {
      quarter,
      baselineCount,
    });
    setPriorYearRenewalOverrides(nextOverrides);
    await mergeAssessmentUpdates(savedAsmt, updatedDivisionAssessments);
  };

  const handleSetBrokerageAnnualTarget = async (target: number | null) => {
    if (!session) return;
    const {
      brokerageAnnualTargets,
      divisionId,
      assessment: savedAsmt,
      updatedDivisionAssessments,
    } = await setBrokerageAnnualTargetApi(session.token, {
      year: selectedYear,
      target,
    });
    setDivisions((prev) =>
      prev.map((d) =>
        d.id === divisionId ? { ...d, brokerageAnnualTargets } : d
      )
    );
    await mergeAssessmentUpdates(savedAsmt, updatedDivisionAssessments);
  };

  const handleDownloadPlacementExcel = async (
    scope: 'employee' | 'team',
    employeeId?: string
  ) => {
    if (!session) return;
    try {
      const filename = await downloadPlacementExcelApi(
        session.token,
        selectedQuarter,
        scope === 'employee' ? employeeId : undefined,
        selectedYear
      );
      notify(`File Excel Placement berhasil diunduh: ${filename}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengunduh file Excel.');
    }
  };

  const handleUpdateHrAttendanceDetail = async (
    employeeId: string,
    detail: QuarterlyAttendanceRecord
  ) => {
    if (!session) return;
    try {
      const { assessment: savedAsmt } = await updateAttendanceDetailApi(
        session.token,
        employeeId,
        selectedQuarter,
        detail,
        selectedYear
      );
      setAssessments((prev) =>
        prev.map((a) => (a.id === savedAsmt.id ? savedAsmt : a))
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memperbarui data absensi.');
    }
  };

  const handleUpdateQuarterPolicyMode = async (policyMode: AttendancePolicyMode) => {
    if (!session) return;
    try {
      const { assessments: updatedQuarter } = await updateQuarterPolicyModeApi(
        session.token,
        selectedQuarter,
        policyMode,
        selectedYear
      );
      const updatedMap = new Map(updatedQuarter.map((a) => [a.id, a]));
      setAssessments((prev) => prev.map((a) => updatedMap.get(a.id) ?? a));
      notify(
        policyMode === 'fair_excused'
          ? `Mode Adil aktif untuk ${selectedQuarter}: Sakit resmi & Cuti Tahunan tidak memotong KPI.`
          : `Mode Fisik Murni aktif untuk ${selectedQuarter}: Skor dihitung dari kehadiran fisik.`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengubah mode kebijakan.');
    }
  };

  const handleSyncCompanyAchievement = async (companyActualPct: number) => {
    if (!session) return;
    try {
      const { assessments: synced } = await syncCompanyAchievementApi(
        session.token,
        selectedQuarter,
        companyActualPct,
        selectedYear
      );
      const map = new Map(synced.map((a) => [a.id, a]));
      setAssessments((prev) => prev.map((a) => map.get(a.id) ?? a));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyinkronkan target perusahaan.');
    }
  };

  // HR Master membuka tahun penilaian berikutnya (membuat kerangka draft kosong),
  // lalu memuat ulang & langsung menampilkan tahun baru itu.
  const handleOpenNextYear = async () => {
    if (!session || currentUser?.role !== 'hr') return;
    const nextYear = (availableYears.length ? Math.max(...availableYears) : DEFAULT_YEAR) + 1;
    try {
      await openAssessmentYearApi(session.token, nextYear);
      await refreshScopedBootstrap();
      setSelectedYear(nextYear);
      notify(`Tahun penilaian ${nextYear} berhasil dibuka. Kerangka draft siap diisi.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuka tahun penilaian baru.');
    }
  };

  // HR Master menghapus tahun penilaian terpilih (tahun dasar dilindungi server).
  // Membuka dialog konfirmasi in-app (menggantikan window.confirm bawaan).
  const handleDeleteSelectedYear = () => {
    if (!session || currentUser?.role !== 'hr') return;
    if (selectedYear === DEFAULT_YEAR) {
      notify(`Tahun dasar ${DEFAULT_YEAR} tidak dapat dihapus.`);
      return;
    }
    setShowDeleteYearConfirm(true);
  };

  const confirmDeleteSelectedYear = async () => {
    if (!session || currentUser?.role !== 'hr' || selectedYear === DEFAULT_YEAR) {
      setShowDeleteYearConfirm(false);
      return;
    }
    const yearToDelete = selectedYear;
    setShowDeleteYearConfirm(false);
    try {
      await deleteAssessmentYearApi(session.token, yearToDelete);
      setSelectedYear(DEFAULT_YEAR);
      await refreshScopedBootstrap();
      notify(`Tahun penilaian ${yearToDelete} berhasil dihapus.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus tahun penilaian.');
    }
  };

  const handleCreateEmployee = async (payload: {
    name: string;
    roleTitle: string;
    divisionId: string;
  }) => {
    if (!session) return;
    try {
      const { employee: newEmp, assessments: newAssessments } = await createEmployeeApi(
        session.token,
        payload
      );
      setEmployees((prev) => [...prev, newEmp]);
      setAssessments((prev) => [...prev, ...newAssessments]);
      setSelectedEmployeeId(newEmp.id);
      notify(`Karyawan ${newEmp.name} ditambahkan ke divisi ${newEmp.divisionName}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menambah karyawan.');
    }
  };

  const handleSaveDivision = async (updatedDiv: DivisionTemplate) => {
    if (!session) return;
    try {
      const { division: savedDiv, assessments: updatedAsmts } =
        await saveDivisionTemplateApi(session.token, updatedDiv);
      setDivisions((prev) =>
        prev.map((d) => (d.id === savedDiv.id ? savedDiv : d))
      );
      const map = new Map(updatedAsmts.map((a) => [a.id, a]));
      setAssessments((prev) => prev.map((a) => map.get(a.id) ?? a));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan template divisi.');
    }
  };

  const handleCreateUserAccount = async (payload: {
    username: string;
    displayName: string;
    role: PortalRole;
    assignedDivisionIds: string[];
    assignedEmployeeId: string | null;
    password: string;
  }) => {
    if (!session) return;
    const { user } = await createUserAccountApi(session.token, payload);
    setUsers((prev) => [...prev, user]);
    notify(`Akun @${user.username} berhasil dibuat dan siap digunakan.`);
  };

  const handleResetDraftData = async () => {
    if (!session) return;
    await resetDraftDataApi(session.token);
    await refreshScopedBootstrap();
    notify('Semua data draft dikosongkan. Penilaian kembali ke skor 0.');
  };

  const handleUpdateUserAccount = async (
    userId: string,
    payload: {
      displayName?: string;
      role?: PortalRole;
      assignedDivisionIds?: string[];
      assignedEmployeeId?: string | null;
      isActive?: boolean;
      newPassword?: string;
    }
  ) => {
    if (!session) return;
    const { user } = await updateUserAccountApi(session.token, userId, payload);
    setUsers((prev) => prev.map((u) => (u.id === user.id ? user : u)));
    notify(`Akses akun @${user.username} berhasil diperbarui.`);
  };

  const handleExportEmployeePdfById = async (employeeId: string) => {
    if (currentUser?.role === 'director') return;
    const emp = scopedEmployees.find((e) => e.id === employeeId);
    if (!emp) return;
    const div = scopedDivisions.find((d) => d.id === emp.divisionId);
    const asmt = assessments.find(
      (a) =>
        a.employeeId === emp.id &&
        a.quarter === selectedQuarter &&
        a.year === selectedYear
    );
    if (!div || !asmt) return;
    const activeTeamRenewalBoundCount =
      placementRenewalPoolStatsByQuarter?.[selectedQuarter]?.teamRenewalBoundCount;
    const { exportEmployeeKpiPdf } = await import('./utils/pdfExport');
    const filename = exportEmployeeKpiPdf({
      employee: emp,
      division: div,
      assessment: asmt,
      workLogs,
      placementDeals,
      priorYearRenewals,
      priorYearRenewalOverrides,
      teamRenewalBoundCount: activeTeamRenewalBoundCount,
    });
    notify(`PDF laporan individu berhasil diunduh: ${filename}`);
  };

  const handleHeaderExportPdf = async () => {
    if (!currentUser) return;
    if (
      currentUser.role === 'manager' &&
      activeTab === 'employee_view' &&
      ownEmployee
    ) {
      await handleExportEmployeePdfById(ownEmployee.id);
      return;
    }
    if (
      (currentUser.role === 'employee' ||
        activeTab === 'tracking' ||
        activeTab === 'employee_view') &&
      activeEmployee
    ) {
      await handleExportEmployeePdfById(activeEmployee.id);
      return;
    }

    const selectedDivName =
      selectedDivisionId === 'all'
        ? currentUser.role === 'manager'
          ? 'Divisi Binaan Saya'
          : 'Semua Divisi'
        : scopedDivisions.find((d) => d.id === selectedDivisionId)?.name ?? 'Divisi';
    const visibleSummaries =
      selectedDivisionId === 'all'
        ? divisionSummaries
        : divisionSummaries.filter((d) => d.divisionId === selectedDivisionId);

    const { exportDivisionSummaryPdf } = await import('./utils/pdfExport');
    const filename = exportDivisionSummaryPdf({
      quarter: selectedQuarter,
      year: selectedYear,
      selectedDivisionName: selectedDivName,
      divisionSummaries: visibleSummaries,
      employeeRows:
        currentUser.role === 'director'
          ? []
          : employeeRows.map((r) => ({
              name: r.employee.name,
              roleTitle: r.employee.roleTitle,
              divisionName: r.employee.divisionName,
              totalScore: r.assessment?.totalScore ?? 0,
              ratingCategory: r.assessment?.ratingCategory ?? 'Tidak Memuaskan (Poor)',
              workLogCount: r.workLogCount,
              status: r.assessment?.status ?? 'draft',
            })),
    });
    notify(`PDF ringkasan berhasil diunduh: ${filename}`);
  };

  if (bootError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-rose-200 rounded-xl p-6 max-w-md w-full space-y-3 text-center">
          <h1 className="text-base font-bold text-slate-900">Server Tidak Terjangkau</h1>
          <p className="text-sm text-slate-600">{bootError}</p>
          <button
            type="button"
            onClick={() => void loadInitialAuthStatus()}
            className="inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
          >
            Coba Hubungkan Ulang
          </button>
        </div>
      </div>
    );
  }

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-3 text-sm font-medium text-slate-600"
        >
          <span
            aria-hidden="true"
            className="h-5 w-5 rounded-full border-2 border-slate-300 border-t-blue-600 animate-spin motion-reduce:animate-none"
          />
          Memeriksa status login sistem...
        </div>
      </div>
    );
  }

  if (!session || !currentUser) {
    return (
      <LoginView
        authStatus={authStatus}
        onAuthenticated={handleAuthenticated}
        onRefreshAuthStatus={async () => {
          const latest = await fetchAuthStatus().catch(() => null);
          if (latest) setAuthStatus(latest);
        }}
      />
    );
  }

  if (isLoadingWorkspace) {
    return (
      <div className="min-h-screen bg-slate-50">
        {/* Skeleton header */}
        <div className="bg-white border-b border-slate-200">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between">
            <div className="h-5 w-28 rounded bg-slate-200 animate-pulse motion-reduce:animate-none" />
            <div className="h-8 w-36 rounded-lg bg-slate-200 animate-pulse motion-reduce:animate-none" />
          </div>
        </div>
        <main
          role="status"
          aria-live="polite"
          aria-busy="true"
          className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6"
        >
          <span className="sr-only">
            Memuat ruang kerja {currentUser.displayName}...
          </span>
          {/* Skeleton stat cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
              >
                <div className="h-3 w-24 rounded bg-slate-200 animate-pulse motion-reduce:animate-none" />
                <div className="h-7 w-16 rounded bg-slate-200 animate-pulse motion-reduce:animate-none" />
                <div className="h-3 w-28 rounded bg-slate-100 animate-pulse motion-reduce:animate-none" />
              </div>
            ))}
          </div>
          {/* Skeleton table */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="h-4 w-56 rounded bg-slate-200 animate-pulse motion-reduce:animate-none" />
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-10 rounded-lg bg-slate-100 animate-pulse motion-reduce:animate-none"
              />
            ))}
          </div>
        </main>
      </div>
    );
  }

  const showFilterToolbar =
    (currentUser.role === 'hr' ||
      currentUser.role === 'manager' ||
      currentUser.role === 'director') &&
    (activeTab === 'overview' || activeTab === 'tracking');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col overflow-x-hidden">
      <Header
        currentUser={currentUser}
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        onExportPdf={handleHeaderExportPdf}
        onLogout={handleLogout}
      />

      {showFilterToolbar && (
        <FilterToolbar
          divisions={scopedDivisions}
          selectedDivisionId={selectedDivisionId}
          onSelectDivision={setSelectedDivisionId}
          selectedQuarter={selectedQuarter}
          onSelectQuarter={setSelectedQuarter}
          selectedYear={selectedYear}
          availableYears={availableYears}
          onSelectYear={setSelectedYear}
          allowOpenYear={currentUser.role === 'hr'}
          onOpenNextYear={handleOpenNextYear}
          canDeleteSelectedYear={currentUser.role === 'hr' && selectedYear !== DEFAULT_YEAR}
          onDeleteSelectedYear={handleDeleteSelectedYear}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onOpenAddEmployee={() => setShowAddEmployee(true)}
          allowAddEmployee={currentUser.role === 'hr' || currentUser.role === 'manager'}
          allowSearch={currentUser.role !== 'director'}
          allDivisionsLabel={
            currentUser.role === 'manager' ? 'Semua Divisi Saya' : 'Semua Divisi'
          }
        />
      )}

      {/*
        Region live yang SELALU ada di DOM: screen reader mengumumkan pesan
        saat isinya berubah (role=status + aria-live polite + aria-atomic).
        Sebelumnya node baru dipasang saat ada pesan sehingga pengumuman bisa
        terlewat. Saat kosong, hanya kerangka tak terlihat yang tersisa.
      */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="no-print max-w-[1440px] w-full mx-auto px-4 sm:px-6"
      >
        {toastMessage && (
          <div className="pt-4">
            <div className="bg-slate-900 text-white text-sm font-medium px-4 py-2.5 rounded-lg flex items-center justify-between gap-4">
              <span>{toastMessage}</span>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                className="text-slate-300 hover:text-white text-sm min-h-11 sm:min-h-0 px-1"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </div>

      <main className="flex-1 min-w-0 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {activeTab === 'guide' && currentUser.role !== 'director' && (
          <KpiWorkflowGuide
            showManagerButton={currentUser.role === 'hr' || currentUser.role === 'manager'}
            showEmployeeButton={
              currentUser.role === 'hr' ||
              currentUser.role === 'employee' ||
              Boolean(currentUser.assignedEmployeeId)
            }
            onStartTracking={() => {
              if (currentUser.role === 'hr' || currentUser.role === 'manager') {
                setActiveTab('tracking');
              }
            }}
            onOpenEmployeePortal={() => {
              if (currentUser.role === 'hr' || (currentUser.role === 'manager' && currentUser.assignedEmployeeId)) {
                setActiveTab('employee_view');
              } else if (currentUser.role === 'employee') {
                setActiveTab('overview');
              }
            }}
          />
        )}

        {((currentUser.role === 'employee' && activeTab !== 'guide') ||
          (currentUser.role === 'hr' && activeTab === 'employee_view')) &&
          activeEmployee &&
          activeEmployeeDivision &&
          activeEmployeeAssessment && (
            <EmployeePortalView
              employees={scopedEmployees}
              selectedEmployee={activeEmployee}
              division={activeEmployeeDivision}
              assessment={activeEmployeeAssessment}
              workLogs={workLogs}
              placementDeals={placementDeals}
              priorYearRenewals={priorYearRenewals}
              priorYearRenewalOverrides={priorYearRenewalOverrides}
              teamRenewalBoundCount={
                placementRenewalPoolStatsByQuarter?.[selectedQuarter]?.teamRenewalBoundCount
              }
              selectedQuarter={selectedQuarter}
              onSelectEmployee={setSelectedEmployeeId}
              onSelectQuarter={setSelectedQuarter}
              onAddWorkLog={handleAddWorkLog}
              onDeleteWorkLog={handleDeleteWorkLog}
              onAddPlacementDeal={(indicatorId, payload) =>
                handleAddPlacementDeal(activeEmployeeAssessment, indicatorId, payload)
              }
              onUpdatePlacementDeal={handleUpdatePlacementDeal}
              onDeletePlacementDeal={handleDeletePlacementDeal}
              onDownloadPlacementExcel={(scope) =>
                handleDownloadPlacementExcel(scope, activeEmployee.id)
              }
              onRefreshPool={refreshScopedBootstrap}
              onSubmitForReview={(updated) => {
                handleSaveAssessment(updated);
                notify('Laporan KPI Anda telah dikirim ke Atasan.');
              }}
              onExportPdf={() => handleExportEmployeePdfById(activeEmployee.id)}
              lockEmployeeSelector={currentUser.role === 'employee'}
            />
          )}

        {currentUser.role === 'manager' &&
          activeTab === 'employee_view' &&
          ownEmployee &&
          ownEmployeeDivision &&
          ownEmployeeAssessment && (
            <EmployeePortalView
              employees={[ownEmployee]}
              selectedEmployee={ownEmployee}
              division={ownEmployeeDivision}
              assessment={ownEmployeeAssessment}
              workLogs={workLogs}
              placementDeals={placementDeals}
              priorYearRenewals={priorYearRenewals}
              priorYearRenewalOverrides={priorYearRenewalOverrides}
              teamRenewalBoundCount={
                placementRenewalPoolStatsByQuarter?.[selectedQuarter]?.teamRenewalBoundCount
              }
              selectedQuarter={selectedQuarter}
              onSelectEmployee={() => undefined}
              onSelectQuarter={setSelectedQuarter}
              onAddWorkLog={handleAddWorkLog}
              onDeleteWorkLog={handleDeleteWorkLog}
              onAddPlacementDeal={(indicatorId, payload) =>
                handleAddPlacementDeal(ownEmployeeAssessment, indicatorId, payload)
              }
              onUpdatePlacementDeal={handleUpdatePlacementDeal}
              onDeletePlacementDeal={handleDeletePlacementDeal}
              onDownloadPlacementExcel={(scope) =>
                handleDownloadPlacementExcel(scope, ownEmployee.id)
              }
              onRefreshPool={refreshScopedBootstrap}
              onSubmitForReview={(updated) => {
                handleSaveAssessment(updated);
                notify('Laporan KPI Anda telah dikirim untuk peninjauan Pimpinan/HR.');
              }}
              onExportPdf={() => handleExportEmployeePdfById(ownEmployee.id)}
              lockEmployeeSelector={true}
            />
          )}

        {currentUser.role === 'hr' && activeTab === 'hr_attendance' && (
          <HrAttendanceView
            divisions={divisions}
            employees={employees}
            assessments={assessments}
            selectedQuarter={selectedQuarter}
            year={selectedYear}
            onSelectQuarter={setSelectedQuarter}
            onUpdateAttendanceDetail={handleUpdateHrAttendanceDetail}
            onUpdateQuarterPolicyMode={handleUpdateQuarterPolicyMode}
          />
        )}

        {currentUser.role === 'hr' && activeTab === 'users' && (
          <UserAccessManagementView
            users={users}
            divisions={divisions}
            employees={employees}
            hrPasswordManagedByEnv={authStatus.envOverrideActive}
            onResetDraftData={
              currentUser.role === 'hr' ? handleResetDraftData : undefined
            }
            onCreateUser={handleCreateUserAccount}
            onUpdateUser={handleUpdateUserAccount}
          />
        )}

        {(currentUser.role === 'hr' ||
          currentUser.role === 'manager' ||
          currentUser.role === 'director') &&
          activeTab === 'overview' && (
            <>
              <YearBreakdownPanel
                breakdown={yearBreakdown}
                selectedYear={selectedYear}
                selectedQuarter={selectedQuarter}
                onSelectYear={setSelectedYear}
                scopeLabel={
                  selectedDivisionId === 'all'
                    ? currentUser.role === 'manager'
                      ? 'Semua Divisi Binaan'
                      : 'Semua Divisi'
                    : scopedDivisions.find((d) => d.id === selectedDivisionId)?.name ??
                      'Divisi'
                }
              />

              <section
                aria-label="Ringkasan metrik KPI"
                className="grid grid-cols-2 lg:grid-cols-4 gap-4"
              >
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-sm text-slate-500">
                    Rata-rata Skor KPI ({selectedQuarter} {selectedYear})
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {overallStats.avgScore.toFixed(2)}
                  </div>
                  <div className="text-sm text-slate-500 mt-1">Target Baik: 81.00 – 90.00</div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-sm text-slate-500">Karyawan Kategori Baik</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                    {overallStats.baikCount} / {overallStats.totalEmployees}
                  </div>
                  <div className="text-sm text-slate-500 mt-1">
                    {overallStats.totalEmployees > 0
                      ? `${Math.round((overallStats.baikCount / overallStats.totalEmployees) * 100)}% mencapai target tinggi`
                      : 'Belum ada data'}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-sm text-slate-500">Bukti Kerja Triwulan Tercatat</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
                    {overallStats.totalLogs}
                  </div>
                  <div className="text-sm text-slate-500 mt-1">
                    Aktivitas objektif terverifikasi
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-sm text-slate-500">Cakupan Divisi Aktif</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {scopedDivisions.length} Divisi
                  </div>
                  <div className="text-sm text-slate-500 mt-1">
                    Total bobot masing-masing 100%
                  </div>
                </div>
              </section>

              <ChartsSection
                divisionSummaries={divisionSummaries}
                quarterTrend={quarterTrend}
                selectedDivisionId={selectedDivisionId}
                selectedQuarter={selectedQuarter}
                year={selectedYear}
                onSelectDivision={setSelectedDivisionId}
                onSelectQuarter={setSelectedQuarter}
              />

              {currentUser.role === 'director' ? (
                <DirectorSummaryView
                  divisionSummaries={divisionSummaries}
                  selectedDivisionId={selectedDivisionId}
                  selectedQuarter={selectedQuarter}
                  year={selectedYear}
                />
              ) : (
                <EmployeeTable
                  rows={employeeRows}
                  selectedQuarter={selectedQuarter}
                  year={selectedYear}
                  onInspectEmployee={handleInspectEmployee}
                  onExportEmployeePdf={handleExportEmployeePdfById}
                  onResetFilters={() => {
                    setSelectedDivisionId('all');
                    setSearchQuery('');
                  }}
                  showPlacementExcelButton={
                    currentUser.role === 'hr' ||
                    (currentUser.role === 'manager' &&
                      currentUser.assignedDivisionIds.includes('div_placement'))
                  }
                  onDownloadPlacementTeamExcel={() => handleDownloadPlacementExcel('team')}
                />
              )}
            </>
          )}

        {(currentUser.role === 'hr' || currentUser.role === 'manager') &&
          activeTab === 'tracking' &&
          activeEmployee &&
          activeEmployeeDivision &&
          activeEmployeeAssessment && (
            <EmployeeKpiDetail
              employees={scopedEmployees}
              selectedEmployee={activeEmployee}
              division={activeEmployeeDivision}
              assessment={activeEmployeeAssessment}
              workLogs={workLogs}
              placementDeals={placementDeals}
              priorYearRenewals={priorYearRenewals}
              priorYearRenewalOverrides={priorYearRenewalOverrides}
              teamRenewalBoundCount={
                placementRenewalPoolStatsByQuarter?.[selectedQuarter]?.teamRenewalBoundCount
              }
              selectedQuarter={selectedQuarter}
              onSelectEmployee={setSelectedEmployeeId}
              onBackToOverview={() => setActiveTab('overview')}
              onOpenHrPanel={() => setActiveTab('hr_attendance')}
              onSaveAssessment={handleSaveAssessment}
              onSyncCompanyAchievement={handleSyncCompanyAchievement}
              onAddWorkLog={handleAddWorkLog}
              onVerifyWorkLog={handleVerifyWorkLog}
              onAddPlacementDeal={(indicatorId, payload) =>
                handleAddPlacementDeal(activeEmployeeAssessment, indicatorId, payload)
              }
              onUpdatePlacementDeal={handleUpdatePlacementDeal}
              onDeletePlacementDeal={handleDeletePlacementDeal}
              onVerifyPlacementDeal={handleVerifyPlacementDeal}
              onAddPriorYearRenewal={handleAddPriorYearRenewal}
              onDeletePriorYearRenewal={handleDeletePriorYearRenewal}
              onSetPriorYearBaselineOverride={handleSetPriorYearBaselineOverride}
              onSetBrokerageAnnualTarget={handleSetBrokerageAnnualTarget}
              onDownloadPlacementExcel={(scope) =>
                handleDownloadPlacementExcel(scope, activeEmployee.id)
              }
              onRefreshPool={refreshScopedBootstrap}
              onExportPdf={() => handleExportEmployeePdfById(activeEmployee.id)}
              allowOpenHrPanel={currentUser.role === 'hr'}
              allowTeamPlacementExcel={
                currentUser.role === 'hr' ||
                (currentUser.role === 'manager' &&
                  currentUser.assignedDivisionIds.includes('div_placement'))
              }
              isViewingSelfAsManager={
                currentUser.role === 'manager' &&
                currentUser.assignedEmployeeId === activeEmployee.id
              }
            />
          )}

        {currentUser.role === 'hr' && activeTab === 'divisions' && (
          <DivisionTemplatesView
            divisions={divisions}
            onSaveDivision={handleSaveDivision}
          />
        )}
      </main>

      {showAddEmployee && (currentUser.role === 'hr' || currentUser.role === 'manager') && (
        <AddEmployeeModal
          divisions={scopedDivisions}
          onClose={() => setShowAddEmployee(false)}
          onCreateEmployee={handleCreateEmployee}
        />
      )}

      {showDeleteYearConfirm && currentUser.role === 'hr' && (
        <ConfirmDialog
          title={`Hapus tahun penilaian ${selectedYear}?`}
          message={
            <>
              Seluruh data penilaian tahun <strong>{selectedYear}</strong> akan
              dihapus, termasuk work log &amp; placement deal tahun tersebut.
              Tindakan ini <strong>tidak dapat dibatalkan</strong>.
            </>
          }
          confirmLabel={`Hapus tahun ${selectedYear}`}
          tone="danger"
          requireTypedConfirmation={String(selectedYear)}
          onConfirm={() => void confirmDeleteSelectedYear()}
          onClose={() => setShowDeleteYearConfirm(false)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <KpiDashboardContent />
    </ErrorBoundary>
  );
}
