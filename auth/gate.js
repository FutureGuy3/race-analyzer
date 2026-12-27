// アプリの入口。許可されたアカウントと確かめられるまで、<body style="display:none"> のままにしておく。
// 使い方は docs/auth.md。アプリ本体のコードには依存しない。
import { AUTH_GROUP } from './config.js';
import { initCloud, startLogin, takeLoginReturn, finishLogin, checkAccess, logout } from './cloud.js';

window.__authGateStarted = true; // boot.js の見張りを止める

const VERIFIED_KEY = `${AUTH_GROUP}.auth.verified`; // { uid, admin }。オフラインでも開けるように、確認の結果を覚える

const readVerified = () => { try { return JSON.parse(localStorage.getItem(VERIFIED_KEY)); } catch { return null; } };
const saveVerified = (v) => localStorage.setItem(VERIFIED_KEY, JSON.stringify(v));
const clearVerified = () => localStorage.removeItem(VERIFIED_KEY);

let options = { appName: '', require: 'admin', accountSlot: null, serviceWorker: null };
let panel = null;

const permitted = (access) => !!access && (options.require === 'admin' ? access.admin === true : true);

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/** 入口の画面を出す(アプリは隠す)。buttons: [文字, 押したときの処理] */
function show(title, text, buttons = [], error = '') {
  document.body.style.display = 'none';
  panel?.remove();
  panel = el('div', { id: 'authGate' }, el('div', { className: 'authCard' },
    el('div', { className: 'authBrand', textContent: options.appName }),
    el('h1', { textContent: title }),
    el('p', { textContent: text }),
    ...(error ? [el('p', { className: 'authError', textContent: error })] : []),
    ...buttons.map(([label, onclick], i) => el('button', { type: 'button', textContent: label, onclick, className: i ? 'authSub' : '' }))));
  document.documentElement.append(panel); // body は隠しているので、その外に置く
}

function unlock() {
  panel?.remove();
  panel = null;
  document.body.style.removeProperty('display');
  const slot = options.accountSlot && document.querySelector(options.accountSlot);
  if (slot && !document.getElementById('authLogout')) {
    slot.append(el('button', { id: 'authLogout', type: 'button', textContent: 'ログアウト', onclick: () => {
      if (confirm('ログアウトしますか?次に使うときは、電波のある場所でログインが必要です。')) signOutAndShowLogin();
    } }));
  }
}

async function signOutAndShowLogin() {
  clearVerified();
  try { await logout(); } catch (e) { console.warn(e); }
  showLogin();
}

function errorText(e) {
  const code = e?.code || e?.message || String(e);
  if (code === 'google/access_denied') return '';
  if (code === 'google/state-mismatch') return 'ログインを終えられませんでした。もう一度ログインしてください。';
  if (code === 'auth/network-request-failed') return '電波がないため、ログインできませんでした。';
  return `ログインできませんでした(${code})。`;
}

function showLogin(error = '') {
  show('ログイン', '許可された Google アカウントで使えます。', [['Google でログイン', () => {
    if (!navigator.onLine) { showLogin('ログインには電波が必要です。'); return; }
    startLogin();
  }]], error);
}

function showBlocked(user) {
  show('利用が許可されていません', `${user.email || 'このアカウント'} では、このアプリを使えません。`, [
    ['ログアウト', signOutAndShowLogin],
    ['もう一度確かめる', () => verify(user)],
  ]);
}

/** 許可の一覧を確かめて、開くか、理由の画面を出す */
async function verify(user) {
  show('確認しています', '利用の許可を確かめています…');
  let access;
  try { access = await checkAccess(user); } catch (e) {
    show('確認できませんでした', '初めて使うときは、許可の確認に電波が必要です。', [
      ['もう一度確かめる', () => verify(user)],
      ['ログアウト', signOutAndShowLogin],
    ], e?.code || e?.message || '');
    return;
  }
  if (!permitted(access)) { clearVerified(); showBlocked(user); return; }
  saveVerified({ uid: user.uid, admin: access.admin });
  unlock();
}

/** 前に確かめてあるときは、先に開いてから裏で確かめ直す。通信の失敗では閉じない */
async function reverify(verified) {
  const user = await initCloud();
  if (!user || user.uid !== verified.uid) { clearVerified(); if (user) verify(user); else showLogin(); return; }
  let access;
  try { access = await checkAccess(user); } catch { return; }
  if (!readVerified()) return; // 確かめている間にログアウトした
  if (permitted(access)) { saveVerified({ uid: user.uid, admin: access.admin }); return; }
  clearVerified();
  showBlocked(user);
}

/**
 * 入口を始める。
 *   appName       … 入口の画面に出すアプリ名
 *   require       … 'admin'(admin: true の人だけ。既定)か 'allowed'(許可の一覧にある人すべて)
 *   accountSlot   … ログアウトのボタンを足す場所(CSS セレクター。省略可)
 *   serviceWorker … オフライン用の Service Worker の場所(省略可)
 */
export async function startGate(opts) {
  options = { ...options, ...opts };
  if (options.serviceWorker && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register(options.serviceWorker, { updateViaCache: 'none' }).catch(console.warn);
  }
  try {
    const returned = takeLoginReturn();
    if (returned) {
      show('ログインしています', 'しばらくお待ちください…');
      let user;
      try { user = await finishLogin(returned); } catch (e) { console.warn(e); showLogin(errorText(e)); return; }
      await verify(user);
      return;
    }
    const verified = readVerified();
    if (verified?.uid && permitted(verified)) {
      unlock();
      reverify(verified).catch(console.warn);
      return;
    }
    show('確認しています', 'ログインの状態を確かめています…');
    const user = await initCloud();
    if (user) await verify(user); else showLogin();
  } catch (e) {
    console.error(e);
    show('開けませんでした', '電波のある場所で、もう一度開いてください。', [['もう一度開く', () => location.reload()]], e?.code || e?.message || '');
  }
}
