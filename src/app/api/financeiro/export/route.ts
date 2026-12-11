import { ZodError } from "zod";
import { auth } from "@/lib/auth";
import { getTodayIsoDate, parseIsoYearMonth } from "@/lib/schedule";
import { exportChargesCsv, exportChargesCsvSchema } from "@/services/financial";

function parseOptionalInt(raw: string | null): number | undefined {
  if (!raw || !/^\d+$/.test(raw.trim())) return undefined;
  return Number.parseInt(raw.trim(), 10);
}

export async function GET(request: Request): Promise<Response> {
  const session = await auth.api.getSession({
    headers: request.headers,
  });

  if (!session?.user) {
    return Response.json({ error: "Não autenticado." }, { status: 401 });
  }

  const url = new URL(request.url);
  const scopeParam = url.searchParams.get("scope") ?? "month";
  const statusParam = url.searchParams.get("status") ?? "all";
  const patientIdParam = url.searchParams.get("patientId");

  const { year: defaultYear, month: defaultMonth } = parseIsoYearMonth(
    getTodayIsoDate(),
  );

  const rawYear = parseOptionalInt(url.searchParams.get("year"));
  const rawMonth = parseOptionalInt(url.searchParams.get("month"));

  const year =
    scopeParam === "all" ? rawYear : (rawYear ?? defaultYear);
  const month =
    scopeParam === "month" ? (rawMonth ?? defaultMonth) : rawMonth;

  try {
    const parsed = exportChargesCsvSchema.parse({
      scope: scopeParam,
      year,
      month,
      status: statusParam,
      patientId: patientIdParam,
    });

    const { csv, filename } = await exportChargesCsv(parsed);

    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return Response.json(
        { error: error.issues[0]?.message ?? "Parâmetros inválidos." },
        { status: 400 },
      );
    }
    return Response.json(
      { error: "Não foi possível gerar a exportação CSV." },
      { status: 500 },
    );
  }
}
