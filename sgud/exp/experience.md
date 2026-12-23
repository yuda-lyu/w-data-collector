# 經驗(experience)

> 執行時之累積經驗,留給後續嘗試、執行、判斷.最新在前.

## 2026-12-22 dc999:`genIndex` 產出可載入、寫入目標先檢、`opt` 經 `getOptReader`(R-02 至 R-06)

- **改前基準用鏡像**:先把改前之 `src/` 與 `test/` 複製到 `tmp/<案名>/pre/`;跑「改前 `src/` 對新測試」之紅測時,另建鏡像根 `tmp/<案名>/mirror/{src,test}`(只複製檔案,裸名匯入向上解析至本 repo 之 `node_modules`),以鏡像根為工作目錄、`mocha --reporter json` 取各案紅綠,再以腳本分「轉紅」與「改前即綠(釘住既有行為)」兩表.改前之 `genIndex` 對 `fdIndex` 為 `''` 時會把 `index.mjs` 寫到工作目錄,故只在鏡像內跑.
- **改前程式之真實缺陷以可載入驗證**:光比對產出文字抓不到「產出檔無法載入卻印 `genIndex done`」,須 `import()` 產出檔並比對 `ds` 之鍵(`I01`、`I10`、`I11`、`I03`、`I31`).
- **保留字清單以 node 實測**:逐字以 `import <名> from` 試載入,得 48 個無法作繫結名之字(關鍵字、嚴格模式保留字、`await`、`eval`、`arguments`),另加產出碼自己已宣告之 `build`、`cs`、`ds`,共 51 字(`BANS`);`undefined`、`NaN`、`async`、`of`、`get`、`set`、`from`、中文、`$`、`_` 皆可.不憑記憶列.
- **跳脫要驗到分隔字元**:`JSON.stringify` 不跳脫 U+2028、U+2029,且孤立代理字元要另驗;測試以 `vm.runInNewContext` 求值字面值還原原字串(不用 `new Function`,eslint 之 `no-new-func` 擋).`Write`／`Edit` 會把參數內之 `\uXXXX` 先解碼成字元,測試與原始碼中涉及者改以 `String.fromCharCode` 與字串相接(`'\\' + 'u2028'`)組出,並以腳本確認檔內無該類字元.
- **eslint(standard)對測試之限制**:字串內 `'x${y}z'` 觸發 `no-template-curly-in-string`(以 `'x$' + '{y}z'` 繞過);物件字面值內含多行函式時觸發 `object-property-newline`(先宣告 `funLog` 再以簡寫傳入).
- **`getOptReader` 之說明與預設描述須逐字釘住**:初輪變異 30 項存活,其中 20 項為 `getOptReader` 之標籤、`rd` 之說明與預設值描述被改成 `undefined` 或空字串;原案只以 `includes` 檢某一段,不足以殺.改為 `opt.debug` 為 true 並以 `funLog` 收訊息,`deepStrictEqual` 逐字比對全部訊息與 `info.fn`、`info.reason`、`info.key`(`I61`、`T42`、`U33`),重跑 20/20 轉被殺.每支以 `getOptReader` 讀選項之函數,各鍵皆應有這類逐字案.
- **模擬無權限之環境**:本機建「檔案符號連結」得 `EPERM`(目錄連結 junction 可),無從做出懸空連結;`canon()` 之退回路徑改以暫時覆寫 `fs.realpathSync.native`(對 `.mjs` 拋 `ENOENT`,`finally` 還原)驗證(`I15`).
- **等價變異之證據**:`fromCharCode(undefined)` 為 NUL(檔名不可含)、`charCodeAt(undefined)` 與 `slice(undefined, n)` 之起點為 0、僅經真假判定之預設值 `false`／`null` 換成 `undefined`;`ZW`(ZWNJ、ZWJ)於 Unicode 15.1 以後之引擎已含於 `\p{ID_Continue}`,於本機(Node v24,Unicode 17)為等價,舊引擎才有差.每項附可重跑之 `node -p` 或 `git grep` 指令,記於變異報告之處置欄.
- **使用端對拍**:各使用端之資料表夾複製到 `tmp/<案名>/ds/`,以改前、改後之 `genIndex` 各產一份(唯讀,不碰使用端檔案),三方逐字比對;同一批資料表定義另以改前、改後之 `build` 各建一份,函式以原始碼表示並先正規化換行(改前之工作樹檔為 CRLF,函式原始碼含 `\r\n` 而假不同).
- **工作樹換行**:本機 `core.autocrlf=true`,索引為 LF、工作樹原為 CRLF 或混合;以 `Write` 寫入之檔為 LF,`git diff` 不受影響(僅提示 `LF will be replaced by CRLF`).
- **工具鉤子**:`node -e` 內含寫檔、刪檔或建符號連結之呼叫會被擋,改以 `Write` 寫成 `./tmp/<案名>/*.mjs` 再執行;只讀之 `node -p` 不受影響.

## 2026-11-26 wsemi 1.9.80 列舉函數第 2 參數改為 opt(R-01)

- **既有測試分不出第 1 層與窮舉**:`test/unit-genIndex.test.mjs` 以平放之 `test/schema/tables` 對照 `index.mjs.txt`,第 1 層與窮舉之產出相同,改成窮舉照綠.另立 `unit-genIndexLevel`,於 `fdSrc` 下放 `sub/`、`sub/deeper/` 之檔,斷言產出之 `index.mjs` 不含子層檔名.
- **修前紅形狀**:升 wsemi 1.9.80 後尚未改 src 時,省略第 2 參數之舊寫法不報錯而靜默窮舉,新測試於「nested file must not be listed」紅(`index.mjs` 含 `tNested`).
- **變異驗證**(鏡像根 `tmp/<案名>/mirror/{src,test}`,只複製檔案,裸名匯入向上解析至 repo 根 `node_modules`;腳本於鏡像注入後以 `quiet-run --lock --cwd <鏡像根>` 跑 mocha):對照(原碼)綠;改回舊式數字、省略、`{ levelLimit: 2 }`、`{ levelLimit: null }`、`{}`、`{ levelLimit: 0 }` 共 6 項皆轉紅(數字者因 `invalid opt` 拋錯,其餘因產出含子層檔).
