// A contact sheet of the header's account marks, on the real page with the real
// CSS, at 4x: the cloud in every state beside the project name, and the avatar
// with a GitHub identicon, a photo and the initial. One PNG per theme.
//   node scripts/probes/shot-header.mjs [tag]
import zlib from 'node:zlib';
import path from 'node:path';
import { openProbe } from '../probe-harness.mjs';

const tag = process.argv[2] || 'now';

function crc32(buf) {
  let c;
  const table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x, y);
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b;
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const out = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  return 'data:image/png;base64,' + out.toString('base64');
}
// GitHub's identicon: 420px, a 5x5 mirrored pattern of 70px blocks, 35px margin of #f0f0f0.
const PATTERN = ['10101', '01110', '11011', '01010', '10001'];
const identicon = png(420, (x, y) => {
  const bx = Math.floor((x - 35) / 70);
  const by = Math.floor((y - 35) / 70);
  const inside = x >= 35 && y >= 35 && bx < 5 && by < 5;
  return inside && PATTERN[by][bx] === '1' ? [204, 84, 150] : [240, 240, 240];
});
const photo = png(160, (x, y) => {
  const d = Math.hypot(x - 80, y - 62);
  if (d < 34) return [224, 186, 160];
  if (y > 104 && Math.abs(x - 80) < 60 - (160 - y) * 0.3) return [52, 88, 140];
  return [120 + (x >> 2), 150, 180 - (y >> 2)];
});

const { page, outDir, finish } = await openProbe({ port: 8874, scale: Number(process.env.SHEET_SCALE || 4), settle: 1500 });
try {
  await page.evaluate(async (images) => {
    const { cloudSvg, cloudLook } = await import('/js/account/cloud-glyphs.mjs');
    const { decorateAvatar } = await import('/js/account/avatar.mjs');
    window.__sheet = { cloudSvg, cloudLook, decorateAvatar, images };
  }, { identicon, photo });
  for (const theme of ['dark', 'light']) {
    await page.evaluate((t) => {
      Settings.set('theme', t);
      window.dispatchEvent(new CustomEvent('beljar:settings-changed', { detail: { key: 'theme' } }));
    }, theme);
    await new Promise((r) => setTimeout(r, 400));
    await page.evaluate(() => {
      const { cloudSvg, images } = window.__sheet;
      document.getElementById('__sheet')?.remove();
      const header = document.querySelector('.app-header, header, .header') || document.body;
      const sheet = document.createElement('div');
      sheet.id = '__sheet';
      sheet.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;padding:14px 18px;display:grid;grid-template-columns:auto auto;gap:6px 28px;align-items:center;background:' + getComputedStyle(header).backgroundColor + ';';
      const states = [
        ['synced', 'synced'], ['pending', 'syncing'], ['syncing', 'syncing'], ['arriving', 'synced'],
        ['offline', 'offline'], ['local', 'local'], ['differs', 'alert'], ['alert', 'alert'],
      ];
      for (const [state, look] of states) {
        const ctx = document.createElement('div');
        ctx.className = 'header-context';
        ctx.style.cssText = 'width:auto;justify-content:flex-start;grid-column:auto;';
        const name = document.createElement('span');
        name.className = 'header-context-name';
        name.textContent = 'Untitled Project';
        const btn = document.createElement('button');
        btn.className = 'icon-btn sync-cloud';
        btn.dataset.state = state === 'arriving' ? 'synced' : state;
        if (state === 'arriving') btn.classList.add('is-arriving');
        btn.innerHTML = cloudSvg(look);
        ctx.append(name, btn);
        const label = document.createElement('span');
        label.textContent = state;
        label.style.cssText = 'font:11px system-ui;color:#888;';
        sheet.append(ctx, label);
      }
      const avatars = [
        ['identicon', images.identicon],
        ['photo', images.photo],
        ['initial', null],
        ['hover', images.identicon],
      ];
      for (const [kind, src] of avatars) {
        const btn = document.createElement('button');
        btn.className = 'icon-btn account-btn is-signed-in';
        if (src) {
          const img = document.createElement('img');
          img.className = 'account-avatar';
          img.alt = '';
          img.src = src;
          btn.appendChild(img);
        } else {
          const s = document.createElement('span');
          s.className = 'account-avatar account-initial';
          s.textContent = 'D';
          btn.appendChild(s);
        }
        if (kind === 'hover') btn.setAttribute('aria-expanded', 'true');
        const wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex;align-items:center;gap:10px;height:28px;';
        wrap.appendChild(btn);
        const label = document.createElement('span');
        label.textContent = 'avatar: ' + kind;
        label.style.cssText = 'font:11px system-ui;color:#888;';
        sheet.append(wrap, label);
      }
      document.body.appendChild(sheet);
      for (const img of sheet.querySelectorAll('img.account-avatar')) {
        if (img.complete) window.__sheet.decorateAvatar(img);
        else img.addEventListener('load', () => window.__sheet.decorateAvatar(img), { once: true });
      }
    });
    await new Promise((r) => setTimeout(r, 700));
    const el = await page.$('#__sheet');
    await el.screenshot({ path: path.join(outDir, `header-sheet-${tag}-${theme}.png`) });
    console.log('wrote', `header-sheet-${tag}-${theme}.png`);
  }
} finally {
  await finish();
}
