import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Fisio App",
    short_name: "Fisio App",
    description:
      "Gestão de agenda, prontuário clínico e financeiro para fisioterapeuta autônomo.",
    start_url: "/agenda",
    scope: "/",
    display: "standalone",
    lang: "pt-BR",
    background_color: "#fafafa",
    theme_color: "#141416",
    icons: [
      {
        src: "/icons/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512x512-maskable.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
