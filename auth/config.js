// ログインの設定。Velocity Quest と同じ Firebase プロジェクトを使う。
// どれも秘密の値ではない(公開してよい)。許可の一覧は Firestore のルールで守られている。
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDIJ9sYD7-3yv_oBUn4Y-_Q76PpcrVOlL4',
  authDomain: 'velocity-quest.firebaseapp.com',
  projectId: 'velocity-quest',
  storageBucket: 'velocity-quest.firebasestorage.app',
  messagingSenderId: '501498308507',
  appId: '1:501498308507:web:66410090c6ac2cc3e5e33e',
};
export const GOOGLE_WEB_CLIENT_ID = '501498308507-gvhcmb2qs0c0c1fp4vlv6cjhu3k0tnsj.apps.googleusercontent.com';

// ログイン状態を保存するときの名前。
// Velocity Quest は同じサイト(github.io)の既定の名前を使うので、別の名前にして互いのログアウトが及ばないようにする。
// DA・RA・DE・RE で同じ値にすると、同じブラウザの中では1回のログインで済む(ログアウトも共通になる)。
export const AUTH_GROUP = 'dive-tools';
