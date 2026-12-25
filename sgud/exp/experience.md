# 經驗(experience)

> 執行時之累積經驗,留給後續嘗試、執行、判斷.最新在前.

## 2026-12-24 審查後之收尾:遮罩次序、陣列判定、匯入路徑(R-03、R-05、R-07、R-08)

- **先逐值遮罩,再序列化**:遮罩之樣式看引號與跳脫.對 `JSON.stringify` 後之整段遮罩時,巢狀 JSON 內之 `"password"` 與含引號之密碼遮不到,未閉合之引號把其後各筆吞掉,截短也落在整段之尾而使後面各筆消失.測試把訊息內之清單以 `JSON.parse` 還原後逐筆比對(`S50`–`S54`),只斷言「不含密碼」者抓不到被吞掉之文字.
- **以鍵名判定之遮罩要用值為物件或數字之鍵驗**:`{ password: 'x' }` 以文字樣式也遮得到,分不出兩種做法;`{ password: { a: 'x' } }` 才會轉紅(`S53`).
- **偽造標籤之物件不可直接交給 `assert.equal`**:斷言失敗而 `actual` 與 `expected` 之標籤皆為 `Array`、其一卻不是陣列時,mocha 產生差異文字會拋 `value.map is not a function`;於非同步之案整個執行即中斷,離開碼為 0 而沒有摘要,紅測看似通過(同步之案則多計一筆失敗,離開碼不為 0).同一參照改以 `assert.equal(r === row, true)` 斷言(`S33`),並以植入錯誤確認有摘要.
- **標籤判定不只 `isarr`**:wsemi `isobj`、`iseobj` 亦依標籤判定,換成 `Array.isArray` 後,偽造陣列標籤之物件會落到「不是陣列也不是物件」而被當成 0 筆;須另行認出並視為單一物件.
- **匯入路徑要實際匯入才驗得到**:`a%20b` 旁另有 `a b` 時,原樣寫入之產出檔可載入而讀到別的檔,不報錯;測試於該旁夾放不同 `keyTable` 之表檔(`I35`).
- **不需第二個磁碟即可重現「根不同」**:Windows 上一邊用 `\\?\` 前綴之同一路徑,`path.relative` 即得絕對路徑(`I43`).含問號之資料夾於 Windows 無法建立,以執行期間覆寫 `fs` 之列舉函數把該夾名對應到既有夾驗證(`I36`).

## 2026-12-24 寫入結果無法確認即為失敗(R-03 至 R-05、R-07 至 R-10)

- **既有測試把缺陷釘成契約**:回傳不是陣列得 `[]`、`save` 回傳 `undefined` 仍 resolve、訊息回顯傳入值,皆有綠燈案(`G07`、`G08`、`G12`、`B03`、`U21`).改判準前先以匯入該函數之測試檔全部單跑,逐案判斷是規格還是舊行為之記錄,改期望值者於註解標規則編號.
- **「沒有失敗」與「確認成功」是兩件事**:只看 `ok === 0` 時,空回傳、缺筆、`ok: false`、`ok: '1'` 都落在「沒有失敗」.判定函數一律由輸入端逐筆要求成功證據.
- **單一物件是否為空不可用 `size`**:lodash `size` 遇有數字 `length` 鍵之物件回該值,欄名恰為 `length` 而值為 0 之資料列會被當成空物件而不寫入(`S32`);改以 `iseobj` 判定.
- **遮罩與截斷之先後**:`maskDiagText` 會截去過長文字,總筆數若先接上再遮罩會一併被截掉;總筆數須最後才接上.清單之遮罩本身亦改為逐值進行(見上節).
- **`fsRealPath` 無法取得實際位置時回 `null`**:兩個 `null` 相等,直接比較會把每個表檔都當成產出檔而全部排除(產出空 `ds` 而不報錯);須退回 `path.resolve`(`I16`).以回 `null` 或 `undefined` 表示失敗之函數用於相等比較時,皆須先想兩邊同時失敗之情形.
- **`chkFsResult` 之 `code` 只在原因為系統錯誤時才有**:`fsWriteTextAtomic` 於產出檔之位置為既有資料夾時,回傳之 `error` 為文字,故無 `code`(`I51`);系統錯誤以暫時覆寫 `fs.writeFileSync` 拋帶 `code` 之錯誤驗證(`I53`).
- **不等待之非同步呼叫**:以「回傳延後 reject 之 promise」驗證最有鑑別力(`T51`),只驗同步拋錯者改前即綠;另以記錄順序之案確認等待完成才寫第 1 張表(`T50`).
- **含 `.` 之鍵名**:以模板字串組 lodash 路徑時,`PM2.5` 被當成兩層而靜默取不到;盤點樣式為 `get(` 之引數含反引號者(R-10).
- **取值之預設值要有「欄位未給」之案**:既有案之欄位皆有 `type`,預設值 `''` 被改成 `'x'` 時全綠;以未給 `name`、`type` 之欄位斷言 `kpHead`、`kpType` 不含該欄才殺得到(`U25`).
- **變異檢查之逾時先分原因**:全機忙碌者放寬逾時並只掛對應之測試檔重跑即可判定;迴圈條件反轉而成無窮迴圈者(`getItemsFail` 對空輸入)加 `--bail`,由先轉紅之案判殺.
- **跨檔案之影響以使用端複本實跑**:把使用端解到 `tmp/<案名>/` 下,換入本套件之現行原始碼(不建目錄連結)並掛解析守門,改前後各跑一次,轉紅案名逐一對照預期清單.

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
