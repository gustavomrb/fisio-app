import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

import { closeDb } from "@/db";
import { runAccountCli } from "@/cli/account-runner";

async function main() {
  try {
    const output = await runAccountCli(process.argv.slice(2));
    console.log(output);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Erro inesperado no CLI.";
    console.error(`Erro: ${message}`);
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

void main();
