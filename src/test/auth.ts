export function extractSessionCookie(res: Response): string {
  const raw = res.headers.get("set-cookie");
  if (!raw) {
    throw new Error("Expected set-cookie header");
  }
  return raw.split(";")[0];
}
