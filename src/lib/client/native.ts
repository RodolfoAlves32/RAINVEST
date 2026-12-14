"use client";

import { Capacitor } from "@capacitor/core";

/** true quando a página está rodando dentro do app Android (Capacitor). */
export function isNativeApp(): boolean {
  try { return Capacitor.isNativePlatform(); } catch { return false; }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",", 2)[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * No app, o WebView do Android não baixa arquivos gerados no navegador:
 * grava o arquivo no cache do app e abre a folha de compartilhamento
 * (salvar no Drive/Arquivos, enviar por WhatsApp/e-mail etc.).
 */
export async function saveFileNative(blob: Blob, filename: string) {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
  const { uri } = await Filesystem.writeFile({ path: filename, data: await blobToBase64(blob), directory: Directory.Cache });
  try {
    await Share.share({ title: filename, files: [uri], dialogTitle: "Salvar ou compartilhar" });
  } catch (e) {
    // usuário fechou a folha de compartilhamento: não é erro
    if (!/cancel/i.test(String((e as Error)?.message ?? e))) throw e;
  }
}
