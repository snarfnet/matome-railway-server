# Matome Railway Server

まとめサイトURLを登録すると、サーバー側で定期的に記事リンクを取得するRailway向けテンプレートです。

## いちばん簡単な設置

Railwayテンプレート公開後、このボタンをREADMEやPDFに貼ります。

```md
[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/new/template/YOUR_TEMPLATE_ID?utm_medium=integration&utm_source=button&utm_campaign=matome)
```

購入者の手順はこれだけです。

1. Deploy on Railway ボタンを押す
2. Railwayにログイン
3. Deployを押す
4. 発行されたURLを開く
5. サイト登録からまとめサイトURLを入れる

## Railwayテンプレート公開前の手順

1. このフォルダをGitHubリポジトリにpushします。
2. Railwayで New Project -> Deploy from GitHub repo を選びます。
3. デプロイ後、テンプレートとして公開します。
4. 発行されたテンプレートIDを、上のDeployボタンURLの `YOUR_TEMPLATE_ID` に入れます。

## 環境変数

| 変数 | 例 | 説明 |
| --- | --- | --- |
| `AUTO_FETCH_MINUTES` | `15` | 自動取得の間隔 |
| `DATA_DIR` | `/data` | データ保存先。Railway Volumeを使う時に指定 |

## データ保存

データはJSONファイルに保存します。
Railwayで長く運用する場合は、Volumeを追加して `/data` にマウントし、`DATA_DIR=/data` を設定してください。

## ローカル起動

```bash
npm install
npm start
```

ブラウザで `http://localhost:3000` を開きます。

## 注意

このテンプレートはリンク集を作るためのものです。
他サイト本文の丸ごと転載、画像の無断保存、出典を消す運用は避けてください。
