"use client";

import * as React from "react";
import Link from "next/link";
import {
  createPatientAction,
  type PatientActionState,
} from "@/app/actions/patients";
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
import { PhoneInput } from "@/components/ui/phone-input";
import { Textarea } from "@/components/ui/textarea";
import {
  isBrowserOffline,
  OFFLINE_MUTATION_ERROR_MESSAGE,
  runOnlineMutation,
} from "@/lib/offline-mutation";

const INITIAL_STATE: PatientActionState = { status: "idle" };

export function NewPatientForm() {
  const [offlineError, setOfflineError] = React.useState<string | null>(null);
  const [state, formAction, isPending] = React.useActionState(
    async (prev: PatientActionState, formData: FormData) =>
      runOnlineMutation(() => createPatientAction(prev, formData)),
    INITIAL_STATE,
  );

  function handleFormSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (isBrowserOffline()) {
      event.preventDefault();
      setOfflineError(OFFLINE_MUTATION_ERROR_MESSAGE);
      return;
    }
    setOfflineError(null);
  }

  const errorMessage =
    offlineError ?? (state.status === "error" ? state.message : null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Dados cadastrais</CardTitle>
        <CardDescription>
          O Paciente será criado com status ativo e Prontuário pronto para uso.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} onSubmit={handleFormSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="name">Nome completo</Label>
            <Input
              id="name"
              name="name"
              required
              autoFocus
              placeholder="Ex.: Maria Eduarda Silva"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="phone">
              Telefone{" "}
              <span className="font-normal text-muted-foreground">
                (opcional)
              </span>
            </Label>
            <PhoneInput
              id="phone"
              name="phone"
              placeholder="(11) 99876-5432"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="address">
              Endereço padrão para domicílio{" "}
              <span className="font-normal text-muted-foreground">
                (opcional)
              </span>
            </Label>
            <Input
              id="address"
              name="address"
              placeholder="Ex.: Av. Paulista, 1000 — Apto 42, Bela Vista"
            />
            <p className="text-xs text-muted-foreground">
              Usado por padrão ao agendar Consultas em domicílio e para abrir
              rotas no Google Maps ou Waze.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="notes">
              Observações cadastrais{" "}
              <span className="font-normal text-muted-foreground">
                (opcional)
              </span>
            </Label>
            <Textarea
              id="notes"
              name="notes"
              placeholder="Ex.: Preferências de horário, portaria, responsável ou recados administrativos."
            />
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="rounded-lg border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs text-danger"
            >
              {errorMessage}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2">
            <Link
              href="/pacientes"
              className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted"
            >
              Cancelar
            </Link>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Cadastrando..." : "Cadastrar Paciente"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
