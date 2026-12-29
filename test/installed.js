const { chromium } = require('playwright-core');
(async()=>{ let b; for(let i=0;i<40&&!b;i++){ try{ b=await chromium.connectOverCDP('http://127.0.0.1:9333') }catch{ await new Promise(r=>setTimeout(r,1500)) } }
 const w=b.contexts()[0].pages()[0]; console.log(await w.title());
 await w.waitForFunction(()=>typeof cfg==='object'&&cfg); console.log(await w.evaluate(()=>cfg.dir));
 await w.evaluate(()=>add(['Z:\\tmp\\jv\\in\\cam.mts','Z:\\tmp\\jv\\in\\hevc.mov','Z:\\tmp\\jv\\in\\rotated.mp4','Z:\\tmp\\jv\\in\\broken.mp4'])); 
 await w.evaluate(()=>{go()}); await w.waitForFunction(()=>!running,null,{timeout:120000});
 console.log(await w.evaluate(()=>[...items.values()].map(i=>[i.nameEl.textContent,i.state,i.metaEl.textContent,i.res&&i.res.mode,i.res&&i.res.out])));
 await w.screenshot({path:'/tmp/inst.png',timeout:15000}).catch(e=>console.log('no screenshot (Wine drawing)')); process.exit(0)})().catch(e=>{console.log(e.message);process.exit(1)});
