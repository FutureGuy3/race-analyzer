// Google ログインと、許可の一覧(allowlist/{メールアドレス})の確認。画面は gate.js が受け持つ。
import {
  initializeApp, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence,
  GoogleAuthProvider, signInWithCredential, onAuthStateChanged, signOut, initializeFirestore, doc, getDoc,
} from '../vendor/firebase.mjs';
import { FIREBASE_CONFIG, GOOGLE_WEB_CLIENT_ID, AUTH_GROUP } from './config.js';

/** アプリの入口の URL。Google に「承認済みのリダイレクト URI」として登録する値 */
export const appBaseUrl = () => new URL('./', location.href.split(/[?#]/)[0]).href;

const pendingKey = () => `${AUTH_GROUP}.auth.pending:${new URL(appBaseUrl()).pathname}`;
const failure = (code) => Object.assign(new Error(code), { code });

let auth = null;
let db = null;
let ready = null;

/** ログイン状態を復元する。ログイン中の利用者か null を返す */
export function initCloud() {
  if (!ready) {
    const app = initializeApp(FIREBASE_CONFIG, AUTH_GROUP);
    auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
    db = initializeFirestore(app, {});
    ready = new Promise((resolve) => { const off = onAuthStateChanged(auth, () => { off(); resolve(); }); });
  }
  return ready.then(() => auth.currentUser);
}

/**
 * 画面ごと Google に移ってログインする。
 * ポップアップは iPad のホーム画面のアプリで結果が届かないことがあるので、どの環境でもこの方式にそろえる。
 */
export function startLogin() {
  const random = () => crypto.randomUUID().replace(/-/g, '');
  const pending = { state: random(), nonce: random() };
  // ホーム画面のアプリでは sessionStorage が残らないことがあるので localStorage に置く
  localStorage.setItem(pendingKey(), JSON.stringify(pending));
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: GOOGLE_WEB_CLIENT_ID, redirect_uri: appBaseUrl(), response_type: 'id_token',
    scope: 'openid email profile', prompt: 'select_account', ...pending,
  })}`);
}

function jwtPayload(token) {
  const b = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b + '='.repeat((4 - (b.length % 4)) % 4));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
}

/** Google から戻ってきた直後なら、その結果を取り出す(URL からは消す)。違えば null */
export function takeLoginReturn() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (!p.has('id_token') && !(p.has('error') && p.has('state'))) return null;
  history.replaceState(null, '', appBaseUrl());
  return p;
}

/** Google から受け取った結果でログインを終える */
export async function finishLogin(p) {
  let pending = null;
  try { pending = JSON.parse(localStorage.getItem(pendingKey())); } catch { /* 下の照合で失敗にする */ }
  localStorage.removeItem(pendingKey());
  if (!pending || p.get('state') !== pending.state) throw failure('google/state-mismatch');
  if (p.get('error')) throw failure(`google/${p.get('error')}`);
  const token = p.get('id_token');
  if (jwtPayload(token).nonce !== pending.nonce) throw failure('google/state-mismatch');
  await initCloud();
  await signInWithCredential(auth, GoogleAuthProvider.credential(token));
  return auth.currentUser;
}

/** 許可の一覧を確かめる → { allowed, admin }。確かめられなければ例外 */
export async function checkAccess(user, timeoutMs = 15000) {
  const email = (user.email || '').toLowerCase();
  if (!email) return { allowed: false, admin: false };
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(failure('timeout')), timeoutMs); });
  try {
    const snap = await Promise.race([getDoc(doc(db, 'allowlist', email)), timeout]);
    return { allowed: snap.exists(), admin: snap.exists() && snap.data().admin === true };
  } finally { clearTimeout(timer); }
}

export async function logout() {
  await initCloud();
  await signOut(auth);
}
