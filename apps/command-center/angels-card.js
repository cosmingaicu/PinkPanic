// 😇 Îngeri în panoul operator: marchezi un email ca înger și îi alegi echipajul.
// Îngerul intră cu contul lui pe /inger.html și primește SOS-urile (telefonul de echipaj).
export function initAngels({ req, toast }) {
  const $ = (id) => document.getElementById(id);
  const list = $('angels');
  if (!list) return;
  let teams = [];

  async function load() {
    let data;
    try { data = await req('GET', '/api/angels'); } catch (err) {
      list.innerHTML = '<li class="muted">Îngerii merg pe serverul complet (<code>npm run dev:full</code>).</li>';
      return;
    }
    if (!teams.length) {
      teams = data.teams;
      $('angel-team').replaceChildren(...teams.map((t) => new Option(t.label, t.id)));
    }
    list.replaceChildren();
    if (!data.angels.length) { list.innerHTML = '<li class="muted">Niciun înger încă. Adaugă un email mai sus.</li>'; return; }
    for (const a of data.angels) {
      const li = document.createElement('li');
      li.className = 'ag';
      const t = teams.find((x) => x.id === a.teamId);
      li.innerHTML = '<span class="ag-ico">😇</span><div><b></b><small></small></div><button class="btn small-btn" title="Scoate">✖</button>';
      li.querySelector('b').textContent = a.name ? `${a.name} · ${a.email}` : a.email;
      li.querySelector('small').textContent = `${t?.label ?? a.teamId} · ${a.hasAccount ? 'are cont' : 'încă fără cont'}`;
      li.querySelector('button').addEventListener('click', async () => {
        await req('DELETE', `/api/angels/${encodeURIComponent(a.email)}`).catch(() => {});
        load();
      });
      list.appendChild(li);
    }
  }

  $('angel-add').addEventListener('click', async () => {
    const email = $('angel-email').value.trim();
    if (!email) return;
    try {
      await req('PUT', `/api/angels/${encodeURIComponent(email)}`, { teamId: $('angel-team').value });
      $('angel-email').value = '';
      toast(`😇 ${email} e înger. Intră pe telefon la /inger.html cu contul lui.`);
      load();
    } catch (err) { toast(`Nu am putut adăuga: ${err.message}`, true); }
  });
  load();
}
