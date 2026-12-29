// One installer, two versions. 64-bit Windows 10/11 gets the current engine.
// 32-bit Windows, and Windows 7/8, get Electron 22 (the last one that runs there).
const path = require('path');
const base = {
 "appId": "uk.co.nexulabs.johnsvideoconverter",
 "productName": "Johns Video Converter",
 "copyright": "Nexulabs",
 "electronLanguages": [
  "en-GB",
  "en-US"
 ],
 "compression": "maximum",
 "files": [
  "src/**/*"
 ],
 "extraResources": [
  {
   "from": "vendor/${arch}",
   "to": "bin"
  },
  {
   "from": "vendor/FFmpeg-LICENSE.txt",
   "to": "FFmpeg-LICENSE.txt"
  }
 ],
 "win": {
  "icon": "build/icon.ico",
  "executableName": "JohnsVideoConverter"
 },
 "nsis": {
  "oneClick": true,
  "perMachine": false,
  "createDesktopShortcut": "always",
  "createStartMenuShortcut": true,
  "shortcutName": "John's Video Converter",
  "uninstallDisplayName": "John's Video Converter",
  "runAfterFinish": true,
  "artifactName": "Johns-Video-Converter-Setup.exe",
  "differentialPackage": false
 },
 "publish": null
};
base.electronDist = ({ arch }) => arch === 'ia32'
  ? path.resolve(process.env.E22_WIN32 || '../dl/e22.zip')
  : path.resolve(process.env.E45_WIN64 || '../dl/e45.zip');
module.exports = base;
