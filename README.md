# RT Ward Assignment V2

獨立 V2 專案。與舊版 GitHub Repository 及舊 Firebase Project 分離。

## 目前狀態
- V2 前端 `index.html` 已連接獨立 Firebase Project：`rt-ward-assignment-v2`。
- Firebase Authentication 已啟用 Google 登入。
- Authorized domains 已加入 `ggni13-beep.github.io`。
- Firestore Standard（default）資料庫已建立，位置為 `asia-east1`。
- Firestore 目前維持預設拒絕讀寫規則；尚未部署 V2 Rules 草案。
- GitHub Pages 尚未啟用，尚無可用的 V2 網頁測試網址。

## 啟用前必做
1. 完成 `firestore.rules.v2.draft` 與前端 schema 的逐欄位核對，修正並測試 Rules。
2. 在新 Firebase Firestore 建立必要初始資料（areas 等）。
3. 在 GitHub Settings → Pages 設定部署來源，然後部署 `main`。
4. 驗收公開讀取、Google 管理者登入及各項管理寫入權限。

**安全界線：** 不要把舊 Firebase 設定值貼回本專案；Rules 未審核前不要開放資料讀寫；不要合併到舊 Repository。
