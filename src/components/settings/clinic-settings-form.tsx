"use client";

import * as React from "react";
import {
  Building2,
  Clock,
  ImagePlus,
  Package,
  Trash2,
  Wallet,
} from "lucide-react";
import {
  updateClinicSettingsAction,
  type SettingsActionState,
} from "@/app/actions/settings";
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
import { getClinicInitials } from "@/lib/clinic-identity";
import { formatCentsToBrlInput } from "@/lib/format";
import { resizeLogoImageFile } from "@/lib/image-resize";
import {
  isBrowserOffline,
  OFFLINE_MUTATION_ERROR_MESSAGE,
  runOnlineMutation,
} from "@/lib/offline-mutation";
import type { ClinicSettings } from "@/services/settings";

interface ClinicSettingsFormProps {
  initialSettings: ClinicSettings;
}

const INITIAL_STATE: SettingsActionState = { status: "idle" };

const START_HOURS = Array.from({ length: 23 }, (_, i) => i);
const END_HOURS = Array.from({ length: 23 }, (_, i) => i + 1);

function formatHourOption(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

export function ClinicSettingsForm({
  initialSettings,
}: ClinicSettingsFormProps) {
  const [offlineError, setOfflineError] = React.useState<string | null>(null);
  const [state, formAction, isPending] = React.useActionState(
    async (prev: SettingsActionState, formData: FormData) =>
      runOnlineMutation(() => updateClinicSettingsAction(prev, formData)),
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
  const [clinicName, setClinicName] = React.useState(
    initialSettings.clinicName,
  );
  const [logoDataUrl, setLogoDataUrl] = React.useState<string>(
    initialSettings.logoDataUrl ?? "",
  );
  const [logoError, setLogoError] = React.useState<string | null>(null);
  const [isProcessingLogo, setIsProcessingLogo] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const initials = getClinicInitials(clinicName);

  async function handleLogoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setLogoError(null);
    setIsProcessingLogo(true);
    try {
      const resized = await resizeLogoImageFile(file);
      setLogoDataUrl(resized);
    } catch (err) {
      setLogoError(
        err instanceof Error
          ? err.message
          : "Não foi possível processar o logo selecionado.",
      );
    } finally {
      setIsProcessingLogo(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  return (
    <form
      action={formAction}
      onSubmit={handleFormSubmit}
      className="space-y-6"
    >
      <input type="hidden" name="logoDataUrl" value={logoDataUrl} />

      {/* Identidade do Consultório */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <span>Identidade do Consultório</span>
          </CardTitle>
          <CardDescription>
            Nome, endereço padrão para Consultas em Consultório, logo e dados
            profissionais usados na navegação e na impressão do Prontuário.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Logo upload */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-rail text-rail-active-foreground text-base font-semibold tracking-tight">
              {logoDataUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={logoDataUrl}
                  alt={`Logo de ${clinicName || "Consultório"}`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{initials}</span>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  id="logo-file"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoChange}
                  className="sr-only"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isProcessingLogo}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {isProcessingLogo
                      ? "Processando..."
                      : logoDataUrl
                        ? "Trocar logo"
                        : "Enviar logo"}
                  </span>
                </Button>
                {logoDataUrl ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setLogoDataUrl("");
                      setLogoError(null);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Remover</span>
                  </Button>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">
                Redimensionado automaticamente no navegador (PNG, JPEG ou WebP).
                Sem logo, a navegação exibe as iniciais{" "}
                <strong className="font-mono-tabular text-foreground">
                  {initials}
                </strong>
                .
              </p>
              {logoError ? (
                <p role="alert" className="text-xs text-danger">
                  {logoError}
                </p>
              ) : null}
            </div>
          </div>

          <Separator />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="clinicName">Nome do Consultório</Label>
              <Input
                id="clinicName"
                name="clinicName"
                required
                value={clinicName}
                onChange={(e) => setClinicName(e.target.value)}
                placeholder="Ex.: Estúdio Movimento Fisioterapia"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="clinicAddress">Endereço do Consultório</Label>
              <Input
                id="clinicAddress"
                name="clinicAddress"
                defaultValue={initialSettings.clinicAddress ?? ""}
                placeholder="Ex.: Rua das Palmeiras, 420 — Sala 3, Centro"
              />
              <p className="text-xs text-muted-foreground">
                Herdado automaticamente em toda Consulta na Modalidade
                consultório.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="professionalName">
                Nome profissional{" "}
                <span className="font-normal text-muted-foreground">
                  (opcional)
                </span>
              </Label>
              <Input
                id="professionalName"
                name="professionalName"
                defaultValue={initialSettings.professionalName ?? ""}
                placeholder="Ex.: Dra. Camila Rocha"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="crefito">
                CREFITO{" "}
                <span className="font-normal text-muted-foreground">
                  (opcional)
                </span>
              </Label>
              <Input
                id="crefito"
                name="crefito"
                defaultValue={initialSettings.crefito ?? ""}
                placeholder="Ex.: CREFITO-3/123456-F"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Padrões de Agenda e Consultas */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <span>Padrões de Agenda e Duração</span>
          </CardTitle>
          <CardDescription>
            Durações pré-preenchidas ao agendar novas Consultas e faixa horária
            visual padrão da agenda (sem impedir marcar Consultas fora dela).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="evaluationDurationMinutes">
                Duração padrão — Avaliação (min)
              </Label>
              <Input
                id="evaluationDurationMinutes"
                name="evaluationDurationMinutes"
                type="number"
                min={5}
                max={480}
                step={5}
                required
                className="font-mono-tabular"
                defaultValue={initialSettings.evaluationDurationMinutes}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="followUpDurationMinutes">
                Duração padrão — Acompanhamento (min)
              </Label>
              <Input
                id="followUpDurationMinutes"
                name="followUpDurationMinutes"
                type="number"
                min={5}
                max={480}
                step={5}
                required
                className="font-mono-tabular"
                defaultValue={initialSettings.followUpDurationMinutes}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="scheduleStartHour">
                Início da faixa visual da agenda
              </Label>
              <select
                id="scheduleStartHour"
                name="scheduleStartHour"
                defaultValue={initialSettings.scheduleStartHour}
                className="flex h-10 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground font-mono-tabular focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-strong"
              >
                {START_HOURS.map((hour) => (
                  <option key={hour} value={hour}>
                    {formatHourOption(hour)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="scheduleEndHour">
                Fim da faixa visual da agenda
              </Label>
              <select
                id="scheduleEndHour"
                name="scheduleEndHour"
                defaultValue={initialSettings.scheduleEndHour}
                className="flex h-10 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground font-mono-tabular focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-strong"
              >
                {END_HOURS.map((hour) => (
                  <option key={hour} value={hour}>
                    {formatHourOption(hour)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Valores padrão de Consulta avulsa */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wallet
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <span>Valores padrão de Consulta avulsa (R$)</span>
          </CardTitle>
          <CardDescription>
            Pré-preenchidos automaticamente ao agendar uma Consulta avulsa por
            tipo e Modalidade. Deixe R$ 0,00 para cortesia/sem valor padrão.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="evaluationClinicPrice">
                Avaliação ·{" "}
                <span className="text-consultorio">Consultório</span>
              </Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                  R$
                </span>
                <Input
                  id="evaluationClinicPrice"
                  name="evaluationClinicPrice"
                  inputMode="decimal"
                  className="pl-9 font-mono-tabular"
                  defaultValue={formatCentsToBrlInput(
                    initialSettings.evaluationClinicPriceCents,
                  )}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="evaluationHomePrice">
                Avaliação · <span className="text-domicilio">Domicílio</span>
              </Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                  R$
                </span>
                <Input
                  id="evaluationHomePrice"
                  name="evaluationHomePrice"
                  inputMode="decimal"
                  className="pl-9 font-mono-tabular"
                  defaultValue={formatCentsToBrlInput(
                    initialSettings.evaluationHomePriceCents,
                  )}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="followUpClinicPrice">
                Acompanhamento ·{" "}
                <span className="text-consultorio">Consultório</span>
              </Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                  R$
                </span>
                <Input
                  id="followUpClinicPrice"
                  name="followUpClinicPrice"
                  inputMode="decimal"
                  className="pl-9 font-mono-tabular"
                  defaultValue={formatCentsToBrlInput(
                    initialSettings.followUpClinicPriceCents,
                  )}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="followUpHomePrice">
                Acompanhamento ·{" "}
                <span className="text-domicilio">Domicílio</span>
              </Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                  R$
                </span>
                <Input
                  id="followUpHomePrice"
                  name="followUpHomePrice"
                  inputMode="decimal"
                  className="pl-9 font-mono-tabular"
                  defaultValue={formatCentsToBrlInput(
                    initialSettings.followUpHomePriceCents,
                  )}
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Padrões de Pacote */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Package
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <span>Padrões de Pacote</span>
          </CardTitle>
          <CardDescription>
            Quantidade de Consultas e valor total pré-preenchidos ao contratar
            um novo Pacote para um Paciente (livremente editáveis em cada
            contratação).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="defaultPackageConsultations">
                Número padrão de Consultas
              </Label>
              <Input
                id="defaultPackageConsultations"
                name="defaultPackageConsultations"
                type="number"
                min={1}
                max={200}
                required
                className="font-mono-tabular"
                defaultValue={initialSettings.defaultPackageConsultations}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="defaultPackagePrice">
                Valor padrão do Pacote (R$)
              </Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                  R$
                </span>
                <Input
                  id="defaultPackagePrice"
                  name="defaultPackagePrice"
                  inputMode="decimal"
                  className="pl-9 font-mono-tabular"
                  defaultValue={formatCentsToBrlInput(
                    initialSettings.defaultPackagePriceCents,
                  )}
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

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
        <Button type="submit" disabled={isPending || isProcessingLogo}>
          {isPending ? "Salvando..." : "Salvar Configurações"}
        </Button>
      </div>
    </form>
  );
}
