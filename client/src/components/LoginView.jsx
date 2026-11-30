import { useState } from 'react';
import { ShieldCheck, Lock, Mail, BadgeCheck, ScanSearch, FileWarning, Database } from 'lucide-react';
import { api, setStoredToken } from '../api.js';

const DEMO_OFFICERS = [
  {
    name: 'Inspector Maya Lin',
    role: 'Lead Fraud Investigator • SIU',
    badge: 'MV-SIU-104',
    email: 'officer@medverify.gov',
    password: 'MedFraud#2026',
  },
  {
    name: 'Agent Marcus Reed',
    role: 'Senior Claims Auditor • CMS',
    badge: 'MV-CMS-209',
    email: 'auditor@medverify.gov',
    password: 'AuditShield#2026',
  },
];

export default function LoginView({ onAuthenticated }) {
  const [email, setEmail] = useState('officer@medverify.gov');
  const [password, setPassword] = useState('MedFraud#2026');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await api.login(email, password);
      setStoredToken(data.token);
      onAuthenticated(data.officer);
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(account) {
    setEmail(account.email);
    setPassword(account.password);
    setError('');
  }

  return (
    <div className="min-h-screen bg-slate-950 forensic-grid flex items-center justify-center p-4 md:p-8">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden border border-slate-800 bg-slate-900/90 shadow-2xl shadow-cyan-950/30">
        {/* Left Briefing Panel */}
        <div className="lg:col-span-6 p-8 md:p-10 bg-gradient-to-br from-slate-900 via-slate-900 to-cyan-950/60 border-b lg:border-b-0 lg:border-r border-slate-800 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs font-semibold tracking-wide uppercase mb-6">
              <ShieldCheck className="w-4 h-4" />
              Healthcare Fraud Intelligence Portal
            </div>

            <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-white mb-3">
              MedVerify <span className="text-cyan-400">AI</span>
            </h1>
            <p className="text-slate-300 text-sm md:text-base leading-relaxed mb-8">
              Authorized Fraud Officer workstation for pixel-level healthcare document tampering detection,
              region localization, and forensic claim auditing.
            </p>

            <div className="space-y-4">
              <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80">
                <ScanSearch className="w-5 h-5 text-cyan-400 mt-0.5 shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-slate-100">Pixel-Difference &amp; ELA Forensics</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Compare suspect claims against originals pixel-by-pixel or run standalone Error Level Analysis.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80">
                <FileWarning className="w-5 h-5 text-rose-400 mt-0.5 shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-slate-100">Tampered Zone Localization</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Pinpoints altered billing totals, ICD-10/CPT codes, forged signatures, and dosage edits with zoomed diffs.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80">
                <Database className="w-5 h-5 text-emerald-400 mt-0.5 shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-slate-100">Curated Healthcare Fraud Dataset</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Includes hospital invoices, CMS-1500 claims, prescriptions, and diagnostic lab report benchmarks.
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400 font-mono">
            <span>HIPAA AUDIT LOGGING ACTIVE</span>
            <span className="text-emerald-400">● SECURE NODE</span>
          </div>
        </div>

        {/* Right Officer Login Form */}
        <div className="lg:col-span-6 p-8 md:p-10 flex flex-col justify-center">
          <div className="mb-6">
            <h2 className="text-2xl font-bold text-white">Officer Sign In</h2>
            <p className="text-sm text-slate-400 mt-1">
              Enter your SIU / Compliance officer credentials to access the forensics console.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Officer Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="officer@medverify.gov"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 text-sm focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Access Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 text-sm focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold text-sm transition cursor-pointer shadow-lg shadow-cyan-500/20"
            >
              {loading ? 'Verifying Credentials...' : 'Authenticate & Enter Portal'}
            </button>
          </form>

          {/* Demo Officer Credentials */}
          <div className="mt-7 pt-6 border-t border-slate-800">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
              <BadgeCheck className="w-4 h-4 text-cyan-400" />
              Authorized Officer Demo Credentials (Click to Autofill)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {DEMO_OFFICERS.map((acc) => (
                <button
                  key={acc.badge}
                  type="button"
                  onClick={() => fillDemo(acc)}
                  className="text-left p-3 rounded-xl bg-slate-950/80 hover:bg-slate-800/80 border border-slate-800 hover:border-cyan-500/40 transition cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-100">{acc.name}</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300">
                      {acc.badge}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{acc.role}</div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1.5 truncate">
                    {acc.email} / {acc.password}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
