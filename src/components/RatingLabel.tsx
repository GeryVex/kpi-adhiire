import { AlertCircle, CheckCircle2, MinusCircle, XCircle } from 'lucide-react';
import type { RatingCategory } from '../types/kpi';

interface RatingLabelProps {
  category: RatingCategory;
  compact?: boolean;
}

export function RatingLabel({ category, compact = false }: RatingLabelProps) {
  if (category === 'Baik (Good)') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{compact ? 'Baik' : 'Baik (Good)'}</span>
      </span>
    );
  }
  if (category === 'Cukup (Fair)') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 whitespace-nowrap">
        <MinusCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{compact ? 'Cukup' : 'Cukup (Fair)'}</span>
      </span>
    );
  }
  if (category === 'Kurang (Need Improvement)') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{compact ? 'Kurang' : 'Kurang (Need Improvement)'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{compact ? 'Tidak Memuaskan' : 'Tidak Memuaskan (Poor)'}</span>
    </span>
  );
}
