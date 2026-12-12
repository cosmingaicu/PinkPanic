"""Run with Playwright and installed Chrome against npm start."""
from playwright.sync_api import sync_playwright
import base64, json, os

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_page(viewport={"width":1200,"height":920})
    page.set_default_timeout(4000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept("Nova") if d.type=="prompt" else d.accept())
    page.goto("http://localhost:4173")
    def click(label):
        page.get_by_role("button", name=label, exact=True).first.click()
    def art():
        return page.locator("#avatarDrawing").inner_html()
    def download(label):
        with page.expect_download() as info:
            click(label)
        return info.value.path().read_bytes()
    page.wait_for_selector("#avatarDrawing svg")
    page.screenshot(path=os.path.join(os.environ.get("TEMP","/tmp"),"pink-studio.png"))
    original = art()
    for i in range(8):
        page.locator(".grid button").nth(i).click()
    assert art()!=original
    click("Reset")
    click("Face")
    page.screenshot(path=os.path.join(os.environ.get("TEMP","/tmp"),"pink-face.png"))
    click("Angular")
    angular = art()
    click("↶ Undo")
    assert art()==original
    click("↷ Redo")
    assert art()==angular
    page.reload()
    page.wait_for_selector("#avatarDrawing svg")
    assert art()==angular
    page.locator("#keep").click()
    click("Duplicate")
    click("Rename")
    click("☆ Favorite")
    assert page.locator(".card").count()==2
    click("Delete")
    page.reload()
    click("Looks")
    assert page.locator(".card").count()==1
    click("Wear")
    data = download("Export JSON")
    assert json.loads(data)["faceShapeId"]=="face-angular"
    for transparent in (False,True):
        raw=download("Transparent PNG" if transparent else "Export PNG")
        assert raw.startswith(b"\x89PNG")
        alpha,center,variation=page.evaluate("""async src=>{
          const img=new Image();img.src='data:image/png;base64,'+src;await img.decode();
          const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
          ctx.drawImage(img,0,0,100,100);
          return [ctx.getImageData(0,0,1,1).data[3],ctx.getImageData(50,50,1,1).data[3],
           new Set(ctx.getImageData(25,25,50,50).data).size]
        }""", base64.b64encode(raw).decode())
        assert alpha==(0 if transparent else 255) and center==255 and variation>50
    click("Reset")
    def upload(content):
        page.locator("#file").set_input_files({"name":"look.json","mimeType":"application/json","buffer":content})
    upload(data)
    page.wait_for_selector("text=Imported as a new avatar")
    assert art()==angular
    upload(b'{}')
    page.wait_for_selector("text=Invalid JSON")
    assert art()==angular
    profile = dict(json.loads(data), avatarId="av-test")
    page.route("**/api/avatars", lambda route: route.fulfill(json=[profile] if route.request.method=="GET" else profile))
    click("Save avatar")
    page.wait_for_selector("text=Avatar saved")
    click("Reset")
    click("Load")
    click("Load avatar")
    assert art()==angular
    click("Moderation")
    page.wait_for_selector("dialog select")
    click("Close")
    for width in [320,390,768,1200]:
        page.set_viewport_size({"width":width,"height":800})
        for tab in page.locator("nav button").all():
            tab.click()
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), (width,tab.inner_text())
            assert page.evaluate("Array.from(document.querySelectorAll('button')).every(b=>!!b.onclick)")
    assert not errors,errors
    print("Chrome V4 passed")
    browser.close()
