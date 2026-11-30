import { useEffect, useRef, useState } from 'react';
import {
  Columns2,
  SlidersHorizontal,
  Flame,
  Layers,
  ZoomIn,
  Eye,
  EyeOff,
  MapPin,
} from 'lucide-react';

function RegionZoomCanvas({ src, region, dims, label, accentClass }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!src || !region || !dims?.width || !dims?.height) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      // Expand crop slightly for surrounding context
      const pad = 22;
      const sx = Math.max(0, region.x - pad);
      const sy = Math.max(0, region.y - pad);
      const sw = Math.min(dims.width - sx, region.width + pad * 2);
      const sh = Math.min(dims.height - sy, region.height + pad * 2);

      const targetW = 360;
      const targetH = Math.max(120, Math.min(260, Math.round((sh / Math.max(1, sw)) * targetW)));
      canvas.width = targetW;
      canvas.height = targetH;

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

      // Draw inner tight box around the tampered area
      const scaleX = targetW / Math.max(1, sw);
      const scaleY = targetH / Math.max(1, sh);
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(
        (region.x - sx) * scaleX,
        (region.y - sy) * scaleY,
        region.width * scaleX,
        region.height * scaleY
      );
    };
    img.src = src;
  }, [src, region, dims]);

  return (
    <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
      <div className={`text-[11px] font-mono font-semibold mb-2 ${accentClass}`}>{label}</div>
      <canvas ref={canvasRef} className="w-full rounded-lg border border-slate-800 bg-white block" />
    </div>
  );
}

function BoundingOverlay({ regions, selectedId, onSelect, showBoxes }) {
  if (!showBoxes || !regions?.length) return null;
  return (
    <div className="absolute inset-0 pointer-events-none">
      {regions.map((r) => {
        const isSelected = r.id === selectedId;
        const borderColor =
          r.severity === 'CRITICAL'
            ? 'border-rose-500 bg-rose-500/12'
            : r.severity === 'HIGH'
            ? 'border-amber-400 bg-amber-400/12'
            : 'border-cyan-400 bg-cyan-400/12';

        return (
          <button
            key={r.id}
            type="button"
            onClick={() => onSelect(r.id)}
            title={`${r.id}: ${r.zoneLabel}`}
            style={{
              left: `${r.normX * 100}%`,
              top: `${r.normY * 100}%`,
              width: `${r.normW * 100}%`,
              height: `${r.normH * 100}%`,
            }}
            className={`pointer-events-auto absolute border-2 rounded-sm transition cursor-pointer ${borderColor} ${
              isSelected ? 'ring-2 ring-white shadow-lg shadow-rose-500/30 z-10' : 'hover:ring-1 hover:ring-white/80'
            }`}
          >
            <span
              className={`absolute -top-5 left-0 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold whitespace-nowrap shadow ${
                isSelected ? 'bg-rose-500 text-white' : 'bg-slate-950/90 text-rose-300 border border-rose-500/40'
              }`}
            >
              {r.id}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export default function DiffViewer({ analysis, selectedRegionId, onSelectRegion }) {
  const hasOriginal = Boolean(analysis?.visuals?.originalDataUrl);
  const [viewMode, setViewMode] = useState(hasOriginal ? 'side-by-side' : 'overlay');
  const [sliderPct, setSliderPct] = useState(50);
  const [showBoxes, setShowBoxes] = useState(true);
  const [overlayOpacity, setOverlayOpacity] = useState(80);
  const [sliderRightSource, setSliderRightSource] = useState('suspect'); // 'suspect' | 'heatmap'

  useEffect(() => {
    setViewMode(analysis?.visuals?.originalDataUrl ? 'side-by-side' : 'overlay');
  }, [analysis]);

  if (!analysis) return null;

  const { visuals, regions, dimensions } = analysis;
  const activeRegion = regions.find((r) => r.id === selectedRegionId) || regions[0] || null;

  const tabs = [
    ...(hasOriginal ? [{ id: 'side-by-side', label: 'Side-by-Side', icon: Columns2 }] : []),
    ...(hasOriginal ? [{ id: 'slider', label: 'Split Slider', icon: SlidersHorizontal }] : []),
    { id: 'overlay', label: 'Tamper Overlay', icon: Layers },
    { id: 'heatmap', label: 'Pixel Heatmap', icon: Flame },
    { id: 'zoom', label: 'Zoomed Part Diff', icon: ZoomIn },
  ];

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-slate-900/90 border border-slate-800">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = viewMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  active
                    ? 'bg-cyan-500 text-slate-950 shadow'
                    : 'bg-slate-950/70 text-slate-300 hover:bg-slate-800 border border-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3">
          {viewMode === 'overlay' && (
            <label className="flex items-center gap-2 text-xs text-slate-400">
              <span>Mask Opacity</span>
              <input
                type="range"
                min="20"
                max="100"
                value={overlayOpacity}
                onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                className="w-24 accent-rose-500"
              />
            </label>
          )}
          <button
            type="button"
            onClick={() => setShowBoxes((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
          >
            {showBoxes ? <Eye className="w-3.5 h-3.5 text-cyan-400" /> : <EyeOff className="w-3.5 h-3.5" />}
            {showBoxes ? 'Boxes On' : 'Boxes Off'}
          </button>
        </div>
      </div>

      {/* View Surface */}
      {viewMode === 'side-by-side' && hasOriginal && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-mono font-bold text-emerald-400">
                ORIGINAL REFERENCE DOCUMENT
              </span>
              <span className="text-[11px] font-mono text-slate-500">{dimensions.originalRaw}</span>
            </div>
            <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-white">
              <img src={visuals.originalDataUrl} alt="Original document" className="w-full h-auto block" />
              <BoundingOverlay
                regions={regions}
                selectedId={activeRegion?.id}
                onSelect={onSelectRegion}
                showBoxes={showBoxes}
              />
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-mono font-bold text-rose-400">
                SUBMITTED / SUSPECT DOCUMENT
              </span>
              <span className="text-[11px] font-mono text-slate-500">{dimensions.suspectRaw}</span>
            </div>
            <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-white">
              <img src={visuals.suspectDataUrl} alt="Suspect document" className="w-full h-auto block" />
              <img
                src={visuals.overlayDataUrl}
                alt="Tamper mask"
                style={{ opacity: 0.45 }}
                className="absolute inset-0 w-full h-full pointer-events-none"
              />
              <BoundingOverlay
                regions={regions}
                selectedId={activeRegion?.id}
                onSelect={onSelectRegion}
                showBoxes={showBoxes}
              />
            </div>
          </div>
        </div>
      )}

      {viewMode === 'slider' && hasOriginal && (
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-mono text-slate-300">
              LEFT: <span className="text-emerald-400 font-bold">ORIGINAL</span> &nbsp;|&nbsp; RIGHT:{' '}
              <span className="text-rose-400 font-bold">
                {sliderRightSource === 'heatmap' ? 'PIXEL HEATMAP' : 'TAMPERED SUSPECT'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSliderRightSource('suspect')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  sliderRightSource === 'suspect' ? 'bg-rose-500 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                Compare Suspect
              </button>
              <button
                type="button"
                onClick={() => setSliderRightSource('heatmap')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  sliderRightSource === 'heatmap' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                Compare Heatmap
              </button>
            </div>
          </div>

          <div className="relative max-w-2xl mx-auto rounded-xl overflow-hidden border border-slate-700 bg-white select-none">
            <img
              src={sliderRightSource === 'heatmap' ? visuals.heatmapDataUrl : visuals.suspectDataUrl}
              alt="Comparison right"
              className="w-full h-auto block"
            />
            <div
              style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
              className="absolute inset-0"
            >
              <img src={visuals.originalDataUrl} alt="Original left" className="w-full h-auto block" />
            </div>

            <BoundingOverlay
              regions={regions}
              selectedId={activeRegion?.id}
              onSelect={onSelectRegion}
              showBoxes={showBoxes}
            />

            {/* Vertical Divider Line */}
            <div
              style={{ left: `${sliderPct}%` }}
              className="absolute top-0 bottom-0 w-0.5 bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.9)] pointer-events-none"
            >
              <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 px-2 py-1 rounded-full bg-cyan-400 text-slate-950 text-[10px] font-mono font-bold shadow">
                ◀ ▶
              </div>
            </div>
          </div>

          <div className="max-w-2xl mx-auto flex items-center gap-3">
            <span className="text-[11px] font-mono text-emerald-400">ORIGINAL</span>
            <input
              type="range"
              min="0"
              max="100"
              value={sliderPct}
              onChange={(e) => setSliderPct(Number(e.target.value))}
              className="flex-1 accent-cyan-400 cursor-ew-resize"
            />
            <span className="text-[11px] font-mono text-rose-400">SUSPECT</span>
          </div>
        </div>
      )}

      {viewMode === 'overlay' && (
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4">
          <div className="text-xs font-mono text-slate-400 mb-2">
            SUSPECT DOCUMENT WITH PIXEL ANOMALY MASK OVERLAY ({regions.length} REGIONS LOCALIZED)
          </div>
          <div className="relative max-w-2xl mx-auto rounded-xl overflow-hidden border border-slate-700 bg-white">
            <img src={visuals.suspectDataUrl} alt="Suspect base" className="w-full h-auto block" />
            <img
              src={visuals.overlayDataUrl}
              alt="Pixel anomaly mask"
              style={{ opacity: overlayOpacity / 100 }}
              className="absolute inset-0 w-full h-full pointer-events-none"
            />
            <BoundingOverlay
              regions={regions}
              selectedId={activeRegion?.id}
              onSelect={onSelectRegion}
              showBoxes={showBoxes}
            />
          </div>
        </div>
      )}

      {viewMode === 'heatmap' && (
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4">
          <div className="flex items-center justify-between text-xs font-mono mb-2">
            <span className="text-amber-300">
              {analysis.mode === 'pixel-diff'
                ? 'THERMAL PIXEL-DIFFERENCE HEATMAP (BRIGHT RED/YELLOW = ALTERED PIXELS)'
                : 'ERROR LEVEL ANALYSIS (ELA) & NOISE ANOMALY HEATMAP'}
            </span>
            <span className="text-slate-400">Peak Delta: {analysis.metrics.peakDelta}</span>
          </div>
          <div className="relative max-w-2xl mx-auto rounded-xl overflow-hidden border border-slate-700 bg-slate-950">
            <img src={visuals.heatmapDataUrl} alt="Forensic heatmap" className="w-full h-auto block" />
            <BoundingOverlay
              regions={regions}
              selectedId={activeRegion?.id}
              onSelect={onSelectRegion}
              showBoxes={showBoxes}
            />
          </div>
        </div>
      )}

      {viewMode === 'zoom' && (
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-4">
          {!activeRegion ? (
            <div className="p-8 text-center text-sm text-emerald-300">
              No tampered regions detected to magnify — document pixel profile matches authentic baseline.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <MapPin className="w-4 h-4 text-rose-400" />
                  <span className="font-mono font-bold text-white">{activeRegion.id}</span>
                  <span className="text-slate-300">{activeRegion.zoneLabel}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {regions.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onSelectRegion(r.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold cursor-pointer ${
                        r.id === activeRegion.id
                          ? 'bg-rose-500 text-white'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {r.id}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {hasOriginal && (
                  <RegionZoomCanvas
                    src={visuals.originalDataUrl}
                    region={activeRegion}
                    dims={dimensions}
                    label="ORIGINAL REGION (ZOOM)"
                    accentClass="text-emerald-400"
                  />
                )}
                <RegionZoomCanvas
                  src={visuals.suspectDataUrl}
                  region={activeRegion}
                  dims={dimensions}
                  label="TAMPERED / SUSPECT (ZOOM)"
                  accentClass="text-rose-400"
                />
                <RegionZoomCanvas
                  src={visuals.heatmapDataUrl}
                  region={activeRegion}
                  dims={dimensions}
                  label="PIXEL DIFFERENCE MAP (ZOOM)"
                  accentClass="text-amber-400"
                />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
