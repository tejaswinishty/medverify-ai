import { useCallback, useEffect, useState } from 'react';
import { api, getStoredToken, setStoredToken } from './api.js';
import LoginView from './components/LoginView.jsx';
import Sidebar from './components/Sidebar.jsx';
import DashboardView from './components/DashboardView.jsx';
import ScannerView from './components/ScannerView.jsx';
import DatasetView from './components/DatasetView.jsx';
import CasesView from './components/CasesView.jsx';

export default function App() {
  const [officer, setOfficer] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');

  const [dashboardData, setDashboardData] = useState(null);
  const [datasetItems, setDatasetItems] = useState([]);
  const [cases, setCases] = useState([]);
  const [loadingData, setLoadingData] = useState(false);

  const [scannerRequest, setScannerRequest] = useState(null);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [dash, ds, cs] = await Promise.all([api.dashboard(), api.dataset(), api.cases()]);
      setDashboardData(dash);
      setDatasetItems(ds.items || []);
      setCases(cs.cases || []);
    } catch (err) {
      console.error('Failed to load officer workspace:', err);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }
    api
      .me()
      .then((res) => {
        setOfficer(res.officer);
      })
      .catch(() => {
        setStoredToken(null);
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  useEffect(() => {
    if (officer) {
      loadWorkspaceData();
    }
  }, [officer, loadWorkspaceData]);

  function handleLogout() {
    setStoredToken(null);
    setOfficer(null);
    setDashboardData(null);
    setActiveTab('dashboard');
  }

  function handleTriggerDatasetScan(datasetId, mode = 'pixel-diff') {
    setScannerRequest({ datasetId, mode, nonce: Date.now() });
    setActiveTab('scanner');
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm font-mono">
        Verifying Officer Session...
      </div>
    );
  }

  if (!officer) {
    return <LoginView onAuthenticated={(prof) => setOfficer(prof)} />;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col lg:flex-row">
      <Sidebar
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        officer={officer}
        onLogout={handleLogout}
      />

      <main className="flex-1 min-w-0 p-5 md:p-8 forensic-grid overflow-y-auto">
        <div className="max-w-7xl mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              data={dashboardData}
              loading={loadingData}
              onOpenScanner={() => setActiveTab('scanner')}
              onOpenDataset={() => setActiveTab('dataset')}
              onInspectDatasetSample={(id) => handleTriggerDatasetScan(id, 'pixel-diff')}
            />
          )}

          {activeTab === 'scanner' && (
            <ScannerView
              datasetItems={datasetItems}
              initialRequest={scannerRequest}
              officer={officer}
              onCaseSaved={loadWorkspaceData}
            />
          )}

          {activeTab === 'dataset' && (
            <DatasetView
              items={datasetItems}
              onRunDatasetPixelDiff={(item) => handleTriggerDatasetScan(item.id, 'pixel-diff')}
              onRunDatasetSingleEla={(item) => handleTriggerDatasetScan(item.id, 'single-ela')}
            />
          )}

          {activeTab === 'cases' && (
            <CasesView
              cases={cases}
              onRefreshCases={loadWorkspaceData}
              onInspectDatasetSample={(id) => handleTriggerDatasetScan(id, 'pixel-diff')}
            />
          )}
        </div>
      </main>
    </div>
  );
}
