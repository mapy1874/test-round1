import { type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import { Shell } from '@/components/shell';
import { ClockProvider } from '@/lib/bp';
import Marketplace from '@/pages/marketplace';
import AuctionRoom from '@/pages/auction';
import Sell from '@/pages/sell';
import WalletPage from '@/pages/wallet';
import Orders from '@/pages/orders';
import Notifications from '@/pages/notifications';
import Account from '@/pages/account';
import Admin from '@/pages/admin';
import Auth from '@/pages/auth';

const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, staleTime: 5_000 } } });

function Router() {
  return (
    <Shell>
      <RoutedErrorBoundary>
        <Switch>
          <Route path="/" component={Marketplace} />
          <Route path="/auctions/:id" component={AuctionRoom} />
          <Route path="/sell" component={Sell} />
          <Route path="/wallet" component={WalletPage} />
          <Route path="/orders" component={Orders} />
          <Route path="/notifications" component={Notifications} />
          <Route path="/account" component={Account} />
          <Route path="/admin" component={Admin} />
          <Route path="/auth" component={Auth} />
          <Route component={NotFound} />
        </Switch>
      </RoutedErrorBoundary>
    </Shell>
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
        <ClockProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
            <Router />
          </WouterRouter>
          <Toaster />
        </ClockProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
