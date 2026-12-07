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
| WDataCollector.genIndex | fdSrc, fdIndex, [opt], [opt.fpBuild], [opt.fnIndex] | 由各資料表定義*.mjs檔產生資料表收集物件ds |
| WDataCollector.genTestdata | ds, wo, [opt], [opt.useGenModels], [opt.genModelsByTabs], [opt.fdModels] | 由資料表收集物件ds與資料表控制物件wo產生測試資料，並儲存至資料庫 |
| WDataCollector.getItemsFail | rs, data | 由ORM逐筆函數(save、del)之回傳結果取出失敗者 |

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

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-data-collector/global.html).
