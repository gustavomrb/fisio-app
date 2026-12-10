const ACCEPTED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

const MAX_INPUT_BYTES = 5 * 1024 * 1024; // 5MB raw upload limit
const TARGET_MAX_DIMENSION = 256;

export async function resizeLogoImageFile(file: File): Promise<string> {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    throw new Error("Envie uma imagem no formato PNG, JPEG ou WebP.");
  }

  if (file.size > MAX_INPUT_BYTES) {
    throw new Error("A imagem selecionada excede o limite de 5 MB.");
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Não foi possível ler o arquivo de imagem."));
      }
    };
    reader.onerror = () =>
      reject(new Error("Não foi possível ler o arquivo de imagem."));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error("Arquivo inválido ou imagem corrompida."));
    image.src = dataUrl;
  });

  const scale = Math.min(
    1,
    TARGET_MAX_DIMENSION / Math.max(img.width, img.height, 1),
  );
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Não foi possível processar a imagem no navegador.");
  }

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const webp = canvas.toDataURL("image/webp", 0.85);
  if (webp.startsWith("data:image/webp;base64,")) {
    return webp;
  }

  return canvas.toDataURL("image/png");
}
