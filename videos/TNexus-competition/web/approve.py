import sys,json,time,os,traceback
from pathlib import Path
sys.path.insert(0,str(Path('../../teamnexus-demo/scripts').resolve()))
from capture_demo_clips import DemoCursor,CURSOR_INIT_JS,CHROME_EXE,sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
S=json.loads(Path('host/bin/session.tmp').read_text())
url='http://127.0.0.1:53131'
with sync_playwright() as pw:
 b=pw.chromium.launch(headless=True,executable_path=CHROME_EXE,args=['--disable-background-timer-throttling'])
 ctx=b.new_context(locale='vi-VN',viewport={'width':1536,'height':864},device_scale_factor=1.25,)
 ctx.add_cookies([dict(name='access_token',value=S['cookie'],url=url)])
 ctx.add_init_script(CURSOR_INIT_JS)
 p=ctx.new_page()
 p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
 p.on('pageerror',lambda e:print(str(e)[:160]))
 p.on('response',lambda r:print(r.status,r.url.split('?')[0][-66:]) if r.status>=400 or ('ai-actions' in r.url) else None)
 p.set_default_timeout(9500)
 t0=time.monotonic()
 def note(name,hold=0):
  print('MARK',name,round(time.monotonic()-t0,2),flush=True)
  p.wait_for_timeout(hold)
  p.screenshot(path=f'{name}.png')
 def click(a):
  a.wait_for(state='visible')
  cur.click_locator(a,240,650)
 sel=p.get_by_test_id
 try:
  p.goto(url+S['path'],timeout=35000,wait_until='domcontentloaded')
  card=p.get_by_text('Lỗi đăng nhập sau khi đổi mật khẩu',exact=True).first
  card.wait_for(timeout=30000)
  p.evaluate("document.fonts.ready")
  cur=DemoCursor(p)
  def history():
   click(p.get_by_text('Công cụ AI',exact=True).first)
   click(p.get_by_text('Lịch sử AI',exact=True).first)
   p.wait_for_timeout(450)
  history()
  p.get_by_test_id('ai-action-source-mcp').wait_for()
  click(p.get_by_text('Chi tiết',exact=True).first)
  note('pending',900)
  print(p.locator('body').inner_text()[-680:])
  click(p.get_by_role('button',name='Duyệt & áp dụng'))
  p.get_by_text('Đã duyệt',exact=True).first.wait_for()
  note('approved',1000)
  p.keyboard.press('Escape')
  note('nine',1200)
  history()
  click(p.get_by_text('Đã duyệt',exact=True).first)
  click(p.get_by_role('button',name='Hoàn tác hành động'))
  note('confirm',800)
  click(p.get_by_role('button',name='Hoàn tác',exact=True))
  note('undone',1300)
  p.keyboard.press('Escape')
  note('restored',1000)
  print(p.locator('body').inner_text()[:300])
 except Exception as e:
  print(str(e)[:500],p.locator('body').inner_text()[-600:])
  p.screenshot(path='problem.png')
 finally:
  ctx.close()
  b.close()


