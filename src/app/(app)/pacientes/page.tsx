import Link from "next/link";
import {
  ChevronRight,
  MapPin,
  Phone,
  Plus,
  UserRound,
  Users,
} from "lucide-react";
import { PatientListFilters } from "@/components/patients/patient-list-filters";
import { Card, CardContent } from "@/components/ui/card";
import { getClinicInitials } from "@/lib/clinic-identity";
import { listPatients } from "@/services/patients";

interface PacientesPageProps {
  searchParams: Promise<{
    q?: string | string[];
    status?: string | string[];
  }>;
}

function getSingleParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export default async function PacientesPage({
  searchParams,
}: PacientesPageProps) {
  const params = await searchParams;
  const search = getSingleParam(params.q).trim();
  const rawStatus = getSingleParam(params.status);
  const status: "ativo" | "inativo" =
    rawStatus === "inativo" ? "inativo" : "ativo";

  const { patients, counts } = await listPatients({ search, status });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Pacientes</h2>
          <p className="text-xs text-muted-foreground">
            Base de Pacientes, busca rápida, status e acesso à ficha individual.
          </p>
        </div>

        <Link
          href="/pacientes/novo"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Novo Paciente</span>
        </Link>
      </div>

      <PatientListFilters
        initialSearch={search}
        initialStatus={status}
        counts={counts}
      />

      {patients.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-muted text-muted-foreground">
              {search ? (
                <UserRound className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Users className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium">
                {search
                  ? `Nenhum Paciente ${status} encontrado para "${search}"`
                  : status === "ativo"
                    ? "Nenhum Paciente ativo cadastrado"
                    : "Nenhum Paciente inativo"}
              </p>
              <p className="text-xs text-muted-foreground max-w-sm">
                {search
                  ? "Verifique a grafia ou alterne o filtro entre Ativos e Inativos."
                  : status === "ativo"
                    ? "Cadastre seu primeiro Paciente para abrir sua ficha individual e Prontuário."
                    : "Pacientes inativados aparecem aqui com todo o histórico preservado."}
              </p>
            </div>
            {!search && status === "ativo" ? (
              <Link
                href="/pacientes/novo"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Novo Paciente</span>
              </Link>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-surface divide-y divide-border">
          {patients.map((patient) => (
            <Link
              key={patient.id}
              href={`/pacientes/${patient.id}`}
              className="flex items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-surface-muted/60"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-xs font-semibold text-foreground">
                  {getClinicInitials(patient.name)}
                </div>

                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-foreground">
                      {patient.name}
                    </span>
                    {patient.status === "inativo" ? (
                      <span className="shrink-0 rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-medium text-warn">
                        Inativo
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    {patient.phone ? (
                      <span className="inline-flex items-center gap-1 font-mono-tabular">
                        <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{patient.phone}</span>
                      </span>
                    ) : null}
                    {patient.address ? (
                      <span className="inline-flex items-center gap-1 truncate max-w-xs sm:max-w-md">
                        <MapPin
                          className="h-3 w-3 shrink-0 text-domicilio"
                          aria-hidden="true"
                        />
                        <span className="truncate">{patient.address}</span>
                      </span>
                    ) : null}
                    {!patient.phone && !patient.address ? (
                      <span>Sem telefone ou endereço cadastrado</span>
                    ) : null}
                  </div>
                </div>
              </div>

              <ChevronRight
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
