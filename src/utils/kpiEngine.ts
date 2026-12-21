import type {
  AssessmentStatus,
  AttendancePolicyMode,
  DivisionSummary,
  DivisionTemplate,
  EmployeeRecord,
  IndicatorEntry,
  IndicatorOwnerRole,
  KpiIndicator,
  MonthlyAttendanceItem,
  PlacementCurrency,
  PlacementDealItem,
  PlacementLineOfBusiness,
  PortalRole,
  PriorYearRenewalItem,
  Quarter,
  QuarterlyAssessment,
  QuarterlyAttendanceRecord,
  QuarterTrendPoint,
  RatingCategory,
  ScoringDirection,
  UserAccountPublic,
  WorkLogItem,
} from '../types/kpi.ts';

export const QUARTERS: Quarter[] = ['Q1', 'Q2', 'Q3', 'Q4'];

export const PLACEMENT_LINES_OF_BUSINESS: PlacementLineOfBusiness[] = [
  'PAR',
  'CAR',
  'MB',
  'MHL',
  'MOP',
  'CGL',
  'TS',
  'CPM',
];

export const PLACEMENT_CURRENCIES: PlacementCurrency[] = ['IDR', 'USD', 'SGD', 'EUR'];

export const CURRENCY_IDR_REFERENCE_RATES: Record<PlacementCurrency, number> = {
  IDR: 1,
  USD: 16000,
  SGD: 12000,
  EUR: 17500,
};

/**
 * Kurs efektif sebuah deal ke IDR untuk penyetaraan multi–mata uang.
 * Prioritas: kurs manual yang diinput karyawan (idrRate) → kurs acuan default → 1.
 * IDR selalu bernilai 1 apa pun isinya.
 */
export function resolvePlacementIdrRate(deal: {
  currency?: PlacementCurrency;
  idrRate?: number;
}): number {
  const currency = deal.currency ?? 'IDR';
  if (currency === 'IDR') return 1;
  const manual = Number(deal.idrRate);
  if (Number.isFinite(manual) && manual > 0) return manual;
  return CURRENCY_IDR_REFERENCE_RATES[currency] ?? 1;
}

export function getPriorYearBaselineKey(
  _quarter: Quarter | undefined,
  divisionId = 'div_placement'
): string {
  // Baseline Renewal kini PER-TAHUN (tahunan), bukan per-kuartal — kunci override
  // tidak lagi menyertakan kuartal. Parameter kuartal dipertahankan untuk kompatibilitas
  // pemanggil lama namun diabaikan.
  return `${divisionId}`;
}

export function resolvePriorYearRenewalCount(
  quarter: Quarter | undefined,
  priorYearRenewals: PriorYearRenewalItem[] = [],
  priorYearOverrides: Record<string, number> = {},
  divisionId = 'div_placement'
): {
  baselineCount: number;
  listCount: number;
  overrideCount: number | null;
  source: 'prior_year_tba_target' | 'prior_year_list' | 'none';
} {
  // Pool Renewal bersifat tahunan: hitung seluruh akun divisi tanpa menyaring kuartal.
  const listCount = priorYearRenewals.filter(
    (item) => item.divisionId === divisionId
  ).length;
  const key = getPriorYearBaselineKey(quarter, divisionId);
  const rawOverride = priorYearOverrides[key];
  if (typeof rawOverride === 'number' && Number.isFinite(rawOverride) && rawOverride > 0) {
    return {
      baselineCount: Math.round(rawOverride),
      listCount,
      overrideCount: Math.round(rawOverride),
      source: 'prior_year_tba_target',
    };
  }
  if (listCount > 0) {
    return {
      baselineCount: listCount,
      listCount,
      overrideCount: null,
      source: 'prior_year_list',
    };
  }
  return {
    baselineCount: 0,
    listCount: 0,
    overrideCount: null,
    source: 'none',
  };
}

export interface RatingScaleRow {
  range: string;
  category: RatingCategory;
  description: string;
}

export const RATING_SCALE: RatingScaleRow[] = [
  {
    range: '81 - 90',
    category: 'Baik (Good)',
    description: 'Mencapai target dengan kualitas tinggi',
  },
  {
    range: '71 - 80',
    category: 'Cukup (Fair)',
    description: 'Mencapai sebagian besar target',
  },
  {
    range: '61 - 70',
    category: 'Kurang (Need Improvement)',
    description: 'Di bawah target',
  },
  {
    range: '<= 60',
    category: 'Tidak Memuaskan (Poor)',
    description: 'Jauh di bawah standar',
  },
];

export function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Maps a numeric KPI score (0-90/100) to the exact Excel rating category.
 */
export function getRatingCategory(score: number): RatingCategory {
  if (score >= 81) return 'Baik (Good)';
  if (score >= 71) return 'Cukup (Fair)';
  if (score >= 61) return 'Kurang (Need Improvement)';
  return 'Tidak Memuaskan (Poor)';
}

export function getRatingDescription(category: RatingCategory): string {
  const found = RATING_SCALE.find((row) => row.category === category);
  return found ? found.description : '';
}

/**
 * Computes an objective score (0 - 90 scale matching the Excel rubric)
 * directly from measurable actual vs target achievement.
 * - Meeting 100% of target yields 85 (solidly inside 81-90 "Baik").
 * - Exceeding target by >= 5% yields the 90 cap.
 * - Partial achievement scales smoothly across 71-80 ("Cukup"), 61-70 ("Kurang"), and <=60 ("Tidak Memuaskan").
 */
export function calculateObjectiveScoreFromRatio(
  actual: number,
  target: number,
  direction: ScoringDirection = 'higher_is_better'
): number {
  if (!Number.isFinite(actual) || !Number.isFinite(target) || target <= 0) {
    return 0;
  }
  if (actual < 0) return 0;

  let ratio: number;
  if (direction === 'lower_is_better') {
    if (actual === 0) {
      ratio = 1.05;
    } else {
      ratio = target / actual;
    }
  } else {
    ratio = actual / target;
  }

  let score: number;
  if (ratio >= 1.05) {
    score = 90;
  } else if (ratio >= 1.0) {
    score = 85 + ((ratio - 1.0) / 0.05) * 5;
  } else if (ratio >= 0.95) {
    score = 80 + ((ratio - 0.95) / 0.05) * 5;
  } else if (ratio >= 0.85) {
    score = 71 + ((ratio - 0.85) / 0.1) * 9;
  } else if (ratio >= 0.75) {
    score = 61 + ((ratio - 0.75) / 0.1) * 10;
  } else {
    score = (ratio / 0.75) * 60;
  }

  return roundTo(Math.max(0, Math.min(90, score)), 1);
}

/**
 * Calculates weighted contribution: Nilai Akhir = (Bobot / 100) * Skor.
 */
export function calculateWeightedScore(weightPercent: number, score: number): number {
  if (!Number.isFinite(weightPercent) || !Number.isFinite(score)) return 0;
  return roundTo((weightPercent / 100) * score, 2);
}

/**
 * Validates that a division's KPI indicators sum exactly to 100%.
 */
export function validateDivisionWeights(indicators: KpiIndicator[]): {
  valid: boolean;
  totalWeight: number;
} {
  const totalWeight = roundTo(
    indicators.reduce((sum, ind) => sum + (Number.isFinite(ind.weight) ? ind.weight : 0), 0),
    2
  );
  return {
    valid: Math.abs(totalWeight - 100) < 0.01 && indicators.length > 0,
    totalWeight,
  };
}

export interface SubIndicatorBreakdownItem {
  name: string;
  weight: number;
  unit: string;
  direction: ScoringDirection;
  targetDescription: string;
  defaultTargetValue: number;
  logCount: number;
  actualValue: number | null;
  targetValue: number;
  objectiveScore: number;
  weightedScore: number;
}

export interface SubIndicatorBreakdownResult {
  items: SubIndicatorBreakdownItem[];
  totalSubWeight: number;
  coveredWeight: number;
  totalWeightedScore: number;
  equivalentObjectiveScore: number;
  completionPercent: number;
}

/**
 * Evaluates each weighted sub-indicator independently using its own unit, target, and direction.
 * Used for composite indicators (such as Placement Support #2 with 7 weighted sub-indicators totaling 40%).
 */
export function evaluateSubIndicatorBreakdown(
  indicator: KpiIndicator,
  indicatorLogs: WorkLogItem[] = []
): SubIndicatorBreakdownResult | null {
  const specs = indicator.subIndicatorSpecs;
  if (!specs || specs.length === 0) return null;

  const totalSubWeight = roundTo(
    specs.reduce((sum, sp) => sum + (Number.isFinite(sp.weight) ? sp.weight : 0), 0),
    2
  );

  let coveredWeight = 0;
  let weightedCompletion = 0;
  let rawWeightedSum = 0;

  const items: SubIndicatorBreakdownItem[] = specs.map((spec) => {
    const logs = indicatorLogs.filter((l) => l.subIndicatorName === spec.name);
    if (logs.length === 0) {
      return {
        name: spec.name,
        weight: spec.weight,
        unit: spec.unit,
        direction: spec.direction,
        targetDescription: spec.targetDescription,
        defaultTargetValue: spec.defaultTargetValue,
        logCount: 0,
        actualValue: null,
        targetValue: spec.defaultTargetValue,
        objectiveScore: 0,
        weightedScore: 0,
      };
    }

    const avgActual = roundTo(
      logs.reduce((acc, log) => acc + log.metricActual, 0) / logs.length,
      2
    );
    const avgTargetRaw =
      logs.reduce(
        (acc, log) =>
          acc + (log.metricTarget > 0 ? log.metricTarget : spec.defaultTargetValue),
        0
      ) / logs.length;
    const avgTarget = avgTargetRaw > 0 ? roundTo(avgTargetRaw, 2) : spec.defaultTargetValue;
    const objectiveScore = calculateObjectiveScoreFromRatio(
      avgActual,
      avgTarget,
      spec.direction
    );
    const weightedScore = calculateWeightedScore(spec.weight, objectiveScore);

    coveredWeight += spec.weight;
    rawWeightedSum += weightedScore;
    if (totalSubWeight > 0) {
      weightedCompletion +=
        (spec.weight / totalSubWeight) * Math.min(110, (objectiveScore / 85) * 100);
    }

    return {
      name: spec.name,
      weight: spec.weight,
      unit: spec.unit,
      direction: spec.direction,
      targetDescription: spec.targetDescription,
      defaultTargetValue: spec.defaultTargetValue,
      logCount: logs.length,
      actualValue: avgActual,
      targetValue: avgTarget,
      objectiveScore,
      weightedScore,
    };
  });

  const safeSubWeight = totalSubWeight > 0 ? totalSubWeight : indicator.weight || 1;
  const totalWeightedScore = roundTo(
    (rawWeightedSum / safeSubWeight) * indicator.weight,
    2
  );
  const equivalentObjectiveScore =
    indicator.weight > 0
      ? roundTo(Math.max(0, Math.min(90, (totalWeightedScore / indicator.weight) * 100)), 1)
      : 0;

  return {
    items,
    totalSubWeight,
    coveredWeight: roundTo(coveredWeight, 2),
    totalWeightedScore,
    equivalentObjectiveScore,
    completionPercent: roundTo(weightedCompletion, 1),
  };
}

export interface PlacementDealBreakdownItem {
  key: 'brokerage' | 'placement_hit' | 'renewal_hit' | 'capacity';
  name: string;
  weight: number;
  targetValue: number;
  actualValue: number | null;
  unit: '%';
  formulaSummary: string;
  numeratorLabel: string;
  objectiveScore: number;
  weightedScore: number;
}

export interface CurrencySubtotal {
  currency: PlacementCurrency;
  target: number;
  actual: number;
  count: number;
}

export interface PlacementDealBreakdownResult {
  items: PlacementDealBreakdownItem[];
  totalAccounts: number;
  boundAccounts: number;
  inProgressAccounts: number;
  lostAccounts: number;
  newAccounts: number;
  renewalAccounts: number;
  renewalBoundAccounts: number;
  teamRenewalBoundAccounts: number;
  priorYearRenewalBaseline: number;
  priorYearRenewalListCount: number;
  priorYearRenewalGap: number;
  renewalBaselineSource:
    | 'prior_year_tba_target'
    | 'prior_year_list'
    | 'current_pipeline_fallback'
    | 'none';
  totalTargetBrokerage: number;
  totalActualBrokerage: number;
  // Model A: nominal target tahunan (IDR) & akumulasi income YTD (IDR). 0 bila
  // target tahunan belum di-set (brokerage memakai perilaku lama per-deal).
  brokerageAnnualTarget: number;
  brokerageCumulativeActualIdr: number;
  primaryCurrency: PlacementCurrency;
  hasMixedCurrencies: boolean;
  currencyBreakdown: CurrencySubtotal[];
  totalRequestedCapacity: number;
  totalPlacedCapacity: number;
  totalSubWeight: number;
  coveredWeight: number;
  totalWeightedScore: number;
  equivalentObjectiveScore: number;
  completionPercent: number;
}

export function formatCurrencyAmount(
  amount: number,
  currency: PlacementCurrency = 'IDR',
  compact = false
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === 'IDR') {
    if (compact) {
      if (Math.abs(safe) >= 1_000_000_000) {
        return `Rp ${roundTo(safe / 1_000_000_000, 2)} M`;
      }
      if (Math.abs(safe) >= 1_000_000) {
        return `Rp ${roundTo(safe / 1_000_000, 1)} Jt`;
      }
    }
    return `Rp ${Math.round(safe).toLocaleString('id-ID')}`;
  }

  if (compact) {
    if (Math.abs(safe) >= 1_000_000) {
      return `${currency} ${roundTo(safe / 1_000_000, 2)}M`;
    }
    if (Math.abs(safe) >= 1_000) {
      return `${currency} ${roundTo(safe / 1_000, 1)}K`;
    }
  }
  return `${currency} ${Math.round(safe).toLocaleString('en-US')}`;
}

export function formatRupiah(amount: number, compact = false): string {
  return formatCurrencyAmount(amount, 'IDR', compact);
}

/**
 * Model A — akumulasi Brokerage Income (YTD) dalam ekuivalen IDR: menjumlahkan
 * `actualBrokerageIncome` seluruh deal divisi untuk satu tahun, dari Q1 s/d kuartal
 * yang diminta (inklusif), dikonversi ke IDR memakai kurs acuan. Dipakai server (skor)
 * maupun UI (kartu realisasi) agar hasilnya selalu konsisten.
 */
export function computeCumulativeBrokerageIdr(
  deals: PlacementDealItem[],
  divisionId: string,
  indicatorId: string,
  year: number,
  uptoQuarter: Quarter
): number {
  const uptoIdx = QUARTERS.indexOf(uptoQuarter);
  return deals.reduce((sum, deal) => {
    if (
      deal.divisionId !== divisionId ||
      deal.indicatorId !== indicatorId ||
      deal.year !== year ||
      QUARTERS.indexOf(deal.quarter) > uptoIdx
    ) {
      return sum;
    }
    const rate = CURRENCY_IDR_REFERENCE_RATES[deal.currency ?? 'IDR'] ?? 1;
    return sum + Math.max(0, Number(deal.actualBrokerageIncome) || 0) * rate;
  }, 0);
}

/**
 * Evaluates Placement Indikator #2 (Brokerage Income Realization, Placement Hit Ratio,
 * Renewal Hit Ratio vs Prior-Year Baseline, Capacity Fulfillment) from Placement Deal rows.
 */
export function evaluatePlacementDealBreakdown(
  indicator: KpiIndicator,
  deals: PlacementDealItem[] = [],
  options: {
    priorYearRenewalCount?: number;
    priorYearDeals?: PriorYearRenewalItem[];
    priorYearOverrideCount?: number | null;
    teamRenewalBoundCount?: number;
    // Model A (kumulatif/YTD): bila target tahunan di-set (> 0), Brokerage Income
    // Realization dihitung dari akumulasi income (YTD s/d kuartal berjalan) ÷ target
    // tahunan — bukan lagi penjumlahan target per-deal. Nominal dalam ekuivalen IDR.
    brokerageAnnualTarget?: number;
    cumulativeActualBrokerageIdr?: number;
    brokerageCumulativeLabel?: string;
  } = {}
): PlacementDealBreakdownResult {
  const specs = indicator.subIndicatorSpecs ?? [];
  const wBrokerage = specs[0]?.weight ?? 15;
  const tBrokerage = specs[0]?.defaultTargetValue ?? 90;
  const nBrokerage = specs[0]?.name ?? 'Brokerage Income Realization';

  const wPlacementHit = specs[1]?.weight ?? 10;
  const tPlacementHit = specs[1]?.defaultTargetValue ?? 75;
  const nPlacementHit = specs[1]?.name ?? 'Placement Hit Ratio';

  const wRenewalHit = specs[2]?.weight ?? 8;
  const tRenewalHit = specs[2]?.defaultTargetValue ?? 85;
  const nRenewalHit = specs[2]?.name ?? 'Renewal Hit Ratio';

  const wCapacity = specs[3]?.weight ?? 7;
  const tCapacity = specs[3]?.defaultTargetValue ?? 90;
  const nCapacity = specs[3]?.name ?? 'Capacity Fulfillment';

  const totalAccounts = deals.length;
  const boundAccounts = deals.filter((d) => d.status === 'Bound').length;
  const inProgressAccounts = deals.filter((d) => d.status === 'In Progress').length;
  const lostAccounts = deals.filter((d) => d.status === 'Lost').length;
  const newAccounts = deals.filter((d) => d.dealType === 'New').length;
  const renewalDeals = deals.filter((d) => d.dealType === 'Renewal');
  const renewalAccounts = renewalDeals.length;
  const renewalBoundAccounts = renewalDeals.filter((d) => d.status === 'Bound').length;

  // Currency aggregation
  const currencyTotalsMap = new Map<PlacementCurrency, CurrencySubtotal>();
  for (const deal of deals) {
    const cur: PlacementCurrency = deal.currency ?? 'IDR';
    const existingCur = currencyTotalsMap.get(cur) ?? {
      currency: cur,
      target: 0,
      actual: 0,
      count: 0,
    };
    existingCur.target += Math.max(0, Number(deal.targetBrokerageIncome) || 0);
    existingCur.actual += Math.max(0, Number(deal.actualBrokerageIncome) || 0);
    existingCur.count += 1;
    currencyTotalsMap.set(cur, existingCur);
  }
  const currencyBreakdown = Array.from(currencyTotalsMap.values());
  const hasMixedCurrencies = currencyBreakdown.length > 1;
  const primaryCurrency: PlacementCurrency =
    currencyBreakdown.length === 1 ? currencyBreakdown[0].currency : 'IDR';

  const totalTargetBrokerage = hasMixedCurrencies
    ? deals.reduce(
        (s, d) =>
          s +
          Math.max(0, Number(d.targetBrokerageIncome) || 0) * resolvePlacementIdrRate(d),
        0
      )
    : deals.reduce((s, d) => s + Math.max(0, Number(d.targetBrokerageIncome) || 0), 0);

  const totalActualBrokerage = hasMixedCurrencies
    ? deals.reduce(
        (s, d) =>
          s +
          Math.max(0, Number(d.actualBrokerageIncome) || 0) * resolvePlacementIdrRate(d),
        0
      )
    : deals.reduce((s, d) => s + Math.max(0, Number(d.actualBrokerageIncome) || 0), 0);

  const totalRequestedCapacity = deals.reduce(
    (s, d) => s + Math.max(0, Number(d.requestedCapacityPct) || 0),
    0
  );
  const totalPlacedCapacity = deals.reduce(
    (s, d) => s + Math.max(0, Number(d.placedCapacityPct) || 0),
    0
  );

  // Prior-year shared renewal pool baseline resolution
  const priorYearListCount = options.priorYearDeals?.length ?? 0;
  let priorYearRenewalBaseline = 0;
  let renewalBaselineSource: PlacementDealBreakdownResult['renewalBaselineSource'] = 'none';

  if (
    typeof options.priorYearOverrideCount === 'number' &&
    Number.isFinite(options.priorYearOverrideCount) &&
    options.priorYearOverrideCount > 0
  ) {
    priorYearRenewalBaseline = Math.round(options.priorYearOverrideCount);
    renewalBaselineSource = 'prior_year_tba_target';
  } else if (
    typeof options.priorYearRenewalCount === 'number' &&
    Number.isFinite(options.priorYearRenewalCount) &&
    options.priorYearRenewalCount > 0
  ) {
    priorYearRenewalBaseline = Math.round(options.priorYearRenewalCount);
    renewalBaselineSource = 'prior_year_list';
  } else if (priorYearListCount > 0) {
    priorYearRenewalBaseline = priorYearListCount;
    renewalBaselineSource = 'prior_year_list';
  } else if (renewalAccounts > 0) {
    renewalBaselineSource = 'current_pipeline_fallback';
  }

  const teamRenewalBoundAccounts =
    typeof options.teamRenewalBoundCount === 'number' &&
    Number.isFinite(options.teamRenewalBoundCount)
      ? Math.max(renewalBoundAccounts, Math.round(options.teamRenewalBoundCount))
      : renewalBoundAccounts;

  const priorYearRenewalGap =
    priorYearRenewalBaseline > 0
      ? Math.max(0, priorYearRenewalBaseline - teamRenewalBoundAccounts)
      : Math.max(0, renewalAccounts - renewalBoundAccounts);

  // Model A (kumulatif/YTD): target tahunan aktif bila di-set > 0.
  const brokerageAnnualTarget =
    typeof options.brokerageAnnualTarget === 'number' &&
    Number.isFinite(options.brokerageAnnualTarget) &&
    options.brokerageAnnualTarget > 0
      ? options.brokerageAnnualTarget
      : 0;
  const cumulativeActualBrokerageIdr =
    brokerageAnnualTarget > 0
      ? Math.max(0, Number(options.cumulativeActualBrokerageIdr) || 0)
      : 0;

  const brokerageActual =
    brokerageAnnualTarget > 0
      ? roundTo((cumulativeActualBrokerageIdr / brokerageAnnualTarget) * 100, 1)
      : totalTargetBrokerage > 0
        ? roundTo((totalActualBrokerage / totalTargetBrokerage) * 100, 1)
        : null;
  const placementHitActual =
    totalAccounts > 0 ? roundTo((boundAccounts / totalAccounts) * 100, 1) : null;
  const renewalHitActual =
    priorYearRenewalBaseline > 0
      ? roundTo((teamRenewalBoundAccounts / priorYearRenewalBaseline) * 100, 1)
      : renewalAccounts > 0
        ? roundTo((renewalBoundAccounts / renewalAccounts) * 100, 1)
        : null;
  const capacityActual =
    totalRequestedCapacity > 0
      ? roundTo((totalPlacedCapacity / totalRequestedCapacity) * 100, 1)
      : null;

  const ytdSuffix = options.brokerageCumulativeLabel
    ? ` (${options.brokerageCumulativeLabel})`
    : '';
  const brokerageNumeratorLabel =
    brokerageAnnualTarget > 0
      ? `${formatCurrencyAmount(cumulativeActualBrokerageIdr, 'IDR', true)} / ${formatCurrencyAmount(brokerageAnnualTarget, 'IDR', true)}${ytdSuffix}`
      : totalTargetBrokerage <= 0
        ? 'Belum ada target brokerage'
        : hasMixedCurrencies
          ? `Eq. ${formatCurrencyAmount(totalActualBrokerage, 'IDR', true)} / ${formatCurrencyAmount(totalTargetBrokerage, 'IDR', true)}`
          : `${formatCurrencyAmount(totalActualBrokerage, primaryCurrency, true)} / ${formatCurrencyAmount(totalTargetBrokerage, primaryCurrency, true)}`;

  const renewalFormulaSummary =
    priorYearRenewalBaseline > 0
      ? 'Renewal Bound Tim Placement ÷ Keseluruhan Akun Renewal Tahun Lalu (2025)'
      : 'Jumlah Akun Renewal Bound ÷ Total Akun Renewal';

  const renewalNumeratorLabel =
    priorYearRenewalBaseline > 0
      ? `${teamRenewalBoundAccounts} / ${priorYearRenewalBaseline} akun 2025 (${priorYearRenewalGap > 0 ? `sisa ${priorYearRenewalGap}` : 'terpenuhi'})`
      : renewalAccounts > 0
        ? `${renewalBoundAccounts} / ${renewalAccounts} Renewal Bound`
        : 'Belum ada akun Renewal';

  const rawDefs: Array<{
    key: PlacementDealBreakdownItem['key'];
    name: string;
    weight: number;
    targetValue: number;
    actualValue: number | null;
    formulaSummary: string;
    numeratorLabel: string;
  }> = [
    {
      key: 'brokerage',
      name: nBrokerage,
      weight: wBrokerage,
      targetValue: tBrokerage,
      actualValue: brokerageActual,
      formulaSummary:
        brokerageAnnualTarget > 0
          ? 'Akumulasi Brokerage Income (YTD) ÷ Target Brokerage Income Tahunan'
          : hasMixedCurrencies
            ? 'Actual ÷ Target Brokerage Income (dikonversi ekuivalen IDR)'
            : 'Total Actual Brokerage Income ÷ Total Target Brokerage Income',
      numeratorLabel: brokerageNumeratorLabel,
    },
    {
      key: 'placement_hit',
      name: nPlacementHit,
      weight: wPlacementHit,
      targetValue: tPlacementHit,
      actualValue: placementHitActual,
      formulaSummary: 'Jumlah Akun Status Bound ÷ Total Akun Placement',
      numeratorLabel:
        totalAccounts > 0 ? `${boundAccounts} / ${totalAccounts} akun Bound` : 'Belum ada akun',
    },
    {
      key: 'renewal_hit',
      name: nRenewalHit,
      weight: wRenewalHit,
      targetValue: tRenewalHit,
      actualValue: renewalHitActual,
      formulaSummary: renewalFormulaSummary,
      numeratorLabel: renewalNumeratorLabel,
    },
    {
      key: 'capacity',
      name: nCapacity,
      weight: wCapacity,
      targetValue: tCapacity,
      actualValue: capacityActual,
      formulaSummary: 'Total Placed Capacity (%) ÷ Total Requested Capacity (%)',
      numeratorLabel:
        totalRequestedCapacity > 0
          ? `${roundTo(totalPlacedCapacity, 1)}% / ${roundTo(totalRequestedCapacity, 1)}% kapasitas`
          : 'Belum ada kapasitas',
    },
  ];

  const totalSubWeight = roundTo(
    rawDefs.reduce((s, d) => s + d.weight, 0),
    2
  );
  let coveredWeight = 0;
  let rawWeightedSum = 0;
  let weightedCompletion = 0;

  const items: PlacementDealBreakdownItem[] = rawDefs.map((def) => {
    if (def.actualValue === null) {
      return {
        ...def,
        unit: '%',
        objectiveScore: 0,
        weightedScore: 0,
      };
    }
    const objectiveScore = calculateObjectiveScoreFromRatio(
      def.actualValue,
      def.targetValue,
      'higher_is_better'
    );
    const weightedScore = calculateWeightedScore(def.weight, objectiveScore);
    coveredWeight += def.weight;
    rawWeightedSum += weightedScore;
    if (totalSubWeight > 0) {
      weightedCompletion +=
        (def.weight / totalSubWeight) * Math.min(110, (objectiveScore / 85) * 100);
    }
    return {
      ...def,
      unit: '%',
      objectiveScore,
      weightedScore,
    };
  });

  const safeSubWeight = totalSubWeight > 0 ? totalSubWeight : indicator.weight || 1;
  const totalWeightedScore = roundTo(
    (rawWeightedSum / safeSubWeight) * indicator.weight,
    2
  );
  const equivalentObjectiveScore =
    indicator.weight > 0
      ? roundTo(Math.max(0, Math.min(90, (totalWeightedScore / indicator.weight) * 100)), 1)
      : 0;

  return {
    items,
    totalAccounts,
    boundAccounts,
    inProgressAccounts,
    lostAccounts,
    newAccounts,
    renewalAccounts,
    renewalBoundAccounts,
    teamRenewalBoundAccounts,
    priorYearRenewalBaseline,
    priorYearRenewalListCount: priorYearListCount,
    priorYearRenewalGap,
    renewalBaselineSource,
    totalTargetBrokerage,
    totalActualBrokerage,
    brokerageAnnualTarget,
    brokerageCumulativeActualIdr: cumulativeActualBrokerageIdr,
    primaryCurrency,
    hasMixedCurrencies,
    currencyBreakdown,
    totalRequestedCapacity: roundTo(totalRequestedCapacity, 1),
    totalPlacedCapacity: roundTo(totalPlacedCapacity, 1),
    totalSubWeight,
    coveredWeight: roundTo(coveredWeight, 2),
    totalWeightedScore,
    equivalentObjectiveScore,
    completionPercent: roundTo(weightedCompletion, 1),
  };
}

/**
 * Computes an indicator entry's objective score and weighted score from its realization
 * or checklist criteria, optionally incorporating quarterly work log evidence or Placement deals.
 */
export function evaluateIndicatorEntry(
  indicator: KpiIndicator,
  entry: IndicatorEntry,
  indicatorLogs: WorkLogItem[] = [],
  indicatorPlacementDeals: PlacementDealItem[] = [],
  priorYearRenewalCount?: number,
  teamRenewalBoundCount?: number,
  placementOptions: {
    brokerageAnnualTarget?: number;
    cumulativeActualBrokerageIdr?: number;
    brokerageCumulativeLabel?: string;
  } = {}
): IndicatorEntry {
  let actual = entry.actualValue;
  let target = entry.targetValue > 0 ? entry.targetValue : indicator.defaultTargetValue;

  if (indicator.inputMode === 'checklist' && indicator.checklistCriteria?.length) {
    const totalCriteria = indicator.checklistCriteria.length;
    const uniqueChecked = Array.from(
      new Set(
        entry.checkedCriteriaIndices.filter((idx) => idx >= 0 && idx < totalCriteria)
      )
    );
    actual = uniqueChecked.length;
    target = totalCriteria;
    const objectiveScore = calculateObjectiveScoreFromRatio(actual, target, 'higher_is_better');
    return {
      ...entry,
      actualValue: actual,
      targetValue: target,
      checkedCriteriaIndices: uniqueChecked,
      objectiveScore,
      weightedScore: calculateWeightedScore(indicator.weight, objectiveScore),
    };
  }

  // Placement Indicator #2 derives weighted realization directly from Placement deals & shared prior-year renewal baseline
  if (
    indicator.id === 'plc_2' &&
    (indicatorPlacementDeals.length > 0 ||
      (priorYearRenewalCount ?? 0) > 0 ||
      (placementOptions.brokerageAnnualTarget ?? 0) > 0)
  ) {
    const placementBreakdown = evaluatePlacementDealBreakdown(
      indicator,
      indicatorPlacementDeals,
      {
        priorYearRenewalCount,
        teamRenewalBoundCount,
        brokerageAnnualTarget: placementOptions.brokerageAnnualTarget,
        cumulativeActualBrokerageIdr: placementOptions.cumulativeActualBrokerageIdr,
        brokerageCumulativeLabel: placementOptions.brokerageCumulativeLabel,
      }
    );
    return {
      ...entry,
      actualValue: placementBreakdown.completionPercent,
      targetValue: indicator.defaultTargetValue,
      objectiveScore: placementBreakdown.equivalentObjectiveScore,
      weightedScore: placementBreakdown.totalWeightedScore,
    };
  }

  // If indicator uses weighted sub-indicator specs and has quarterly logs, evaluate per sub-indicator
  if (indicator.subIndicatorSpecs?.length && indicatorLogs.length > 0) {
    const breakdown = evaluateSubIndicatorBreakdown(indicator, indicatorLogs);
    if (breakdown) {
      return {
        ...entry,
        actualValue: breakdown.completionPercent,
        targetValue: indicator.defaultTargetValue,
        objectiveScore: breakdown.equivalentObjectiveScore,
        weightedScore: breakdown.totalWeightedScore,
      };
    }
  }

  // If quantitative quarterly logs exist for this indicator, compute weighted average or sum-vs-target
  if (indicatorLogs.length > 0) {
    const isRateUnit = indicator.unit === '%' || indicator.unit.toLowerCase().includes('hari');
    if (isRateUnit) {
      const avgActual =
        indicatorLogs.reduce((acc, log) => acc + log.metricActual, 0) / indicatorLogs.length;
      const avgTarget =
        indicatorLogs.reduce((acc, log) => acc + log.metricTarget, 0) / indicatorLogs.length;
      actual = roundTo(avgActual, 2);
      target = avgTarget > 0 ? roundTo(avgTarget, 2) : target;
    } else {
      const sumActual = indicatorLogs.reduce((acc, log) => acc + log.metricActual, 0);
      actual = roundTo(sumActual, 2);
    }
  }

  const objectiveScore = calculateObjectiveScoreFromRatio(
    actual,
    target,
    indicator.direction
  );

  return {
    ...entry,
    actualValue: actual,
    targetValue: target,
    objectiveScore,
    weightedScore: calculateWeightedScore(indicator.weight, objectiveScore),
  };
}

/**
 * Rebuilds and recalculates an entire quarterly assessment against its division template
 * and optional quarterly work logs, Placement pipeline deals, or prior-year renewal baseline.
 */
export function recalculateAssessment(
  division: DivisionTemplate,
  assessment: QuarterlyAssessment,
  workLogs: WorkLogItem[] = [],
  placementDeals: PlacementDealItem[] = [],
  priorYearRenewals: PriorYearRenewalItem[] = [],
  priorYearOverrides: Record<string, number> = {},
  teamRenewalBoundCountOverride?: number
): QuarterlyAssessment {
  const entryMap = new Map(assessment.indicatorEntries.map((e) => [e.indicatorId, e]));
  const priorYearBaseline = resolvePriorYearRenewalCount(
    assessment.quarter,
    priorYearRenewals,
    priorYearOverrides,
    assessment.divisionId
  ).baselineCount;

  const teamRenewalBoundCount =
    typeof teamRenewalBoundCountOverride === 'number' &&
    Number.isFinite(teamRenewalBoundCountOverride)
      ? Math.max(0, Math.round(teamRenewalBoundCountOverride))
      : division.id === 'div_placement'
        ? placementDeals.filter(
            (deal) =>
              deal.divisionId === assessment.divisionId &&
              deal.quarter === assessment.quarter &&
              deal.year === assessment.year &&
              deal.indicatorId === 'plc_2' &&
              deal.dealType === 'Renewal' &&
              deal.status === 'Bound'
          ).length
        : undefined;

  // Model A — Brokerage Income Realization: target TAHUNAN (per tahun, di-set Atasan),
  // realisasi = akumulasi income YTD (seluruh deal divisi s/d kuartal berjalan, dalam
  // ekuivalen IDR) ÷ target tahunan. Dihitung sekali per assessment (sama untuk seluruh
  // staf Placement pada tahun & kuartal yang sama) agar mencerminkan target perusahaan.
  const brokerageAnnualTarget =
    division.id === 'div_placement'
      ? Math.max(0, Number(division.brokerageAnnualTargets?.[String(assessment.year)]) || 0)
      : 0;
  const currentQuarterIndex = QUARTERS.indexOf(assessment.quarter);
  const cumulativeActualBrokerageIdr =
    brokerageAnnualTarget > 0
      ? computeCumulativeBrokerageIdr(
          placementDeals,
          assessment.divisionId,
          'plc_2',
          assessment.year,
          assessment.quarter
        )
      : 0;
  const brokerageCumulativeLabel =
    currentQuarterIndex <= 0 ? assessment.quarter : `YTD s/d ${assessment.quarter}`;

  const nextEntries: IndicatorEntry[] = division.indicators.map((ind) => {
    const existing = entryMap.get(ind.id) ?? {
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
    };

    const logsForIndicator = workLogs.filter(
      (log) =>
        log.assessmentId === assessment.id &&
        log.indicatorId === ind.id &&
        log.quarter === assessment.quarter &&
        log.year === assessment.year
    );

    const dealsForIndicator =
      ind.id === 'plc_2'
        ? placementDeals.filter(
            (deal) =>
              deal.assessmentId === assessment.id &&
              deal.indicatorId === ind.id &&
              deal.quarter === assessment.quarter &&
              deal.year === assessment.year
          )
        : [];

    return evaluateIndicatorEntry(
      ind,
      existing,
      logsForIndicator,
      dealsForIndicator,
      ind.id === 'plc_2' && priorYearBaseline > 0 ? priorYearBaseline : undefined,
      ind.id === 'plc_2' ? teamRenewalBoundCount : undefined,
      ind.id === 'plc_2'
        ? {
            brokerageAnnualTarget,
            cumulativeActualBrokerageIdr,
            brokerageCumulativeLabel,
          }
        : {}
    );
  });

  const totalScore = roundTo(
    nextEntries.reduce((sum, item) => sum + item.weightedScore, 0),
    2
  );

  return {
    ...assessment,
    indicatorEntries: nextEntries,
    totalScore,
    ratingCategory: getRatingCategory(totalScore),
  };
}

export function computeDivisionSummaries(
  divisions: DivisionTemplate[],
  employees: EmployeeRecord[],
  assessments: QuarterlyAssessment[],
  quarter: Quarter,
  year: number
): DivisionSummary[] {
  return divisions.map((div) => {
    const divEmployees = employees.filter(
      (emp) => emp.divisionId === div.id && emp.status === 'active'
    );
    const empIds = new Set(divEmployees.map((e) => e.id));
    const divAssessments = assessments.filter(
      (a) =>
        a.divisionId === div.id &&
        a.quarter === quarter &&
        a.year === year &&
        empIds.has(a.employeeId)
    );

    const avg =
      divAssessments.length > 0
        ? roundTo(
            divAssessments.reduce((sum, a) => sum + a.totalScore, 0) / divAssessments.length,
            2
          )
        : 0;

    return {
      divisionId: div.id,
      divisionName: div.name,
      divisionCode: div.code,
      employeeCount: divEmployees.length,
      averageScore: avg,
      baikCount: divAssessments.filter((a) => a.ratingCategory === 'Baik (Good)').length,
      cukupCount: divAssessments.filter((a) => a.ratingCategory === 'Cukup (Fair)').length,
      kurangCount: divAssessments.filter(
        (a) => a.ratingCategory === 'Kurang (Need Improvement)'
      ).length,
      poorCount: divAssessments.filter(
        (a) => a.ratingCategory === 'Tidak Memuaskan (Poor)'
      ).length,
    };
  });
}

export function computeQuarterlyTrend(
  assessments: QuarterlyAssessment[],
  year: number,
  divisionIdFilter: string | 'all'
): QuarterTrendPoint[] {
  return QUARTERS.map((q) => {
    const filtered = assessments.filter(
      (a) =>
        a.year === year &&
        a.quarter === q &&
        (divisionIdFilter === 'all' || a.divisionId === divisionIdFilter)
    );
    const avg =
      filtered.length > 0
        ? roundTo(
            filtered.reduce((sum, a) => sum + a.totalScore, 0) / filtered.length,
            2
          )
        : 0;
    return {
      quarter: q,
      averageScore: avg,
      assessedCount: filtered.length,
    };
  });
}

/**
 * Resolves who owns data entry for an indicator:
 * - #1 Attendance -> HR
 * - #2 Core Deliverables / Business Result -> Employee
 * - #3..#7 Company Target, Compliance, Teamwork, Growth, Coordination -> Manager
 */
export function getIndicatorOwnerRole(indicator: KpiIndicator): IndicatorOwnerRole {
  if (indicator.ownerRole) return indicator.ownerRole;
  if (indicator.no === 1) return 'hr';
  if (indicator.no === 2) return 'employee';
  return 'manager';
}

export function getIndicatorOwnerLabel(ownerRole: IndicatorOwnerRole): string {
  switch (ownerRole) {
    case 'hr':
      return 'Diisi oleh HR';
    case 'employee':
      return 'Diisi & Upload oleh Karyawan';
    case 'manager':
      return 'Diisi & Dinilai oleh Atasan';
  }
}

/**
 * Strict role-based editability gate:
 * - Employee can ONLY upload/edit their #2 indicator (and only before approval).
 * - HR is the Master Portal and can edit HR attendance (#1) as well as review/override #3..#7 when needed.
 * - Manager can edit #3..#7 manager indicators and review/approve employee uploads.
 */
export function canPortalEditIndicator(
  portalRole: PortalRole,
  ownerRole: IndicatorOwnerRole,
  assessmentStatus: AssessmentStatus
): boolean {
  if (portalRole === 'director') {
    return false;
  }
  if (portalRole === 'employee') {
    return assessmentStatus !== 'approved' && ownerRole === 'employee';
  }
  if (portalRole === 'hr') {
    return assessmentStatus !== 'approved' || ownerRole === 'hr';
  }
  return ownerRole === 'manager';
}

export type RoleTabId =
  | 'overview'
  | 'tracking'
  | 'employee_view'
  | 'divisions'
  | 'guide'
  | 'hr_attendance'
  | 'users';

export function getAllowedTabsForRole(
  role: PortalRole,
  hasOwnEmployeeProfile = false
): RoleTabId[] {
  switch (role) {
    case 'hr':
      return [
        'hr_attendance',
        'overview',
        'tracking',
        'employee_view',
        'divisions',
        'users',
        'guide',
      ];
    case 'director':
      return ['overview'];
    case 'manager':
      return hasOwnEmployeeProfile
        ? ['overview', 'tracking', 'employee_view', 'guide']
        : ['overview', 'tracking', 'guide'];
    case 'employee':
      return ['overview', 'guide'];
  }
}

export function getDefaultTabForRole(role: PortalRole): RoleTabId {
  return role === 'hr' ? 'hr_attendance' : 'overview';
}

export type AccessScopeSubject = Pick<
  UserAccountPublic,
  'role' | 'assignedDivisionIds' | 'assignedEmployeeId'
>;

export function getVisibleDivisionsForUser(
  divisions: DivisionTemplate[],
  user: AccessScopeSubject,
  employees: EmployeeRecord[] = []
): DivisionTemplate[] {
  if (user.role === 'hr' || user.role === 'director') {
    return divisions;
  }
  if (user.role === 'manager') {
    const allowed = new Set(user.assignedDivisionIds);
    return divisions.filter((d) => allowed.has(d.id));
  }
  const ownEmp = employees.find((e) => e.id === user.assignedEmployeeId);
  if (!ownEmp) return [];
  return divisions.filter((d) => d.id === ownEmp.divisionId);
}

export function getVisibleEmployeesForUser(
  employees: EmployeeRecord[],
  user: AccessScopeSubject
): EmployeeRecord[] {
  if (user.role === 'hr') {
    return employees;
  }
  if (user.role === 'director') {
    return [];
  }
  if (user.role === 'manager') {
    const allowed = new Set(user.assignedDivisionIds);
    return employees.filter((e) => allowed.has(e.divisionId));
  }
  if (!user.assignedEmployeeId) return [];
  return employees.filter((e) => e.id === user.assignedEmployeeId);
}

export function canUserAccessEmployee(
  user: AccessScopeSubject,
  employee: Pick<EmployeeRecord, 'id' | 'divisionId'>
): boolean {
  if (user.role === 'hr') return true;
  if (user.role === 'director') return false;
  if (user.role === 'manager') {
    return user.assignedDivisionIds.includes(employee.divisionId);
  }
  return user.assignedEmployeeId === employee.id;
}

export function canUserMutateWorkLog(
  user: AccessScopeSubject,
  divisionId: string,
  employeeId: string
): boolean {
  if (user.role === 'hr') return true;
  if (user.role === 'director') return false;
  if (user.role === 'manager') {
    return user.assignedDivisionIds.includes(divisionId);
  }
  return user.assignedEmployeeId === employeeId;
}

export function getRoleDisplayLabel(role: PortalRole): string {
  switch (role) {
    case 'hr':
      return 'HR (Master)';
    case 'director':
      return 'Direktur';
    case 'manager':
      return 'Atasan Divisi';
    case 'employee':
      return 'Karyawan';
  }
}

export function getQuarterMonthNames(quarter: Quarter): [string, string, string] {
  switch (quarter) {
    case 'Q1':
      return ['Januari', 'Februari', 'Maret'];
    case 'Q2':
      return ['April', 'Mei', 'Juni'];
    case 'Q3':
      return ['Juli', 'Agustus', 'September'];
    case 'Q4':
      return ['Oktober', 'November', 'Desember'];
  }
}

export function getDefaultWorkingDaysForMonth(monthName: string): number {
  switch (monthName) {
    case 'Januari':
      return 21;
    case 'Februari':
      return 20;
    case 'Maret':
      return 21;
    case 'April':
      return 21;
    case 'Mei':
      return 19;
    case 'Juni':
      return 21;
    case 'Juli':
      return 23;
    case 'Agustus':
      return 20;
    case 'September':
      return 22;
    case 'Oktober':
      return 23;
    case 'November':
      return 21;
    case 'Desember':
      return 22;
    default:
      return 22;
  }
}

export interface MonthlyAttendanceResult {
  totalWorkingDays: number;
  presentDays: number;
  sickDays: number;
  unexcusedSickDays: number;
  annualLeaveDays: number;
  unexcusedAlphaDays: number;
  lateCount: number;
  compliantDays: number;
  attendancePercent: number;
}

/**
 * Calculates objective monthly attendance percentage:
 * - 'fair_excused' (Recommended): Official sick leave (with doctor's note) and annual leave
 *   count as valid/excused days so employees are NOT penalized for unpredictable illness or legal leave.
 *   Unexcused sick leave (sakit tanpa keterangan), unexcused Alpha, and late arrivals reduce the rate.
 * - 'physical_strict': Only physical working days count toward attendance rate.
 */
export function calculateMonthlyAttendanceMetrics(
  item: MonthlyAttendanceItem,
  policyMode: AttendancePolicyMode = 'fair_excused'
): MonthlyAttendanceResult {
  const totalWorkingDays = Math.max(1, Math.round(item.totalWorkingDays || 1));
  const presentDays = Math.max(0, Math.min(totalWorkingDays, Math.round(item.presentDays || 0)));
  const sickDays = Math.max(
    0,
    Math.min(totalWorkingDays - presentDays, Math.round(item.sickDays || 0))
  );
  const unexcusedSickDays = Math.max(
    0,
    Math.min(
      totalWorkingDays - presentDays - sickDays,
      Math.round(item.unexcusedSickDays || 0)
    )
  );
  const annualLeaveDays = Math.max(
    0,
    Math.min(
      totalWorkingDays - presentDays - sickDays - unexcusedSickDays,
      Math.round(item.annualLeaveDays || 0)
    )
  );
  const unexcusedAlphaDays = Math.max(
    0,
    totalWorkingDays - (presentDays + sickDays + unexcusedSickDays + annualLeaveDays)
  );
  const lateCount = Math.max(0, Math.round(item.lateCount || 0));
  const compliantDays = presentDays + sickDays + annualLeaveDays;

  const numerator = policyMode === 'fair_excused' ? compliantDays : presentDays;
  const basePct = (numerator / totalWorkingDays) * 100;
  const latePenalty = lateCount * 0.5;
  const attendancePercent = roundTo(Math.max(0, Math.min(100, basePct - latePenalty)), 1);

  return {
    totalWorkingDays,
    presentDays,
    sickDays,
    unexcusedSickDays,
    annualLeaveDays,
    unexcusedAlphaDays,
    lateCount,
    compliantDays,
    attendancePercent,
  };
}

export interface QuarterlyAttendanceSummary {
  totalWorkingDays: number;
  presentDays: number;
  sickDays: number;
  unexcusedSickDays: number;
  annualLeaveDays: number;
  unexcusedAlphaDays: number;
  lateCount: number;
  compliantDays: number;
  attendancePercent: number;
}

export function calculateQuarterlyAttendanceSummary(
  record: QuarterlyAttendanceRecord
): QuarterlyAttendanceSummary {
  let totalWorkingDays = 0;
  let presentDays = 0;
  let sickDays = 0;
  let unexcusedSickDays = 0;
  let annualLeaveDays = 0;
  let unexcusedAlphaDays = 0;
  let lateCount = 0;
  let compliantDays = 0;

  for (const month of record.months) {
    const m = calculateMonthlyAttendanceMetrics(month, record.policyMode);
    totalWorkingDays += m.totalWorkingDays;
    presentDays += m.presentDays;
    sickDays += m.sickDays;
    unexcusedSickDays += m.unexcusedSickDays;
    annualLeaveDays += m.annualLeaveDays;
    unexcusedAlphaDays += m.unexcusedAlphaDays;
    lateCount += m.lateCount;
    compliantDays += m.compliantDays;
  }

  const safeDiv = Math.max(1, totalWorkingDays);
  const numerator = record.policyMode === 'fair_excused' ? compliantDays : presentDays;
  const basePct = (numerator / safeDiv) * 100;
  const attendancePercent = roundTo(Math.max(0, Math.min(100, basePct - lateCount * 0.5)), 1);

  return {
    totalWorkingDays,
    presentDays,
    sickDays,
    unexcusedSickDays,
    annualLeaveDays,
    unexcusedAlphaDays,
    lateCount,
    compliantDays,
    attendancePercent,
  };
}

export function buildDefaultAttendanceRecord(
  quarter: Quarter,
  currentActualPercent = 100,
  policyMode: AttendancePolicyMode = 'fair_excused'
): QuarterlyAttendanceRecord {
  const monthNames = getQuarterMonthNames(quarter);
  const clampedPct = Math.max(50, Math.min(100, currentActualPercent));
  const months: MonthlyAttendanceItem[] = monthNames.map((name, idx) => {
    const totalDays = getDefaultWorkingDaysForMonth(name);
    // Distribute slight realistic sick/leave while matching overall compliance closely
    const targetCompliant = Math.round((clampedPct / 100) * totalDays);
    const sickDays = idx === 0 && clampedPct < 99 ? 1 : 0;
    const annualLeaveDays = idx === 1 && clampedPct < 98 ? 1 : 0;
    const presentDays = Math.max(
      0,
      Math.min(totalDays, targetCompliant - sickDays - annualLeaveDays)
    );
    return {
      monthName: name,
      totalWorkingDays: totalDays,
      presentDays,
      sickDays,
      unexcusedSickDays: 0,
      annualLeaveDays,
      lateCount: 0,
    };
  });

  return {
    policyMode,
    months,
  };
}

/**
 * Validates optional external document links to allow strictly https:// URLs.
 */
export function sanitizeHttpsUrl(rawUrl: string): { valid: boolean; sanitized: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { valid: true, sanitized: '' };
  if (trimmed.length > 500) return { valid: false, sanitized: '' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { valid: false, sanitized: '' };
    }
    return { valid: true, sanitized: parsed.toString() };
  } catch {
    return { valid: false, sanitized: '' };
  }
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Applies a uniform "Pencapaian Perusahaan" achievement % across all assessments
 * in a given quarter and year, recalculating weighted total scores.
 */
export function applyCompanyAchievementScore(
  assessments: QuarterlyAssessment[],
  divisions: DivisionTemplate[],
  workLogs: WorkLogItem[],
  quarter: Quarter,
  year: number,
  companyActualPct: number,
  placementDeals: PlacementDealItem[] = [],
  priorYearRenewals: PriorYearRenewalItem[] = [],
  priorYearOverrides: Record<string, number> = {}
): QuarterlyAssessment[] {
  const divMap = new Map(divisions.map((d) => [d.id, d]));
  const safeVal = Math.max(0, Math.min(200, roundTo(companyActualPct, 1)));

  return assessments.map((asmt) => {
    if (asmt.quarter !== quarter || asmt.year !== year) return asmt;
    const div = divMap.get(asmt.divisionId);
    if (!div) return asmt;

    const companyIndicator = div.indicators.find((ind) =>
      ind.name.toLowerCase().includes('pencapaian perusahaan')
    );
    if (!companyIndicator) return asmt;

    const updatedEntries = asmt.indicatorEntries.map((entry) =>
      entry.indicatorId === companyIndicator.id
        ? {
            ...entry,
            actualValue: safeVal,
            feedbackAtasan:
              entry.feedbackAtasan ||
              `Sinkronisasi Pencapaian Perusahaan ${quarter} (${safeVal}%).`,
          }
        : entry
    );

    return recalculateAssessment(
      div,
      {
        ...asmt,
        indicatorEntries: updatedEntries,
        updatedAtIso: new Date().toISOString(),
      },
      workLogs,
      placementDeals,
      priorYearRenewals,
      priorYearOverrides
    );
  });
}

