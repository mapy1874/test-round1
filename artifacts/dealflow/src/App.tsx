import { type ReactNode, useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Route, Switch, Redirect, useLocation, Router as WouterRouter } from 'wouter';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AppShell } from '@/components/app-shell';
import { ErrorState, Wordmark } from '@/components/kit';
import { useSession, errMsg } from '@/lib/session';
import NotFound from '@/pages/not-found';
import DashboardPage from '@/pages/dashboard';
import PipelinePage from '@/pages/pipeline';
import CompaniesPage from '@/pages/companies';
import CompanyDetailPage from '@/pages/company-detail';
import ContactsPage from '@/pages/contacts';
import SettingsPage from '@/pages/settings';
import { LoginPage, SignupPage, VerifyPage, ForgotPage, ResetPage, InvitePage, OnboardingPage } from '@/pages/auth';
import { PrivacyPage, TermsPage } from '@/pages/legal';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: true, retry: (n, e) => n < 1 && ((e as { status?: number })?.status ?? 500) >= 500 },
  },
});

const AUTH_ONLY = ['/login', '/signup', '/forgot-password', '/reset-password', '/verify', '/onboarding'];

function Splash() {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-background">
      <div className="pulse-dot"><Wordmark /></div>
      <div className="h-0.5 w-32 overflow-hidden rounded bg-muted"><div className="h-full w-1/2 bg-primary grow" /></div>
    </div>
  );
}

function Router() {
  const [loc] = useLocation();
  const sessionQ = useSession();
  const s = sessionQ.data;
  useEffect(()=>{
    const title: Record<string,string> = {"/":"Overview","/pipeline":"Pipeline","/companies":"Companies","/contacts":"Contacts","/settings":"Settings","/login":"Sign in","/signup":"Create account","/verify":"Verify email","/forgot-password":"Reset password","/reset-password":"Set password","/invite":"Join workspace","/onboarding":"Create workspace","/privacy":"Privacy","/terms":"Terms"};
    document.title=`${title[loc]??(loc.startsWith("/companies/")?"Company details":"Page not found")} · DealFlow`;
  },[loc]);

  if (loc === '/privacy') return <PrivacyPage />;
  if (loc === '/terms') return <TermsPage />;
  if (sessionQ.isLoading) return <Splash />;
  if (sessionQ.isError || !s) {
    return <div className="mx-auto max-w-md px-5 py-24"><ErrorState message={`DealFlow could not reach its server. ${errMsg(sessionQ.error, '')}`} onRetry={() => sessionQ.refetch()} /></div>;
  }

  if (!s.authenticated) {
    return (
      <Switch>
        <Route path="/login">{() => <LoginPage session={s} />}</Route>
        <Route path="/signup">{() => <SignupPage session={s} />}</Route>
        <Route path="/forgot-password">{() => <ForgotPage session={s} />}</Route>
        <Route path="/reset-password" component={ResetPage} />
        <Route path="/invite">{() => <InvitePage session={s} />}</Route>
        <Route path="/verify">{() => <VerifyPage session={s} />}</Route>
        <Route><Redirect to="/login" /></Route>
      </Switch>
    );
  }

  if (!s.verified && !s.demo) {
    if (loc === '/invite') return <InvitePage session={s} />;
    if (loc !== '/verify') return <Redirect to="/verify" />;
    return <VerifyPage session={s} />;
  }

  if (!s.workspace) {
    if (loc === '/invite') return <InvitePage session={s} />;
    if (loc !== '/onboarding') return <Redirect to="/onboarding" />;
    return <OnboardingPage session={s} />;
  }

  if (loc === '/invite') return <InvitePage session={s} />;
  if (AUTH_ONLY.includes(loc)) return <Redirect to="/" />;

  return (
    <AppShell session={s}>
      <RoutedErrorBoundary>
        <Switch>
          <Route path="/">{() => <DashboardPage session={s} />}</Route>
          <Route path="/pipeline" component={PipelinePage} />
          <Route path="/companies" component={CompaniesPage} />
          <Route path="/companies/:id" component={CompanyDetailPage} />
          <Route path="/contacts" component={ContactsPage} />
          <Route path="/settings">{() => <SettingsPage session={s} />}</Route>
          <Route component={NotFound} />
        </Switch>
      </RoutedErrorBoundary>
    </AppShell>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
