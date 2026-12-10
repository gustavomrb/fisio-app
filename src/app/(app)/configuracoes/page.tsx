import { requireSession } from "@/lib/auth/guard";
import { getClinicSettings } from "@/services/settings";
import { ClinicSettingsForm } from "@/components/settings/clinic-settings-form";
import { ThemeSelectorCard } from "@/components/settings/theme-selector-card";
import { AccountSecurityCard } from "@/components/settings/account-security-card";

export default async function ConfiguracoesPage() {
  const [session, settings] = await Promise.all([
    requireSession("/configuracoes"),
    getClinicSettings(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Configurações</h2>
        <p className="text-xs text-muted-foreground">
          Identidade do Consultório, padrões de Consulta, aparência e segurança
          da conta.
        </p>
      </div>

      <ClinicSettingsForm initialSettings={settings} />
      <ThemeSelectorCard initialTheme={settings.themePreference} />
      <AccountSecurityCard userEmail={session.user.email} />
    </div>
  );
}
