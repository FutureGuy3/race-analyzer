# ログイン(Google アカウント)

Velocity Quest と同じ Firebase プロジェクト(`velocity-quest`)を使い、許可の一覧(`allowlist`)で `admin: true` のアカウントだけが使える。Firestore のルールは変えていない。

## このログインで守れること・守れないこと

- 公開している URL を開いただけでは、許可された人以外は使えない。
- 公開リポジトリのコードは誰でも読めるので、コードを写してログインを外せば、自分の環境で動かせる。計算方法を隠す仕組みではない。
- 動画と解析の結果は端末の中だけにあり、サーバーには送らない。

## 公開の手順

順番どおりに行う。

1. **戻り先の登録** https://console.cloud.google.com/apis/credentials?project=velocity-quest を、Firebase と同じ Google アカウントで開く。
   - 「OAuth 2.0 クライアント ID」の「Web client (auto created by Google Service)」を開く。
   - 「承認済みのリダイレクト URI」に `https://futureguy3.github.io/race-analyzer/` を**追加**する(最後の `/` も要る。もとからある URI は消さない)。
   - 保存する。反映に数分かかることがある。
2. **公開にする** GitHub の Settings → General → 一番下の Danger Zone → Change visibility → Public。
3. **Pages** Settings → Pages → Source は `Deploy from a branch`、Branch は `main` と `/ (root)` → Save。数分で https://futureguy3.github.io/race-analyzer/ が開く。
4. **iPad で確かめる**
   - Safari で開いてログインする(DIVE ANALYZER でログイン済みなら、そのまま開く)。
   - 共有ボタン →「ホーム画面に追加」。追加したアプリでもログインする(Safari とは保存場所が別なので、それぞれ1回要る)。
   - それぞれ、もう一度開いてから、機内モードにして開けるか確かめる。

`redirect_uri_mismatch` と出たら、1. の URI が違うか、まだ反映されていない。

## 動き

- ログインは画面ごと Google に移る(ポップアップは iPad のホーム画面で結果が届かないことがあるため)。
- 一度確認できたら、次からはすぐ開き、電波があれば裏で確かめ直す。許可が外れていれば閉じる。通信できないだけなら閉じない。
- オフラインのまま使い続けている端末は、許可を外しても、次に電波のある所で開くまで使える。
- `sw.js` は電波があれば最新を取るので、`index.html` を差し替えたときに版の番号を上げる必要はない。

## ほかのアプリ(DE・RE)で使う

1. `auth/`・`vendor/`・`sw.js` を写す。`sw.js` の `FILES` をそのアプリのファイルに合わせる。
2. `<head>` に足す(`appName` と `accountSlot` は変える)。

   ```html
   <link rel="stylesheet" href="auth/gate.css">
   <script src="auth/boot.js"></script>
   <script type="module">
   import { startGate } from './auth/gate.js';
   startGate({ appName: 'アプリ名', require: 'admin', accountSlot: '#ログアウトを足す場所', serviceWorker: './sw.js' });
   </script>
   ```

3. `<body>` を `<body style="display:none">` にする。
4. そのアプリの URL を、上の 1. と同じ場所に登録する。

`require: 'allowed'` にすると、admin でなくても許可の一覧にある人は使える。`auth/config.js` の `AUTH_GROUP` を同じにしておくと、同じブラウザでは1回のログインで済む(ログアウトも共通)。

## index.html を差し替えるとき

外で作った html に差し替えると、上の 2. と 3. が消えてログインなしになる。必ず入れ直し、テストを通すこと。

テスト:`node tests/gate.test.cjs`(元の html を引数に渡すと、保存データが同じかも比べる)
