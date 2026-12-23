import path from 'path'
import fs from 'fs'
import map from 'lodash-es/map.js'
import join from 'lodash-es/join.js'
import get from 'lodash-es/get.js'
import isestr from 'wsemi/src/isestr.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import chkPath from 'wsemi/src/chkPath.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import fsTreeFolder from 'wsemi/src/fsTreeFolder.mjs'
import fsWriteTextAtomic from 'wsemi/src/fsWriteTextAtomic.mjs'


//BANS, 不可作為資料表名稱(import繫結名)之字: 關鍵字, 嚴格模式保留字, await(ES模組內皆為語法錯誤), eval與arguments(嚴格模式不可被繫結), 以及產出程式碼本身已宣告之build, cs, ds(以node實測確認)
let BANS = new Set([
    'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof', 'new', 'null', 'return', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var', 'void', 'while', 'with',
    'yield', 'implements', 'interface', 'let', 'package', 'private', 'protected', 'public', 'static', 'await',
    'eval', 'arguments',
    'build', 'cs', 'ds',
])


//RE_IDENT, 合法識別字(同ECMAScript之IdentifierName, 含Unicode字母如中文; 後續字元可含ZWNJ與ZWJ)
let ZW = String.fromCharCode(0x200c, 0x200d)
let RE_IDENT = new RegExp(`^[\\p{ID_Start}$_][\\p{ID_Continue}$${ZW}]*$`, 'u')


//RE_LT, JSON.stringify不跳脫之行分隔字元U+2028與U+2029(原樣輸出會使逐行處理之工具誤判換行)
let RE_LT = new RegExp(`[${String.fromCharCode(0x2028, 0x2029)}]`, 'g')


//toLiteral, 字串轉為單引號之JS字串字面值(以JSON.stringify跳脫反斜線, 引號, 換行與控制字元, 孤立代理字元, 再補跳脫U+2028與U+2029, 並改為單引號), 一般字串之結果同直接以單引號包住
function toLiteral(s) {
    let c = JSON.stringify(s).slice(1, -1)
    c = c.replace(/\\.|'/g, (m) => {
        if (m === '\\"') {
            return '"'
        }
        if (m === '\'') {
            return '\\\''
        }
        return m
    })
    c = c.replace(RE_LT, (m) => `\\${'u'}${m.charCodeAt(0).toString(16)}`)
    return `'${c}'`
}


//canon, 路徑之正規形: 已存在者取實際路徑(同一檔之大小寫別寫, 連結別名皆同值), 不存在者取絕對路徑
function canon(fp) {
    try {
        return fs.realpathSync.native(fp)
    }
    catch (err) {
        return path.resolve(fp)
    }
}


//chkFd, 讀寫目標之資料夾路徑須為非空且非純空白之字串, 無效即拋錯(訊息不含輸入值)
function chkFd(v, name) {
    let msg = chkPath(v, name, { nonBlank: true })
    if (msg !== '') {
        throw new Error(msg)
    }
}


function genImports(ms) {
    let rs = map(ms, (v) => {
        return `import ${v.name} from ${toLiteral(v.src)}`
    })
    return join(rs, '\n')
}


function genNames(ms) {
    let rs = map(ms, (v) => {
        return `    ${v.name},`
    })
    return join(rs, '\n')
}


/**
 * 由各資料表定義*.mjs檔產生資料表收集物件ds
 *
 * 僅列舉fdSrc下第1層之一般檔，且副檔名須為.mjs或.js(大小寫須相符)，子資料夾與其他檔(README.md、*.json等)不列入，本次之產出檔(以路徑比對)亦不列入。
 * 檔名去副檔名後即為資料表名稱(ds之鍵與import繫結名)，須為合法識別字、不為保留字(含build、cs、ds)且不重複(例如a.mjs與a.js並存)，否則拋錯且不寫檔，不自動改名；錯誤物件之code為'INVALID_TABLE_NAME'，names為不合法之檔名陣列(供定位，訊息不含檔名)。
 * 產出檔以原子寫入(先寫同資料夾之暫存檔再改名取代)，寫入失敗(含fdIndex資料夾不存在)即拋錯，成功後才輸出genIndex done。
 * fdSrc與fdIndex須為非空且非純空白之字串，無效即拋錯(如invalid fdSrc: must be a non-empty string)，先於任何寫入。opt給了而非一般物件(陣列、函數、類別實例等)亦拋錯(invalid opt: must be a readable object)。
 *
 * @param {String} fdSrc 輸入各資料表定義*.mjs檔案所在資料夾
 * @param {String} fdIndex 輸入產生index.mjs檔案需儲存至的資料夾，主要是跟各資料表定義*.mjs檔計算相對路徑供程式碼import用，須為已存在之資料夾
 * @param {Object} [opt={}] 輸入設定物件，預設{}
 * @param {String} [opt.fpBuild='w-data-collector/src/build.mjs'] 輸入程式碼所需import之再處理資料表定義*.mjs檔的build函數，預設為'w-data-collector/src/build.mjs'
 * @param {String} [opt.fnIndex='index.mjs'] 輸入產生ds所需程式碼index.mjs檔案的名稱，預設為'index.mjs'，實際檔案儲存位置為fdIndex下fnIndex；給了須為非空且非純空白之字串，無效即拋錯，不退回預設
 * @param {Boolean} [opt.useCreateStorage=false] 輸入產生之程式碼是否於寫入前呼叫createStorage，儲存至關聯資料庫例如mssql時需要，預設為false
 * @example
 *
 * import genIndex from 'w-data-collector/src/genIndex.mjs'
 *
 * genIndex('./src/schema/tables', './src/schema', {})
 * // => genIndex done
 *
 */
function genIndex(fdSrc, fdIndex, opt = {}) {

    //check, 讀寫目標先檢查, 無效即拋錯
    chkFd(fdSrc, 'fdSrc')
    chkFd(fdIndex, 'fdIndex')

    //rd
    let rd = getOptReader('w-data-collector genIndex', opt)

    //fpBuild
    let fpBuild = rd('fpBuild', 'w-data-collector/src/build.mjs', isestr, 'a non-empty string', '\'w-data-collector/src/build.mjs\'')

    //fnIndex, 決定寫入之檔: 未給用預設, 給了而無效即拋錯(K3例外之鍵), 不退回預設以免覆寫既有之index.mjs
    let fnIndex = rd.strictPath('fnIndex', 'index.mjs', { nonBlank: true })

    //useCreateStorage
    let useCreateStorage = rd('useCreateStorage', false, isbol, 'a boolean', 'false') //儲存至關聯資料庫例如mssql時需要createStorage

    //fpIndex, 本次之產出檔, 列舉時以路徑比對排除(fdSrc與fdIndex同夾時, 前次之產出檔亦在其內)
    let fpIndex = path.resolve(fdIndex, fnIndex)
    let cpIndex = canon(fpIndex)

    //fsTreeFolder, 各資料表定義檔平放於fdSrc下, 僅列舉第1層(wsemi 1.9.80起第2參數為opt, 未給levelLimit則窮舉全部層級)
    let fps = fsTreeFolder(fdSrc, { levelLimit: 1 })

    //ms, 僅取第1層之一般檔, 副檔名為.mjs或.js, 且非本次之產出檔
    let ms = []
    for (let v of fps) {
        let ext = ['.mjs', '.js'].find((e) => v.name.endsWith(e))
        if (v.isFolder || ext === undefined || canon(v.path) === cpIndex) {
            continue
        }
        let src = path.relative(fdIndex, v.path)
        src = src.replace(/\\/g, '/')
        src = `./${src}`
        ms.push({
            file: v.name,
            name: v.name.slice(0, v.name.length - ext.length),
            src,
        })
    }
    // console.log('ms', ms)

    //nms, 各名稱出現次數
    let nms = new Map()
    for (let m of ms) {
        nms.set(m.name, (nms.get(m.name) ?? 0) + 1)
    }

    //check, 名稱須為合法識別字, 不為保留字且不重複, 否則拋錯且不寫檔(表名即鍵名, 不自動改名)
    let bads = ms.filter((m) => !RE_IDENT.test(m.name) || BANS.has(m.name) || nms.get(m.name) > 1)
    if (bads.length > 0) {
        let err = new Error('invalid fdSrc: must contain only table files named by unique identifiers that are valid and not reserved (including build, cs and ds)')
        err.code = 'INVALID_TABLE_NAME'
        err.names = map(bads, 'file')
        throw err
    }

    let t = `${genImports(ms)}
import build from ${toLiteral(fpBuild)}


let cs = {
${genNames(ms)}
}

//ds
let ds = {}
for (let k in cs) {
    ds[k] = build(cs[k], { useCreateStorage: ${useCreateStorage} })
}


export default ds
`

    //fsWriteTextAtomic, 上層資料夾不存在時不建立(同writeFileSync之行為, 避免fdIndex誤寫時建出多餘資料夾)
    let r = fsWriteTextAtomic(fpIndex, t, { createParent: false })
    if (!isestr(get(r, 'success'))) {
        throw new Error('failed to write index file', { cause: get(r, 'error') })
    }

    console.log('genIndex done')
}


export default genIndex
