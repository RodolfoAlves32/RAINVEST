/** Envio de e-mail (recuperação de senha). Sem SMTP configurado, o link é registrado no console em desenvolvimento. */
export async function sendMail(to: string, subject: string, text: string) {
  if (!process.env.SMTP_HOST) {
    if (process.env.NODE_ENV !== "production") console.info(`\n[RA Invest] E-mail para ${to}\nAssunto: ${subject}\n${text}\n`);
    else console.warn("[RA Invest] SMTP não configurado: e-mail de recuperação não enviado.");
    return;
  }
  const nodemailer = (await import("nodemailer")).default;
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  await transport.sendMail({ from: process.env.SMTP_FROM ?? "RA Invest <no-reply@localhost>", to, subject, text });
}
