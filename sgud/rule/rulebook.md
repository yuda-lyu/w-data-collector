# 規則帳本(rulebook)

> 藍圖:以規則為單位記程式碼須長成什麼樣.現況(做到哪)見 `sgud/state/state.md`.規則狀態:已做／部分／未做.
> 本帳本自 2026-11-26 建立,先收本輪確立之規則;既有行為之規則於後續輪次補入.

## 索引

| 編號 | 規則 | 狀態 |
|---|---|---|
| R-01 | 呼叫 wsemi 列舉函數(`fsTreeFolder` 等)須以設定物件明寫層數意圖,不用舊式數字或省略第 2 參數 | 已做 |
| R-02 | `genIndex` 只列第 1 層 `.mjs`／`.js` 一般檔,以路徑比對排除本次產出檔;表名須為合法、非保留、不重複之識別字,否則拋錯不寫檔 | 已做 |
| R-03 | 產出之 `index.mjs` 內由外部輸入而來之字串(`import` 路徑)一律經 `toLiteral` 跳脫,不原樣代入樣板 | 已做 |
| R-04 | 產出檔以 `fsWriteTextAtomic` 原子寫入並檢查回傳,成功後才輸出 `genIndex done` | 已做 |
| R-05 | 寫入目標與入口參數先檢查再動作:`fdSrc`／`fdIndex`(`chkPath`)、`fdModels` 與 `fnIndex`(`strictPath`)、`build` 之 `params`(`isPlainObj`) | 已做 |
| R-06 | 三支函數(`genIndex`、`genTestdata`、`build`)之 `opt` 皆經 `getOptReader` 讀取,不直接解構或以 `||` 補預設 | 已做 |

## R-01 wsemi 列舉函數須以設定物件明寫層數意圖

**規則**
1. wsemi 1.9.80 起,`fsTreeFolder`、`fsTreeFolderWithHash`、`fsGetFilesInFolder`、`fsGetFilesWithHashInFolder`、`fsGetFoldersInFolder`(及各 `*Core`)之第 2 參數為設定物件 `opt = {}`:`opt.levelLimit` 為有效正整數才限層,**未給即窮舉全部層級**(舊版第 2 參數為層數、預設 1 層);第 2 參數給了而非物件(舊寫法之數字)拋 `invalid opt: must be an object`,第 3 個引數有給拋 `invalid arguments: must be fd and opt only`.
2. 本套件呼叫這類函數時,第 2 參數一律為物件且**明寫層數意圖**:要第 1 層者寫 `{ levelLimit: 1 }`;本意窮舉者可省略第 2 參數,但須在呼叫處註明為刻意窮舉.不寫舊式數字,不依賴省略即第 1 層.
3. `genIndex(fdSrc, fdIndex, opt)` 之 `fdSrc` 為各資料表定義 `*.mjs` 檔所在資料夾(各檔平放),只需第 1 層,故為 `{ levelLimit: 1 }`;不得改為窮舉(子資料夾內之檔會被當成資料表定義而寫入產出之 `index.mjs`).對外簽章、JSDoc 與預設不變.

**why**:省略第 2 參數之舊寫法於新版**靜默**由第 1 層變窮舉(無從以錯誤攔截),`fdSrc` 下若有子資料夾(輔助檔、備份夾),其內之檔會被產入 `index.mjs` 之 `import` 與物件清單.

**站點全集**(盤點指令:`git grep -nE '\b(fsTreeFolder|fsTreeFolderWithHash|fsGetFilesInFolder|fsGetFilesWithHashInFolder|fsGetFoldersInFolder)(Core)?\s*\(' -- src gi.mjs gt.mjs`;2026-12-22 實跑 1 行命中,範圍限程式檔,避免命中本帳本與狀態檔之說明文字)
- `src/genIndex.mjs:130` `fsTreeFolder(fdSrc, { levelLimit: 1 })`:1 站,已套(第 1 層)
- 共 1 站;根目錄範例 `gi.mjs`、`gt.mjs`、README、JSDoc 無此類呼叫

**判準**:盤點指令之每一處第 2 參數皆為物件;`test/unit-genIndexLevel.test.mjs` 全綠;植入「改回舊式數字／省略／`levelLimit: 2`／`null`／`0`／空物件」皆須轉紅(變異證據見 `sgud/exp/experience.md`).

**測試對照**:`test/unit-genIndexLevel.test.mjs`——`fdSrc` 下除第 1 層之 `tA.mjs`、`tB.mjs` 外,另放 `sub/tNested.mjs`、`sub/deeper/tDeep.mjs`,斷言產出之 `index.mjs` 含第 1 層兩檔之 `import`、不含任何子層之檔名與資料夾名.既有 `test/unit-genIndex.test.mjs`(以平放之 `test/schema/tables` 對照 `index.mjs.txt`)分不出第 1 層與窮舉,故另立本檔.

## R-02 `genIndex` 只列第 1 層程式檔,排除本次產出檔,表名須合法

**規則**
1. 只取 `fdSrc` 第 1 層之**一般檔**且副檔名為 `.mjs` 或 `.js`(大小寫須相符);子資料夾、`README.md`、`*.json` 等不列入(R-01 管層數,本條管檔種類).
2. 本次產出檔(`fdIndex` 下 `fnIndex`)以**路徑比對**排除(取 `fs.realpathSync.native`,同一檔之大小寫別寫、目錄連結別名皆同值),不以檔名猜測;`fdSrc` 與 `fdIndex` 同夾時前次產出檔不被匯入自身.
3. 表名＝檔名去尾端副檔名(只去尾端一次;`a.js.mjs` 之表名為 `a.js`).表名須同時為:合法識別字(`\p{ID_Start}`／`\p{ID_Continue}`,含 `$`、`_`、中文)、非保留字(關鍵字、嚴格模式保留字、`await`、`eval`、`arguments`,及產出碼已宣告之 `build`、`cs`、`ds`;清單以 node 實際匯入驗過)、不重複(`a.mjs` 與 `a.js` 並存).任一不符整批拋錯 `invalid fdSrc: must contain only table files named by unique identifiers that are valid and not reserved (including build, cs and ds)`,`err.code === 'INVALID_TABLE_NAME'`,`err.names` 列違規檔名(訊息不含檔名),**不寫檔**、不自動改名.
4. 0 個表檔(空夾)照舊產出空 `ds`(未改行為;是否改拋見 state 之〈已知缺口〉).

**why**:舊版把子資料夾、`README.md`、`a.json`(得 `aon`)等都寫成 `import`,產出檔無法載入卻仍印 `genIndex done`;同夾重跑時前次產出檔被匯入自身;`user-info.mjs`、`class.mjs` 等造成語法錯誤.

**站點全集**(盤點指令:`git grep -nE 'fsTreeFolder\(|canon\(v\.path\)|RE_IDENT\.test|BANS\.has|err\.code = .INVALID_TABLE_NAME' -- src`,於 2026-12-22 實跑:4 行命中,即 `src/genIndex.mjs` 之 `:130` `fsTreeFolder`、`:136` `canon(v.path)`、`:157` `RE_IDENT.test` 與 `BANS.has`(同一行)、`:160` `err.code`;須為此 4 行)
- 僅 `src/genIndex.mjs` 一檔涉及,5 個檢查點(列舉、排除產出檔、識別字、保留字、錯誤碼),均已套.

**判準**:上列指令命中如上;`BANS` 清單與實測一致(`test/unit-genIndexGuard.test.mjs` I20 逐字列舉並以 node 實際匯入核對)

**測試對照**:`unit-genIndexGuard` I10–I14(列舉對象與產出檔排除:非程式檔、同夾重跑、以路徑不以名稱、Windows 大小寫、目錄連結)、I20–I24(非法名、保留字、重複、`err.code`/`err.names`、不寫檔、舊檔不動、訊息固定);I01–I05 釘住一般輸入之產出逐字元不變.

## R-03 產出檔內由外部輸入而來之字串須跳脫

**規則**:`genIndex` 產出之 `index.mjs` 內,凡由呼叫端或檔案系統而來之字串(各表檔之相對路徑、`opt.fpBuild`)一律經 `toLiteral` 轉為單引號字面值再代入樣板——跳脫反斜線、引號、換行與控制字元、孤立代理字元,並補跳脫 U+2028／U+2029;不得 `` `from '${x}'` `` 原樣代入.識別字位置(表名)由 R-02 之合法識別字檢查保證;布林值(`useCreateStorage`)由 `isbol` 保證.一般輸入(無特殊字元)之產出與舊版逐字元相同.

**why**:`'`、`\` 使產出檔語法錯誤;依序 `replace` 樣板佔位時,內容含 `{src}`、`{cnms}` 會被後一次替換改寫.

**站點全集**(盤點指令:`git grep -cE 'from \$\{' -- src` 與 `git grep -cE 'from \$\{toLiteral\(' -- src`,於 2026-12-22 實跑:皆為 `src/genIndex.mjs:2`;兩數須相等)
- `src/genIndex.mjs:71`(各表 `import`)、`:166`(`import build`):2 站,均已套.

**判準**:兩條指令之計數相等;I30 逐一對照跳脫表(`'`、`\`、`"`、換行、`\r`、`\t`、`${…}`、`` ` ``、`$&$'$`$$`、U+2028/9、孤立代理、NUL)——產出檔過 `node --check`,字串字面值還原為原值;I31 以含 `'` 之真實路徑實際載入.

**測試對照**:`unit-genIndexGuard` I30–I32.

## R-04 `genIndex` 原子寫入且成功後才報完成

**規則**:產出檔以 wsemi `fsWriteTextAtomic(fpIndex, t, { createParent: false })` 寫入(同夾暫存檔再改名,不留半截檔;`createParent: false` 使 `fdIndex` 不存在時失敗而不建出多餘資料夾);**檢查回傳**,無 `success` 即 `throw new Error('failed to write index file', { cause })`;`genIndex done` 只在寫入成功後輸出.

**why**:舊版 `writeFileSync` 直接覆寫,中斷留半截檔;失敗路徑上之 `genIndex done` 使呼叫端誤以為完成.

**站點全集**(盤點指令:`git grep -nE 'fs\.writeFileSync\(|fsWriteTextAtomic\(|writeFile\(' -- src`,於 2026-12-22 實跑:1 行命中 `src/genIndex.mjs:184`)
- 1 站,已套;`genTestdata` 之寫檔由呼叫端提供之 `genModelsByTabs`／ORM 負責,不在本條.

**判準**:指令命中 1 行且為 `fsWriteTextAtomic`;I50(寫入失敗:不輸出 done、拋錯)、I51(目標為資料夾)、I52(成功無暫存殘留)皆綠.

**測試對照**:`unit-genIndexGuard` I50–I52.

## R-05 寫入目標與入口參數先檢查再動作

**規則**
1. `genIndex` 之 `fdSrc`、`fdIndex`:`chkPath(v, name, { nonBlank: true })`,非空且非純空白字串,無效即拋該函數回傳之 V19 訊息(`invalid fdSrc: must be a non-empty string` 等,訊息不含輸入值),先於任何列舉或寫入.
2. `genTestdata` 之 `opt.fdModels`(寫入目標,主控規格之 K3 例外鍵):未給走預設(工作路徑下 `models`),**給了而無效即拒**,以 `rd.strictPath('fdModels', 預設, { nonBlank: true })` 讀取,不退回預設;與 `useGenModels` 之值無關(見 state 之〈已知缺口〉).`genIndex` 之 `opt.fnIndex` 同(2026-12-22 主控複審定案:退回預設會覆寫既有之 `index.mjs`;`I62`).
3. `build` 之 `params`:`isPlainObj` 檢查,非一般物件(含未給)拋 `invalid params: must be a readable object`,先於讀 `opt` 與解構;其後之訊息(`invalid keyTable[...]`、`invalid settings`)不變.

**站點全集**(盤點指令:`git grep -nE 'chkPath\(|strictPath\(|isPlainObj\(' -- src`,於 2026-12-22 實跑:4 行命中——`src/build.mjs` 一、`src/genIndex.mjs` 二(`chkFd`、`fnIndex`)、`src/genTestdata.mjs` 一;須為 4)
- `genIndex.mjs:62` 之 `chkFd` 經 `genIndex.mjs:110`、`:111` 兩處呼叫(fdSrc、fdIndex);共 4 個檢查點,均已套.

**判準**:指令命中 3 行;I40–I42、T20、T30、U10–U11 皆綠.

**測試對照**:`unit-genIndexGuard` I40–I42;`unit-genTestdataTarget` T20、T30;`unit-buildGuard` U10–U11.

## R-06 三支函數之 `opt` 皆經 `getOptReader` 讀取

**規則**:`genIndex`、`genTestdata`、`build` 以 `getOptReader(<標籤>, opt)` 取得 `rd`,選項經 `rd(key, 預設, 檢查, 描述, 預設描述)` 讀取(寬鬆:無效即用預設,`opt.debug === true` 時警告);寫入目標類之鍵走 `rd.strictPath`(R-05);不直接解構 `opt`、不以 `||`／`??` 補預設.對外之預設值、簽章與一般輸入之行為不變.

**站點全集**(盤點指令:`git grep -nE 'getOptReader\(' -- src` 命中 3 行(各檔 1 行),且 `git grep -nE '\} = opt\b|\bopt\.[A-Za-z]+ *(\?\?|\|\||===|!==)|get\(opt,' -- src` 命中 0 行;於 2026-12-22 實跑:3 行與 0 行)
- `src/genIndex.mjs:114`、`src/genTestdata.mjs:56`、`src/build.mjs:50`:3 站,均已套.

**判準**:兩條指令之命中數如上;I60–I61、T40–T41、U30–U33 皆綠.

**測試對照**:`unit-genIndexGuard` I60–I61;`unit-genTestdataTarget` T40–T41;`unit-buildGuard` U30–U33.
