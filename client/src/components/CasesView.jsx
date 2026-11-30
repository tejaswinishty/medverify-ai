import { useState } from 'react';
import { Search, ScanSearch, CheckCircle2, AlertTriangle, Save } from 'lucide-react';
import { api } from '../api.js';

export default function CasesView({ cases, onRefreshCases, onInspectDatasetSample }) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [editingId, setEditingId] = useState(null);
  const [draftStatus, setDraftStatus] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = cases.filter((c) => {
    const q = query.trim().toLowerCase();
    const matchesQ =
      !q ||
      c.caseId.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      (c.facility || '').toLowerCase().includes(q) ||
      (c.patientAlias || '').toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'ALL' || c.officerStatus === statusFilter;
    return matchesQ && matchesStatus;
  });

  function startEdit(c) {
    setEditingId(c.caseId);
    setDraftStatus(c.officerStatus);
    setDraftNotes(c.officerNotes || '');
  }

  async function saveEdit(caseId) {
    setSaving(true);
    try {
      await api.updateCase(caseId, { officerStatus: draftStatus, officerNotes: draftNotes });
      setEditingId(null);
      await onRefreshCases();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Investigation Case Queue</h1>
          <p className="text-sm text-slate-400 mt-1">
            Audit trail of all scanned healthcare documents, officer fraud dispositions, and claim exposure deltas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search case, facility, patient..."
              className="pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
          >
            <option value="ALL">All Dispositions</option>
            <option value="Pending Review">Pending Review</option>
            <option value="Confirmed Fraud">Confirmed Fraud</option>
            <option value="Escalated to SIU">Escalated to SIU</option>
            <option value="Cleared / Authentic">Cleared / Authentic</option>
          </select>
        </div>
      </div>

      <div className="space-y-3">
        {filtered.map((c) => {
          const isEditing = editingId === c.caseId;
          const isFlagged = c.verdict === 'TAMPERED' || c.verdict === 'SUSPICIOUS';
          return (
            <div
              key={c.caseId}
              className="p-5 rounded-2xl bg-slate-900/85 border border-slate-800 space-y-3"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono font-bold text-cyan-400">{c.caseId}</span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        isFlagged
                          ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      }`}
                    >
                      {isFlagged ? <AlertTriangle className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                      {c.verdict} ({c.tamperScore}%)
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      {c.officerStatus}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">{c.mode}</span>
                  </div>
                  <h3 className="text-base font-semibold text-white mt-1">{c.title}</h3>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {c.facility} • Patient: {c.patientAlias} • Officer: {c.assignedOfficer} • Regions Flagged:{' '}
                    <span className="font-mono text-slate-200">{c.regionCount}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {c.datasetId && (
                    <button
                      onClick={() => onInspectDatasetSample(c.datasetId)}
                      className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500 hover:text-slate-950 border border-cyan-500/30 text-cyan-300 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
                    >
                      <ScanSearch className="w-3.5 h-3.5" />
                      Open Diff
                    </button>
                  )}
                  <button
                    onClick={() => (isEditing ? setEditingId(null) : startEdit(c))}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
                  >
                    {isEditing ? 'Cancel' : 'Update Status'}
                  </button>
                </div>
              </div>

              {isEditing ? (
                <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Disposition</label>
                      <select
                        value={draftStatus}
                        onChange={(e) => setDraftStatus(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100"
                      >
                        <option>Pending Review</option>
                        <option>Confirmed Fraud</option>
                        <option>Escalated to SIU</option>
                        <option>Cleared / Authentic</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[11px] text-slate-400 mb-1">Investigator Notes</label>
                      <input
                        type="text"
                        value={draftNotes}
                        onChange={(e) => setDraftNotes(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100"
                      />
                    </div>
                  </div>
                  <button
                    disabled={saving}
                    onClick={() => saveEdit(c.caseId)}
                    className="px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Save Disposition'}
                  </button>
                </div>
              ) : (
                <div className="text-xs text-slate-300 bg-slate-950/50 border border-slate-800/80 rounded-xl p-3">
                  {c.officerNotes}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
