# V2 初始資料相容性檢查紀錄

檢查日期：2027-01-01
Repository：ggni13-beep/RT-Ward-Assignment-V2
Branch：main

## 檢查範圍

本次檢查 index.html 的 initial() 模擬資料、firebase-adapter.js 的讀取映射，以及 firestore.rules.v2.draft 的欄位限制。沒有連線或讀取 Firebase 正式 Firestore，也沒有建立、更新或刪除任何 Firestore 文件。

## W1-W4 初始模擬資料

| Document ID | area_code | area_name | active | sort_order 建議值 | staff_codes | legacy floors |
|---|---|---|---|---:|---|---|
| w1 | W1 | W1 | true | 1 | ["K"] | ["14F"] |
| w2 | W2 | W2 | true | 2 | ["V"] | ["7F","8F","9F"] |
| w3 | W3 | W3 | true | 3 | ["K"] | ["5F","6F","11F","13F"] |
| w4 | W4 | W4 | true | 4 | ["K"] | ["西址","12F","15F"] |

現有 HTML 的 lead 欄位目前均為空字串；顯示負責人時會 fallback 至 staff[0]。已決定將負責人代碼正式保存為 lead_code，並將 color 納入 Areas schema，格式為 #RRGGBB。

## 相容性結論

1. 現有 W1-W4 是 index.html 的本機模擬資料，並非已確認存在於 Firestore 的文件。
2. 文件 ID 可直接保留為 w1、w2、w3、w4，不需轉換。
3. code / name / staff 可映射至 area_code / area_name / staff_codes。
4. 原 floors 陣列只能作為遷移相容欄位；正式樓層資料應另建 /floors 文件，文件欄位為 area_id、floor_label、active、sort_order、updated_by 等。
5. lead_code 與 color 已納入 V2 Rules 草稿的 Areas 欄位白名單及驗證；lead_code 為字串（最多 40 字元），color 為 #RRGGBB。
6. 目前 rounds 與 supports 均為空陣列，沒有初始查房或支援紀錄可遷移。
7. Rules 要求新增／更新資料帶有 updated_by == request.auth.uid。建立資料時需由登入後的程式寫入該欄位。

## Rules / Adapter 對照注意事項

- areas、floors、roundSchedules 公開查詢需帶 active == true；管理者可以讀取停用資料。
- supportRequests 是完整內部紀錄，僅管理者讀取。公開頁面應讀取經去識別化的 publicSupportStatus。
- roundSchedules.end_date 目前是必填欄位但允許 null；寫入端必須明確寫入 end_date: null，不能省略。
- supportRequests.requested_by 在建立時必須等於建立者 UID；更新時保留原始建立者，不應要求更新者 UID 與原始建立者相同。

## 尚未驗證

- 2027-01-01 最新 Rules 草稿提交 0b28a5f 的 GitHub Actions Firestore Emulator 測試已通過。
- 尚未讀取 Firestore 正式資料，因此不能確認線上是否已有文件或其欄位格式。
- 尚未發布 Rules；本檔案只記錄程式碼靜態檢查結果。
- Firebase Adapter 已新增受管理者驗證的 batch 寫入介面，並與 auditLogs 同批提交；尚未連接 index.html，也未對正式 Firestore 執行寫入。