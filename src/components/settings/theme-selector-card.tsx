"use client";

import * as React from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { updateThemePreferenceAction } from "@/app/actions/settings";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useMounted } from "@/hooks/use-mounted";
import type { ThemePreference } from "@/lib/clinic-identity";
import { isBrowserOffline } from "@/lib/offline-mutation";
import { cn } from "@/lib/utils";

const THEME_OPTIONS = [
  { value: "system", label: "Sistema", icon: Monitor },
  { value: "light", label: "Claro", icon: Sun },
  { value: "dark", label: "Escuro", icon: Moon },
] as const;

interface ThemeSelectorCardProps {
  initialTheme: ThemePreference;
}

export function ThemeSelectorCard({ initialTheme }: ThemeSelectorCardProps) {
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  const [isPending, startTransition] = React.useTransition();

  const activeTheme = mounted ? (theme ?? initialTheme) : initialTheme;

  function handleSelect(nextTheme: ThemePreference) {
    setTheme(nextTheme);
    if (isBrowserOffline()) return;
    startTransition(async () => {
      try {
        await updateThemePreferenceAction(nextTheme);
      } catch {
        // Theme is already applied locally; ignore transient network errors.
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Aparência</CardTitle>
        <CardDescription>
          Escolha entre acompanhar o sistema ou fixar o tema claro ou escuro. A
          preferência é salva nas Configurações do Consultório.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div
          role="radiogroup"
          aria-label="Tema da interface"
          className="grid grid-cols-3 gap-2 max-w-md"
        >
          {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
            const isSelected = activeTheme === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={isPending}
                onClick={() => handleSelect(value)}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60",
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-surface text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
