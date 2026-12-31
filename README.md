# w-data-collector
An collector for data.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-data-collector.svg?style=flat)](https://npmjs.org/package/w-data-collector) 
[![license](https://img.shields.io/npm/l/w-data-collector.svg?style=flat)](https://npmjs.org/package/w-data-collector) 
[![npm download](https://img.shields.io/npm/dt/w-data-collector.svg)](https://npmjs.org/package/w-data-collector) 
[![npm download](https://img.shields.io/npm/dm/w-data-collector.svg)](https://npmjs.org/package/w-data-collector) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-data-collector.svg)](https://www.jsdelivr.com/package/npm/w-data-collector)

## 定位
依資料表定義產生收集物件與測試資料之工具

## 何時用 / 不適用
- 適用:各資料表以一表一檔之 `*.mjs` 定義,要由資料夾產生單一收集物件(`genIndex`;各表附 `keys`、`kpHead`、`kpType`)
- 適用:依各表定義之 `funTest` 產生測試資料並逐表寫入(`genTestdata`;ORM 物件由呼叫端提供,任一筆寫入失敗即拋錯)
- 適用:自 w-orm 系列 `save`、`del` 之逐筆回傳取出失敗筆(`getItemsFail`)
- 不適用:資料庫之讀寫本身,請用 w-orm 系列(例如 w-orm-mongodb、w-orm-reladb、w-orm-lmdb、w-orm-lowdb)
- 不適用:網頁抓取(本套件之 collector 指彙整資料表定義),請用 w-fetch-web 或 w-playwright;抓取後之去重與分階段處理請用 w-data-pipeline

## API 一覽
<!-- wpt:api:start -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| WDataCollector.build | params, params.keyTable, params.settings, [params.tableNameCht], [params.tableNameEng], [params.parser], [params.funNew], [params.funTest], [params.ext], [opt], [opt.useCreateStorage], [opt.debug], [opt.funLog] | 由資料表定義物件產生資料表收集物件之單一資料表項目 |
| WDataCollector.genIndex | fdSrc, fdIndex, [opt], [opt.fpBuild], [opt.fnIndex], [opt.useCreateStorage], [opt.debug], [opt.funLog] | 由各資料表定義*.mjs檔產生資料表收集物件ds |
| WDataCollector.genTestdata | ds, wo, [opt], [opt.useGenModels], [opt.genModelsByTabs], [opt.fdModels], [opt.debug], [opt.funLog] | 由資料表收集物件ds與資料表控制物件wo產生測試資料，並儲存至資料庫 |
| WDataCollector.getItemsFail | rs, data | 由ORM逐筆函數(save、del)之回傳結果取出失敗者(沒有確認成功者) |

<!-- wpt:api:end -->

## Installation

### Using npm(ES6 module):
```alias
npm i w-data-collector
```

#### Example for genIndex:
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-data-collector/blob/master/gi.mjs)]
```alias
import genIndex from 'w-data-collector/src/genIndex.mjs'

genIndex('./src/schema/tables', './src/schema', {})
// => genIndex done
```

#### Example for genTestdata:
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-data-collector/blob/master/gt.mjs)]
```alias
import genTestdata from 'w-data-collector/src/genTestdata.mjs'
import ds from './index.mjs'
import { woItems } from '../../server/mOrm.mjs'

genTestdata(ds, woItems, {})
// => genTestdata done
```

## 用法
由資料表定義檔產生收集物件,再依各表之 `funTest` 產生測試資料:

```alias
import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import WDataCollector from 'w-data-collector'

//資料表定義檔: 一表一檔, 平放於同一資料夾
fs.mkdirSync('./schema/tables', { recursive: true })
fs.writeFileSync('./schema/tables/users.mjs', `
export default {
    keyTable: 'users',
    settings: {
        id: { name: '主鍵', type: 'STRING' },
        name: { name: '姓名', type: 'STRING' },
    },
    funTest: () => [{ id: 'u1', name: 'Alice' }],
}
`)

//genIndex, 產生收集物件之程式檔 ./schema/index.mjs
WDataCollector.genIndex('./schema/tables', './schema')
// => genIndex done

let { default: ds } = await import(pathToFileURL(path.resolve('./schema/index.mjs')).href)
console.log(ds.users.keys, ds.users.kpHead)
// => [ 'id', 'name' ] { id: '主鍵', name: '姓名' }

//genTestdata, wo 為各資料表之 ORM 物件(實務上以 w-orm 系列套件建立), 此處以記憶體替身示範
let saved = []
let wo = {
    users: {
        save: async (rs) => {
            saved.push(...rs)
            return rs.map(() => ({ ok: 1 }))
        },
    },
}
await WDataCollector.genTestdata(ds, wo)
// => genTestdata done [ 'users' ]
console.log(saved)
// => [ { id: 'u1', name: 'Alice' } ]
```

### 產出檔與選項
- 資料表定義檔之檔名(去副檔名)即 `ds` 之鍵,須與檔內之 `keyTable` 相同;兩者不同時 `genTestdata` 即 reject 並列出表名。
- `genIndex` 之 `opt.fpBuild` 為由產出檔起算之匯入路徑:給相對路徑者以產出檔所在之資料夾為基準,不是工作路徑。例如產出檔為 `./test/schema/index.mjs` 而 `build` 在 `./src/build.mjs` 時,給 `../../src/build.mjs`。使用已安裝之本套件者不需給。
- `genIndex` 之產出檔為 ES 模組,`opt.fnIndex` 須使 Node 視為 ES 模組:副檔名為 `.mjs`,或位於 `package.json` 之 `"type"` 為 `"module"` 之專案內而副檔名為 `.js`。
- `genTestdata` 之 `opt.genModelsByTabs` 以 `(fdModels, tabs)` 呼叫:`fdModels` 為 `opt.fdModels`,`tabs` 為 `{ 表名: settings }`(各表之欄位設定)。
- `opt.debug` 為 `true` 時,為非預期之輸入而改用預設之選項以 `opt.funLog`(預設 `console.warn`)告知,同一鍵於同一行程只告知一次。

### 寫入結果與重試
- 寫入是否成功以 ORM 之逐筆回傳判定:`save` 須回傳與輸入等長之陣列,每筆附 `ok: 1`;缺漏或形狀不對者無法確認已寫入,`funTestAndSave` 與 `genTestdata` 即 reject 並列出未確認之筆。
- `genTestdata` 於產生模型檔與寫入任一表之前先檢查 `wo`:`ds` 內有 `funTest` 之每一張表都須在 `wo` 內且有 `save` 函數(產出檔之 `useCreateStorage` 為 `true` 者另須有 `createStorage` 函數),任一表不符即 reject 而整批不寫入;沒有 `funTest` 之表不須在 `wo` 內。`ds` 內之 `funTestAndSave` 為自製者(不是由 `build` 產生)不先檢查,於輪到該表時由其自行判定。
- `genTestdata` 依 `ds` 之鍵序逐表寫入,任一表失敗即停止:先前之資料表已寫入而不回滾,其後之資料表不寫入。
- 失敗後之重試:`funTest` 每次產生相同主鍵者可直接重試(依主鍵覆寫);每次產生新主鍵者重試會多出資料列,須先清空已寫入之資料表。`save` 整批 reject 或回傳缺漏時,可能已有部分或全部寫入,須重新讀取才能確認。
- 失敗訊息內之憑證以 `***` 取代(含 ORM 之 `err` 為多層 JSON 文字時內層之密碼);憑證依鍵名與常見寫法辨識,其他寫法者不保證遮蔽。
- 不處理同時執行:兩個 `genTestdata` 同時對同一資料庫執行時不互斥,由使用端避免。

## Breaking changes
以下自晚於 1.0.118 之版本起:

| 項目 | Before | Now | What to do |
| --- | --- | --- | --- |
| `genTestdata`:`ds` 之鍵與該表之 `keyTable` 不同 | 不報錯;產生模型檔時以 `ds` 之鍵為表名,寫入時以 `keyTable` 為表名,兩者指到不同之資料表 | reject `invalid ds: must use the keyTable of each table as its key, but not for table[...]` 並列出表名,先於呼叫任何函數與任何寫入 | 資料表定義檔之檔名改為與檔內之 `keyTable` 相同,再重新產生 `index.mjs` |
| `genIndex`:分隔字元為 `/` 之平台(如 Linux、macOS)上,由 `fdIndex` 至資料表定義檔之路徑內有資料夾名稱含反斜線 | 反斜線寫為 `%5C`,產出檔無法載入(Node 不收含 `%5C` 之匯入路徑),仍輸出 `genIndex done` | 拋 `invalid fdSrc: must not require an import path with a folder name containing a backslash` 且不寫檔 | 改資料夾之名稱 |
| `genIndex`:名稱為 `*.mjs`、`*.js` 之非一般檔(具名管道、socket 等)與所指之檔不存在之連結 | 列入,產出檔於載入時停住或失敗 | 不列入;指向一般檔之連結照常列入 | 要列入者改放一般檔 |

以下自晚於 1.0.117 之版本起:

| 項目 | Before | Now | What to do |
| --- | --- | --- | --- |
| `genTestdata`:`wo` 不符(不是物件、缺某張有 `funTest` 之表,或該表缺 `save` 等函數) | 輪到該表時才 reject:`opt.genModelsByTabs` 已執行,排在前面之表已寫入 | 於產生模型檔與寫入任一表之前檢查全部待寫入之表,任一表不符即 reject(訊息不變)而整批不寫入 | `wo` 備齊 `ds` 內每一張有 `funTest` 之表;只要寫入部分表者,改傳只含這些表之 `ds` |
| `genTestdata`:`wo` 與 `opt.genModelsByTabs` 皆無效 | reject 後者之訊息 | reject `wo` 之訊息 | 比對訊息者改字 |
| `genIndex`:含名稱為 `__proto__` 之資料表時之產出檔 | 以 `Object.defineProperty` 寫入各鍵;另有名稱為 `Object` 之資料表時產出檔無法載入 | 寫入各鍵之該列改為 `ds = { ...ds, [k]: … }`,與名稱為全域物件之名稱者並存時亦可載入;其他產出檔逐字元相同 | 兩表並存者重新產生 `index.mjs` |

另修正:

- `genIndex`:`fdSrc` 與 `fdIndex` 指同一資料夾而 `fdIndex` 為目錄連結,且作業系統不允許取得檔案之實際位置時,前次之產出檔被當成資料表而匯入自身。
- `genIndex`、`build`、`genTestdata`:`opt.debug` 為 `true` 時,因必要參數或 `opt.fnIndex`、`opt.fdModels` 無效而拋錯之呼叫,不再先輸出其他選項之警告(同一警告每行程只輸出一次,原本會使其後有效之呼叫不再警告)。

以下自晚於 1.0.116 之版本起:

| 項目 | Before | Now | What to do |
| --- | --- | --- | --- |
| `funTestAndSave`:`funTest` 回傳具 `then` 方法而不是 Promise 之物件(如查詢建構器) | 不等待,該物件本身被當成一筆資料交給 `save` | 等待其完成,以所 resolve 之陣列或物件寫入;其失敗時同 `funTest` reject 之處置 | 無;已自行 `await` 後才回傳者不受影響 |
| `genIndex`:`fdSrc` 本身為目錄連結 | 拋 `invalid fd: must be an existing folder` | 照常列舉所指之資料夾,產出檔與給實際位置者相同 | 以拋錯擋下目錄連結者改為自行檢查 |
| `genIndex`:資料表名稱為 `__proto__` | 產出之 `ds` 沒有該鍵,`genTestdata` 不寫入該表而仍完成 | 成為 `ds` 之鍵並照常寫入;只有含此名稱之產出檔改以 `Object.defineProperty` 寫入各鍵(晚於 1.0.117 之版本起改用另一種寫法,見上表),其他產出檔逐字元相同 | 重新產生 `index.mjs` |
| `build`、`genTestdata`:欄名或資料表鍵名為 `__proto__` | `build` 之 `kpHead`、`kpType` 缺該欄;傳入 `opt.genModelsByTabs` 之各表設定缺該表 | 皆含該鍵 | 無 |
| `genIndex`:分隔字元為 `/` 之平台(如 Linux、macOS)上,路徑內之名稱含反斜線 | 反斜線寫為 `/`,匯入路徑指到別處 | 寫為 `%5C`;Node 不收此種匯入路徑,產出檔仍無法載入(晚於 1.0.118 之版本起改為拋錯,見上表) | 改資料夾之名稱;路徑不含反斜線者逐字元相同 |

以下自晚於 1.0.114 之版本起(須 `wsemi` 1.9.128 或更新版):

| 項目 | Before | Now | What to do |
| --- | --- | --- | --- |
| `genIndex`:寫檔失敗之 `code` | 產出檔之位置已有同名資料夾者沒有 `code` | 為 `EISDIR`;該位置為連結者為 `EINVAL` | 以沒有 `code` 判斷原因者改看 `code` |

以下自晚於 1.0.113 之版本起(升級前請確認既有呼叫):

| 項目 | Before | Now | What to do |
| --- | --- | --- | --- |
| `getItemsFail`:判定 | 只有 `ok` 為 0 者算失敗;回傳不是陣列時得 `[]` | 輸入之每一筆須在同位置有 `ok` 為 1(數字)之物件才算成功,其餘皆列為失敗;回傳不是陣列時每筆輸入皆列出 | 第 2 參數傳入呼叫 ORM 時之同一份 `data`;自製 ORM 須回傳與輸入等長之陣列,每筆附 `ok: 1` |
| `getItemsFail`:筆數 | 不看輸入之筆數 | 輸入為陣列(以 `Array.isArray` 判定)時一律以長度計筆數,空元素亦計:輸入 `[{}]` 而 ORM 回傳 `[]` 時該筆列為失敗 | 不要把空物件放進要寫入之陣列 |
| `getItemsFail`:`err` | ORM 所附之 `err` 原樣帶出(可能為 `Error` 物件) | 恆為字串:ORM 所附者為非空字串時照用;否則 `ok` 為 0 者為 `''`,其他失敗為固定文字 | 讀取 `err.message` 者改讀 `err`;自製 ORM 之 `err` 給字串 |
| `funTestAndSave`:寫入結果 | `save` 之回傳缺漏或形狀不對時仍 resolve | reject `failed to write test data into table[...]: ...` 並列出未確認之筆(至多 10 筆並附總筆數;`id` 與 `err` 各自以 `***` 取代憑證,各至多保留 1000 字元,逾者截短後另接 `...`;無法序列化之 `id` 不列)。應有筆數以呼叫 `save` 前為準,`save` 取空或清空傳入者亦然 | 自製 ORM 須回傳與輸入等長之陣列,每筆附 `ok: 1` |
| `funTestAndSave`:`funTest` 之回傳 | 任何值皆收;`undefined` 視為沒有測試資料 | 須回傳(或 resolve)陣列或物件,否則 reject | 沒有測試資料者回傳 `[]`,不可省略 `return` |
| `funTestAndSave`:`funTest` 之錯誤 | 訊息為 `Error: 原訊息`,原錯誤與 `code` 遺失,並輸出至 console | 訊息為 `failed to run funTest of table[...]: 原訊息`,原錯誤置於 `cause`,非空字串之 `code` 一併帶出(三者皆已遮罩憑證),不輸出至 console;原訊息為空時依序改用 `code`、`name`(不為 `Error` 者),皆無時為 `unknown error` | 比對訊息者改字 |
| `funTestAndSave`:`wo` | 訊息為 `invalid wo`;該資料表沒有 `save` 時為原生 `TypeError`,且 `funTest` 已執行;沒有該資料表時把整個 `wo` 輸出至 console | 於執行 `funTest` 之前檢查,訊息固定(`invalid wo: must be a non-empty object`、`invalid wo[...].save: must be a function`、`invalid wo[...].createStorage: must be a function`),不輸出任何內容 | 比對訊息者改字 |
| `genTestdata` | 不等待非同步之 `opt.genModelsByTabs`,其失敗時仍 resolve;`ds` 無效時靜默成功 | 等待其完成後才寫入資料,失敗即外拋;`ds` 不是物件時 reject `invalid ds: must be an object` | `ds` 傳 `index.mjs` 之預設匯出(`import ds from`);`import * as ds` 所得之命名空間物件不收 |
| `build` 之訊息 | `invalid keyTable[...]`(含傳入值)、`invalid settings` | `invalid params.keyTable: must be a non-empty string`、`invalid params.settings: must be a non-empty object` | 比對訊息者改字 |
| `genIndex`:產出檔內之控制字元 | `\u0000` 形;U+007F～U+009F、U+200E、U+200F、U+202A～U+202E、U+2066～U+2069 原樣寫入 | `\x00` 形;左列各字元亦跳脫 | 無;重新產生後內容等值,不含這些字元者逐字元相同 |
| `genIndex`:`opt.fnIndex` | 可含路徑(如 `../index.mjs`),會寫到 `fdIndex` 之外 | 須為單一檔名,否則拋 `invalid opt.fnIndex: ...` 且不寫檔;Windows 不允許之檔名(尾端為點或空白、含禁用字元、保留裝置名如 `nul`)於各平台皆不收 | 要寫到其他資料夾者改 `fdIndex` |
| `genIndex`:寫檔失敗之錯誤 | 原因置於 `cause` | 不附 `cause`;原因為系統錯誤時其代碼(如 `EPERM`)置於 `code`,其他原因(如產出檔之位置已有同名資料夾)沒有 `code`(晚於 1.0.114 之版本起為 `EISDIR`,見上表) | 讀取 `cause` 者改讀 `code`,並容許其為 `undefined` |
| `genIndex`:`fdIndex` 不是既有資料夾 | 讀取資料表定義檔後才拋 `failed to write index file` | 於開始前拋 `invalid fdIndex: must be an existing folder` | 比對訊息者改字 |
| `genIndex`:路徑含 `%`、`#`、`?` | 原樣寫入匯入路徑,產出檔無法載入,或讀到另一個檔 | 寫為 `%25`、`%23`、`%3F`(ES 模組之匯入路徑依網址規則解析);`opt.fpBuild` 為匯入路徑本身,不另編碼 | 無;重新產生即可,路徑不含這些字元者逐字元相同 |
| `genIndex`:`fdSrc` 與 `fdIndex` 在不同磁碟或網路分享 | 寫入絕對路徑而產出檔無法載入,仍輸出 `genIndex done` | 拋 `invalid fdSrc: must be on the same drive or share as fdIndex` 且不寫檔 | 兩者放在同一磁碟或網路分享 |
| `genIndex`:`fdIndex` 或 `fdSrc` 之上層為目錄連結 | 依原寫法計算匯入路徑,兩者所指位置之深度不同時產出檔無法載入 | 以解析目錄連結後之位置計算(同 Node 載入 ES 模組之作法) | 無;重新產生即可,路徑不經目錄連結者逐字元相同 |

另修正:欄名或資料表鍵名含 `.`(如 `PM2.5`)時,`build` 之 `kpHead`、`kpType` 缺該欄,`genTestdata` 靜默略過該表。

以下自晚於 1.0.112 之版本起:

- `genIndex`:僅列舉 `fdSrc` 第 1 層、副檔名為 `.mjs` 或 `.js`(大小寫須相符)之一般檔;子資料夾與其他檔(`README.md`、`*.json` 等)不再列入產出之 `index.mjs`(舊版會把它們寫成 `import` 而使 `index.mjs` 無法載入,仍輸出 `genIndex done`)。`fdSrc` 與 `fdIndex` 為同一資料夾時,前次之產出檔不再被匯入自身。
- `genIndex`:檔名去副檔名後即為資料表名稱(`ds` 之鍵與 `import` 繫結名),須為合法識別字、不為保留字(含 `build`、`cs`、`ds`)且不重複;否則拋錯且不寫檔,不自動改名。錯誤之 `code` 為 `INVALID_TABLE_NAME`,`names` 為不合法之檔名陣列。例:`user-info.mjs`、`a.b.mjs`、`1x.mjs`、`class.mjs`、`a.mjs` 與 `a.js` 並存、`a.js.mjs`(舊版取代所有 `.js` 字樣而得 `a`,現得 `a.js` 而拋錯)。
- `genIndex`:`fdSrc`、`fdIndex` 須為非空且非純空白之字串,否則拋 `invalid fdSrc: ...` 或 `invalid fdIndex: ...`(舊版 `fdIndex` 為空字串時會寫到工作路徑下);`fdIndex` 須為已存在之資料夾。產出檔改為原子寫入,寫入失敗拋 `failed to write index file`(原因置於 `cause`;晚於 1.0.113 之版本起不附 `cause`,改看 `code`,見上表),成功後才輸出 `genIndex done`。含引號、反斜線、換行等特殊字元之 `opt.fpBuild` 與檔名,於產出檔內改為正確跳脫之字串。一般輸入之產出檔內容與舊版逐字元相同。
- `genIndex`:`opt.fnIndex` 給了而無效(非字串、空字串、純空白字串、含 NUL 字元)時拋 `invalid opt.fnIndex: ...`,不再退回 `index.mjs`(可能覆寫另一個檔);`opt` 給了而非一般物件亦拋錯。`undefined`、`null` 視為未給而用預設 `index.mjs`。
- `genTestdata`:`opt.fdModels` 給了而無效(非字串、空字串、純空白字串、含 NUL 字元)時 reject `invalid opt.fdModels: ...`,不再靜默寫入 `./models`,且與 `opt.useGenModels` 之值無關;`undefined`、`null` 視為未給而用預設(工作路徑下之 `models`)。`opt` 給了而非一般物件(陣列、函數等)亦 reject。
- `build`(`w-data-collector/src/build.mjs`):`params` 非一般物件(`undefined`、`null`、陣列、字串等)時拋 `invalid params: must be a readable object`,不再是原生 `TypeError`。

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-data-collector/global.html).
