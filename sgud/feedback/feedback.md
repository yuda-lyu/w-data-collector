# 回饋(feedback)

> 任務中發現之自有套件、全域技能、全域設定之調整與抽提提案.只增不改,處置結果另記一列並寫明承接哪一列.回饋是紀錄與提案,實際修改走通報管道.

| 日期 | 類別 | 對象 | 內容 | 依據 |
|---|---|---|---|---|
| 2026-12-22 | 全域技能 | role-coder-for-test | 建議於變異驗證或選項測試處補一條配方:凡以 `getOptReader` 讀選項之函數,對各鍵另立「`opt.debug` 為 true、以 `funLog` 收訊息、`deepStrictEqual` 逐字比對訊息與 `info.fn`、`info.reason`、`info.key`」之案;只以 `includes` 檢某一段時,標籤、說明與預設值描述被改為 `undefined` 或空字串之變異全數存活(每個 `rd` 呼叫約 3 至 5 項) | 本輪初輪變異 30 項存活,其中 20 項屬此類,補逐字比對案(`I61`、`T42`、`U33`)後重跑 20/20 轉被殺 |
| 2026-12-22 | 全域技能 | role-coder-for-test | 建議補一條配方:無權限建立符號連結之環境(本機建檔案符號連結得 `EPERM`),以暫時覆寫 `fs.realpathSync.native`(對指定路徑拋 `ENOENT`,`finally` 還原)模擬懸空連結,驗證「無法解析實際路徑時退回絕對路徑」之分支 | `test/unit-genIndexGuard.test.mjs` 之 `I15`;對應變異 M063、M064 由存活轉被殺 |
| 2026-12-24 | 自有套件 | wsemi | #3 評估收進「逐筆寫入結果之判定」:只認同位置之物件且 `ok === 1`,筆數須與輸入相符,其餘列為失敗.目前本套件(`getItemsFail`)與另一自有套件之集合層各有一份,判準須一致而無共用來源;是否符合收錄判準由 wsemi 端決定 | `src/getItemsFail.mjs:56`;規則帳本 R-07 |
| 2026-12-24 | 全域技能 | role-coder-for-validate | #4 Step 6〈改變失敗之表達方式〉建議補一種情形:以 `null` 表示失敗之函數用於兩值相等比較(如比對兩個路徑是否為同一檔)時,兩端同時失敗得 `null === null` 為真,會把無法判定者全部當成相同;換用此類函數前須先寫明兩端皆失敗時之處置,並立一案 | 以 wsemi `fsRealPath` 取代自寫之 `canon` 時,無後備值即排除全部表檔而產出空 `ds`;`test/unit-genIndexGuard.test.mjs` 之 `I16` |
| 2026-12-24 | 全域技能 | role-coder-for-test | #5 `mocha-cli-quirks.md` 第 1 點〈離開碼 0 而無摘要之情形〉建議補一種(不需 `--parallel`):非同步之案內斷言失敗,而 `actual` 與 `expected` 之 `Symbol.toStringTag` 皆為 `Array`、其一卻不是真陣列時,mocha 產生差異文字拋 `value.map is not a function`,整個執行中斷而離開碼為 0.測偽造標籤之物件時,同一參照以 `assert.equal(r === row, true)` 斷言 | 本輪植入錯誤時測得並以最小案重現(mocha 12);`test/unit-funTestAndSave.test.mjs` 之 `S33` |
| 2026-12-28 | 全域技能 | role-coder-for-validate | #6 Step 6 或〈自有套件使用界線〉建議補一種情形:已在非同步函數內時,使用端函數之回傳直接 `await`,不先以 wsemi `ispm` 判定要不要等待.`ispm` 依標籤判定,具 `then` 方法之一般物件或類別實例(如查詢建構器)為 `false`,會被當成資料繼續處理,而最後之 `return` 又使其被採納,呼叫端看不出異常.各自有套件是否另有 `if (ispm(r)) { r = await r }` 之寫法,宜由主控一併盤點 | `src/build.mjs:197`;`test/unit-funTestAndSave.test.mjs` 之 `S35`–`S37` 對改前為紅 |
| 2026-12-29 | 全域技能 | role-coder-for-validate | #7 Step 6〈路徑〉或〈資料邊界〉建議補一種情形:函數會產生程式碼,而其中之識別字來自輸入(檔名、欄名成為 `import` 或變數之名稱)時,產出碼不用任何可能被遮蔽之全域名稱,只用語法與已列為保留字之名稱;測試以 `Object.getOwnPropertyNames(globalThis)` 取全部名稱,逐一產出並實際載入.只測想得到之名稱,或只看產出文字,都看不出來 | `src/genIndex.mjs:104`;`test/unit-genIndexGuard.test.mjs` 之 `I07`;規則帳本 R-11 第 3 點 |
| 2026-12-31 | 跨套件規格 | 自有套件README格式 | #8 建議補一句:有 `opt.debug`、`opt.funLog` 之函數,JSDoc 與 README 須列出兩者、何種情形會告知、同一鍵於同一行程只告知一次.現行規格沒有提到這兩鍵,本套件三支函數皆漏列而無從查出 | `src/genIndex.mjs`、`src/genTestdata.mjs`、`src/build.mjs` 之 JSDoc;README〈產出檔與選項〉 |
| 2026-12-31 | 全域技能 | role-coder-for-test(references/stand-ins.md) | #9 建議補一種情形:於 Windows 以替身模擬「分隔字元為 `/` 之平台上名稱含反斜線」時,只改 `path.sep` 與 `path.relative` 不夠:`path.basename`、`path.dirname` 仍視反斜線為分隔而把檔名截短,被測函數收到的是另一個名稱,該檔即不被列舉.此二者須一併覆寫,並計次確認替身之名稱確有被讀到 | `test/unit-genIndexGuard.test.mjs` 之 `I29`:初版替身使被測函數沒有列到該檔,案例因「沒有拋錯」而紅 |
| 2026-12-31 | 處置 | 跨套件規格、role-coder-for-test | #10 承接 #8:已寫入跨套件規格〈輸入參數之檢測機制〉之 `opt.debug` 條,既有漏列者於各套件下次修正時補;承接 #9:已寫入技能 role-coder-for-test 之 `stand-ins.md` 第 28 點 | 主控 |
