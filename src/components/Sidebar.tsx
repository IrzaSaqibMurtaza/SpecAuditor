import {
  BookOpenCheck,
  ClipboardCheck,
  FileSearch,
  History,
  LayoutDashboard,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { NavSection } from '../types/audit';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  counts: {
    issues: number | null;
    edgeCases: number | null;
    userStories: number | null;
    testCases: number | null;
    history: number;
  };
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  Icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { id: 'requirements', label: 'Requirement Analyzer', Icon: FileSearch },
  { id: 'edge-cases', label: 'Edge Cases', Icon: ShieldAlert },
  { id: 'user-stories', label: 'User Stories', Icon: BookOpenCheck },
  { id: 'test-cases', label: 'Test Cases', Icon: ClipboardCheck },
  { id: 'history', label: 'Analysis History', Icon: History },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  counts,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  function getCount(id: NavSection): number | null {
    switch (id) {
      case 'requirements':
        return counts.issues;
      case 'edge-cases':
        return counts.edgeCases;
      case 'user-stories':
        return counts.userStories;
      case 'test-cases':
        return counts.testCases;
      case 'history':
        return counts.history > 0 ? counts.history : null;
      default:
        return null;
    }
  }

  const navContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E2E8F0]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#E2E8F0] shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectSection('dashboard');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left cursor-pointer"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#0F172A] text-white shrink-0">
            <FileSearch className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="font-semibold text-[15px] tracking-tight text-[#0F172A] whitespace-nowrap font-[family-name:var(--font-display)]">
            SpecAuditor
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-md text-[#475569] hover:bg-[#F1F5F9] cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Main navigation">
        <ul className="space-y-1">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = activeSection === id;
            const count = getCount(id);
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectSection(id);
                    onCloseMobile();
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md text-sm font-medium transition-colors text-left cursor-pointer ${
                    active
                      ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${active ? 'text-[#1D4ED8]' : 'text-[#64748B]'}`}
                      aria-hidden="true"
                    />
                    <span className="truncate whitespace-nowrap">{label}</span>
                  </span>
                  {count !== null && (
                    <span
                      className={`text-xs font-mono tabular-nums shrink-0 ${
                        active ? 'text-[#1D4ED8]' : 'text-[#64748B]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="px-5 py-4 border-t border-[#E2E8F0] text-xs text-[#64748B] shrink-0">
        History saved locally in your browser.
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 h-screen sticky top-0 no-print">
        {navContent}
      </aside>

      {/* Mobile overlay drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden no-print" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-[#0F172A]/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-[264px] max-w-[85vw] z-10">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
