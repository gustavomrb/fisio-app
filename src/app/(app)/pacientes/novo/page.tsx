import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { NewPatientForm } from "@/components/patients/patient-form";

export default function NovoPacientePage() {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="space-y-2">
        <Link
          href="/pacientes"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Voltar para Pacientes</span>
        </Link>

        <div>
          <h2 className="text-lg font-semibold tracking-tight">
            Novo Paciente
          </h2>
          <p className="text-xs text-muted-foreground">
            Cadastre os dados básicos do Paciente para gerenciar sua agenda,
            Prontuário e financeiro.
          </p>
        </div>
      </div>

      <NewPatientForm />
    </div>
  );
}
