"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { requireSession } from "@/lib/auth/guard";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@/lib/auth/password-policy";

export async function signOutCurrentDeviceAction() {
  const hdrs = await headers();
  await auth.api.signOut({ headers: hdrs });
  redirect("/login");
}

export async function signOutAllDevicesAction() {
  await requireSession("/configuracoes");
  const hdrs = await headers();
  await auth.api.revokeSessions({ headers: hdrs });
  await auth.api.signOut({ headers: hdrs });
  redirect("/login");
}

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Informe sua senha atual."),
    newPassword: z
      .string()
      .min(
        PASSWORD_MIN_LENGTH,
        `A nova senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`,
      )
      .max(
        PASSWORD_MAX_LENGTH,
        `A nova senha deve ter no máximo ${PASSWORD_MAX_LENGTH} caracteres.`,
      ),
    confirmPassword: z.string().min(1, "Confirme a nova senha."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "A confirmação da nova senha não confere.",
    path: ["confirmPassword"],
  });

export type ChangePasswordState = {
  status: "idle" | "success" | "error";
  message?: string;
};

export async function changePasswordAction(
  _prevState: ChangePasswordState,
  formData: FormData,
): Promise<ChangePasswordState> {
  await requireSession("/configuracoes");

  const parsed = changePasswordSchema.safeParse({
    currentPassword: String(formData.get("currentPassword") ?? ""),
    newPassword: String(formData.get("newPassword") ?? ""),
    confirmPassword: String(formData.get("confirmPassword") ?? ""),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Dados inválidos.",
    };
  }

  try {
    const hdrs = await headers();
    await auth.api.changePassword({
      headers: hdrs,
      body: {
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.newPassword,
        revokeOtherSessions: false,
      },
    });

    return {
      status: "success",
      message: "Senha alterada com sucesso.",
    };
  } catch {
    return {
      status: "error",
      message:
        "Não foi possível alterar a senha. Verifique se a senha atual está correta.",
    };
  }
}
