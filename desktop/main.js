const { app, BrowserWindow, protocol, Menu, shell } = require('electron'), fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto'), { KEY } = require('./key.js');
protocol.registerSchemesAsPrivileged([{ scheme: 'game', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
function open() {
  const b = fs.readFileSync(path.join(__dirname, 'game.dat')), d = crypto.createDecipheriv('aes-256-cbc', KEY, b.subarray(0, 16)), raw = zlib.gunzipSync(Buffer.concat([d.update(b.subarray(16)), d.final()])), m = {};
  for (let i = 0; i < raw.length;) { const n = raw.readUInt32BE(i), l = raw.readUInt32BE(i + 4), name = raw.toString('utf8', i + 8, i + 8 + n); m[name] = raw.subarray(i + 8 + n, i + 8 + n + l); i += 8 + n + l; }
  return m;
}
let win = null;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    const files = open(), types = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8' };
    protocol.handle('game', q => { const f = decodeURIComponent(new URL(q.url).pathname).slice(1) || 'index.html', d = Object.hasOwn(files, f) && files[f]; return d ? new Response(d, { headers: { 'content-type': types[f.split('.').pop()] } }) : new Response('', { status: 404 }); });
    if (process.platform === 'darwin') Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { label: 'View', submenu: [{ role: 'togglefullscreen' }] }, { role: 'windowMenu' }])); else Menu.setApplicationMenu(null);
    win = new BrowserWindow({ width: 1360, height: 820, minWidth: 420, minHeight: 600, backgroundColor: '#070912', title: 'Battle Chess', show: false, icon: path.join(__dirname, 'icon.png'), webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: !app.isPackaged } });
    win.once('ready-to-show', () => { win.maximize(); win.show(); });
    win.on('closed', () => { win = null; });
    win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e, u) => { if (!u.startsWith('game://')) e.preventDefault(); });
    win.webContents.on('before-input-event', (e, k) => { if (k.type === 'keyDown' && k.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } });
    // `--check` starts the game, plays one move and reports. The release only goes out if this passes on every system
    if (process.argv.includes('--check')) win.webContents.once('did-finish-load', async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms)), js = s => win.webContents.executeJavaScript(s); let r = 'fail';
      try { await wait(3000); await js("mode='ai';newGame();executeMove(legalMoves(state,'w').find(m=>m.from===12&&m.to===28),legalMoves(state,'w'))"); for (let i = 0; i < 240 && await js('notations.length') < 2; i++) await wait(500); const n = await js('notations.join(" ")'), bad = await js("document.getElementById('errBox').textContent"), pcs = await js('Object.keys(pieceMeshes).length'); if (n.split(' ').length === 2 && !bad && pcs === 32) r = 'ok ' + n; else r = 'fail ' + [n, bad, pcs]; } catch (e) { r = 'fail ' + e; }
      // GitHub's Intel Macs cannot draw 3D at all. There the most that can be checked is that the app opened and its files loaded
      if (process.platform === 'darwin' && !r.startsWith('ok')) try { if (await js("!document.createElement('canvas').getContext('webgl2')&&typeof THREE==='object'&&!!document.getElementById('errBox')")) r = 'no 3D here, but the app opened and its files loaded'; } catch (e) { r += ' / ' + e; }
      const out = process.argv.find(a => a.startsWith('--out=')); if (out) fs.writeFileSync(out.slice(6), r); console.log('CHECK', r); app.exit(/^(ok|no 3D)/.test(r) ? 0 : 1);
    });
    win.loadURL('game://battle-chess/index.html');
  });
  app.on('window-all-closed', () => app.quit());
}
