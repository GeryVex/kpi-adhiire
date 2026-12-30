import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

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

const COLLAPSED_KEY = 'kpi_panel_nav_collapsed';

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Menu bagian untuk tata letak master-detail sebuah panel. Di layar lebar tampil
 * sebagai daftar vertikal di kiri; di layar kecil jadi deretan pil yang bisa
 * digeser horizontal. Mengklik satu bagian hanya menampilkan isian bagian itu di
 * sisi kanan, menggantikan satu halaman gulung yang panjang.
 *
 * Menu bisa ditutup/dibuka; pilihannya diingat di browser dan berlaku di semua panel.
 */
export function PanelSectionNav({
  items,
  activeId,
  onSelect,
  ariaLabel = 'Panel sections',
}: PanelSectionNavProps) {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const listId = useId();
  const activeLabel = items.find((item) => item.id === activeId)?.label;

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0');
    } catch {
      // Penyimpanan browser diblokir: menu tetap berfungsi, hanya tidak diingat.
    }
  };

  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <nav
      aria-label={ariaLabel}
      className={`min-w-0 self-start lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-x-hidden lg:overflow-y-auto bg-white border border-slate-200 rounded-xl p-2 ${
        collapsed ? 'lg:w-14' : 'lg:w-[220px]'
      }`}
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={!collapsed}
        aria-controls={listId}
        aria-label={collapsed ? 'Open menu' : 'Close menu'}
        title={collapsed ? 'Open menu' : 'Close menu'}
        className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-2 min-h-11 lg:min-h-0 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${
          collapsed ? 'lg:justify-center' : ''
        }`}
      >
        <ToggleIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>
          {collapsed ? `Menu: ${activeLabel ?? ''}` : 'Close menu'}
        </span>
      </button>
      <div
        id={listId}
        hidden={collapsed}
        className={
          collapsed
            ? undefined
            : 'panel-nav-fade mt-1 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible'
        }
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
      </div>
    </nav>
  );
}
