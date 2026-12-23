# 狀態(state)

> 現況:當前已開發功能之最新狀態.只記現況,不寫過程(過程見 `sgud/exp/experience.md`).藍圖見 `sgud/rule/rulebook.md`.
> 更新:2026-12-22.

## 基本資料
- 入口:`src/WDataCollector.mjs`;`src/genIndex.mjs`(由資料表定義檔產生 `index.mjs`)、`src/build.mjs`、`src/genTestdata.mjs`、`src/getItemsFail.mjs`;發布檔 `dist/`、文件 `docs/` 於發布時自動產製,不手改.
- `package.json` 版本 1.0.112(本輪未改);依賴 `wsemi ^1.9.121`(已裝 1.9.121).
- 測試:`npm test`(mocha,`test/*.test.mjs`),8 檔共 149 案:`unit-build`、`unit-buildGuard`、`unit-genIndex`、`unit-genIndexLevel`、`unit-genIndexGuard`、`unit-genTestdata`、`unit-genTestdataTarget`、`unit-getItemsFail`;最近一次全綠見下〈驗證〉.

## 功能現況
| 功能 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| `genIndex` 僅列舉 `fdSrc` 第 1 層(`fsTreeFolder(fdSrc, { levelLimit: 1 })`) | 已做 | R-01 | `unit-genIndexLevel`、`unit-genIndex` |
| `genIndex` 只列 `.mjs`／`.js` 一般檔,以路徑比對排除本次產出檔;表名須為合法、非保留(含 `build`、`cs`、`ds`)、不重複之識別字,否則拋 `INVALID_TABLE_NAME`(`err.names`)且不寫檔 | 已做 | R-02 | `unit-genIndexGuard` I10–I15、I20–I25 |
| `genIndex` 產出檔內之字串(`import` 路徑)經 `toLiteral` 跳脫;一般輸入之產出與舊版逐字元相同 | 已做 | R-03 | `unit-genIndexGuard` I01–I05、I30–I32 |
| `genIndex` 以 `fsWriteTextAtomic` 原子寫入,失敗拋 `failed to write index file`,成功後才輸出 `genIndex done` | 已做 | R-04 | `unit-genIndexGuard` I50–I52 |
| 寫入目標與入口參數先檢查:`genIndex` 之 `fdSrc`／`fdIndex`、`genTestdata` 之 `opt.fdModels`(給了而無效即拒)、`build` 之 `params` | 已做 | R-05 | `unit-genIndexGuard` I40–I42、`unit-genTestdataTarget` T20、T30、`unit-buildGuard` U10–U11 |
| `genIndex`、`genTestdata`、`build` 之 `opt` 皆經 `getOptReader` 讀取 | 已做 | R-06 | `unit-genIndexGuard` I60–I61、`unit-genTestdataTarget` T40–T42、`unit-buildGuard` U30–U33 |
| 其餘既有功能(`build` 之欄位整理與 `funTestAndSave`、`genTestdata` 逐表寫入、`getItemsFail`) | 既有,運作 | (尚未入帳本) | `unit-build`、`unit-genTestdata`、`unit-getItemsFail` |

## 本輪:dc999(2026-12-22)
- 修 `genIndex` 之產出無法載入(列入非程式檔與子資料夾、同夾重跑匯入自身、檔名非識別字或保留字或重複、字串未跳脫)、`genIndex` 之 `fdSrc`／`fdIndex` 未檢查、`genTestdata` 之無效 `fdModels` 靜默寫到 `./models`、`build` 之 `params` 未檢查而拋原生 `TypeError`.
- 破壞性變更(晚於 1.0.112,見 README 之 Breaking changes):不合法檔名改拋錯、非程式檔不再列入、無效 `fdModels` 與非一般物件之 `opt` 改為拒絕、`fdIndex` 須已存在.
- 新增 3 測試檔共 128 案(主控複審後增 `I62` 7 案、減 `I60` 3 案),原 124 案對改前 `src/` 轉紅 86 案,另 38 案釘住既有之正確行為(改前即綠),既有 25 案不變.
- 使用端 5 個專案之資料表夾以改前與改後之 `genIndex` 各產一份,逐字相同;與各使用端現有之 `index.mjs` 相比,4 份逐字相同,1 份僅排列順序不同(該使用端為手排;`genIndex` 依列舉順序).

## 驗證
- 2026-12-22(wsemi 1.9.121):`npm test` 153 passing／0 failing(主控複審後重跑);eslint 0 problems;`jsdoc` 無 ERROR;readme-lint 通過;private-guard CLEAN.
- 2026-12-22 變異檢查:對本輪改動之 203 處全數產生變異(不抽樣),初輪殺 173、存活 30;補案(`I15`、`I25`、`I61` 與 `T42`、`U33` 之逐字比對)後 20 項轉被殺,其餘 10 項為等價(`false`／`null` 換 `undefined` 只經真假判定;`fromCharCode(undefined)` 為檔名不可含之 NUL;`charCodeAt(undefined)`、`slice(undefined, n)` 同 0;`ZW` 於 Unicode 15.1 以後之引擎被 `\p{ID_Continue}` 涵蓋).

## 已知缺口
- 規則帳本僅收 R-01 至 R-06,既有行為(`build` 欄位整理、`funTestAndSave`、`getItemsFail`)之規則尚未補入.
- 空 `fdSrc`(0 個表檔)仍照舊產出空 `ds`,未改為拋錯.
- `build` 之 `invalid keyTable[…]` 訊息仍回顯傳入值(規格 V20 不符),下次改訊息時一併改為固定詞彙.
- `opt.fdModels` 不論 `opt.useGenModels` 之值皆嚴格檢查.
- `build` 之 `invalid keyTable[...]` 訊息仍回顯傳入之值.
- `genIndex` 之產出順序依 `fsTreeFolder` 之列舉順序,不另排序.
- 名稱為 `*.mjs`／`*.js` 之懸空符號連結仍被列入(於匯入時才失敗);本機無權限建檔案符號連結,僅以替身令 `realpath` 拋錯驗證退回路徑(`I15`).
