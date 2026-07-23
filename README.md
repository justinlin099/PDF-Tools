# Just PDF 小工具

一個可部署到 GitHub Pages 的純靜態 PDF 工具站。所有檔案都在使用者的瀏覽器內處理，不會上傳到伺服器。

## 功能

- PDF 轉 JPG / PNG
- JPG / PNG 轉 PDF
- 壓縮 PDF（頁面重新取樣）
- 合併 PDF
- 分割 PDF
- 繁體中文與英文 i18n 路由
- 每個工具都有獨立 SEO 標題、說明、教學、FAQ 與 hreflang

## 本機開發

需要 Node.js 22.13 以上版本。

```bash
npm ci
npm run dev
```

瀏覽 `http://127.0.0.1:3001`。主 PDF 專案固定使用 3001，避免與其他本機網站的 3000 埠衝突。

## 靜態建置

```bash
npm run build
```

成品位於 `out` 目錄。

## 部署到 GitHub Pages

推送到 `main` 分支後，GitHub Actions 會自動建置及部署。請在儲存庫的 **Settings → Pages → Build and deployment** 將 Source 設為 **GitHub Actions**。

部署流程會自動判斷儲存庫名稱並設定 GitHub Pages 的子路徑，因此一般專案頁與 `username.github.io` 主站都能使用。

## 隱私與技術說明

PDF 讀取與顯示使用 PDF.js；PDF 建立、合併與分割使用 pdf-lib；多檔下載使用 JSZip。壓縮工具會將每一頁重新繪製成 JPEG，再建立新的 PDF，能有效縮小掃描檔，但不會保留文字選取、表單、連結或數位簽章。

## Google 廣告設定

一般橫幅使用 Google AdSense；PDF 轉 JPG／PNG 的高解析選項使用 Google Ad Manager Rewarded Ads。使用者主動同意觀看且 Google 回傳 `rewardedSlotGranted` 後，才會於本次頁面期間解鎖高解析。

1. 本機開發時，將 `.env.example` 複製為 `.env.local`。
2. 填入 `NEXT_PUBLIC_ADSENSE_CLIENT=ca-pub-你的發布商編號`。
3. 在 Google Ad Manager 建立 Rewarded ad unit，將完整路徑填入 `NEXT_PUBLIC_GAM_REWARDED_AD_UNIT=/網路編號/廣告單元名稱`。
4. 在 AdSense **Privacy & messaging** 發布適用地區的同意訊息；若會服務歐洲經濟區、英國或瑞士使用者，請啟用 Google 認證、支援 IAB TCF 的 CMP。
5. GitHub Pages 部署時，在儲存庫 Actions Variables 新增 `ADSENSE_CLIENT`、`GAM_REWARDED_AD_UNIT` 與 `ADSENSE_CONSENT_READY=true`。同意設定完成前，網站不會載入 Google 廣告程式。

若未設定正式 Rewarded ad unit，高解析在開發期間會暫時直接開放並顯示說明；設定完成後，沒有廣告庫存、使用者取消或提早關閉時都不會解鎖。

### 上線前合規檢查

- 確認頁尾的隱私權政策、廣告與 Cookie 聲明、使用條款內容與實際設定一致。
- 在 AdSense 後台確認歐洲法規訊息、適用地區與「隱私權與 Cookie 設定」撤回同意連結已發布。
- 取得正式 Publisher ID 後，依 AdSense 提供的內容在網站根網域放置 `ads.txt`。GitHub Pages 專案站的 `/PDF-Tools/ads.txt` 不等於根網域 `/ads.txt`；若沒有自訂網域，需由 `JustinLin099.github.io` 主站儲存庫提供。
