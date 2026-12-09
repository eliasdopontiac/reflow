import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DesktopLayout } from '@/components/layout/DesktopLayout';
import { AlarmsPage } from '@/pages/AlarmsPage';
import { DisplayKiosk } from '@/pages/DisplayKiosk';
import { DisplayPreview } from '@/pages/DisplayPreview';
import { HistoryPage } from '@/pages/HistoryPage';
import { HubUsbPage } from '@/pages/HubUsbPage';
import { OverviewPage } from '@/pages/OverviewPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { TelemetryPage } from '@/pages/TelemetryPage';
import { useReflowStore } from '@/store/useReflowStore';

export function App() {
  const init = useReflowStore((s) => s.init);

  useEffect(() => {
    init();
  }, [init]);

  return (
    <BrowserRouter>
      <Routes>
        {/* Interface dedicada Display 7" (Kiosk local na Raspberry Pi) */}
        <Route
          path="/display"
          element={
            <div className="h-screen w-screen overflow-hidden">
              <DisplayKiosk />
            </div>
          }
        />

        {/* Preview do Display 7" nas 3 resoluções (800x480, 1024x600, 1280x720) */}
        <Route path="/display-preview" element={<DisplayPreview />} />

        {/* Dashboard Web Desktop (PC via cabo Ethernet direto) */}
        <Route path="/" element={<DesktopLayout />}>
          <Route index element={<OverviewPage />} />
          <Route path="telemetria" element={<TelemetryPage />} />
          <Route path="hub" element={<HubUsbPage />} />
          <Route path="alarmes" element={<AlarmsPage />} />
          <Route path="historico" element={<HistoryPage />} />
          <Route path="configuracoes" element={<SettingsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
