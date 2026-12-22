import { ArrowRight, CheckCircle2, Lock, ShieldCheck, Users } from 'lucide-react';
import { useState } from 'react';
import {
  calculateObjectiveScoreFromRatio,
  calculateWeightedScore,
  getRatingCategory,
  RATING_SCALE,
} from '../utils/kpiEngine';
import { RatingLabel } from './RatingLabel';

interface KpiWorkflowGuideProps {
  onStartTracking: () => void;
  onOpenEmployeePortal: () => void;
  showManagerButton?: boolean;
  showEmployeeButton?: boolean;
}

export function KpiWorkflowGuide({
  onStartTracking,
  onOpenEmployeePortal,
  showManagerButton = true,
  showEmployeeButton = true,
}: KpiWorkflowGuideProps) {
  const [simActual, setSimActual] = useState(96);
  const [simTarget, setSimTarget] = useState(95);
  const [simWeight, setSimWeight] = useState(20);

  const simScore = calculateObjectiveScoreFromRatio(simActual, simTarget, 'higher_is_better');
  const simWeighted = calculateWeightedScore(simWeight, simScore);
  const simCategory = getRatingCategory(simScore);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Role-Separated KPI Flow & Objective Scoring Guide
          </h1>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">
            A clear split of access between HR, Employees, and Managers so every indicator is scored on real work evidence and free of subjective bias.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {showEmployeeButton && (
            <button
              type="button"
              onClick={onOpenEmployeePortal}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <span>Open Employee Panel</span>
            </button>
          )}
          {showManagerButton && (
            <button
              type="button"
              onClick={onStartTracking}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
            >
              <span>Open Manager Panel</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* 3-Role Separation Flow */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white border border-blue-200 rounded-xl p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-mono font-semibold text-blue-700">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>01. HR PANEL (MASTER) — INDICATOR #1</span>
          </div>
          <h2 className="text-base font-semibold text-slate-900">
            Master Portal & Monthly Attendance Entry
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            HR is the Master of every panel (can monitor the Manager Panel, Employee Panel, and Division Master) and holds sole control of Indicator #1 through monthly manual entry each quarter.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-mono font-semibold text-slate-700">
            <Users className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
            <span>02. EMPLOYEE PANEL — INDICATOR #2</span>
          </div>
          <h2 className="text-base font-semibold text-slate-900">
            Work Evidence Upload & Sub-Indicators
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Employees focus on delivering and uploading their actuals along with evidence files/links for Indicator #2 (e.g. Brokerage Income, Hit Ratio, Offering/Closing Slip, or Claim SLA) per their division's sub-indicators.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-mono font-semibold text-emerald-700">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>03. MANAGER PANEL — INDICATORS #3–#7</span>
          </div>
          <h2 className="text-base font-semibold text-slate-900">
            Evidence Verification & Structured Scoring
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            The Manager verifies the Employee's uploaded work evidence, sets Company Achievement (#3) for all employees in one click, and scores aspects #4–#7 using objective checklist criteria before approving the KPI.
          </p>
        </div>
      </section>

      {/* Fair Attendance Policy Guidance */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Why Sick Leave & Annual Leave Should Not Reduce the Attendance KPI (#1)?
          </h2>
          <p className="text-sm text-slate-600 mt-1 leading-relaxed">
            Sick leave (with an official note) and Annual Leave are <strong>statutory employee rights</strong>, and illness cannot be predicted. Cutting the KPI for sickness or leave risks pushing employees to come in while sick or to avoid taking their leave. That is why the system offers 2 modes HR can choose from:
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div className="bg-emerald-50/60 border border-emerald-200 rounded-lg p-4 space-y-1.5">
            <div className="font-semibold text-emerald-900">
              1. Fair Mode — Sick & Leave Rights Protected (Recommended)
            </div>
            <p className="text-slate-700 leading-relaxed">
              Formula: <span className="font-mono font-medium">(Present + Excused Sick + Annual Leave) ÷ Total Working Days × 100% − (Late × 0.5%)</span>.
              With 23 working days in October: <strong>22 Present + 1 Sick (Doctor's Note) = 100.0%</strong>; while <strong>Unexcused Sick</strong> and <strong>Absent (Alpha)</strong> both reduce the score (e.g. 22 Present + 1 Unexcused Sick = <strong>95.7%</strong>).
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-1.5">
            <div className="font-semibold text-slate-900">
              2. Strict Physical Mode — Physical Attendance at the Office
            </div>
            <p className="text-slate-700 leading-relaxed">
              Formula: <span className="font-mono font-medium">Present ÷ Total Working Days × 100% − (Late × 0.5%)</span>.
              Suitable only when the company wants to measure the pure physical attendance ratio (e.g. 22 ÷ 23 = 95.7%, or 20 ÷ 23 = 87.0%). HR can switch this mode at any time.
            </p>
          </div>
        </div>
      </section>

      {/* Expert Advice Section for #4, #5, and #7 */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Practical Tips: Turning Subjective Indicators (#4, #5, & #7) Objective
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            So Managers don't score on feeling or memory alone, use the following evidence-based, Yes/No checklist method:
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
            <div className="text-sm font-semibold text-slate-900">
              Indicator #5: Ability to Collaborate (Teamwork)
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Don't give rough numbers. Turn it into <strong>4 cross-division evidence criteria</strong>:
            </p>
            <ul className="space-y-1.5 text-sm text-slate-700">
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Cross-division coordination response SLA ≤ 1 business day.</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Handover of instructions/documents to downstream divisions complete, with no repeated revisions.</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>At least 2 cross-division peers confirm good collaboration (brief 360°).</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Attends weekly/monthly coordination meetings actively and on time.</span>
              </li>
            </ul>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
            <div className="text-sm font-semibold text-slate-900">
              Indicator #4: Procedures & Professional Ethics
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Use the <strong>Zero-Defect / Incident-Based Deduction</strong> principle:
            </p>
            <ul className="space-y-1.5 text-sm text-slate-700">
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Start at 100% if all placement/administrative files are complete before the deadline.</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Automatically deduct 10% for each internal audit finding or document delay.</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Ethics/SOP violation notes must include the incident date to stay fair & measurable.</span>
              </li>
            </ul>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
            <div className="text-sm font-semibold text-slate-900">
              Indicator #7: Communication & Coordination Across Parties
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Measure via the <strong>external & internal communication trail</strong>, not personal impression:
            </p>
            <ul className="space-y-1.5 text-sm text-slate-700">
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Target number of regular meetings/visits with ceding companies & reinsurers met.</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Zero written complaints about response delays from partners or regulators.</span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Terms/conditions negotiation or meeting follow-up documented before the deadline.</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Interactive Objective Calculator & Formula Reference */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Objective Formula Simulator (Try Changing the Numbers)
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              See how real achievement is converted directly into a Score and a Final Value (Weight × Score)
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="sim-actual" className="block text-sm font-medium text-slate-700 mb-1">
                Actual
              </label>
              <input
                id="sim-actual"
                type="number"
                value={simActual}
                onChange={(e) => setSimActual(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="sim-target" className="block text-sm font-medium text-slate-700 mb-1">
                Target
              </label>
              <input
                id="sim-target"
                type="number"
                min="1"
                value={simTarget}
                onChange={(e) => setSimTarget(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="sim-weight" className="block text-sm font-medium text-slate-700 mb-1">
                Weight (%)
              </label>
              <input
                id="sim-weight"
                type="number"
                min="1"
                max="100"
                value={simWeight}
                onChange={(e) =>
                  setSimWeight(Math.max(1, Math.min(100, Number(e.target.value) || 1)))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 grid grid-cols-3 gap-4 items-center">
            <div>
              <div className="text-[11px] text-slate-500">Indicator Score</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                {simScore.toFixed(1)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Final Value Contribution</div>
              <div className="text-xl font-bold font-mono tabular-nums text-blue-700">
                {simWeighted.toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 mb-1">Category</div>
              <RatingLabel category={simCategory} compact />
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Company Performance Rating Scale
          </h2>
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 font-semibold">Score Range</th>
                <th className="py-2 font-semibold">Category</th>
                <th className="py-2 font-semibold">Meaning</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {RATING_SCALE.map((row) => (
                <tr key={row.range}>
                  <td className="py-2.5 font-mono tabular-nums font-semibold text-slate-900 pr-4">
                    {row.range}
                  </td>
                  <td className="py-2.5 font-medium text-slate-900 pr-4">{row.category}</td>
                  <td className="py-2.5 text-slate-600">{row.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
