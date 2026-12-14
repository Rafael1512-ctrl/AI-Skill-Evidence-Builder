import { Suspense, lazy, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';

import { IdleSessionGuard } from './components/IdleSessionGuard.js';
import { AuthProvider } from './lib/auth.js';
import { HomePage } from './pages/HomePage.js';

const SignInPage = lazy(() =>
  import('./pages/SignInPage.js').then((module) => ({ default: module.SignInPage })),
);

const AdminShell = lazy(() =>
  import('./components/AdminShell.js').then((module) => ({ default: module.AdminShell })),
);
const CreditsRoute = lazy(() =>
  import('./components/CreditsRoute.js').then((module) => ({ default: module.CreditsRoute })),
);
const DashboardShell = lazy(() =>
  import('./components/DashboardShell.js').then((module) => ({ default: module.DashboardShell })),
);
const WorkspaceShell = lazy(() =>
  import('./components/DashboardShell.js').then((module) => ({ default: module.WorkspaceShell })),
);
const ProtectedRoute = lazy(() =>
  import('./components/ProtectedRoute.js').then((module) => ({ default: module.ProtectedRoute })),
);
const AdminPage = lazy(() =>
  import('./pages/AdminPage.js').then((module) => ({ default: module.AdminPage })),
);
const AuditDetailPage = lazy(() =>
  import('./pages/AuditDetailPage.js').then((module) => ({ default: module.AuditDetailPage })),
);
const AuditHistoryPage = lazy(() =>
  import('./pages/AuditHistoryPage.js').then((module) => ({ default: module.AuditHistoryPage })),
);
const AuditPage = lazy(() =>
  import('./pages/AuditPage.js').then((module) => ({ default: module.AuditPage })),
);
const EnhancementDetailPage = lazy(() =>
  import('./pages/EnhancementDetailPage.js').then((module) => ({
    default: module.EnhancementDetailPage,
  })),
);
const EnhancementHistoryPage = lazy(() =>
  import('./pages/EnhancementHistoryPage.js').then((module) => ({
    default: module.EnhancementHistoryPage,
  })),
);
const EnhancePage = lazy(() =>
  import('./pages/EnhancePage.js').then((module) => ({ default: module.EnhancePage })),
);
const HrdDashboardPage = lazy(() =>
  import('./pages/HrdDashboardPage.js').then((module) => ({ default: module.HrdDashboardPage })),
);
const JobSeekerDashboardPage = lazy(() =>
  import('./pages/JobSeekerDashboardPage.js').then((module) => ({
    default: module.JobSeekerDashboardPage,
  })),
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage.js').then((module) => ({ default: module.ProfilePage })),
);
const ScreeningJobPage = lazy(() =>
  import('./pages/ScreeningJobPage.js').then((module) => ({ default: module.ScreeningJobPage })),
);
const ScreeningPage = lazy(() =>
  import('./pages/ScreeningPage.js').then((module) => ({ default: module.ScreeningPage })),
);
const TestimonialsPage = lazy(() =>
  import('./pages/TestimonialsPage.js').then((module) => ({ default: module.TestimonialsPage })),
);

function RouteLoadingFallback() {
  return (
    <main
      aria-busy="true"
      className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 text-center"
    >
      <p role="status" className="text-sm text-[var(--color-content-muted)]">
        Memuat halaman…
      </p>
    </main>
  );
}

function NotFoundPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-semibold">Halaman tidak ditemukan</h1>
      <Link to="/" className="text-sm font-medium text-[var(--color-brand)]">
        Kembali ke beranda
      </Link>
    </main>
  );
}

/**
 * Application root: providers, then routes.
 *
 * The query client is created per app instance so tests get isolation, and
 * `AuthProvider` sits inside it because the session is derived from `GET /api/profile`.
 */
export function App() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 30_000 },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <IdleSessionGuard />
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/signin" element={<SignInPage />} />
              <Route
                path="/audit"
                element={
                  <ProtectedRoute>
                    <DashboardShell role="job-seeker">
                      <AuditPage />
                    </DashboardShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/audit/history"
                element={
                  <ProtectedRoute>
                    <DashboardShell role="job-seeker">
                      <AuditHistoryPage />
                    </DashboardShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/audit/history/:analysisId"
                element={
                  <ProtectedRoute>
                    <DashboardShell role="job-seeker">
                      <AuditDetailPage />
                    </DashboardShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/job-seeker"
                element={
                  <ProtectedRoute>
                    <DashboardShell role="job-seeker">
                      <JobSeekerDashboardPage />
                    </DashboardShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/hrd"
                element={
                  <ProtectedRoute>
                    <DashboardShell role="hrd">
                      <HrdDashboardPage />
                    </DashboardShell>
                  </ProtectedRoute>
                }
              />
              <Route path="/credits" element={<CreditsRoute />} />
              <Route path="/testimonials" element={<TestimonialsPage />} />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute>
                    <AdminShell>
                      <AdminPage />
                    </AdminShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/reports"
                element={
                  <ProtectedRoute>
                    <AdminShell>
                      <AdminPage />
                    </AdminShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/users"
                element={
                  <ProtectedRoute>
                    <AdminShell>
                      <AdminPage />
                    </AdminShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/billing"
                element={
                  <ProtectedRoute>
                    <AdminShell>
                      <AdminPage />
                    </AdminShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/ai-usage"
                element={
                  <ProtectedRoute>
                    <AdminShell>
                      <AdminPage />
                    </AdminShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/screening"
                element={
                  <ProtectedRoute>
                    <AdminShell>
                      <AdminPage />
                    </AdminShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/settings"
                element={
                  <ProtectedRoute>
                    <AdminShell>
                      <AdminPage />
                    </AdminShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/enhance"
                element={
                  <ProtectedRoute>
                    <DashboardShell role="job-seeker">
                      <EnhancePage />
                    </DashboardShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/enhance/history"
                element={
                  <ProtectedRoute>
                    <DashboardShell role="job-seeker">
                      <EnhancementHistoryPage />
                    </DashboardShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/enhance/history/:enhancementId"
                element={
                  <ProtectedRoute>
                    <DashboardShell role="job-seeker">
                      <EnhancementDetailPage />
                    </DashboardShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <WorkspaceShell>
                      <ProfilePage />
                    </WorkspaceShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/screening"
                element={
                  <ProtectedRoute>
                    <DashboardShell role="hrd">
                      <ScreeningPage />
                    </DashboardShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/screening/:jobId"
                element={
                  <ProtectedRoute>
                    <DashboardShell role="hrd">
                      <ScreeningJobPage />
                    </DashboardShell>
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
