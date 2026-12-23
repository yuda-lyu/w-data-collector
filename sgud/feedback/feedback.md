# 回饋(feedback)

> 任務中發現之自有套件、全域技能、全域設定之調整與抽提提案.只增不改,處置結果另記一列並寫明承接哪一列.回饋是紀錄與提案,實際修改走通報管道.

| 日期 | 類別 | 對象 | 內容 | 依據 |
|---|---|---|---|---|
| 2026-12-22 | 全域技能 | role-coder-for-test | 建議於變異驗證或選項測試處補一條配方:凡以 `getOptReader` 讀選項之函數,對各鍵另立「`opt.debug` 為 true、以 `funLog` 收訊息、`deepStrictEqual` 逐字比對訊息與 `info.fn`、`info.reason`、`info.key`」之案;只以 `includes` 檢某一段時,標籤、說明與預設值描述被改為 `undefined` 或空字串之變異全數存活(每個 `rd` 呼叫約 3 至 5 項) | 本輪初輪變異 30 項存活,其中 20 項屬此類,補逐字比對案(`I61`、`T42`、`U33`)後重跑 20/20 轉被殺 |
| 2026-12-22 | 全域技能 | role-coder-for-test | 建議補一條配方:無權限建立符號連結之環境(本機建檔案符號連結得 `EPERM`),以暫時覆寫 `fs.realpathSync.native`(對指定路徑拋 `ENOENT`,`finally` 還原)模擬懸空連結,驗證「無法解析實際路徑時退回絕對路徑」之分支 | `test/unit-genIndexGuard.test.mjs` 之 `I15`;對應變異 M063、M064 由存活轉被殺 |
