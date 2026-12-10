import { requireSession } from "@/lib/auth/guard";
import { ThemeSelectorCard } from "@/components/settings/theme-selector-card";
import { AccountSecurityCard } from "@/components/settings/account-security-card";

export default async function ConfiguracoesPage() {
  const session = await requireSession("/configuracoes");

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Configurações</h2>
        <p className="text-xs text-muted-foreground">
          Preferências de aparência, segurança da conta e gestão de sessões.
        </p>
      </div>

      <ThemeSelectorCard />
      <AccountSecurityCard userEmail={session.user.email} />
    </div>
  );
}
