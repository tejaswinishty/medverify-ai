# MedVerify AI — Healthcare Fraud & Document Tampering Investigation Portal

An AI-assisted healthcare fraud officer workstation for detecting tampered medical documents (hospital bills, CMS-1500 insurance claims, prescriptions, diagnostic lab reports, and discharge summaries) using pixel-difference localization, Error Level Analysis (ELA), and side-by-side forensic diff inspection.

## Features
- **Officer Login & Audit Trail**: Credentialed officer authentication (`scrypt` password hashing + HMAC-SHA256 JWT tokens) and automatic forensic audit logging.
- **Dual-Mode Tampering Detection**:
  - **Pixel-Difference Mode (Original vs. Suspect)**: Per-pixel RGB & luminance delta calculation, connected-component tampered region localization, semantic healthcare zone labeling, and SHA-256 chain of custody.
  - **Single-Document AI Forensic Mode (ELA & Noise Anomaly)**: Detects spliced patches and re-saved alterations from a single uploaded document without needing an original copy.
- **Interactive Forensic Diff Viewer**:
  - Side-by-Side Original vs. Suspect with numbered bounding boxes
  - Interactive Split Comparison Slider
  - Thermal Pixel-Diff / ELA Heatmap
  - Tamper Mask Overlay with opacity control
  - Magnified 2.5x–3x Region Crop Diff Inspector
- **Built-in Healthcare Fraud Dataset**: 8 generated healthcare document pairs covering billing inflation, ICD-10/CPT upcoding, controlled Rx forgery, lab biomarker fabrication, length-of-stay extension, identity/copay patching, and authentic control records.
- **Case Disposition & Printable Audit Report**: Save official investigation statuses (`Confirmed Fraud`, `Escalated to SIU`, `Cleared / Authentic`) and print forensic audit reports.

## Officer Demo Credentials
| Officer | Email | Password |
| :--- | :--- | :--- |
| **Inspector Maya Lin** (Lead Fraud Investigator) | `officer@medverify.gov` | `MedFraud#2026` |
| **Agent Marcus Reed** (Senior Claims Auditor) | `auditor@medverify.gov` | `AuditShield#2026` |

## Running Locally
```bash
# 1. Regenerate healthcare dataset samples (optional, already seeded)
npm run seed

# 2. Run in development mode (Express API on :5000 + Vite on :5173)
npm run dev

# 3. Or build frontend and serve production bundle on :5000
npm run build
npm start

# 4. Run backend forensics & auth tests
npm test
```
