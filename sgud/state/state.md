# 狀態(state)

> 現況:當前已開發功能之最新狀態.只記現況,不寫過程(過程見 `sgud/exp/experience.md`).藍圖見 `sgud/rule/rulebook.md`.
> 更新:2026-12-24.

## 基本資料
- 入口:`src/WDataCollector.mjs`;`src/genIndex.mjs`(由資料表定義檔產生 `index.mjs`)、`src/build.mjs`、`src/genTestdata.mjs`、`src/getItemsFail.mjs`;發布檔 `dist/`、文件 `docs/` 於發布時自動產製,不手改.
- `package.json` 版本 1.0.113;已裝 wsemi 1.9.127.
- 測試:`npm test`(mocha,`test/*.test.mjs`),10 檔共 367 案:`unit-build`、`unit-buildGuard`、`unit-funTestAndSave`、`unit-genIndex`、`unit-genIndexLevel`、`unit-genIndexGuard`、`unit-genTestdata`、`unit-genTestdataModels`、`unit-genTestdataTarget`、`unit-getItemsFail`;最近一次結果見下〈驗證〉.

## 功能現況
| 功能 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| `genIndex` 僅列舉 `fdSrc` 第 1 層(`fsTreeFolder(fdSrc, { levelLimit: 1 })`) | 已做 | R-01 | `unit-genIndexLevel`、`unit-genIndex` |
| `genIndex` 只列 `.mjs`／`.js` 一般檔,以路徑比對排除本次產出檔;表名須為合法、非保留(含 `build`、`cs`、`ds`)、不重複之識別字,否則拋 `INVALID_TABLE_NAME`(`err.names`)且不寫檔 | 已做 | R-02 | `unit-genIndexGuard` I10–I16、I20–I25 |
| `genIndex` 產出檔內之字串(`import` 路徑)經 wsemi `cvJsStr` 跳脫,含 U+007F～U+009F 與雙向控制字元(U+061C、U+200E、U+200F、U+202A～U+202E、U+2066～U+2069);各表檔之匯入路徑另編碼 `%`、`#`、`?`,以解析目錄連結後之位置計算,與 `fdIndex` 之根不同者拋錯不寫檔;一般輸入之產出與舊版逐字元相同 | 已做 | R-03 | `unit-genIndexGuard` I01–I05、I30–I37、I43 |
| `genIndex` 以 `fsWriteTextAtomic` 原子寫入,失敗拋 `failed to write index file`(系統錯誤之代碼,或位置為資料夾之 `EISDIR` 置於 `code`),成功後才輸出 `genIndex done` | 已做 | R-04 | `unit-genIndexGuard` I51–I53 |
| 寫入目標與入口參數先檢查:`genIndex` 之 `fdSrc`／`fdIndex`(須為既有資料夾)／`opt.fnIndex`(單一檔名)、`genTestdata` 之 `opt.fdModels`(給了而無效即拒)、`build` 之 `params`／`keyTable`／`settings`(訊息不回顯傳入值) | 已做 | R-05 | `unit-genIndexGuard` I40–I42、I50、I62–I63、`unit-genTestdataTarget` T20、T30、`unit-buildGuard` U10–U11、U21–U23 |
| `genIndex`、`genTestdata`、`build` 之 `opt` 皆經 `getOptReader` 讀取 | 已做 | R-06 | `unit-genIndexGuard` I60–I61、`unit-genTestdataTarget` T40–T42、`unit-buildGuard` U30–U33 |
| `getItemsFail` 只認 `ok === 1` 且筆數須與輸入相符;是否為陣列以 `Array.isArray` 判定 | 已做 | R-07 | `unit-getItemsFail` G01–G12、G20–G33 |
| `funTestAndSave` 之檢查皆先於副作用;`funTest` 之錯誤帶 `cause`、`code` 且遮罩憑證,訊息為空時改用 `code` 或 `name`;應有筆數於呼叫 `save` 前依 `length` 取得,寫入未確認即 reject,清單之 `id` 與 `err` 逐值遮罩並各自截短;不輸出 console | 已做 | R-08 | `unit-funTestAndSave` S10–S54、`unit-build` |
| `genTestdata` 等待 `opt.genModelsByTabs` 完成才逐表寫入;`ds` 須為物件 | 已做 | R-09 | `unit-genTestdataModels` T50–T55、`unit-genTestdata` |
| 欄名、資料表鍵名含 `.` 者照常處理(陣列路徑取值) | 已做 | R-10 | `unit-buildGuard` U24、U25、`unit-genTestdataModels` T54 |
| `build` 之欄位整理(預設名稱、`keys`、`kpHead`、`kpType`、`ext` 等) | 既有,運作 | (尚未入帳本) | `unit-build`、`unit-buildGuard` U20 |

## 本輪(2026-12-24)
- 修「寫入回傳為空、缺漏或形狀不對時當成成功」:`getItemsFail` 改為只認 `ok === 1` 且筆數相符,`funTestAndSave` 與 `genTestdata` 隨之 reject.
- `funTestAndSave` 之檢查前移、錯誤保留 `cause` 與 `code` 並遮罩、`funTest` 之回傳須為陣列或物件、移除 console;`genTestdata` 等待非同步之 `genModelsByTabs` 並檢查 `ds`.
- `genIndex` 改用 wsemi `cvJsStr`、`fsRealPath`、`chkFsResult`,`opt.fnIndex` 限單一檔名;`build` 兩則訊息改為固定詞彙;含 `.` 之欄名與表名以陣列路徑取值.
- 審查後之收尾:失敗清單改為先逐值遮罩再序列化、陣列以 `Array.isArray` 判定、應有筆數於呼叫 `save` 前取得、空訊息改用 `code` 或 `name`;`genIndex` 先檢查 `fdIndex` 為既有資料夾、匯入路徑以解析目錄連結後之位置計算並編碼 `%`、`#`、`?`、根不同時拋錯.
- 破壞性變更(晚於 1.0.113)見 README 之 Breaking changes.

## 驗證
- 2026-12-26(配合 wsemi 1.9.128,晚於 1.0.114):`src` 只改 JSDoc;I51 之期望改為帶 `EISDIR`,全套 367 passing、0 failing;以較舊之 wsemi 執行時該案為紅.多層 JSON 之遮罩以 6 層、4 種密碼(含引號、反斜線、空白)實測皆整段遮蔽.
- 2026-12-25(wsemi 1.9.127,Windows):`npm test` 367 passing、0 failing.eslint(`src`、`test`)0 problems;readme-lint 通過.
- 2026-12-24 改回檢查:收尾輪之程式改動逐項改回(32 種),皆有對應之案轉紅;另以改前之 `src/` 跑新測試,轉紅 46 案.其前一輪之變異檢查於收尾輪未重跑.

## 已知缺口
- 規則帳本尚缺 `build` 欄位整理之規則.
- 空 `fdSrc`(0 個表檔)仍照舊產出空 `ds`,未改為拋錯.
- `opt.fdModels` 不論 `opt.useGenModels` 之值皆嚴格檢查.
- `genTestdata` 不回滾:某表失敗時,先前之表已寫入;亦不處理兩個執行同時寫同一資料庫之互斥(兩者皆為刻意之限制,列於 README 與 JSDoc).
- `getItemsFail` 只由回傳值判定,`save` 整批 reject 或回傳缺漏時無法得知實際已寫入幾筆,由使用端重讀確認.
- `genIndex` 之產出順序依 `fsTreeFolder` 之列舉順序,不另排序.
- 名稱為 `*.mjs`／`*.js` 之懸空符號連結仍被列入(於匯入時才失敗);本機無權限建檔案符號連結,僅以替身令 `realpath` 拋錯驗證:檔案本身不能解析時以既存之上層比對(`I15`),無法取得實際位置時退回絕對路徑(`I16`).
