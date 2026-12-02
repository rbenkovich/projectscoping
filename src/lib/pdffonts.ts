import type { jsPDF } from "jspdf";
import regularUrl from "../assets/fonts/Poppins-Regular.ttf?url";
import semiBoldUrl from "../assets/fonts/Poppins-SemiBold.ttf?url";
import italicUrl from "../assets/fonts/Poppins-Italic.ttf?url";

const FILES = [
  { url: regularUrl, file: "Poppins-Regular.ttf", style: "normal" },
  { url: semiBoldUrl, file: "Poppins-SemiBold.ttf", style: "bold" },
  { url: italicUrl, file: "Poppins-Italic.ttf", style: "italic" },
] as const;

let loaded: Record<string, string> | null = null;

const toBase64 = (buf: ArrayBuffer) => {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

export async function loadPdfFonts(): Promise<boolean> {
  if (loaded) return true;
  try {
    const out: Record<string, string> = {};
    await Promise.all(
      FILES.map(async (f) => {
        const res = await fetch(f.url);
        if (!res.ok) throw new Error(f.file);
        out[f.file] = toBase64(await res.arrayBuffer());
      }),
    );
    loaded = out;
    return true;
  } catch {
    return false;
  }
}

/** Registers Poppins on the document and returns the family to use; falls back to Helvetica if the fonts could not be loaded. */
export function registerFonts(pdf: jsPDF): string {
  if (!loaded) return "helvetica";
  FILES.forEach((f) => {
    pdf.addFileToVFS(f.file, loaded![f.file]);
    pdf.addFont(f.file, "Poppins", f.style);
  });
  return "Poppins";
}
