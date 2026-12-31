# 狀態(state)

> 現況:當前已開發功能之最新狀態.只記現況,不寫過程(過程見 `sgud/exp/experience.md`).藍圖見 `sgud/rule/rulebook.md`.
> 更新:2026-12-31.

## 基本資料
- 入口:`src/WDataCollector.mjs`;`src/genIndex.mjs`(由資料表定義檔產生 `index.mjs`)、`src/build.mjs`、`src/genTestdata.mjs`、`src/getItemsFail.mjs`;發布檔 `dist/`、文件 `docs/` 於發布時自動產製,不手改.
- `package.json` 版本 1.0.118;已裝 wsemi 1.9.132.
- 測試:`npm test`(mocha,`test/*.test.mjs`),10 檔共 432 案:`unit-build`、`unit-buildGuard`、`unit-funTestAndSave`、`unit-genIndex`、`unit-genIndexLevel`、`unit-genIndexGuard`、`unit-genTestdata`、`unit-genTestdataModels`、`unit-genTestdataTarget`、`unit-getItemsFail`;最近一次結果見下〈驗證〉.

## 功能現況
| 功能 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| `genIndex` 僅列舉 `fdSrc` 第 1 層(`{ levelLimit: 1 }`) | 已做 | R-01 | `unit-genIndexLevel`、`unit-genIndex` |
| `genIndex` 只列 `.mjs`／`.js` 一般檔(跟隨連結;具名管道等與懸空之連結不列入),以路徑比對排除本次產出檔(檔案之實際位置無法取得時以其資料夾之實際位置接檔名比對);表名須為合法、非保留(含 `build`、`cs`、`ds`)、不重複之識別字,否則拋 `INVALID_TABLE_NAME`(`err.names`)且不寫檔 | 已做 | R-02 | `unit-genIndexGuard` I07、I10–I19、I20–I26、I29 |
| `genIndex` 產出檔內之字串(`import` 路徑)經 wsemi `cvJsStr` 跳脫,含 U+007F～U+009F 與雙向控制字元(U+061C、U+200E、U+200F、U+202A～U+202E、U+2066～U+2069);各表檔之匯入路徑另編碼 `%`、`#`、`?`,以解析目錄連結後之位置計算,與 `fdIndex` 之根不同者、資料夾名稱含反斜線者(分隔字元為 `/` 之平台)拋錯不寫檔;示範 `gi.mjs` 之產出檔 `test/schema/index.mjs` 可實際匯入;`fdSrc`、`fdIndex` 本身為目錄連結者皆可用;一般輸入之產出與舊版逐字元相同 | 已做 | R-03 | `unit-genIndexGuard` I01–I05、I30–I39、I43–I49、`unit-genIndex` |
| `genIndex` 以 `fsWriteTextAtomic` 原子寫入,失敗拋 `failed to write index file`(系統錯誤之代碼,或位置為資料夾之 `EISDIR` 置於 `code`),成功後才輸出 `genIndex done` | 已做 | R-04 | `unit-genIndexGuard` I51–I53 |
| 寫入目標與入口參數先檢查:`genIndex` 之 `fdSrc`／`fdIndex`(須為既有資料夾)／`opt.fnIndex`(單一檔名)、`genTestdata` 之 `opt.fdModels`(給了而無效即拒)、`build` 之 `params`／`keyTable`／`settings`(訊息不回顯傳入值) | 已做 | R-05 | `unit-genIndexGuard` I40–I42、I50、I62–I63、`unit-genTestdataTarget` T20、T30、`unit-buildGuard` U10–U11、U21–U23 |
| `genIndex`、`genTestdata`、`build` 之 `opt` 皆經 `getOptReader` 讀取;必要參數與給了而無效即拒之鍵先判,會警告之鍵後讀 | 已做 | R-06 | `unit-genIndexGuard` I60–I61、I64、`unit-genTestdataTarget` T40–T42、`unit-genTestdataModels` T62、`unit-buildGuard` U11–U12、U27–U28(`params` 之選填鍵)、U30–U33 |
| `getItemsFail` 只認 `ok === 1` 且筆數須與輸入相符;是否為陣列以 `Array.isArray` 判定 | 已做 | R-07 | `unit-getItemsFail` G01–G12、G20–G33 |
| `funTestAndSave` 之檢查皆先於副作用;`funTest` 之回傳一律等待(含具 `then` 方法而不是 Promise 之物件),其錯誤帶 `cause`、`code` 且遮罩憑證,訊息為空時改用 `code` 或 `name`;應有筆數於呼叫 `save` 前依 `length` 取得,寫入未確認即 reject,清單之 `id` 與 `err` 逐值遮罩並各自截短;不輸出 console | 已做 | R-08 | `unit-funTestAndSave` S10–S54、`unit-build` |
| `genTestdata` 等待 `opt.genModelsByTabs` 完成才逐表寫入;`ds` 須為物件,其各鍵須與該表之 `keyTable` 相同(不同即 reject 並列出表名);`wo` 於產生模型與寫入之前逐表檢查,任一表不符即整批不寫入(以 `build` 附於 `funTestAndSave` 之檢查函數為之,`src/_keyChkWo.mjs`) | 已做 | R-09 | `unit-genTestdataModels` T50–T64、`unit-genTestdata` |
| 欄名、資料表鍵名含 `.` 者照常處理(陣列路徑取值) | 已做 | R-10 | `unit-buildGuard` U24、U25、`unit-genTestdataModels` T54 |
| 欄名、資料表名為 `__proto__` 者照常處理(寫入為自有鍵);產出檔不依賴全域名稱,與名稱為 `Object` 等之資料表並存時亦可載入 | 已做 | R-11 | `unit-genIndexGuard` I06–I07、`unit-buildGuard` U26、`unit-genTestdataModels` T56 |
| `build` 之欄位整理(預設名稱、`keys`、`kpHead`、`kpType`、`ext` 等) | 既有,運作 | (尚未入帳本) | `unit-build`、`unit-buildGuard` U20 |

## 本輪(ir1995,2026-12-31)
- 程式:`genTestdata` 檢查 `ds` 之鍵與 `keyTable`;`genIndex` 對名稱含反斜線之資料夾拋錯、不列入非一般檔.
- 示範與文件:`gi.mjs` 之 `fpBuild` 改為由產出檔起算;README 新增〈產出檔與選項〉;`opt.debug`、`opt.funLog` 補入文件.
- 行為改變者(晚於 1.0.118)見 README 之 Breaking changes.

## 驗證
- 2026-12-31(Windows,Node 26):`npm test` 432 passing、0 failing;eslint(`src`、`test`)0 problems.新測試對改前之 `src` 與示範檔轉紅 8 案(另 I29、I49 釘住不變之行為,改前即綠).改動行之機械變異 42 項全殺.
- 全域物件之名稱(本機 141 個)各單獨與併 `__proto__` 產出後實際匯入:除 `eval` 依規則拒絕外皆可載入.
- 名稱內含反斜線者(R-03)與非一般檔(R-02)於 Windows 以替身驗證,真實資料夾、具名管道與連結之分支(`I46`、`I26`)只在其他平台執行,本機未實跑.
- 多層 JSON 之遮罩(R-08)於 wsemi 1.9.128 以 6 層、4 種密碼(含引號、反斜線、空白)實測皆整段遮蔽.

## 已知缺口
- 規則帳本尚缺 `build` 欄位整理之規則.
- 空 `fdSrc`(0 個表檔)仍照舊產出空 `ds`,未改為拋錯.
- `genTestdata` 對自製之 `funTestAndSave` 與舊版 `build` 所產生者不能先檢查 `wo`(沒有檢查函數可用),於輪到該表時才由其自行檢查.
- `opt.fdModels` 不論 `opt.useGenModels` 之值皆嚴格檢查.
- `genTestdata` 不回滾:某表失敗時,先前之表已寫入;亦不處理兩個執行同時寫同一資料庫之互斥(兩者皆為刻意之限制,列於 README 與 JSDoc).
- `getItemsFail` 只由回傳值判定,`save` 整批 reject 或回傳缺漏時無法得知實際已寫入幾筆,由使用端重讀確認.
- `genIndex` 之產出順序依 `fsTreeFolder` 之列舉順序,不另排序.
- 無法讀取狀態之表檔(無權限等)視為非一般檔而不列入,不另告知(`fsIsFile` 之任何錯誤皆為 `false`).
- 本機無權限建檔案符號連結,排除產出檔之比對僅以替身令 `realpath` 拋錯驗證:檔案本身不能解析時以既存之上層比對(`I15`),無法取得實際位置時以其資料夾之實際位置接檔名比對(`I16`、`I18`).
- `fdIndex` 為指向 `fdSrc` 之目錄連結,而作業系統連該連結之實際位置都不允許取得時,無從認出兩者為同一資料夾,前次之產出檔仍被列入.
