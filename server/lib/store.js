import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const OFFICERS_FILE = path.join(DATA_DIR, 'officers.json');
const CASES_FILE = path.join(DATA_DIR, 'cases.json');
const AUDIT_FILE = path.join(DATA_DIR, 'audit_log.json');
const DATASET_FILE = path.join(DATA_DIR, 'dataset.json');

fs.mkdirSync(DATA_DIR, { recursive: true });

function readJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

export function ensureSeededStore() {
  if (!fs.existsSync(OFFICERS_FILE)) {
    const officers = [
      {
        id: 'OFC-104',
        email: 'officer@medverify.gov',
        badge: 'MV-SIU-104',
        name: 'Inspector Maya Lin',
        role: 'Lead Fraud Investigator',
        department: 'Healthcare Special Investigations Unit',
        passwordHash: hashPassword('MedFraud#2026'),
      },
      {
        id: 'OFC-209',
        email: 'auditor@medverify.gov',
        badge: 'MV-CMS-209',
        name: 'Agent Marcus Reed',
        role: 'Senior Claims Auditor',
        department: 'CMS & Payer Compliance Division',
        passwordHash: hashPassword('AuditShield#2026'),
      },
    ];
    writeJson(OFFICERS_FILE, officers);
  }

  if (!fs.existsSync(CASES_FILE)) {
    const dataset = getDataset();
    const seededCases = dataset.slice(0, 6).map((item, idx) => ({
      caseId: `CASE-2026-${String(101 + idx)}`,
      datasetId: item.id,
      title: item.title,
      category: item.category,
      facility: item.facility,
      patientAlias: item.patientAlias,
      patientId: item.patientId,
      claimedAmount: item.claimedAmount,
      originalAmount: item.originalAmount,
      mode: 'pixel-diff',
      verdict: item.expectedVerdict,
      tamperScore: item.isTampered ? 92 - idx * 3 : 4,
      integrityScore: item.isTampered ? 8 + idx * 3 : 96,
      officerStatus: item.isTampered ? (idx === 0 ? 'Confirmed Fraud' : 'Pending Review') : 'Cleared / Authentic',
      officerNotes: item.tamperSummary,
      assignedOfficer: idx % 2 === 0 ? 'Inspector Maya Lin' : 'Agent Marcus Reed',
      originalUrl: item.originalUrl,
      suspectUrl: item.suspectUrl,
      regionCount: item.groundTruthZones.length,
      regionsSummary: item.groundTruthZones,
      createdAt: new Date(Date.now() - (6 - idx) * 3600_000 * 6).toISOString(),
      updatedAt: new Date(Date.now() - (5 - idx) * 3600_000 * 2).toISOString(),
    }));
    writeJson(CASES_FILE, seededCases);
  }

  if (!fs.existsSync(AUDIT_FILE)) {
    writeJson(AUDIT_FILE, [
      {
        id: 'LOG-001',
        timestamp: new Date(Date.now() - 3600_000 * 5).toISOString(),
        officerName: 'Inspector Maya Lin',
        badge: 'MV-SIU-104',
        action: 'CASE_FLAGGED',
        detail: 'Confirmed billing inflation on HC-INV-2026-0412 ($4,250 -> $14,250).',
      },
    ]);
  }
}

export function getOfficers() {
  ensureSeededStore();
  return readJson(OFFICERS_FILE, []);
}

export function getDataset() {
  return readJson(DATASET_FILE, []);
}

export function getCases() {
  ensureSeededStore();
  return readJson(CASES_FILE, []);
}

export function saveCases(cases) {
  writeJson(CASES_FILE, cases);
}

export function addOrUpdateCase(caseRecord) {
  const cases = getCases();
  const idx = cases.findIndex((c) => c.caseId === caseRecord.caseId);
  if (idx >= 0) {
    cases[idx] = { ...cases[idx], ...caseRecord, updatedAt: new Date().toISOString() };
  } else {
    cases.unshift({ ...caseRecord, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  }
  saveCases(cases);
  return cases[idx >= 0 ? idx : 0];
}

export function getAuditLogs() {
  ensureSeededStore();
  return readJson(AUDIT_FILE, []);
}

export function appendAuditLog(entry) {
  const logs = getAuditLogs();
  logs.unshift({
    id: `LOG-${Date.now().toString(36).toUpperCase()}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  writeJson(AUDIT_FILE, logs.slice(0, 150));
}
