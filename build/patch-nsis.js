// electron-builder picks by processor only. Also need Windows 10+ for the 64-bit version.
const fs = require('fs'), f = 'node_modules/app-builder-lib/templates/nsis/include/extractAppPackage.nsh';
let s = fs.readFileSync(f, 'utf8');
if (!s.includes('AtLeastWin10')) {
  const a = '    ${if} ${RunningX64}\n    ${OrIf} ${IsNativeARM64}\n      StrCpy $packageArch "64"';
  if (!s.includes(a)) throw new Error('installer template changed');
  fs.writeFileSync(f, s.replace(a, '    ${if} ${RunningX64}\n    ${AndIf} ${AtLeastWin10}\n      StrCpy $packageArch "64"'));
}
