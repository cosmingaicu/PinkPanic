"""Generate and check a patch against fetched Eve sources, without changing her files."""
import subprocess, difflib, pathlib
def git(*args):
    return subprocess.check_output(['git',*args],text=True)
root=pathlib.Path(__file__).resolve().parents[2]
assert git('branch','--show-current').strip()=='maria'
changes={}
for filename in ['dev-server.ts','full-server.ts']:
    path='services/api/src/modules/routing/'+filename
    original=git('show','origin/eve:'+path)
    marker="  // aplicația de telefon" if filename=='dev-server.ts' else "app.use(express.static(here('../../../../../apps/mobile-web')));"
    mount="""  // Maria-owned editor, served under its own namespace.
  app.use('/maria', express.static(fileURLToPath(new URL('../../../../../FestivalOS_MARIA', import.meta.url))));
"""
    # Both servers import fileURLToPath.
    assert 'fileURLToPath' in original
    assert marker in original
    changes[path]=(original,original.replace(marker,mount+marker,1))
path='apps/mobile-web/app.js'
original=git('show','origin/eve:'+path)
marker="  const draft = { ...m.avatar };"
replacement="""  const draft = { ...m.avatar };
  let studioLink = document.getElementById('maria-studio-link');
  if (!studioLink) {
    studioLink = document.createElement('a');
    studioLink.id = 'maria-studio-link';
    studioLink.className = 'btn primary';
    studioLink.textContent = 'Deschide Avatar Studio';
    studioLink.href = '/maria/apps/avatar-studio/studio.html';
    document.getElementById('pf-save').before(studioLink);
  }
  studioLink.hidden = memberId !== 'me';
"""
assert marker in original
changes[path]=(original,original.replace(marker,replacement,1))
patch=''.join(''.join(difflib.unified_diff(a.splitlines(True),b.splitlines(True),fromfile='a/'+p,tofile='b/'+p)) for p,(a,b) in changes.items())
out=root/'FestivalOS_MARIA/integration/eve.patch'
out.write_text(patch)
# Check against the exact remote tree using an isolated temporary index.
import tempfile,os
with tempfile.TemporaryDirectory() as tmp:
    env={**os.environ,'GIT_INDEX_FILE':tmp+'/index'}
    subprocess.run(['git','read-tree','origin/eve'],env=env,check=True)
    subprocess.run(['git','apply','--cached','--check',str(out)],env=env,check=True)
print('Patch applies cleanly to '+git('rev-parse','origin/eve').strip())

