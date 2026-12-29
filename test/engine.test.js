const { Engine, FORMATS } = require('../src/engine'); const { execFileSync } = require('child_process'); const fs = require('fs'), path = require('path');
const S = '/tmp/jv/in', O = '/tmp/jv/out'; fs.rmSync('/tmp/jv', { recursive: true, force: true }); fs.mkdirSync(S, { recursive: true });
const av = ['-f','lavfi','-i','testsrc2=s=641x361:r=30000/1001:d=4','-f','lavfi','-i','sine=440:d=4'];
const g = (n, ...a) => { try { execFileSync('ffmpeg', ['-v','error','-y',...av,'-shortest',...a, path.join(S,n)], {stdio:['ignore','ignore','pipe']}); } catch (e) { console.log('GEN FAIL', n, String(e.stderr).slice(0,150)); } };
const e = ['-vf','crop=640:360'];
g("John's 50% & holiday é.mp4",...e,'-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac'); g('hevc.mov',...e,'-c:v','libx265','-x265-params','log-level=0','-pix_fmt','yuv420p');
g('hdr.mov',...e,'-c:v','libx265','-x265-params','log-level=0','-pix_fmt','yuv420p10le','-color_trc','arib-std-b67','-color_primaries','bt2020','-colorspace','bt2020nc');
g('odd444.mkv','-c:v','libx264','-pix_fmt','yuv444p','-c:a','flac'); g('vp9.webm',...e,'-c:v','libvpx-vp9','-deadline','realtime','-c:a','libopus'); g('xvid.avi',...e,'-c:v','mpeg4','-c:a','libmp3lame');
g('wmv.wmv',...e,'-c:v','wmv2','-c:a','wmav2'); g('flv.flv',...e,'-c:v','flv1','-ar','44100','-c:a','libmp3lame'); g('dvd.vob','-vf','scale=720:480,setsar=8/9','-c:v','mpeg2video','-flags','+ildct+ilme','-top','1','-c:a','ac3','-f','vob');
g('cam.mts',...e,'-c:v','libx264','-pix_fmt','yuv420p','-c:a','ac3','-f','mpegts'); g('old.3gp','-vf','scale=176:144','-c:v','h263','-ar','8000','-ac','1','-c:a','aac'); g('theora.ogv',...e,'-c:v','libtheora','-c:a','libvorbis');
g('dv.dv','-vf','scale=720:576','-r','25','-pix_fmt','yuv420p','-ar','48000','-ac','2'); g('real.rm',...e,'-c:v','rv20','-ar','44100','-c:a','ac3'); g('prores.mov',...e,'-c:v','prores_ks','-c:a','pcm_s24le','-ac','6','-ar','96000'); g('mxf.mxf','-vf','scale=1280:720','-r','25','-c:v','mpeg2video','-ar','48000');
g('mjpeg.mov',...e,'-c:v','mjpeg','-c:a','pcm_s16le'); g('anim.gif',...e,'-an'); g('silent.mp4',...e,'-an','-c:v','libx264','-pix_fmt','yuv420p'); g('av1.mp4',...e,'-c:v','libsvtav1','-preset','12');
fs.writeFileSync(S+'/s.srt','1\n00:00:00,000 --> 00:00:02,000\nHello\n'); execFileSync('ffmpeg',['-v','error','-i',S+"/John's 50% & holiday é.mp4",'-i',S+'/s.srt','-map','0','-map','1','-c','copy',S+'/subs.mkv']); fs.rmSync(S+'/s.srt');
execFileSync('ffmpeg',['-v','error','-display_rotation','90','-i',S+"/John's 50% & holiday é.mp4",'-c','copy',S+'/rotated.mp4']);
fs.writeFileSync(S+'/broken.mp4','not a video');
(async () => { const E = new Engine(process.env.BIN); let ok=0, bad=0; const modes={}; const fmts=(process.env.FMTS||Object.keys(FORMATS).join()).split(',');
 for (const n of fs.readdirSync(S)) { let i; try { i = await E.probe(path.join(S,n)); } catch (x) { console.log(n,'->',x.message); continue; }
  for (const f of fmts) for (const small of [false,true]) { if (small && FORMATS[f].audioOnly) continue;
   try { let last=0; const r = await E.convert(i,f,{small,dir:O,onProgress:p=>last=p.pct}); const o = await E.probe(r.out); const exp=i.duration||4;
    const wrong = Math.abs(o.duration-exp)>0.6 || (!FORMATS[f].noAudio && i.audio.length && !o.audio.length) || (o.v && !small && f!=='gif' && Math.abs(o.width/o.height-i.width/i.height)>0.02);
    modes[r.mode]=(modes[r.mode]||0)+1; if (wrong||r.note) { bad++; console.log('ODD',n,f,small,r.mode,o.duration,exp,o.width+'x'+o.height,o.audio.length,r.note);} else ok++; if (/^(John|vp9|av1|subs|hevc)/.test(n)&&f==='mp4') console.log(n,small?'small':'orig',r.mode,'subs',o.subs.length);
   } catch (x) { if (/no sound/.test(x.message)) ok++; else { bad++; console.log('FAIL',n,f,small,x.message);} } } }
 console.log({ok,bad,modes}, 'left over temp files:', fs.readdirSync(O).filter(x=>x.startsWith('.')).length); })();
