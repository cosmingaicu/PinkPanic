// 😇 Pagina îngerului: intri cu contul tău normal; dacă organizatorul ți-a marcat emailul ca înger
// (panoul operator -> „Îngeri”), primești echipajul și intri direct pe telefonul de echipaj (echipaj.html).
const BASE = window.FESTIVAL_API ?? '';
const ACCT_KEY = 'festivalos.account.v1'; // același cont ca în aplicația cu harta
const CREW_KEY = 'festivalos.crew'; // sesiunea pe care o citește echipaj.html
const $ = (id) => document.getElementById(id);

const account = () => { try { return JSON.parse(localStorage.getItem(ACCT_KEY) ?? 'null'); } catch { return null; } };
let me = null;

async function call(method, path, body, headers = {}) {
  const r = await fetch(BASE + path, { method, headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, data };
}

function show(which) {
  $('angel-login').classList.toggle('hidden', which !== 'login');
  $('angel-ok').classList.toggle('hidden', which !== 'ok');
  $('angel-out').classList.toggle('hidden', which === 'login');
}

async function check() {
  $('angel-err').textContent = '';
  const acc = account();
  if (!acc?.token) { show('login'); return; }
  let r;
  try { r = await call('GET', '/api/angels/me', null, { 'x-account-token': acc.token }); } catch { $('angel-err').textContent = 'Nu ajung la server. Verifică Wi-Fi-ul.'; return; }
  if (r.status === 401) { localStorage.removeItem(ACCT_KEY); show('login'); $('angel-err').textContent = 'Sesiunea a expirat. Intră din nou.'; return; }
  if (r.status === 403) { show('none'); $('angel-out').classList.remove('hidden'); $('angel-err').textContent = `${acc.email}: ${r.data.error}`; return; }
  if (r.status !== 200) { $('angel-err').textContent = r.data.error ?? `Eroare ${r.status}`; return; }
  me = r.data;
  $('angel-title').textContent = `Salut${me.name ? ', ' + me.name : ''}!`;
  $('angel-who').textContent = `Ești înger (${me.email}). Când cineva cere ajutor, telefonul tău sună și vezi drumul până la el.`;
  $('angel-team').textContent = me.teamLabel;
  show('ok');
}

function startDuty() {
  if (!me) return;
  localStorage.setItem(CREW_KEY, JSON.stringify({ token: me.crewToken, teamId: me.teamId }));
  location.href = './echipaj.html';
}

$('angel-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('a-go').disabled = true;
  $('angel-err').textContent = '';
  try {
    const r = await call('POST', '/api/crew/account/login', { email: $('a-email').value, password: $('a-pass').value });
    if (r.status === 202) $('angel-err').textContent = '📧 Confirmă contul din mail, apoi apasă din nou „Intră”.';
    else if (r.status >= 400) $('angel-err').textContent = r.data.error ?? 'Email sau parolă greșită.';
    else { localStorage.setItem(ACCT_KEY, JSON.stringify(r.data)); await check(); }
  } catch { $('angel-err').textContent = 'Nu ajung la server.'; }
  $('a-go').disabled = false;
});
$('angel-duty').addEventListener('click', startDuty);
$('angel-out').addEventListener('click', () => { localStorage.removeItem(ACCT_KEY); localStorage.removeItem(CREW_KEY); me = null; show('login'); $('angel-title').textContent = 'Tura de înger'; $('angel-err').textContent = ''; });

check();
