import type { Metadata } from "next";
import Link from "next/link";
import { WifiOff } from "lucide-react";
import { OfflineRetryButton } from "@/components/pwa/offline-retry-button";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Sem conexão — Fisio App",
  description:
    "O Fisio App precisa de conexão com a internet para carregar sua agenda e prontuários.",
};

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-warn-soft text-warn">
            <WifiOff className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Fisio App
            </p>
            <h1 className="text-lg font-semibold tracking-tight text-foreground">
              Sem conexão com a internet
            </h1>
          </div>
        </div>

        <div className="space-y-2.5 text-sm leading-relaxed text-muted-foreground">
          <p>
            O Fisio App funciona conectado ao servidor para manter sua agenda,
            Prontuários e Cobranças sempre atualizados e seguros.
          </p>
          <p className="rounded-lg border border-border bg-surface-muted/70 px-3 py-2 text-xs text-foreground">
            Se você estava digitando uma Avaliação ou Evolução, seu rascunho
            permanece protegido neste dispositivo e será restaurado assim que a
            conexão voltar.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <OfflineRetryButton />
          <Link
            href="/agenda"
            className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-surface px-4 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted"
          >
            Ir para a Agenda
          </Link>
        </div>
      </div>
    </main>
  );
}
