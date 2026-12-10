export type ThemePreference = "system" | "light" | "dark";
export type ConsultationType = "avaliacao" | "acompanhamento";
export type ConsultationModality = "consultorio" | "domicilio";

export function getInitials(name: string, fallback = "FA"): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);

  if (words.length === 0) {
    return fallback;
  }

  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }

  const first = words[0][0] ?? "";
  const last = words[words.length - 1][0] ?? "";
  return `${first}${last}`.toUpperCase();
}

export function getClinicInitials(clinicName: string): string {
  return getInitials(clinicName, "FA");
}
