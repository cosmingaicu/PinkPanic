"""Publish only the manual editor as static assets for Eve's existing web server."""
from pathlib import Path
import shutil
module = Path(__file__).resolve().parents[1]
repo = module.parent
destination = repo / 'apps/mobile-web/avatar-mode'
files = [
 'apps/avatar-studio/studio.html',
 'apps/avatar-studio/css/studio.css', 'apps/avatar-studio/css/theme.css',
 'apps/avatar-studio/js/studio.js', 'apps/avatar-studio/js/portrait-v4.js',
 'apps/avatar-studio/js/studio/catalog.js', 'apps/avatar-studio/js/studio/png.js',
 'packages/contracts/avatar-options.js', 'packages/contracts/avatar-spec.js'
]
for relative in files:
 target=destination / relative
 target.parent.mkdir(parents=True,exist_ok=True)
 shutil.copyfile(module / relative,target)
studio=destination / 'apps/avatar-studio/js/studio.js'
source=studio.read_text(encoding='utf-8')
source=source.replace("'../../../../packages/contracts/", "'../../../../../packages/contracts/")
source=source.replace("'../apps/avatar-studio/js/", "'./")
source=source.replace("'../apps/avatar-studio/js/studio/", "'./studio/")
studio.write_text(source,encoding='utf-8')
(destination/'index.html').write_text('<!doctype html><html lang="ro"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=apps/avatar-studio/studio.html"><title>Avatar Mode</title><a href="apps/avatar-studio/studio.html">Deschide Avatar Mode</a></html>',encoding='utf-8')
print('Avatar Mode assets built')

