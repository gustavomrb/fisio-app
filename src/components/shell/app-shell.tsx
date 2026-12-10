"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  Calendar,
  LogOut,
  Moon,
  Plus,
  Settings,
  Sun,
  Users,
  Wallet,
} from "lucide-react";
import { useTheme } from "next-themes";
import { signOutCurrentDeviceAction } from "@/app/actions/auth";
import { updateThemePreferenceAction } from "@/app/actions/settings";
import { useMounted } from "@/hooks/use-mounted";
import {
  getClinicInitials,
  type ThemePreference,
} from "@/lib/clinic-identity";
import { cn } from "@/lib/utils";

interface AppShellProps {
  children: React.ReactNode;
  userEmail: string;
  clinicName: string;
  logoDataUrl: string | null;
  themePreference: ThemePreference;
}

const PRIMARY_NAV = [
  { href: "/agenda", label: "Agenda", icon: Calendar },
  { href: "/pacientes", label: "Pacientes", icon: Users },
  { href: "/financeiro", label: "Financeiro", icon: Wallet },
] as const;

function getSectionLabel(pathname: string): string {
  if (pathname.startsWith("/pacientes")) return "Pacientes";
  if (pathname.startsWith("/financeiro")) return "Financeiro";
  if (pathname.startsWith("/configuracoes")) return "Configurações";
  return "Agenda";
}

function getContextualAction(
  pathname: string,
): { href: string; label: string; eventName?: string } | null {
  if (pathname === "/agenda") {
    return {
      href: "/agenda?nova=1",
      label: "Nova Consulta",
      eventName: "fisio:new-consultation",
    };
  }
  if (pathname === "/pacientes") {
    return {
      href: "/pacientes/novo",
      label: "Novo Paciente",
    };
  }
  return null;
}

export function AppShell({
  children,
  userEmail,
  clinicName,
  logoDataUrl,
  themePreference,
}: AppShellProps) {
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const syncedThemeRef = React.useRef<ThemePreference | null>(null);

  React.useEffect(() => {
    if (!mounted) return;
    if (syncedThemeRef.current !== themePreference) {
      syncedThemeRef.current = themePreference;
      setTheme(themePreference);
    }
  }, [mounted, themePreference, setTheme]);

  const isDark = mounted && resolvedTheme === "dark";
  const sectionLabel = getSectionLabel(pathname);
  const clinicInitials = getClinicInitials(clinicName);
  const contextualAction = getContextualAction(pathname);

  function toggleThemeQuick() {
    const nextTheme: ThemePreference = isDark ? "light" : "dark";
    syncedThemeRef.current = nextTheme;
    setTheme(nextTheme);
    void updateThemePreferenceAction(nextTheme);
  }

  return (
    <div className="flex min-h-dvh w-full bg-background text-foreground">
      {/* Desktop Compact Icon Rail (64px) */}
      <aside
        aria-label="Navegação principal"
        className="hidden md:flex md:w-16 md:shrink-0 md:flex-col md:items-center md:justify-between border-r border-border bg-rail py-3.5 sticky top-0 h-dvh"
      >
        <div className="flex flex-col items-center gap-3">
          <Link
            href="/agenda"
            title={clinicName}
            className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg bg-rail-active text-rail-active-foreground text-xs font-semibold tracking-tight"
          >
            {logoDataUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={logoDataUrl}
                alt={clinicName}
                className="h-full w-full object-cover"
              />
            ) : (
              clinicInitials
            )}
          </Link>

          <div className="h-px w-6 bg-white/10" aria-hidden="true" />

          <nav className="flex flex-col items-center gap-1.5">
            {PRIMARY_NAV.map(({ href, label, icon: Icon }) => {
              const active = pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  title={label}
                  aria-label={label}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-10 w-10 items-center justify-center rounded-lg transition-colors",
                    active
                      ? "bg-rail-active text-rail-active-foreground"
                      : "text-rail-foreground hover:bg-rail-active/60 hover:text-rail-active-foreground",
                  )}
                >
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={toggleThemeQuick}
            title={isDark ? "Mudar para tema claro" : "Mudar para tema escuro"}
            aria-label={
              isDark ? "Mudar para tema claro" : "Mudar para tema escuro"
            }
            className="flex h-10 w-10 items-center justify-center rounded-lg text-rail-foreground transition-colors hover:bg-rail-active/60 hover:text-rail-active-foreground cursor-pointer"
          >
            {isDark ? (
              <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
            ) : (
              <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
            )}
          </button>

          <Link
            href="/configuracoes"
            title="Configurações"
            aria-label="Configurações"
            aria-current={
              pathname.startsWith("/configuracoes") ? "page" : undefined
            }
            className={cn(
              "flex h-10 w-10 items-center justify-center rounded-lg transition-colors",
              pathname.startsWith("/configuracoes")
                ? "bg-rail-active text-rail-active-foreground"
                : "text-rail-foreground hover:bg-rail-active/60 hover:text-rail-active-foreground",
            )}
          >
            <Settings className="h-[18px] w-[18px]" aria-hidden="true" />
          </Link>

          <form action={signOutCurrentDeviceAction}>
            <button
              type="submit"
              title={`Sair (${userEmail})`}
              aria-label="Sair"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-rail-foreground transition-colors hover:bg-rail-active/60 hover:text-rail-active-foreground cursor-pointer"
            >
              <LogOut className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          </form>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Desktop Minimal Utility Topbar */}
        <header className="hidden md:flex sticky top-0 z-20 h-13 items-center justify-between gap-4 border-b border-border bg-surface px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="text-sm font-semibold tracking-tight truncate">
              {sectionLabel}
            </h1>
            <span className="text-xs text-muted-foreground" aria-hidden="true">
              /
            </span>
            <span className="text-xs text-muted-foreground truncate">
              {clinicName}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {contextualAction ? (
              contextualAction.eventName ? (
                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent(contextualAction.eventName!),
                    )
                  }
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{contextualAction.label}</span>
                </button>
              ) : (
                <Link
                  href={contextualAction.href}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{contextualAction.label}</span>
                </Link>
              )
            ) : null}

            <div
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-muted-foreground"
              aria-label="Pendências: 0"
            >
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pendências</span>
              <span className="font-mono-tabular font-semibold text-foreground">
                0
              </span>
            </div>
          </div>
        </header>

        {/* Mobile Header (no FAB) */}
        <header className="flex md:hidden sticky top-0 z-20 h-14 items-center justify-between gap-2 border-b border-border bg-surface px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/agenda"
              title={clinicName}
              className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary text-primary-foreground text-xs font-semibold tracking-tight"
            >
              {logoDataUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={logoDataUrl}
                  alt={clinicName}
                  className="h-full w-full object-cover"
                />
              ) : (
                clinicInitials
              )}
            </Link>
            <h1 className="text-sm font-semibold tracking-tight truncate">
              {sectionLabel}
            </h1>
          </div>

          <div className="flex items-center gap-1">
            {contextualAction ? (
              contextualAction.eventName ? (
                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent(contextualAction.eventName!),
                    )
                  }
                  className="inline-flex h-8 items-center gap-1 rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{contextualAction.label}</span>
                </button>
              ) : (
                <Link
                  href={contextualAction.href}
                  className="inline-flex h-8 items-center gap-1 rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{contextualAction.label}</span>
                </Link>
              )
            ) : null}

            <button
              type="button"
              onClick={toggleThemeQuick}
              aria-label={
                isDark ? "Mudar para tema claro" : "Mudar para tema escuro"
              }
              className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-muted hover:text-foreground cursor-pointer"
            >
              {isDark ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <Link
              href="/configuracoes"
              aria-label="Configurações"
              aria-current={
                pathname.startsWith("/configuracoes") ? "page" : undefined
              }
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-lg transition-colors",
                pathname.startsWith("/configuracoes")
                  ? "bg-surface-muted text-foreground"
                  : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
              )}
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </header>

        <main className="flex-1 px-4 py-5 pb-24 md:px-6 md:py-6 md:pb-8">
          <div className="mx-auto w-full max-w-5xl">{children}</div>
        </main>

        {/* Mobile Fixed Bottom Navigation (3 core tabs, no FAB) */}
        <nav
          aria-label="Navegação inferior"
          className="fixed inset-x-0 bottom-0 z-30 grid h-16 grid-cols-3 border-t border-border bg-surface md:hidden"
        >
          {PRIMARY_NAV.map(({ href, label, icon: Icon }) => {
            const active = pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon
                  className={cn("h-5 w-5", active && "stroke-[2.25]")}
                  aria-hidden="true"
                />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
