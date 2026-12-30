import { CheckCircle2, AlertTriangle, Plus, Save } from 'lucide-react';
import { useState } from 'react';
import { PanelSectionNav } from './PanelSectionNav';
import type { DivisionTemplate, KpiIndicator } from '../types/kpi';
import { validateDivisionWeights } from '../utils/kpiEngine';

interface DivisionTemplatesViewProps {
  divisions: DivisionTemplate[];
  onSaveDivision: (updated: DivisionTemplate) => void;
}

export function DivisionTemplatesView({
  divisions,
  onSaveDivision,
}: DivisionTemplatesViewProps) {
  const [selectedDivId, setSelectedDivId] = useState<string>(divisions[0]?.id ?? '');
  const activeDivision = divisions.find((d) => d.id === selectedDivId) ?? divisions[0];

  const [editingDiv, setEditingDiv] = useState<DivisionTemplate | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const currentDiv =
    editingDiv && editingDiv.id === activeDivision?.id ? editingDiv : activeDivision;

  if (!currentDiv) return null;

  const weightStatus = validateDivisionWeights(currentDiv.indicators);

  const handleSelectDiv = (div: DivisionTemplate) => {
    setSelectedDivId(div.id);
    setEditingDiv(null);
    setStatusMessage(null);
  };

  const updateIndicatorField = (
    indId: string,
    patch: Partial<KpiIndicator>
  ) => {
    const base = editingDiv && editingDiv.id === currentDiv.id ? editingDiv : currentDiv;
    setEditingDiv({
      ...base,
      indicators: base.indicators.map((ind) =>
        ind.id === indId ? { ...ind, ...patch } : ind
      ),
    });
  };

  const handleAddIndicator = () => {
    const base = editingDiv && editingDiv.id === currentDiv.id ? editingDiv : currentDiv;
    if (base.indicators.length >= 15) {
      setStatusMessage('Maximum 15 indicators per division.');
      return;
    }
    const nextNo = base.indicators.length + 1;
    const newInd: KpiIndicator = {
      id: `${base.code.toLowerCase().replace(/[^a-z0-9]/g, '')}_${Date.now()}`,
      no: nextNo,
      name: 'New Performance Indicator',
      weight: 0,
      targetDescription: '≥ 90% of target achieved',
      inputMode: 'metric',
      direction: 'higher_is_better',
      defaultTargetValue: 90,
      unit: '%',
    };
    setEditingDiv({
      ...base,
      indicators: [...base.indicators, newInd],
    });
  };

  const handleSave = () => {
    if (!weightStatus.valid) {
      setStatusMessage(
        `Current total weight is ${weightStatus.totalWeight}%. It must be exactly 100% before saving.`
      );
      return;
    }
    onSaveDivision(currentDiv);
    setEditingDiv(null);
    setStatusMessage(`KPI template ${currentDiv.name} saved successfully (Total Weight 100%).`);
    window.setTimeout(() => setStatusMessage(null), 3500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            KPI Master Template — All Divisions
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Each division has an indicator weight structure that automatically locks the total weight at 100% in the scoring system.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {statusMessage && (
            <span
              role="status"
              className={`text-sm font-medium ${
                weightStatus.valid ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {statusMessage}
            </span>
          )}
          <button
            type="button"
            onClick={handleAddIndicator}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Indicator</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Save Division Changes</span>
          </button>
        </div>
      </div>

      {/* Master-detail: pilih divisi di kiri, indikatornya di kanan */}
      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <PanelSectionNav
          ariaLabel="Divisions"
          activeId={currentDiv.id}
          onSelect={(id) => {
            const next = divisions.find((d) => d.id === id);
            if (next && next.id !== currentDiv.id) handleSelectDiv(next);
          }}
          items={divisions.map((div) => ({
            id: div.id,
            label: div.name,
            hint: `${div.indicators.length} indicators`,
          }))}
        />
        <div className="min-w-0">
      {/* Division Overview & Indicators Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-sm font-mono text-slate-500">{currentDiv.code}</div>
            <h2 className="text-base font-semibold text-slate-900">{currentDiv.name}</h2>
            <p className="text-sm text-slate-500 mt-0.5">{currentDiv.description}</p>
          </div>
          <div className="flex items-center gap-2 text-sm font-mono tabular-nums">
            {weightStatus.valid ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Total Weight: {weightStatus.totalWeight}% (Valid)</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                <span>Total Weight: {weightStatus.totalWeight}% (Must be 100%)</span>
              </span>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-3 w-12 text-center">No</th>
                <th className="py-3 px-4">Performance Indicator</th>
                <th className="py-3 px-3 w-28 text-center">Weight (%)</th>
                <th className="py-3 px-4">Target / Scoring Criteria</th>
                <th className="py-3 px-4 w-44">Objective Method</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {currentDiv.indicators.map((ind) => (
                <tr key={ind.id} className="align-top">
                  <td className="py-3 px-3 text-center font-mono text-slate-500">{ind.no}</td>
                  <td className="py-3 px-4">
                    <label htmlFor={`ind-name-${ind.id}`} className="sr-only">
                      Indicator name {ind.no}
                    </label>
                    <textarea
                      id={`ind-name-${ind.id}`}
                      rows={2}
                      value={ind.name}
                      onChange={(e) =>
                        updateIndicatorField(ind.id, { name: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded focus:bg-white focus:outline-none focus:border-blue-600"
                    />
                    {ind.subIndicatorSpecs && ind.subIndicatorSpecs.length > 0 && (
                      <div className="mt-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1">
                        <div className="text-[11px] font-semibold text-slate-700">
                          Sub-Indicator Breakdown ({ind.subIndicatorSpecs.reduce((s, sp) => s + sp.weight, 0)}%):
                        </div>
                        {ind.subIndicatorSpecs.map((sp, spIdx) => (
                          <div
                            key={sp.name}
                            className="flex items-start justify-between gap-2 text-[11px] text-slate-600"
                          >
                            <span>
                              {ind.no}.{spIdx + 1} {sp.name} —{' '}
                              <span className="text-slate-500">{sp.targetDescription}</span>
                            </span>
                            <span className="font-mono font-semibold text-blue-700 shrink-0">
                              {sp.weight}%
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-center">
                    <label htmlFor={`ind-weight-${ind.id}`} className="sr-only">
                      Indicator weight {ind.no}
                    </label>
                    <input
                      id={`ind-weight-${ind.id}`}
                      type="number"
                      min="0"
                      max="100"
                      value={ind.weight}
                      onChange={(e) =>
                        updateIndicatorField(ind.id, {
                          weight: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-20 px-2 py-1.5 text-center font-mono tabular-nums font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded focus:bg-white focus:outline-none focus:border-blue-600"
                    />
                  </td>
                  <td className="py-3 px-4">
                    <label htmlFor={`ind-target-${ind.id}`} className="sr-only">
                      Indicator target {ind.no}
                    </label>
                    <textarea
                      id={`ind-target-${ind.id}`}
                      rows={2}
                      value={ind.targetDescription}
                      onChange={(e) =>
                        updateIndicatorField(ind.id, { targetDescription: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded focus:bg-white focus:outline-none focus:border-blue-600"
                    />
                  </td>
                  <td className="py-3 px-4 text-slate-600">
                    <div className="font-medium text-slate-800">
                      {ind.inputMode === 'checklist'
                        ? 'Measurable Evidence Checklist'
                        : 'Quantitative Metric'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                      Target: {ind.defaultTargetValue} {ind.unit} (
                      {ind.direction === 'lower_is_better' ? '≤ faster is better' : '≥ higher is better'})
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
        </div>
      </div>
    </div>
  );
}
