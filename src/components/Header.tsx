import { FileDown, LogOut } from 'lucide-react';
import type { UserAccountPublic } from '../types/kpi';
import { getDefaultTabForRole, getRoleDisplayLabel, type RoleTabId } from '../utils/kpiEngine';

export type ActiveTab = RoleTabId;

interface HeaderProps {
  currentUser: UserAccountPublic;
  activeTab: ActiveTab;
  onChangeTab: (tab: ActiveTab) => void;
  onExportPdf: () => void;
  onLogout: () => void;
}

const HR_NAV_ITEMS: { id: ActiveTab; label: string }[] = [
  { id: 'hr_attendance', label: 'Attendance (#1)' },
  { id: 'overview', label: 'Overview' },
  { id: 'tracking', label: 'Manager Panel' },
  { id: 'employee_view', label: 'Employee Panel' },
  { id: 'divisions', label: 'Division Master' },
  { id: 'users', label: 'Accounts & Access' },
  { id: 'guide', label: 'Flow & Tips' },
];

const DIRECTOR_NAV_ITEMS: { id: ActiveTab; label: string }[] = [
  { id: 'overview', label: 'Executive Summary' },
];

const MANAGER_NAV_ITEMS: { id: ActiveTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'tracking', label: 'KPI Tracking' },
  { id: 'guide', label: 'Flow & Tips' },
];

const MANAGER_WITH_OWN_KPI_NAV_ITEMS: { id: ActiveTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'tracking', label: 'KPI Tracking' },
  { id: 'employee_view', label: 'My KPI' },
  { id: 'guide', label: 'Flow & Tips' },
];

const EMPLOYEE_NAV_ITEMS: { id: ActiveTab; label: string }[] = [
  { id: 'overview', label: 'My KPI & Evidence Upload' },
  { id: 'guide', label: 'Flow & Tips' },
];

export function Header({
  currentUser,
  activeTab,
  onChangeTab,
  onExportPdf,
  onLogout,
}: HeaderProps) {
  const navItems =
    currentUser.role === 'hr'
      ? HR_NAV_ITEMS
      : currentUser.role === 'director'
        ? DIRECTOR_NAV_ITEMS
        : currentUser.role === 'manager'
          ? currentUser.assignedEmployeeId
            ? MANAGER_WITH_OWN_KPI_NAV_ITEMS
            : MANAGER_NAV_ITEMS
          : EMPLOYEE_NAV_ITEMS;

  const homeTab: ActiveTab = getDefaultTabForRole(currentUser.role);
  const roleLabel = getRoleDisplayLabel(currentUser.role);

  return (
    <header className="no-print bg-white border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-3 xl:gap-5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onChangeTab(homeTab)}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
          >
            KPI Pulse
          </button>

          <div className="hidden sm:flex items-center gap-2 pl-3 border-l border-slate-200 min-w-0">
            <span className="text-sm font-semibold text-slate-900 truncate max-w-[170px]">
              {currentUser.displayName}
            </span>
            <span className="text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md whitespace-nowrap">
              {roleLabel}
            </span>
          </div>
        </div>

        <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-3 xl:gap-4">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`py-2 text-sm xl:text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  isActive
                    ? 'border-blue-700 text-blue-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onExportPdf}
            className="inline-flex items-center gap-1.5 px-3 md:px-3.5 py-2 min-h-11 sm:min-h-0 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export PDF</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            aria-label="Sign out of account"
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-11 sm:min-h-0 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Compact mobile identity & navigation strip */}
      <div className="sm:hidden border-t border-slate-100 px-4 py-1.5 flex items-center justify-between text-sm">
        <span className="font-semibold text-slate-900 truncate">
          {currentUser.displayName}
        </span>
        <span className="font-medium text-blue-700 shrink-0">{roleLabel}</span>
      </div>

      <nav
        aria-label="Main navigation (mobile)"
        className="scroll-fade-x lg:hidden border-t border-slate-100 px-4 flex items-center justify-start gap-4 overflow-x-auto"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`py-2.5 px-2 min-h-11 inline-flex items-center text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                isActive
                  ? 'border-blue-700 text-blue-700'
                  : 'border-transparent text-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
