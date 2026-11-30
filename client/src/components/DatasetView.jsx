import { useState } from 'react';
import { ScanSearch, Cpu, AlertTriangle, CheckCircle2, Filter } from 'lucide-react';

const CATEGORIES = [
  'ALL',
  'Hospital Billing Invoice',
  'Health Insurance Claim',
  'Medical Prescription',
  'Diagnostic Lab Report',
  'Discharge Summary',
];

export default function DatasetView({ items, onRunDatasetPixelDiff, onRunDatasetSingleEla }) {
  const [category, setCategory] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const filtered = items.filter((item) => {
    const matchCat = category === 'ALL' || item.category === category;
    const matchStatus =
      statusFilter === 'ALL' ||
      (statusFilter === 'TAMPERED' && item.isTampered) ||
      (statusFilter === 'AUTHENTIC' && !item.isTampered);
    return matchCat && matchStatus;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Healthcare Fraud Document Dataset
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Curated repository of authentic and tampered medical invoices, CMS-1500 insurance claims, prescriptions, and lab reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 mr-1">
            <Filter className="w-3.5 h-3.5" />
            Filter:
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-cyan-400"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c === 'ALL' ? 'All Document Types' : c}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-cyan-400"
          >
            <option value="ALL">All Verdicts</option>
            <option value="TAMPERED">Tampered Only</option>
            <option value="AUTHENTIC">Authentic Control Only</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {filtered.map((item) => (
          <div
            key={item.id}
            className="rounded-2xl bg-slate-900/85 border border-slate-800 overflow-hidden flex flex-col justify-between"
          >
            <div className="p-5">
              <div className="flex items-start justify-between gap-3 mb-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono text-cyan-400">{item.id}</span>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      {item.category}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-white mt-1.5">{item.title}</h3>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {item.facility} • Patient: {item.patientAlias} ({item.patientId})
                  </div>
                </div>

                <span
                  className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                    item.isTampered
                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  }`}
                >
                  {item.isTampered ? (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  {item.expectedVerdict}
                </span>
              </div>

              {/* Dual Mini Previews */}
              <div className="grid grid-cols-2 gap-3 my-4">
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-2">
                  <div className="text-[10px] font-mono text-emerald-400 mb-1.5">ORIGINAL REFERENCE</div>
                  <img
                    src={item.originalUrl}
                    alt={`${item.id} original`}
                    className="w-full h-44 object-cover object-top rounded-lg border border-slate-800 bg-white"
                  />
                </div>
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-2">
                  <div
                    className={`text-[10px] font-mono mb-1.5 ${
                      item.isTampered ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    SUBMITTED SUSPECT
                  </div>
                  <img
                    src={item.suspectUrl}
                    alt={`${item.id} suspect`}
                    className="w-full h-44 object-cover object-top rounded-lg border border-slate-800 bg-white"
                  />
                </div>
              </div>

              {/* Healthcare Metadata */}
              <div className="grid grid-cols-3 gap-2 text-xs p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 mb-3">
                <div>
                  <div className="text-[10px] text-slate-500 uppercase">ICD-10 / CPT</div>
                  <div className="font-mono text-slate-200 truncate">{item.icd10Code}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 uppercase">Original Amt</div>
                  <div className="font-mono text-slate-200">${item.originalAmount.toLocaleString()}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 uppercase">Claimed Amt</div>
                  <div
                    className={`font-mono font-bold ${
                      item.financialDelta > 0 ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    ${item.claimedAmount.toLocaleString()}
                  </div>
                </div>
              </div>

              <div className="text-xs text-slate-300 leading-relaxed">
                <span className="font-semibold text-slate-100">{item.tamperType}:</span> {item.tamperSummary}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-950/70 border-t border-slate-800 flex flex-wrap items-center gap-2.5">
              <button
                onClick={() => onRunDatasetPixelDiff(item)}
                className="flex-1 py-2 px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <ScanSearch className="w-4 h-4" />
                Run Pixel-Diff Scan
              </button>
              <button
                onClick={() => onRunDatasetSingleEla(item)}
                className="flex-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Cpu className="w-4 h-4 text-amber-400" />
                Single-Doc AI ELA
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
