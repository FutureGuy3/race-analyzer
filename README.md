# RACE ANALYZER

固定カメラで撮った競泳のレース動画から、通過時刻・区間泳速・ターン・テンポを計測するWebアプリです。ビルド不要で動作します。許可された Google アカウントでのログインが必要です。

## ファイル構成

- `index.html` … アプリ本体
- `auth/` … ログイン(DIVE ANALYZER と共通。[docs/auth.md](docs/auth.md))
- `vendor/firebase.mjs` … Firebase SDK(Apache License 2.0)
- `sw.js` … オフライン用
- `manifest.json`・アイコン … ホーム画面追加(PWA)用
- `tests/` … ログインのテスト

公開の手順は [docs/auth.md](docs/auth.md) にあります。

## 注意

- 動画の解析はすべてブラウザの中で行い、サーバーには送信しません
