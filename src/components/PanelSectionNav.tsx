import type { ReactNode } from 'react';

export interface PanelSection {
  id: string;
  label: string;
  /** Optional short hint under the label (desktop only). */
  hint?: string;
  /** Optional trailing badge (e.g. a count or score). */
  badge?: ReactNode;
}

interface PanelSectionNavProps {
  items: PanelSection[];
  activeId: string;
  onSelect: (id: string) => void;
  /** Accessible label for the navigation group. */
  ariaLabel?: string;
}

/**
 * Menu bagian untuk tata letak master-detail sebuah panel. Di layar lebar tampil
 * sebagai daftar vertikal di kiri; di layar kecil jadi deretan pil yang bisa
 * digeser horizontal. Mengklik satu bagian hanya menampilkan isian bagian itu di
 * sisi kanan, menggantikan satu halaman gulung yang panjang.
 */
export function PanelSectionNav({
  items,
  activeId,
  onSelect,
  ariaLabel = 'Panel sections',
}: PanelSectionNavProps) {
  return (
    <nav
      aria-label={ariaLabel}
      className="panel-nav-fade flex lg:flex-col gap-1 overflow-x-auto min-w-0 self-start lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-x-hidden lg:overflow-y-auto bg-white border border-slate-200 rounded-xl p-2"
    >
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            title={item.label}
            aria-current={active ? 'page' : undefined}
            className={`shrink-0 max-w-[260px] lg:max-w-none lg:w-full text-left rounded-lg px-3 py-2 min-h-11 sm:min-h-0 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${
              active
                ? 'bg-blue-50 border border-blue-200'
                : 'border border-transparent hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-sm font-medium truncate lg:whitespace-normal lg:line-clamp-3 ${
                  active ? 'text-blue-800' : 'text-slate-700'
                }`}
              >
                {item.label}
              </span>
              {item.badge !== undefined && item.badge !== null && (
                <span
                  className={`shrink-0 text-sm font-mono tabular-nums ${
                    active ? 'text-blue-700' : 'text-slate-500'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </div>
            {item.hint && (
              <div className="hidden lg:block text-[11px] text-slate-500 mt-0.5">
                {item.hint}
              </div>
            )}
          </button>
        );
      })}
    </nav>
  );
}
