/* Takes out of Electron what BotMates never uses: the compilers for WebGPU on Windows. Everything else stays, also the way to draw without a graphics card. */
const fs = require('node:fs'), path = require('node:path');
exports.default = async ({ appOutDir }) => { for (const f of ['dxcompiler.dll', 'dxil.dll']) fs.rmSync(path.join(appOutDir, f), { force: true }); };
