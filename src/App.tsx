import { useState } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider } from './context/AuthContext';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { AppShell } from './components/layout/AppShell';
import { ProtectedRoute, PublicOnlyRoute } from './components/auth/RouteGuards';
import { SignInPage } from './pages/auth/SignInPage';
import { SignUpPage } from './pages/auth/SignUpPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { JoinInvitePage } from './pages/auth/JoinInvitePage';
import { WorkspacesListPage } from './pages/workspaces/WorkspacesListPage';
import { CreateWorkspacePage } from './pages/workspaces/CreateWorkspacePage';
import { JoinByCodePage } from './pages/workspaces/JoinByCodePage';
import { ShareInvitePage } from './pages/workspaces/ShareInvitePage';
import { TaskBoardPage } from './pages/tasks/TaskBoardPage';
import { CreateTaskPage } from './pages/tasks/CreateTaskPage';
import { TaskDetailPage } from './pages/tasks/TaskDetailPage';
import { EditTaskPage } from './pages/tasks/EditTaskPage';
import { SubmitEvidencePage } from './pages/tasks/SubmitEvidencePage';
import { ChatPage } from './pages/ChatPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { MembersPage } from './pages/MembersPage';
import { SettingsPage } from './pages/SettingsPage';
import type { TaskFilter } from './types/database';

export function App() {
  const [activeTaskFilter, setActiveTaskFilter] = useState<TaskFilter>('all');

  return (
    <ThemeProvider>
      <AuthProvider>
        <WorkspaceProvider>
          <BrowserRouter>
            <Routes>
              {/* Public Auth Routes (No theme switcher on Auth screens) */}
              <Route
                path="/login"
                element={
                  <PublicOnlyRoute>
                    <SignInPage />
                  </PublicOnlyRoute>
                }
              />
              <Route
                path="/signup"
                element={
                  <PublicOnlyRoute>
                    <SignUpPage />
                  </PublicOnlyRoute>
                }
              />
              <Route
                path="/forgot-password"
                element={
                  <PublicOnlyRoute>
                    <ForgotPasswordPage />
                  </PublicOnlyRoute>
                }
              />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/join/:inviteCode" element={<JoinInvitePage />} />

              {/* Protected App Routes */}
              <Route
                element={
                  <ProtectedRoute>
                    <AppShell
                      activeTaskFilter={activeTaskFilter}
                      onSelectTaskFilter={setActiveTaskFilter}
                    >
                      <Outlet />
                    </AppShell>
                  </ProtectedRoute>
                }
              >
                <Route path="/" element={<Navigate to="/tasks" replace />} />
                <Route
                  path="/tasks"
                  element={
                    <TaskBoardPage
                      activeFilter={activeTaskFilter}
                      onFilterChange={setActiveTaskFilter}
                    />
                  }
                />
                <Route path="/tasks/new" element={<CreateTaskPage />} />
                <Route path="/tasks/:taskId" element={<TaskDetailPage />} />
                <Route path="/tasks/:taskId/edit" element={<EditTaskPage />} />
                <Route path="/tasks/:taskId/evidence" element={<SubmitEvidencePage />} />
                <Route path="/workspaces" element={<WorkspacesListPage />} />
                <Route path="/workspaces/new" element={<CreateWorkspacePage />} />
                <Route path="/workspaces/join" element={<JoinByCodePage />} />
                <Route path="/invite" element={<ShareInvitePage />} />
                <Route path="/chat" element={<ChatPage />} />
                <Route path="/documents" element={<DocumentsPage />} />
                <Route path="/members" element={<MembersPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/tasks" replace />} />
            </Routes>
          </BrowserRouter>
        </WorkspaceProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
