/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ExamProvider, useExamContext } from './hooks/ExamContext';
import { AppShell } from './components/layout/AppShell';
import { ToastAndConfirmHost } from './components/layout/ToastContainer';
import { QuickWizardModal } from './components/modules/QuickWizardModal';
import { DashboardView } from './components/modules/DashboardView';
import { ExamsManagerView } from './components/modules/ExamsManagerView';
import { StudentsView } from './components/modules/StudentsView';
import { CandidateNumberView } from './components/modules/CandidateNumberView';
import { RoomAllocationView } from './components/modules/RoomAllocationView';
import { RoomMapView } from './components/modules/RoomMapView';
import { SeatingChartView } from './components/modules/SeatingChartView';
import { ScheduleView } from './components/modules/ScheduleView';
import { ProctorsView } from './components/modules/ProctorsView';
import { AttendancePapersView } from './components/modules/AttendancePapersView';
import { PrintExportView } from './components/modules/PrintExportView';
import { TemplatesView } from './components/modules/TemplatesView';
import { ResultsView } from './components/modules/ResultsView';
import { LookupView } from './components/modules/LookupView';
import { BackupSettingsView } from './components/modules/BackupSettingsView';
import { GuideView } from './components/modules/GuideView';

const WorkspaceContent: React.FC = () => {
  const { activeSection, loading } = useExamContext();

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-sm text-[#526764]">
        Đang tải dữ liệu kỳ thi trên thiết bị...
      </div>
    );
  }

  switch (activeSection) {
    case 'dashboard':
      return <DashboardView />;
    case 'exams':
      return <ExamsManagerView />;
    case 'students':
      return <StudentsView />;
    case 'numbering':
      return <CandidateNumberView />;
    case 'rooms':
      return <RoomAllocationView />;
    case 'roomMap':
      return <RoomMapView />;
    case 'seating':
      return <SeatingChartView />;
    case 'schedule':
      return <ScheduleView />;
    case 'proctors':
      return <ProctorsView />;
    case 'attendance':
      return <AttendancePapersView mode="attendance" />;
    case 'papers':
      return <AttendancePapersView mode="papers" />;
    case 'printExport':
      return <PrintExportView />;
    case 'results':
      return <ResultsView viewMode="entry" />;
    case 'reports':
      return <ResultsView viewMode="reports" />;
    case 'templates':
      return <TemplatesView />;
    case 'lookup':
      return <LookupView />;
    case 'backup':
      return <BackupSettingsView tab="backup" />;
    case 'settings':
      return <BackupSettingsView tab="settings" />;
    case 'guide':
      return <GuideView />;
    default:
      return <DashboardView />;
  }
};

export default function App() {
  return (
    <ExamProvider>
      <AppShell>
        <WorkspaceContent />
      </AppShell>
      <QuickWizardModal />
      <ToastAndConfirmHost />
    </ExamProvider>
  );
}
