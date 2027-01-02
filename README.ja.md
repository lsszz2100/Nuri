# Nuri

[English](README.md) · [한국어](README.ko.md) · [中文](README.zh.md) · **日本語**

Nuri は、自然言語の指示でパソコンの作業を自動化するデスクトップアプリです。

- ブラウザーやデスクトップアプリを操作し、作業の予約実行もできます。
- 作業履歴の検索やステータスでの絞り込みができ、今週の活動概要も確認できます。
- 作業履歴を JSON ファイルにバックアップし、復元できます。
- Windows 10 / 11 専用です。
- Electron と TypeScript で開発しています。
- 契約中の AI CLI のサブスクリプションを利用できます。
- PC 上で動作し、ローカルサービスは `127.0.0.1` でのみ待ち受けます。
- MIT ライセンスで公開しています。

クローン直後にリポジトリのルートで `npm ci` → `npm run setup:desktop` → `npx tsc -b` → `npm test` の順に実行します。CI ワークフローは `.github/workflows/ci.yml` にあります。
