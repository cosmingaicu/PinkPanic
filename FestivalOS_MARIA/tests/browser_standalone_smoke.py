from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
html=(root/'AVATAR_DEMO_STANDALONE.html').read_text()
errors=[]
shim='''<script>
(()=>{const data={};try{Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>data[k]??null,setItem:(k,v)=>data[k]=String(v),removeItem:k=>delete data[k]}});}catch(e){};
if(!window.crypto?.randomUUID){Object.defineProperty(window,'crypto',{configurable:true,value:{randomUUID:()=>String(Math.random()).slice(2)}});}
})();
</script>'''
html=html.replace('</head>','</head>\n'+shim)
with sync_playwright() as p:
 b=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 ctx=b.new_context(viewport={'width':1500,'height':1000},accept_downloads=True)
 page=ctx.new_page()
 page.on('pageerror',lambda e: errors.append(str(e)))
 page.set_content(html,wait_until='load');page.wait_for_timeout(500)
 assert page.locator('#avatarDrawing svg').count()==1,errors
 assert page.locator('[data-style]').count()==8
 print('initial svg',page.locator('#avatarDrawing svg').count())
 page.screenshot(path=str(root/'previews/01_Desktop_Builder.png'),full_page=True)
 page.locator('[data-style="punk"]').click()
 assert 'active' in page.locator('[data-style="punk"]').get_attribute('class')
 page.locator('[data-cat="hair"]').click()
 page.locator('[data-field="hairId"][data-value="hair-buns"]').click()
 assert 'selected' in page.locator('[data-field="hairId"][data-value="hair-buns"]').get_attribute('class')
 page.locator('[data-cat="identity"]').click()
 page.locator('#nicknameInput').fill('MARIA RAVE')
 assert page.locator('#avatarTitle').inner_text()=='MARIA RAVE'
 page.locator('#saveBtn').click();page.wait_for_timeout(200)
 print('save:',page.locator('#previewStyleBadge').inner_text(),page.locator('#saveInfo').inner_text())
 page.screenshot(path=str(root/'previews/02_Punk_Customized.png'),full_page=True)
 page.locator('[data-view="cinematic"]').click()
 page.locator('[data-cinematic="neon-empress"]').click()
 page.locator('#generateBtn').click()
 page.screenshot(path=str(root/'previews/03_Cinematic_Before_After.png'),full_page=True)
 page.locator('[data-view="takeover"]').click()
 page.locator('#consent').check()
 page.locator('#submitBtn').click();page.wait_for_timeout(200)
 print('submitted:',page.locator('#takeoverStatus').inner_text())
 assert 'SUBMITTED' in page.locator('#takeoverStatus').inner_text()
 page.locator('[data-view="moderator"]').click()
 assert page.locator('.moderation-card').count()==1
 page.locator('[data-moderate="approved"]').click()
 assert 'approved' in page.locator('.moderation-card p').inner_text()
 page.screenshot(path=str(root/'previews/04_Moderation_Approved.png'),full_page=True)
 page.locator('[data-view="builder"]').click()
 with page.expect_download() as ev:page.locator('#exportBtn').click()
 print('json:',ev.value.suggested_filename)
 with page.expect_download() as ev:page.locator('#downloadPngBtn').click()
 print('png:',ev.value.suggested_filename)
 print('desktop errors',errors)
 mobile=b.new_context(viewport={'width':390,'height':844},accept_downloads=True,device_scale_factor=1)
 m=mobile.new_page();m.on('pageerror',lambda e:errors.append(str(e)))
 m.set_content(html,wait_until='load');m.wait_for_timeout(350)
 m.screenshot(path=str(root/'previews/05_Mobile_Builder.png'),full_page=True)
 print('mobile scroll width:',m.evaluate('document.documentElement.scrollWidth'),m.evaluate('window.innerWidth'))
 m.locator('[data-style="robo"]').click()
 m.screenshot(path=str(root/'previews/06_Mobile_Robo.png'),full_page=True)
 assert 'ROBO' in m.locator('#previewStyleBadge').inner_text()
 print('all errors',errors)
 b.close()
 assert not errors,errors
