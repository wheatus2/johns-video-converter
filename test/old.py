import json,urllib.request,time,base64,websocket
o=urllib.request.build_opener(urllib.request.ProxyHandler({}))
for _ in range(40):
    try: t=[x for x in json.load(o.open('http://127.0.0.1:9444/json/list',timeout=5)) if x['type']=='page'][0];break
    except Exception: time.sleep(.5)
ws=websocket.create_connection(t['webSocketDebuggerUrl'],timeout=60,http_no_proxy=['127.0.0.1'],suppress_origin=True);n=0
def c(m,**p):
    global n;n+=1;ws.send(json.dumps(dict(id=n,method=m,params=p)))
    while 1:
        r=json.loads(ws.recv())
        if r.get('id')==n:return r.get('result',r)
def ev(e):return c('Runtime.evaluate',expression=e,returnByValue=True,awaitPromise=True)['result'].get('value')
def shot(f):open(f,'wb').write(base64.b64decode(c('Page.captureScreenshot')['data']))
time.sleep(2);print(ev('navigator.userAgent'),ev('cfg.dir'));shot('/tmp/ui/o1.png')
d=c('Runtime.evaluate',expression="document.querySelector('#fmt').click()");time.sleep(.4);shot('/tmp/ui/o2.png');ev("document.body.click()")
# real file object, as from a drop
ev("(()=>{const i=document.createElement('input');i.type='file';i.id='tf';document.body.append(i)})()")
root=c('DOM.getDocument')['root']['nodeId'];nid=c('DOM.querySelector',nodeId=root,selector='#tf')['nodeId'];c('DOM.setFileInputFiles',files=['/tmp/ui/v/Grandkids.mov'],nodeId=nid)
print('drop path:',ev("(f=>f.path||jvc.pathOf(f))(document.querySelector('#tf').files[0])"));ev("document.querySelector('#tf').remove()")
ev("add(['/tmp/ui/v']).then(()=>{go()})")
for _ in range(90):
    time.sleep(1)
    if not ev('running'):break
time.sleep(1);print(ev("[...items.values()].map(i=>[i.nameEl.textContent,i.state,i.metaEl.textContent])"));shot('/tmp/ui/o3.png')
