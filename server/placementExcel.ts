import ExcelJS from 'exceljs';
import type {
  EmployeeRecord,
  KpiIndicator,
  PlacementCurrency,
  PlacementDealItem,
  PriorYearRenewalItem,
  Quarter,
} from '../src/types/kpi.ts';
import {
  evaluatePlacementDealBreakdown,
  resolvePriorYearRenewalCount,
} from '../src/utils/kpiEngine.ts';

export const PLACEMENT_EXCEL_HEADERS = [
  'Account / Insured',
  'Cedant',
  'Land of Business',
  'Placement Owner',
  'Type (New/Renewal)',
  'Currency',
  'Target Brokerage Income',
  'Actual Brokerage Income',
  'Requested Capacity (%)',
  'Placed Capacity (%)',
  'Reinsurance Panel',
  'Broker Reinsurance',
  'Status',
  'Reason if Lost / Remarks',
] as const;

function getExcelCurrencyNumFmt(currency: PlacementCurrency | string = 'IDR'): string {
  switch (currency) {
    case 'USD':
      return '"USD" #,##0';
    case 'SGD':
      return '"SGD" #,##0';
    case 'EUR':
      return '"EUR" #,##0';
    default:
      return '"Rp" #,##0';
  }
}

export async function buildPlacementWorkbookBuffer(params: {
  quarter: Quarter;
  year: number;
  scopeLabel: string;
  deals: PlacementDealItem[];
  priorYearRenewals?: PriorYearRenewalItem[];
  priorYearOverrides?: Record<string, number>;
  teamRenewalBoundCount?: number;
  indicator: KpiIndicator;
  employees: EmployeeRecord[];
}): Promise<Buffer> {
  const {
    quarter,
    year,
    scopeLabel,
    deals,
    priorYearRenewals = [],
    priorYearOverrides = {},
    teamRenewalBoundCount,
    indicator,
    employees,
  } = params;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'KPI Pulse · PT Adhilintas Reinsurance Brokers';
  workbook.created = new Date();

  // Sheet 1: 14-Column Placement Evidence Table matching weekly meeting format
  const sheet1 = workbook.addWorksheet('Placement Evidence Log', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  sheet1.columns = [
    { key: 'accountInsured', width: 36 }, // A
    { key: 'cedant', width: 32 }, // B
    { key: 'lineOfBusiness', width: 16 }, // C
    { key: 'placementOwner', width: 24 }, // D
    { key: 'dealType', width: 18 }, // E
    { key: 'currency', width: 11 }, // F
    { key: 'targetBrokerageIncome', width: 23 }, // G
    { key: 'actualBrokerageIncome', width: 23 }, // H
    { key: 'requestedCapacityPct', width: 20 }, // I
    { key: 'placedCapacityPct', width: 18 }, // J
    { key: 'reinsurancePanel', width: 34 }, // K
    { key: 'brokerReinsurance', width: 28 }, // L
    { key: 'status', width: 14 }, // M
    { key: 'remarks', width: 42 }, // N
  ];

  const headerRow = sheet1.addRow([...PLACEMENT_EXCEL_HEADERS]);
  headerRow.height = 30;
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1B365D' },
    };
    cell.font = {
      name: 'Calibri',
      size: 11,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'center',
      wrapText: true,
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF0F2342' } },
      bottom: { style: 'medium', color: { argb: 'FF0F2342' } },
      left: { style: 'thin', color: { argb: 'FF2E4E7E' } },
      right: { style: 'thin', color: { argb: 'FF2E4E7E' } },
    };
  });

  sheet1.autoFilter = 'A1:N1';

  const sortedDeals = [...deals].sort((a, b) => {
    const ownerCmp = a.placementOwner.localeCompare(b.placementOwner);
    if (ownerCmp !== 0) return ownerCmp;
    return a.createdAtIso.localeCompare(b.createdAtIso);
  });

  sortedDeals.forEach((deal, idx) => {
    const cur: PlacementCurrency = deal.currency ?? 'IDR';
    const row = sheet1.addRow([
      deal.accountInsured,
      deal.cedant,
      deal.lineOfBusiness ?? 'PAR',
      deal.placementOwner,
      deal.dealType,
      cur,
      deal.targetBrokerageIncome,
      deal.actualBrokerageIncome,
      deal.requestedCapacityPct,
      deal.placedCapacityPct,
      deal.reinsurancePanel || '-',
      deal.brokerReinsurance || '-',
      deal.status,
      deal.remarks || '-',
    ]);
    row.height = 22;
    const isAlt = idx % 2 === 1;
    const rowFillArgb = isAlt ? 'FFEBF1F8' : 'FFFFFFFF';

    row.eachCell((cell, colNumber) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: rowFillArgb },
      };
      cell.font = {
        name: 'Calibri',
        size: 10,
        color: { argb: 'FF0F172A' },
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD6E0EC' } },
        bottom: { style: 'thin', color: { argb: 'FFD6E0EC' } },
        left: { style: 'thin', color: { argb: 'FFD6E0EC' } },
        right: { style: 'thin', color: { argb: 'FFD6E0EC' } },
      };

      if (colNumber === 7 || colNumber === 8) {
        cell.numFmt = getExcelCurrencyNumFmt(cur);
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNumber === 9 || colNumber === 10) {
        cell.numFmt = '0.0"%"';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (
        colNumber === 3 ||
        colNumber === 5 ||
        colNumber === 6 ||
        colNumber === 13
      ) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        if (colNumber === 3 || colNumber === 6) {
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E293B' } };
        }
        if (colNumber === 13) {
          if (deal.status === 'Bound') {
            cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF15803D' } };
          } else if (deal.status === 'Lost') {
            cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB91C1C' } };
          } else {
            cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB45309' } };
          }
        }
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      }
    });
  });

  // Shared division-wide prior-year baseline for Placement
  const sharedPriorResolved = resolvePriorYearRenewalCount(
    quarter,
    priorYearRenewals,
    priorYearOverrides,
    'div_placement'
  );
  const totalPriorYearBaseline = sharedPriorResolved.baselineCount;
  const effectiveTeamBound =
    typeof teamRenewalBoundCount === 'number' && Number.isFinite(teamRenewalBoundCount)
      ? teamRenewalBoundCount
      : sortedDeals.filter((d) => d.dealType === 'Renewal' && d.status === 'Bound').length;

  // Totals Footer Row
  const breakdownAll = evaluatePlacementDealBreakdown(indicator, sortedDeals, {
    priorYearRenewalCount: totalPriorYearBaseline > 0 ? totalPriorYearBaseline : undefined,
    teamRenewalBoundCount: effectiveTeamBound,
  });
  const totalRow = sheet1.addRow([
    `TOTAL (${breakdownAll.totalAccounts} Accounts · ${quarter} ${year})`,
    scopeLabel,
    '',
    '',
    `${breakdownAll.newAccounts} New / ${breakdownAll.renewalAccounts} Renewal`,
    breakdownAll.hasMixedCurrencies ? 'Eq. IDR' : breakdownAll.primaryCurrency,
    breakdownAll.totalTargetBrokerage,
    breakdownAll.totalActualBrokerage,
    breakdownAll.totalRequestedCapacity,
    breakdownAll.totalPlacedCapacity,
    '',
    '',
    `${breakdownAll.boundAccounts} Bound`,
    `In Progress: ${breakdownAll.inProgressAccounts} | Lost: ${breakdownAll.lostAccounts}`,
  ]);
  totalRow.height = 24;
  totalRow.eachCell((cell, colNumber) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFD9E2EC' },
    };
    cell.font = {
      name: 'Calibri',
      size: 10,
      bold: true,
      color: { argb: 'FF0F172A' },
    };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF1B365D' } },
      bottom: { style: 'medium', color: { argb: 'FF1B365D' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
    if (colNumber === 7 || colNumber === 8) {
      cell.numFmt = getExcelCurrencyNumFmt(
        breakdownAll.hasMixedCurrencies ? 'IDR' : breakdownAll.primaryCurrency
      );
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else if (colNumber === 9 || colNumber === 10) {
      cell.numFmt = '0.0"%"';
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else if (colNumber === 5 || colNumber === 6 || colNumber === 13) {
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    } else {
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    }
  });

  // Sheet 2: Ringkasan KPI Placement (40%) per Owner & Formulas for Weekly Review
  const sheet2 = workbook.addWorksheet('Placement KPI Summary (40%)');
  sheet2.columns = [
    { key: 'owner', width: 28 },
    { key: 'accounts', width: 13 },
    { key: 'priorYearRen', width: 19 },
    { key: 'currRenBound', width: 19 },
    { key: 'targetBrok', width: 23 },
    { key: 'actualBrok', width: 23 },
    { key: 'brokPct', width: 21 },
    { key: 'plcHitPct', width: 19 },
    { key: 'renHitPct', width: 19 },
    { key: 'capPct', width: 21 },
    { key: 'weightedScore', width: 22 },
  ];

  const titleRow = sheet2.addRow([
    `INDICATOR #2 KPI SUMMARY — PLACEMENT DIVISION (${quarter} ${year}) — ${scopeLabel}`,
  ]);
  titleRow.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF1B365D' } };
  titleRow.height = 26;
  sheet2.mergeCells('A1:K1');

  const subtitleRow = sheet2.addRow([
    `Indicator #2 weight breakdown (40%): Brokerage Income (15%) + Placement Hit (10%) + Renewal Hit vs Prior Year ${year - 1} (8%) + Capacity Fulfillment (7%)`,
  ]);
  subtitleRow.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
  subtitleRow.height = 20;
  sheet2.mergeCells('A2:K2');
  sheet2.addRow([]);

  const s2Header = sheet2.addRow([
    'Placement Owner',
    'Total Accounts',
    `Renewal ${year - 1} (Baseline)`,
    `Renewal Bound (${year})`,
    'Target Brokerage (Eq. IDR)',
    'Actual Brokerage (Eq. IDR)',
    'Brokerage Realization (15%)',
    'Placement Hit Ratio (10%)',
    'Renewal Hit Ratio (8%)',
    'Capacity Fulfillment (7%)',
    'Final Score #2 (Max 36.00)',
  ]);
  s2Header.height = 30;
  s2Header.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B365D' } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });

  // Group deals per employee/owner
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const groupedIds = Array.from(new Set(sortedDeals.map((d) => d.employeeId)));

  groupedIds.forEach((empId, idx) => {
    const ownerDeals = sortedDeals.filter((d) => d.employeeId === empId);
    const ownerName = empMap.get(empId)?.name ?? ownerDeals[0]?.placementOwner ?? empId;
    const ownerBreakdown = evaluatePlacementDealBreakdown(indicator, ownerDeals, {
      priorYearRenewalCount: totalPriorYearBaseline > 0 ? totalPriorYearBaseline : undefined,
      teamRenewalBoundCount: effectiveTeamBound,
    });
    const row = sheet2.addRow([
      ownerName,
      ownerBreakdown.totalAccounts,
      totalPriorYearBaseline,
      ownerBreakdown.renewalBoundAccounts,
      ownerBreakdown.totalTargetBrokerage,
      ownerBreakdown.totalActualBrokerage,
      ownerBreakdown.items[0]?.actualValue ?? 0,
      ownerBreakdown.items[1]?.actualValue ?? 0,
      ownerBreakdown.items[2]?.actualValue ?? 0,
      ownerBreakdown.items[3]?.actualValue ?? 0,
      ownerBreakdown.totalWeightedScore,
    ]);
    row.height = 22;
    row.eachCell((cell, colNumber) => {
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEBF1F8' } };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD6E0EC' } },
        bottom: { style: 'thin', color: { argb: 'FFD6E0EC' } },
        left: { style: 'thin', color: { argb: 'FFD6E0EC' } },
        right: { style: 'thin', color: { argb: 'FFD6E0EC' } },
      };
      if (colNumber === 5 || colNumber === 6) {
        cell.numFmt = '"Rp" #,##0';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNumber >= 7 && colNumber <= 10) {
        cell.numFmt = '0.0"%"';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNumber === 11) {
        cell.numFmt = '0.00';
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1D4ED8' } };
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNumber >= 2 && colNumber <= 4) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });
  });

  sheet2.addRow([]);
  const guideHeader = sheet2.addRow(['Automatic Calculation Formulas for Indicator #2 (Weight 40%)']);
  guideHeader.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1B365D' } };
  const formulas = [
    ['1. Brokerage Income Realization (15%)', '= Total Actual Brokerage Income / Total Target Brokerage Income × 100% (Target ≥ 90%)'],
    ['2. Placement Hit Ratio (10%)', '= Number of Bound Accounts / Total Placement Accounts × 100% (Target ≥ 75%)'],
    ['3. Renewal Hit Ratio (8%)', `= Number of Renewal Bound Accounts (${year}) / Prior-Year Renewal Account Baseline (${year - 1}) × 100% (Target ≥ 85%)`],
    ['4. Capacity Fulfillment (7%)', '= Total Placed Capacity (%) / Total Requested Capacity (%) × 100% (Target ≥ 90%)'],
  ];
  formulas.forEach(([label, desc]) => {
    const r = sheet2.addRow([label, desc]);
    r.getCell(1).font = { name: 'Calibri', size: 10, bold: true };
    r.getCell(2).font = { name: 'Calibri', size: 10, color: { argb: 'FF334155' } };
  });

  // Sheet 3: Shared Prior-Year Renewal Pool Reference (2025 TBA)
  const sheet3 = workbook.addWorksheet(`Renewal Reference ${year - 1} (TBA)`, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet3.columns = [
    { key: 'accountInsured', width: 36 },
    { key: 'cedant', width: 30 },
    { key: 'lineOfBusiness', width: 16 },
    { key: 'placementOwner', width: 22 },
    { key: 'currency', width: 11 },
    { key: 'priorYearBrokerageIncome', width: 24 },
    { key: 'reinsurancePanel', width: 32 },
    { key: 'brokerReinsurance', width: 26 },
    { key: 'claimedBy', width: 26 },
    { key: 'currentYearStatus', width: 24 },
    { key: 'remarks', width: 38 },
  ];

  const s3Header = sheet3.addRow([
    `Account / Insured (${year - 1})`,
    'Cedant',
    'Land of Business',
    `Pool Basis (${year - 1})`,
    'Currency',
    `Brokerage Income (${year - 1})`,
    'Reinsurance Panel',
    'Broker Reinsurance',
    `Claimed By (${year})`,
    `Renewal Progress ${year}`,
    'Notes (TBA / Follow-Up)',
  ]);
  s3Header.height = 30;
  s3Header.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B365D' } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
  sheet3.autoFilter = 'A1:K1';

  priorYearRenewals.forEach((item, idx) => {
    const matchedDeal = sortedDeals.find(
      (d) =>
        d.dealType === 'Renewal' &&
        (d.priorYearRefId === item.id ||
          d.accountInsured.trim().toLowerCase() === item.accountInsured.trim().toLowerCase())
    );
    const claimedHolder =
      item.claimedByName || matchedDeal?.placementOwner || 'Available (Not Yet Claimed)';
    const effectiveStatus = item.claimedDealStatus ?? matchedDeal?.status ?? null;
    const progressLabel = effectiveStatus
      ? effectiveStatus === 'Bound'
        ? `Already Bound (${year})`
        : effectiveStatus === 'In Progress'
          ? `In Progress (${year})`
          : `Lost (${year})`
      : 'Available to Claim';

    const row = sheet3.addRow([
      item.accountInsured,
      item.cedant,
      item.lineOfBusiness,
      item.placementOwner,
      item.currency,
      item.priorYearBrokerageIncome,
      item.reinsurancePanel || '-',
      item.brokerReinsurance || '-',
      claimedHolder,
      progressLabel,
      item.remarks || (item.isTbaPlaceholder ? 'TBA data — can be updated' : '-'),
    ]);
    row.height = 22;
    row.eachCell((cell, colNumber) => {
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEBF1F8' } };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD6E0EC' } },
        bottom: { style: 'thin', color: { argb: 'FFD6E0EC' } },
        left: { style: 'thin', color: { argb: 'FFD6E0EC' } },
        right: { style: 'thin', color: { argb: 'FFD6E0EC' } },
      };
      if (colNumber === 6) {
        cell.numFmt = getExcelCurrencyNumFmt(item.currency);
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNumber === 3 || colNumber === 5 || colNumber === 10) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      }
    });
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
