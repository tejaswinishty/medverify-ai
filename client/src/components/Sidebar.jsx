import {
  ShieldCheck,
  LayoutDashboard,
  ScanSearch,
  Database,
  FolderKanban,
  LogOut,
  BadgeCheck,
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Command Dashboard', icon: LayoutDashboard },
  { id: 'scanner', label: 'Forensic Scanner', icon: ScanSearch },
  { id: 'dataset', label: 'Healthcare Dataset', icon: Database },
  { id: 'cases', label: 'Investigation Queue', icon: FolderKanban },
];

export default function Sidebar({ activeTab, onChangeTab, officer, onLogout }) {
  return (
    <aside className="no-print w-full lg:w-68 shrink-0 bg-slate-900/95 border-b lg:border-b-0 lg:border-r border-slate-800 flex flex-col justify-between">
      <div>
        <div className="p-5 border-b border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="font-bold text-white tracking-tight leading-tight">
              MedVerify <span className="text-cyan-400">AI</span>
            </div>
            <div className="text-[11px] font-mono text-slate-400">OFFICER FORENSIC CONSOLE</div>
          </div>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1.5 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onChangeTab(item.id)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition cursor-pointer ${
                  isActive
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shadow-sm'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-800 hidden lg:block">
        <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 mb-3">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-semibold text-white truncate">{officer?.name}</span>
            <BadgeCheck className="w-4 h-4 text-cyan-400 shrink-0" />
          </div>
          <div className="text-[11px] text-slate-400 truncate">{officer?.role}</div>
          <div className="mt-2 inline-block text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-cyan-300">
            BADGE: {officer?.badge}
          </div>
        </div>

        <button
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-slate-800/80 hover:bg-rose-500/15 hover:text-rose-300 hover:border-rose-500/30 border border-slate-700 text-slate-300 text-xs font-medium transition cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out Session
        </button>
      </div>
    </aside>
  );
}
