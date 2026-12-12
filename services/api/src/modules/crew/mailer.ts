/**
 * ✉️ Trimite codul de confirmare a contului.
 * Cu SMTP_USER + SMTP_PASS (ex. Gmail + „parolă de aplicație”) pleacă email adevărat.
 * Fără ele (sau dacă pică netul) codul apare în terminalul serverului: demo-ul nu se blochează niciodată.
 */
export type SendCode = (email: string, code: string, link?: string) => Promise<'email' | 'terminal'>;

function toTerminal(email: string, code: string, link?: string): 'terminal' {
  console.log(`\n  ✉️  Cod de confirmare pentru ${email}:  ${code}   (valabil 15 min)${link ? `\n      sau deschide: ${link}` : ''}\n`);
  return 'terminal';
}

export function createMailer(env: NodeJS.ProcessEnv = process.env): SendCode {
  const user = env.SMTP_USER, pass = env.SMTP_PASS;
  if (!user || !pass) return async (email, code, link) => toTerminal(email, code, link);
  let transport: { sendMail: (o: object) => Promise<unknown> } | null = null;
  return async (email, code, link) => {
    try {
      if (!transport) {
        const nm = (await import('nodemailer')) as unknown as { default?: { createTransport: Function }; createTransport?: Function };
        const create = (nm.default?.createTransport ?? nm.createTransport) as (o: object) => typeof transport;
        transport = create({ host: env.SMTP_HOST ?? 'smtp.gmail.com', port: Number(env.SMTP_PORT ?? 465), secure: (env.SMTP_PORT ?? '465') === '465', auth: { user, pass: pass.replace(/\s/g, '') } });
      }
      const send = transport!.sendMail({
        from: env.SMTP_FROM ?? `PINK PANIC <${user}>`,
        to: email,
        subject: link ? '💖 Confirmă-ți contul PINK PANIC' : `${code} e codul tău PINK PANIC`,
        text: `Salut! ${link ? `Confirmă-ți contul apăsând aici: ${link}\nSau scrie în aplicație codul ${code}.` : `Codul tău este ${code}.`}\nE valabil 15 minute. Dacă nu ai cerut tu, ignoră mesajul.\n\n💖 PINK PANIC · FestivalOS`,
        html: `<div style="font-family:system-ui,sans-serif;background:#0b0614;color:#fff;padding:28px;border-radius:16px;max-width:420px">
          <div style="font-weight:900;letter-spacing:2px">PINK <span style="color:#ff4fa3">PANIC</span></div>
          ${link ? `<p>Mai ai un singur pas: confirmă-ți contul.</p>
          <p><a href="${link}" style="display:inline-block;background:#ff4fa3;color:#fff;font-weight:900;text-decoration:none;padding:14px 22px;border-radius:999px">✅ Confirmă contul</a></p>
          <p style="opacity:.7;font-size:13px">sau scrie codul în aplicație:</p>` : '<p>Codul tău:</p>'}
          <div style="font-size:36px;font-weight:900;letter-spacing:8px;color:#ff4fa3">${code}</div>
          <p style="opacity:.7;font-size:13px">Valabil 15 minute. Dacă nu ai cerut tu, ignoră mesajul.</p></div>`,
      });
      await Promise.race([send, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000))]);
      return 'email';
    } catch (e) {
      console.warn('[mail] nu am putut trimite emailul:', (e as Error).message);
      return toTerminal(email, code, link);
    }
  };
}

/** La pornirea serverului: spune clar dacă mailul e conectat (și verifică parola de aplicație la Gmail). */
export async function reportMailStatus(env: NodeJS.ProcessEnv = process.env, log = console.log) {
  const user = env.SMTP_USER, pass = env.SMTP_PASS;
  if (!user || !pass) {
    log(env.EMAIL_CODE === 'on'
      ? '✉️  Mail: NECONFIGURAT (EMAIL_CODE=on) -> linkul de confirmare apare aici în terminal'
      : '✉️  Mail: NECONFIGURAT -> conturile se fac direct, fără mail. (Pune SMTP_USER și SMTP_PASS în .env lângă package.json)');
    return 'off';
  }
  if (/\s/.test(pass)) log('ℹ️  SMTP_PASS are spații: le scot automat.');
  try {
    const nm = (await import('nodemailer')) as unknown as { default?: { createTransport: Function }; createTransport?: Function };
    const create = (nm.default?.createTransport ?? nm.createTransport) as (o: object) => { verify: () => Promise<unknown> };
    const t = create({ host: env.SMTP_HOST ?? 'smtp.gmail.com', port: Number(env.SMTP_PORT ?? 465), secure: (env.SMTP_PORT ?? '465') === '465', auth: { user, pass: pass.replace(/\s/g, '') } });
    await Promise.race([t.verify(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout (fără internet?)')), 10000))]);
    log(`✉️  Mail: CONECTAT ca ${user} ✅ (mailurile de confirmare pleacă de aici)`);
    return 'ok';
  } catch (e) {
    const m = (e as Error).message;
    log(`❌ Mail: NU merge pentru ${user}: ${m}`);
    if (/535|Username and Password not accepted|BadCredentials/i.test(m)) log('   -> parola de aplicație e greșită sau ai pus parola normală de Gmail. Fă una nouă pe myaccount.google.com/apppasswords');
    log('   (până se rezolvă, codul/linkul de confirmare apare aici în terminal)');
    return 'error';
  }
}
