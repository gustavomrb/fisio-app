import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  FileText,
  MapPin,
  Navigation,
  Phone,
  UserCog,
  Wallet,
} from "lucide-react";
import { ModalityBadge } from "@/components/agenda/consultation-badges";
import { PatientCadastroTab } from "@/components/patients/patient-cadastro-tab";
import { PatientConsultationsTab } from "@/components/patients/patient-consultations-tab";
import { PatientFinancialHeaderBadge } from "@/components/patients/patient-financial-header-badge";
import { PatientFinancialTab } from "@/components/patients/patient-financial-tab";
import { PatientProntuarioTab } from "@/components/patients/patient-prontuario-tab";
import { getInitials } from "@/lib/clinic-identity";
import { formatBrazilianPhone } from "@/lib/format";
import { getGoogleMapsUrl, getWazeUrl } from "@/lib/maps";
import { getTodayIsoDate } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import { listConsultationsByPatient } from "@/services/consultations";
import { getPatientFinancialOverview } from "@/services/financial";
import { getPatientMedicalRecord } from "@/services/medical-records";
import { getPatientById } from "@/services/patients";
import { getClinicSettings } from "@/services/settings";

type PatientTab = "prontuario" | "consultas" | "financeiro" | "cadastro";

const PATIENT_TABS: readonly {
  id: PatientTab;
  label: string;
  icon: typeof FileText;
}[] = [
  { id: "prontuario", label: "Prontuário", icon: FileText },
  { id: "consultas", label: "Consultas", icon: Calendar },
  { id: "financeiro", label: "Pacotes & Cobranças", icon: Wallet },
  { id: "cadastro", label: "Cadastro", icon: UserCog },
];

function parseTab(raw: string | string[] | undefined): PatientTab {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (
    value === "prontuario" ||
    value === "consultas" ||
    value === "financeiro" ||
    value === "cadastro"
  ) {
    return value;
  }
  return "prontuario";
}

interface PatientDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}

export default async function PatientDetailPage({
  params,
  searchParams,
}: PatientDetailPageProps) {
  const [{ id }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);
  const patient = await getPatientById(id);

  if (!patient) {
    notFound();
  }

  const [
    consultationsHistory,
    medicalRecord,
    clinicSettings,
    financialOverview,
  ] = await Promise.all([
    listConsultationsByPatient(patient.id),
    getPatientMedicalRecord(patient.id),
    getClinicSettings(),
    getPatientFinancialOverview(patient.id),
  ]);
  const todayIso = getTodayIsoDate();
  const activeTab = parseTab(resolvedSearchParams.tab);
  const formattedPhone = patient.phone
    ? formatBrazilianPhone(patient.phone)
    : null;
  const telHref = formattedPhone
    ? `tel:${formattedPhone.replace(/[^\d+]/g, "")}`
    : null;

  return (
    <div className="mx-auto max-w-3xl space-y-5 print:max-w-none print:space-y-0">
      <Link
        href={
          patient.status === "inativo"
            ? "/pacientes?status=inativo"
            : "/pacientes"
        }
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground print:hidden"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Voltar para Pacientes</span>
      </Link>

      {/* Cabeçalho compacto em coluna única */}
      <section
        aria-label="Resumo do Paciente"
        className="rounded-lg border border-border bg-surface p-4 sm:p-5 space-y-3 print:hidden"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-muted text-sm font-semibold text-foreground">
              {getInitials(patient.name, "PA")}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-base sm:text-lg font-semibold tracking-tight">
                  {patient.name}
                </h2>
                <span
                  className={cn(
                    "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium",
                    patient.status === "ativo"
                      ? "bg-ok-soft text-ok"
                      : "bg-warn-soft text-warn",
                  )}
                >
                  {patient.status === "ativo" ? "Ativo" : "Inativo"}
                </span>
                {consultationsHistory.habitualModality ? (
                  <ModalityBadge
                    modality={consultationsHistory.habitualModality}
                  />
                ) : null}
              </div>

              {formattedPhone && telHref ? (
                <a
                  href={telHref}
                  className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-muted-foreground font-mono-tabular transition-colors hover:text-foreground"
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{formattedPhone}</span>
                </a>
              ) : (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Telefone não informado
                </p>
              )}

              <PatientFinancialHeaderBadge
                patientId={patient.id}
                activePackages={financialOverview.activePackages}
                totalAvailableSlots={financialOverview.totalAvailableSlots}
                pendingCharges={financialOverview.pendingCharges}
                pendingTotalCents={financialOverview.pendingTotalCents}
              />
            </div>
          </div>
        </div>

        {patient.address ? (
          <div className="flex flex-col gap-2 rounded-md border border-domicilio-border bg-domicilio-soft/60 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-2 text-xs text-domicilio">
              <MapPin
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span className="break-words">{patient.address}</span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <a
                href={getGoogleMapsUrl(patient.address)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-domicilio-border bg-surface px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-surface-muted"
              >
                <Navigation className="h-3 w-3" aria-hidden="true" />
                <span>Google Maps</span>
              </a>
              <a
                href={getWazeUrl(patient.address)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-domicilio-border bg-surface px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-surface-muted"
              >
                <Navigation className="h-3 w-3" aria-hidden="true" />
                <span>Waze</span>
              </a>
            </div>
          </div>
        ) : null}
      </section>

      {/* Abas segmentadas */}
      <nav
        aria-label="Seções da ficha do Paciente"
        className="flex gap-1 overflow-x-auto rounded-lg border border-border bg-surface-muted p-1 print:hidden"
      >
        {PATIENT_TABS.map(({ id: tabId, label, icon: Icon }) => {
          const isActive = activeTab === tabId;
          const badgeCount =
            tabId === "prontuario"
              ? medicalRecord.pendingCount
              : tabId === "financeiro"
                ? financialOverview.pendingCount
                : 0;
          const badgeAriaLabel =
            tabId === "prontuario"
              ? `${badgeCount} pendências clínicas`
              : `${badgeCount} Cobranças pendentes`;
          return (
            <Link
              key={tabId}
              href={`/pacientes/${patient.id}?tab=${tabId}`}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "inline-flex shrink-0 flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap",
                isActive
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{label}</span>
              {badgeCount > 0 ? (
                <span
                  aria-label={badgeAriaLabel}
                  className="inline-flex min-w-4.5 items-center justify-center rounded-full bg-warn-soft px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-warn"
                >
                  {badgeCount}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      {/* Conteúdo da aba ativa */}
      {activeTab === "cadastro" ? (
        <PatientCadastroTab patient={patient} />
      ) : null}

      {activeTab === "prontuario" ? (
        <PatientProntuarioTab
          record={medicalRecord}
          todayIso={todayIso}
          clinic={{
            clinicName: clinicSettings.clinicName,
            clinicAddress: clinicSettings.clinicAddress,
            professionalName: clinicSettings.professionalName,
            crefito: clinicSettings.crefito,
            logoDataUrl: clinicSettings.logoDataUrl,
          }}
          patient={{
            name: patient.name,
            status: patient.status,
            phone: patient.phone,
            address: patient.address,
          }}
        />
      ) : null}

      {activeTab === "consultas" ? (
        <PatientConsultationsTab
          patientId={patient.id}
          patientStatus={patient.status}
          history={consultationsHistory}
        />
      ) : null}

      {activeTab === "financeiro" ? (
        <PatientFinancialTab
          overview={financialOverview}
          todayIso={todayIso}
          packageDefaults={{
            totalConsultations: clinicSettings.defaultPackageConsultations,
            totalPriceCents: clinicSettings.defaultPackagePriceCents,
          }}
        />
      ) : null}
    </div>
  );
}
