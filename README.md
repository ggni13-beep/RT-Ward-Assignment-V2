# RT Ward Assignment V2

獨立 V2 專案。舊版 Repository 與 Firebase Project 不會被修改。

## 狀態
- 已匯入 V2 開發分支的 Firebase 前端程式碼。
- `index.html` 的 Firebase 設定已清空為 V2 placeholders，避免連接舊 Firebase。
- Firestore Rules 目前只是草案，尚未通過完整 schema/security review，不可發布。
- GitHub Pages 尚未啟用。

## 啟用前必做
1. 建立獨立 Firebase Project（Spark）。
2. 啟用 Google Authentication，並將 GitHub Pages 網域加入 Authorized domains。
3. 建立 Web App，將新 Project 的 Firebase config 填入 `index.html`。
4. 逐項核對前端實際讀寫欄位與 `firestore.rules.v2.draft`，修正後再部署 Rules。
5. 在新 Firebase 中初始化 areas/floors 等資料。
6. 設定 GitHub Pages 並驗收公開讀取、管理者登入及所有寫入權限。

**重要：** 不要把舊 Firebase 的設定值貼回本專案，也不要在 Rules 未審核前開放正式資料寫入。
