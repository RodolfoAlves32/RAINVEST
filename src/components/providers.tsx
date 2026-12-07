"use client";

import * as React from "react";
import useSWR from "swr";
import { fetcher, request } from "@/lib/client/api";
import { createEngine, type Engine } from "@/lib/finance/engine";
import type { FinanceData } from "@/lib/types";

/* ---------------------------------------------------------------- Tema */

type Theme = "dark" | "light";
const ThemeCtx = React.createContext<{ theme: Theme; setTheme: (t: Theme) => void }>({ theme: "dark", setTheme: () => {} });
export const useTheme = () => React.useContext(ThemeCtx);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = React.useState<Theme>("dark");
  React.useEffect(() => {
    setThemeState(document.documentElement.classList.contains("dark") ? "dark" : "light");
  }, []);
  const setTheme = React.useCallback((t: Theme) => {
    setThemeState(t);
    document.documentElement.classList.toggle("dark", t === "dark");
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "dark" ? "#08090a" : "#f6f7f7");
    try { localStorage.setItem("ra-theme", t); } catch {}
    request("POST", "/api/actions/settings", { theme: t }).catch(() => {});
  }, []);
  return <ThemeCtx.Provider value={{ theme, setTheme }}>{children}</ThemeCtx.Provider>;
}

/* ---------------------------------------------------------------- Privacidade */

const PrivacyCtx = React.createContext<{ hidden: boolean; toggle: () => void }>({ hidden: false, toggle: () => {} });
export const usePrivacy = () => React.useContext(PrivacyCtx);

export function PrivacyProvider({ children }: { children: React.ReactNode }) {
  const [hidden, setHidden] = React.useState(false);
  React.useEffect(() => {
    try { setHidden(localStorage.getItem("ra-privacy") === "1"); } catch {}
  }, []);
  React.useEffect(() => {
    document.documentElement.classList.toggle("privacy", hidden);
  }, [hidden]);
  const toggle = React.useCallback(() => {
    setHidden((h) => {
      try { localStorage.setItem("ra-privacy", h ? "0" : "1"); } catch {}
      return !h;
    });
  }, []);
  return <PrivacyCtx.Provider value={{ hidden, toggle }}>{children}</PrivacyCtx.Provider>;
}

/* ---------------------------------------------------------------- Dados financeiros */

interface FinanceCtxValue { data: FinanceData | undefined; engine: Engine | undefined; error: Error | undefined; isLoading: boolean; reload: () => void }
const FinanceCtx = React.createContext<FinanceCtxValue>({ data: undefined, engine: undefined, error: undefined, isLoading: true, reload: () => {} });

export function FinanceProvider({ children }: { children: React.ReactNode }) {
  const { data, error, isLoading, mutate } = useSWR<FinanceData>("/api/data", fetcher as (u: string) => Promise<FinanceData>, { revalidateOnFocus: true, keepPreviousData: true });
  const engine = React.useMemo(() => (data ? createEngine(data) : undefined), [data]);
  return <FinanceCtx.Provider value={{ data, engine, error, isLoading, reload: () => mutate() }}>{children}</FinanceCtx.Provider>;
}

export const useFinanceState = () => React.useContext(FinanceCtx);

/** Uso nas páginas: garante dados carregados (as páginas são renderizadas dentro de <FinanceGate>). */
export function useFinance(): { data: FinanceData; engine: Engine } {
  const { data, engine } = React.useContext(FinanceCtx);
  if (!data || !engine) throw new Error("useFinance fora do FinanceGate");
  return { data, engine };
}
