"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  LogOut,
  ShieldAlert,
} from "lucide-react";
import {
  changePasswordAction,
  signOutAllDevicesAction,
  signOutCurrentDeviceAction,
  type ChangePasswordState,
} from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { clearAllClinicalDrafts } from "@/lib/clinical-drafts";
import {
  isBrowserOffline,
  OFFLINE_MUTATION_ERROR_MESSAGE,
  runOnlineMutation,
} from "@/lib/offline-mutation";

interface AccountSecurityCardProps {
  userEmail: string;
}

const initialState: ChangePasswordState = { status: "idle" };

export function AccountSecurityCard({ userEmail }: AccountSecurityCardProps) {
  const [offlineError, setOfflineError] = React.useState<string | null>(null);
  const [state, formAction, isPending] = React.useActionState(
    async (prev: ChangePasswordState, formData: FormData) =>
      runOnlineMutation(() => changePasswordAction(prev, formData)),
    initialState,
  );
  const formRef = React.useRef<HTMLFormElement>(null);

  function handlePasswordSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (isBrowserOffline()) {
      event.preventDefault();
      setOfflineError(OFFLINE_MUTATION_ERROR_MESSAGE);
      return;
    }
    setOfflineError(null);
  }

  React.useEffect(() => {
    if (state.status === "success") {
      formRef.current?.reset();
    }
  }, [state.status]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-muted-foreground" />
          <span>Conta e Segurança</span>
        </CardTitle>
        <CardDescription>
          Conectado como{" "}
          <span className="font-mono-tabular font-medium text-foreground">
            {userEmail}
          </span>
          . Sessões ativas permanecem válidas por 30 dias com renovação
          automática.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        <form
          ref={formRef}
          action={formAction}
          onSubmit={handlePasswordSubmit}
          className="space-y-4 max-w-md"
        >
          <h3 className="text-sm font-medium">Alterar senha</h3>

          <div className="space-y-1.5">
            <Label htmlFor="currentPassword">Senha atual</Label>
            <Input
              id="currentPassword"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              required
              disabled={isPending}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="newPassword">Nova senha</Label>
              <Input
                id="newPassword"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                disabled={isPending}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="confirmPassword">Confirmar nova senha</Label>
              <Input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                disabled={isPending}
              />
            </div>
          </div>

          {offlineError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{offlineError}</span>
            </div>
          ) : state.status === "error" && state.message ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{state.message}</span>
            </div>
          ) : null}

          {state.status === "success" && state.message ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg bg-ok-soft px-3 py-2 text-xs text-ok"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{state.message}</span>
            </div>
          ) : null}

          <Button type="submit" disabled={isPending}>
            {isPending ? "Salvando..." : "Atualizar senha"}
          </Button>
        </form>

        <Separator />

        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-medium">Sessões</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Encerre apenas este dispositivo ou desconecte todas as sessões
              ativas (celular e computador).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <form
              action={signOutCurrentDeviceAction}
              onSubmit={() => clearAllClinicalDrafts()}
            >
              <Button type="submit" variant="outline">
                <LogOut className="h-4 w-4" />
                <span>Sair</span>
              </Button>
            </form>

            <form
              action={signOutAllDevicesAction}
              onSubmit={() => clearAllClinicalDrafts()}
            >
              <Button type="submit" variant="destructive">
                <ShieldAlert className="h-4 w-4" />
                <span>Sair de todos os dispositivos</span>
              </Button>
            </form>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
