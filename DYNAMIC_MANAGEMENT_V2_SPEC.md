# RT 病房區域配置平台 V2 — 功能規格與資料遷移方案

## 目標
將前端固定 W1–W4 改為由 Firestore 動態載入的區域清單，並新增樓層／病房分區管理、查房排程提醒及跨區支援（cover）管理。現有正式版資料及 Rules 不直接變更。

## 開發安全界線
- 本版只在 `development/dynamic-management-v2` 開發。
- 不修改 Firebase 線上資料，不發布 Firestore Rules，不直接改正式版 main。
- 保留既有 `areas/W1` 至 `areas/W4` 文件及 staff_codes。
- 新版資料模型和 Rules 草案先完成，再進行瀏覽器測試及資料遷移。
- 所有新增／更新寫入都需管理者白名單驗證，並以 Firestore batch 同步寫 auditLogs。
- Adapter 提供 saveArea、saveFloor、saveRoundSchedule、saveSupportRequest、savePublicSupportStatus；每次資料異動與 auditLogs 同批提交。
- Adapter 寫入介面完成不代表正式 Firestore 已連線或 Rules 已發布；正式使用前仍須完成 Firebase 連結及授權測試。

## 1. 動態區域管理
Firestore `areas/{areaId}`：
- `area_code`: 顯示代碼，例如 W1、W5（可修改）
- `area_name`: 區域名稱
- `active`: boolean
- `sort_order`: number
- `staff_codes`: string[]
- `lead_code`: string（區域負責人代碼，與主要人員清單分開）
- `color`: string（區域顯示色，格式 #RRGGBB）
- `floors_migrated`: boolean（該區域舊 floors array 是否已完成遷移；只有逐筆確認所有樓層均已建立對應 `/floors` 文件後才能設為 true）
- `created_at`, `updated_at`: timestamp
- `updated_by`: Firebase Auth UID

規則：
- 文件 ID 是穩定識別碼，不因顯示代碼修改而更名。
- 可新增、編輯、停用、重新啟用、調整排序。
- 停用採封存，不實體刪除；歷史排班與稽核資料保留。
- 舊 W1–W4 文件缺少新欄位時，前端相容顯示；不能要求先重建文件。

## 2. 樓層／病房分區
Firestore `floors/{floorId}`：
- `area_id`: 對應 areas 文件 ID
- `floor_label`: 例如 14F、15F(AB)、15F(C)、西址
- `active`: boolean
- `sort_order`: number
- `created_at`, `updated_at`, `updated_by`

可新增、編輯、排序、移動至其他區域、停用。樓層異動不得寫入或覆蓋 areas.staff_codes。舊資料的 floors array 先作相容顯示，經管理者確認後才逐筆遷移到 floors collection。每個區域獨立以 `floors_migrated` 控制相容讀取：false 或欄位缺漏時繼續讀取舊 array；true 時完全停止讀取該區域舊 array。設為 true 前，必須確認該區域所有樓層（包含停用樓層）均已在 `/floors` 建立對應文件並核對狀態；舊 array 不因此刪除。Adapter 提供管理者限定的唯讀 `checkAreaFloorMigration(areaId)` 預檢，檢查舊樓層是否缺少正式文件及正式文件是否重複；舊 array 沒有樓層啟用狀態，因此不以 area.active 推定 floor.active。Collection 額外樓層僅列為資訊供管理者核對，不單獨阻止預檢通過。預檢不寫入資料、不自動遷移，也不會自行設定 `floors_migrated`。另提供獨立管理頁 `floor-migration-preflight.html`，僅供管理者登入後執行唯讀預檢，不修改既有首頁。

## 3. 查房排程及當日提醒
Firestore `roundSchedules/{scheduleId}`：
- `area_id`, `weekday`（1=週一至7=週日）
- `recurrence`（weekly / biweekly / monthly / custom）
- `interval`, `start_date`, `end_date`
- `physician`, `planned_time`（HH:mm）
- `active`, `created_at`, `updated_at`, `updated_by`

Firestore `roundExceptions/{exceptionId}`：
- `schedule_id`, `area_id`, `date`（YYYY-MM-DD）
- `action`（override / cancel / extra）
- `physician`, `planned_time`, `note`
- `created_at`, `updated_at`, `updated_by`

初始週期（需管理者可編輯）：
| 區域 | 星期 | 醫師 | 預計時間 |
|---|---|---|---|
| W1 | 星期二 | 郭主任 | 13:30 |
| W2 | 星期三 | 廖醫師 | 14:00 |
| W3 | 星期五 | 廖醫師 | 10:00 |
| W4 | 星期五 | 廖醫師 | 11:00 |

提醒呈現：
- 只在當日有有效查房的區域卡片顯示醒目提示，例如「今日查房｜星期五｜廖醫師｜預計時間 10:00」。
- 以 Asia/Taipei 日期計算星期與日期，不依賴使用者裝置時區。
- 支援固定週期、單次改期、取消、額外加開、醫師更換及單日時間調整；例外不改變後續固定週期。
- 本規格的「提醒」是網頁內當日醒目提示，不要求瀏覽器推播通知。

## 4. 跨區支援／Cover
新增每區支援配置及支援需求：
- 每區可設定主要負責人員代碼（既有 staff_codes）。
- 每區另設 `support_staff_codes`，表示已安排支援的人員代碼；不可與主要人員清單混淆。
- 管理者可對區域標記「需要支援」，填寫原因／備註（例如病人量增加、工作量高峰），並設定支援狀態：`requested`、`assigned`、`closed`。
- 支援需求獨立存於 `supportRequests/{requestId}`：`area_id`、`date`、`status`、`reason`、`requested_by`、`support_staff_codes`、`created_at`、`updated_at`、`updated_by`。
- 支援人員可跨區 cover；一筆支援需求需記錄來源支援區／支援人員代碼、目標區域、日期及狀態，避免只把代碼寫入目標區而失去原始派班脈絡。
- 公開頁可顯示「需要支援」或「支援中」及代碼；不顯示姓名、員工編號或病人資料。
- 不自動推斷「病人數太多」門檻；先由管理者人工啟動支援需求，日後若有明確人數規則再增加自動提示。

## 5. 稽核紀錄
`auditLogs/{logId}` 記錄 entity_type、entity_id、action、actor_uid、created_at、before、after。只允許管理者讀取；前端只可新增，不可更新或刪除。

## 6. Firestore Rules 草案要求
- `admins/{uid}` 維持前端不可讀寫。
- 公開讀取只允許必要的 active 區域、樓層、當日查房資訊及公開支援狀態。
- 所有寫入必須 `isAdmin()`。
- 每個 collection 的欄位型別、必要欄位、長度及允許欄位需驗證。
- auditLogs 只允許建立且 actor_uid 必須等於 request.auth.uid。
- 先在 GitHub 提供 Rules 草案；不可自動發布到 Firebase Console。

## 7. 驗收順序
1. 動態讀取區域、相容顯示舊 W1–W4。
2. 區域新增／編輯／停用／排序。
3. 樓層新增／編輯／移動／細分／排序。
4. 查房週期及例外管理、台灣日期當日提醒。
5. 支援需求建立、指派、完成及跨區顯示。
6. Firestore Rules 與 query 相容性檢查。
7. 使用備份資料測試，確認不會清空既有人員代碼。
8. 經確認後才安排 Firebase Rules 與資料遷移。
