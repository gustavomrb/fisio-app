import crypto from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema, type Database } from "@/db";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@/lib/auth/password-policy";

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Informe um e-mail válido.");

const passwordSchema = z
  .string()
  .min(
    PASSWORD_MIN_LENGTH,
    `A senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`,
  )
  .max(
    PASSWORD_MAX_LENGTH,
    `A senha deve ter no máximo ${PASSWORD_MAX_LENGTH} caracteres.`,
  );

type DbTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function revokeUserSessions(
  tx: DbTransaction,
  userId: string,
): Promise<number> {
  const deletedSessions = await tx
    .delete(schema.session)
    .where(eq(schema.session.userId, userId))
    .returning({ id: schema.session.id });
  return deletedSessions.length;
}

export interface ProvisionAccountInput {
  email: string;
  password: string;
  name?: string;
}

export interface ResetPasswordInput {
  newPassword: string;
  email?: string;
}

export interface ChangeEmailInput {
  newEmail: string;
  currentEmail?: string;
}

export async function provisionAccount(input: ProvisionAccountInput) {
  const email = emailSchema.parse(input.email);
  const password = passwordSchema.parse(input.password);
  const name = input.name?.trim() || "Fisioterapeuta";

  const db = getDb();
  const existingUsers = await db.select().from(schema.user).limit(1);
  if (existingUsers.length > 0) {
    throw new Error(
      `Já existe uma conta provisionada (${existingUsers[0].email}). Use reset-password ou change-email para gerenciá-la.`,
    );
  }

  const passwordHash = await hashPassword(password);
  const userId = crypto.randomUUID();
  const accountId = crypto.randomUUID();

  await db.transaction(async (tx) => {
    await tx.insert(schema.user).values({
      id: userId,
      email,
      name,
      emailVerified: true,
    });

    await tx.insert(schema.account).values({
      id: accountId,
      accountId: userId,
      providerId: "credential",
      userId,
      password: passwordHash,
    });
  });

  return { id: userId, email, name };
}

async function findTargetUser(expectedEmail?: string) {
  const db = getDb();

  if (expectedEmail) {
    const normalized = emailSchema.parse(expectedEmail);
    const [found] = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, normalized))
      .limit(1);

    if (!found) {
      throw new Error(`Conta não encontrada para o e-mail ${normalized}.`);
    }
    return found;
  }

  const users = await db.select().from(schema.user).limit(2);
  if (users.length === 0) {
    throw new Error(
      "Nenhuma conta provisionada encontrada. Execute 'provision' primeiro.",
    );
  }
  if (users.length > 1) {
    throw new Error(
      "Múltiplas contas encontradas. Informe --current-email ou --email explicitamente.",
    );
  }
  return users[0];
}

export async function resetAccountPassword(input: ResetPasswordInput) {
  const newPassword = passwordSchema.parse(input.newPassword);
  const targetUser = await findTargetUser(input.email);
  const passwordHash = await hashPassword(newPassword);
  const db = getDb();

  const revokedSessions = await db.transaction(async (tx) => {
    const updatedAccounts = await tx
      .update(schema.account)
      .set({ password: passwordHash, updatedAt: new Date() })
      .where(
        and(
          eq(schema.account.userId, targetUser.id),
          eq(schema.account.providerId, "credential"),
        ),
      )
      .returning({ id: schema.account.id });

    if (updatedAccounts.length === 0) {
      await tx.insert(schema.account).values({
        id: crypto.randomUUID(),
        accountId: targetUser.id,
        providerId: "credential",
        userId: targetUser.id,
        password: passwordHash,
      });
    }

    return revokeUserSessions(tx, targetUser.id);
  });

  return {
    email: targetUser.email,
    revokedSessions,
  };
}

export async function changeAccountEmail(input: ChangeEmailInput) {
  const newEmail = emailSchema.parse(input.newEmail);
  const targetUser = await findTargetUser(input.currentEmail);
  const db = getDb();

  const revokedSessions = await db.transaction(async (tx) => {
    await tx
      .update(schema.user)
      .set({ email: newEmail, emailVerified: true, updatedAt: new Date() })
      .where(eq(schema.user.id, targetUser.id));

    return revokeUserSessions(tx, targetUser.id);
  });

  return {
    previousEmail: targetUser.email,
    email: newEmail,
    revokedSessions,
  };
}
