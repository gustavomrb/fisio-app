"use client";

import { getClinicInitials } from "@/lib/clinic-identity";
import { formatBrazilianPhone } from "@/lib/format";
import { formatIsoDatePtBr } from "@/lib/schedule";
import type {
  ClinicalRecordFilter,
  MedicalRecordEntry,
} from "@/services/medical-records";

export interface ProntuarioPrintClinicInfo {
  clinicName: string;
  clinicAddress: string | null;
  professionalName: string | null;
  crefito: string | null;
  logoDataUrl: string | null;
}

export interface ProntuarioPrintPatientInfo {
  name: string;
  status: "ativo" | "inativo";
  phone: string | null;
  address: string | null;
}

interface ProntuarioPrintViewProps {
  clinic: ProntuarioPrintClinicInfo;
  patient: ProntuarioPrintPatientInfo;
  filter: ClinicalRecordFilter;
  /** Entries already filtered by type and sorted in ascending chronological order. */
  entriesAsc: MedicalRecordEntry[];
  generatedAtLabel: string;
}

const FILTER_PRINT_LABELS: Record<ClinicalRecordFilter, string> = {
  all: "Prontuário completo (Avaliações e Evoluções)",
  assessments: "Somente Avaliações",
  evolutions: "Somente Evoluções",
};

export function ProntuarioPrintView({
  clinic,
  patient,
  filter,
  entriesAsc,
  generatedAtLabel,
}: ProntuarioPrintViewProps) {
  const clinicInitials = getClinicInitials(clinic.clinicName);
  const formattedPhone = patient.phone
    ? formatBrazilianPhone(patient.phone)
    : null;

  const printableEntries = entriesAsc.filter(
    (entry) => entry.kind === "assessment" || entry.kind === "evolution",
  );

  return (
    <article
      aria-label="Versão para impressão do Prontuário"
      className="hidden print:block text-[#141416] bg-white"
    >
      {/* Cabeçalho do Consultório e Profissional */}
      <header className="flex items-start justify-between gap-4 border-b-2 border-[#141416] pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#d4d4d8] bg-[#f4f4f5] text-sm font-semibold text-[#141416]">
            {clinic.logoDataUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={clinic.logoDataUrl}
                alt={clinic.clinicName}
                className="h-full w-full object-cover"
              />
            ) : (
              clinicInitials
            )}
          </div>
          <div className="space-y-0.5">
            <h1 className="text-base font-bold leading-tight">
              {clinic.clinicName}
            </h1>
            {clinic.clinicAddress ? (
              <p className="text-xs text-[#52525b]">{clinic.clinicAddress}</p>
            ) : null}
            {clinic.professionalName || clinic.crefito ? (
              <p className="text-xs font-medium text-[#27272a]">
                {[
                  clinic.professionalName,
                  clinic.crefito ? `CREFITO ${clinic.crefito}` : null,
                ]
                  .filter(Boolean)
                  .join(" • ")}
              </p>
            ) : null}
          </div>
        </div>

        <div className="text-right text-[11px] text-[#52525b] shrink-0">
          <p className="font-semibold uppercase tracking-wide text-[#141416]">
            Prontuário Clínico
          </p>
          <p>{FILTER_PRINT_LABELS[filter]}</p>
          <p className="mt-1 font-mono-tabular">
            Gerado em {generatedAtLabel}
          </p>
        </div>
      </header>

      {/* Dados do Paciente */}
      <section className="mt-4 rounded-md border border-[#d4d4d8] bg-[#fafafa] px-3.5 py-2.5 text-xs">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-semibold text-[#141416]">
            Paciente: {patient.name}
          </p>
          <span className="text-[11px] uppercase tracking-wide text-[#52525b]">
            Status: {patient.status === "ativo" ? "Ativo" : "Inativo"}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap gap-x-5 gap-y-0.5 text-[#3f3f46]">
          {formattedPhone ? (
            <span>Telefone: {formattedPhone}</span>
          ) : null}
          {patient.address ? <span>Endereço: {patient.address}</span> : null}
        </div>
      </section>

      {/* Registros em ordem cronológica crescente */}
      <section className="mt-5 space-y-4">
        {printableEntries.length === 0 ? (
          <p className="text-xs text-[#52525b] italic">
            Nenhum registro clínico encontrado para o filtro selecionado.
          </p>
        ) : (
          printableEntries.map((entry) => {
            if (entry.kind === "assessment") {
              const { assessment } = entry;
              return (
                <div
                  key={entry.id}
                  className="print-avoid-break rounded-md border border-[#d4d4d8] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e4e4e7] pb-1.5 text-xs">
                    <span className="font-semibold uppercase tracking-wide text-[#141416]">
                      Avaliação
                      {assessment.consultation
                        ? " (vinculada à Consulta)"
                        : " (avulsa)"}
                    </span>
                    <span className="font-mono-tabular text-[#3f3f46]">
                      {formatIsoDatePtBr(assessment.assessmentDate)}
                      {assessment.consultation
                        ? ` • ${assessment.consultation.startTime}–${assessment.consultation.endTime}`
                        : ""}
                    </span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-[#141416]">
                    {assessment.content}
                  </p>
                </div>
              );
            }

            if (entry.kind === "evolution") {
              const { evolution } = entry;
              return (
                <div
                  key={entry.id}
                  className="print-avoid-break rounded-md border border-[#d4d4d8] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e4e4e7] pb-1.5 text-xs">
                    <span className="font-semibold uppercase tracking-wide text-[#141416]">
                      Evolução (
                      {evolution.consultation.type === "avaliacao"
                        ? "Consulta de avaliação"
                        : "Acompanhamento"}
                      {" • "}
                      {evolution.consultation.modality === "domicilio"
                        ? "Domicílio"
                        : "Consultório"}
                      )
                    </span>
                    <span className="font-mono-tabular text-[#3f3f46]">
                      {formatIsoDatePtBr(evolution.consultation.scheduledDate)} •{" "}
                      {evolution.consultation.startTime}–
                      {evolution.consultation.endTime}
                    </span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-[#141416]">
                    {evolution.content}
                  </p>
                </div>
              );
            }

            return null;
          })
        )}
      </section>
    </article>
  );
}
