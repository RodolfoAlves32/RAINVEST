"use client";

/** Exportação de relatórios: CSV (padrão brasileiro com ";"), Excel (.xlsx) e PDF. */
export interface ReportTable {
  title: string;
  subtitle?: string;
  columns: string[];
  rows: (string | number)[][];
  /** índices de colunas monetárias em centavos (para formatação numérica no Excel) */
  moneyCols?: number[];
}

import { isNativeApp, saveFileNative } from "./native";

async function download(blob: Blob, filename: string) {
  if (isNativeApp()) return saveFileNative(blob, filename);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Baixa o backup completo (JSON) do usuário; no app, abre a folha de compartilhamento. */
export async function downloadBackup() {
  const res = await fetch("/api/backup", { credentials: "same-origin" });
  if (!res.ok) throw new Error(res.status === 401 ? "Sessão expirada. Entre novamente." : "Não foi possível gerar o backup");
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "ra-invest-backup.json";
  await download(await res.blob(), name);
}

const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const fmtCell = (v: string | number, money: boolean) => (money && typeof v === "number" ? (v / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v));

export async function exportCSV(t: ReportTable) {
  const esc = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [t.columns.map(esc).join(";"), ...t.rows.map((r) => r.map((v, i) => esc(fmtCell(v, !!t.moneyCols?.includes(i)))).join(";"))];
  await download(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), `${slug(t.title)}.csv`);
}

export async function exportXLSX(t: ReportTable) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "RA Invest";
  const ws = wb.addWorksheet(t.title.slice(0, 31));
  ws.addRow([t.title]).font = { bold: true, size: 14 };
  if (t.subtitle) ws.addRow([t.subtitle]).font = { color: { argb: "FF666666" } };
  ws.addRow([]);
  const header = ws.addRow(t.columns);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF047857" } }; });
  for (const r of t.rows) {
    const row = ws.addRow(r.map((v, i) => (t.moneyCols?.includes(i) && typeof v === "number" ? v / 100 : v)));
    t.moneyCols?.forEach((i) => { row.getCell(i + 1).numFmt = '"R$" #,##0.00;[Red]-"R$" #,##0.00'; });
  }
  ws.columns.forEach((col, i) => { col.width = Math.min(Math.max(t.columns[i]?.length ?? 10, ...t.rows.slice(0, 200).map((r) => String(r[i] ?? "").length)) + 4, 50); });
  const buf = await wb.xlsx.writeBuffer();
  await download(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${slug(t.title)}.xlsx`);
}

export async function exportPDF(t: ReportTable) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ orientation: t.columns.length > 5 ? "landscape" : "portrait", unit: "pt", format: "a4" });
  doc.setFontSize(15);
  doc.setTextColor(12, 15, 16);
  doc.text("RA Invest", 40, 40);
  doc.setFontSize(12);
  doc.text(t.title, 40, 60);
  doc.setFontSize(9);
  doc.setTextColor(110);
  if (t.subtitle) doc.text(t.subtitle, 40, 75);
  doc.text(`Gerado em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`, 40, t.subtitle ? 88 : 75);
  autoTable(doc, {
    startY: t.subtitle ? 100 : 88,
    head: [t.columns],
    body: t.rows.map((r) => r.map((v, i) => (t.moneyCols?.includes(i) ? `R$ ${fmtCell(v, true)}` : String(v)))),
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [4, 120, 87], textColor: 255 },
    alternateRowStyles: { fillColor: [246, 247, 247] },
    columnStyles: Object.fromEntries((t.moneyCols ?? []).map((i) => [i, { halign: "right" }])),
    margin: { left: 40, right: 40 },
  });
  await download(doc.output("blob"), `${slug(t.title)}.pdf`);
}

export { download };
