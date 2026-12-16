import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useDetectRegion, useGetCart, getGetCartQueryKey, type Currency, type ProductVariant } from "@workspace/api-client-react";

export function formatMoney(cents: number, currency: Currency | string) {
  const v = (cents / 100).toLocaleString("de-CH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/’/g, "'");
  return currency === "CHF" ? `CHF ${v}` : `€${(cents / 100).toLocaleString("en-IE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function variantPrice(v: Pick<ProductVariant, "priceEurCents" | "priceChfCents">, c: Currency) {
  return c === "CHF" ? v.priceChfCents : v.priceEurCents;
}

export function errMsg(e: unknown, fallback = "Something went wrong") {
  const anyE = e as { data?: { error?: string }; message?: string } | null;
  return anyE?.data?.error || anyE?.message || fallback;
}

export function img(src?: string | null) {
  if (!src) return `${import.meta.env.BASE_URL}images/product-vase.jpg`;
  if (/^https?:/.test(src)) return src;
  return `${import.meta.env.BASE_URL.replace(/\/$/, "")}${src.startsWith("/") ? src : `/${src}`}`;
}

type ShopCtx = {
  currency: Currency;
  setCurrency: (c: Currency) => void;
  country: string;
  setCountry: (c: string) => void;
  cookieOpen: boolean;
  setCookieOpen: (b: boolean) => void;
  pulse: number;
  pulseCart: () => void;
  invalidateCart: () => void;
};

const Ctx = createContext<ShopCtx | null>(null);

export function ShopProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { data: region } = useDetectRegion();
  const [currency, setCurrencyState] = useState<Currency>(() => (localStorage.getItem("ng.currency") as Currency) || "EUR");
  const [country, setCountryState] = useState<string>(() => localStorage.getItem("ng.country") || "");
  const [cookieOpen, setCookieOpen] = useState(false);
  const [pulse, setPulse] = useState(0);

  useEffect(() => {
    if (!region) return;
    if (!localStorage.getItem("ng.currency")) setCurrencyState(region.currency);
    if (!localStorage.getItem("ng.country") && region.countryCode) setCountryState(region.countryCode);
  }, [region]);

  const setCurrency = useCallback((c: Currency) => { localStorage.setItem("ng.currency", c); setCurrencyState(c); }, []);
  const setCountry = useCallback((c: string) => { localStorage.setItem("ng.country", c); setCountryState(c); }, []);
  const pulseCart = useCallback(() => setPulse((p) => p + 1), []);
  const invalidateCart = useCallback(() => { qc.invalidateQueries({ queryKey: getGetCartQueryKey() }); }, [qc]);

  const value = useMemo(() => ({ currency, setCurrency, country, setCountry, cookieOpen, setCookieOpen, pulse, pulseCart, invalidateCart }),
    [currency, setCurrency, country, setCountry, cookieOpen, pulse, pulseCart, invalidateCart]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useShop() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useShop outside provider");
  return c;
}

export function useCart() {
  const { currency, country } = useShop();
  const params = { currency, ...(country ? { countryCode: country } : {}) };
  return useGetCart(params, { query: { queryKey: getGetCartQueryKey(params) } });
}
