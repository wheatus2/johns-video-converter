'use strict';
// Conversion engine. No Electron code here, so that it can be tested alone.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const VIDEO_EXT = ('mp4 m4v mov qt mkv mk3d webm avi divx xvid wmv asf wm flv f4v swf mpg mpeg mpe m1v m2v mpv mp2v m2p ps vob evo ' +
  'ts m2ts mts mt2s tp trp tod mod 3gp 3g2 3gpp ogv ogm ogg ogx rm rmvb ram mxf gxf dv dif nut nsv amv mjpg mjpeg mjp2 mj2 h264 264 avc h265 265 hevc ' +
  'ivf av1 obu y4m yuv4mpeg vro dvr-ms wtv rec pva bik bk2 smk roq fli flc vqa vivo viv nuv mtv mve cpk film str xmv thp ty dav ifv insv lrv braw r3d gif apng webp').split(' ');
const AUDIO_EXT = 'mp3 m4a aac wav flac wma oga opus aif aiff ac3 dts amr'.split(' ');

const TEXT_SUBS = ['subrip', 'ass', 'ssa', 'mov_text', 'webvtt', 'text'];
const h264ok = v => v.codec_name === 'h264' && ['yuv420p', 'yuvj420p'].includes(v.pix_fmt);
const H = { enc: 'h264', acodec: 'aac', acopy: ['aac', 'mp3'], vcopy: h264ok };

const FORMATS = {
  mp4:  { ...H, mux: 'mp4', name: 'MP4', about: 'Plays on almost everything', multi: true, subs: 'mov_text', extra: ['-movflags', '+faststart'] },
  mov:  { ...H, mux: 'mov', name: 'MOV', about: 'For Apple Macs and iPhones', multi: true, subs: 'mov_text', extra: ['-movflags', '+faststart'] },
  mkv:  { mux: 'matroska', name: 'MKV', about: 'Keeps every soundtrack and subtitle', enc: 'h264', acodec: 'aac', acopy: '*', vcopy: () => true, multi: true, subs: 'mkv' },
  webm: { mux: 'webm', name: 'WebM', about: 'For websites', enc: 'vp9', acodec: 'opus', acopy: ['opus', 'vorbis'], vcopy: v => ['vp8', 'vp9', 'av1'].includes(v.codec_name) },
  avi:  { mux: 'avi', name: 'AVI', about: 'For older computers and DVD players', enc: 'mpeg4', acodec: 'mp3', acopy: ['mp3'], vcopy: v => v.codec_name === 'mpeg4' && !v.rot, cfr: true },
  wmv:  { mux: 'asf', name: 'WMV', about: 'For older Windows programs', enc: 'wmv2', acodec: 'wma', acopy: ['wmav2'], vcopy: v => ['wmv1', 'wmv2', 'wmv3', 'vc1'].includes(v.codec_name) && !v.rot, cfr: true },
  mpg:  { mux: 'mpeg', name: 'MPG', about: 'For older TVs and players', enc: 'mpeg2', acodec: 'mp2', acopy: ['mp2'], vcopy: v => ['mpeg1video', 'mpeg2video'].includes(v.codec_name), cfr: true },
  m4v:  { ...H, mux: 'mp4', name: 'M4V', about: 'For Apple TV and iTunes', extra: ['-movflags', '+faststart'] },
  ts:   { ...H, mux: 'mpegts', name: 'TS', about: 'For TV recorders', vcopy: v => h264ok(v) && !v.rot },
  flv:  { ...H, mux: 'flv', name: 'FLV', about: 'For old web players', vcopy: v => h264ok(v) && !v.rot, acopy: ['aac'], stereo: true },
  '3gp':{ ...H, mux: '3gp', name: '3GP', about: 'For old mobile phones', acopy: ['aac'], stereo: true },
  gif:  { mux: 'gif', name: 'GIF', about: 'Moving picture without sound, for short clips', enc: 'gif', noAudio: true, vcopy: () => false },
  mp3:  { mux: 'mp3', name: 'MP3', about: 'Sound only, plays everywhere', audioOnly: true, acodec: 'mp3', acopy: ['mp3'] },
  m4a:  { mux: 'ipod', name: 'M4A', about: 'Sound only, for Apple devices', audioOnly: true, acodec: 'aac', acopy: ['aac'] },
  wav:  { mux: 'wav', name: 'WAV', about: 'Sound only, full quality, large file', audioOnly: true, acodec: 'pcm', acopy: ['pcm_s16le'] },
};

const HW = {
  nvenc: { name: 'NVIDIA', codec: 'h264_nvenc' },
  qsv:   { name: 'Intel', codec: 'h264_qsv' },
  amf:   { name: 'AMD', codec: 'h264_amf' },
};
const AUDIO = {
  aac: ['-c:a', 'aac', '-b:a', '192k'], mp3: ['-c:a', 'libmp3lame', '-q:a', '2'], opus: ['-c:a', 'libopus', '-b:a', '160k', '-ac', '2'],
  mp2: ['-c:a', 'mp2', '-b:a', '256k', '-ar', '48000', '-ac', '2'], wma: ['-c:a', 'wmav2', '-b:a', '192k', '-ac', '2'], pcm: ['-c:a', 'pcm_s16le'],
};

class Engine {
  constructor(binDir) {
    const x = process.platform === 'win32' ? '.exe' : '';
    this.ffmpeg = binDir ? path.join(binDir, 'ffmpeg' + x) : 'ffmpeg';
    this.ffprobe = binDir ? path.join(binDir, 'ffprobe' + x) : 'ffprobe';
    this.hw = null; this.procs = new Set();
  }

  run(bin, args, { timeout, onOut, binary, signal } = {}) {
    return new Promise(resolve => {
      const out = []; let err = '';
      let p;
      try { p = spawn(bin, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
      catch (e) { return resolve({ code: -1, out: '', err: String(e) }); }
      this.procs.add(p);
      const t = timeout && setTimeout(() => p.kill('SIGKILL'), timeout);
      const abort = () => p.kill('SIGKILL');
      if (signal) { if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true }); }
      p.stdout.on('data', d => onOut ? onOut(d.toString()) : out.push(d));
      p.stderr.on('data', d => { err = (err + d).slice(-12000); });
      p.on('error', e => { err += e; });
      p.on('close', code => {
        clearTimeout(t); this.procs.delete(p); if (signal) signal.removeEventListener('abort', abort);
        const b = Buffer.concat(out);
        resolve({ code: code === null ? -1 : code, out: binary ? b : b.toString('utf8'), err });
      });
    });
  }
  killAll() { for (const p of this.procs) p.kill('SIGKILL'); }

  // Find a graphics card encoder by really using it, not by reading a list.
  detectHardware() {
    return this.hwPromise ||= (async () => {
      for (const k of Object.keys(HW)) {
        const r = await this.run(this.ffmpeg, ['-hide_banner', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=0.4', '-pix_fmt', 'nv12',
          ...hwArgs(k, {}), '-f', 'null', '-'], { timeout: 15000 });
        if (r.code === 0) { this.hw = k; break; }
      }
      return this.hw && HW[this.hw].name;
    })();
  }

  async probe(file) {
    const r = await this.run(this.ffprobe, ['-v', 'error', '-probesize', '50M', '-analyzeduration', '20M', '-show_format', '-show_streams', '-of', 'json', file], { timeout: 60000 });
    let j = {}; try { j = JSON.parse(r.out); } catch {}
    const s = j.streams || [];
    const real = s.filter(x => x.codec_type === 'video' && !(x.disposition && x.disposition.attached_pic));
    const v = real[0] || null; const audio = s.filter(x => x.codec_type === 'audio');
    if (!v && !audio.length) throw new Error(explain(r.err, 'read'));
    if (s.some(x => /^(drmi|drms|encv|enca)$/.test(x.codec_tag_string || ''))) throw new Error('This file has copy protection, so it cannot be converted.');
    if (v) {
      if (!v.codec_name || v.codec_name === 'unknown' || !v.width) throw new Error('This file uses a video type that cannot be read, or it is damaged.');
      const sd = (v.side_data_list || []).find(d => d.rotation !== undefined);
      v.rot = sd ? Number(sd.rotation) : 0;
    }
    const duration = [j.format && j.format.duration, v && v.duration, audio[0] && audio[0].duration].map(Number).find(n => n > 0) || 0;
    const size = Number(j.format && j.format.size) || 0;
    const bitrate = (v && Number(v.bit_rate)) || (duration && size ? Math.max(0, size * 8 / duration - audio.reduce((a, x) => a + (Number(x.bit_rate) || 128000), 0)) : 0);
    const turned = v && Math.abs(v.rot) % 180 === 90;
    return { file, duration, size, bitrate, v, audio, subs: s.filter(x => x.codec_type === 'subtitle'),
      width: v ? (turned ? v.height : v.width) : 0, height: v ? (turned ? v.width : v.height) : 0 };
  }

  async thumbs(info, n, onThumb, signal) {
    if (!info.v) return;
    let last = null;
    const grab = at => this.run(this.ffmpeg, ['-v', 'error', ...(at > 0 ? ['-noaccurate_seek', '-ss', at.toFixed(2)] : []), '-i', info.file, '-map', '0:' + info.v.index,
        '-frames:v', '1', '-vf', 'scale=240:136:force_original_aspect_ratio=increase:out_range=pc,crop=240:136,format=yuvj420p', '-c:v', 'mjpeg', '-q:v', '5', '-f', 'image2pipe', '-'], { timeout: 20000, binary: true, signal });
    for (let i = 0; i < n; i++) {
      if (signal && signal.aborted) return;
      let r = await grab(info.duration ? info.duration * (i + 0.5) / n : 0);
      if (!r.out.length) r = last || await grab(0); // some recordings cannot be searched at every point
      if (r.out.length) last = r;
      if (r.out.length) onThumb(i, 'data:image/jpeg;base64,' + r.out.toString('base64'));
      if (!info.duration) return;
    }
  }

  // Will this file be copied (very fast) or converted?
  isQuick(info, fmt, small) {
    const f = FORMATS[fmt]; if (!info) return false;
    if (f.audioOnly) return true;
    return !!info.v && !small && f.vcopy(info.v);
  }

  attempts(info, fmt, small) {
    const f = FORMATS[fmt]; const a = [];
    if (f.audioOnly) return [{ mode: 'audio' }, { mode: 'audio', safe: true }];
    const subs = !!(f.subs && info.subs.length);
    if (this.isQuick(info, fmt, small)) { a.push({ mode: 'copy', subs }); if (subs) a.push({ mode: 'copy' }); }
    if (f.enc === 'h264' && this.hw) a.push({ mode: 'hw', subs });
    a.push({ mode: 'sw', subs }, { mode: 'sw', safe: true });
    return a;
  }

  args(info, fmt, small, at, out) {
    const f = FORMATS[fmt], v = info.v, args = ['-hide_banner', '-y', '-nostdin', '-v', 'error', '-stats_period', '0.25', '-progress', 'pipe:1', '-fflags', '+genpts', '-err_detect', 'ignore_err'];
    if (at.mode === 'hw' && ['hevc', 'vp9', 'av1'].includes(v.codec_name)) args.push('-hwaccel', 'auto');
    args.push('-i', info.file, '-map_metadata', '0', '-dn', '-max_muxing_queue_size', '4096');
    const audio = f.noAudio ? [] : (f.multi && !at.safe ? info.audio : info.audio.slice(0, 1));

    if (!f.audioOnly) {
      args.push('-map', '0:' + v.index);
      if (at.mode === 'copy') args.push('-c:v', 'copy');
      else {
        args.push(...this.videoArgs(info, f, small, at));
      }
    } else args.push('-vn');

    audio.forEach((s, i) => {
      args.push('-map', '0:' + s.index);
      const ok = !at.safe && (f.acopy === '*' ? !/^(unknown|none)$/.test(s.codec_name || 'unknown') : f.acopy.includes(s.codec_name));
      if (ok) args.push('-c:a:' + i, 'copy');
      else {
        const ch = Number(s.channels) || 2, rate = Number(s.sample_rate) || 48000;
        const e = [...AUDIO[f.acodec]];
        if (f.acodec === 'aac' && ch > 2 && !f.stereo && !at.safe) e[3] = '384k';
        for (let k = 0; k < e.length; k += 2) args.push(e[k].replace(/^-(c|b|q):a$/, '-$1:a:' + i).replace(/^-(ac|ar)$/, '-$1:a:' + i), e[k + 1]);
        if (['aac', 'mp3', 'wma'].includes(f.acodec)) {
          if (at.safe || ((f.stereo || f.acodec !== 'aac') && ch > 2)) args.push('-ac:a:' + i, '2');
          else if (ch > 6) args.push('-ac:a:' + i, '6');
          if (rate > 48000 || rate < 32000) args.push('-ar:a:' + i, '48000');
        }
      }
    });
    if (at.subs) {
      info.subs.forEach(s => {
        const text = TEXT_SUBS.includes(s.codec_name);
        if (f.subs === 'mov_text' && !text) return;
        args.push('-map', '0:' + s.index);
      });
      args.push('-c:s', f.subs === 'mkv' ? (info.subs.some(s => s.codec_name === 'mov_text') ? 'srt' : 'copy') : 'mov_text');
    } else args.push('-sn');
    if (f.extra) args.push(...f.extra);
    args.push('-f', f.mux, out);
    return args;
  }

  videoArgs(info, f, small, at) {
    const v = info.v, vf = [], a = [];
    if (f.enc === 'gif') return ['-vf', `fps=12,scale='min(480,iw)':-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=single[p];[b][p]paletteuse=new=1`, '-loop', '0'];
    if (['tt', 'bb', 'tb', 'bt'].includes(v.field_order)) vf.push('bwdif=mode=send_frame:deint=interlaced');
    if (['smpte2084', 'arib-std-b67'].includes(v.color_transfer)) // HDR phone or camera video: keep natural colours on normal screens
      vf.push(`zscale=tin=${v.color_transfer}:pin=bt2020:min=bt2020nc:rin=limited:t=linear:npl=100`, 'format=gbrpf32le', 'zscale=p=bt709', 'tonemap=hable:desat=0', 'zscale=t=bt709:m=bt709:r=limited');
    // Encoders need even sizes. A smaller file is also limited to Full HD.
    vf.push(small ? "scale=w='trunc(iw*min(1,min(1920/max(iw,ih),1080/min(iw,ih)))/2)*2':h='trunc(ih*min(1,min(1920/max(iw,ih),1080/min(iw,ih)))/2)*2'" : 'scale=trunc(iw/2)*2:trunc(ih/2)*2');
    vf.push('format=' + (at.mode === 'hw' ? 'nv12' : 'yuv420p'));
    a.push('-vf', vf.join(','));

    const [n, d] = (v.avg_frame_rate || '0/1').split('/').map(Number);
    const fps = n && d ? n / d : 0;
    if (f.cfr) {
      const std = [[24000, 1001], [24, 1], [25, 1], [30000, 1001], [30, 1], [50, 1], [60000, 1001], [60, 1]];
      const best = std.reduce((b, x) => Math.abs(x[0] / x[1] - (fps || 25)) < Math.abs(b[0] / b[1] - (fps || 25)) ? x : b);
      a.push('-r', best.join('/'));
    } else if (fps > 120) a.push('-r', '60');

    const modern = ['hevc', 'av1', 'vp9', 'vvc'].includes(v.codec_name);
    const px = Math.min(v.width * v.height, small ? 1920 * 1080 : Infinity);
    const opt = { small };
    if (small) opt.target = Math.round(Math.max(300e3, Math.min(info.bitrate ? info.bitrate * (modern ? 0.7 : 0.5) : 3e6, 4e6 * Math.max(0.15, px / 2073600) * (fps > 40 ? 1.4 : 1))));
    else if (info.bitrate) opt.max = Math.round(Math.max(1.5e6, info.bitrate * (modern ? 2.2 : 1.5)));

    const br = b => ['-maxrate', String(b), '-bufsize', String(b * 2)];
    if (f.enc === 'h264') {
      if (at.mode === 'hw') a.push(...hwArgs(this.hw, opt));
      else a.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', small ? '25' : '20', ...(small ? br(opt.target) : opt.max ? br(opt.max) : []));
    } else if (f.enc === 'vp9') a.push('-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '7', '-row-mt', '1', '-tile-columns', '2', '-crf', small ? '38' : '30', '-b:v', small ? String(opt.target) : '0');
    else if (f.enc === 'mpeg4') a.push('-c:v', 'mpeg4', '-vtag', 'xvid', '-q:v', small ? '7' : '3');
    else if (f.enc === 'wmv2') a.push('-c:v', 'wmv2', '-q:v', small ? '7' : '3');
    else if (f.enc === 'mpeg2') a.push('-c:v', 'mpeg2video', '-q:v', small ? '7' : '3', '-maxrate', '15000k', '-bufsize', '1835k');
    return a;
  }

  // Convert one file. Tries the fastest way first, then falls back.
  async convert(info, fmt, { small, dir, signal, onProgress = () => {} }) {
    const f = FORMATS[fmt];
    if (f.audioOnly && !info.audio.length) throw new Error('This video has no sound, so there is nothing to save as ' + f.name + '.');
    if (!f.audioOnly && !info.v) throw new Error('This file has sound only. Choose MP3, M4A or WAV.');
    if (f.enc === 'h264') await this.detectHardware();
    fs.mkdirSync(dir, { recursive: true });
    const base = path.basename(info.file, path.extname(info.file)) || 'Video';
    const tmp = path.join(dir, `.converting-${process.pid}-${Date.now()}.${fmt}`);
    let last = '';
    const list = this.attempts(info, fmt, small);
    try {
      for (let i = 0; i < list.length; i++) {
        const at = list[i], t0 = Date.now(); let buf = '';
        onProgress({ pct: 0, eta: null });
        const r = await this.run(this.ffmpeg, this.args(info, fmt, small, at, tmp), { signal, onOut: d => {
          buf += d; const lines = buf.split('\n'); buf = lines.pop();
          for (const l of lines) {
            const m = /^out_time_us=(\d+)/.exec(l); if (!m) continue;
            const pct = info.duration ? Math.min(0.995, m[1] / 1e6 / info.duration) : null;
            const el = (Date.now() - t0) / 1000;
            onProgress({ pct, eta: pct > 0.01 && el > 1.5 ? el * (1 - pct) / pct : null });
          }
        } });
        if (signal && signal.aborted) throw new Error('cancelled');
        last = r.err;
        if (/No space left|not enough space/i.test(r.err)) break;
        if (r.code !== 0) continue;
        let o; try { o = await this.probe(tmp); } catch { continue; }
        if (!f.audioOnly && !o.v) continue;
        const short = info.duration > 3 && o.duration > 0 && o.duration < info.duration * 0.9;
        if (short && i < list.length - 1) continue;
        const final = this.finish(tmp, dir, base, fmt);
        return { out: final, size: fs.statSync(final).size, mode: at.mode, seconds: (Date.now() - t0) / 1000,
          note: short ? 'Part of the original is damaged. Everything readable was saved.' : '' };
      }
      throw new Error(explain(last, 'convert'));
    } finally { try { fs.rmSync(tmp, { force: true, maxRetries: 5, retryDelay: 100 }); } catch {} }
  }

  finish(tmp, dir, base, fmt) { // Never replaces a file that exists
    for (let n = 0; ; n++) {
      const p = path.join(dir, `${base}${n ? ` (${n})` : ''}.${fmt}`);
      if (!fs.existsSync(p)) { fs.renameSync(tmp, p); return p; }
    }
  }
}

function hwArgs(k, { small, target, max }) {
  const rate = small && target ? ['-b:v', String(target), '-maxrate', String(Math.round(target * 1.5)), '-bufsize', String(target * 2)] : null;
  if (k === 'nvenc') return ['-c:v', 'h264_nvenc', '-preset', 'p3', '-rc', 'vbr', ...(rate || ['-cq', '21', '-b:v', '0', ...(max ? ['-maxrate', String(max), '-bufsize', String(max * 2)] : [])])];
  if (k === 'qsv') return ['-c:v', 'h264_qsv', '-preset', 'veryfast', ...(rate || ['-global_quality', '21'])];
  return ['-c:v', 'h264_amf', '-quality', 'speed', ...(rate ? ['-rc', 'vbr_peak', ...rate] : ['-rc', 'cqp', '-qp_i', '20', '-qp_p', '22'])];
}

function explain(err, stage) {
  if (/No space left|not enough space/i.test(err)) return 'There is not enough space on the disk. Make some space, then try again.';
  if (/Permission denied|Access is denied/i.test(err)) return 'Windows did not allow access to this file or folder. Choose a different save folder, then try again.';
  if (/No such file/i.test(err)) return 'The file was moved or deleted. Add it again.';
  if (/moov atom not found/i.test(err)) return 'This file is not a video, or it is not complete. Copy it again from the camera or phone.';
  return stage === 'read' ? 'This file is not a video, or it is damaged.' : 'This file could not be converted. It is possibly damaged.';
}

module.exports = { Engine, FORMATS, VIDEO_EXT, AUDIO_EXT };
