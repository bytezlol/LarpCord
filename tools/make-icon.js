'use strict';
// Generates the explorer build's own app icon (round logo in a custom colour) into
// assets/: icon.png (256), icon.ico (16-256), tray.png / tray-unread.png (+@2x).
//
//   npx electron tools/make-icon.js [#884CFF]
//
// Drawn with a canvas in a hidden window, so no image libraries are needed.
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const COLOR = /^#[0-9a-f]{6}$/i.test(process.argv[process.argv.length - 1]) ? process.argv[process.argv.length - 1] : '#884CFF';
const OUT = path.join(__dirname, '..', 'assets');

// Logo glyph, 24x24 viewBox.
const GLYPH = 'M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z';

function draw(size, color, glyph, dot) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.beginPath(); g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); g.fill();
  const s = size * 0.58 / 24; // glyph width relative to the circle
  g.save();
  g.translate(size / 2 - 12 * s, size / 2 - 11.9 * s);
  g.scale(s, s);
  g.fillStyle = '#fff';
  g.fill(new Path2D(glyph));
  g.restore();
  if (dot) {
    const r = size * 0.22;
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.arc(size - r, size - r, r * 1.35, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#f23f43';
    g.beginPath(); g.arc(size - r, size - r, r, 0, Math.PI * 2); g.fill();
  }
  return c.toDataURL('image/png').split(',')[1];
}

// ICO with embedded PNGs (supported since Windows Vista).
function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, buf }, i) => {
    const e = 6 + i * 16;
    head.writeUInt8(size >= 256 ? 0 : size, e);
    head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(buf.length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += buf.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.buf)]);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<body></body>');
  const run = (size, dot) => win.webContents.executeJavaScript(`(${draw})(${size}, ${JSON.stringify(COLOR)}, ${JSON.stringify(GLYPH)}, ${!!dot})`)
    .then((b64) => Buffer.from(b64, 'base64'));
  fs.mkdirSync(OUT, { recursive: true });
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const pngs = [];
  for (const size of sizes) pngs.push({ size, buf: await run(size) });
  fs.writeFileSync(path.join(OUT, 'icon.png'), pngs[pngs.length - 1].buf);
  fs.writeFileSync(path.join(OUT, 'icon.ico'), ico(pngs));
  fs.writeFileSync(path.join(OUT, 'tray.png'), await run(16));
  fs.writeFileSync(path.join(OUT, 'tray@2x.png'), await run(32));
  fs.writeFileSync(path.join(OUT, 'tray-unread.png'), await run(16, true));
  fs.writeFileSync(path.join(OUT, 'tray-unread@2x.png'), await run(32, true));
  console.log('icons written to', OUT, 'colour', COLOR);
  app.quit();
});
