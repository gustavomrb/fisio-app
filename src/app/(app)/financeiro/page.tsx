import { FinancialPanel } from "@/components/financial/financial-panel";
import { getTodayIsoDate, parseIsoYearMonth } from "@/lib/schedule";
import {
  getMonthlyFinancialPanel,
  type ChargeStatusFilter,
} from "@/services/financial";
import { listPatients } from "@/services/patients";
import { getClinicSettings } from "@/services/settings";

function parseSingleParam(
  raw: string | string[] | undefined,
): string | undefined {
  return Array.isArray(raw) ? raw[0] : raw;
}

function parseIntInRange(
  raw: string | undefined,
  min: number,
  max: number,
  fallback: number,
): number {
  if (!raw || !/^\d+$/.test(raw.trim())) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (parsed < min || parsed > max) return fallback;
  return parsed;
}

function parseStatusFilter(raw: string | undefined): ChargeStatusFilter {
  if (raw === "pendente" || raw === "paga" || raw === "cancelada") {
    return raw;
  }
  return "all";
}

interface FinanceiroPageProps {
  searchParams: Promise<{
    year?: string | string[];
    month?: string | string[];
    status?: string | string[];
    patientId?: string | string[];
    novoPacote?: string | string[];
  }>;
}

export default async function FinanceiroPage({
  searchParams,
}: FinanceiroPageProps) {
  const resolved = await searchParams;
  const todayIso = getTodayIsoDate();
  const { year: todayYear, month: todayMonth } = parseIsoYearMonth(todayIso);

  const year = parseIntInRange(
    parseSingleParam(resolved.year),
    2000,
    2100,
    todayYear,
  );
  const month = parseIntInRange(
    parseSingleParam(resolved.month),
    1,
    12,
    todayMonth,
  );
  const statusFilter = parseStatusFilter(parseSingleParam(resolved.status));
  const patientIdFilter = (parseSingleParam(resolved.patientId) ?? "").trim();
  const initialOpenNewPackage = parseSingleParam(resolved.novoPacote) === "1";

  const [panel, activeResult, inactiveResult, settings] = await Promise.all([
    getMonthlyFinancialPanel({
      year,
      month,
      status: statusFilter,
      patientId: patientIdFilter || null,
    }),
    listPatients({ status: "ativo" }),
    listPatients({ status: "inativo" }),
    getClinicSettings(),
  ]);

  const allPatients = [...activeResult.patients, ...inactiveResult.patients]
    .map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  const activePatients = activeResult.patients.map((p) => ({
    id: p.id,
    name: p.name,
  }));

  return (
    <FinancialPanel
      panel={panel}
      statusFilter={statusFilter}
      patientIdFilter={patientIdFilter}
      patients={allPatients}
      activePatients={activePatients}
      todayIso={todayIso}
      initialOpenNewPackage={initialOpenNewPackage}
      packageDefaults={{
        totalConsultations: settings.defaultPackageConsultations,
        totalPriceCents: settings.defaultPackagePriceCents,
      }}
    />
  );
}
