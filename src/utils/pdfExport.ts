import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  DivisionSummary,
  DivisionTemplate,
  EmployeeRecord,
  PlacementDealItem,
  PriorYearRenewalItem,
  Quarter,
  QuarterlyAssessment,
  WorkLogItem,
} from '../types/kpi';
import {
  formatCurrencyAmount,
  getPriorYearBaselineKey,
  getRatingDescription,
  RATING_SCALE,
  resolvePriorYearRenewalCount,
} from './kpiEngine';

export function exportEmployeeKpiPdf(params: {
  employee: EmployeeRecord;
  division: DivisionTemplate;
  assessment: QuarterlyAssessment;
  workLogs: WorkLogItem[];
  placementDeals?: PlacementDealItem[];
  priorYearRenewals?: PriorYearRenewalItem[];
  priorYearRenewalOverrides?: Record<string, number>;
  teamRenewalBoundCount?: number;
}): string {
  const {
    employee,
    division,
    assessment,
    workLogs,
    placementDeals = [],
    priorYearRenewals = [],
    priorYearRenewalOverrides = {},
    teamRenewalBoundCount,
  } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 297, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('KEY PERFORMANCE INDICATOR (KPI) - OBJECTIVE ASSESSMENT REPORT', 14, 10.5);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Period: ${assessment.quarter} ${assessment.year}  |  Status: ${assessment.status.toUpperCase()}  |  Printed: ${new Date().toLocaleDateString('en-GB')}`,
    14,
    17
  );

  // Employee Identity Block matching Excel layout
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('Name', 14, 31);
  doc.text('Position', 14, 37);
  doc.text('Division', 14, 43);

  doc.setFont('helvetica', 'normal');
  doc.text(`: ${employee.name}`, 38, 31);
  doc.text(`: ${employee.roleTitle}`, 38, 37);
  doc.text(`: ${division.name}`, 38, 43);

  // Summary Score Box on Right
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(212, 26, 71, 20, 2, 2, 'FD');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('TOTAL FINAL SCORE', 217, 32);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(29, 78, 216);
  doc.text(`${assessment.totalScore.toFixed(2)}`, 217, 40.5);
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(assessment.ratingCategory, 240, 40.5);

  const entryMap = new Map(assessment.indicatorEntries.map((e) => [e.indicatorId, e]));
  const rows = division.indicators.map((ind) => {
    const entry = entryMap.get(ind.id);
    const actualText = entry
      ? ind.inputMode === 'checklist'
        ? `${entry.actualValue}/${entry.targetValue} criteria`
        : `${entry.actualValue} ${ind.unit}`
      : '-';
    return [
      String(ind.no),
      ind.name,
      `${ind.weight}%`,
      ind.targetDescription,
      actualText,
      entry ? entry.objectiveScore.toFixed(1) : '0.0',
      entry ? entry.weightedScore.toFixed(2) : '0.00',
      entry?.feedbackAtasan || '-',
    ];
  });

  autoTable(doc, {
    startY: 50,
    head: [
      [
        'No',
        'Performance Indicator',
        'Weight',
        'Target / Assessment Criteria',
        'Actual',
        'Score',
        'Final Score (Weight x Score)',
        'Manager Feedback',
      ],
    ],
    body: rows,
    foot: [
      [
        '',
        'TOTAL WEIGHT & FINAL SCORE',
        '100%',
        getRatingDescription(assessment.ratingCategory),
        '',
        '',
        assessment.totalScore.toFixed(2),
        assessment.ratingCategory,
      ],
    ],
    styles: { fontSize: 8, cellPadding: 2.5, textColor: [15, 23, 42], valign: 'middle' },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 64 },
      2: { cellWidth: 15, halign: 'center' },
      3: { cellWidth: 52 },
      4: { cellWidth: 24, halign: 'right' },
      5: { cellWidth: 16, halign: 'right' },
      6: { cellWidth: 26, halign: 'right' },
      7: { cellWidth: 62 },
    },
    margin: { left: 14, right: 14 },
  });

  const afterMainY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 135;

  // Rating Scale Reference + Manager Note side-by-side
  autoTable(doc, {
    startY: afterMainY + 6,
    head: [['Score', 'Assessment Category', 'Description']],
    body: RATING_SCALE.map((r) => [r.range, r.category, r.description]),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [71, 85, 105], textColor: [255, 255, 255] },
    margin: { left: 14, right: 145 },
    tableWidth: 130,
  });

  if (assessment.managerNote.trim()) {
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('Manager Evaluation Summary:', 152, afterMainY + 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const lines = doc.splitTextToSize(assessment.managerNote, 130);
    doc.text(lines, 152, afterMainY + 16);
  }

  // Placement 14-column pipeline deals if present
  const empDeals = placementDeals.filter((d) => d.assessmentId === assessment.id);
  if (empDeals.length > 0) {
    const quarterPriorRenewals = priorYearRenewals.filter(
      (r) => r.quarter === assessment.quarter
    );
    const baselineOverride =
      priorYearRenewalOverrides[
        getPriorYearBaselineKey(assessment.quarter, division.id)
      ];
    const baselineResolved = resolvePriorYearRenewalCount(
      assessment.quarter,
      quarterPriorRenewals,
      priorYearRenewalOverrides,
      division.id
    );
    const priorYearCount = baselineResolved.baselineCount;

    doc.addPage();
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(
      `Placement Evidence Table (${assessment.quarter} ${assessment.year}) - ${employee.name}`,
      14,
      14
    );
    if (priorYearCount > 0) {
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'normal');
      const personalBoundRenewals = empDeals.filter(
        (d) => d.dealType === 'Renewal' && d.status === 'Bound'
      ).length;
      const effectiveTeamBound =
        typeof teamRenewalBoundCount === 'number'
          ? Math.max(personalBoundRenewals, teamRenewalBoundCount)
          : personalBoundRenewals;
      doc.text(
        `Renewal Pool Basis ${assessment.year - 1}: Team ${effectiveTeamBound} Bound / ${priorYearCount} accounts (${employee.name} contribution: ${personalBoundRenewals} Bound · ${
          baselineOverride ? 'TBA Target' : 'Prior-Year Pool'
        })`,
        14,
        20
      );
    }

    autoTable(doc, {
      startY: priorYearCount > 0 ? 24 : 20,
      head: [
        [
          'Account / Insured',
          'Cedant',
          'LoB',
          'Owner',
          'Type',
          'Cur',
          'Target Brok.',
          'Actual Brok.',
          'Req%',
          'Placed%',
          'Reins. Panel',
          'Broker Reins.',
          'Status',
          'Remarks',
        ],
      ],
      body: empDeals.map((d) => {
        const cur = d.currency ?? 'IDR';
        return [
          d.accountInsured,
          d.cedant,
          d.lineOfBusiness ?? 'PAR',
          d.placementOwner,
          d.dealType,
          cur,
          formatCurrencyAmount(d.targetBrokerageIncome, cur, true),
          formatCurrencyAmount(d.actualBrokerageIncome, cur, true),
          `${d.requestedCapacityPct.toFixed(0)}%`,
          `${d.placedCapacityPct.toFixed(0)}%`,
          d.reinsurancePanel || '-',
          d.brokerReinsurance || '-',
          d.status,
          d.remarks || '-',
        ];
      }),
      styles: { fontSize: 6.5, cellPadding: 1.6 },
      headStyles: { fillColor: [27, 54, 93], textColor: [255, 255, 255], fontStyle: 'bold' },
      margin: { left: 10, right: 10 },
    });
  }

  // WorkLog Evidence Table if present
  const empLogs = workLogs.filter((l) => l.assessmentId === assessment.id);
  if (empLogs.length > 0) {
    doc.addPage();
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(`Quarterly Activity Evidence & Tracking ${assessment.quarter} ${assessment.year} - ${employee.name}`, 14, 16);

    autoTable(doc, {
      startY: 22,
      head: [['Activity / Deliverable', 'Related Indicator', 'Actual', 'Target', 'Objective Evidence Notes']],
      body: empLogs.map((log) => {
        const ind = division.indicators.find((i) => i.id === log.indicatorId);
        return [
          log.title,
          ind ? `#${ind.no} ${ind.name.slice(0, 50)}` : log.indicatorId,
          `${log.metricActual} ${log.unit}`,
          `${log.metricTarget} ${log.unit}`,
          log.evidenceNote || '-',
        ];
      }),
      styles: { fontSize: 8, cellPadding: 2.5 },
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255] },
      margin: { left: 14, right: 14 },
    });
  }

  const safeName = employee.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const filename = `KPI_${safeName}_${assessment.quarter}_${assessment.year}.pdf`;
  doc.save(filename);
  return filename;
}

export function exportDivisionSummaryPdf(params: {
  quarter: Quarter;
  year: number;
  selectedDivisionName: string;
  divisionSummaries: DivisionSummary[];
  employeeRows: {
    name: string;
    roleTitle: string;
    divisionName: string;
    totalScore: number;
    ratingCategory: string;
    workLogCount: number;
    status: string;
  }[];
}): string {
  const { quarter, year, selectedDivisionName, divisionSummaries, employeeRows } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('EXECUTIVE KPI PERFORMANCE REPORT BY DIVISION', 14, 11);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Division Filter: ${selectedDivisionName}  |  Period: ${quarter} ${year}  |  Date: ${new Date().toLocaleDateString('en-GB')}`,
    14,
    18
  );

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('1. Average Score Summary by Division', 14, 34);

  autoTable(doc, {
    startY: 38,
    head: [['Division', 'Code', 'Employees', 'Average Score', 'Good', 'Fair', 'Needs Improvement', 'Poor']],
    body: divisionSummaries.map((d) => [
      d.divisionName,
      d.divisionCode,
      String(d.employeeCount),
      d.averageScore.toFixed(2),
      String(d.baikCount),
      String(d.cukupCount),
      String(d.kurangCount),
      String(d.poorCount),
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255] },
    margin: { left: 14, right: 14 },
  });

  if (employeeRows.length > 0) {
    const nextY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 100;
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('2. Real-Time Employee Performance List', 14, nextY + 10);

    autoTable(doc, {
      startY: nextY + 14,
      head: [['Employee Name', 'Position', 'Division', 'Activities', 'KPI Score', 'Category', 'Status']],
      body: employeeRows.map((r) => [
        r.name,
        r.roleTitle,
        r.divisionName,
        String(r.workLogCount),
        r.totalScore.toFixed(2),
        r.ratingCategory,
        r.status.toUpperCase(),
      ]),
      styles: { fontSize: 8, cellPadding: 2.2 },
      headStyles: { fillColor: [29, 78, 216], textColor: [255, 255, 255] },
      margin: { left: 14, right: 14 },
    });
  }

  const safeDiv = selectedDivisionName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const filename = `KPI_Summary_${safeDiv}_${quarter}_${year}.pdf`;
  doc.save(filename);
  return filename;
}
