import { Users } from "lucide-react";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function PacientesPage() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Pacientes</h2>
        <p className="text-xs text-muted-foreground">
          Cadastro, ficha individual e Prontuário clínico de cada Paciente.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <span>Módulo de Pacientes pronto para a próxima fatia</span>
          </CardTitle>
          <CardDescription>
            O cadastro, busca, inativação e a ficha do Paciente serão
            habilitados na fatia de Configurações &amp; Pacientes.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
