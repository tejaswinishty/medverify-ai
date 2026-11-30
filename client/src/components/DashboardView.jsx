import {
  AlertTriangle,
  CheckCircle2,
  Database,
  DollarSign,
  FileSearch,
  ShieldAlert,
  ArrowRight,
  Clock,
} from 'lucide-react';

export default function DashboardView({ data, loading, onOpenScanner, onOpenDataset, onInspectDatasetSample }) {
  if (loading || !data) {
    return (
      <div className="p-8 text-slate-400 text-sm">Loading healthcare fraud command metrics...</div>
    );
  }

  const { kpis, categories, recentCases, auditLogs } = data;

  const cards = [
    {
      label: 'Total Forensic Cases',
      value: kpis.totalCases,
      sub: 'Audited claim & Rx records',
      icon: FileSearch,
      tone: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
    },
    {
      label: 'Tampered / Flagged',
      value: kpis.flaggedCases,
      sub: 'Pixel or ELA anomalies detected',
      icon: AlertTriangle,
      tone: 'text-rose-400 bg-rose-500/10 border-rose-500/20',
    },
    {
      label: 'Confirmed Fraud',
      value: kpis.confirmedFraud,
      sub: 'Escalated or rejected payouts',
      icon: ShieldAlert,
      tone: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
    },
    {
      label: 'Fraud Exposure Detected',
      value: `$${Number(kpis.exposurePrevented || 0).toLocaleString()}`,
      sub: 'Overbilled / altered claim delta',
      icon: DollarSign,
      tone: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Healthcare Fraud Command Dashboard
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Real-time overview of document tampering investigations, pixel-diff detections, and healthcare claim datasets.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={onOpenDataset}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer flex items-center gap-2"
          >
            <Database className="w-4 h-4 text-cyan-400" />
            Browse Dataset ({kpis.datasetSamples})
          </button>
          <button
            onClick={onOpenScanner}
            className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition cursor-pointer flex items-center gap-2 shadow-lg shadow-cyan-500/20"
          >
            New Document Scan
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 flex items-start justify-between gap-4"
            >
              <div>
                <div className="text-xs font-medium text-slate-400">{card.label}</div>
                <div className="text-2xl font-bold text-white mt-1.5 font-mono">{card.value}</div>
                <div className="text-[11px] text-slate-500 mt-1">{card.sub}</div>
              </div>
              <div className={`p-2.5 rounded-xl border ${card.tone}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Middle Row: Healthcare Dataset Breakdown + Recent Cases */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5 p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
          <h2 className="text-sm font-semibold text-white mb-1">Healthcare Dataset Coverage</h2>
          <p className="text-xs text-slate-400 mb-4">
            Distribution of authentic vs. tampered clinical and billing documents.
          </p>
          <div className="space-y-3.5">
            {categories.map((cat) => {
              const tamperPct = cat.total ? Math.round((cat.tampered / cat.total) * 100) : 0;
              return (
                <div key={cat.category} className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-medium text-slate-200">{cat.category}</span>
                    <span className="font-mono text-slate-400">
                      {cat.tampered} tampered / {cat.authentic} clean
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden flex">
                    <div
                      className="bg-rose-500 h-full"
                      style={{ width: `${tamperPct}%` }}
                    />
                    <div
                      className="bg-emerald-500 h-full"
                      style={{ width: `${100 - tamperPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="xl:col-span-7 p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-white">Recent Investigation Cases</h2>
              <p className="text-xs text-slate-400">Click any dataset-backed case to inspect pixel differences.</p>
            </div>
          </div>

          <div className="space-y-2.5">
            {recentCases.map((c) => {
              const isFlagged = c.verdict === 'TAMPERED' || c.verdict === 'SUSPICIOUS';
              return (
                <div
                  key={c.caseId}
                  className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono text-cyan-400">{c.caseId}</span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          isFlagged
                            ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        }`}
                      >
                        {c.verdict}
                      </span>
                      <span className="text-[11px] text-slate-400">{c.category}</span>
                    </div>
                    <div className="text-sm font-medium text-slate-100 truncate mt-1">{c.title}</div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      Disposition: <span className="text-slate-200">{c.officerStatus}</span> • Tamper Score:{' '}
                      <span className="font-mono text-slate-200">{c.tamperScore}%</span>
                    </div>
                  </div>

                  {c.datasetId && (
                    <button
                      onClick={() => onInspectDatasetSample(c.datasetId)}
                      className="shrink-0 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-cyan-500 hover:text-slate-950 text-slate-200 text-xs font-semibold transition cursor-pointer"
                    >
                      Inspect Diff
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Audit Trail */}
      <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
        <h2 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
          <Clock className="w-4 h-4 text-cyan-400" />
          Officer Security &amp; Forensic Audit Log
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {auditLogs.slice(0, 6).map((log) => (
            <div
              key={log.id}
              className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 flex items-start gap-3 text-xs"
            >
              <CheckCircle2 className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-slate-300 font-medium">
                  <span>{log.officerName}</span>
                  <span className="font-mono text-[10px] text-slate-500">{log.action}</span>
                </div>
                <div className="text-slate-400 mt-0.5 truncate">{log.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
