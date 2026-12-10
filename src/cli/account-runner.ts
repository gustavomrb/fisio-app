import {
  changeAccountEmail,
  provisionAccount,
  resetAccountPassword,
} from "@/services/account";

function parseFlags(args: string[]): Record<string, string> {
  const flags: Record<string, string> = {};
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (!token.startsWith("--")) continue;
    const eqIndex = token.indexOf("=");
    if (eqIndex !== -1) {
      const key = token.slice(2, eqIndex);
      flags[key] = token.slice(eqIndex + 1);
    } else {
      const key = token.slice(2);
      const next = args[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = "true";
      }
    }
  }
  return flags;
}

export const ACCOUNT_CLI_USAGE = `Uso:
  pnpm account provision --email <email> --password <senha> [--name <nome>]
  pnpm account reset-password --password <nova-senha> [--email <email>]
  pnpm account change-email --email <novo-email> [--current-email <email-atual>]`;

export async function runAccountCli(argv: string[]): Promise<string> {
  const [command, ...rest] = argv;
  const flags = parseFlags(rest);

  if (!command || command === "--help" || command === "-h") {
    return ACCOUNT_CLI_USAGE;
  }

  switch (command) {
    case "provision": {
      if (!flags.email || !flags.password) {
        throw new Error(
          `Parâmetros obrigatórios ausentes para provision.\n${ACCOUNT_CLI_USAGE}`,
        );
      }
      const created = await provisionAccount({
        email: flags.email,
        password: flags.password,
        name: flags.name,
      });
      return `Conta provisionada com sucesso: ${created.email} (${created.name}).`;
    }

    case "reset-password": {
      if (!flags.password) {
        throw new Error(
          `Parâmetro --password obrigatório para reset-password.\n${ACCOUNT_CLI_USAGE}`,
        );
      }
      const result = await resetAccountPassword({
        newPassword: flags.password,
        email: flags.email,
      });
      return `Senha redefinida para ${result.email}. Sessões revogadas: ${result.revokedSessions}.`;
    }

    case "change-email": {
      if (!flags.email) {
        throw new Error(
          `Parâmetro --email obrigatório para change-email.\n${ACCOUNT_CLI_USAGE}`,
        );
      }
      const result = await changeAccountEmail({
        newEmail: flags.email,
        currentEmail: flags["current-email"],
      });
      return `E-mail alterado de ${result.previousEmail} para ${result.email}. Sessões revogadas: ${result.revokedSessions}.`;
    }

    default:
      throw new Error(
        `Comando desconhecido: "${command}".\n${ACCOUNT_CLI_USAGE}`,
      );
  }
}
