import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzePixelDiff, analyzeSingleDocument } from '../lib/forensics.js';
import { hashPassword, verifyPassword, signToken, verifyToken } from '../lib/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATASET_DIR = path.resolve(__dirname, '../dataset');

test('Auth password hashing and token verification', () => {
  const hash = hashPassword('MedFraud#2026');
  assert.equal(verifyPassword('MedFraud#2026', hash), true);
  assert.equal(verifyPassword('WrongPass', hash), false);

  const token = signToken({ id: 'OFC-104', email: 'officer@medverify.gov' });
  const claims = verifyToken(token);
  assert.equal(claims.id, 'OFC-104');
  assert.equal(verifyToken(token + 'tamper'), null);
});

test('Pixel-diff detects tampered hospital invoice regions accurately', async () => {
  const orig = fs.readFileSync(path.join(DATASET_DIR, 'HC-INV-2026-0412-original.png'));
  const suspect = fs.readFileSync(path.join(DATASET_DIR, 'HC-INV-2026-0412-suspect.png'));

  const result = await analyzePixelDiff(orig, suspect, { threshold: 24 });
  assert.equal(result.verdict, 'TAMPERED');
  assert.ok(result.tamperScore >= 50, `Expected tamperScore >= 50, got ${result.tamperScore}`);
  assert.ok(result.metrics.changedPixels > 200, 'Expected changed pixels > 200');
  assert.ok(result.regions.length >= 2, `Expected >= 2 regions, got ${result.regions.length}`);
  assert.ok(result.visuals.heatmapDataUrl.startsWith('data:image/png;base64,'));
});

test('Pixel-diff classifies authentic control claim as AUTHENTIC with 0 regions', async () => {
  const orig = fs.readFileSync(path.join(DATASET_DIR, 'HC-CLM-2026-0905-original.png'));
  const suspect = fs.readFileSync(path.join(DATASET_DIR, 'HC-CLM-2026-0905-suspect.png'));

  const result = await analyzePixelDiff(orig, suspect, { threshold: 24 });
  assert.equal(result.verdict, 'AUTHENTIC');
  assert.equal(result.metrics.changedPixels, 0);
  assert.equal(result.regions.length, 0);
});

test('Single-document ELA scan detects anomalies on tampered document', async () => {
  const suspect = fs.readFileSync(path.join(DATASET_DIR, 'HC-INV-2026-0412-suspect.png'));
  const result = await analyzeSingleDocument(suspect, { sensitivity: 65 });
  assert.ok(['TAMPERED', 'SUSPICIOUS'].includes(result.verdict), `Expected flagged verdict, got ${result.verdict}`);
  assert.ok(result.regions.length >= 1, 'Expected at least 1 anomalous region');
  assert.ok(result.visuals.heatmapDataUrl.startsWith('data:image/png;base64,'));
});
