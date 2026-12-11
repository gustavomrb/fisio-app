"use client";

import * as React from "react";
import { RotateCcw, UserX } from "lucide-react";
import {
  inactivatePatientAction,
  reactivatePatientAction,
  updatePatientAction,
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
import type { Patient } from "@/services/patients";

interface PatientCadastroTabProps {
  patient: Patient;
}

const INITIAL_STATE: PatientActionState = { status: "idle" };

export function PatientCadastroTab({ patient }: PatientCadastroTabProps) {
  const [offlineError, setOfflineError] = React.useState<string | null>(null);
  const boundUpdateAction = React.useMemo(
    () => async (prev: PatientActionState, formData: FormData) =>
      runOnlineMutation(() => updatePatientAction(patient.id, prev, formData)),
    [patient.id],
  );
  const [state, formAction, isSaving] = React.useActionState(
    boundUpdateAction,
    INITIAL_STATE,
  );

  const [confirmingInactivate, setConfirmingInactivate] = React.useState(false);
  const [statusError, setStatusError] = React.useState<string | null>(null);
  const [isTogglingStatus, startStatusTransition] = React.useTransition();

  function handleFormSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (isBrowserOffline()) {
      event.preventDefault();
      setOfflineError(OFFLINE_MUTATION_ERROR_MESSAGE);
      return;
    }
    setOfflineError(null);
  }

  function handleInactivate() {
    setStatusError(null);
    startStatusTransition(async () => {
      const result = await runOnlineMutation(() =>
        inactivatePatientAction(patient.id),
      );
      if ("status" in result && result.status === "error") {
        setStatusError(result.message);
      } else if ("ok" in result && !result.ok) {
        setStatusError(result.message ?? "Não foi possível inativar o Paciente.");
      } else {
        setConfirmingInactivate(false);
      }
    });
  }

  function handleReactivate() {
    setStatusError(null);
    startStatusTransition(async () => {
      const result = await runOnlineMutation(() =>
        reactivatePatientAction(patient.id),
      );
      if ("status" in result && result.status === "error") {
        setStatusError(result.message);
      } else if ("ok" in result && !result.ok) {
        setStatusError(result.message ?? "Não foi possível reativar o Paciente.");
      }
    });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Dados cadastrais</CardTitle>
          <CardDescription>
            Atualize informações de contato, endereço padrão para domicílio e
            observações administrativas do Paciente.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={formAction} onSubmit={handleFormSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="patient-name">Nome completo</Label>
              <Input
                id="patient-name"
                name="name"
                required
                defaultValue={patient.name}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="patient-phone">Telefone</Label>
              <PhoneInput
                id="patient-phone"
                name="phone"
                defaultValue={patient.phone ?? ""}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="patient-address">
                Endereço padrão para domicílio
              </Label>
              <Input
                id="patient-address"
                name="address"
                defaultValue={patient.address ?? ""}
                placeholder="Av. Paulista, 1000 — Apto 42"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="patient-notes">Observações cadastrais</Label>
              <Textarea
                id="patient-notes"
                name="notes"
                defaultValue={patient.notes ?? ""}
                placeholder="Preferências de horário, informações de portaria ou observações gerais."
              />
            </div>

            {offlineError ? (
              <div
                role="alert"
                className="rounded-lg border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs text-danger"
              >
                {offlineError}
              </div>
            ) : state.status !== "idle" && state.message ? (
              <div
                role={state.status === "error" ? "alert" : "status"}
                className={
                  state.status === "error"
                    ? "rounded-lg border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs text-danger"
                    : "rounded-lg border border-border bg-ok-soft px-3.5 py-2.5 text-xs text-ok"
                }
              >
                {state.message}
              </div>
            ) : null}

            <div className="flex justify-end">
              <Button type="submit" disabled={isSaving}>
                {isSaving ? "Salvando..." : "Salvar alterações"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Status do Paciente</CardTitle>
          <CardDescription>
            {patient.status === "ativo"
              ? "Pacientes inativos saem da lista padrão de ativos, mas todo o histórico (Consultas, Prontuário, Pacotes e Cobranças) permanece preservado."
              : "Este Paciente está inativo. Reative-o para voltar a exibi-lo na lista padrão de Pacientes ativos."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {statusError ? (
            <div
              role="alert"
              className="rounded-lg border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs text-danger"
            >
              {statusError}
            </div>
          ) : null}

          {patient.status === "ativo" ? (
            confirmingInactivate ? (
              <div className="space-y-3 rounded-lg border border-danger-border bg-danger-soft p-3.5">
                <p className="text-xs text-danger">
                  Confirmar inativação de <strong>{patient.name}</strong>?
                  Nenhum dado será excluído e você poderá reativar este Paciente
                  a qualquer momento.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={isTogglingStatus}
                    onClick={handleInactivate}
                  >
                    <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {isTogglingStatus
                        ? "Inativando..."
                        : "Confirmar inativação"}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isTogglingStatus}
                    onClick={() => setConfirmingInactivate(false)}
                  >
                    Cancelar
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setConfirmingInactivate(true)}
              >
                <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Inativar Paciente</span>
              </Button>
            )
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {patient.inactivatedAt
                  ? `Inativado em ${patient.inactivatedAt.toLocaleDateString("pt-BR")}.`
                  : "Paciente marcado como inativo."}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isTogglingStatus}
                onClick={handleReactivate}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isTogglingStatus ? "Reativando..." : "Reativar Paciente"}
                </span>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
