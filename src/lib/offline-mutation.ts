export const OFFLINE_MUTATION_ERROR_MESSAGE =
  "Sem conexão com a internet. Não foi possível salvar no servidor — seus dados digitados foram preservados. Tente novamente quando a conexão voltar.";

const GENERIC_MUTATION_ERROR_MESSAGE =
  "Não foi possível concluir a operação no servidor. Seus dados foram preservados; tente novamente.";

export interface NavigatorOnlineLike {
  onLine?: boolean;
}

export interface OfflineMutationErrorResult {
  status: "error";
  message: string;
}

export function isBrowserOffline(
  navigatorLike?: NavigatorOnlineLike,
): boolean {
  const nav =
    navigatorLike ?? (typeof navigator !== "undefined" ? navigator : undefined);
  return nav?.onLine === false;
}

function isNextRedirectError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const digest = (error as { digest?: unknown }).digest;
  return typeof digest === "string" && digest.startsWith("NEXT_REDIRECT");
}

function isNetworkFailureError(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    return (
      msg.includes("failed to fetch") ||
      msg.includes("networkerror") ||
      msg.includes("load failed") ||
      msg.includes("fetch failed") ||
      msg.includes("err_internet_disconnected") ||
      msg.includes("network request failed")
    );
  }
  return false;
}

export async function runOnlineMutation<T>(
  action: () => Promise<T>,
  options?: { navigatorLike?: NavigatorOnlineLike },
): Promise<T | OfflineMutationErrorResult> {
  if (isBrowserOffline(options?.navigatorLike)) {
    return {
      status: "error",
      message: OFFLINE_MUTATION_ERROR_MESSAGE,
    };
  }

  try {
    return await action();
  } catch (error) {
    if (isNextRedirectError(error)) {
      throw error;
    }
    if (isBrowserOffline(options?.navigatorLike) || isNetworkFailureError(error)) {
      return {
        status: "error",
        message: OFFLINE_MUTATION_ERROR_MESSAGE,
      };
    }
    return {
      status: "error",
      message: GENERIC_MUTATION_ERROR_MESSAGE,
    };
  }
}
