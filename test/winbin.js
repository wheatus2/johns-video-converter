// run the engine against the installed Windows ffmpeg through Wine
const cp=require('child_process'),o=cp.spawn; const W=__dirname+'/w.sh'; const Z=a=>/^\/(tmp|root)/.test(a)?'Z:'+a:a;
cp.spawn=(b,a,x)=>o(W,[b+'.exe',...a.map(Z)],x); require('./engine.test.js');
