import React, { useState } from 'react';
import { HashRouter, Routes, Route, Link } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import ApplicationList from './pages/ApplicationList';
import ApplicationDetail from './pages/ApplicationDetail';
import CalendarView from './pages/CalendarView';
import TodoList from './pages/TodoList';
import ResumeManager from './pages/ResumeManager';
import Analytics from './pages/Analytics';
import PlanList from './pages/PlanList';
import ApplicationModal from './components/ApplicationModal';
import ErrorBoundary from './components/ErrorBoundary';
import { Application } from './types';

const NotFound: React.FC = () => (
  <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '14px' }}>
    <p className="eyebrow" style={{ color: 'var(--text-muted)', margin: 0 }}>404</p>
    <h2 style={{ fontSize: '22px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>这个页面不存在</h2>
    <Link
      to="/"
      style={{
        padding: '9px 16px',
        borderRadius: 'var(--radius-sm)',
        background: 'var(--accent)',
        color: '#fff',
        fontSize: '13px',
        fontWeight: 600,
        textDecoration: 'none',
        boxShadow: 'var(--shadow-glow)'
      }}
    >
      返回投递列表
    </Link>
  </div>
);

const App: React.FC = () => {
  const [showApplicationModal, setShowApplicationModal] = useState(false);
  const [editingApplication, setEditingApplication] = useState<Application | null>(null);

  const handleEditApplication = (application: Application) => {
    setEditingApplication(application);
    setShowApplicationModal(true);
  };

  const handleCloseModal = () => {
    setShowApplicationModal(false);
    setEditingApplication(null);
  };

  return (
    <HashRouter>
      <div style={{ display: 'flex', height: '100vh', background: 'var(--bg-primary)', overflow: 'hidden' }}>
        <Sidebar onNewApplication={() => setShowApplicationModal(true)} />

        <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>
          <ErrorBoundary>
            <Routes>
              <Route path="/" element={<ApplicationList onEditApplication={handleEditApplication} />} />
              <Route path="/application/:id" element={<ApplicationDetail />} />
              <Route path="/calendar" element={<CalendarView />} />
              <Route path="/todos" element={<TodoList />} />
              <Route path="/resumes" element={<ResumeManager />} />
              <Route path="/analytics" element={<Analytics />} />
              <Route path="/plans" element={<PlanList />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </ErrorBoundary>
        </main>

        {showApplicationModal && (
          <ApplicationModal
            onClose={handleCloseModal}
            editApplication={editingApplication || undefined}
          />
        )}
      </div>
    </HashRouter>
  );
};

export default App;
