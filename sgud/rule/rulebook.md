# 規則帳本(rulebook)

> 藍圖:以規則為單位記程式碼須長成什麼樣.現況(做到哪)見 `sgud/state/state.md`.規則狀態:已做／部分／未做.
> 本帳本自 2026-11-26 建立,先收各輪確立之規則;`build` 欄位整理之規則尚未收入.

## 索引

| 編號 | 規則 | 狀態 |
|---|---|---|
| R-01 | 呼叫 wsemi 列舉函數(`fsTreeFolder` 等)須以設定物件明寫層數意圖,不用舊式數字或省略第 2 參數 | 已做 |
| R-02 | `genIndex` 只列第 1 層 `.mjs`／`.js` 一般檔(跟隨連結判定),以路徑比對排除本次產出檔;表名須為合法、非保留、不重複之識別字,否則拋錯不寫檔 | 已做 |
| R-03 | 產出之 `index.mjs` 內由外部輸入而來之字串(`import` 路徑)一律經 wsemi `cvJsStr` 跳脫,不原樣代入樣板;各表檔之匯入路徑另依網址規則編碼 `%`、`#`、`?`,沒有相對路徑可寫者與資料夾名稱含反斜線者拋錯;`fdSrc`、`fdIndex` 本身為目錄連結者皆可用 | 已做 |
| R-04 | 產出檔以 `fsWriteTextAtomic` 原子寫入並檢查回傳,成功後才輸出 `genIndex done` | 已做 |
| R-05 | 寫入目標與入口參數先檢查再動作:`fdSrc`／`fdIndex`(`chkPath`,後者另須為既有資料夾)、`fdModels` 與 `fnIndex`(`strictPath`)、`build` 之 `params`(`isPlainObj`) | 已做 |
| R-06 | 三支函數(`genIndex`、`genTestdata`、`build`)之 `opt` 皆經 `getOptReader` 讀取,不直接解構或以 `||` 補預設;必要參數與給了而無效即拒之鍵先判,寬鬆鍵(會警告者)後讀 | 已做 |
| R-07 | `getItemsFail` 只認 `ok === 1` 且筆數須與輸入相符,其餘一律列為失敗;是否為陣列以 `Array.isArray` 判定;回傳形狀 `{ k, id, err }` 為對外契約 | 已做 |
| R-08 | `funTestAndSave`:全部檢查先於副作用;`funTest` 之結果一律等待,其錯誤與回傳、寫入結果皆須確認,無法確認即 reject;應有筆數於呼叫 `save` 前取得;外來文字先逐值遮罩憑證再序列化,不輸出 console | 已做 |
| R-09 | `genTestdata`:`ds` 須為物件,其各鍵須與該表之 `keyTable` 相同;`wo` 於任何副作用之前逐表檢查,任一表不符即整批不寫入;等待 `opt.genModelsByTabs` 完成才寫入;逐表依序,失敗即停止 | 已做 |
| R-10 | 以外來之鍵名(欄名、資料表名)取值時用陣列路徑,不組路徑字串 | 已做 |
| R-11 | 以外來之鍵名(欄名、資料表名)寫入普通物件時用 wsemi `setOwnKey`,產出碼內用物件字面值之計算鍵,使 `__proto__` 亦成為自有鍵;產出碼不依賴可能被表名遮蔽之全域名稱 | 已做 |

## R-01 wsemi 列舉函數須以設定物件明寫層數意圖

**規則**
1. wsemi 1.9.80 起,`fsTreeFolder`、`fsTreeFolderWithHash`、`fsGetFilesInFolder`、`fsGetFilesWithHashInFolder`、`fsGetFoldersInFolder`(及各 `*Core`)之第 2 參數為設定物件 `opt = {}`:`opt.levelLimit` 為有效正整數才限層,**未給即窮舉全部層級**(舊版第 2 參數為層數、預設 1 層);第 2 參數給了而非物件(舊寫法之數字)拋 `invalid opt: must be an object`,第 3 個引數有給拋 `invalid arguments: must be fd and opt only`.
2. 本套件呼叫這類函數時,第 2 參數一律為物件且**明寫層數意圖**:要第 1 層者寫 `{ levelLimit: 1 }`;本意窮舉者可省略第 2 參數,但須在呼叫處註明為刻意窮舉.不寫舊式數字,不依賴省略即第 1 層.
3. `genIndex(fdSrc, fdIndex, opt)` 之 `fdSrc` 為各資料表定義 `*.mjs` 檔所在資料夾(各檔平放),只需第 1 層,故為 `{ levelLimit: 1 }`;不得改為窮舉(子資料夾內之檔會被當成資料表定義而寫入產出之 `index.mjs`).對外簽章、JSDoc 與預設不變.

**why**:省略第 2 參數之舊寫法於新版**靜默**由第 1 層變窮舉(無從以錯誤攔截),`fdSrc` 下若有子資料夾(輔助檔、備份夾),其內之檔會被產入 `index.mjs` 之 `import` 與物件清單.

**站點全集**(盤點指令:`git grep -nE '\b(fsTreeFolder|fsTreeFolderWithHash|fsGetFilesInFolder|fsGetFilesWithHashInFolder|fsGetFoldersInFolder)(Core)?\s*\(' -- src gi.mjs gt.mjs`;2026-12-29 實跑 1 行命中,範圍限程式檔,避免命中本帳本與狀態檔之說明文字)
- `src/genIndex.mjs:170` `fsTreeFolder(getFdList(fdSrc), { levelLimit: 1 })`:1 站,已套(第 1 層;`getFdList` 見 R-03 第 5 點)
- 共 1 站;根目錄範例 `gi.mjs`、`gt.mjs`、README、JSDoc 無此類呼叫

**判準**:盤點指令之每一處第 2 參數皆為物件;`test/unit-genIndexLevel.test.mjs` 全綠;植入「改回舊式數字／省略／`levelLimit: 2`／`null`／`0`／空物件」皆須轉紅(變異證據見 `sgud/exp/experience.md`).

**測試對照**:`test/unit-genIndexLevel.test.mjs`——`fdSrc` 下除第 1 層之 `tA.mjs`、`tB.mjs` 外,另放 `sub/tNested.mjs`、`sub/deeper/tDeep.mjs`,斷言產出之 `index.mjs` 含第 1 層兩檔之 `import`、不含任何子層之檔名與資料夾名.既有 `test/unit-genIndex.test.mjs`(以平放之 `test/schema/tables` 對照 `index.mjs.txt`)分不出第 1 層與窮舉,故另立本檔.

## R-02 `genIndex` 只列第 1 層程式檔,排除本次產出檔,表名須合法

**規則**
1. 只取 `fdSrc` 第 1 層之**一般檔**且副檔名為 `.mjs` 或 `.js`(大小寫須相符);子資料夾、`README.md`、`*.json` 等不列入(R-01 管層數,本條管檔種類).是否為一般檔以 wsemi `fsIsFile(fp, { followLink: true })` 判定:具名管道、socket 等與所指之檔不存在之連結不列入(產出檔於載入時停住或失敗),指向一般檔之連結照常列入.
2. 本次產出檔(`fdIndex` 下 `fnIndex`)以**路徑比對**排除(取 wsemi `fsRealPath`,同一檔之大小寫別寫、目錄連結別名皆同值,尚未存在者解析其既存之上層;檔案回 `null` 即無法取得時,取其資料夾之實際位置再接檔名,資料夾亦無法取得時才取絕對路徑,不可以兩個 `null` 相等而視為同一檔),不以檔名猜測;被比對者為 `path.join(fdSrc, 檔名)`,與算匯入路徑者為同一值(R-03 第 5 點);`fdSrc` 與 `fdIndex` 同夾時前次產出檔不被匯入自身.
3. 表名＝檔名去尾端副檔名(只去尾端一次;`a.js.mjs` 之表名為 `a.js`).表名須同時為:合法識別字(`\p{ID_Start}`／`\p{ID_Continue}`,含 `$`、`_`、中文)、非保留字(關鍵字、嚴格模式保留字、`await`、`eval`、`arguments`,及產出碼已宣告之 `build`、`cs`、`ds`;清單以 node 實際匯入驗過)、不重複(`a.mjs` 與 `a.js` 並存).任一不符整批拋錯 `invalid fdSrc: must contain only table files named by unique identifiers that are valid and not reserved (including build, cs and ds)`,`err.code === 'INVALID_TABLE_NAME'`,`err.names` 列違規檔名(訊息不含檔名),**不寫檔**、不自動改名.
4. 0 個表檔(空夾)照舊產出空 `ds`(未改行為;是否改拋見 state 之〈已知缺口〉).

**why**:舊版把子資料夾、`README.md`、`a.json`(得 `aon`)等都寫成 `import`,產出檔無法載入卻仍印 `genIndex done`;同夾重跑時前次產出檔被匯入自身;`user-info.mjs`、`class.mjs` 等造成語法錯誤.

**站點全集**(盤點指令:`git grep -nE 'fsTreeFolder\(|canon\(fp\)|RE_IDENT\.test|BANS\.has|err\.code = .INVALID_TABLE_NAME' -- src`,於 2026-12-31 實跑:5 行命中,即 `src/genIndex.mjs` 之 `:34` `canon` 定義、`:179` `fsTreeFolder`、`:186` `canon(fp)`(同一行之 `fsIsFile` 為一般檔之判定)、`:204` `RE_IDENT.test` 與 `BANS.has`(同一行)、`:207` `err.code`;須為此 5 行,且 `git grep -n 'v\.path' -- src` 只命中 `:185` 之註解)
- 僅 `src/genIndex.mjs` 一檔涉及,6 個檢查點(列舉、一般檔、排除產出檔、識別字、保留字、錯誤碼),均已套.

**判準**:上列指令命中如上;`BANS` 之每一字皆拒收(`test/unit-genIndexGuard.test.mjs` I21 逐字列舉)

**測試對照**:`unit-genIndexGuard` I10–I19(列舉對象與產出檔排除:非程式檔、同夾重跑、以路徑不以名稱、Windows 大小寫、目錄連結;I15 為檔案本身不能解析實際位置時以既存之上層比對,I16 為檔案之實際位置無法取得者,I17 為 `fdSrc` 本身是指向 `fdIndex` 之目錄連結,I18 為前述兩情形並存之四種組合,I19 為 `fdIndex` 之資料夾亦無法取得者)、I26(非一般檔與懸空之連結不列入,指向一般檔之連結照列;Windows 以替身改其狀態,其他平台以真實之具名管道與連結)、I29(檔名含反斜線者為不合法之表名)、I20–I24(非法名、保留字、重複、`err.code`/`err.names`、不寫檔、舊檔不動、訊息固定);I07(全域物件之名稱皆為合法之表名,逐一實際匯入);I01–I05 釘住一般輸入之產出逐字元不變.

## R-03 產出檔內由外部輸入而來之字串須跳脫,匯入路徑須能解析回原檔

**規則**
1. `genIndex` 產出之 `index.mjs` 內,凡由呼叫端或檔案系統而來之字串(各表檔之相對路徑、`opt.fpBuild`)一律經 wsemi `cvJsStr` 轉為單引號字面值再代入樣板(跳脫反斜線、引號、控制字元〔含 U+007F–U+009F〕、U+2028／U+2029、雙向控制字元〔U+061C、U+200E、U+200F、U+202A～U+202E、U+2066～U+2069〕、孤立代理字元);不自寫第二份跳脫函數;不得 `` `from '${x}'` `` 原樣代入.識別字位置(表名)由 R-02 之合法識別字檢查保證;布林值(`useCreateStorage`)由 `isbol` 保證.一般輸入(無特殊字元)之產出與舊版逐字元相同.
2. 各表檔之匯入路徑由 `getSrc` 產生:相對於 `fdIndex`,兩者皆以解析目錄連結後之位置計算,分隔字元為 `/`,其內之 `%`、`#`、`?` 編為 `%25`、`%23`、`%3F`,其他字元(空白、中文等)照舊;編碼先於 `cvJsStr`.只把該平台之分隔字元(`path.sep`)改為 `/`,不得一律把反斜線改為 `/`:分隔字元為 `/` 之平台上反斜線可為名稱之一部分,而 ES 模組之匯入路徑無法表示(原樣寫入者網址規則視同 `/`,編為 `%5C` 者 Node 以 `ERR_INVALID_MODULE_SPECIFIER` 拒收),故該路徑內有此種資料夾名稱者拋 `invalid fdSrc: must not require an import path with a folder name containing a backslash`,不寫檔、不印 `genIndex done`.`opt.fpBuild` 為呼叫端所給之匯入路徑本身(由產出檔起算,可能已編碼或為套件名),不另編碼;示範 `gi.mjs` 之產出檔須能實際匯入,不只比對文字.
3. 表檔與 `fdIndex` 之根不同(不同磁碟或網路分享)而 `path.relative` 得絕對路徑時,拋 `invalid fdSrc: must be on the same drive or share as fdIndex`,不寫檔、不印 `genIndex done`.
4. 解析目錄連結以 `fs.realpathSync` 為之(`getRealFds`),不用 `fsRealPath`:Node 載入 ES 模組時即以前者取檔案之實際位置;後者為原生版,另會把替代磁碟代號、網路磁碟機與大小寫改為實際者,而 Node 載入時不改.任一資料夾無法取得時,兩者皆取絕對路徑,不混用.產出檔之辨認(R-02)為路徑比對,仍用 `fsRealPath`.
5. `fdSrc` 本身為目錄連結者可用,與 `fdIndex` 相同:`fsTreeFolder` 不收本身為連結之資料夾,故由 `getFdList` 以 `fsRealPath` 取其實際位置後列舉;只對本身為連結者為之,一般資料夾照原寫法列舉(網路磁碟機等之原生實際位置未必能列舉).匯入路徑與排除本次產出檔之比對(R-02 第 2 點)皆由 `path.join(fdSrc, 檔名)` 算起,不用列舉所得之 `v.path`:後者已是實際位置,`fdIndex` 退回絕對路徑時兩者即混用(第 4 點).懸空之連結、不存在者與檔案照舊由 `fsTreeFolder` 拋錯.

**why**:ES 模組之匯入路徑依網址規則解析,`#`、`?` 起之文字被當成片段與查詢,`%20` 之類被解碼而指到另一個檔(該檔存在時不報錯);絕對路徑接在 `./` 之後則無法載入.`'`、`\` 使產出檔語法錯誤;`fdIndex` 為目錄連結時,Node 自產出檔之實際位置解析其內之相對路徑,依原寫法算出者會指到別處;`fdSrc` 為目錄連結時原本不能列舉,與 `fdIndex` 可用不一致.依序 `replace` 樣板佔位時,內容含 `{src}`、`{cnms}` 會被後一次替換改寫;雙向控制字元原樣寫入時,編輯器顯示之原始碼與實際內容不同.

**站點全集**(盤點指令:`git grep -cE 'from \$\{' -- src` 與 `git grep -cE 'from \$\{cvJsStr\(' -- src`,於 2026-12-31 實跑:皆為 `src/genIndex.mjs:2`;兩數須相等;`git grep -nE 'getSrc\(|path\.relative\(|= getRealFds\(' -- src`,同日實跑:4 行命中 `src/genIndex.mjs` 之 `:77` 定義、`:78` 取實際位置、`:79` 取相對路徑、`:192` 呼叫;`git grep -nE 'path\.sep|getFdList\(' -- src`,同日實跑:3 行命中 `:54` 定義、`:86` 分隔字元、`:179` 列舉)
- `src/genIndex.mjs:100`(各表 `import`)、`:213`(`import build`):2 站,均已套;前者之路徑只由 `:192` 之 `getSrc` 產生,1 站,已套.

**判準**:前兩條指令之計數相等,`path.relative` 只在 `getSrc` 內;I30 逐一對照跳脫表(`'`、`\`、`"`、換行、`\r`、`\t`、`${…}`、`` ` ``、`$&$'$`$$`、U+2028/9、孤立代理、NUL)——產出檔過 `node --check`,字串字面值還原為原值;I31 以含 `'` 之真實路徑實際載入;I33、I34 斷言產出檔不含 U+202E、U+200E、U+2066、U+007F、U+0085 之原字元;I35 實際匯入產出檔而得該夾之資料表(含 `a%20b` 旁另有 `a b` 之情形);I36 斷言問號已編碼且依網址規則解析回原檔(Windows 不能建立含問號之資料夾,以替身列舉);I37 釘住 `opt.fpBuild` 不另編碼;I38 以真實之目錄連結(`fdIndex`、`fdSrc` 之上層、兩者皆是)產出後,自連結與自實際位置各實際載入一次;I39 斷言任一方無法取得實際位置時兩者皆依原寫法計算;I43 為根不同(以 `\\?\` 前綴重現,僅 Windows 執行);I44 以 `fdSrc` 本身為真實之目錄連結(`fdIndex` 亦為連結者另一案)產出後實際載入,且與給實際位置者逐字相同;I45 斷言 `fdIndex` 之實際位置無法取得時兩者皆依原寫法計算;I46 為分隔字元 `/` 之平台上名稱含反斜線者拋錯而不寫檔、不動既有之產出檔(Windows 以替身執行,其他平台以真實資料夾執行);I49 實測含 `%5C` 之匯入路徑為 Node 所拒收,即 I46 之依據;I47 為懸空連結與實際位置無法取得者;I48 釘住一般資料夾照原寫法列舉.

**測試對照**:`unit-genIndexGuard` I30–I39、I43–I49;示範之產出檔實際匯入得三張表為 `unit-genIndex`.

## R-04 `genIndex` 原子寫入且成功後才報完成

**規則**:產出檔以 wsemi `fsWriteTextAtomic(fpIndex, t, { createParent: false })` 寫入(同夾暫存檔再改名,不留半截檔;`fdIndex` 不存在者已由 R-05 擋下,`createParent: false` 使其於檢查後才消失時失敗而不建出多餘資料夾);**檢查回傳**,經 wsemi `chkFsResult(r, 'failed to write index file')`,失敗即拋固定訊息,原因為系統錯誤者其代碼置於 `code`(不附 `cause`),產出檔之位置為既有資料夾者為 `EISDIR`、為連結者為 `EINVAL`(wsemi 1.9.128 起);`genIndex done` 只在寫入成功後輸出.

**why**:舊版 `writeFileSync` 直接覆寫,中斷留半截檔;失敗路徑上之 `genIndex done` 使呼叫端誤以為完成.

**站點全集**(盤點指令:`git grep -nE 'fs\.writeFileSync\(|fsWriteTextAtomic\(|writeFile\(|chkFsResult\(' -- src`,於 2026-12-29 實跑:2 行命中 `src/genIndex.mjs:222` 寫入、`:223` 檢查)
- 1 站,已套;`genTestdata` 之寫檔由呼叫端提供之 `genModelsByTabs`／ORM 負責,不在本條.

**判準**:指令命中 2 行,每一處 `fsWriteTextAtomic` 其後皆有 `chkFsResult`;I51(目標為資料夾:拋錯而 `code` 為 `EISDIR`,沒有 `cause`,不輸出 done)、I52(成功無暫存殘留)、I53(系統錯誤之 `code`)皆綠.

**測試對照**:`unit-genIndexGuard` I51–I53.

## R-05 寫入目標與入口參數先檢查再動作

**規則**
1. `genIndex` 之 `fdSrc`、`fdIndex`:`chkPath(v, name, { nonBlank: true })`,非空且非純空白字串,無效即拋該函數回傳之 V19 訊息(`invalid fdSrc: must be a non-empty string` 等,訊息不含輸入值);`fdIndex` 另須為既有資料夾(`fsIsFolder(fdIndex, { followLink: true })`,指向資料夾之連結可用),否則拋 `invalid fdIndex: must be an existing folder`,不自動建立;皆先於讀取 `opt`、任何列舉或寫入.
2. `genTestdata` 之 `opt.fdModels`(寫入目標,主控規格之 K3 例外鍵):未給走預設(工作路徑下 `models`),**給了而無效即拒**,以 `rd.strictPath('fdModels', 預設, { nonBlank: true })` 讀取,不退回預設;與 `useGenModels` 之值無關(見 state 之〈已知缺口〉).`genIndex` 之 `opt.fnIndex` 同(2026-12-22 主控複審定案:退回預設會覆寫既有之 `index.mjs`;`I62`),並加 `segment: true`:須為單一檔名,不得以路徑分隔、`..` 或絕對路徑寫到 `fdIndex` 之外(`I63`);Windows 不允許之檔名(尾端為點或空白、含禁用字元、保留裝置名)於各平台皆拒.
3. `build` 之 `params`:`isPlainObj` 檢查,非一般物件(含未給)拋 `invalid params: must be a readable object`,先於讀 `opt` 與解構;其後 `keyTable`、`settings` 無效時拋 `invalid params.keyTable: must be a non-empty string`、`invalid params.settings: must be a non-empty object`(V19 格式,不回顯傳入值).

**站點全集**(盤點指令:`git grep -nE 'chkPath\(|strictPath\(|isPlainObj\(|fsIsFolder\(' -- src`,於 2026-12-29 實跑:6 行命中——`src/build.mjs` 一、`src/genIndex.mjs` 四(`chkFd`、`getFdList`、`fdIndex` 之既有資料夾、`fnIndex`)、`src/genTestdata.mjs` 一;須為 6)
- `genIndex.mjs:45` 之 `chkPath` 在 `chkFd` 內,經 `genIndex.mjs:144`、`:145` 兩處呼叫(fdSrc、fdIndex);共 5 個檢查點,均已套.另 1 行為 `genIndex.mjs:54` 之 `getFdList`,用於選取列舉位置(R-03 第 5 點),不是檢查點.

**判準**:指令命中 6 行;I40–I42、I50(`fdIndex` 不存在、為檔案、為懸空之目錄連結,且 `fdSrc` 亦不存在時訊息仍為 `fdIndex`)、I62–I63、T20、T30、U10–U11、U21–U23 皆綠.

**測試對照**:`unit-genIndexGuard` I14、I40–I42、I50、I62–I63;`unit-genTestdataTarget` T20、T30;`unit-buildGuard` U10–U11、U21–U23.

## R-06 三支函數之 `opt` 皆經 `getOptReader` 讀取

**規則**
1. `genIndex`、`genTestdata`、`build` 以 `getOptReader(<標籤>, opt)` 取得 `rd`,選項經 `rd(key, 預設, 檢查, 描述, 預設描述)` 讀取(寬鬆:無效即用預設,`opt.debug === true` 時警告);寫入目標類之鍵走 `rd.strictPath`(R-05);不直接解構 `opt`、不以 `||`／`??` 補預設.對外之預設值、簽章與一般輸入之行為不變.`build` 之 `params` 選填鍵(`tableNameCht`、`tableNameEng`、`parser`、`funNew`、`ext`)同為寬鬆:未給與無效(含空字串、空物件)皆用預設,JSDoc 寫「未給或不是…時」,不只寫「未給時」.
2. 讀取次序:必要參數與給了而無效即拒之鍵先判,寬鬆鍵(以 `rd(…)` 讀取者)後讀.寬鬆鍵之警告每行程只輸出一次,先讀時會由拋錯之呼叫用掉,其後真正套用預設之呼叫反而不警告.

| 函數 | 次序(由先至後) |
|---|---|
| `genIndex` | `fdSrc`、`fdIndex`(拒) → `opt` 本身與 `fnIndex`(拒) → `fpBuild`、`useCreateStorage`(警告) → 列舉、表名、根不同、名稱含反斜線、寫檔(拒) |
| `genTestdata` | `ds`(拒) → `opt` 本身與 `fdModels`(拒) → `ds` 之鍵與 `keyTable`(拒) → `wo` 逐表(拒) → `useGenModels`、`genModelsByTabs`(警告) → `useGenModels` 為 `true` 而 `genModelsByTabs` 不是函數(拒) → 產生模型、寫入 |
| `build` | `params`、`keyTable`、`settings`(拒) → `useCreateStorage`(警告) |
| `getItemsFail` | 沒有 `opt`,不拋錯 |

- 刻意不改:`genIndex` 列舉之後才得知者(資料夾內容、寫檔)與 `genTestdata` 之 `genModelsByTabs` 不是函數者,仍在警告之後.前者不是參數之檢查,後者之拒絕即由該鍵取預設而來,警告為其說明.

**站點全集**(盤點指令:`git grep -nE 'getOptReader\(' -- src` 命中 3 行(各檔 1 行),且 `git grep -nE '\} = opt\b|\bopt\.[A-Za-z]+ *(\?\?|\|\||===|!==)|get\(opt,' -- src` 命中 0 行;於 2026-12-31 實跑:3 行與 0 行;次序:`git grep -nE '\brd(\.strictPath)?\(|chkKeyTables\(ds|chkWoByTabs\(ds|throw new Error' -- src/genIndex.mjs src/genTestdata.mjs src/build.mjs` 逐檔對照上表)
- `src/genIndex.mjs:162`、`src/genTestdata.mjs:95`、`src/build.mjs:152`:3 站,均已套.

**判準**:兩條指令之命中數如上;I60–I61、I64、T40–T42、T62、U12、U27–U28、U30–U33 皆綠.

**測試對照**:`unit-genIndexGuard` I60–I61;`unit-genTestdataTarget` T40–T42;`unit-buildGuard` U27–U28(`params` 之選填鍵)、U30–U33;讀取次序為 `unit-genIndexGuard` I64、`unit-genTestdataModels` T62、`unit-buildGuard` U11–U12.

## R-07 `getItemsFail` 只認 `ok === 1` 且筆數須與輸入相符

**規則**(供 ORM 寫入函數之呼叫端使用;第 1 至 4 點為對外契約,變更前須確認全部使用端)
1. 逐筆判定:`data` 之每一筆,`rs` 之同位置須為物件且 `ok === 1` 才算成功;`ok` 為其他值或型別、缺 `ok`、不是物件、該位置沒有結果者皆列為失敗.`rs` 不是陣列時 `data` 全部列為失敗.`ok: 1`、`n: 0`(主鍵未命中)不是失敗.
2. 期望筆數:`data` 為陣列者取其長度(空元素亦計,`[{}]` 為 1),為非空物件者 1,其他(`undefined`、`null`、`{}`、非物件)為 0.故 `getItemsFail([], [])` 為 `[]`.
3. 結果多於輸入:多出者 `ok === 1` 不列,否則列出而 `id` 為 `undefined`.本函數回答「哪幾筆輸入沒有確認寫入」,輸入皆已確認者不因多出之成功結果而列失敗.
4. 回傳 `{ k, id, err }`,依 `k` 遞增.`err` 恆為字串:ORM 附非空字串者用原值(不是陣列時取 `rs.err`);否則 `ok === 0` 者為 `''`,其餘為 `invalid result: must be an object with ok 1 or 0`,`rs` 不是陣列者為 `invalid results: must be an array of the same length as data`.
5. 本函數不遮罩 `err`,由輸出端處理(R-08).
6. `data` 與 `rs` 是否為陣列以 `Array.isArray` 判定,不用 wsemi `isarr`(依 `Symbol.toStringTag` 之標籤判定).偽造陣列標籤之 `data` 為單一物件(1 筆),不讀其 `length`;偽造陣列標籤之 `rs` 不是陣列,`data` 全部列為失敗.`isarr` 只用於認出這類物件(其不為陣列而 `isarr` 成立,`isobj` 與 `iseobj` 則不認得).

**why**:w-orm 系列規格 T2 定逐筆函數恆回傳與輸入等長之陣列,T4 定 `ok` 只有 1 與 0.不合者無法確認已寫入,只看 `ok === 0` 時會把空回傳、缺筆、`ok: false` 當成全部成功.以標籤判定陣列時,筆數由該物件之 `length`(或其 getter)決定,為 0 即得 0 筆失敗.

**站點全集**(盤點指令:`git grep -nE '^[^*]*getItemsFail\(' -- src`,於 2026-12-29 實跑:2 行命中 `src/build.mjs:242` 呼叫、`src/getItemsFail.mjs:56` 定義;`git grep -nE '^[^/*]*(isarr\(|Array\.isArray\()' -- src`,同日實跑:5 行命中——`Array.isArray` 為 `src/build.mjs:214`、`src/getItemsFail.mjs:63`、`:68`,`isarr` 為 `src/build.mjs:217`、`src/getItemsFail.mjs:64`)
- 呼叫端 1 站,傳入呼叫 `save` 前所取之各筆(R-08 第 4 點),已套.
- 判定陣列 3 站皆為 `Array.isArray`;`isarr` 2 站皆只在已知不是陣列時使用,已套.

**判準**:`src` 內判定 ORM 逐筆結果者皆經本函數,`git grep -nE '\bok *(===|!==|==|!=)|\.ok\b' -- src` 只命中 `src/getItemsFail.mjs`;G01–G33、S33、S34 皆綠.

**測試對照**:`unit-getItemsFail` G01–G12、G20–G29、G30–G32(偽造或改過之標籤,`length` 之 getter 執行 0 次)、G33(`[{}]`);`unit-funTestAndSave` S33、S34.

## R-08 `funTestAndSave` 之檢查次序、失敗與遮罩

**規則**
1. 檢查皆先於 `funTest`、`createStorage`、`save`,次序為:`wo` 為非空物件 → 含該資料表 → 該表有 `save` 函數 → `useCreateStorage` 為真者有 `createStorage` 函數;無效即 reject 固定訊息.四項皆在同一函數 `chkWo` 內,`genTestdata` 亦以它先檢查全部資料表(R-09 第 4 點),不另寫一份.
2. `funTest` 拋錯或 reject:原值先經 `maskDiagErr`,訊息 `failed to run funTest of table[表]: 原訊息`、`cause`、`code` 皆取自遮罩後之結果.`code` 只帶非空字串,不從 `cause` 取,不轉換型別;原錯之訊息為空時依序改用 `code`(非空字串)與 `name`(非空字串且不為 `Error`);皆無者與拋出不是錯誤也不是字串之值者為 `unknown error`.
3. `funTest` 之回傳一律 `await`,不先以 `ispm` 判定(`ispm` 只認標籤為 Promise 者與具 `then` 方法之函數;具 `then` 方法之一般物件或類別實例不等待時,該物件本身會被當成一筆資料寫入);其失敗同第 2 點.`funTest` 須回傳(或 resolve)陣列或物件;`[]` 與 `{}` 為沒有測試資料,resolve `undefined` 且不呼叫 `createStorage`、`save`.是否為陣列以 `Array.isArray` 判定,偽造陣列標籤之物件為單一物件(R-07 第 6 點);單一物件是否為空以 `iseobj` 判定,不用 `size`(有值為 0 之 `length` 欄時得 0).
4. 寫入結果經 `getItemsFail`(R-07)判定.應有之各筆於呼叫 `save` 前取淺複本(陣列依 `length` 逐一取出,不用展開或 `slice`:兩者分別依陣列之迭代器與 `constructor`,被覆寫時所得筆數可能少於實際),`save` 收到者與 resolve 者仍為 `funTest` 之原參照.`save`、`createStorage` 本身之 reject 原錯外拋.
5. 有失敗者 reject,清單為有效之 JSON,每筆為 `{ k, id, err }`,至多 10 筆,逾者接 `, ... (總數 in total)`.`id` 與 `err` 先逐值遮罩再序列化,不得對序列化後之文字遮罩:`err` 經 `maskDiagText`;`id` 取其 JSON 資料後經 `maskDiagCopy`(以鍵名判定之遮罩有效),`bigint` 轉為字串,無法序列化者(循環、`toJSON` 拋錯等)該筆不列 `id`,不改拋原生錯誤,不帶出其所拋之文字.`id` 與 `err` 各至多保留 1000 字元,逾者各自截短後另接 `...`(同 wsemi `strTruncate`、`maskDiagText` 之 `maxLen`,不含 `...`;公開文件照此寫明).`err` 內之多層 JSON(JSON 內又含經跳脫之 JSON)由 `maskDiagText` 整段遮罩各層之密碼(wsemi 1.9.126 起;含引號、反斜線之密碼亦同),本套件不另寫遮罩.
6. 不輸出 console:`wo` 可能含連線資訊,錯誤已由 reject 表達.

**why**:逐一對應之舊行為——缺 `save` 時為原生 `TypeError` 且 `funTest` 已執行;錯誤只剩文字;漏寫 `return` 靜默不寫入而回報成功;沒有該表時把含連線帳密之 `wo` 印出.遮罩之樣式看引號與跳脫,對序列化後之文字遮罩時遮不到巢狀 JSON 與含引號之密碼,未閉合之引號會吞掉其後各筆,過長之一筆使後面各筆與結尾被截去.`save` 逐筆取出傳入之陣列時,事後才取之筆數為 0 而當成全部成功.各位址皆連線失敗之錯誤,訊息為空而原因只在 `code`.

**站點全集**(盤點指令:`git grep -nE '^[^*]*(throw |maskDiag(Err|Text|Copy)\()' -- src/build.mjs`,於 2026-12-29 實跑:13 行命中——`build` 之參數檢查 3、`funTestAndSave` 之檢查 4、`funTest` 之錯誤 1 與回傳 1、寫入結果 1、遮罩 3(`:37` 原錯、`:65` `id`、`:76` `err`);`git grep -nE '^[^/*]*console\.' -- src/build.mjs` 命中 0 行;`git grep -nE '\bispm\(|await ' -- src`,同日實跑:7 行命中,皆為 `await`——`src/build.mjs` 之 `:207` `funTest`、`:231` `createStorage`、`:239` `save`,`src/genTestdata.mjs` 之 `:40`、`:99`(模型)與 `:104`、`:111`(逐表寫入);`ispm` 0 處)

**判準**:兩條指令之命中數如上;S10–S54、B01–B09 皆綠.

**測試對照**:`unit-funTestAndSave` S10–S15(檢查)、S20–S26(`funTest` 之錯誤,S25、S26 為空訊息之改用)、S30–S34(回傳)、S35–S38(具 `then` 方法之物件:成功、失敗、resolve 無效值,以及含 `then` 欄而其值不是函數之資料)、S40–S49(寫入結果,S46–S48 為 `save` 改動傳入者,S49 為陣列之迭代器或 `constructor` 被覆寫者)、S50–S54(清單之遮罩、截短與 `id`);`unit-build` B01–B09.

## R-09 `genTestdata` 之等待與 `ds`、`wo` 檢查

**規則**
1. `ds` 須為物件(`isobj`),否則 reject `invalid ds: must be an object`,先於讀取 `opt`、產生 models 與任何寫入(`ds` 與 `opt` 皆無效時訊息為 `ds` 者,T52);`{}` 代表沒有資料表,照常完成.`import * as ds` 所得之命名空間物件不收,須傳預設匯出.`ds` 之各鍵(由 `genIndex` 產生者即定義檔之檔名)須與該表之 `keyTable` 相同,不同即 reject `invalid ds: must use the keyTable of each table as its key, but not for table[<表名>, ...]`(列出全部不同之鍵),先於 `wo` 之檢查、呼叫任何函數與任何寫入:產生 models 以 `ds` 之鍵為表名而寫入以 `keyTable` 為表名,兩者不同時指到不同之資料表.沒有 `keyTable` 之自製項目無從比對,不檢查;沒有 `funTestAndSave` 之表亦產生 models,故同樣檢查.
2. `opt.genModelsByTabs` 可為同步或非同步,等待其完成才印 `genModels done` 並寫入第 1 張表;失敗即原錯外拋,不寫入任何表,不印任一 done.
3. 依 `ds` 之鍵序逐表處理,任一表失敗即停止並 reject,不回滾先前之表;沒有 `funTestAndSave` 者略過.不處理同時執行之互斥,列於 README 與 JSDoc 之限制.
4. `wo` 於產生 models 與寫入第 1 張表之前,依 `ds` 之鍵序逐表檢查;任一表不符即 reject(訊息同 `funTestAndSave`,R-08 第 1 點),不產生 models、不執行任一表之 `funTest`、不寫入.
   - 檢查用 `build` 附於 `funTestAndSave` 之 `chkWo`(不可列舉,鍵為 `Symbol.for('w-data-collector chkWo')`,定義於 `src/_keyChkWo.mjs`):該表是否須有 `createStorage` 只有 `build` 知道.
   - 鍵與用法(`chkWo(wo)` 同步檢查,不符即拋錯)為跨版本之約定,不可改:收集物件匯入 `src` 之 `build`,而 `genTestdata` 可能取自 `dist`,兩者之模組實例不同,故不用 `WeakMap` 或一般之 `Symbol`.
   - 沒有 `funTest` 之表不檢查;自製之 `funTestAndSave`、舊版 `build` 所產生者沒有 `chkWo`,無從得知其所需之介面,照舊於輪到該表時由其自行檢查.

**why**:不等待時,模型檔產生失敗仍回報成功並已寫入資料,且留下未處理之 rejection;`ds` 不是物件時沒有鍵可列舉,什麼都沒寫而回報成功;`wo` 輪到該表才檢查時,模型檔已產生、排在前面之表已寫入,修正 `wo` 後重試會多出資料列(每次產生新主鍵者).

**站點全集**(盤點指令:`git grep -nE '^[^/*]*genModels(ByTabs)?\(' -- src`,於 2026-12-31 實跑:3 行命中 `src/genTestdata.mjs` 之 `:37` 定義、`:52` 與 `:117` 呼叫;兩處呼叫皆須有 `await`;`git grep --untracked -nE '^[^/*]*(KEY_CHK_WO|chkWo(ByTabs)?\()' -- src`,同日實跑:10 行命中——`src/_keyChkWo.mjs` 二、`src/build.mjs` 之 `:24` 匯入、`:204` 自行檢查、`:253` 附上,`src/genTestdata.mjs` 之 `:11` 匯入、`:27` 定義、`:29` 取得、`:31` 執行、`:107` 呼叫,最後者須先於 `:117`;`git grep -nE '^[^/*]*chkKeyTables\(' -- src`,同日實跑:2 行命中 `src/genTestdata.mjs` 之 `:15` 定義、`:104` 呼叫,後者須先於 `:107`)

**判準**:指令命中如上且呼叫皆有 `await`;T01–T02、T50–T64 皆綠.

**測試對照**:`unit-genTestdataModels` T50–T56、T57(`wo` 不符之 8 種形式)、T58(不須檢查者)、T59(自製者)、T60(兩份套件)、T61(鍵之約定)、T62(次序)、T63(`ds` 之鍵與 `keyTable` 不同)、T64(同前與 `wo`、`opt.fdModels` 之先後);`unit-genTestdata` T01–T02.

## R-10 以外來之鍵名取值時用陣列路徑

**規則**:欄名與資料表名由使用端決定,可含 `.`(如 `PM2.5`);以 lodash `get` 取值時路徑寫陣列 `[鍵名, 'name']`,不以模板字串組 `鍵名.name`.

**why**:路徑字串之 `.` 會被當成層級,`kpHead`、`kpType` 靜默缺該欄,或取到另一欄之巢狀值;`genTestdata` 靜默略過該表.

**站點全集**(盤點指令:`git grep -nE 'get\([^,()]+, \[' -- src`,於 2026-12-29 實跑:7 行命中——`src/build.mjs` 四、`src/genTestdata.mjs` 二、`src/getItemsFail.mjs` 一;`git grep -nE 'get\([^)]*`' -- src` 命中 0 行)

**判準**:兩條指令之命中數如上;U24、U25、T54 皆綠.

**測試對照**:`unit-buildGuard` U24、U25(取不到者不列入);`unit-genTestdataModels` T54.

## R-11 以外來之鍵名寫入普通物件時須成為自有鍵

**規則**
1. 欄名與資料表名由使用端決定,`__proto__` 亦為合法名稱;以其為鍵寫入普通物件時用 wsemi `setOwnKey(o, k, v)`,不寫 `o[k] = v`.回傳物件仍為一般物件(不改為無原型之物件),名稱不拒收.
2. `genIndex` 之產出檔不匯入 wsemi:表名含 `__proto__` 時,寫入 `ds` 之該列用物件字面值之計算鍵 `ds = { ...ds, [k]: … }`(恆成為自有鍵,可寫、可列舉、可設定),其他情形維持 `ds[k] = …`,使一般輸入之產出逐字元不變.
3. 產出檔只用語法與自己匯入、宣告之名稱(`build`、`cs`、`ds`、`k`),不用任何全域名稱:`Object`、`Reflect` 等皆為合法之表名,有該表時即被其 `import` 遮蔽.全域物件之名稱不列入保留字.

**why**:一般指派 `o['__proto__'] = v` 改到該物件之原型而不產生自有鍵:`ds` 缺該表,`genTestdata` 不寫入該表而仍完成;`kpHead`、`kpType` 與傳入 `genModelsByTabs` 之各表設定缺該鍵.產出檔用 `Object.defineProperty` 時,另有名稱為 `Object` 之表即無法載入.計算鍵每次複製先前各表,只在含 `__proto__` 時產出(500 表約 12 毫秒).

**站點全集**(盤點指令:`git grep -nE '^[^/*]*(setOwnKey\(|defineProperty\(|\[[A-Za-z_$][A-Za-z0-9_.$]*\](:| *=([^=]|$)))' -- src`,於 2026-12-29 實跑:6 行命中——`src/build.mjs:260` `kpHead`、`:264` `kpType`、`src/genTestdata.mjs:35` `tabs`,`src/genIndex.mjs:104`、`:106` 產出碼之兩種寫法,以及 `src/build.mjs:251` 於函數附上固定之鍵〔R-09 第 4 點,不屬本條〕)
- 寫入 4 站(`ds`、`kpHead`、`kpType`、`tabs`),均已套;`:106` 之一般指派只在表名不含 `__proto__` 時產出.
- 刻意不改:`wo` 是否含該表以 wsemi `haskey`(`in`)判定,`wo` 沒有名為 `__proto__` 之表時,reject 之訊息為缺 `save` 函數而不是沒有該表;結果同為 reject,不另處理.

**判準**:指令命中如上,新增之站點不得為 `:106` 以外之一般指派;I06、I07、T56、U26 皆綠.

**測試對照**:`unit-genIndexGuard` I06(實際匯入產出檔)、I07(各全域物件名稱單獨與併 `__proto__` 各實際匯入一次);`unit-genTestdataModels` T56;`unit-buildGuard` U26.
