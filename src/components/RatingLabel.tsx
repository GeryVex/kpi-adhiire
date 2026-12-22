import { AlertCircle, CheckCircle2, MinusCircle, XCircle } from 'lucide-react';
import type { RatingCategory } from '../types/kpi';

interface RatingLabelProps {
  category: RatingCategory;
  compact?: boolean;
}

export function RatingLabel({ category, compact = false }: RatingLabelProps) {
  if (category === 'Good') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{compact ? 'Good' : 'Good'}</span>
      </span>
    );
  }
  if (category === 'Fair') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 whitespace-nowrap">
        <MinusCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{compact ? 'Fair' : 'Fair'}</span>
      </span>
    );
  }
  if (category === 'Needs Improvement') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-700 whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{compact ? 'Needs Impr.' : 'Needs Improvement'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-red-700 whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{compact ? 'Poor' : 'Poor'}</span>
    </span>
  );
}
