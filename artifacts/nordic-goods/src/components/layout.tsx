import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { AnimatePresence, motion } from "framer-motion";
import { useUser, useClerk } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import { ShoppingBag, User, Menu, X } from "lucide-react";
import {
  useGetCookieConsent, getGetCookieConsentQueryKey, useSaveCookieConsent, useListCategories,
} from "@workspace/api-client-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { useShop, useCart } from "@/lib/store";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link href="/" className={`flex items-center gap-2.5 ${className}`} data-testid="link-home">
      <img src={`${basePath}/logo.svg`} alt="" className="h-7 w-7" />
      <span className="font-display text-[1.35rem] leading-none">Nordic<span className="italic text-primary">Goods</span></span>
    </Link>
  );
}

export function CurrencySwitch() {
  const { currency, setCurrency } = useShop();
  return (
    <div className="relative flex rounded-full border hairline p-0.5 text-[11px] font-mono" data-testid="switch-currency">
      {(["EUR", "CHF"] as const).map((c) => (
        <button key={c} onClick={() => setCurrency(c)} data-testid={`button-currency-${c}`}
          className={`relative z-10 px-2.5 py-1 rounded-full transition-colors ${currency === c ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
          {currency === c && <motion.span layoutId="cur" className="absolute inset-0 -z-10 rounded-full bg-secondary" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
          {c}
        </button>
      ))}
    </div>
  );
}

function AccountMenu() {
  const { user, isSignedIn, isLoaded } = useUser();
  const { signOut } = useClerk();
  const [, setLocation] = useLocation();
  if (!isLoaded) return <div className="h-8 w-8 rounded-full bg-muted animate-pulse" />;
  if (!isSignedIn) {
    return <Link href="/sign-in" className="text-sm link-u" data-testid="link-sign-in">Sign in</Link>;
  }
  const initials = (user.firstName?.[0] ?? user.primaryEmailAddress?.emailAddress?.[0] ?? "N").toUpperCase() + (user.lastName?.[0] ?? "").toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="h-8 w-8 rounded-full bg-secondary text-secondary-foreground text-[11px] font-mono grid place-items-center outline-none ring-offset-2 focus-visible:ring-2 ring-ring" data-testid="button-account-menu">
        {initials}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 rounded-sm">
        <div className="px-2 py-2">
          <p className="text-sm font-medium truncate">{user.fullName || "Your account"}</p>
          <p className="text-xs text-muted-foreground truncate">{user.primaryEmailAddress?.emailAddress}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => setLocation("/account")} data-testid="menu-account">Orders & addresses</DropdownMenuItem>
        <DropdownMenuItem onClick={() => setLocation("/admin")} data-testid="menu-admin">Studio admin</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => signOut({ redirectUrl: basePath || "/" })} data-testid="menu-sign-out">Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CartLink() {
  const { data } = useCart();
  const { pulse } = useShop();
  const count = data?.itemCount ?? 0;
  return (
    <Link href="/cart" className="relative flex items-center gap-1.5 text-sm" data-testid="link-cart">
      <ShoppingBag className="h-[18px] w-[18px]" strokeWidth={1.5} />
      <span key={pulse} className={`min-w-5 h-5 px-1 rounded-full grid place-items-center text-[10px] font-mono ${count ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"} ${pulse ? "bump" : ""}`} data-testid="text-cart-count">{count}</span>
    </Link>
  );
}

function Header() {
  const [loc] = useLocation();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => { setOpen(false); }, [loc]);
  useEffect(() => {
    const f = () => setScrolled(window.scrollY > 12);
    f(); window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  const nav = [["/shop", "Catalogue"], ["/shop?category=ceramics", "Ceramics"], ["/shop?category=furniture", "Furniture"], ["/shop?category=lighting", "Lighting"], ["/shop?category=textiles", "Textiles"]];
  return (
    <header className={`sticky top-0 z-40 transition-[background-color,border-color] duration-500 border-b ${scrolled ? "bg-background/85 backdrop-blur-md hairline" : "bg-background/0 border-transparent"}`}>
      <div className="mx-auto max-w-[1400px] px-5 md:px-10 h-16 flex items-center justify-between gap-6">
        <Logo />
        <nav className="hidden lg:flex items-center gap-7 text-[13px]">
          {nav.map(([h, l]) => <Link key={h} href={h} className="link-u text-foreground/80 hover:text-foreground" data-testid={`link-nav-${l.toLowerCase()}`}>{l}</Link>)}
        </nav>
        <div className="flex items-center gap-4">
          <div className="hidden sm:block"><CurrencySwitch /></div>
          <div className="hidden sm:block"><AccountMenu /></div>
          <CartLink />
          <button className="lg:hidden" onClick={() => setOpen(!open)} data-testid="button-mobile-menu">{open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="lg:hidden border-t hairline bg-background px-5 py-6 space-y-4">
            {nav.map(([h, l]) => <Link key={h} href={h} className="block font-display text-2xl">{l}</Link>)}
            <div className="flex items-center justify-between pt-4 border-t hairline"><CurrencySwitch /><AccountMenu /></div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

function Footer() {
  const { setCookieOpen } = useShop();
  const { data: cats } = useListCategories();
  return (
    <footer className="mt-32 bg-secondary text-secondary-foreground">
      <div className="mx-auto max-w-[1400px] px-5 md:px-10 pt-20 pb-10">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-12">
          <div className="md:col-span-5">
            <p className="font-display text-4xl md:text-5xl leading-[1.05] font-light">Fewer things,<br /><span className="italic text-[hsl(352_60%_70%)]">held longer.</span></p>
            <p className="mt-6 text-sm text-secondary-foreground/60 max-w-sm">Studio & showroom at Bredgade 34, 1260 Copenhagen K. Shipping across the EU and Switzerland, duties settled at our end.</p>
          </div>
          <div className="md:col-span-2 md:col-start-7">
            <p className="eyebrow !text-secondary-foreground/50 mb-4">Shop</p>
            <ul className="space-y-2 text-sm">
              <li><Link href="/shop" className="link-u">All pieces</Link></li>
              {cats?.map((c) => <li key={c.id}><Link href={`/shop?category=${c.slug}`} className="link-u">{c.name}</Link></li>)}
            </ul>
          </div>
          <div className="md:col-span-2">
            <p className="eyebrow !text-secondary-foreground/50 mb-4">Account</p>
            <ul className="space-y-2 text-sm">
              <li><Link href="/account" className="link-u">Orders</Link></li>
              <li><Link href="/cart" className="link-u">Cart</Link></li>
              <li><Link href="/admin" className="link-u">Studio admin</Link></li>
            </ul>
          </div>
          <div className="md:col-span-2">
            <p className="eyebrow !text-secondary-foreground/50 mb-4">Legal</p>
            <ul className="space-y-2 text-sm">
              <li><Link href="/legal/privacy" className="link-u" data-testid="link-privacy">Privacy</Link></li>
              <li><Link href="/legal/terms" className="link-u" data-testid="link-terms">Terms</Link></li>
              <li><Link href="/legal/returns" className="link-u" data-testid="link-returns">Returns & withdrawal</Link></li>
              <li><Link href="/legal/imprint" className="link-u" data-testid="link-imprint">Imprint</Link></li>
              <li><button onClick={() => setCookieOpen(true)} className="link-u text-left" data-testid="button-cookie-prefs">Cookie preferences</button></li>
            </ul>
          </div>
        </div>
        <div className="mt-20 pt-6 border-t border-secondary-foreground/15 flex flex-col md:flex-row justify-between gap-2 text-[11px] font-mono text-secondary-foreground/50">
          <span>NordicGoods ApS · CVR 41 87 22 90 · Data hosted in Frankfurt, EU</span>
          <span>Prices include VAT · EUR / CHF</span>
        </div>
      </div>
    </footer>
  );
}

function CookieBanner() {
  const qc = useQueryClient();
  const { cookieOpen, setCookieOpen } = useShop();
  const { data } = useGetCookieConsent();
  const save = useSaveCookieConsent();
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [detail, setDetail] = useState(false);
  const inited = useRef(false);
  useEffect(() => {
    if (data && !inited.current) { inited.current = true; setAnalytics(data.analytics); setMarketing(data.marketing); }
  }, [data]);
  useEffect(() => { if (cookieOpen) setDetail(true); }, [cookieOpen]);
  const show = cookieOpen || (data && !data.decided);
  const submit = (a: boolean, m: boolean) => save.mutate({ data: { analytics: a, marketing: m } }, {
    onSuccess: (r) => { qc.setQueryData(getGetCookieConsentQueryKey(), r); setCookieOpen(false); },
  });
  return (
    <AnimatePresence>
      {show && (
        <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ duration: 0.5, ease: [0.2, 0.7, 0.1, 1] }}
          className="fixed bottom-4 left-4 right-4 md:left-auto md:right-6 md:bottom-6 md:w-[420px] z-50 bg-card border hairline shadow-[0_30px_60px_-20px_hsl(200_28%_13%/0.35)] p-6" data-testid="banner-cookie">
          <p className="eyebrow mb-2">A note on cookies</p>
          <p className="font-display text-xl leading-snug">We keep only what the shop needs to work. Anything else waits for your yes.</p>
          {detail && (
            <div className="mt-5 space-y-3 text-sm">
              <label className="flex justify-between items-center"><span>Essential <span className="text-muted-foreground">— cart, session</span></span><Switch checked disabled /></label>
              <label className="flex justify-between items-center"><span>Analytics</span><Switch checked={analytics} onCheckedChange={setAnalytics} data-testid="switch-analytics" /></label>
              <label className="flex justify-between items-center"><span>Marketing</span><Switch checked={marketing} onCheckedChange={setMarketing} data-testid="switch-marketing" /></label>
            </div>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            <button disabled={save.isPending} onClick={() => submit(true, true)} className="px-4 py-2 bg-primary text-primary-foreground text-sm hover:bg-secondary transition-colors" data-testid="button-cookie-accept">Accept all</button>
            <button disabled={save.isPending} onClick={() => submit(false, false)} className="px-4 py-2 border hairline text-sm hover:bg-muted transition-colors" data-testid="button-cookie-essential">Essential only</button>
            {detail
              ? <button disabled={save.isPending} onClick={() => submit(analytics, marketing)} className="px-4 py-2 text-sm link-u" data-testid="button-cookie-save">Save choice</button>
              : <button onClick={() => setDetail(true)} className="px-4 py-2 text-sm link-u" data-testid="button-cookie-customise">Customise</button>}
          </div>
          <Link href="/legal/privacy" className="mt-4 inline-block text-xs text-muted-foreground link-u">Read the privacy policy</Link>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const [loc] = useLocation();
  useEffect(() => { window.scrollTo({ top: 0 }); }, [loc]);
  return (
    <div className="min-h-[100dvh] flex flex-col">
      <Header />
      <AnimatePresence mode="wait">
        <motion.main key={loc} className="flex-1" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.45, ease: [0.2, 0.7, 0.1, 1] }}>
          {children}
        </motion.main>
      </AnimatePresence>
      <Footer />
      <CookieBanner />
    </div>
  );
}

export function PageHead({ eyebrow, title, children }: { eyebrow: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mx-auto max-w-[1400px] px-5 md:px-10 pt-12 md:pt-20 pb-10 border-b hairline">
      <p className="eyebrow rise">{eyebrow}</p>
      <h1 className="font-display font-light text-5xl md:text-7xl mt-3 rise" style={{ animationDelay: "80ms" }}>{title}</h1>
      {children && <div className="mt-5 rise" style={{ animationDelay: "160ms" }}>{children}</div>}
    </div>
  );
}

export function Empty({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="py-24 flex flex-col items-center text-center">
      <svg width="88" height="88" viewBox="0 0 88 88" className="mb-6 text-foreground/25"><circle cx="44" cy="44" r="30" fill="none" stroke="currentColor" strokeWidth="1" /><path d="M24 60h40" stroke="hsl(var(--primary))" strokeWidth="1.5" /><path d="M36 60c0-14 4-22 8-28 4 6 8 14 8 28" fill="none" stroke="currentColor" strokeWidth="1" /></svg>
      <p className="font-display text-3xl">{title}</p>
      <p className="text-muted-foreground mt-2 max-w-sm text-sm">{body}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="py-20 text-center">
      <p className="eyebrow !text-destructive">Something interrupted us</p>
      <p className="font-display text-2xl mt-2">{message}</p>
      {onRetry && <button onClick={onRetry} className="mt-5 px-5 py-2 border hairline text-sm hover:bg-muted" data-testid="button-retry">Try again</button>}
    </div>
  );
}

export const btnPrimary = "inline-flex items-center justify-center gap-2 px-6 h-12 bg-primary text-primary-foreground text-sm tracking-wide hover:bg-secondary active:scale-[0.98] transition-[background-color,transform] duration-300 disabled:opacity-50 disabled:pointer-events-none";
export const btnGhost = "inline-flex items-center justify-center gap-2 px-5 h-11 border hairline text-sm hover:bg-foreground hover:text-background transition-colors duration-300 disabled:opacity-50";
export const inputCls = "w-full h-11 px-3 bg-card border border-input text-sm outline-none focus:border-foreground transition-colors placeholder:text-muted-foreground";
