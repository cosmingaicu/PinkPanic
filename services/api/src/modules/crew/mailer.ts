/**
 * ✉️ Trimite codul de confirmare a contului.
 * Cu SMTP_USER + SMTP_PASS (ex. Gmail + „parolă de aplicație”) pleacă email adevărat.
 * Fără ele (sau dacă pică netul) codul apare în terminalul serverului: demo-ul nu se blochează niciodată.
 */
export type SendCode = (email: string, code: string) => Promise<'email' | 'terminal'>;

function toTerminal(email: string, code: string): 'terminal' {
  console.log(`\n  ✉️  Cod de confirmare pentru ${email}:  ${code}   (valabil 15 min)\n`);
  return 'terminal';
}

export function createMailer(env: NodeJS.ProcessEnv = process.env): SendCode {
  const user = env.SMTP_USER, pass = env.SMTP_PASS;
  if (!user || !pass) return async (email, code) => toTerminal(email, code);
  let transport: { sendMail: (o: object) => Promise<unknown> } | null = null;
  return async (email, code) => {
    try {
      if (!transport) {
        const nm = (await import('nodemailer')) as unknown as { default?: { createTransport: Function }; createTransport?: Function };
        const create = (nm.default?.createTransport ?? nm.createTransport) as (o: object) => typeof transport;
        transport = create({ host: env.SMTP_HOST ?? 'smtp.gmail.com', port: Number(env.SMTP_PORT ?? 465), secure: (env.SMTP_PORT ?? '465') === '465', auth: { user, pass } });
      }
      const send = transport!.sendMail({
        from: env.SMTP_FROM ?? `PINK PANIC <${user}>`,
        to: email,
        subject: `${code} e codul tău PINK PANIC`,
        text: `Salut! Codul tău de confirmare este ${code}.\nE valabil 15 minute. Dacă nu ai cerut tu, ignoră mesajul.\n\n💖 PINK PANIC · FestivalOS`,
        html: `<div style="font-family:system-ui,sans-serif;background:#0b0614;color:#fff;padding:28px;border-radius:16px;max-width:420px">
          <div style="font-weight:900;letter-spacing:2px">PINK <span style="color:#ff4fa3">PANIC</span></div>
          <p>Codul tău de confirmare:</p>
          <div style="font-size:36px;font-weight:900;letter-spacing:8px;color:#ff4fa3">${code}</div>
          <p style="opacity:.7;font-size:13px">Valabil 15 minute. Dacă nu ai cerut tu, ignoră mesajul.</p></div>`,
      });
      await Promise.race([send, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000))]);
      return 'email';
    } catch (e) {
      console.warn('[mail] nu am putut trimite emailul:', (e as Error).message);
      return toTerminal(email, code);
    }
  };
}
