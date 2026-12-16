import { useEffect, useRef, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ClerkProvider, SignIn, SignUp, useClerk, useAuth } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { shadcn } from '@clerk/themes';
import { Route, Switch, useLocation, Redirect, Router as WouterRouter } from 'wouter';
import { useMergeGuestCart } from '@workspace/api-client-react';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { Shell, Logo } from '@/components/layout';
import { ShopProvider, useShop } from '@/lib/store';
import Home from '@/pages/home';
import Shop from '@/pages/shop';
import ProductPage from '@/pages/product';
import CartPage from '@/pages/cart';
import Checkout from '@/pages/checkout';
import HostedCheckout from '@/pages/hosted-checkout';
import OrderConfirmation from '@/pages/order-confirmation';
import Account from '@/pages/account';
import Admin from '@/pages/admin';
import Legal from '@/pages/legal';

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false } } });

const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);

const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || '/'
    : path;
}

if (!clerkPubKey) {
  throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY in .env file');
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: 'clerk',
  options: {
    logoPlacement: 'inside' as const,
    logoLinkUrl: basePath || '/',
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: 'hsl(352 58% 33%)',
    colorForeground: 'hsl(200 28% 13%)',
    colorMutedForeground: 'hsl(200 10% 38%)',
    colorDanger: 'hsl(8 70% 42%)',
    colorBackground: 'hsl(40 40% 95%)',
    colorInput: 'hsl(38 33% 92%)',
    colorInputForeground: 'hsl(200 28% 13%)',
    colorNeutral: 'hsl(200 28% 13%)',
    fontFamily: "'Manrope', sans-serif",
    borderRadius: '0.125rem',
  },
  elements: {
    rootBox: 'w-full flex justify-center',
    cardBox: 'bg-[hsl(40_40%_95%)] rounded-none w-[440px] max-w-full overflow-hidden border border-[hsl(36_18%_80%)] shadow-[0_40px_80px_-30px_hsl(200_28%_13%/0.35)]',
    card: '!shadow-none !border-0 !bg-transparent !rounded-none',
    footer: '!shadow-none !border-0 !bg-transparent !rounded-none',
    headerTitle: "font-['Fraunces'] text-3xl font-light text-[hsl(200_28%_13%)]",
    headerSubtitle: 'text-[hsl(200_10%_38%)]',
    socialButtonsBlockButtonText: 'text-[hsl(200_28%_13%)] font-medium',
    formFieldLabel: 'text-[hsl(200_28%_13%)] text-xs uppercase tracking-wider',
    footerActionLink: 'text-[hsl(352_58%_33%)] font-semibold',
    footerActionText: 'text-[hsl(200_10%_38%)]',
    dividerText: 'text-[hsl(200_10%_38%)]',
    identityPreviewEditButton: 'text-[hsl(352_58%_33%)]',
    formFieldSuccessText: 'text-[hsl(150_35%_28%)]',
    alertText: 'text-[hsl(200_28%_13%)]',
    logoBox: 'h-10 justify-center',
    logoImage: 'h-10 w-10',
    socialButtonsBlockButton: 'rounded-none border-[hsl(36_18%_80%)] bg-[hsl(38_33%_92%)]',
    formButtonPrimary: 'rounded-none bg-[hsl(352_58%_33%)] text-[hsl(38_40%_94%)] h-11 normal-case text-sm',
    formFieldInput: 'rounded-none bg-[hsl(38_33%_92%)] border-[hsl(36_16%_74%)] h-11',
    footerAction: 'justify-center',
    dividerLine: 'bg-[hsl(36_18%_80%)]',
    alert: 'rounded-none border-[hsl(8_70%_42%/0.3)] bg-[hsl(8_70%_42%/0.06)]',
    otpCodeFieldInput: 'rounded-none border-[hsl(36_16%_74%)]',
    formFieldRow: 'gap-3',
    main: 'gap-5',
  },
};

function AuthFrame({ children, side }: { children: ReactNode; side: string }) {
  return (
    <div className="min-h-[100dvh] grid lg:grid-cols-2">
      <div className="hidden lg:block relative overflow-hidden">
        <img src={`${basePath}/images/hero.jpg`} alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-[hsl(200_28%_13%/0.35)]" />
        <div className="absolute bottom-12 left-12 right-12 text-[hsl(38_40%_94%)]">
          <p className="font-mono text-[11px] tracking-[0.2em] uppercase opacity-70">NordicGoods · Copenhagen</p>
          <p className="font-display text-5xl font-light mt-3 leading-[1.05]">{side}</p>
        </div>
      </div>
      <div className="flex flex-col items-center justify-center bg-background px-4 py-12 gap-8">
        <Logo />
        {children}
      </div>
    </div>
  );
}

function SignInPage() {
  return (
    <AuthFrame side="Welcome back to the quiet room.">
      <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} />
    </AuthFrame>
  );
}

function SignUpPage() {
  return (
    <AuthFrame side="Save addresses, follow deliveries, keep a shortlist.">
      <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} />
    </AuthFrame>
  );
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const queryClient = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (
        prevUserIdRef.current !== undefined &&
        prevUserIdRef.current !== userId
      ) {
        queryClient.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, queryClient]);

  return null;
}

function GuestCartMerger() {
  const { isSignedIn, userId } = useAuth();
  const merge = useMergeGuestCart();
  const mergeRef = useRef(merge.mutate);
  mergeRef.current = merge.mutate;
  const { invalidateCart } = useShop();
  const invRef = useRef(invalidateCart);
  invRef.current = invalidateCart;
  useEffect(() => {
    if (!isSignedIn || !userId) return;
    const key = `ng.merged.${userId}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    mergeRef.current(undefined, { onSettled: () => invRef.current() });
  }, [isSignedIn, userId]);
  return null;
}

function Protected({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) return <div className="min-h-[60dvh] grid place-items-center"><div className="h-2 w-40 bg-muted animate-pulse" /></div>;
  if (!isSignedIn) return <Redirect to="/sign-in" />;
  return <>{children}</>;
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function Router() {
  return (
    <Switch>
      <Route path="/sign-in/*?" component={SignInPage} />
      <Route path="/sign-up/*?" component={SignUpPage} />
      <Route>
        <Shell>
          <RoutedErrorBoundary>
            <Switch>
              <Route path="/" component={Home} />
              <Route path="/shop" component={Shop} />
              <Route path="/product/:slug" component={ProductPage} />
              <Route path="/cart" component={CartPage} />
              <Route path="/checkout" component={Checkout} />
              <Route path="/checkout/hosted" component={HostedCheckout} />
              <Route path="/order-confirmation" component={OrderConfirmation} />
              <Route path="/account"><Protected><Account /></Protected></Route>
              <Route path="/admin"><Protected><Admin /></Protected></Route>
              <Route path="/legal/privacy">{() => <Legal doc="privacy" />}</Route>
              <Route path="/legal/terms">{() => <Legal doc="terms" />}</Route>
              <Route path="/legal/returns">{() => <Legal doc="returns" />}</Route>
              <Route path="/legal/imprint">{() => <Legal doc="imprint" />}</Route>
              <Route component={NotFound} />
            </Switch>
          </RoutedErrorBoundary>
        </Shell>
      </Route>
    </Switch>
  );
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();

  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: { start: { title: 'Welcome back', subtitle: 'Sign in to your NordicGoods account' } },
        signUp: { start: { title: 'Create your account', subtitle: 'Orders, addresses and returns in one place' } },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <QueryClientProvider client={queryClient}>
        <ClerkQueryClientCacheInvalidator />
        <ShopProvider>
          <GuestCartMerger />
          <TooltipProvider>
            <Router />
            <Toaster />
          </TooltipProvider>
        </ShopProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

function App() {
  return (
    <WouterRouter base={basePath}>
      <ClerkProviderWithRoutes />
    </WouterRouter>
  );
}

export default App;
