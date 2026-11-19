/* 用 Chrome DevTools Protocol 真实验证：
   1) Service Worker 激活并缓存全部资源
   2) 断网后应用仍能完整渲染（离线可用）
   用法：先 node serve.js，再 node tools/check_sw.js */
'use strict';
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const APP = 'http://127.0.0.1:8765/';
const PORT = 9335;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const profile = path.join(os.tmpdir(), 'mc-cdp-' + Date.now());
  const child = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check',
    '--window-size=390,844', APP
  ], { stdio: 'ignore' });

  try {
    for (let i = 0; i < 80; i++) {
      try { await fetch('http://127.0.0.1:' + PORT + '/json/version'); break; } catch (e) { await sleep(250); }
    }
    let target = null;
    for (let i = 0; i < 40; i++) {
      const list = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json();
      target = list.find((t) => t.type === 'page' && t.url.indexOf('127.0.0.1:8765') >= 0);
      if (target && target.webSocketDebuggerUrl) break;
      await sleep(250);
    }
    if (!target) throw new Error('未找到页面 target');

    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0;
    const pending = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    };
    const send = (method, params) => new Promise((resolve) => {
      const mid = ++id; pending.set(mid, resolve);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const evalJS = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      return r.result.result.value;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await sleep(5000); // 等 SW 安装完成

    const swInfo = await evalJS(`(async () => {
      const regs = await navigator.serviceWorker.getRegistrations();
      const names = await caches.keys();
      const name = names.filter(n => n.indexOf('matrix-calc') === 0).pop() || null;
      let keys = [];
      if (name) { const c = await caches.open(name); keys = (await c.keys()).map(r => new URL(r.url).pathname).sort(); }
      return JSON.stringify({
        active: regs.some(r => !!r.active),
        controller: !!navigator.serviceWorker.controller,
        cache: name, count: keys.length, keys
      });
    })()`);

    await send('Network.enable');
    await send('Network.emulateNetworkConditions', {
      offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0, connectionType: 'none'
    });
    await send('Page.reload', { ignoreCache: false });
    await sleep(3500);

    const offline = await evalJS(`JSON.stringify({
      keys: document.querySelectorAll('.key').length,
      chips: document.querySelectorAll('.chips button').length,
      hasApp: !!window.__app,
      calcArea: !!document.getElementById('calc'),
      online: navigator.onLine
    })`);

    console.log('SW   :', swInfo);
    console.log('离线 :', offline);
    ws.close();
  } finally {
    child.kill();
    await sleep(400);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
  }
}

main().catch((e) => { console.error('ERR', e.message); process.exit(1); });
