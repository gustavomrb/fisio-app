import {
  AgendaWorkspace,
  type AgendaModalityFilter,
  type AgendaViewMode,
} from "@/components/agenda/agenda-workspace";
import {
  getMonthGridDates,
  getTodayIsoDate,
  getWeekDates,
  isValidIsoDate,
} from "@/lib/schedule";
import { listConsultationsByDateRange } from "@/services/consultations";
import { listActivePackagesByPatientIds } from "@/services/financial";
import { listClinicalSummariesByPatientIds } from "@/services/medical-records";
import { listPatients } from "@/services/patients";
import { getClinicSettings } from "@/services/settings";

interface AgendaPageProps {
  searchParams: Promise<{
    view?: string | string[];
    date?: string | string[];
    modality?: string | string[];
    nova?: string | string[];
    pacienteId?: string | string[];
  }>;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseView(raw: string | undefined): AgendaViewMode {
  if (raw === "week" || raw === "month" || raw === "day") return raw;
  return "day";
}

function parseModality(raw: string | undefined): AgendaModalityFilter {
  if (raw === "consultorio" || raw === "domicilio") return raw;
  return "todas";
}

export default async function AgendaPage({ searchParams }: AgendaPageProps) {
  const resolved = await searchParams;
  const todayIso = getTodayIsoDate();
  const rawDate = firstParam(resolved.date);
  const selectedDate =
    rawDate && isValidIsoDate(rawDate) ? rawDate : todayIso;
  const view = parseView(firstParam(resolved.view));
  const modalityFilter = parseModality(firstParam(resolved.modality));
  const openCreate = firstParam(resolved.nova) === "1";
  const initialPatientId = firstParam(resolved.pacienteId);

  let startDate = selectedDate;
  let endDate = selectedDate;
  if (view === "week") {
    const week = getWeekDates(selectedDate);
    startDate = week[0];
    endDate = week[6];
  } else if (view === "month") {
    const grid = getMonthGridDates(selectedDate);
    startDate = grid[0].date;
    endDate = grid[grid.length - 1].date;
  }

  const [settings, rangeConsultations, activePatients, inactivePatients] =
    await Promise.all([
      getClinicSettings(),
      listConsultationsByDateRange({
        startDate,
        endDate,
        // In day view, fetch all modalities so free-gap chips never advertise
        // slots occupied by the other modality, then filter for display below.
        modality:
          view === "day" || modalityFilter === "todas"
            ? undefined
            : modalityFilter,
      }),
      listPatients({ status: "ativo" }),
      listPatients({ status: "inativo" }),
    ]);

  const allDayConsultations = view === "day" ? rangeConsultations : [];
  const consultations =
    view === "day" && modalityFilter !== "todas"
      ? rangeConsultations.filter((c) => c.modality === modalityFilter)
      : rangeConsultations;

  const patientOptions = [
    ...activePatients.patients,
    ...inactivePatients.patients,
  ].map((p) => ({
    id: p.id,
    name: p.name,
    address: p.address,
    status: p.status,
  }));

  const [clinicalSummaries, activePackagesByPatient] = await Promise.all([
    listClinicalSummariesByPatientIds(
      rangeConsultations.map((c) => c.patientId),
    ),
    listActivePackagesByPatientIds(patientOptions.map((p) => p.id)),
  ]);

  return (
    <AgendaWorkspace
      view={view}
      selectedDate={selectedDate}
      todayIso={todayIso}
      modalityFilter={modalityFilter}
      consultations={consultations}
      allDayConsultations={allDayConsultations}
      clinicalSummaries={clinicalSummaries}
      activePackagesByPatient={activePackagesByPatient}
      patients={patientOptions}
      clinicDefaults={{
        clinicName: settings.clinicName,
        clinicAddress: settings.clinicAddress,
        evaluationDurationMinutes: settings.evaluationDurationMinutes,
        followUpDurationMinutes: settings.followUpDurationMinutes,
        evaluationClinicPriceCents: settings.evaluationClinicPriceCents,
        evaluationHomePriceCents: settings.evaluationHomePriceCents,
        followUpClinicPriceCents: settings.followUpClinicPriceCents,
        followUpHomePriceCents: settings.followUpHomePriceCents,
        scheduleStartHour: settings.scheduleStartHour,
        scheduleEndHour: settings.scheduleEndHour,
      }}
      initialOpenCreate={openCreate}
      initialPatientId={initialPatientId}
    />
  );
}
