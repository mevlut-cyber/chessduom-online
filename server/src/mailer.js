import nodemailer from 'nodemailer';

/**
 * ChessDuoM — E-posta Doğrulama Servisi (Nodemailer)
 * - `.env` içinde SMTP_USER ve SMTP_PASS tanımlıysa gerçek SMTP üzerinden HTML doğrulama maili gönderir.
 * - Yerel geliştirme ortamında SMTP tanımlı değilse kayıt akışını kilitlemez:
 *   doğrulama linkini sunucu terminaline yazdırır ve frontend'in test edebilmesi için
 *   `devVerificationUrl` olarak döndürür.
 */

export function getClientBaseUrl() {
  const raw = (process.env.CLIENT_URL || process.env.CLIENT_ORIGIN || '').trim();
  if (raw && raw !== '*') {
    const first = raw
      .split(',')
      .map((s) => s.trim())
      .find((s) => /^https?:\/\//i.test(s));
    if (first) return first.replace(/\/+$/, '');
  }
  return 'http://localhost:5173';
}

export function buildVerificationUrl(token) {
  return `${getClientBaseUrl()}/verify-email?token=${encodeURIComponent(token)}`;
}

export function isSmtpConfigured() {
  return Boolean(process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim());
}

function buildVerificationHtml({ username, verificationUrl }) {
  return `<!DOCTYPE html>
<html lang="tr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ChessDuoM — E-posta Doğrulama</title>
  </head>
  <body style="margin:0;padding:0;background-color:#161512;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#e6e1d6;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#161512;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#1e1d1a;border:1px solid #3a3322;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="padding:28px 28px 20px;text-align:center;border-bottom:1px solid #2b2924;">
                <div style="font-size:22px;font-weight:700;letter-spacing:-0.3px;">
                  <span style="color:#f3eee3;">chessduom</span><span style="color:#d4af37;font-weight:400;">.org</span>
                </div>
                <p style="margin:8px 0 0;font-size:12px;color:#9c968a;letter-spacing:0.6px;text-transform:uppercase;">
                  Hesap Aktivasyonu
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 12px;font-size:18px;color:#f5f0e5;">
                  Hoş geldin, ${username}!
                </h1>
                <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#c7c1b4;">
                  ChessDuoM Arena hesabını aktifleştirmek ve canlı dereceli maçlara, saatlik 3+0 Blitz arenalarına ve topluluklara katılmak için aşağıdaki bağlantıya tıkla:
                </p>
                <div style="text-align:center;margin:24px 0;">
                  <a href="${verificationUrl}" style="display:inline-block;background-color:#d4af37;color:#161512;text-decoration:none;font-weight:700;font-size:14px;padding:12px 28px;border-radius:8px;">
                    Hesabımı Aktifleştir
                  </a>
                </div>
                <p style="margin:20px 0 6px;font-size:12px;color:#8f897d;">
                  Buton çalışmıyorsa aşağıdaki bağlantıyı tarayıcına yapıştırabilirsin:
                </p>
                <p style="margin:0;font-size:11px;word-break:break-all;color:#d4af37;">
                  ${verificationUrl}
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 28px;background-color:#171613;border-top:1px solid #2b2924;text-align:center;font-size:11px;color:#7c766b;">
                Bu kayıt talebini sen oluşturmadıysan bu e-postayı güvenle yoksayabilirsin.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

let cachedTransporter = null;

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;
  const port = Number(process.env.SMTP_PORT) || 587;
  const secure =
    process.env.SMTP_SECURE === 'true' ? true : process.env.SMTP_SECURE === 'false' ? false : port === 465;

  cachedTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST?.trim() || 'smtp.gmail.com',
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER.trim(),
      pass: process.env.SMTP_PASS.replace(/\s+/g, ''),
    },
  });
  return cachedTransporter;
}

/**
 * Doğrulama e-postası gönderir; SMTP yapılandırılmamışsa geliştirici modunda terminale yazar.
 */
export async function sendVerificationEmail({ to, username, token }) {
  const verificationUrl = buildVerificationUrl(token);

  if (!isSmtpConfigured()) {
    console.log('\n==============================================================');
    console.log('✉  [ChessDuoM E-POSTA DOĞRULAMA — YEREL GELİŞTİRİCİ MODU]');
    console.log(`   Kullanıcı : ${username} <${to}>`);
    console.log(`   Aktivasyon: ${verificationUrl}`);
    console.log('==============================================================\n');
    return { sent: false, devMode: true, verificationUrl };
  }

  try {
    const transporter = getTransporter();
    const fromAddress =
      process.env.SMTP_FROM?.trim() || `"ChessDuoM Arena" <${process.env.SMTP_USER.trim()}>`;

    await transporter.sendMail({
      from: fromAddress,
      to,
      subject: 'ChessDuoM Arena — Hesabını Aktifleştir',
      text: `Merhaba ${username},\n\nChessDuoM hesabını aktifleştirmek için aşağıdaki bağlantıya tıkla:\n${verificationUrl}\n`,
      html: buildVerificationHtml({ username, verificationUrl }),
    });

    console.log(`[mailer] Doğrulama e-postası gönderildi → ${to}`);
    return { sent: true, devMode: false, verificationUrl };
  } catch (err) {
    console.warn(`[mailer] SMTP gönderimi başarısız, geliştirici bağlantısı loglandı:`, err.message);
    console.log('\n==============================================================');
    console.log('✉  [ChessDuoM E-POSTA DOĞRULAMA — SMTP FALLBACK]');
    console.log(`   Kullanıcı : ${username} <${to}>`);
    console.log(`   Aktivasyon: ${verificationUrl}`);
    console.log('==============================================================\n');
    return { sent: false, devMode: true, verificationUrl, error: err.message };
  }
}
