import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth/guard";

export default async function HomePage() {
  await requireSession("/agenda");
  redirect("/agenda");
}
