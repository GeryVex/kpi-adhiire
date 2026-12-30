import type {
  DivisionTemplate,
  EmployeeRecord,
  IndicatorEntry,
  PlacementCurrency,
  PlacementDealItem,
  PlacementLineOfBusiness,
  PriorYearRenewalItem,
  Quarter,
  QuarterlyAssessment,
  WorkLogItem,
} from '../types/kpi.ts';
import { QUARTERS, recalculateAssessment } from '../utils/kpiEngine.ts';

export const DEFAULT_YEAR = 2027;

export const SEED_DIVISIONS: DivisionTemplate[] = [
  {
    id: 'div_placement',
    name: 'Placement',
    code: 'PLC',
    description:
      'Reinsurance risk placement, brokerage income achievement, placement & renewal hit ratio, and relationships with ceding companies and reinsurers.',
    indicators: [
      {
        id: 'plc_1',
        no: 1,
        name: 'Attendance rate, punctuality of arrival and departure, and compliance with working hours',
        weight: 20,
        targetDescription: '≥ 95% attendance per month',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 95,
        unit: '%',
        ownerRole: 'hr',
        lockReason: 'Locked: entered by HR based on the monthly attendance system recap.',
      },
      {
        id: 'plc_2',
        no: 2,
        name: 'Business Result: Brokerage Income Realization, Placement Hit Ratio, Renewal Hit Ratio, & Capacity Fulfillment',
        weight: 40,
        targetDescription:
          '4 weighted sub-indicators totaling 40%: Brokerage Income ≥ 90% (15%), Placement Hit Ratio ≥ 75% (10%), Renewal Hit Ratio ≥ 85% (8%), Capacity Fulfillment ≥ 90% (7%).',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 100,
        unit: '%',
        ownerRole: 'employee',
        subIndicators: [
          'Brokerage Income Realization',
          'Placement Hit Ratio',
          'Renewal Hit Ratio',
          'Capacity Fulfillment',
        ],
        subIndicatorSpecs: [
          {
            name: 'Brokerage Income Realization',
            weight: 15,
            targetDescription:
              'Total Actual Brokerage Income ÷ Total Target Brokerage Income ≥ 90%',
            direction: 'higher_is_better',
            defaultTargetValue: 90,
            unit: '%',
          },
          {
            name: 'Placement Hit Ratio',
            weight: 10,
            targetDescription:
              'Number of Bound accounts ÷ Total placement accounts in the quarter ≥ 75%',
            direction: 'higher_is_better',
            defaultTargetValue: 75,
            unit: '%',
          },
          {
            name: 'Renewal Hit Ratio',
            weight: 8,
            targetDescription:
              'Current-year Renewal Bound accounts ÷ Prior-Year Renewal Account List (2025) ≥ 85%',
            direction: 'higher_is_better',
            defaultTargetValue: 85,
            unit: '%',
          },
          {
            name: 'Capacity Fulfillment',
            weight: 7,
            targetDescription:
              'Total Placed Capacity (%) ÷ Total Requested Capacity (%) ≥ 90%',
            direction: 'higher_is_better',
            defaultTargetValue: 90,
            unit: '%',
          },
        ],
        objectiveGuidance:
          'Employees enter each account into the 14-column Placement evidence table; the Renewal Hit Ratio is automatically compared against the Prior-Year Renewal (2025) baseline and all data is ready to export to Excel.',
      },
      {
        id: 'plc_3',
        no: 3,
        name: 'Company Achievement',
        weight: 10,
        targetDescription: '≥ 90% of company output target achieved',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 90,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Locked: entered by the Manager per the quarterly company target realization.',
      },
      {
        id: 'plc_4',
        no: 4,
        name: 'Performing work in line with company procedures and professional ethics, including accuracy and completeness of placement documents',
        weight: 15,
        targetDescription: '100% complete & within deadline',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 100,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on SOP compliance & placement file completeness.',
        objectiveGuidance:
          'To stay objective: start at 100% and deduct 10% per placement-document delay or SOP violation found.',
      },
      {
        id: 'plc_5',
        no: 5,
        name: 'Ability to collaborate across divisions and communicate effectively - Attitude, teamwork and Responsibility',
        weight: 5,
        targetDescription: 'Manager assessment based on cross-division collaboration evidence',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 4,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager using 4 objective collaboration criteria.',
        objectiveGuidance:
          'Use a checklist of concrete evidence (cross-division response SLA, meeting attendance, zero miscommunication) to avoid subjectivity.',
        checklistCriteria: [
          'Coordination response with Placement Admin & Claim ≤ 1 business day',
          'Actively participates in the weekly placement team review',
          'Zero internal miscommunication escalations during the quarter',
          'Fully documents slip instruction handovers',
        ],
      },
      {
        id: 'plc_6',
        no: 6,
        name: 'Ability to continuously develop competencies and skills in line with job requirements and applicable rules',
        weight: 5,
        targetDescription: 'Manager assessment based on competency-development activities',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on realized training & certification.',
        checklistCriteria: [
          'Attends at least 1 technical reinsurance seminar/training per quarter',
          'Updates knowledge of treaty & facultative regulations/clauses',
          'Shares a learning summary in internal knowledge sharing',
        ],
      },
      {
        id: 'plc_7',
        no: 7,
        name: 'Relationships with ceding companies & reinsurers',
        weight: 5,
        targetDescription: 'Positive feedback from partners',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on partner feedback & visit records.',
        objectiveGuidance:
          'Measured by number of ceding/reinsurer meetings, negotiation accuracy before inception, and zero written complaints.',
        checklistCriteria: [
          'Conducts regular visits/meetings with at least 3 cedants & reinsurers',
          'Obtains confirmed positive feedback with no service complaints',
          'Completes terms & conditions negotiation on time before inception',
        ],
      },
    ],
  },
  {
    id: 'div_placement_admin',
    name: 'Placement Admin',
    code: 'PLC-ADM',
    description:
      'Placement Support: preparing Offering Slips & Closing Slips, entering production data into the system, monitoring & following up on placement document completeness, archiving, document delivery, and SOP compliance.',
    indicators: [
      {
        id: 'pa_1',
        no: 1,
        name: 'Attendance rate, punctuality of arrival and departure, and compliance with working hours',
        weight: 20,
        targetDescription: '≥ 95% attendance per month',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 95,
        unit: '%',
        ownerRole: 'hr',
        lockReason: 'Locked: entered by HR based on the monthly attendance system recap.',
      },
      {
        id: 'pa_2',
        no: 2,
        name: 'Execution & administrative support for Placement Support (Offering Slip, Closing Slip, production entry, document-completeness monitoring, archiving, document delivery, & SOP compliance)',
        weight: 40,
        targetDescription:
          '7 weighted sub-indicators totaling 40%: Offering/Closing Slip ≤ 2 business days, Production Entry ≤ 1 business day, Monitoring ≥ 1x/week, Archiving 100%, Delivery ≤ 1 business day, SOP Compliance 100%.',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 100,
        unit: '%',
        ownerRole: 'employee',
        subIndicators: [
          'Accuracy and speed of Offering Slip preparation',
          'Accuracy and speed of Closing Slip preparation',
          'Accuracy and speed of entering production data into the system',
          'Monitoring and follow-up of placement document completeness (Final Slip, Debit Note, Reinsurance & Insurance Confirmation, Renewal List, and other supporting documents)',
          'Systematic archiving and documentation of placement documents',
          'Accuracy and speed of delivering documents to internal and external parties',
          'Compliance with company SOPs and procedures',
        ],
        subIndicatorSpecs: [
          {
            name: 'Accuracy and speed of Offering Slip preparation',
            weight: 7,
            targetDescription:
              'Completed within a maximum of 2 business days from receipt of instruction and complete documents.',
            direction: 'lower_is_better',
            defaultTargetValue: 2,
            unit: 'business days',
          },
          {
            name: 'Accuracy and speed of Closing Slip preparation',
            weight: 7,
            targetDescription:
              'Completed within a maximum of 2 business days from receipt of final placement confirmation',
            direction: 'lower_is_better',
            defaultTargetValue: 2,
            unit: 'business days',
          },
          {
            name: 'Accuracy and speed of entering production data into the system',
            weight: 8,
            targetDescription:
              'Production data entered within a maximum of 1 business day after complete documents/information are received.',
            direction: 'lower_is_better',
            defaultTargetValue: 1,
            unit: 'business days',
          },
          {
            name: 'Monitoring and follow-up of placement document completeness (Final Slip, Debit Note, Reinsurance & Insurance Confirmation, Renewal List, and other supporting documents)',
            weight: 7,
            targetDescription:
              'Performs regular monitoring and follow-up at least once per week until all placement documents are received and complete.',
            direction: 'higher_is_better',
            defaultTargetValue: 1,
            unit: 'times/week',
          },
          {
            name: 'Systematic archiving and documentation of placement documents',
            weight: 4,
            targetDescription:
              '100% of placement documents archived in a structured way, both softcopy and hardcopy (when needed), and easy to trace.',
            direction: 'higher_is_better',
            defaultTargetValue: 100,
            unit: '%',
          },
          {
            name: 'Accuracy and speed of delivering documents to internal and external parties',
            weight: 4,
            targetDescription:
              'Documents delivered within a maximum of 1 business day after being processed or received, as needed and instructed.',
            direction: 'lower_is_better',
            defaultTargetValue: 1,
            unit: 'business days',
          },
          {
            name: 'Compliance with company SOPs and procedures',
            weight: 3,
            targetDescription:
              '100% of work follows SOPs, approval flows, and company administrative rules.',
            direction: 'higher_is_better',
            defaultTargetValue: 100,
            unit: '%',
          },
        ],
        objectiveGuidance:
          'Each sub-indicator has its own weight & SLA (40% total). Employees select the sub-indicator when uploading work evidence so the weighted score is computed automatically.',
      },
      {
        id: 'pa_3',
        no: 3,
        name: 'Ability to collaborate across divisions and communicate effectively',
        weight: 15,
        targetDescription: 'Peer and manager assessment based on collaboration evidence',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 4,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on cross-division collaboration evidence.',
        objectiveGuidance: 'Objective checklist for coordination with Placement, Accounting, & Finance.',
        checklistCriteria: [
          'Active coordination with the Placement team for underwriting-data completeness',
          'Confirms document status to Accounting & Finance on time',
          'Positive collaboration ratings from cross-division peers',
          'Full compliance with the escalation flow when data deviations occur',
        ],
      },
      {
        id: 'pa_4',
        no: 4,
        name: 'Work output relative to time spent',
        weight: 10,
        targetDescription: '≥ 90% of output target achieved',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 90,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on the ratio of task completion to working time.',
      },
      {
        id: 'pa_5',
        no: 5,
        name: 'Ability to take an active role, complete tasks on time, and contribute to work-process efficiency',
        weight: 15,
        targetDescription: 'Manager assessment; at least 1 improvement proposal per semester',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 4,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on efficiency evidence & closing accuracy.',
        checklistCriteria: [
          'Completes 100% of monthly closing & bordereaux before the deadline',
          'Submits at least 1 proposal to improve a template or workflow',
          'Keeps the production-data entry error rate below 1%',
          'Proactively helps back up administration during renewal peaks',
        ],
      },
    ],
  },
  {
    id: 'div_claim',
    name: 'Claim',
    code: 'CLM',
    description:
      'Handling & verifying reinsurance claims within SLA, claim documentation completeness, and settlement negotiation with reinsurers.',
    indicators: [
      {
        id: 'clm_1',
        no: 1,
        name: 'Attendance rate, punctuality of arrival and departure, and compliance with working hours',
        weight: 20,
        targetDescription: '≥ 95% attendance per month',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 95,
        unit: '%',
        ownerRole: 'hr',
        lockReason: 'Locked: entered by HR based on the official attendance recap.',
      },
      {
        id: 'clm_2',
        no: 2,
        name: 'Speed & SLA of claim-document verification and forwarding advice/cash calls to reinsurers',
        weight: 35,
        targetDescription: '≤ 5 business days from receipt of complete claim documents',
        inputMode: 'metric',
        direction: 'lower_is_better',
        defaultTargetValue: 5,
        unit: 'days',
        ownerRole: 'employee',
        subIndicators: [
          'Claim File & Completeness Verification (≤ 5 business days)',
          'Forwarding Advice / Cash Call to Reinsurer',
        ],
        objectiveGuidance:
          'Employees upload the list of verified claims, received vs forwarded dates, and cash call advice attachments.',
      },
      {
        id: 'clm_3',
        no: 3,
        name: 'Claim file documentation completeness, recovery calculation accuracy, and compliance with technical procedures',
        weight: 15,
        targetDescription: '100% of claim files documented & accurate before submission',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 100,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on technical review of claim files.',
      },
      {
        id: 'clm_4',
        no: 4,
        name: 'Company Achievement',
        weight: 10,
        targetDescription: '≥ 90% of company output target achieved',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 90,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Locked: entered by the Manager per the company target.',
      },
      {
        id: 'clm_5',
        no: 5,
        name: 'Technical coordination & negotiation with ceding companies, adjusters, and reinsurers',
        weight: 10,
        targetDescription: 'Positive feedback from partners & timely dispute resolution',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on partner coordination evidence.',
        checklistCriteria: [
          'Regular claim-status updates sent to the cedant at least every 2 weeks',
          'No escalations for delayed confirmations to the loss adjuster',
          'Positive feedback from the cedant on the clarity of technical claim explanations',
        ],
      },
      {
        id: 'clm_6',
        no: 6,
        name: 'Development of technical claim competencies & contribution to claim-monitoring efficiency',
        weight: 10,
        targetDescription: 'At least 1 technical training per semester & 1 claim-tracking improvement',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on training & monitoring efficiency.',
        checklistCriteria: [
          'Attends at least 1 technical training/certification in claims & loss adjusting',
          'Keeps the open claims bordereaux list updated in real time',
          'Submits at least 1 improvement to the claim-verification checklist format',
        ],
      },
    ],
  },
  {
    id: 'div_finance',
    name: 'Finance',
    code: 'FIN',
    description:
      'Cash flow and treasury management, premium settlement to reinsurers, claim settlement to cedants, and collection of aging premium & brokerage receivables.',
    indicators: [
      {
        id: 'fin_1',
        no: 1,
        name: 'Attendance rate, punctuality of arrival and departure, and compliance with working hours',
        weight: 20,
        targetDescription: '≥ 95% attendance per month',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 95,
        unit: '%',
        ownerRole: 'hr',
        lockReason: 'Locked: entered by HR based on the attendance system recap.',
      },
      {
        id: 'fin_2',
        no: 2,
        name: 'Timeliness & accuracy of premium settlement to reinsurers, claim settlement to cedants, and collection of brokerage commission',
        weight: 35,
        targetDescription: '≥ 98% of settlement transactions accurate & on time per the PPW due date',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 98,
        unit: '%',
        ownerRole: 'employee',
        subIndicators: [
          'Premium Settlement to Reinsurer (PPW Compliance)',
          'Claim Settlement to Ceding Company',
          'Monitoring & Collection of Aging Premium / Brokerage Receivables',
        ],
        objectiveGuidance:
          'Employees upload premium/claim settlement vouchers, proof of on-time PPW transfers, and the weekly receivables aging report.',
      },
      {
        id: 'fin_3',
        no: 3,
        name: 'Accuracy of payment authorization, weekly cash-flow projection, and treasury-control compliance',
        weight: 20,
        targetDescription: '100% of cash-flow projections & payment authorizations per the cash-control SOP',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 100,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager per cash-control & liquidity accuracy.',
      },
      {
        id: 'fin_4',
        no: 4,
        name: 'Company Achievement',
        weight: 10,
        targetDescription: '≥ 90% of company output target achieved',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 90,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Locked: entered by the Manager per the company target.',
      },
      {
        id: 'fin_5',
        no: 5,
        name: 'Compliance with cash/bank audit procedures and contribution to collection & payment process efficiency',
        weight: 10,
        targetDescription: 'Zero major audit findings & at least 1 efficiency initiative per semester',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on audit results & treasury control.',
        checklistCriteria: [
          'Zero major audit findings on voucher documents & payment authorizations',
          'Weekly premium-receivables aging monitoring together with Placement',
          'Proposes at least 1 improvement to the payment-verification or bank-reconciliation flow',
        ],
      },
      {
        id: 'fin_6',
        no: 6,
        name: 'Ability to collaborate across divisions and communicate effectively with cedants, reinsurers, & banks',
        weight: 5,
        targetDescription: 'Positive internal & external feedback',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on partner & cross-division feedback.',
        checklistCriteria: [
          'Responds to transfer/settlement proof confirmations within 1 business day',
          'Smooth coordination with Accounting & Placement Admin on debit/credit notes',
          'No communication complaints from partners or banks',
        ],
      },
    ],
  },
  {
    id: 'div_accounting',
    name: 'Accounting',
    code: 'ACC',
    description:
      'Accuracy of Statement of Account (SOA) reconciliation, production & tax journal entries, financial statement closing, and OJK regulatory reporting.',
    indicators: [
      {
        id: 'acc_1',
        no: 1,
        name: 'Attendance rate, punctuality of arrival and departure, and compliance with working hours',
        weight: 20,
        targetDescription: '≥ 95% attendance per month',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 95,
        unit: '%',
        ownerRole: 'hr',
        lockReason: 'Locked: entered by HR based on the attendance system recap.',
      },
      {
        id: 'acc_2',
        no: 2,
        name: 'Accuracy & timeliness of SOA (Statement of Account) reconciliation, debit/credit note recording, and production journals',
        weight: 35,
        targetDescription: '≥ 98% of SOA reconciliation & journals accurate with no material variance',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 98,
        unit: '%',
        ownerRole: 'employee',
        subIndicators: [
          'Statement of Account (SOA) Reconciliation — Cedant & Reinsurer',
          'Debit/Credit Note Recording & Production Journals',
          'General Ledger & Tax Reconciliation (VAT / Income Tax)',
        ],
        objectiveGuidance:
          'Employees upload SOA reconciliation minutes, the DN/CN recording recap, and the monthly reconciliation working papers.',
      },
      {
        id: 'acc_3',
        no: 3,
        name: 'Timeliness of monthly/quarterly financial statement closing, tax reporting, and OJK reports',
        weight: 20,
        targetDescription: '100% of financial & tax reports issued on schedule',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 100,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager per closing & reporting schedule accuracy.',
      },
      {
        id: 'acc_4',
        no: 4,
        name: 'Company Achievement',
        weight: 10,
        targetDescription: '≥ 90% of company output target achieved',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 90,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Locked: entered by the Manager per the company target.',
      },
      {
        id: 'acc_5',
        no: 5,
        name: 'Compliance with accounting standards (PSAK), external-audit readiness, and bookkeeping-automation efficiency',
        weight: 10,
        targetDescription: 'Zero major audit findings & at least 1 efficiency improvement per semester',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on audit readiness & PSAK compliance.',
        checklistCriteria: [
          'Zero major audit findings on accounting journals & supporting documents',
          'All monthly closing working papers complete before the 10th',
          'Proposes at least 1 improvement to the SOA reconciliation template or automation',
        ],
      },
      {
        id: 'acc_6',
        no: 6,
        name: 'Ability to collaborate across divisions and communicate effectively with auditors, cedants, & reinsurers',
        weight: 5,
        targetDescription: 'Positive internal & external-auditor feedback',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on partner & auditor feedback.',
        checklistCriteria: [
          'Responds to SOA variance confirmations to partners within 2 business days',
          'Smooth coordination with Placement Admin & Finance during DN/CN recording',
          'No communication complaints from external auditors or tax authorities',
        ],
      },
    ],
  },
  {
    id: 'div_hr_compliance',
    name: 'HR & Compliance',
    code: 'HR-CMP',
    description:
      'Effectiveness of HR administration, compliance with OJK regulations and internal policies, reporting accuracy, and development of human resource competencies.',
    indicators: [
      {
        id: 'hr_1',
        no: 1,
        name: 'Attendance rate, punctuality of arrival and departure, and compliance with working hours',
        weight: 20,
        targetDescription: '≥ 95% attendance per month and compliance with company working-hours rules',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 95,
        unit: '%',
        ownerRole: 'hr',
        lockReason: 'Locked: entered via the HR Panel based on the official attendance recap.',
      },
      {
        id: 'hr_2',
        no: 2,
        name: 'Carrying out the HR & Compliance function on time, accurately, and in line with applicable procedures and regulations (HR administration, internal compliance, data accuracy & reporting)',
        weight: 45,
        targetDescription: '≥ 95% of processes on time; ≥ 98% data & documentation accuracy; 100% of regulatory submissions per requirements',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 98,
        unit: '%',
        ownerRole: 'employee',
        subIndicators: [
          'Timeliness of HR Administration & Onboarding Processes',
          'Employee Data Accuracy & Compliance Documentation',
          'Regulatory Submission (OJK / Association)',
        ],
        objectiveGuidance:
          'Employees upload evidence of completed HR processes, document accuracy, and regulatory reporting receipts.',
      },
      {
        id: 'hr_3',
        no: 3,
        name: 'Company Achievement',
        weight: 10,
        targetDescription: '≥ 90% of company output target achieved',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 90,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Locked: entered by the Manager per the company target achievement.',
      },
      {
        id: 'hr_4',
        no: 4,
        name: 'Ability to collaborate across divisions and communicate effectively',
        weight: 5,
        targetDescription: 'Peer and manager assessment',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on the cross-division collaboration checklist.',
        checklistCriteria: [
          'Effective dissemination of HR & Compliance policies to all divisions',
          'Responds to employee & division-head questions within 1 business day',
          'Positive collaboration feedback from at least 3 division heads',
        ],
      },
      {
        id: 'hr_5',
        no: 5,
        name: 'Ability to continuously develop competencies and skills per job requirements and applicable rules',
        weight: 5,
        targetDescription: 'Attends ≥ 90% of mandatory training programs; at least 1 competency-development activity per semester',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on training & certification participation.',
        checklistCriteria: [
          'Attends ≥ 90% of mandatory compliance training & certification programs',
          'Completes at least 1 HR/regulatory workshop per semester',
          'Implements a new evaluation module or SOP from training outcomes',
        ],
      },
      {
        id: 'hr_6',
        no: 6,
        name: 'Ability to take an active role and contribute to work-process efficiency',
        weight: 10,
        targetDescription: 'At least 1 work-process improvement proposal per semester and ≥ 90% of tasks completed within the target time',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on improvement proposals & task timeliness.',
        checklistCriteria: [
          'Completes ≥ 90% of administrative & compliance-audit tasks on time',
          'Submits at least 1 improvement to attendance, onboarding, or records systems',
          'Conducts periodic cross-unit SOP-compliance reviews',
        ],
      },
      {
        id: 'hr_7',
        no: 7,
        name: 'Communication and coordination across parties',
        weight: 5,
        targetDescription: 'Feedback from internal and external parties; communication and coordination carried out on time and effectively',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on internal/external coordination evidence.',
        checklistCriteria: [
          'Regulator/association reporting coordination completed before the deadline',
          'Internal meeting minutes & follow-ups neatly documented',
          'No findings of delayed external correspondence',
        ],
      },
    ],
  },
  {
    id: 'div_general_affairs',
    name: 'General Affairs',
    code: 'GA',
    description:
      'Office operations management, procurement & maintenance of assets/facilities, vendor & work-equipment coordination, and OHS (occupational health & safety) and records support.',
    indicators: [
      {
        id: 'ga_1',
        no: 1,
        name: 'Attendance rate, punctuality of arrival and departure, and compliance with working hours',
        weight: 20,
        targetDescription: '≥ 95% attendance per month',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 95,
        unit: '%',
        ownerRole: 'hr',
        lockReason: 'Locked: entered by HR based on the official attendance recap.',
      },
      {
        id: 'ga_2',
        no: 2,
        name: 'Delivery of office operational services, procurement of work needs, and maintenance of company facilities & assets',
        weight: 35,
        targetDescription: '≥ 95% of service & procurement requests completed within SLA',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 95,
        unit: '%',
        ownerRole: 'employee',
        subIndicators: [
          'Asset Management & Office Facility Maintenance',
          'Equipment Procurement & Vendor Evaluation (SLA)',
          'Operational Support, Business Travel & Records',
        ],
        objectiveGuidance:
          'Employees upload asset/facility maintenance logs, vendor procurement minutes, and the operational-service ticket recap.',
      },
      {
        id: 'ga_3',
        no: 3,
        name: 'Asset administration compliance, completeness of vendor/lease contract documents, and operational budget efficiency',
        weight: 15,
        targetDescription: '100% of assets recorded & vendor contracts neatly documented',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 100,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Locked: evaluated by the Manager based on inventory & GA budget audits.',
      },
      {
        id: 'ga_4',
        no: 4,
        name: 'Company Achievement',
        weight: 10,
        targetDescription: '≥ 90% of company output target achieved',
        inputMode: 'metric',
        direction: 'higher_is_better',
        defaultTargetValue: 90,
        unit: '%',
        ownerRole: 'manager',
        lockReason: 'Locked: entered by the Manager per the company target.',
      },
      {
        id: 'ga_5',
        no: 5,
        name: 'Initiatives to improve office governance, OHS (occupational safety), and operational cost efficiency',
        weight: 10,
        targetDescription: 'At least 1 efficiency / OHS initiative per quarter',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on efficiency & OHS implementation.',
        checklistCriteria: [
          'Carries out at least 1 operational/utility cost-saving initiative',
          'Performs routine checks of building security & OHS equipment',
          'Keeps device-asset documentation & maintenance schedules 100% up to date',
        ],
      },
      {
        id: 'ga_6',
        no: 6,
        name: 'Ability to collaborate across divisions and responsiveness of internal support services',
        weight: 10,
        targetDescription: 'Cross-division internal-service satisfaction ≥ 90%',
        inputMode: 'checklist',
        direction: 'higher_is_better',
        defaultTargetValue: 3,
        unit: 'criteria',
        ownerRole: 'manager',
        lockReason: 'Locked: scored by the Manager based on employee & division feedback.',
        checklistCriteria: [
          'Initial response to urgent facility/logistics requests within 2 working hours',
          'Smooth coordination of meeting-room provision & business travel',
          'Positive feedback from all divisions on office operational support',
        ],
      },
    ],
  },
];

// Placeholder roster used only to bootstrap a brand-new, empty store. Real
// employee names are NOT stored in source code (this repository is public):
// they live solely in the permanent database (Supabase) and are entered/edited
// there via the HR Master "Accounts & Access" panel. On an existing store the
// real names are loaded from the database and these placeholders are ignored.
export const SEED_EMPLOYEES: EmployeeRecord[] = [
  // Placement (4 staff)
  {
    id: 'emp_relic',
    name: 'Placement Staff 1',
    roleTitle: 'Placement Staff',
    divisionId: 'div_placement',
    divisionName: 'Placement',
    status: 'active',
  },
  {
    id: 'emp_hanzholah',
    name: 'Placement Staff 2',
    roleTitle: 'Placement Staff',
    divisionId: 'div_placement',
    divisionName: 'Placement',
    status: 'active',
  },
  {
    id: 'emp_azmi_rizky',
    name: 'Placement Staff 3',
    roleTitle: 'Placement Staff',
    divisionId: 'div_placement',
    divisionName: 'Placement',
    status: 'active',
  },
  {
    id: 'emp_audrey',
    name: 'Placement Staff 4',
    roleTitle: 'Placement Staff',
    divisionId: 'div_placement',
    divisionName: 'Placement',
    status: 'active',
  },
  // Placement Admin (2)
  {
    id: 'emp_theresia',
    name: 'Placement Admin Staff 1',
    roleTitle: 'Admin Placement Staff',
    divisionId: 'div_placement_admin',
    divisionName: 'Placement Admin',
    status: 'active',
  },
  {
    id: 'emp_meisya',
    name: 'Placement Admin Staff 2',
    roleTitle: 'Admin Placement Staff',
    divisionId: 'div_placement_admin',
    divisionName: 'Placement Admin',
    status: 'active',
  },
  // Claim (2 staff)
  {
    id: 'emp_robby',
    name: 'Claim Staff 1',
    roleTitle: 'Claim Staff',
    divisionId: 'div_claim',
    divisionName: 'Claim',
    status: 'active',
  },
  {
    id: 'emp_felicia',
    name: 'Claim Staff 2',
    roleTitle: 'Claim Staff',
    divisionId: 'div_claim',
    divisionName: 'Claim',
    status: 'active',
  },
  // Finance (2 staff)
  {
    id: 'emp_lidya',
    name: 'Finance Staff 1',
    roleTitle: 'Finance & Credit Control Staff',
    divisionId: 'div_finance',
    divisionName: 'Finance',
    status: 'active',
  },
  {
    id: 'emp_andi',
    name: 'Finance Staff 2',
    roleTitle: 'Credit Control Staff',
    divisionId: 'div_finance',
    divisionName: 'Finance',
    status: 'active',
  },
  // Accounting (1 staff)
  {
    id: 'emp_intan',
    name: 'Accounting Staff 1',
    roleTitle: 'Accounting Staff',
    divisionId: 'div_accounting',
    divisionName: 'Accounting',
    status: 'active',
  },
  // HR & Compliance (1)
  {
    id: 'emp_muhammad_azmi',
    name: 'HR & Compliance Staff 1',
    roleTitle: 'Human Resources Staff',
    divisionId: 'div_hr_compliance',
    divisionName: 'HR & Compliance',
    status: 'active',
  },
  // General Affairs (2)
  {
    id: 'emp_aan',
    name: 'General Affairs Staff 1',
    roleTitle: 'General Affairs Staff',
    divisionId: 'div_general_affairs',
    divisionName: 'General Affairs',
    status: 'active',
  },
  {
    id: 'emp_widhia',
    name: 'General Affairs Staff 2',
    roleTitle: 'General Affairs Staff',
    divisionId: 'div_general_affairs',
    divisionName: 'General Affairs',
    status: 'active',
  },
];

// Deterministic performance multiplier per employee & quarter so trends look realistic
const EMPLOYEE_PROFILES: Record<string, { baseRatio: number; trendStep: number; note: string }> = {
  emp_relic: {
    baseRatio: 1.02,
    trendStep: 0.014,
    note: 'Consistently meets the placement hit ratio target and keeps ceding-company documents complete.',
  },
  emp_hanzholah: {
    baseRatio: 0.98,
    trendStep: 0.018,
    note: 'New-prospect progress improves each quarter; placement document completeness is well maintained.',
  },
  emp_azmi_rizky: {
    baseRatio: 0.96,
    trendStep: 0.02,
    note: 'Renewal coordination and placement-capacity follow-up are increasingly solid.',
  },
  emp_audrey: {
    baseRatio: 0.95,
    trendStep: 0.022,
    note: 'Actively supports the facultative placement pipeline and communicates responsively with partners.',
  },
  emp_theresia: {
    baseRatio: 1.03,
    trendStep: 0.01,
    note: 'Offering Slip & Closing Slip preparation averages <= 2 business days with high production-entry accuracy.',
  },
  emp_meisya: {
    baseRatio: 0.96,
    trendStep: 0.02,
    note: 'Production-data & bordereaux entry accuracy improves steadily in Q2-Q4.',
  },
  emp_robby: {
    baseRatio: 0.97,
    trendStep: 0.016,
    note: 'Claim-document verification within SLA with structured case escalation.',
  },
  emp_felicia: {
    baseRatio: 0.94,
    trendStep: 0.022,
    note: 'Speed of initial claim-file verification and communication with cedants improves each quarter.',
  },
  emp_lidya: {
    baseRatio: 0.97,
    trendStep: 0.018,
    note: 'Premium-collection monitoring and settlement-voucher matching run on time.',
  },
  emp_andi: {
    baseRatio: 0.95,
    trendStep: 0.02,
    note: 'Premium-receivables aging follow-up & credit-control coordination with the Placement team are effective.',
  },
  emp_intan: {
    baseRatio: 0.96,
    trendStep: 0.018,
    note: 'SOA reconciliation for cedants/reinsurers and debit/credit note recording are accurate with no material variance.',
  },
  emp_muhammad_azmi: {
    baseRatio: 1.01,
    trendStep: 0.014,
    note: 'HR administration, attendance recaps, compliance documentation, and internal reporting completed on time.',
  },
  emp_aan: {
    baseRatio: 1.0,
    trendStep: 0.015,
    note: 'Office facility maintenance, asset inventory, and operational support are handled responsively.',
  },
  emp_widhia: {
    baseRatio: 0.97,
    trendStep: 0.018,
    note: 'Procurement of operational needs, vendor coordination, and cross-division GA services are carried out well.',
  },
};

export interface SeedPlacementTemplate {
  accountInsured: string;
  cedant: string;
  lineOfBusiness: PlacementLineOfBusiness;
  dealType: 'New' | 'Renewal';
  currency: PlacementCurrency;
  targetBrokerage: number;
  requestedCap: number;
  reinsurancePanel: string;
  brokerReinsurance: string;
}

export const SEED_PLACEMENT_TEMPLATES: SeedPlacementTemplate[] = [
  {
    accountInsured: 'PT Pertamina Hulu Energi - Offshore Package',
    cedant: 'PT Asuransi Tugu Pratama Indonesia Tbk',
    lineOfBusiness: 'PAR',
    dealType: 'Renewal',
    currency: 'IDR',
    targetBrokerage: 280000000,
    requestedCap: 100,
    reinsurancePanel: 'Tugu Re (40%), Marein (35%), IndoRe (25%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT PLN Nusantara Power - Property & Turbine',
    cedant: 'PT Asuransi Jasa Indonesia (Jasindo)',
    lineOfBusiness: 'CAR',
    dealType: 'Renewal',
    currency: 'IDR',
    targetBrokerage: 240000000,
    requestedCap: 100,
    reinsurancePanel: 'IndoRe (45%), NasRe (35%), Reindo (20%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT Krakatau Posco - Steel Mill Breakdown',
    cedant: 'PT Asuransi Astra Buana',
    lineOfBusiness: 'MB',
    dealType: 'New',
    currency: 'IDR',
    targetBrokerage: 185000000,
    requestedCap: 85,
    reinsurancePanel: 'Marein (50%), NasRe (35%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT Pelabuhan Indonesia - Marine Hull Fleet',
    cedant: 'PT Asuransi Sinar Mas',
    lineOfBusiness: 'MHL',
    dealType: 'Renewal',
    currency: 'USD',
    targetBrokerage: 15000,
    requestedCap: 100,
    reinsurancePanel: 'Swiss Re (50%), Hannover Re (30%), IndoRe (20%)',
    brokerReinsurance: 'Adhilintas Re / Co-Broker Singapore',
  },
  {
    accountInsured: 'PT Adaro Energy Indonesia - Heavy Equipment Fleet',
    cedant: 'PT BRI Asuransi Indonesia (BRINS)',
    lineOfBusiness: 'CPM',
    dealType: 'New',
    currency: 'IDR',
    targetBrokerage: 165000000,
    requestedCap: 75,
    reinsurancePanel: 'Tugu Re (40%), Reindo (35%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
];

export const SHARED_PRIOR_YEAR_RENEWAL_POOL: Array<{
  accountInsured: string;
  cedant: string;
  lineOfBusiness: PlacementLineOfBusiness;
  currency: PlacementCurrency;
  priorYearBrokerageIncome: number;
  requestedCap: number;
  reinsurancePanel: string;
  brokerReinsurance: string;
}> = [
  {
    accountInsured: 'PT Pertamina Hulu Energi - Offshore Package',
    cedant: 'PT Asuransi Tugu Pratama Indonesia Tbk',
    lineOfBusiness: 'PAR',
    currency: 'IDR',
    priorYearBrokerageIncome: 280000000,
    requestedCap: 100,
    reinsurancePanel: 'Tugu Re (40%), Marein (35%), IndoRe (25%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT PLN Nusantara Power - Property & Turbine',
    cedant: 'PT Asuransi Jasa Indonesia (Jasindo)',
    lineOfBusiness: 'CAR',
    currency: 'IDR',
    priorYearBrokerageIncome: 240000000,
    requestedCap: 100,
    reinsurancePanel: 'IndoRe (45%), NasRe (35%), Reindo (20%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT Pelabuhan Indonesia - Marine Hull Fleet',
    cedant: 'PT Asuransi Sinar Mas',
    lineOfBusiness: 'MHL',
    currency: 'USD',
    priorYearBrokerageIncome: 15000,
    requestedCap: 100,
    reinsurancePanel: 'Swiss Re (50%), Hannover Re (30%), IndoRe (20%)',
    brokerReinsurance: 'Adhilintas Re / Co-Broker Singapore',
  },
  {
    accountInsured: 'PT Indocement Tunggal Prakarsa - Plant & Cargo',
    cedant: 'PT Asuransi Central Asia (ACA)',
    lineOfBusiness: 'MOP',
    currency: 'IDR',
    priorYearBrokerageIncome: 195000000,
    requestedCap: 100,
    reinsurancePanel: 'Marein (45%), IndoRe (35%), NasRe (20%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT Pupuk Kalimantan Timur - Industrial Special Risk',
    cedant: 'PT Asuransi Jasa Tania Tbk',
    lineOfBusiness: 'TS',
    currency: 'IDR',
    priorYearBrokerageIncome: 215000000,
    requestedCap: 100,
    reinsurancePanel: 'IndoRe (40%), Reindo (40%), NasRe (20%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT Vale Indonesia Tbk - Mining & Processing Plant',
    cedant: 'PT Asuransi MSIG Indonesia',
    lineOfBusiness: 'PAR',
    currency: 'USD',
    priorYearBrokerageIncome: 14500,
    requestedCap: 100,
    reinsurancePanel: 'SCOR (45%), Swiss Re (35%), IndoRe (20%)',
    brokerReinsurance: 'Adhilintas Re / Co-Broker',
  },
];

const SEED_NEW_BUSINESS_TEMPLATES: SeedPlacementTemplate[] = [
  {
    accountInsured: 'PT Krakatau Posco - Steel Mill Breakdown',
    cedant: 'PT Asuransi Astra Buana',
    lineOfBusiness: 'MB',
    dealType: 'New',
    currency: 'IDR',
    targetBrokerage: 185000000,
    requestedCap: 85,
    reinsurancePanel: 'Marein (50%), NasRe (35%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT Adaro Energy Indonesia - Heavy Equipment Fleet',
    cedant: 'PT BRI Asuransi Indonesia (BRINS)',
    lineOfBusiness: 'CPM',
    dealType: 'New',
    currency: 'IDR',
    targetBrokerage: 165000000,
    requestedCap: 75,
    reinsurancePanel: 'Tugu Re (40%), Reindo (35%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
  {
    accountInsured: 'PT Jasa Marga (Persero) - Toll Liability Package',
    cedant: 'PT Asuransi Kredit Indonesia (Askrindo)',
    lineOfBusiness: 'CGL',
    dealType: 'New',
    currency: 'IDR',
    targetBrokerage: 175000000,
    requestedCap: 90,
    reinsurancePanel: 'Reindo (50%), Tugu Re (40%)',
    brokerReinsurance: 'PT Adhilintas Reinsurance Brokers',
  },
];

export function buildSeedPriorYearRenewals(): PriorYearRenewalItem[] {
  const priorYear = DEFAULT_YEAR - 1;
  const items: PriorYearRenewalItem[] = [];

  // Pool Renewal dibuat PER-TAHUN: satu baris per akun (bukan diduplikasi per kuartal).
  // Sekali diambil (di kuartal mana pun), akun terkunci untuk setahun penuh.
  const ts = `${priorYear}-02-15T09:00:00.000Z`;
  SHARED_PRIOR_YEAR_RENEWAL_POOL.forEach((poolItem, idx) => {
    const monthNum = String((idx % 12) + 1).padStart(2, '0');
    items.push({
      id: `pyren_pool_${idx + 1}`,
      divisionId: 'div_placement',
      year: priorYear,
      accountInsured: poolItem.accountInsured,
      cedant: poolItem.cedant,
      lineOfBusiness: poolItem.lineOfBusiness,
      currency: poolItem.currency,
      priorYearBrokerageIncome: poolItem.priorYearBrokerageIncome,
      placementOwner: 'Placement Team Pool',
      reinsurancePanel: poolItem.reinsurancePanel,
      brokerReinsurance: poolItem.brokerReinsurance,
      // Period of Insurance polis yang sedang berjalan (akan jatuh tempo & jadi renewal)
      poiStart: `${priorYear}-${monthNum}-01`,
      poiEnd: `${DEFAULT_YEAR}-${monthNum}-01`,
      isTbaPlaceholder: true,
      remarks:
        idx >= 4
          ? `Not yet claimed by the team in ${DEFAULT_YEAR} (Available to claim · TBA).`
          : `${priorYear} team-wide Renewal book (TBA).`,
      createdAtIso: ts,
      updatedAtIso: ts,
    });
  });

  return items;
}

function buildPlacementDealsForEmployee(
  emp: EmployeeRecord,
  empIndex: number,
  quarter: Quarter,
  qIdx: number,
  assessmentId: string
): PlacementDealItem[] {
  const deals: PlacementDealItem[] = [];
  const monthNum = String(Math.min(12, qIdx * 3 + 2)).padStart(2, '0');
  const isQ4 = quarter === 'Q4';

  // 1) Each Placement employee claims ONE distinct prior-year shared pool renewal account.
  //    Pool Renewal bersifat TAHUNAN: klaim dilakukan sekali (di Q1) dan terkunci untuk
  //    setahun penuh — tidak diduplikasi tiap kuartal.
  if (qIdx === 0) {
    const claimedPool =
      SHARED_PRIOR_YEAR_RENEWAL_POOL[empIndex % SHARED_PRIOR_YEAR_RENEWAL_POOL.length];
    const claimedPoolId = `pyren_pool_${(empIndex % SHARED_PRIOR_YEAR_RENEWAL_POOL.length) + 1}`;
    const renStatus: PlacementDealItem['status'] = empIndex === 3 ? 'In Progress' : 'Bound';
    const renActual =
      renStatus === 'Bound'
        ? claimedPool.currency === 'IDR'
          ? Math.round((claimedPool.priorYearBrokerageIncome * 1.03) / 1_000_000) * 1_000_000
          : Math.round((claimedPool.priorYearBrokerageIncome * 1.03) / 100) * 100
        : 0;
    const renPlacedCap =
      renStatus === 'Bound'
        ? claimedPool.requestedCap
        : Math.round(claimedPool.requestedCap * 0.65);

    deals.push({
      id: `pdeal_${emp.id}_${quarter}_ren_1`,
      assessmentId,
      employeeId: emp.id,
      divisionId: emp.divisionId,
      indicatorId: 'plc_2',
      quarter,
      year: DEFAULT_YEAR,
      accountInsured: claimedPool.accountInsured,
      cedant: claimedPool.cedant,
      lineOfBusiness: claimedPool.lineOfBusiness,
      placementOwner: emp.name,
      dealType: 'Renewal',
      currency: claimedPool.currency,
      targetBrokerageIncome: claimedPool.priorYearBrokerageIncome,
      actualBrokerageIncome: renActual,
      requestedCapacityPct: claimedPool.requestedCap,
      placedCapacityPct: renPlacedCap,
      reinsurancePanel: claimedPool.reinsurancePanel,
      brokerReinsurance: claimedPool.brokerReinsurance,
      status: renStatus,
      remarks:
        renStatus === 'Bound'
          ? `Renewal claimed & closing confirmed by ${emp.name} (${DEFAULT_YEAR}).`
          : `In progress by ${emp.name}; awaiting panel-capacity confirmation.`,
      priorYearRefId: claimedPoolId,
      poiStart: `${DEFAULT_YEAR}-01-01`,
      poiEnd: `${DEFAULT_YEAR}-12-31`,
      verificationStatus: renStatus === 'Bound' ? 'verified' : 'pending',
      createdAtIso: `${DEFAULT_YEAR}-${monthNum}-10T09:00:00.000Z`,
      updatedAtIso: `${DEFAULT_YEAR}-${monthNum}-10T09:00:00.000Z`,
    });
  }

  // 2) Add New Business accounts for each Placement employee
  SEED_NEW_BUSINESS_TEMPLATES.forEach((tpl, nIdx) => {
    let status: PlacementDealItem['status'] = 'Bound';
    if (nIdx === 2) {
      status = isQ4 ? 'In Progress' : empIndex % 2 === 1 ? 'Lost' : 'Bound';
    }

    const scaleTarget =
      Math.round((tpl.targetBrokerage * (0.92 + empIndex * 0.04)) / 1_000_000) * 1_000_000;
    const actualBrokerage =
      status === 'Bound'
        ? Math.round((scaleTarget * (nIdx === 0 ? 1.02 : 0.98)) / 1_000_000) * 1_000_000
        : 0;
    const placedCapacity =
      status === 'Bound'
        ? tpl.requestedCap
        : status === 'In Progress'
          ? Math.round(tpl.requestedCap * 0.65)
          : 0;

    const ts = `${DEFAULT_YEAR}-${monthNum}-${String(14 + nIdx * 3).padStart(2, '0')}T09:00:00.000Z`;
    deals.push({
      id: `pdeal_${emp.id}_${quarter}_new_${nIdx + 1}`,
      assessmentId,
      employeeId: emp.id,
      divisionId: emp.divisionId,
      indicatorId: 'plc_2',
      quarter,
      year: DEFAULT_YEAR,
      accountInsured: tpl.accountInsured,
      cedant: tpl.cedant,
      lineOfBusiness: tpl.lineOfBusiness,
      placementOwner: emp.name,
      dealType: 'New',
      currency: tpl.currency,
      targetBrokerageIncome: scaleTarget,
      actualBrokerageIncome: actualBrokerage,
      requestedCapacityPct: tpl.requestedCap,
      placedCapacityPct: placedCapacity,
      reinsurancePanel: tpl.reinsurancePanel,
      brokerReinsurance: tpl.brokerReinsurance,
      status,
      remarks:
        status === 'Bound'
          ? `Closing slip confirmed by the reinsurer panel (${quarter} ${DEFAULT_YEAR}).`
          : status === 'In Progress'
            ? 'Follow up firm order & overseas panel capacity.'
            : 'Competitor market rate lower; restructure under evaluation.',
      poiStart: `${DEFAULT_YEAR}-${monthNum}-01`,
      poiEnd: `${DEFAULT_YEAR + 1}-${monthNum}-01`,
      verificationStatus: qIdx < 3 ? 'verified' : status === 'Bound' ? 'verified' : 'pending',
      createdAtIso: ts,
      updatedAtIso: ts,
    });
  });

  return deals;
}

export function buildSeedAssessmentsAndLogs(): {
  assessments: QuarterlyAssessment[];
  workLogs: WorkLogItem[];
  placementDeals: PlacementDealItem[];
  priorYearRenewals: PriorYearRenewalItem[];
} {
  const assessments: QuarterlyAssessment[] = [];
  const workLogs: WorkLogItem[] = [];
  const placementDeals: PlacementDealItem[] = [];
  const priorYearRenewals = buildSeedPriorYearRenewals();
  const divisionMap = new Map(SEED_DIVISIONS.map((d) => [d.id, d]));

  let placementEmpCounter = 0;

  for (const emp of SEED_EMPLOYEES) {
    const division = divisionMap.get(emp.divisionId);
    if (!division) continue;
    const profile = EMPLOYEE_PROFILES[emp.id] ?? {
      baseRatio: 0.96,
      trendStep: 0.01,
      note: 'Stable performance in line with quarterly targets.',
    };
    const currentPlacementEmpIndex =
      emp.divisionId === 'div_placement' ? placementEmpCounter++ : 0;

    QUARTERS.forEach((quarter: Quarter, qIdx: number) => {
      const ratioFactor = Math.min(1.08, profile.baseRatio + qIdx * profile.trendStep);
      const assessmentId = `asmt_${emp.id}_${DEFAULT_YEAR}_${quarter}`;

      if (emp.divisionId === 'div_placement') {
        const empDeals = buildPlacementDealsForEmployee(
          emp,
          currentPlacementEmpIndex,
          quarter,
          qIdx,
          assessmentId
        );
        placementDeals.push(...empDeals);
      }

      const entries: IndicatorEntry[] = division.indicators.map((ind, idx) => {
        if (ind.inputMode === 'checklist' && ind.checklistCriteria) {
          const total = ind.checklistCriteria.length;
          const count =
            ratioFactor >= 1.02
              ? total
              : ratioFactor >= 0.94
                ? Math.max(1, total - 1)
                : Math.max(1, total - 2);
          return {
            indicatorId: ind.id,
            actualValue: count,
            targetValue: total,
            checkedCriteriaIndices: Array.from({ length: count }, (_, i) => i),
            objectiveScore: 0,
            weightedScore: 0,
            feedbackAtasan:
              count === total
                ? 'Consistently meets all objective criteria.'
                : 'Some criteria met; complete the evidence next quarter.',
          };
        }

        // Metric mode
        const jitter = ((idx % 3) - 1) * 0.015;
        const effectiveRatio = Math.max(0.7, ratioFactor + jitter);
        let actualValue: number;

        if (ind.direction === 'lower_is_better') {
          actualValue = Number((ind.defaultTargetValue / effectiveRatio).toFixed(1));
        } else {
          const rawActual = ind.defaultTargetValue * effectiveRatio;
          actualValue =
            ind.unit === '%'
              ? Number(Math.min(100, rawActual).toFixed(1))
              : Number(rawActual.toFixed(1));
        }

        // Skip generic WorkLogItem for plc_2 because Placement #2 is tracked via PlacementDealItem rows
        if (ind.id !== 'plc_2') {
          if (idx === 1 && ind.subIndicatorSpecs && ind.subIndicatorSpecs.length > 0) {
            ind.subIndicatorSpecs.forEach((spec, sIdx) => {
              const specActual =
                spec.direction === 'lower_is_better'
                  ? Number(Math.max(0.5, spec.defaultTargetValue / effectiveRatio).toFixed(1))
                  : spec.unit === '%'
                    ? Number(Math.min(100, spec.defaultTargetValue * effectiveRatio).toFixed(1))
                    : Number((spec.defaultTargetValue * effectiveRatio).toFixed(1));
              workLogs.push({
                id: `log_${emp.id}_${quarter}_${ind.id}_sub${sIdx + 1}`,
                assessmentId,
                employeeId: emp.id,
                divisionId: division.id,
                indicatorId: ind.id,
                subIndicatorName: spec.name,
                quarter,
                year: DEFAULT_YEAR,
                title: `${spec.name.split('(')[0].trim()} (${quarter} ${DEFAULT_YEAR})`,
                metricActual: specActual,
                metricTarget: spec.defaultTargetValue,
                unit: spec.unit,
                evidenceNote: `Actual ${specActual} ${spec.unit} (target ${spec.defaultTargetValue} ${spec.unit}, weight ${spec.weight}%).`,
                attachmentName: '',
                attachmentType: '',
                attachmentSize: 0,
                attachmentUrl: '',
                verificationStatus: qIdx < 3 ? 'verified' : 'pending',
                createdAtIso: `${DEFAULT_YEAR}-0${Math.min(9, (qIdx + 1) * 3)}-25T09:0${sIdx}:00.000Z`,
              });
            });
          } else if (idx < 2) {
            const logId = `log_${emp.id}_${quarter}_${ind.id}`;
            workLogs.push({
              id: logId,
              assessmentId,
              employeeId: emp.id,
              divisionId: division.id,
              indicatorId: ind.id,
              subIndicatorName:
                idx === 0
                  ? 'HR Attendance System Recap'
                  : ind.subIndicators?.[0] ?? `Primary Deliverable ${division.code}`,
              quarter,
              year: DEFAULT_YEAR,
              title:
                idx === 0
                  ? `Attendance & Working-Hours Compliance Recap ${quarter} ${DEFAULT_YEAR}`
                  : `Primary Realization ${division.code} ${quarter} ${DEFAULT_YEAR}`,
              metricActual: actualValue,
              metricTarget: ind.defaultTargetValue,
              unit: ind.unit,
              evidenceNote:
                idx === 0
                  ? `Verified from the HR attendance system (${actualValue}${ind.unit} vs target ${ind.defaultTargetValue}${ind.unit}).`
                  : `Measured achievement recap for quarter ${quarter} (${actualValue} ${ind.unit}).`,
              attachmentName: '',
              attachmentType: '',
              attachmentSize: 0,
              attachmentUrl: '',
              verificationStatus: qIdx < 3 ? 'verified' : 'pending',
              createdAtIso: `${DEFAULT_YEAR}-0${Math.min(9, (qIdx + 1) * 3)}-25T09:00:00.000Z`,
            });
          }
        }

        return {
          indicatorId: ind.id,
          actualValue,
          targetValue: ind.defaultTargetValue,
          checkedCriteriaIndices: [],
          objectiveScore: 0,
          weightedScore: 0,
          feedbackAtasan:
            effectiveRatio >= 1
              ? 'Target objectively achieved.'
              : 'This indicator needs improved achievement.',
        };
      });

      const baseAssessment: QuarterlyAssessment = {
        id: assessmentId,
        employeeId: emp.id,
        divisionId: division.id,
        quarter,
        year: DEFAULT_YEAR,
        indicatorEntries: entries,
        totalScore: 0,
        ratingCategory: 'Fair',
        managerNote: profile.note,
        status: qIdx < 3 ? 'approved' : 'submitted',
        updatedAtIso: `${DEFAULT_YEAR}-0${Math.min(9, (qIdx + 1) * 3)}-28T10:30:00.000Z`,
      };

      const assessmentLogs = workLogs.filter((l) => l.assessmentId === assessmentId);
      const assessmentDeals = placementDeals.filter((d) => d.assessmentId === assessmentId);
      assessments.push(
        recalculateAssessment(
          division,
          baseAssessment,
          assessmentLogs,
          assessmentDeals,
          priorYearRenewals
        )
      );
    });
  }

  // Second pass: recalculate Placement assessments with complete division-wide deals so teamRenewalBoundCount is exact across all 4 staff
  const plcDivision = divisionMap.get('div_placement');
  const finalAssessments = plcDivision
    ? assessments.map((asmt) =>
        asmt.divisionId === 'div_placement'
          ? recalculateAssessment(
              plcDivision,
              asmt,
              workLogs,
              placementDeals,
              priorYearRenewals
            )
          : asmt
      )
    : assessments;

  // Populate initial claim metadata on shared prior-year pool items
  const claimByPoolId = new Map<string, PlacementDealItem>();
  for (const d of placementDeals) {
    if (d.priorYearRefId && !claimByPoolId.has(d.priorYearRefId)) {
      claimByPoolId.set(d.priorYearRefId, d);
    }
  }
  const enrichedPriorRenewals: PriorYearRenewalItem[] = priorYearRenewals.map((item) => {
    const claim = claimByPoolId.get(item.id);
    if (!claim) return item;
    return {
      ...item,
      claimedByEmployeeId: claim.employeeId,
      claimedByName: claim.placementOwner,
      claimedDealId: claim.id,
      claimedDealStatus: claim.status,
      claimedAtIso: claim.createdAtIso,
    };
  });

  return {
    assessments: finalAssessments,
    workLogs,
    placementDeals,
    priorYearRenewals: enrichedPriorRenewals,
  };
}

/**
 * Membangun kerangka penilaian KOSONG: satu QuarterlyAssessment berstatus 'draft'
 * untuk setiap karyawan di tiap kuartal, dengan indicatorEntries ter-reset (skor 0),
 * tanpa data demo (tanpa worklog/placement/renewal). Dipakai saat seed bersih agar
 * panel atasan & karyawan menampilkan baris penilaian yang siap diisi, bukan kosong.
 */
export function buildBlankAssessments(
  employees: EmployeeRecord[] = SEED_EMPLOYEES,
  divisions: DivisionTemplate[] = SEED_DIVISIONS,
  year: number = DEFAULT_YEAR
): QuarterlyAssessment[] {
  const assessments: QuarterlyAssessment[] = [];
  const divisionMap = new Map(divisions.map((d) => [d.id, d]));

  for (const emp of employees) {
    const division = divisionMap.get(emp.divisionId);
    if (!division) continue;

    QUARTERS.forEach((quarter: Quarter) => {
      // Satu entri per indikator, semua ter-reset ke 0 (belum dinilai). Sengaja TIDAK
      // memakai recalculateAssessment agar skor tetap 0 (default metrik = target bisa
      // menghasilkan skor penuh, itu bukan yang kita mau untuk kerangka kosong).
      const entries: IndicatorEntry[] = division.indicators.map((ind) => ({
        indicatorId: ind.id,
        actualValue: 0,
        targetValue:
          ind.inputMode === 'checklist'
            ? ind.checklistCriteria?.length || 1
            : ind.defaultTargetValue,
        checkedCriteriaIndices: [],
        objectiveScore: 0,
        weightedScore: 0,
        feedbackAtasan: '',
      }));

      assessments.push({
        id: `asmt_${emp.id}_${year}_${quarter}`,
        employeeId: emp.id,
        divisionId: division.id,
        quarter,
        year,
        indicatorEntries: entries,
        totalScore: 0,
        ratingCategory: 'Fair',
        managerNote: '',
        status: 'draft',
        updatedAtIso: `${year}-01-01T00:00:00.000Z`,
      });
    });
  }

  return assessments;
}
