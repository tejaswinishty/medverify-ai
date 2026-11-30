import { useEffect, useState } from 'react';
import {
  UploadCloud,
  ScanSearch,
  Cpu,
  AlertTriangle,
  CheckCircle2,
  Printer,
  Save,
  MapPin,
  FileCheck2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { api } from '../api.js';
import DiffViewer from './DiffViewer.jsx';

export default function ScannerView({
  datasetItems,
  initialRequest,
  officer,
  onCaseSaved,
}) {
  const [scanMode, setScanMode] = useState('pixel-diff'); // 'pixel-diff' | 'single-ela'
  const [selectedDatasetId, setSelectedDatasetId] = useState(datasetItems[0]?.id || '');
  const [origFile, setOrigFile] = useState(null);
  const [suspectFile, setSuspectFile] = useState(null);
  const [origPreview, setOrigPreview] = useState('');
  const [suspectPreview, setSuspectPreview] = useState('');
  const [threshold, setThreshold] = useState(24);
  const [sensitivity, setSensitivity] = useState(65);
  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState('Hospital Billing Invoice');

  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null); // { caseRecord, analysis }
  const [selectedRegionId, setSelectedRegionId] = useState(null);

  const [officerStatus, setOfficerStatus] = useState('Pending Review');
  const [officerNotes, setOfficerNotes] = useState('');
  const [savingCase, setSavingCase] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  // Handle direct "Inspect / Scan" triggers from Dataset or Dashboard
  useEffect(() => {
    if (!initialRequest) return;
    const { mode, datasetId } = initialRequest;
    setScanMode(mode || 'pixel-diff');
    setSelectedDatasetId(datasetId || '');
    setOrigFile(null);
    setSuspectFile(null);
    setOrigPreview('');
    setSuspectPreview('');
    if (datasetId) {
      executeScan(mode || 'pixel-diff', datasetId, null, null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRequest]);

  function handleFileSelect(role, file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (role === 'original') {
        setOrigFile(file);
        setOrigPreview(String(reader.result));
        setSelectedDatasetId('');
      } else {
        setSuspectFile(file);
        setSuspectPreview(String(reader.result));
        if (origFile) setSelectedDatasetId('');
      }
    };
    reader.readAsDataURL(file);
  }

  async function executeScan(
    modeOverride = scanMode,
    datasetOverride = selectedDatasetId,
    origOverride = origFile,
    suspectOverride = suspectFile
  ) {
    setError('');
    setSaveMessage('');
    setScanning(true);

    try {
      const formData = new FormData();
      if (docTitle.trim()) formData.append('title', docTitle.trim());
      formData.append('category', docCategory);

      let response;
      if (modeOverride === 'pixel-diff') {
        formData.append('threshold', String(threshold));
        if (origOverride && suspectOverride) {
          formData.append('original', origOverride);
          formData.append('suspect', suspectOverride);
        } else if (datasetOverride && suspectOverride) {
          formData.append('originalDatasetId', datasetOverride);
          formData.append('suspect', suspectOverride);
        } else if (datasetOverride) {
          formData.append('datasetId', datasetOverride);
        } else {
          throw new Error('Upload both Original and Suspect documents, or choose a Healthcare Dataset pair.');
        }
        response = await api.scanPixelDiff(formData);
      } else {
        formData.append('sensitivity', String(sensitivity));
        if (suspectOverride) {
          formData.append('suspect', suspectOverride);
        } else if (datasetOverride) {
          formData.append('datasetId', datasetOverride);
        } else {
          throw new Error('Upload a document image or choose a Healthcare Dataset sample to scan.');
        }
        response = await api.scanSingle(formData);
      }

      setResult(response);
      setSelectedRegionId(response.analysis.regions[0]?.id || null);
      setOfficerStatus(response.caseRecord.officerStatus);
      setOfficerNotes(response.caseRecord.officerNotes || '');
      if (onCaseSaved) onCaseSaved();
    } catch (err) {
      setError(err.message || 'Scan failed.');
    } finally {
      setScanning(false);
    }
  }

  async function handleSaveDisposition() {
    if (!result?.caseRecord?.caseId) return;
    setSavingCase(true);
    setSaveMessage('');
    try {
      const { caseRecord } = await api.updateCase(result.caseRecord.caseId, {
        officerStatus,
        officerNotes,
      });
      setResult((prev) => (prev ? { ...prev, caseRecord } : prev));
      setSaveMessage('Officer disposition saved to Audit Queue.');
      if (onCaseSaved) onCaseSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingCase(false);
    }
  }

  const activeDatasetSample = datasetItems.find((d) => d.id === selectedDatasetId);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Forensic Document Scanner &amp; Diff Lab
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Upload healthcare documents or load a dataset record to detect pixel tampering, localize forged zones, and inspect differences.
          </p>
        </div>

        {/* Mode Toggle */}
        <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800 self-start">
          <button
            type="button"
            onClick={() => setScanMode('pixel-diff')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              scanMode === 'pixel-diff'
                ? 'bg-cyan-500 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <ScanSearch className="w-4 h-4" />
            Pixel-Diff (Original vs. Suspect)
          </button>
          <button
            type="button"
            onClick={() => setScanMode('single-ela')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              scanMode === 'single-ela'
                ? 'bg-amber-400 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Cpu className="w-4 h-4" />
            Single-Doc AI Scan (ELA)
          </button>
        </div>
      </div>

      {/* Upload & Dataset Config Panel */}
      <div className="no-print rounded-2xl bg-slate-900/85 border border-slate-800 p-5 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Quick-Load from Healthcare Dataset
            </label>
            <select
              value={selectedDatasetId}
              onChange={(e) => {
                setSelectedDatasetId(e.target.value);
                setOrigFile(null);
                setSuspectFile(null);
                setOrigPreview('');
                setSuspectPreview('');
              }}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
            >
              <option value="">-- Custom Uploaded Documents Only --</option>
              {datasetItems.map((item) => (
                <option key={item.id} value={item.id}>
                  [{item.expectedVerdict}] {item.id} — {item.title}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-4">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Case Title (Optional)
            </label>
            <input
              type="text"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder={activeDatasetSample ? activeDatasetSample.title : 'e.g., ER Claim #99210 Audit'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="lg:col-span-3">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Document Type
            </label>
            <select
              value={docCategory}
              onChange={(e) => setDocCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
            >
              <option>Hospital Billing Invoice</option>
              <option>Health Insurance Claim</option>
              <option>Medical Prescription</option>
              <option>Diagnostic Lab Report</option>
              <option>Discharge Summary</option>
            </select>
          </div>
        </div>

        {/* Upload Dropzones */}
        <div className={`grid grid-cols-1 ${scanMode === 'pixel-diff' ? 'md:grid-cols-2' : ''} gap-4`}>
          {scanMode === 'pixel-diff' && (
            <label className="group block rounded-2xl border-2 border-dashed border-slate-700 hover:border-emerald-400/60 bg-slate-950/60 p-4 transition cursor-pointer">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/bmp"
                className="hidden"
                onChange={(e) => handleFileSelect('original', e.target.files?.[0])}
              />
              <div className="flex items-center gap-4">
                <div className="w-16 h-20 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center overflow-hidden shrink-0">
                  {origPreview || activeDatasetSample?.originalUrl ? (
                    <img
                      src={origPreview || activeDatasetSample.originalUrl}
                      alt="Original preview"
                      className="w-full h-full object-cover object-top bg-white"
                    />
                  ) : (
                    <UploadCloud className="w-6 h-6 text-emerald-400" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-mono font-bold text-emerald-400">
                    1. ORIGINAL REFERENCE DOCUMENT
                  </div>
                  <div className="text-sm font-medium text-slate-200 truncate mt-1">
                    {origFile
                      ? origFile.name
                      : activeDatasetSample
                      ? `Dataset: ${activeDatasetSample.id}-original.png`
                      : 'Click to upload Original PNG/JPG'}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Baseline authentic hospital/claim record for pixel comparison
                  </div>
                </div>
              </div>
            </label>
          )}

          <label className="group block rounded-2xl border-2 border-dashed border-slate-700 hover:border-rose-400/60 bg-slate-950/60 p-4 transition cursor-pointer">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/bmp"
              className="hidden"
              onChange={(e) => handleFileSelect('suspect', e.target.files?.[0])}
            />
            <div className="flex items-center gap-4">
              <div className="w-16 h-20 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center overflow-hidden shrink-0">
                {suspectPreview || activeDatasetSample?.suspectUrl ? (
                  <img
                    src={suspectPreview || activeDatasetSample.suspectUrl}
                    alt="Suspect preview"
                    className="w-full h-full object-cover object-top bg-white"
                  />
                ) : (
                  <UploadCloud className="w-6 h-6 text-rose-400" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-mono font-bold text-rose-400">
                  {scanMode === 'pixel-diff' ? '2. SUSPECT / SUBMITTED DOCUMENT' : 'UPLOAD SUSPECT DOCUMENT'}
                </div>
                <div className="text-sm font-medium text-slate-200 truncate mt-1">
                  {suspectFile
                    ? suspectFile.name
                    : activeDatasetSample
                    ? `Dataset: ${activeDatasetSample.id}-suspect.png`
                    : 'Click to upload Suspect PNG/JPG'}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Submitted claim/bill/Rx to inspect for tampered regions
                </div>
              </div>
            </div>
          </label>
        </div>

        {/* Sensitivity + Scan CTA */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-800">
          <div className="flex items-center gap-4">
            {scanMode === 'pixel-diff' ? (
              <label className="flex items-center gap-3 text-xs text-slate-300">
                <span className="font-semibold">Pixel Delta Threshold:</span>
                <input
                  type="range"
                  min="8"
                  max="70"
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value))}
                  className="w-32 accent-cyan-400"
                />
                <span className="font-mono px-2 py-0.5 rounded bg-slate-800 text-cyan-300">
                  {threshold} RGB
                </span>
              </label>
            ) : (
              <label className="flex items-center gap-3 text-xs text-slate-300">
                <span className="font-semibold">AI ELA Sensitivity:</span>
                <input
                  type="range"
                  min="35"
                  max="90"
                  value={sensitivity}
                  onChange={(e) => setSensitivity(Number(e.target.value))}
                  className="w-32 accent-amber-400"
                />
                <span className="font-mono px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                  {sensitivity}%
                </span>
              </label>
            )}
          </div>

          <button
            type="button"
            disabled={scanning}
            onClick={() => executeScan()}
            className="px-6 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-bold text-sm transition cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20"
          >
            <Sparkles className="w-4 h-4" />
            {scanning ? 'Scanning Pixels & Localizing...' : 'Scan & Detect Tampered Parts'}
          </button>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
            {error}
          </div>
        )}
      </div>

      {/* Scan Results Section */}
      {result && (
        <div className="space-y-6">
          {/* Print-only Header */}
          <div className="hidden print-only border-b-2 border-slate-800 pb-4 mb-4">
            <div className="text-xl font-bold">MEDVERIFY AI — HEALTHCARE FORENSIC AUDIT REPORT</div>
            <div className="text-xs font-mono mt-1">
              Case: {result.caseRecord.caseId} | Reviewing Officer: {officer?.name} ({officer?.badge}) | Generated:{' '}
              {new Date().toLocaleString()}
            </div>
          </div>

          {/* Verdict Banner */}
          <div
            className={`print-surface p-5 rounded-2xl border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
              result.analysis.verdict === 'TAMPERED'
                ? 'bg-rose-950/30 border-rose-500/40'
                : result.analysis.verdict === 'SUSPICIOUS'
                ? 'bg-amber-950/30 border-amber-500/40'
                : 'bg-emerald-950/30 border-emerald-500/40'
            }`}
          >
            <div className="flex items-start gap-4">
              <div
                className={`p-3 rounded-2xl border shrink-0 ${
                  result.analysis.verdict === 'TAMPERED'
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                    : result.analysis.verdict === 'SUSPICIOUS'
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                    : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                }`}
              >
                {result.analysis.verdict === 'AUTHENTIC' ? (
                  <CheckCircle2 className="w-7 h-7" />
                ) : (
                  <AlertTriangle className="w-7 h-7" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-900/90 text-cyan-300 border border-slate-700">
                    {result.caseRecord.caseId}
                  </span>
                  <span className="text-lg font-bold tracking-tight text-white">
                    VERDICT: {result.analysis.verdict}
                  </span>
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-900/80 text-slate-300">
                    {result.analysis.mode === 'pixel-diff' ? 'PIXEL-DIFF ENGINE' : 'SINGLE-DOC AI ELA'}
                  </span>
                </div>
                <p className="text-sm text-slate-200 mt-1.5 leading-relaxed">{result.analysis.summary}</p>
              </div>
            </div>

            {/* Key Forensic Metrics */}
            <div className="grid grid-cols-4 gap-3 shrink-0">
              <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-center">
                <div className="text-[10px] text-slate-400 uppercase">Tamper Risk</div>
                <div className="text-lg font-mono font-bold text-rose-400">{result.analysis.tamperScore}%</div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-center">
                <div className="text-[10px] text-slate-400 uppercase">Tampered Area</div>
                <div className="text-lg font-mono font-bold text-amber-300">
                  {result.analysis.metrics.changedPercent}%
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-center">
                <div className="text-[10px] text-slate-400 uppercase">Altered Pixels</div>
                <div className="text-lg font-mono font-bold text-cyan-300">
                  {result.analysis.metrics.changedPixels.toLocaleString()}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-center">
                <div className="text-[10px] text-slate-400 uppercase">Parts Flagged</div>
                <div className="text-lg font-mono font-bold text-white">
                  {result.analysis.regions.length}
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Diff Viewer + Region Breakdown */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-8">
              <DiffViewer
                analysis={result.analysis}
                selectedRegionId={selectedRegionId}
                onSelectRegion={setSelectedRegionId}
              />
            </div>

            {/* Right Sidebar: Tampered Parts + Officer Disposition */}
            <div className="xl:col-span-4 space-y-5">
              {/* Detected Tampered Regions List */}
              <div className="print-surface rounded-2xl bg-slate-900/85 border border-slate-800 p-4">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-1">
                  <MapPin className="w-4 h-4 text-rose-400" />
                  Tampered Document Parts ({result.analysis.regions.length})
                </h3>
                <p className="text-xs text-slate-400 mb-3">
                  Click any localized zone to highlight it on the document or inspect its magnified diff.
                </p>

                {result.analysis.regions.length === 0 ? (
                  <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 flex items-center gap-2">
                    <FileCheck2 className="w-4 h-4 shrink-0" />
                    No tampered regions detected across document grid.
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                    {result.analysis.regions.map((r) => {
                      const active = r.id === selectedRegionId;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setSelectedRegionId(r.id)}
                          className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                            active
                              ? 'bg-rose-500/12 border-rose-500/50'
                              : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-mono font-bold text-rose-300">{r.id}</span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                r.severity === 'CRITICAL'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : r.severity === 'HIGH'
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : 'bg-cyan-500/20 text-cyan-300'
                              }`}
                            >
                              {r.severity}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-white mt-1">{r.zoneLabel}</div>
                          <div className="grid grid-cols-3 gap-1 text-[11px] font-mono text-slate-400 mt-2">
                            <span>Px: {r.pixelCount}</span>
                            <span>ΔAvg: {r.avgDelta}</span>
                            <span>Peak: {r.peakDelta}</span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-500 mt-1">
                            Box: ({r.x}, {r.y}) • {r.width}×{r.height}px
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Cryptographic Hashes */}
              <div className="print-surface rounded-2xl bg-slate-900/85 border border-slate-800 p-4 space-y-2 text-xs">
                <div className="font-semibold text-white">Cryptographic Chain of Custody</div>
                {result.analysis.hashes.originalSha256 && (
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase">Original SHA-256</div>
                    <div className="font-mono text-[11px] text-emerald-300 break-all">
                      {result.analysis.hashes.originalSha256}
                    </div>
                  </div>
                )}
                <div>
                  <div className="text-[10px] text-slate-500 uppercase">Suspect SHA-256</div>
                  <div className="font-mono text-[11px] text-rose-300 break-all">
                    {result.analysis.hashes.suspectSha256}
                  </div>
                </div>
              </div>

              {/* Officer Disposition & Print Report */}
              <div className="print-surface rounded-2xl bg-slate-900/85 border border-slate-800 p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <ShieldAlert className="w-4 h-4 text-cyan-400" />
                  Officer Case Disposition
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Official Status</label>
                  <select
                    value={officerStatus}
                    onChange={(e) => setOfficerStatus(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                  >
                    <option>Pending Review</option>
                    <option>Confirmed Fraud</option>
                    <option>Escalated to SIU</option>
                    <option>Cleared / Authentic</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Investigator Notes</label>
                  <textarea
                    rows={3}
                    value={officerNotes}
                    onChange={(e) => setOfficerNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                  />
                </div>

                {saveMessage && (
                  <div className="text-xs text-emerald-400 font-medium">{saveMessage}</div>
                )}

                <div className="no-print flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={savingCase}
                    onClick={handleSaveDisposition}
                    className="flex-1 py-2 px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingCase ? 'Saving...' : 'Save Verdict'}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print Report
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
