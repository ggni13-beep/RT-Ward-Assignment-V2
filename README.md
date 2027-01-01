# RT Ward Assignment V2

獨立 V2 專案。與舊版 GitHub Repository 及舊 Firebase Project 分離。

## 目前狀態（2027-01-01）

- Firebase Project：`rt-ward-assignment-v2`。
- Firestore 資料庫：`(default)`，位置 `asia-east1`。
- Firebase Authentication：Firebase Adapter 已設定 Google 登入及管理者白名單。
- Firebase Web SDK 設定已存在於 `firebase-adapter.js`。
- `index.html` 目前仍使用本機模擬資料；尚未載入或呼叫 Firebase Adapter，因此前端尚未真正連線 Firestore。
- Firestore Rules 草稿位於 `firestore.rules.v2.draft`，已通過 GitHub Actions Firestore Emulator 測試（13/13）；尚未發布至正式 Firebase。
- 尚未確認或建立正式 Firestore 初始資料。
- GitHub Pages 尚未啟用，尚無正式 V2 網頁測試網址。

## 安全界線

1. 不使用舊版 Firebase Project 的設定或資料。
2. 不在 Rules 尚未審核及發布前開放正式資料讀寫。
3. 不把本機模擬資料自動寫入正式 Firestore。
4. 不在未經確認前建立、更新或刪除正式 Firestore 文件。
5. 正式 Rules 發布、初始資料建立及管理者權限測試，分別確認後再執行。

## 後續連線順序

1. 完成 Rules 草稿與前端讀取需求的核對。
2. 經明確授權後發布 Rules，先建立必要的最小初始資料。
3. 將前端改為讀取 Firebase，保留現有 UI，並提供連線失敗提示。
4. 啟用 GitHub Pages，確認公開讀取及 Google 管理者登入。
5. Firebase 連線後再進行完整權限測試；在此之前不把 Emulator 測試視為正式權限驗收。
