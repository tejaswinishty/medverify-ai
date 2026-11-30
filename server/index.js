import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import multer from 'multer';
import { requireOfficer, signToken, verifyPassword } from './lib/auth.js';
import { analyzePixelDiff, analyzeSingleDocument } from './lib/forensics.js';
import {
  addOrUpdateCase,
  appendAuditLog,
  ensureSeededStore,
  getAuditLogs,
  getCases,
  getDataset,
  getOfficers,
  saveCases,
} from './lib/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATASET_DIR = path.resolve(__dirname, './dataset');
const UPLOADS_DIR = path.resolve(__dirname, './uploads');
const CLIENT_DIST = path.resolve(__dirname, '../client/dist');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
ensureSeededStore();

const app = express();
const PORT = Number(process.env.PORT || 5000);

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use('/dataset', express.static(DATASET_DIR));
app.use('/uploads', express.static(UPLOADS_DIR));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(png|jpeg|jpg|webp|bmp)$/i.test(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file format. Please upload PNG, JPG, or WEBP document images.'));
    }
  },
});

function saveUploadBuffer(buffer, prefix, originalName = 'doc.png') {
  const ext = path.extname(originalName).toLowerCase() || '.png';
  const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.bmp'].includes(ext) ? ext : '.png';
  const filename = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${safeExt}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
  return `/uploads/${filename}`;
}

function readDatasetFileByUrl(urlPath) {
  const filename = path.basename(urlPath);
  const fullPath = path.join(DATASET_DIR, filename);
  return fs.readFileSync(fullPath);
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'MedVerify AI Healthcare Forensics', timestamp: new Date().toISOString() });
});

// Officer Authentication
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Officer email and password are required.' });
  }
  const officer = getOfficers().find(
    (o) => o.email.toLowerCase() === String(email).trim().toLowerCase()
  );
  if (!officer || !verifyPassword(String(password), officer.passwordHash)) {
    return res.status(401).json({ error: 'Invalid officer credentials. Verify badge email and password.' });
  }

  const profile = {
    id: officer.id,
    email: officer.email,
    badge: officer.badge,
    name: officer.name,
    role: officer.role,
    department: officer.department,
  };
  const token = signToken(profile);
  appendAuditLog({
    officerName: officer.name,
    badge: officer.badge,
    action: 'OFFICER_LOGIN',
    detail: `Authenticated session initiated from Officer Portal.`,
  });
  res.json({ token, officer: profile });
});

app.get('/api/auth/me', requireOfficer, (req, res) => {
  res.json({ officer: req.officer });
});

// Officer Dashboard Metrics & Fraud Analytics
app.get('/api/dashboard', requireOfficer, (_req, res) => {
  const dataset = getDataset();
  const cases = getCases();
  const logs = getAuditLogs();

  const tamperedCases = cases.filter((c) => c.verdict === 'TAMPERED' || c.verdict === 'SUSPICIOUS');
  const confirmedFraud = cases.filter((c) => c.officerStatus === 'Confirmed Fraud');
  const exposureDetected = tamperedCases.reduce(
    (sum, c) => sum + Math.max(0, Number(c.claimedAmount || 0) - Number(c.originalAmount || 0)),
    0
  );

  const categoryCounts = {};
  for (const item of dataset) {
    if (!categoryCounts[item.category]) {
      categoryCounts[item.category] = { category: item.category, total: 0, tampered: 0, authentic: 0 };
    }
    categoryCounts[item.category].total++;
    if (item.isTampered) categoryCounts[item.category].tampered++;
    else categoryCounts[item.category].authentic++;
  }

  res.json({
    kpis: {
      totalCases: cases.length,
      flaggedCases: tamperedCases.length,
      confirmedFraud: confirmedFraud.length,
      datasetSamples: dataset.length,
      exposurePrevented: Number(exposureDetected.toFixed(2)),
    },
    categories: Object.values(categoryCounts),
    recentCases: cases.slice(0, 6),
    auditLogs: logs.slice(0, 12),
  });
});

// Healthcare Dataset Explorer
app.get('/api/dataset', requireOfficer, (req, res) => {
  const { category, status } = req.query;
  let items = getDataset();
  if (category && category !== 'ALL') {
    items = items.filter((d) => d.category === category);
  }
  if (status === 'TAMPERED') items = items.filter((d) => d.isTampered);
  if (status === 'AUTHENTIC') items = items.filter((d) => !d.isTampered);
  res.json({ items });
});

// Investigation Cases Queue
app.get('/api/cases', requireOfficer, (_req, res) => {
  res.json({ cases: getCases() });
});

app.patch('/api/cases/:caseId', requireOfficer, (req, res) => {
  const { caseId } = req.params;
  const { officerStatus, officerNotes } = req.body || {};
  const cases = getCases();
  const idx = cases.findIndex((c) => c.caseId === caseId);
  if (idx < 0) {
    return res.status(404).json({ error: 'Investigation case not found.' });
  }
  const allowedStatuses = ['Pending Review', 'Confirmed Fraud', 'Cleared / Authentic', 'Escalated to SIU'];
  if (officerStatus && !allowedStatuses.includes(officerStatus)) {
    return res.status(400).json({ error: 'Invalid case status.' });
  }

  cases[idx] = {
    ...cases[idx],
    officerStatus: officerStatus ?? cases[idx].officerStatus,
    officerNotes: officerNotes !== undefined ? String(officerNotes) : cases[idx].officerNotes,
    reviewedBy: req.officer.name,
    updatedAt: new Date().toISOString(),
  };
  saveCases(cases);

  appendAuditLog({
    officerName: req.officer.name,
    badge: req.officer.badge,
    action: 'CASE_UPDATED',
    detail: `${caseId} marked "${cases[idx].officerStatus}"`,
  });

  res.json({ caseRecord: cases[idx] });
});

// Dual-Document Pixel-Difference Scan
app.post(
  '/api/scan/pixel-diff',
  requireOfficer,
  upload.fields([
    { name: 'original', maxCount: 1 },
    { name: 'suspect', maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const { datasetId, originalDatasetId, threshold, title, category, facility, patientAlias, claimedAmount } =
        req.body || {};
      const dataset = getDataset();

      let origBuffer = req.files?.original?.[0]?.buffer || null;
      let suspectBuffer = req.files?.suspect?.[0]?.buffer || null;
      let originalUrl = null;
      let suspectUrl = null;
      let matchedSample = null;

      if (datasetId) {
        matchedSample = dataset.find((d) => d.id === datasetId);
        if (!matchedSample) {
          return res.status(404).json({ error: 'Selected healthcare dataset record was not found.' });
        }
        if (!origBuffer) {
          origBuffer = readDatasetFileByUrl(matchedSample.originalUrl);
          originalUrl = matchedSample.originalUrl;
        }
        if (!suspectBuffer) {
          suspectBuffer = readDatasetFileByUrl(matchedSample.suspectUrl);
          suspectUrl = matchedSample.suspectUrl;
        }
      } else if (originalDatasetId) {
        matchedSample = dataset.find((d) => d.id === originalDatasetId);
        if (!matchedSample) {
          return res.status(404).json({ error: 'Selected reference template was not found.' });
        }
        if (!origBuffer) {
          origBuffer = readDatasetFileByUrl(matchedSample.originalUrl);
          originalUrl = matchedSample.originalUrl;
        }
      }

      if (!origBuffer || !suspectBuffer) {
        return res.status(400).json({
          error: 'Both an Original Reference document and a Suspect document are required for Pixel-Diff comparison.',
        });
      }

      if (!originalUrl && req.files?.original?.[0]) {
        originalUrl = saveUploadBuffer(origBuffer, 'orig', req.files.original[0].originalname);
      }
      if (!suspectUrl && req.files?.suspect?.[0]) {
        suspectUrl = saveUploadBuffer(suspectBuffer, 'suspect', req.files.suspect[0].originalname);
      }

      const analysis = await analyzePixelDiff(origBuffer, suspectBuffer, {
        threshold: Number(threshold || 24),
      });

      const caseId = `CASE-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const caseRecord = addOrUpdateCase({
        caseId,
        datasetId: matchedSample?.id || null,
        title: title || matchedSample?.title || `Uploaded Forensic Scan (${req.files?.suspect?.[0]?.originalname || 'Document'})`,
        category: category || matchedSample?.category || 'Uploaded Healthcare Document',
        facility: facility || matchedSample?.facility || 'External Provider Submission',
        patientAlias: patientAlias || matchedSample?.patientAlias || 'Redacted / Uploaded',
        patientId: matchedSample?.patientId || 'EXT-UPLOAD',
        claimedAmount: Number(claimedAmount || matchedSample?.claimedAmount || 0),
        originalAmount: Number(matchedSample?.originalAmount || 0),
        mode: 'pixel-diff',
        verdict: analysis.verdict,
        tamperScore: analysis.tamperScore,
        integrityScore: analysis.integrityScore,
        officerStatus: analysis.verdict === 'AUTHENTIC' ? 'Cleared / Authentic' : 'Pending Review',
        officerNotes: analysis.summary,
        assignedOfficer: req.officer.name,
        originalUrl,
        suspectUrl,
        regionCount: analysis.regions.length,
        regionsSummary: analysis.regions.map((r) => r.zoneLabel),
      });

      appendAuditLog({
        officerName: req.officer.name,
        badge: req.officer.badge,
        action: 'PIXEL_DIFF_SCAN',
        detail: `${caseId} scanned (${analysis.verdict}, ${analysis.metrics.changedPixels} px diff, ${analysis.regions.length} regions).`,
      });

      res.json({ caseRecord, analysis });
    } catch (err) {
      console.error('Pixel-diff scan error:', err);
      res.status(400).json({ error: err.message || 'Failed to analyze documents.' });
    }
  }
);

// Single-Document AI Forensic Scan (ELA & Noise Variance)
app.post('/api/scan/single', requireOfficer, upload.single('suspect'), async (req, res) => {
  try {
    const { datasetId, sensitivity, title, category, facility, patientAlias, claimedAmount } = req.body || {};
    const dataset = getDataset();

    let suspectBuffer = req.file?.buffer || null;
    let suspectUrl = null;
    let matchedSample = null;

    if (datasetId && !suspectBuffer) {
      matchedSample = dataset.find((d) => d.id === datasetId);
      if (!matchedSample) {
        return res.status(404).json({ error: 'Selected healthcare dataset record was not found.' });
      }
      suspectBuffer = readDatasetFileByUrl(matchedSample.suspectUrl);
      suspectUrl = matchedSample.suspectUrl;
    }

    if (!suspectBuffer) {
      return res.status(400).json({ error: 'Please upload a healthcare document image to scan.' });
    }

    if (!suspectUrl && req.file) {
      suspectUrl = saveUploadBuffer(suspectBuffer, 'ela', req.file.originalname);
    }

    const analysis = await analyzeSingleDocument(suspectBuffer, {
      sensitivity: Number(sensitivity || 62),
    });

    const caseId = `CASE-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const caseRecord = addOrUpdateCase({
      caseId,
      datasetId: matchedSample?.id || null,
      title: title || matchedSample?.title || `Single-Doc AI Scan (${req.file?.originalname || 'Document'})`,
      category: category || matchedSample?.category || 'Uploaded Healthcare Document',
      facility: facility || matchedSample?.facility || 'External Provider Submission',
      patientAlias: patientAlias || matchedSample?.patientAlias || 'Redacted / Uploaded',
      patientId: matchedSample?.patientId || 'EXT-UPLOAD',
      claimedAmount: Number(claimedAmount || matchedSample?.claimedAmount || 0),
      originalAmount: Number(matchedSample?.originalAmount || 0),
      mode: 'single-ela',
      verdict: analysis.verdict,
      tamperScore: analysis.tamperScore,
      integrityScore: analysis.integrityScore,
      officerStatus: analysis.verdict === 'AUTHENTIC' ? 'Cleared / Authentic' : 'Pending Review',
      officerNotes: analysis.summary,
      assignedOfficer: req.officer.name,
      originalUrl: matchedSample?.originalUrl || null,
      suspectUrl,
      regionCount: analysis.regions.length,
      regionsSummary: analysis.regions.map((r) => r.zoneLabel),
    });

    appendAuditLog({
      officerName: req.officer.name,
      badge: req.officer.badge,
      action: 'SINGLE_ELA_SCAN',
      detail: `${caseId} ELA scan (${analysis.verdict}, score ${analysis.tamperScore}%, ${analysis.regions.length} zones).`,
    });

    res.json({ caseRecord, analysis });
  } catch (err) {
    console.error('Single-doc scan error:', err);
    res.status(400).json({ error: err.message || 'Failed to run forensic scan.' });
  }
});

// Serve built frontend in production if present
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/dataset/') || req.path.startsWith('/uploads/')) {
      return next();
    }
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
}

// Global error handler (including multer errors)
app.use((err, _req, res, _next) => {
  res.status(400).json({ error: err.message || 'Request failed.' });
});

if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`MedVerify AI server listening on http://localhost:${PORT}`);
  });
}

export default app;
