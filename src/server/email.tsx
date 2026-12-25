import { render } from "@react-email/render";
import { createTranslator, hasLocale } from "next-intl";
import { Resend } from "resend";
import { routing } from "@/i18n/routing";

type EmailKind = "verifyEmail" | "resetPassword" | "invitation" | "trialReminder" | "paymentFailed";

// The language an email goes out in: the given one if the app supports it, else the default.
export const emailLocale = (locale: string | null | undefined) => (hasLocale(routing.locales, locale) ? locale : routing.defaultLocale);

// One layout for every transactional email: heading, body, a button to `url`, and a footer.
export async function sendEmail(
  kind: EmailKind,
  { to, locale, url, values }: { to: string; locale: string | null | undefined; url: string; values?: Record<string, string> },
) {
  const lang = emailLocale(locale);
  const messages = (await import(`../../messages/${lang}.json`)).default;
  const t = createTranslator({ locale: lang, messages, namespace: `Emails.${kind}` });
  const subject = t("subject", values);

  const html = await render(
    <html lang={lang}>
      <body style={{ fontFamily: "Helvetica, Arial, sans-serif", color: "#171717" }}>
        <h1 style={{ fontSize: 20 }}>{t("heading", values)}</h1>
        <p>{t("body", values)}</p>
        <p>
          <a
            href={url}
            style={{ background: "#171717", color: "#fff", padding: "10px 16px", borderRadius: 6, textDecoration: "none" }}
          >
            {t("button")}
          </a>
        </p>
        <p style={{ color: "#666", fontSize: 12 }}>{t("ignore")}</p>
      </body>
    </html>,
  );

  if (!process.env.RESEND_API_KEY) {
    // Dev fallback: no provider configured, so print the link instead of sending.
    console.info(`[email] to=${to} subject="${subject}" link=${url}`);
    return;
  }

  if (!process.env.EMAIL_FROM) throw new Error("EMAIL_FROM must be set when RESEND_API_KEY is set");
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: process.env.EMAIL_FROM,
    to,
    subject,
    html,
  });
  if (error) throw new Error(`Email send failed: ${error.message}`);
}
