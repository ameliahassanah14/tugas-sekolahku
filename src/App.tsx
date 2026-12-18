import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AuthPage } from './components/AuthPage.tsx';
import { AppShell, NavTab } from './components/AppShell.tsx';
import { TeacherDashboard } from './components/teacher/TeacherDashboard.tsx';
import { TeacherAssignments } from './components/teacher/TeacherAssignments.tsx';
import { TeacherSubmissions } from './components/teacher/TeacherSubmissions.tsx';
import { TeacherAnalytics } from './components/teacher/TeacherAnalytics.tsx';
import { StudentDashboard } from './components/student/StudentDashboard.tsx';
import { StudentTasks } from './components/student/StudentTasks.tsx';
import { StudentAnalytics } from './components/student/StudentAnalytics.tsx';
import { StudentNotes } from './components/student/StudentNotes.tsx';
import { AcademicCalendar } from './components/shared/AcademicCalendar.tsx';
import { ProfileSettings } from './components/shared/ProfileSettings.tsx';
import { AdminPortal } from './components/admin/AdminPortal.tsx';

function MainApp() {
  const { user, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [createAssignmentSignal, setCreateAssignmentSignal] = useState(0);
  const [targetAssignmentId, setTargetAssignmentId] = useState<number | null>(null);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5FAFF] dark:bg-slate-950 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Memuat Tugas Akademikku...
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  const isTeacher = user.role === 'teacher' || user.role === 'admin';

  const handleQuickCreateAssignment = () => {
    if (!isTeacher) return;
    setActiveTab('assignments');
    setCreateAssignmentSignal((n) => n + 1);
  };

  const handleNavigateLink = (linkPath: string) => {
    if (linkPath.startsWith('/assignments/')) {
      const id = Number(linkPath.replace('/assignments/', ''));
      if (Number.isInteger(id)) {
        if (isTeacher) {
          setActiveTab('assignments');
        } else {
          setTargetAssignmentId(id);
          setActiveTab('tasks');
        }
        return;
      }
    }
    if (linkPath === '/submissions' && isTeacher) {
      setActiveTab('submissions');
      return;
    }
    if (linkPath === '/assignments') {
      setActiveTab(isTeacher ? 'assignments' : 'tasks');
      return;
    }
    if (linkPath === '/tasks' && !isTeacher) {
      setActiveTab('tasks');
    }
  };

  // Strict RBAC guard on activeTab
  const safeTeacherTab: NavTab = [
    'dashboard',
    'assignments',
    'submissions',
    'calendar',
    'analytics',
    'school_manage',
    'profile',
  ].includes(activeTab)
    ? activeTab
    : 'dashboard';

  const safeStudentTab: NavTab = ['dashboard', 'tasks', 'calendar', 'analytics', 'notes', 'profile'].includes(
    activeTab
  )
    ? activeTab
    : 'dashboard';

  const currentTab = isTeacher ? safeTeacherTab : safeStudentTab;

  return (
    <AppShell
      activeTab={currentTab}
      onSelectTab={setActiveTab}
      onQuickCreateAssignment={isTeacher ? handleQuickCreateAssignment : undefined}
      onNavigateLink={handleNavigateLink}
    >
      {isTeacher ? (
        <>
          {currentTab === 'dashboard' && (
            <TeacherDashboard
              onNavigate={setActiveTab}
              onCreateAssignment={handleQuickCreateAssignment}
            />
          )}
          {currentTab === 'assignments' && (
            <TeacherAssignments openCreateSignal={createAssignmentSignal} />
          )}
          {currentTab === 'submissions' && <TeacherSubmissions />}
          {currentTab === 'calendar' && <AcademicCalendar onNavigateLink={handleNavigateLink} />}
          {currentTab === 'analytics' && <TeacherAnalytics />}
          {currentTab === 'school_manage' && <AdminPortal />}
          {currentTab === 'profile' && <ProfileSettings />}
        </>
      ) : (
        <>
          {currentTab === 'dashboard' && (
            <StudentDashboard
              onNavigate={setActiveTab}
              onOpenAssignment={(id) => {
                setTargetAssignmentId(id);
                setActiveTab('tasks');
              }}
            />
          )}
          {currentTab === 'tasks' && (
            <StudentTasks
              initialAssignmentId={targetAssignmentId}
              onClearInitialAssignment={() => setTargetAssignmentId(null)}
            />
          )}
          {currentTab === 'calendar' && <AcademicCalendar onNavigateLink={handleNavigateLink} />}
          {currentTab === 'analytics' && <StudentAnalytics />}
          {currentTab === 'notes' && <StudentNotes />}
          {currentTab === 'profile' && <ProfileSettings />}
        </>
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MainApp />
    </AuthProvider>
  );
}
