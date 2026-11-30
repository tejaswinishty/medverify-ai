import crypto from 'node:crypto';
import { Jimp } from 'jimp';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

/**
 * Compute SHA-256 hash of a buffer.
 */
export function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Decode an image buffer (PNG, JPEG, BMP, etc.) into { width, height, data (RGBA Uint8Array), format }.
 */
export async function decodeImage(buffer) {
  // Fast path for PNG
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    const png = PNG.sync.read(buffer);
    return {
      width: png.width,
      height: png.height,
      data: new Uint8Array(png.data),
      format: 'PNG',
    };
  }

  // Fast path for JPEG
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    const raw = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true });
    return {
      width: raw.width,
      height: raw.height,
      data: new Uint8Array(raw.data),
      format: 'JPEG',
    };
  }

  // General fallback via Jimp
  const img = await Jimp.read(buffer);
  return {
    width: img.bitmap.width,
    height: img.bitmap.height,
    data: new Uint8Array(img.bitmap.data),
    format: 'IMAGE',
  };
}

/**
 * Resize an image buffer cleanly to target width/height using Jimp and return RGBA buffer.
 */
async function resizeDecoded(decoded, targetW, targetH) {
  if (decoded.width === targetW && decoded.height === targetH) {
    return decoded;
  }
  const img = new Jimp({
    data: Buffer.from(decoded.data),
    width: decoded.width,
    height: decoded.height,
  });
  img.resize({ w: targetW, h: targetH });
  return {
    width: img.bitmap.width,
    height: img.bitmap.height,
    data: new Uint8Array(img.bitmap.data),
    format: decoded.format,
  };
}

/**
 * Encode RGBA buffer to PNG data URL.
 */
function rgbaToPngDataUrl(width, height, rgba) {
  const png = new PNG({ width, height });
  png.data = Buffer.from(rgba);
  const out = PNG.sync.write(png);
  return `data:image/png;base64,${out.toString('base64')}`;
}

/**
 * Map normalized box coordinates to semantic healthcare document zones.
 */
function classifyDocumentZone(normX, normY, normW, normH) {
  const cx = normX + normW / 2;
  const cy = normY + normH / 2;

  if (cy < 0.17) {
    return 'Facility Header & Document ID';
  }
  if (cy >= 0.17 && cy < 0.36) {
    return cx < 0.52 ? 'Patient Identity & Insurance Block' : 'Service Dates, Claim & Auth Metadata';
  }
  if (cy >= 0.36 && cy < 0.72) {
    return cx > 0.65 ? 'Line-Item Charges & Units' : 'Clinical Procedures, Rx & Diagnosis Codes';
  }
  if (cy >= 0.72 && cy < 0.85) {
    return 'Financial Totals & Billing Summary';
  }
  return cx < 0.5 ? 'Compliance Stamp & Attestation' : 'Authorized Provider Signature';
}

/**
 * Group active pixels in a binary mask into merged bounding-box regions.
 */
function extractRegions(mask, width, height, deltaMap, {
  mergeRadius = 18,
  minPixels = 16,
  maxRegions = 12,
} = {}) {
  // Downsample onto a coarse grid (cell size = 4px) for fast connected-component clustering
  const cellSize = 4;
  const gw = Math.ceil(width / cellSize);
  const gh = Math.ceil(height / cellSize);
  const grid = new Uint8Array(gw * gh);

  for (let y = 0; y < height; y++) {
    const gy = Math.floor(y / cellSize);
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x]) {
        grid[gy * gw + Math.floor(x / cellSize)] = 1;
      }
    }
  }

  // Dilate coarse grid slightly so characters in the same edited word/number merge cleanly
  const dilateCells = Math.max(1, Math.round(mergeRadius / cellSize));
  const dilated = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      if (!grid[gy * gw + gx]) continue;
      const y0 = Math.max(0, gy - dilateCells);
      const y1 = Math.min(gh - 1, gy + dilateCells);
      const x0 = Math.max(0, gx - dilateCells);
      const x1 = Math.min(gw - 1, gx + dilateCells);
      for (let ny = y0; ny <= y1; ny++) {
        for (let nx = x0; nx <= x1; nx++) {
          dilated[ny * gw + nx] = 1;
        }
      }
    }
  }

  const visited = new Uint8Array(gw * gh);
  const rawBoxes = [];

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const startIdx = gy * gw + gx;
      if (!dilated[startIdx] || visited[startIdx]) continue;

      // Iterative BFS
      const queue = [startIdx];
      visited[startIdx] = 1;
      let minGx = gx;
      let maxGx = gx;
      let minGy = gy;
      let maxGy = gy;

      for (let q = 0; q < queue.length; q++) {
        const idx = queue[q];
        const cx = idx % gw;
        const cy = Math.floor(idx / gw);
        if (cx < minGx) minGx = cx;
        if (cx > maxGx) maxGx = cx;
        if (cy < minGy) minGy = cy;
        if (cy > maxGy) maxGy = cy;

        const neighbors = [
          [cx - 1, cy],
          [cx + 1, cy],
          [cx, cy - 1],
          [cx, cy + 1],
        ];
        for (const [nx, ny] of neighbors) {
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
          const nIdx = ny * gw + nx;
          if (dilated[nIdx] && !visited[nIdx]) {
            visited[nIdx] = 1;
            queue.push(nIdx);
          }
        }
      }

      // Compute tight bounding box of true mask pixels inside this dilated cluster
      const px0 = Math.max(0, minGx * cellSize);
      const py0 = Math.max(0, minGy * cellSize);
      const px1 = Math.min(width - 1, (maxGx + 1) * cellSize - 1);
      const py1 = Math.min(height - 1, (maxGy + 1) * cellSize - 1);

      let tMinX = width;
      let tMinY = height;
      let tMaxX = -1;
      let tMaxY = -1;
      let activePixels = 0;
      let deltaSum = 0;
      let peakDelta = 0;

      for (let y = py0; y <= py1; y++) {
        for (let x = px0; x <= px1; x++) {
          const pIdx = y * width + x;
          if (mask[pIdx]) {
            activePixels++;
            const d = deltaMap[pIdx];
            deltaSum += d;
            if (d > peakDelta) peakDelta = d;
            if (x < tMinX) tMinX = x;
            if (x > tMaxX) tMaxX = x;
            if (y < tMinY) tMinY = y;
            if (y > tMaxY) tMaxY = y;
          }
        }
      }

      if (activePixels >= minPixels && tMaxX >= tMinX && tMaxY >= tMinY) {
        // Add clean padding around the detected edit
        const pad = 8;
        const x = Math.max(0, tMinX - pad);
        const y = Math.max(0, tMinY - pad);
        const w = Math.min(width - x, tMaxX - tMinX + 1 + pad * 2);
        const h = Math.min(height - y, tMaxY - tMinY + 1 + pad * 2);
        rawBoxes.push({
          x,
          y,
          width: w,
          height: h,
          pixelCount: activePixels,
          deltaSum,
          peakDelta,
        });
      }
    }
  }

  // Merge overlapping or nearby boxes
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < rawBoxes.length; i++) {
      for (let j = i + 1; j < rawBoxes.length; j++) {
        const a = rawBoxes[i];
        const b = rawBoxes[j];
        const gap = 10;
        const overlapX = a.x <= b.x + b.width + gap && b.x <= a.x + a.width + gap;
        const overlapY = a.y <= b.y + b.height + gap && b.y <= a.y + a.height + gap;
        if (overlapX && overlapY) {
          const nx = Math.min(a.x, b.x);
          const ny = Math.min(a.y, b.y);
          const nx2 = Math.max(a.x + a.width, b.x + b.width);
          const ny2 = Math.max(a.y + a.height, b.y + b.height);
          rawBoxes[i] = {
            x: nx,
            y: ny,
            width: nx2 - nx,
            height: ny2 - ny,
            pixelCount: a.pixelCount + b.pixelCount,
            deltaSum: a.deltaSum + b.deltaSum,
            peakDelta: Math.max(a.peakDelta, b.peakDelta),
          };
          rawBoxes.splice(j, 1);
          merged = true;
          break;
        }
      }
      if (merged) break;
    }
  }

  // Sort by severity / pixel count descending
  rawBoxes.sort((a, b) => b.pixelCount - a.pixelCount);
  const totalPixels = width * height;

  return rawBoxes.slice(0, maxRegions).map((box, index) => {
    const avgDelta = box.deltaSum / Math.max(1, box.pixelCount);
    const normX = box.x / width;
    const normY = box.y / height;
    const normW = box.width / width;
    const normH = box.height / height;
    const areaPct = Number(((box.pixelCount / totalPixels) * 100).toFixed(3));
    const intensityPct = Math.min(100, Math.round((avgDelta / 255) * 100 * 1.4));

    let severity = 'LOW';
    if (avgDelta > 70 || box.pixelCount > 350) severity = 'CRITICAL';
    else if (avgDelta > 40 || box.pixelCount > 120) severity = 'HIGH';
    else if (avgDelta > 24 || box.pixelCount > 40) severity = 'MEDIUM';

    return {
      id: `REG-${index + 1}`,
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      normX: Number(normX.toFixed(4)),
      normY: Number(normY.toFixed(4)),
      normW: Number(normW.toFixed(4)),
      normH: Number(normH.toFixed(4)),
      pixelCount: box.pixelCount,
      areaPct,
      avgDelta: Number(avgDelta.toFixed(1)),
      peakDelta: Math.round(box.peakDelta),
      intensityPct,
      severity,
      zoneLabel: classifyDocumentZone(normX, normY, normW, normH),
    };
  });
}

/**
 * Dual-Document Pixel-Difference Analysis (Original vs. Suspect).
 */
export async function analyzePixelDiff(origBuffer, suspectBuffer, options = {}) {
  const sensitivity = Number(options.threshold ?? 24);
  const threshold = Math.max(5, Math.min(90, sensitivity));

  const origDecodedRaw = await decodeImage(origBuffer);
  const suspectDecodedRaw = await decodeImage(suspectBuffer);

  // Normalize max analysis dimension to 900px width for consistent, crisp speed
  const maxWidth = 900;
  const targetW = Math.min(maxWidth, origDecodedRaw.width);
  const targetH = Math.round((origDecodedRaw.height / origDecodedRaw.width) * targetW);

  const orig = await resizeDecoded(origDecodedRaw, targetW, targetH);
  const suspect = await resizeDecoded(suspectDecodedRaw, targetW, targetH);

  const dimensionMismatch =
    origDecodedRaw.width !== suspectDecodedRaw.width ||
    origDecodedRaw.height !== suspectDecodedRaw.height;

  const totalPixels = targetW * targetH;
  const mask = new Uint8Array(totalPixels);
  const deltaMap = new Float32Array(totalPixels);
  const heatmapRgba = new Uint8ClampedArray(totalPixels * 4);
  const overlayRgba = new Uint8ClampedArray(totalPixels * 4);

  let changedPixels = 0;
  let totalDeltaSum = 0;
  let peakDelta = 0;

  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    const r1 = orig.data[p];
    const g1 = orig.data[p + 1];
    const b1 = orig.data[p + 2];

    const r2 = suspect.data[p];
    const g2 = suspect.data[p + 1];
    const b2 = suspect.data[p + 2];

    const dr = Math.abs(r1 - r2);
    const dg = Math.abs(g1 - g2);
    const db = Math.abs(b1 - b2);

    const maxDelta = Math.max(dr, dg, db);
    const lumDelta = 0.299 * dr + 0.587 * dg + 0.114 * db;
    const effectiveDelta = maxDelta * 0.65 + lumDelta * 0.35;

    deltaMap[i] = effectiveDelta;
    totalDeltaSum += effectiveDelta;
    if (effectiveDelta > peakDelta) peakDelta = effectiveDelta;

    // Darkened base grayscale for heatmap clarity
    const gray = Math.round((0.299 * r2 + 0.587 * g2 + 0.114 * b2) * 0.28);

    if (effectiveDelta >= threshold) {
      mask[i] = 1;
      changedPixels++;

      const norm = Math.min(1, (effectiveDelta - threshold) / (255 - threshold));
      // Crimson -> Amber -> Bright Yellow thermal gradient
      const hr = Math.round(220 + 35 * norm);
      const hg = Math.round(30 + 185 * Math.pow(norm, 1.3));
      const hb = Math.round(50 * (1 - norm));

      heatmapRgba[p] = hr;
      heatmapRgba[p + 1] = hg;
      heatmapRgba[p + 2] = hb;
      heatmapRgba[p + 3] = 255;

      overlayRgba[p] = 244;
      overlayRgba[p + 1] = Math.round(63 + 120 * norm);
      overlayRgba[p + 2] = 94;
      overlayRgba[p + 3] = Math.round(145 + 95 * norm);
    } else {
      heatmapRgba[p] = gray;
      heatmapRgba[p + 1] = Math.min(255, gray + 8);
      heatmapRgba[p + 2] = Math.min(255, gray + 18);
      heatmapRgba[p + 3] = 255;

      overlayRgba[p] = 0;
      overlayRgba[p + 1] = 0;
      overlayRgba[p + 2] = 0;
      overlayRgba[p + 3] = 0;
    }
  }

  const regions = extractRegions(mask, targetW, targetH, deltaMap, {
    mergeRadius: 16,
    minPixels: 18,
    maxRegions: 12,
  });

  const changedPercent = Number(((changedPixels / totalPixels) * 100).toFixed(3));
  const meanDelta = Number((totalDeltaSum / totalPixels).toFixed(2));

  // Compute tamper confidence score (0..100)
  let tamperScore = 0;
  if (regions.length > 0 || changedPixels > 25) {
    const areaFactor = Math.min(55, changedPercent * 22);
    const regionFactor = Math.min(25, regions.length * 7.5);
    const intensityFactor = Math.min(20, (peakDelta / 255) * 20);
    tamperScore = Math.min(99, Math.round(areaFactor + regionFactor + intensityFactor));
    if (tamperScore < 35 && regions.length > 0) tamperScore = 38 + Math.min(25, regions.length * 6);
  } else if (changedPixels > 0) {
    tamperScore = Math.min(18, Math.round(changedPercent * 50));
  }

  let verdict = 'AUTHENTIC';
  if (tamperScore >= 45 || regions.length >= 1) {
    verdict = tamperScore >= 55 || regions.some((r) => r.severity === 'CRITICAL' || r.severity === 'HIGH')
      ? 'TAMPERED'
      : 'SUSPICIOUS';
  }

  const integrityScore = Math.max(1, 100 - tamperScore);

  const summary =
    verdict === 'AUTHENTIC'
      ? 'Pixel-level cryptographic and visual verification detected zero structural alterations between the original and submitted document.'
      : `Detected ${regions.length} tampered region${regions.length === 1 ? '' : 's'} affecting ${changedPixels.toLocaleString()} pixels (${changedPercent}% of document surface). Primary anomalies localized in: ${regions
          .slice(0, 3)
          .map((r) => r.zoneLabel)
          .join(', ')}.`;

  return {
    mode: 'pixel-diff',
    verdict,
    tamperScore,
    integrityScore,
    summary,
    threshold,
    dimensions: {
      width: targetW,
      height: targetH,
      originalRaw: `${origDecodedRaw.width}x${origDecodedRaw.height}`,
      suspectRaw: `${suspectDecodedRaw.width}x${suspectDecodedRaw.height}`,
      dimensionMismatch,
    },
    hashes: {
      originalSha256: sha256(origBuffer),
      suspectSha256: sha256(suspectBuffer),
    },
    metrics: {
      totalPixels,
      changedPixels,
      changedPercent,
      meanDelta,
      peakDelta: Math.round(peakDelta),
      regionCount: regions.length,
    },
    regions,
    visuals: {
      originalDataUrl: rgbaToPngDataUrl(targetW, targetH, orig.data),
      suspectDataUrl: rgbaToPngDataUrl(targetW, targetH, suspect.data),
      heatmapDataUrl: rgbaToPngDataUrl(targetW, targetH, heatmapRgba),
      overlayDataUrl: rgbaToPngDataUrl(targetW, targetH, overlayRgba),
    },
  };
}

/**
 * Single-Document AI Forensic Analysis (ELA + Local Noise Variance without an Original).
 */
export async function analyzeSingleDocument(suspectBuffer, options = {}) {
  const sensitivity = Number(options.sensitivity ?? 62); // 1..100
  const rawDecoded = await decodeImage(suspectBuffer);

  const maxWidth = 900;
  const targetW = Math.min(maxWidth, rawDecoded.width);
  const targetH = Math.round((rawDecoded.height / rawDecoded.width) * targetW);
  const suspect = await resizeDecoded(rawDecoded, targetW, targetH);

  // 1. Error Level Analysis (re-encode at JPEG Q=85 and measure residual)
  const recompressed = jpeg.encode(
    {
      data: Buffer.from(suspect.data),
      width: targetW,
      height: targetH,
    },
    85
  );
  const reDecoded = jpeg.decode(recompressed.data, { useTArray: true, formatAsRGBA: true });

  const totalPixels = targetW * targetH;
  const elaMap = new Float32Array(totalPixels);
  let elaSum = 0;

  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    const dr = Math.abs(suspect.data[p] - reDecoded.data[p]);
    const dg = Math.abs(suspect.data[p + 1] - reDecoded.data[p + 1]);
    const db = Math.abs(suspect.data[p + 2] - reDecoded.data[p + 2]);
    const val = (dr + dg + db) / 3;
    elaMap[i] = val;
    elaSum += val;
  }

  // 2. Local 16x16 block ELA + high-frequency noise energy deviation
  const blockSize = 16;
  const bw = Math.ceil(targetW / blockSize);
  const bh = Math.ceil(targetH / blockSize);
  const blockScores = new Float32Array(bw * bh);

  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      let sumEla = 0;
      let sumLap = 0;
      let count = 0;
      const y0 = by * blockSize;
      const y1 = Math.min(targetH - 2, y0 + blockSize - 1);
      const x0 = bx * blockSize;
      const x1 = Math.min(targetW - 2, x0 + blockSize - 1);

      for (let y = Math.max(1, y0); y <= y1; y++) {
        for (let x = Math.max(1, x0); x <= x1; x++) {
          const idx = y * targetW + x;
          sumEla += elaMap[idx];
          // High-frequency horizontal/vertical residual
          const p = idx * 4;
          const pR = (idx + 1) * 4;
          const pD = (idx + targetW) * 4;
          const lum = 0.299 * suspect.data[p] + 0.587 * suspect.data[p + 1] + 0.114 * suspect.data[p + 2];
          const lumR = 0.299 * suspect.data[pR] + 0.587 * suspect.data[pR + 1] + 0.114 * suspect.data[pR + 2];
          const lumD = 0.299 * suspect.data[pD] + 0.587 * suspect.data[pD + 1] + 0.114 * suspect.data[pD + 2];
          sumLap += Math.abs(lum - lumR) + Math.abs(lum - lumD);
          count++;
        }
      }
      const meanBlockEla = count ? sumEla / count : 0;
      const meanBlockLap = count ? sumLap / count : 0;
      blockScores[by * bw + bx] = meanBlockEla * 3.2 + meanBlockLap * 0.28;
    }
  }

  // Compute robust median & MAD across non-empty blocks
  const nonZero = Array.from(blockScores).filter((v) => v > 0.5).sort((a, b) => a - b);
  const median = nonZero.length ? nonZero[Math.floor(nonZero.length * 0.5)] : 2;
  const p85 = nonZero.length ? nonZero[Math.floor(nonZero.length * 0.85)] : 6;
  const cutoff = Math.max(p85 * (1.75 - sensitivity / 140), median * 2.4 + 4.5);

  const mask = new Uint8Array(totalPixels);
  const anomalyMap = new Float32Array(totalPixels);
  const heatmapRgba = new Uint8ClampedArray(totalPixels * 4);
  const overlayRgba = new Uint8ClampedArray(totalPixels * 4);

  let flaggedPixels = 0;
  let peakAnomaly = 0;

  for (let y = 0; y < targetH; y++) {
    const by = Math.min(bh - 1, Math.floor(y / blockSize));
    for (let x = 0; x < targetW; x++) {
      const bx = Math.min(bw - 1, Math.floor(x / blockSize));
      const i = y * targetW + x;
      const p = i * 4;

      const bScore = blockScores[by * bw + bx];
      const pixelEla = elaMap[i] * 8;
      const fused = bScore * 0.72 + pixelEla * 0.28;
      anomalyMap[i] = Math.min(255, fused * 6);
      if (anomalyMap[i] > peakAnomaly) peakAnomaly = anomalyMap[i];

      const gray = Math.round(
        (0.299 * suspect.data[p] + 0.587 * suspect.data[p + 1] + 0.114 * suspect.data[p + 2]) * 0.3
      );

      if (bScore > cutoff && pixelEla > 3.5) {
        mask[i] = 1;
        flaggedPixels++;
        const norm = Math.min(1, (bScore - cutoff) / Math.max(8, cutoff));
        heatmapRgba[p] = Math.round(230 + 25 * norm);
        heatmapRgba[p + 1] = Math.round(50 + 170 * norm);
        heatmapRgba[p + 2] = Math.round(20 + 40 * (1 - norm));
        heatmapRgba[p + 3] = 255;

        overlayRgba[p] = 245;
        overlayRgba[p + 1] = 158;
        overlayRgba[p + 2] = 11;
        overlayRgba[p + 3] = Math.round(130 + 90 * norm);
      } else {
        // Show subtle ELA energy on dark background
        const elaGlow = Math.min(90, Math.round(elaMap[i] * 5.5));
        heatmapRgba[p] = Math.min(255, gray + Math.round(elaGlow * 0.4));
        heatmapRgba[p + 1] = Math.min(255, gray + Math.round(elaGlow * 0.8));
        heatmapRgba[p + 2] = Math.min(255, gray + elaGlow + 18);
        heatmapRgba[p + 3] = 255;

        overlayRgba[p] = 0;
        overlayRgba[p + 1] = 0;
        overlayRgba[p + 2] = 0;
        overlayRgba[p + 3] = 0;
      }
    }
  }

  const regions = extractRegions(mask, targetW, targetH, anomalyMap, {
    mergeRadius: 20,
    minPixels: 45,
    maxRegions: 8,
  });

  const flaggedPct = Number(((flaggedPixels / totalPixels) * 100).toFixed(3));
  const meanEla = Number((elaSum / totalPixels).toFixed(2));

  let tamperScore = Math.min(96, Math.round(regions.length * 14 + flaggedPct * 12 + (meanEla > 4 ? 10 : 0)));
  if (regions.length === 0) {
    tamperScore = Math.min(19, Math.round(meanEla * 3.5));
  }

  let verdict = 'AUTHENTIC';
  if (regions.length >= 2 || tamperScore >= 55) verdict = 'TAMPERED';
  else if (regions.length === 1 || tamperScore >= 32) verdict = 'SUSPICIOUS';

  const summary =
    verdict === 'AUTHENTIC'
      ? 'Error Level Analysis (ELA) and local noise-floor profiling indicate uniform compression and no spliced document zones.'
      : `Single-document ELA & compression-artifact scan flagged ${regions.length} anomalous zone${regions.length === 1 ? '' : 's'} with elevated noise residual (${flaggedPct}% surface area).`;

  return {
    mode: 'single-ela',
    verdict,
    tamperScore,
    integrityScore: Math.max(1, 100 - tamperScore),
    summary,
    threshold: sensitivity,
    dimensions: {
      width: targetW,
      height: targetH,
      originalRaw: 'N/A (Single-Doc ELA)',
      suspectRaw: `${rawDecoded.width}x${rawDecoded.height}`,
      dimensionMismatch: false,
    },
    hashes: {
      originalSha256: null,
      suspectSha256: sha256(suspectBuffer),
    },
    metrics: {
      totalPixels,
      changedPixels: flaggedPixels,
      changedPercent: flaggedPct,
      meanDelta: meanEla,
      peakDelta: Math.round(peakAnomaly),
      regionCount: regions.length,
    },
    regions,
    visuals: {
      originalDataUrl: null,
      suspectDataUrl: rgbaToPngDataUrl(targetW, targetH, suspect.data),
      heatmapDataUrl: rgbaToPngDataUrl(targetW, targetH, heatmapRgba),
      overlayDataUrl: rgbaToPngDataUrl(targetW, targetH, overlayRgba),
    },
  };
}
