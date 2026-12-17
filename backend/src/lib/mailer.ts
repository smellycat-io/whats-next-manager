import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";

const ses = new SESv2Client({});

export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Sends one email through SES from the app's own address (EMAIL_FROM).
 * Answers whether it went, rather than throwing: an email that can't be
 * sent shouldn't undo what it was telling someone about.
 */
export async function sendEmail({ to, subject, text, html }: Email): Promise<boolean> {
  const from = process.env.EMAIL_FROM;
  if (!from) return false;
  try {
    await ses.send(
      new SendEmailCommand({
        FromEmailAddress: from,
        Destination: { ToAddresses: [to] },
        Content: { Simple: { Subject: { Data: subject }, Body: { Text: { Data: text }, Html: { Data: html } } } },
      }),
    );
    return true;
  } catch (error) {
    console.error("Email not sent", error);
    return false;
  }
}
