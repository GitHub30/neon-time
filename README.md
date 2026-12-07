# NEON TIME

**NEON TIME** は、日本のクラウド勤怠管理ワークフロー（KING OF TIME 風）を高速・モダン・多言語対応の **フルスクリーン PWA** として構築した勤怠管理 Web アプリケーションです。

- **Live Demo (GitHub Pages):** https://github30.github.io/neon-time/
- **LLM / AI Index:** [llms.txt](https://github30.github.io/neon-time/llms.txt) · [llms-full.txt](https://github30.github.io/neon-time/llms-full.txt)

## 主な機能

- **Myレコーダー（ワンタップ打刻）**: 出勤・退勤・休憩開始・休憩終了、勤務場所（オフィス / テレワーク / 直行・直帰 / 出張）、GPS 位置情報ジオフェンシング、メモ・工数タグ、ICカード/QR 模擬打刻、Web Audio 打刻音
- **月次タイムカード**: 日別・月次の自動集計（所定内・法定外残業 +25%・深夜 22:00–05:00 +25%・法定休日 +35%）、日跨ぎ夜勤シフト対応、日本の祝日（2025–2027）、勤怠確認、月次締めロック、UTF-8 BOM 付 CSV 出力（OWASP 数式インジェクション対策済）、印刷 / PDF スタイルシート
- **シフト・スケジュール管理**: カスタム勤務パターン（通常 / 早番 / 遅番 / フレックス・コアタイム / 夜勤 / 公休 / 法定休日）、月間カレンダー割り当て、平日一括適用、チーム週間シフト表、予実比較・概算人件費
- **申請・承認ワークフロー**: 打刻修正・残業・休暇・シフト変更・直行直帰の申請、承認・差戻し・取下げ（承認するとタイムカードと休暇残高へ自動反映）
- **休暇管理**: 有給休暇（全休・午前/午後半休・時間休）、**年5日有給取得義務ゲージ（労基法第39条）**、代休・振休・特別休暇
- **分析・36協定アラート**: 純粋なインライン SVG チャート（日別労働内訳・6ヶ月残業トレンドと 35h/45h ライン・勤務スタイル比率）、法定休憩不足（6h超45分・8h超60分）を含む6項目診断
- **Google One Tap ログイン**: FedCM 対応 Google Identity Services によるサインイン + 従業員/管理者デモアカウント切替
- **5言語対応（SVG 国旗アイコン付きドロップダウン）**: 日本語 (`ja`) / English (`en`) / 中文（简体） (`zh`) / 한국어 (`ko`) / Tiếng Việt (`vi`)
- **ライトモード / ダークモード**: ゼロ FOUC ブートストラップ・WCAG AA/AAA コントラスト設計
- **フルスクリーン PWA & オフライン動作**: `manifest.webmanifest` (`display: "fullscreen"`, maskable アイコン, ショートカット) + Service Worker
- **OGP / SEO / AIO / AEO / GEO / LLMO**: Schema.org JSON-LD `@graph` (`WebSite`, `WebApplication`, `Organization`, `HowTo`, `FAQPage`, `BreadcrumbList`), `hreflang`, `robots.txt`, `sitemap.xml`, `llms.txt`, `llms-full.txt`, 1200×630 OGP 画像

## 開発・テスト・ビルド

外部ランタイム依存ゼロ（Node.js 20+ 標準機能のみ）で動作します。

```bash
# ユニットテスト実行
npm test

# プロダクションビルド (dist/ へ出力)
npm run build

# ローカルプレビュー
npm run preview
```

## Google One Tap 設定メモ

Google One Tap を有効にするには、Google Cloud Console の OAuth 2.0 クライアント ID 設定で **承認済み JavaScript 生成元** にデプロイ先オリジン（例: `https://github30.github.io`）を登録してください。

> **プライバシー / アーキテクチャ注記:** NEON TIME は GitHub Pages 上で動作する静的・ローカルファースト PWA です。勤怠データはブラウザの `localStorage` にユーザー別で保存され、外部サーバーへ送信されません。本番サーバー環境ではバックエンドでの Google ID トークン署名検証を推奨します。

## 商標について

KING OF TIME® は株式会社ヒューマンテクノロジーズの登録商標です。NEON TIME は独立して開発されたモダン勤怠管理 PWA です。
