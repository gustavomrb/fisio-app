import { Wallet } from "lucide-react";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function FinanceiroPage() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Financeiro</h2>
        <p className="text-xs text-muted-foreground">
          Receitas mensais, Pacotes, Cobranças e exportação CSV.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Wallet
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <span>Módulo Financeiro pronto para a próxima fatia</span>
          </CardTitle>
          <CardDescription>
            Pacotes, Cobranças, indicadores mensais e exportação CSV serão
            habilitados na fatia de Financeiro &amp; Pendências.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
