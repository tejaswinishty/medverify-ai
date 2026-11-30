import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { sha256 } from '../lib/forensics.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATASET_DIR = path.resolve(__dirname, '../dataset');
const DATA_DIR = path.resolve(__dirname, '../data');

fs.mkdirSync(DATASET_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderSvgToRgba(svg) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 840 },
    font: {
      loadSystemFonts: true,
      defaultFontFamily: 'Arial',
    },
  });
  const pngData = resvg.render();
  const pngBuffer = pngData.asPng();
  const decoded = PNG.sync.read(pngBuffer);
  return {
    width: decoded.width,
    height: decoded.height,
    data: new Uint8Array(decoded.data),
    pngBuffer,
  };
}

/**
 * Simulate realistic scanned document base (JPEG Q=75) and optionally splice tampered bounding boxes
 * from the tampered SVG render so both Pixel-Diff and Single-Doc ELA localize accurately.
 */
function buildDocumentPair(origSvg, tamperSvg, tamperRegions = []) {
  const origRaw = renderSvgToRgba(origSvg);
  const { width, height } = origRaw;

  // Add subtle paper micro-grain & compress base at Q=75 to mimic real healthcare scan
  const scannedOrigRgba = new Uint8ClampedArray(origRaw.data);
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    const noise = ((i * 73856093) % 7) - 3;
    scannedOrigRgba[p] = Math.max(0, Math.min(255, scannedOrigRgba[p] + noise));
    scannedOrigRgba[p + 1] = Math.max(0, Math.min(255, scannedOrigRgba[p + 1] + noise));
    scannedOrigRgba[p + 2] = Math.max(0, Math.min(255, scannedOrigRgba[p + 2] + noise));
  }

  const baseJpg = jpeg.encode(
    { data: Buffer.from(scannedOrigRgba), width, height },
    75
  );
  const baseDecoded = jpeg.decode(baseJpg.data, { useTArray: true, formatAsRGBA: true });

  // Original saved cleanly from the base scan
  const origPng = new PNG({ width, height });
  origPng.data = Buffer.from(baseDecoded.data);
  const originalBuffer = PNG.sync.write(origPng);

  if (!tamperSvg || tamperRegions.length === 0) {
    return {
      originalBuffer,
      suspectBuffer: originalBuffer,
      isTampered: false,
    };
  }

  const tamperRaw = renderSvgToRgba(tamperSvg);
  const suspectRgba = new Uint8Array(baseDecoded.data);

  // Splice only the tampered rectangular zones from the crisp tampered render onto the scanned base
  for (const box of tamperRegions) {
    const x0 = Math.max(0, Math.floor(box.x));
    const y0 = Math.max(0, Math.floor(box.y));
    const x1 = Math.min(width - 1, Math.ceil(box.x + box.w));
    const y1 = Math.min(height - 1, Math.ceil(box.y + box.h));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const p = (y * width + x) * 4;
        suspectRgba[p] = tamperRaw.data[p];
        suspectRgba[p + 1] = tamperRaw.data[p + 1];
        suspectRgba[p + 2] = tamperRaw.data[p + 2];
        suspectRgba[p + 3] = 255;
      }
    }
  }

  const suspectPng = new PNG({ width, height });
  suspectPng.data = Buffer.from(suspectRgba);
  const suspectBuffer = PNG.sync.write(suspectPng);

  return {
    originalBuffer,
    suspectBuffer,
    isTampered: true,
  };
}

function makeMedicalDocumentSvg({
  accent = '#0f766e',
  docBadge = 'HOSPITAL INVOICE',
  facilityName,
  facilityAddress,
  docId,
  dateIssued,
  patientName,
  patientId,
  insuranceId,
  icdCode,
  cptCode,
  rows,
  subtotal,
  taxOrAdj,
  totalAmount,
  statusNote,
  signerName,
  signerTitle,
  stampText,
  extraBanner,
}) {
  const rowSvg = rows
    .map((r, idx) => {
      const y = 470 + idx * 54;
      const bg = idx % 2 === 0 ? '#f8fafc' : '#ffffff';
      return `
        <rect x="52" y="${y}" width="736" height="50" fill="${bg}" stroke="#e2e8f0" stroke-width="1"/>
        <text x="68" y="${y + 31}" font-size="14" font-family="Consolas, monospace" fill="#334155">${esc(r.code)}</text>
        <text x="195" y="${y + 31}" font-size="15" font-family="Arial, sans-serif" fill="#0f172a">${esc(r.desc)}</text>
        <text x="560" y="${y + 31}" font-size="14" font-family="Arial, sans-serif" fill="#334155" text-anchor="end">${esc(r.qty)}</text>
        <text x="768" y="${y + 31}" font-size="15" font-weight="bold" font-family="Consolas, monospace" fill="#0f172a" text-anchor="end">${esc(r.amount)}</text>
      `;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="1080" viewBox="0 0 840 1080">
    <rect width="840" height="1080" fill="#ffffff"/>
    <rect x="24" y="24" width="792" height="1032" fill="#ffffff" stroke="#cbd5e1" stroke-width="2" rx="6"/>

    <!-- Header Band -->
    <rect x="24" y="24" width="792" height="128" fill="${accent}" rx="6"/>
    <rect x="24" y="132" width="792" height="20" fill="${accent}"/>
    <circle cx="80" cy="86" r="28" fill="#ffffff" fill-opacity="0.18"/>
    <rect x="75" y="70" width="10" height="32" fill="#ffffff" rx="2"/>
    <rect x="64" y="81" width="32" height="10" fill="#ffffff" rx="2"/>

    <text x="126" y="78" font-size="25" font-weight="bold" font-family="Arial, sans-serif" fill="#ffffff">${esc(facilityName)}</text>
    <text x="126" y="106" font-size="13" font-family="Arial, sans-serif" fill="#e2e8f0">${esc(facilityAddress)}</text>
    <text x="126" y="126" font-size="12" font-family="Consolas, monospace" fill="#cbd5e1">NPI: 1942837510  |  HIPAA VERIFIED RECORD</text>

    <rect x="595" y="48" width="196" height="34" rx="4" fill="#0f172a" fill-opacity="0.35"/>
    <text x="693" y="70" font-size="13" font-weight="bold" font-family="Arial, sans-serif" fill="#ffffff" text-anchor="middle">${esc(docBadge)}</text>
    <text x="788" y="108" font-size="13" font-family="Consolas, monospace" fill="#ffffff" text-anchor="end">DOC #: ${esc(docId)}</text>
    <text x="788" y="128" font-size="13" font-family="Consolas, monospace" fill="#e2e8f0" text-anchor="end">DATE: ${esc(dateIssued)}</text>

    <!-- Patient & Claim Metadata Panels -->
    <rect x="52" y="182" width="356" height="162" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5" rx="6"/>
    <text x="70" y="208" font-size="12" font-weight="bold" font-family="Arial, sans-serif" fill="#64748b">PATIENT &amp; SUBSCRIBER DETAILS</text>
    <line x1="70" y1="218" x2="390" y2="218" stroke="#e2e8f0" stroke-width="1"/>
    <text x="70" y="246" font-size="13" font-family="Arial, sans-serif" fill="#475569">Patient Name:</text>
    <text x="180" y="246" font-size="15" font-weight="bold" font-family="Arial, sans-serif" fill="#0f172a">${esc(patientName)}</text>
    <text x="70" y="276" font-size="13" font-family="Arial, sans-serif" fill="#475569">Member MRN:</text>
    <text x="180" y="276" font-size="14" font-family="Consolas, monospace" fill="#0f172a">${esc(patientId)}</text>
    <text x="70" y="306" font-size="13" font-family="Arial, sans-serif" fill="#475569">Policy / Plan:</text>
    <text x="180" y="306" font-size="14" font-family="Consolas, monospace" fill="#0f172a">${esc(insuranceId)}</text>

    <rect x="432" y="182" width="356" height="162" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5" rx="6"/>
    <text x="450" y="208" font-size="12" font-weight="bold" font-family="Arial, sans-serif" fill="#64748b">CLINICAL &amp; CLAIM CLASSIFICATION</text>
    <line x1="450" y1="218" x2="770" y2="218" stroke="#e2e8f0" stroke-width="1"/>
    <text x="450" y="246" font-size="13" font-family="Arial, sans-serif" fill="#475569">ICD-10-CM:</text>
    <text x="560" y="246" font-size="15" font-weight="bold" font-family="Consolas, monospace" fill="#0f172a">${esc(icdCode)}</text>
    <text x="450" y="276" font-size="13" font-family="Arial, sans-serif" fill="#475569">Primary CPT:</text>
    <text x="560" y="276" font-size="15" font-weight="bold" font-family="Consolas, monospace" fill="#0f172a">${esc(cptCode)}</text>
    <text x="450" y="306" font-size="13" font-family="Arial, sans-serif" fill="#475569">Service Date:</text>
    <text x="560" y="306" font-size="14" font-family="Consolas, monospace" fill="#0f172a">${esc(dateIssued)}</text>

    <!-- Clinical Notice Banner -->
    <rect x="52" y="366" width="736" height="44" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1" rx="4"/>
    <text x="70" y="393" font-size="14" font-weight="bold" font-family="Arial, sans-serif" fill="#1e293b">${esc(extraBanner)}</text>

    <!-- Table Header -->
    <rect x="52" y="428" width="736" height="40" fill="#0f172a" rx="4"/>
    <text x="68" y="453" font-size="12" font-weight="bold" font-family="Arial, sans-serif" fill="#ffffff">CODE</text>
    <text x="195" y="453" font-size="12" font-weight="bold" font-family="Arial, sans-serif" fill="#ffffff">DESCRIPTION / CLINICAL DETAIL</text>
    <text x="560" y="453" font-size="12" font-weight="bold" font-family="Arial, sans-serif" fill="#ffffff" text-anchor="end">QTY / UNIT</text>
    <text x="768" y="453" font-size="12" font-weight="bold" font-family="Arial, sans-serif" fill="#ffffff" text-anchor="end">AMOUNT / VALUE</text>

    ${rowSvg}

    <!-- Financial / Summary Box -->
    <rect x="442" y="720" width="346" height="148" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.5" rx="6"/>
    <text x="464" y="754" font-size="14" font-family="Arial, sans-serif" fill="#475569">Subtotal / Base:</text>
    <text x="768" y="754" font-size="15" font-family="Consolas, monospace" fill="#0f172a" text-anchor="end">${esc(subtotal)}</text>
    <text x="464" y="788" font-size="14" font-family="Arial, sans-serif" fill="#475569">Adjustments / Copay:</text>
    <text x="768" y="788" font-size="15" font-family="Consolas, monospace" fill="#0f172a" text-anchor="end">${esc(taxOrAdj)}</text>
    <line x1="464" y1="808" x2="768" y2="808" stroke="#cbd5e1" stroke-width="1.5"/>
    <text x="464" y="844" font-size="16" font-weight="bold" font-family="Arial, sans-serif" fill="#0f172a">TOTAL CLAIMED:</text>
    <text x="768" y="846" font-size="22" font-weight="bold" font-family="Consolas, monospace" fill="${accent}" text-anchor="end">${esc(totalAmount)}</text>

    <!-- Status / Notes Box -->
    <rect x="52" y="720" width="366" height="148" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5" rx="6"/>
    <text x="70" y="748" font-size="12" font-weight="bold" font-family="Arial, sans-serif" fill="#64748b">CLINICAL ATTESTATION &amp; NOTES</text>
    <text x="70" y="778" font-size="14" font-family="Arial, sans-serif" fill="#1e293b">${esc(statusNote)}</text>
    <text x="70" y="810" font-size="12" font-family="Consolas, monospace" fill="#64748b">AUDIT HASH: MV-2026-SIG-${esc(docId.slice(-4))}</text>
    <text x="70" y="840" font-size="12" font-family="Arial, sans-serif" fill="#475569">Electronic health record extract certified.</text>

    <!-- Stamp & Signature Footer -->
    <rect x="70" y="908" width="210" height="72" fill="none" stroke="${accent}" stroke-width="2.5" stroke-dasharray="6 3" rx="6"/>
    <text x="175" y="940" font-size="14" font-weight="bold" font-family="Consolas, monospace" fill="${accent}" text-anchor="middle">${esc(stampText)}</text>
    <text x="175" y="964" font-size="11" font-family="Consolas, monospace" fill="#475569" text-anchor="middle">VERIFIED ${esc(dateIssued)}</text>

    <line x1="470" y1="956" x2="770" y2="956" stroke="#334155" stroke-width="1.5"/>
    <text x="485" y="942" font-size="22" font-style="italic" font-family="Georgia, serif" fill="#1e293b">${esc(signerName)}</text>
    <text x="470" y="978" font-size="13" font-weight="bold" font-family="Arial, sans-serif" fill="#334155">${esc(signerTitle)}</text>

    <text x="420" y="1036" font-size="11" font-family="Consolas, monospace" fill="#94a3b8" text-anchor="middle">CONFIDENTIAL HEALTHCARE DOCUMENT  •  PROTECTED UNDER HIPAA PRIVACY RULE</text>
  </svg>`;
}

const DATASET_SPECS = [
  {
    id: 'HC-INV-2026-0412',
    title: 'Hospital Billing Invoice — Apex Care Memorial',
    category: 'Hospital Billing Invoice',
    facility: 'Apex Care Memorial Hospital',
    patientAlias: 'Eleanor Vance',
    patientId: 'MRN-884120',
    icd10Code: 'M54.50',
    cptCode: '72148',
    serviceDate: '2026-10-18',
    originalAmount: 4250.0,
    claimedAmount: 14250.0,
    expectedVerdict: 'TAMPERED',
    tamperType: 'Billing Inflation & Signature Splice',
    tamperSummary:
      'MRI Brain/Spine line item inflated from $1,100.00 to $6,100.00, Total Claimed altered from $4,250.00 to $14,250.00, and authorization signature overwritten.',
    groundTruthZones: [
      'Line-Item Charges & Units',
      'Financial Totals & Billing Summary',
      'Authorized Provider Signature',
    ],
    origParams: {
      accent: '#0f766e',
      docBadge: 'HOSPITAL INVOICE',
      facilityName: 'Apex Care Memorial Hospital',
      facilityAddress: '450 Medical Center Parkway, Boston, MA 02115',
      docId: 'HC-INV-2026-0412',
      dateIssued: '2026-10-18',
      patientName: 'Eleanor Vance',
      patientId: 'MRN-884120',
      insuranceId: 'POL-BS-994021',
      icdCode: 'M54.50 (Low Back Pain)',
      cptCode: '72148 / 99223',
      extraBanner: 'INPATIENT & RADIOLOGY ITEMIZED BILLING STATEMENT',
      rows: [
        { code: 'REV-0110', desc: 'Semi-Private Medical Ward (2 Days)', qty: '2 Units', amount: '$1,850.00' },
        { code: 'CPT-72148', desc: 'MRI Lumbar Spine w/o Contrast', qty: '1 Scan', amount: '$1,100.00' },
        { code: 'CPT-80053', desc: 'Comprehensive Metabolic Lab Panel', qty: '1 Panel', amount: '$420.00' },
        { code: 'PHM-2901', desc: 'Inpatient Pharmacy & IV Infusion', qty: '4 Doses', amount: '$880.00' },
      ],
      subtotal: '$4,250.00',
      taxOrAdj: '$0.00',
      totalAmount: '$4,250.00',
      statusNote: 'Standard outpatient/short-stay claim verified.',
      signerName: 'Dr. Arthur Pendelton',
      signerTitle: 'Chief Billing Officer, MD',
      stampText: 'HOSPITAL CLEARED',
    },
    tamperOverrides: {
      rows: [
        { code: 'REV-0110', desc: 'Semi-Private Medical Ward (2 Days)', qty: '2 Units', amount: '$1,850.00' },
        { code: 'CPT-72148', desc: 'MRI Lumbar Spine w/o Contrast', qty: '1 Scan', amount: '$6,100.00' },
        { code: 'CPT-80053', desc: 'Comprehensive Metabolic Lab Panel', qty: '1 Panel', amount: '$420.00' },
        { code: 'PHM-2901', desc: 'Inpatient Pharmacy & IV Infusion', qty: '4 Doses', amount: '$5,880.00' },
      ],
      subtotal: '$14,250.00',
      totalAmount: '$14,250.00',
      signerName: 'R. K. Sterling',
    },
    tamperBoxes: [
      { x: 645, y: 528, w: 138, h: 40 },
      { x: 645, y: 636, w: 138, h: 40 },
      { x: 610, y: 726, w: 170, h: 132 },
      { x: 472, y: 908, w: 260, h: 46 },
    ],
  },
  {
    id: 'HC-CLM-2026-0891',
    title: 'Insurance Claim CMS-1500 — BlueShield Health',
    category: 'Health Insurance Claim',
    facility: 'BlueShield Regional Heart Clinic',
    patientAlias: 'David Kowalski',
    patientId: 'MRN-330914',
    icd10Code: 'I10 -> I21.0 (Upcoded)',
    cptCode: '99214 -> 92928',
    serviceDate: '2026-10-14',
    originalAmount: 385.0,
    claimedAmount: 8950.0,
    expectedVerdict: 'TAMPERED',
    tamperType: 'ICD-10 & CPT Upcoding Forgery',
    tamperSummary:
      'Diagnosis upcoded from Routine Hypertension (I10) to Acute STEMI (I21.0) and CPT altered from office visit (99214) to Coronary Stent Placement (92928).',
    groundTruthZones: [
      'Service Dates, Claim & Auth Metadata',
      'Clinical Procedures, Rx & Diagnosis Codes',
      'Financial Totals & Billing Summary',
    ],
    origParams: {
      accent: '#1d4ed8',
      docBadge: 'INSURANCE CLAIM',
      facilityName: 'BlueShield Regional Heart Clinic',
      facilityAddress: '910 Cardiology Plaza, Chicago, IL 60611',
      docId: 'HC-CLM-2026-0891',
      dateIssued: '2026-10-14',
      patientName: 'David Kowalski',
      patientId: 'MRN-330914',
      insuranceId: 'BS-PPO-441098',
      icdCode: 'I10 (Essential Hypertension)',
      cptCode: '99214 (Office Visit)',
      extraBanner: 'CMS-1500 HEALTH INSURANCE CLAIM SUBMISSION FORM',
      rows: [
        { code: 'CPT-99214', desc: 'Outpatient Cardiology Follow-up Visit', qty: '1 Visit', amount: '$245.00' },
        { code: 'CPT-93000', desc: '12-Lead Electrocardiogram (ECG)', qty: '1 Test', amount: '$140.00' },
        { code: 'DX-I10', desc: 'Routine Blood Pressure Management', qty: '1 Eval', amount: '$0.00' },
        { code: 'AUTH-01', desc: 'In-Network Outpatient Pre-Auth', qty: 'Valid', amount: '$0.00' },
      ],
      subtotal: '$385.00',
      taxOrAdj: '$0.00',
      totalAmount: '$385.00',
      statusNote: 'Routine outpatient checkup; no catheterization.',
      signerName: 'Dr. Priya Nair',
      signerTitle: 'Attending Cardiologist, MD',
      stampText: 'CLAIM SUBMITTED',
    },
    tamperOverrides: {
      icdCode: 'I21.0 (Acute STEMI)',
      cptCode: '92928 (Stent PCI)',
      rows: [
        { code: 'CPT-92928', desc: 'Coronary Angioplasty & Stent Implant', qty: '1 Proc', amount: '$8,810.00' },
        { code: 'CPT-93000', desc: '12-Lead Electrocardiogram (ECG)', qty: '1 Test', amount: '$140.00' },
        { code: 'DX-I21.0', desc: 'Emergency Cath Lab Intervention', qty: '1 Eval', amount: '$0.00' },
        { code: 'AUTH-01', desc: 'In-Network Outpatient Pre-Auth', qty: 'Valid', amount: '$0.00' },
      ],
      subtotal: '$8,950.00',
      totalAmount: '$8,950.00',
    },
    tamperBoxes: [
      { x: 548, y: 222, w: 230, h: 66 },
      { x: 60, y: 472, w: 720, h: 46 },
      { x: 60, y: 580, w: 420, h: 46 },
      { x: 610, y: 726, w: 170, h: 132 },
    ],
  },
  {
    id: 'HC-RX-2026-3318',
    title: 'Medical Prescription (Rx) — St. Jude Pharmacy',
    category: 'Medical Prescription',
    facility: 'St. Jude Clinical Pharmacy',
    patientAlias: 'Trevor Bennett',
    patientId: 'MRN-712044',
    icd10Code: 'J02.9 -> G89.29',
    cptCode: 'RX-DEA-884',
    serviceDate: '2026-11-02',
    originalAmount: 28.5,
    claimedAmount: 412.0,
    expectedVerdict: 'TAMPERED',
    tamperType: 'Controlled Substance Rx Alteration',
    tamperSummary:
      'Prescribed medication altered from Amoxicillin 500mg (Qty 21, 0 refills) to Oxycodone 30mg (Qty 90, 3 refills), increasing schedule risk and claim cost.',
    groundTruthZones: [
      'Clinical Procedures, Rx & Diagnosis Codes',
      'Line-Item Charges & Units',
      'Financial Totals & Billing Summary',
    ],
    origParams: {
      accent: '#7c3aed',
      docBadge: 'PRESCRIPTION RX',
      facilityName: 'St. Jude Clinical Pharmacy',
      facilityAddress: '1220 Oakwood Ave, Austin, TX 78701',
      docId: 'HC-RX-2026-3318',
      dateIssued: '2026-11-02',
      patientName: 'Trevor Bennett',
      patientId: 'MRN-712044',
      insuranceId: 'RX-CAREMARK-552',
      icdCode: 'J02.9 (Acute Pharyngitis)',
      cptCode: 'NDC-0093-3109',
      extraBanner: 'OFFICIAL OUTPATIENT PRESCRIPTION & DISPENSING RECORD',
      rows: [
        { code: 'RX-101', desc: 'Amoxicillin 500mg Oral Capsule', qty: 'Qty: 21', amount: '$28.50' },
        { code: 'SIG-01', desc: 'Take 1 capsule PO every 8 hours x 7d', qty: 'Refills: 0', amount: '$0.00' },
        { code: 'DEA-CHK', desc: 'Non-Controlled Schedule Verification', qty: 'Cleared', amount: '$0.00' },
        { code: 'DISP-01', desc: 'Pharmacist Dispensing & Counseling', qty: '1 Unit', amount: '$0.00' },
      ],
      subtotal: '$28.50',
      taxOrAdj: '$0.00',
      totalAmount: '$28.50',
      statusNote: 'Standard 7-day antibiotic regimen. Zero refills.',
      signerName: 'Dr. Sarah Lin',
      signerTitle: 'Primary Care Physician, MD',
      stampText: 'RX DISPENSED',
    },
    tamperOverrides: {
      rows: [
        { code: 'RX-101', desc: 'Oxycodone HCl 30mg Tablet (C-II)', qty: 'Qty: 90', amount: '$412.00' },
        { code: 'SIG-01', desc: 'Take 1 tablet every 4 hours PRN pain', qty: 'Refills: 3', amount: '$0.00' },
        { code: 'DEA-CHK', desc: 'Non-Controlled Schedule Verification', qty: 'Cleared', amount: '$0.00' },
        { code: 'DISP-01', desc: 'Pharmacist Dispensing & Counseling', qty: '1 Unit', amount: '$0.00' },
      ],
      subtotal: '$412.00',
      totalAmount: '$412.00',
    },
    tamperBoxes: [
      { x: 185, y: 472, w: 595, h: 98 },
      { x: 610, y: 726, w: 170, h: 132 },
    ],
  },
  {
    id: 'HC-LAB-2026-5504',
    title: 'Cardiac Diagnostic Lab Report — QuestMed',
    category: 'Diagnostic Lab Report',
    facility: 'QuestMed Clinical Diagnostics',
    patientAlias: 'Monica Alvarez',
    patientId: 'MRN-609182',
    icd10Code: 'Z00.00',
    cptCode: '84484 / 83036',
    serviceDate: '2026-10-25',
    originalAmount: 195.0,
    claimedAmount: 195.0,
    expectedVerdict: 'TAMPERED',
    tamperType: 'Clinical Biomarker Fabrication',
    tamperSummary:
      'Troponin I result fabricated from 0.02 ng/mL (Normal) to 2.45 ng/mL (Critical High) and clearance note changed to claim false disability benefits.',
    groundTruthZones: [
      'Clinical Procedures, Rx & Diagnosis Codes',
      'Line-Item Charges & Units',
      'Compliance Stamp & Attestation',
    ],
    origParams: {
      accent: '#0284c7',
      docBadge: 'LAB DIAGNOSTICS',
      facilityName: 'QuestMed Clinical Diagnostics',
      facilityAddress: '880 BioTech Corridor, San Diego, CA 92121',
      docId: 'HC-LAB-2026-5504',
      dateIssued: '2026-10-25',
      patientName: 'Monica Alvarez',
      patientId: 'MRN-609182',
      insuranceId: 'DIS-POLICY-1098',
      icdCode: 'Z00.00 (General Exam)',
      cptCode: '84484 (Troponin I)',
      extraBanner: 'CERTIFIED CLINICAL BIOMARKER & METABOLIC ASSAY REPORT',
      rows: [
        { code: 'LAB-TROP', desc: 'Troponin I Cardiac Assay (Ref <0.04)', qty: 'NORMAL', amount: '0.02 ng/mL' },
        { code: 'LAB-A1C', desc: 'Hemoglobin A1c (Ref <5.7%)', qty: 'NORMAL', amount: '5.5 %' },
        { code: 'LAB-LDL', desc: 'LDL Cholesterol Direct', qty: 'OPTIMAL', amount: '84 mg/dL' },
        { code: 'LAB-CR', desc: 'Serum Creatinine Renal Panel', qty: 'NORMAL', amount: '0.88 mg/dL' },
      ],
      subtotal: '$195.00',
      taxOrAdj: '$0.00',
      totalAmount: '$195.00',
      statusNote: 'Result: ALL BIOMARKERS NORMAL - FIT FOR DUTY.',
      signerName: 'Dr. Helen Park',
      signerTitle: 'Laboratory Medical Director',
      stampText: 'LAB CERTIFIED',
    },
    tamperOverrides: {
      rows: [
        { code: 'LAB-TROP', desc: 'Troponin I Cardiac Assay (Ref <0.04)', qty: 'CRITICAL', amount: '2.45 ng/mL' },
        { code: 'LAB-A1C', desc: 'Hemoglobin A1c (Ref <5.7%)', qty: 'NORMAL', amount: '5.5 %' },
        { code: 'LAB-LDL', desc: 'LDL Cholesterol Direct', qty: 'OPTIMAL', amount: '84 mg/dL' },
        { code: 'LAB-CR', desc: 'Serum Creatinine Renal Panel', qty: 'NORMAL', amount: '0.88 mg/dL' },
      ],
      statusNote: 'Result: ACUTE CARDIAC RISK - DISABILITY CLAIM.',
    },
    tamperBoxes: [
      { x: 480, y: 472, w: 300, h: 46 },
      { x: 64, y: 752, w: 345, h: 36 },
    ],
  },
  {
    id: 'HC-DSC-2026-1190',
    title: 'Hospital Discharge Summary — Metro General',
    category: 'Discharge Summary',
    facility: 'Metro General Medical Center',
    patientAlias: 'Samuel Okafor',
    patientId: 'MRN-492017',
    icd10Code: 'J18.9',
    cptCode: '99239',
    serviceDate: '2026-09-03',
    originalAmount: 3400.0,
    claimedAmount: 24650.0,
    expectedVerdict: 'TAMPERED',
    tamperType: 'Length-of-Stay Date & ICU Inflation',
    tamperSummary:
      'Discharge date extended from 2026-09-03 (2-day stay) to 2026-09-18 (17-day stay) and ward upgraded to ICU Suite to inflate per-diem payout by $21,250.',
    groundTruthZones: [
      'Facility Header & Document ID',
      'Clinical Procedures, Rx & Diagnosis Codes',
      'Financial Totals & Billing Summary',
    ],
    origParams: {
      accent: '#0f766e',
      docBadge: 'DISCHARGE SUMMARY',
      facilityName: 'Metro General Medical Center',
      facilityAddress: '200 Civic Health Blvd, Seattle, WA 98104',
      docId: 'HC-DSC-2026-1190',
      dateIssued: '2026-09-03',
      patientName: 'Samuel Okafor',
      patientId: 'MRN-492017',
      insuranceId: 'AETNA-GRP-8831',
      icdCode: 'J18.9 (Pneumonia)',
      cptCode: '99239 (Discharge)',
      extraBanner: 'INPATIENT ADMISSION & DISCHARGE SUMMARY (ADMIT: 2026-09-01)',
      rows: [
        { code: 'BED-4B', desc: 'General Medical Ward 4B Daily Rate', qty: '2 Days', amount: '$2,400.00' },
        { code: 'RESP-02', desc: 'Respiratory Nebulizer & Oxygen', qty: '2 Days', amount: '$620.00' },
        { code: 'DSC-99', desc: 'Discharge Planning & Counseling', qty: '1 Visit', amount: '$380.00' },
        { code: 'STATUS', desc: 'Stable discharge home with oral Rx', qty: 'Cleared', amount: '$0.00' },
      ],
      subtotal: '$3,400.00',
      taxOrAdj: '$0.00',
      totalAmount: '$3,400.00',
      statusNote: 'Total Inpatient Stay: 2 Days (Ward 4B).',
      signerName: 'Dr. Rajesh Patel',
      signerTitle: 'Hospitalist Attending, MD',
      stampText: 'DISCHARGED',
    },
    tamperOverrides: {
      dateIssued: '2026-09-18',
      rows: [
        { code: 'ICU-01', desc: 'Intensive Care Unit (ICU Suite 1)', qty: '17 Days', amount: '$23,650.00' },
        { code: 'RESP-02', desc: 'Respiratory Nebulizer & Oxygen', qty: '2 Days', amount: '$620.00' },
        { code: 'DSC-99', desc: 'Discharge Planning & Counseling', qty: '1 Visit', amount: '$380.00' },
        { code: 'STATUS', desc: 'Stable discharge home with oral Rx', qty: 'Cleared', amount: '$0.00' },
      ],
      subtotal: '$24,650.00',
      totalAmount: '$24,650.00',
      statusNote: 'Total Inpatient Stay: 17 Days (ICU Suite 1).',
    },
    tamperBoxes: [
      { x: 640, y: 112, w: 155, h: 24 },
      { x: 545, y: 286, w: 225, h: 30 },
      { x: 60, y: 472, w: 720, h: 46 },
      { x: 64, y: 752, w: 340, h: 36 },
      { x: 610, y: 726, w: 170, h: 132 },
    ],
  },
  {
    id: 'HC-REC-2026-7742',
    title: 'Pharmacy Reimbursement Receipt — CarePlus Rx',
    category: 'Medical Prescription',
    facility: 'CarePlus Specialty Pharmacy',
    patientAlias: 'James Miller -> Marcus Vance',
    patientId: 'MRN-221908',
    icd10Code: 'E11.9',
    cptCode: 'RX-INS-100',
    serviceDate: '2026-11-08',
    originalAmount: 45.0,
    claimedAmount: 450.0,
    expectedVerdict: 'TAMPERED',
    tamperType: 'Patient Identity & Copay Patch',
    tamperSummary:
      'Patient name spliced from James Miller to Marcus Vance and Copay Paid altered from $45.00 to $450.00 for duplicate HSA reimbursement.',
    groundTruthZones: [
      'Patient Identity & Insurance Block',
      'Line-Item Charges & Units',
      'Financial Totals & Billing Summary',
    ],
    origParams: {
      accent: '#0369a1',
      docBadge: 'COPAY RECEIPT',
      facilityName: 'CarePlus Specialty Pharmacy',
      facilityAddress: '755 Market St, San Francisco, CA 94103',
      docId: 'HC-REC-2026-7742',
      dateIssued: '2026-11-08',
      patientName: 'James Miller',
      patientId: 'MRN-221908',
      insuranceId: 'HSA-FLEX-7731',
      icdCode: 'E11.9 (Type 2 Diabetes)',
      cptCode: 'NDC-0088-2220',
      extraBanner: 'OFFICIAL HSA / FSA OUT-OF-POCKET COPAY RECEIPT',
      rows: [
        { code: 'RX-GLAR', desc: 'Insulin Glargine 100U/mL Pen Pack', qty: '1 Box', amount: '$45.00' },
        { code: 'AUTH-CP', desc: 'Point-of-Sale Copay Authorization', qty: '#CP-8841', amount: '$0.00' },
        { code: 'TX-METH', desc: 'Payment Method: HSA Debit ****1142', qty: 'Paid', amount: '$0.00' },
        { code: 'ELIG-01', desc: 'IRS Section 213(d) Qualified Expense', qty: 'Yes', amount: '$0.00' },
      ],
      subtotal: '$45.00',
      taxOrAdj: '$0.00',
      totalAmount: '$45.00',
      statusNote: 'Paid in full at register #04.',
      signerName: 'M. Holloway',
      signerTitle: 'Lead Pharmacist, PharmD',
      stampText: 'PAID IN FULL',
    },
    tamperOverrides: {
      patientName: 'Marcus Vance',
      rows: [
        { code: 'RX-GLAR', desc: 'Insulin Glargine 100U/mL Pen Pack', qty: '1 Box', amount: '$450.00' },
        { code: 'AUTH-CP', desc: 'Point-of-Sale Copay Authorization', qty: '#CP-8841', amount: '$0.00' },
        { code: 'TX-METH', desc: 'Payment Method: HSA Debit ****1142', qty: 'Paid', amount: '$0.00' },
        { code: 'ELIG-01', desc: 'IRS Section 213(d) Qualified Expense', qty: 'Yes', amount: '$0.00' },
      ],
      subtotal: '$450.00',
      totalAmount: '$450.00',
    },
    tamperBoxes: [
      { x: 175, y: 224, w: 220, h: 32 },
      { x: 645, y: 472, w: 138, h: 46 },
      { x: 610, y: 726, w: 170, h: 132 },
    ],
  },
  {
    id: 'HC-CLM-2026-0905',
    title: 'Orthopedic Outpatient Claim — UnitedCare',
    category: 'Health Insurance Claim',
    facility: 'UnitedCare Orthopedic Partners',
    patientAlias: 'claire_henderson',
    patientId: 'MRN-558102',
    icd10Code: 'S83.511A',
    cptCode: '99213 / 73562',
    serviceDate: '2026-10-29',
    originalAmount: 620.0,
    claimedAmount: 620.0,
    expectedVerdict: 'AUTHENTIC',
    tamperType: 'None (Verified Authentic Control)',
    tamperSummary:
      'Authentic clean outpatient orthopedic claim. Pixel-difference and ELA checks confirm zero document manipulation.',
    groundTruthZones: [],
    origParams: {
      accent: '#0f766e',
      docBadge: 'VERIFIED CLAIM',
      facilityName: 'UnitedCare Orthopedic Partners',
      facilityAddress: '310 Summit Health Way, Denver, CO 80202',
      docId: 'HC-CLM-2026-0905',
      dateIssued: '2026-10-29',
      patientName: 'Claire Henderson',
      patientId: 'MRN-558102',
      insuranceId: 'UC-GOLD-33019',
      icdCode: 'S83.511A (ACL Sprain)',
      cptCode: '99213 / 73562',
      extraBanner: 'VERIFIED OUTPATIENT ORTHOPEDIC EVALUATION CLAIM',
      rows: [
        { code: 'CPT-99213', desc: 'Orthopedic Specialist Consultation', qty: '1 Visit', amount: '$210.00' },
        { code: 'CPT-73562', desc: 'X-Ray Knee Complete (3 Views)', qty: '1 Exam', amount: '$265.00' },
        { code: 'L1832', desc: 'Hinged Knee Stabilizer Orthosis', qty: '1 Brace', amount: '$145.00' },
        { code: 'AUTH-99', desc: 'Electronic Pre-Auth Confirmed', qty: 'Valid', amount: '$0.00' },
      ],
      subtotal: '$620.00',
      taxOrAdj: '$0.00',
      totalAmount: '$620.00',
      statusNote: 'Original digital record matches clearinghouse.',
      signerName: 'Dr. Gregory Shaw',
      signerTitle: 'Orthopedic Surgeon, MD',
      stampText: 'AUTHENTIC COPY',
    },
    tamperOverrides: null,
    tamperBoxes: [],
  },
  {
    id: 'HC-LAB-2026-6011',
    title: 'CBC & Thyroid Panel — BioHealth Labs',
    category: 'Diagnostic Lab Report',
    facility: 'BioHealth Reference Labs',
    patientAlias: 'Nathan Brooks',
    patientId: 'MRN-901475',
    icd10Code: 'E03.9',
    cptCode: '85025 / 84443',
    serviceDate: '2026-11-11',
    originalAmount: 148.0,
    claimedAmount: 148.0,
    expectedVerdict: 'AUTHENTIC',
    tamperType: 'None (Verified Authentic Control)',
    tamperSummary:
      'Authentic routine blood panel report with intact electronic signature and zero pixel or compression anomalies.',
    groundTruthZones: [],
    origParams: {
      accent: '#0f766e',
      docBadge: 'LAB DIAGNOSTICS',
      facilityName: 'BioHealth Reference Labs',
      facilityAddress: '1400 Meridian Park, Atlanta, GA 30309',
      docId: 'HC-LAB-2026-6011',
      dateIssued: '2026-11-11',
      patientName: 'Nathan Brooks',
      patientId: 'MRN-901475',
      insuranceId: 'CIGNA-991042',
      icdCode: 'E03.9 (Hypothyroidism)',
      cptCode: '85025 / 84443',
      extraBanner: 'ROUTINE HEMATOLOGY & ENDOCRINE REFERENCE REPORT',
      rows: [
        { code: 'CBC-WBC', desc: 'White Blood Cell Count (4.5-11.0)', qty: 'NORMAL', amount: '6.8 K/uL' },
        { code: 'CBC-HGB', desc: 'Hemoglobin (13.5-17.5 g/dL)', qty: 'NORMAL', amount: '14.9 g/dL' },
        { code: 'TSH-3G', desc: 'Thyroid Stimulating Hormone', qty: 'NORMAL', amount: '2.14 mIU/L' },
        { code: 'FT4-01', desc: 'Free Thyroxine (T4)', qty: 'NORMAL', amount: '1.18 ng/dL' },
      ],
      subtotal: '$148.00',
      taxOrAdj: '$0.00',
      totalAmount: '$148.00',
      statusNote: 'Results released via encrypted HL7 feed.',
      signerName: 'Dr. Miriam Chen',
      signerTitle: 'Clinical Pathologist, MD',
      stampText: 'LAB CERTIFIED',
    },
    tamperOverrides: null,
    tamperBoxes: [],
  },
];

async function generateAll() {
  console.log('Generating Healthcare Fraud Document Dataset...');
  const records = [];

  for (const spec of DATASET_SPECS) {
    const origSvg = makeMedicalDocumentSvg(spec.origParams);
    let tamperSvg = null;
    if (spec.tamperOverrides) {
      tamperSvg = makeMedicalDocumentSvg({
        ...spec.origParams,
        ...spec.tamperOverrides,
      });
    }

    const { originalBuffer, suspectBuffer, isTampered } = buildDocumentPair(
      origSvg,
      tamperSvg,
      spec.tamperBoxes
    );

    const origFile = `${spec.id}-original.png`;
    const suspectFile = `${spec.id}-suspect.png`;

    fs.writeFileSync(path.join(DATASET_DIR, origFile), originalBuffer);
    fs.writeFileSync(path.join(DATASET_DIR, suspectFile), suspectBuffer);

    records.push({
      id: spec.id,
      title: spec.title,
      category: spec.category,
      facility: spec.facility,
      patientAlias: spec.patientAlias,
      patientId: spec.patientId,
      icd10Code: spec.icd10Code,
      cptCode: spec.cptCode,
      serviceDate: spec.serviceDate,
      originalAmount: spec.originalAmount,
      claimedAmount: spec.claimedAmount,
      financialDelta: Number((spec.claimedAmount - spec.originalAmount).toFixed(2)),
      isTampered,
      expectedVerdict: spec.expectedVerdict,
      tamperType: spec.tamperType,
      tamperSummary: spec.tamperSummary,
      groundTruthZones: spec.groundTruthZones,
      originalUrl: `/dataset/${origFile}`,
      suspectUrl: `/dataset/${suspectFile}`,
      originalSha256: sha256(originalBuffer),
      suspectSha256: sha256(suspectBuffer),
    });

    console.log(`  [+] ${spec.id} (${spec.expectedVerdict}) -> ${origFile}, ${suspectFile}`);
  }

  fs.writeFileSync(path.join(DATA_DIR, 'dataset.json'), JSON.stringify(records, null, 2));
  console.log(`Done. Generated ${records.length} healthcare document pairs.`);
}

generateAll().catch((err) => {
  console.error('Dataset generation failed:', err);
  process.exit(1);
});
