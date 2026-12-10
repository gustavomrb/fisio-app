import { Calendar } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function AgendaPage() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Agenda</h2>
        <p className="text-xs text-muted-foreground">
          Visão diária, semanal e mensal das Consultas em Consultório e
          domicílio.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Calendar className="h-4 w-4 text-consultorio" aria-hidden="true" />
            <span>Módulo de Agenda pronto para a próxima fatia</span>
          </CardTitle>
          <CardDescription>
            As Consultas, conflitos de horário, rota de domicílios e Recorrência
            serão habilitados na fatia de Agenda &amp; Consultas.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="inline-flex items-center rounded-md bg-consultorio-soft px-2.5 py-1 font-medium text-consultorio">
              Consultório
            </span>
            <span className="inline-flex items-center rounded-md border border-domicilio-border bg-domicilio-soft px-2.5 py-1 font-medium text-domicilio">
              Domicílio
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
