import { ChevronDown } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

interface CollapsibleSectionProps {
  /** Section heading shown in the always-visible header bar. */
  title: string;
  /** Optional one-line description under the title. */
  subtitle?: string;
  /** Optional compact summary shown on the right of the header (e.g. counts). */
  summary?: ReactNode;
  /** Optional leading icon element. */
  icon?: ReactNode;
  /** Initial open state when the component manages its own state. */
  defaultOpen?: boolean;
  /** Controlled open state. When provided, the parent owns the state. */
  open?: boolean;
  /** Called whenever the user toggles the section. */
  onOpenChange?: (open: boolean) => void;
  /** Forwarded to the outer <section> so anchors can target it. */
  id?: string;
  className?: string;
  children: ReactNode;
}

/**
 * Kartu yang bisa dilipat — menyembunyikan detail lanjutan di balik satu tombol
 * supaya layar utama tidak jadi gulungan raksasa. Bisa dipakai tak-terkontrol
 * (defaultOpen) atau terkontrol (open + onOpenChange) untuk kasus seperti tautan
 * "buka tabel" yang harus membuka seksi dari tempat lain.
 */
export function CollapsibleSection({
  title,
  subtitle,
  summary,
  icon,
  defaultOpen = false,
  open,
  onOpenChange,
  id,
  className = '',
  children,
}: CollapsibleSectionProps) {
  const isControlled = open !== undefined;
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const expanded = isControlled ? open : internalOpen;
  const contentId = useId();

  const toggle = () => {
    const next = !expanded;
    if (!isControlled) setInternalOpen(next);
    onOpenChange?.(next);
  };

  return (
    <section
      id={id}
      aria-label={title}
      className={`bg-white border border-slate-200 rounded-xl overflow-hidden ${className}`}
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={expanded}
        aria-controls={contentId}
        className="w-full flex items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          {icon && <span className="shrink-0 mt-0.5 text-blue-700">{icon}</span>}
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
            {subtitle && (
              <p className="text-sm text-slate-500 mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {summary && (
            <span className="hidden sm:block text-sm text-slate-500">{summary}</span>
          )}
          <span className="inline-flex items-center gap-1 text-sm font-medium text-blue-700">
            <span className="hidden sm:inline">{expanded ? 'Hide' : 'Show'}</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform motion-reduce:transition-none ${
                expanded ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </div>
      </button>

      {expanded && (
        <div id={contentId} className="border-t border-slate-200">
          {children}
        </div>
      )}
    </section>
  );
}
