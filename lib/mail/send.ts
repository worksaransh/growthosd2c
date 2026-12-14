// Sends email through the SMTP account named in .env (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM). Nothing is sent when it isn't set up.
import nodemailer from "nodemailer";

export type Mail = { to: string[]; subject: string; text: string; attachments?: { filename: string; content: Buffer; contentType: string }[] };
export type Mailer = (mail: Mail) => Promise<void>;

export const mailConfigured = (env: NodeJS.ProcessEnv = process.env): boolean => Boolean(env.SMTP_HOST && env.SMTP_FROM);

export const smtpMailer: Mailer = async (mail) => {
  const port = Number(process.env.SMTP_PORT) || 587;
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" } : undefined,
  });
  await transport.sendMail({ from: process.env.SMTP_FROM, to: mail.to, subject: mail.subject, text: mail.text, attachments: mail.attachments });
};
