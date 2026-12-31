import fs from 'fs'
import path from 'path'
import map from 'lodash-es/map.js'
import join from 'lodash-es/join.js'
import isestr from 'wsemi/src/isestr.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import chkPath from 'wsemi/src/chkPath.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import cvJsStr from 'wsemi/src/cvJsStr.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import fsRealPath from 'wsemi/src/fsRealPath.mjs'
import fsIsFile from 'wsemi/src/fsIsFile.mjs'
import fsIsFolder from 'wsemi/src/fsIsFolder.mjs'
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


//canon, 路徑之比對形: 取實際位置(同一檔之大小寫別寫, 連結別名皆同值; 尚未存在者解析其既存之上層), 不直接比對fsRealPath之結果, 以免兩個無法取得者(回null)被視為同一檔
//檔案之實際位置無法取得時, 取其資料夾之實際位置再接檔名: 直接取絕對路徑者, 同一資料夾之兩種寫法(其一為目錄連結)會被視為不同檔; 資料夾亦無法取得時才取絕對路徑
function canon(fp) {
    let r = fsRealPath(fp)
    if (r !== null) {
        return r
    }
    let fd = path.dirname(fp)
    return path.join(fsRealPath(fd) ?? path.resolve(fd), path.basename(fp))
}


//chkFd, 讀寫目標之資料夾路徑須為非空且非純空白之字串, 無效即拋錯(訊息不含輸入值)
function chkFd(v, name) {
    let msg = chkPath(v, name, { nonBlank: true })
    if (msg !== '') {
        throw new Error(msg)
    }
}


//getFdList, 取列舉用之資料夾位置: fsTreeFolder不收本身為連結者, 故為指向資料夾之連結時取其實際位置; 其他(含不存在、檔案、無法取得實際位置者)照原寫法, 由fsTreeFolder判定並拋錯
function getFdList(fd) {
    if (!fsIsFolder(fd) && fsIsFolder(fd, { followLink: true })) {
        return fsRealPath(fd) ?? fd
    }
    return fd
}


//getRealFds, 取兩資料夾解析目錄連結後之位置, 任一無法取得時兩者皆取絕對路徑(一為實際位置一為原寫法者, 算出之相對路徑會指到別處)
//用fs.realpathSync, 不用fsRealPath: Node載入ES模組時即以前者取檔案之實際位置, 再由該處解析其內之相對匯入路徑; 後者為原生版, 另會把替代磁碟代號、網路磁碟機與大小寫改為實際者, 而Node載入時不改
function getRealFds(fd1, fd2) {
    try {
        return [fs.realpathSync(fd1), fs.realpathSync(fd2)]
    }
    catch (err) {
        return [path.resolve(fd1), path.resolve(fd2)]
    }
}


//getSrc, 取由fdIndex至資料表定義檔fp之匯入路徑, 由兩者所在資料夾之實際位置算起(fdIndex或fdSrc為目錄連結時, 依原寫法算出者於載入時指到別處)
//ES模組之匯入路徑依網址規則解析, 路徑內之%、#、?原樣寫入時會指到別的檔或被當成片段與查詢, 故須編碼; 其他字元(空白、中文等)載入時會自行處理, 照舊原樣
//反斜線於Windows為分隔字元而改為/; 於分隔字元為/之平台可為名稱之一部分, 而ES模組之匯入路徑無法表示: 原樣寫入者視同/, 編碼為%5C者Node拒收
function getSrc(fdIndex, fp) {
    let [fdFrom, fdTo] = getRealFds(fdIndex, path.dirname(fp))
    let src = path.relative(fdFrom, path.join(fdTo, path.basename(fp)))

    //check, 根不同(不同磁碟或網路分享)時path.relative回傳絕對路徑, 無法寫成相對之匯入路徑
    if (path.isAbsolute(src)) {
        throw new Error('invalid fdSrc: must be on the same drive or share as fdIndex')
    }

    src = src.replaceAll(path.sep, '/')

    //check, 改完分隔字元仍有反斜線者為名稱之一部分, 產出檔必無法載入該檔; 只看資料夾, 檔名含反斜線者由其後之表名檢查拒收(不是合法之識別字)
    if (path.posix.dirname(src).includes('\\')) {
        throw new Error('invalid fdSrc: must not require an import path with a folder name containing a backslash')
    }

    src = src.replace(/[%#?]/g, (c) => encodeURIComponent(c))
    return `./${src}`
}


function genImports(ms) {
    let rs = map(ms, (v) => {
        return `import ${v.name} from ${cvJsStr(v.src)}`
    })
    return join(rs, '\n')
}


//genSetDs, 產生寫入ds之該列程式碼; 資料表名含__proto__時, 一般指派會改到ds之原型而缺該表, 故改以物件字面值之計算鍵寫入(恆成為自有鍵), 其他情形維持一般指派
//只用語法, 不用Object.defineProperty等: 全域物件之名稱(Object、Reflect等)皆為合法之資料表名, 有該表時產出檔內之同名全域即被其import遮蔽
function genSetDs(ms, useCreateStorage) {
    let v = `build(cs[k], { useCreateStorage: ${useCreateStorage} })`
    if (ms.some((m) => m.name === '__proto__')) {
        return `ds = { ...ds, [k]: ${v} }`
    }
    return `ds[k] = ${v}`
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
 * 僅列舉fdSrc下第1層之一般檔(含指向一般檔之連結)，且副檔名須為.mjs或.js(大小寫須相符)，子資料夾、非一般檔(具名管道、socket、所指之檔不存在之連結等)與其他檔(README.md、*.json等)不列入，本次之產出檔(以路徑比對)亦不列入。
 * 檔名去副檔名後即為資料表名稱(ds之鍵與import繫結名)，須為合法識別字、不為保留字(含build、cs、ds)且不重複(例如a.mjs與a.js並存)，否則拋錯且不寫檔，不自動改名；錯誤物件之code為'INVALID_TABLE_NAME'，names為不合法之檔名陣列(供定位，訊息不含檔名)。
 * 各資料表定義檔之匯入路徑為由fdIndex起之相對路徑，兩者皆以解析目錄連結後之位置計算(同Node載入ES模組之作法；fdSrc或fdIndex本身為目錄連結者亦同)，其內之%、#、?分別寫為%25、%23、%3F(ES模組之匯入路徑依網址規則解析)，其他字元照舊；兩者之根不同(不同磁碟或網路分享)而無相對路徑時，拋錯invalid fdSrc: must be on the same drive or share as fdIndex且不寫檔；分隔字元為/之平台(如Linux、macOS)上，該路徑內之資料夾名稱含反斜線時，ES模組無法匯入，拋錯invalid fdSrc: must not require an import path with a folder name containing a backslash且不寫檔。
 * 產出檔以原子寫入(先寫同資料夾之暫存檔再改名取代)，寫入失敗即拋錯failed to write index file，原因為系統錯誤時其代碼(如EPERM)置於錯誤物件之code(產出檔之位置已有同名資料夾者為EISDIR)，成功後才輸出genIndex done。
 * fdSrc與fdIndex須為非空且非純空白之字串，無效即拋錯(如invalid fdSrc: must be a non-empty string)；fdIndex不是既有資料夾時拋錯invalid fdIndex: must be an existing folder，不自動建立；皆先於讀取資料表定義檔與任何寫入。opt給了而非一般物件(陣列、函數、類別實例等)亦拋錯(invalid opt: must be a readable object)。
 *
 * @param {String} fdSrc 輸入各資料表定義*.mjs檔案所在資料夾
 * @param {String} fdIndex 輸入產生index.mjs檔案需儲存至的資料夾，主要是跟各資料表定義*.mjs檔計算相對路徑供程式碼import用，須為已存在之資料夾
 * @param {Object} [opt={}] 輸入設定物件，預設{}
 * @param {String} [opt.fpBuild='w-data-collector/src/build.mjs'] 輸入程式碼所需import之再處理資料表定義*.mjs檔的build函數，為由產出檔起算之匯入路徑(相對路徑以產出檔所在之資料夾為基準，不是工作路徑)或套件路徑，原樣寫入而不另編碼其內之%、#、?，預設為'w-data-collector/src/build.mjs'
 * @param {String} [opt.fnIndex='index.mjs'] 輸入產生ds所需程式碼index.mjs檔案的名稱，預設為'index.mjs'，實際檔案儲存位置為fdIndex下fnIndex；產出檔為ES模組，名稱須使Node視為ES模組，即副檔名為.mjs，或位於package.json之type為module之專案內而副檔名為.js；undefined與null視為未給而用預設，其他給了須為單一檔名(不含路徑分隔字元，不為.或..，不含Windows檔名不允許之字元，尾端不為點或空白，非Windows保留名；各平台皆同)，無效即拋錯，不退回預設
 * @param {Boolean} [opt.useCreateStorage=false] 輸入產生之程式碼是否於寫入前呼叫createStorage，儲存至關聯資料庫例如mssql時需要，預設為false
 * @param {Boolean} [opt.debug=false] 輸入是否於fpBuild、useCreateStorage為非預期之輸入而改用預設時輸出警告布林值，須恰為true才生效，同一鍵於同一行程只警告一次，預設false
 * @param {Function} [opt.funLog=console.warn] 輸入opt.debug為true時之警告輸出函數，預設console.warn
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

    //check, fdIndex須為既有資料夾(含指向資料夾之連結), 先於讀取資料表定義檔與寫檔; 不自動建立, 避免誤寫時建出多餘資料夾
    if (!fsIsFolder(fdIndex, { followLink: true })) {
        throw new Error('invalid fdIndex: must be an existing folder')
    }

    //rd
    let rd = getOptReader('w-data-collector genIndex', opt)

    //fnIndex, 決定寫入之檔: 未給用預設, 給了而無效即拋錯(K3例外之鍵), 不退回預設以免覆寫既有之index.mjs; 須為單一檔名, 否則會寫到fdIndex之外
    //先於其他鍵讀取, 使其他鍵之警告只在不拋錯時輸出(警告每行程只一次, 不可由失敗之呼叫先用掉)
    let fnIndex = rd.strictPath('fnIndex', 'index.mjs', { nonBlank: true, segment: true })

    //fpBuild
    let fpBuild = rd('fpBuild', 'w-data-collector/src/build.mjs', isestr, 'a non-empty string', '\'w-data-collector/src/build.mjs\'')

    //useCreateStorage
    let useCreateStorage = rd('useCreateStorage', false, isbol, 'a boolean', 'false') //儲存至關聯資料庫例如mssql時需要createStorage

    //fpIndex, 本次之產出檔, 列舉時以路徑比對排除(fdSrc與fdIndex同夾時, 前次之產出檔亦在其內)
    let fpIndex = path.resolve(fdIndex, fnIndex)
    let cpIndex = canon(fpIndex)

    //fsTreeFolder, 各資料表定義檔平放於fdSrc下, 僅列舉第1層(wsemi 1.9.80起第2參數為opt, 未給levelLimit則窮舉全部層級)
    let fps = fsTreeFolder(getFdList(fdSrc), { levelLimit: 1 })

    //ms, 僅取第1層之一般檔(跟隨連結), 副檔名為.mjs或.js, 且非本次之產出檔; 具名管道等非一般檔於匯入時會停住或失敗
    let ms = []
    for (let v of fps) {
        let ext = ['.mjs', '.js'].find((e) => v.name.endsWith(e))
        let fp = path.join(fdSrc, v.name) //由fdSrc之原寫法算起, 不用列舉所得之v.path: fdSrc為目錄連結時後者為實際位置, 與fdIndex混用會指到別處(見getRealFds)
        if (ext === undefined || !fsIsFile(fp, { followLink: true }) || canon(fp) === cpIndex) {
            continue
        }
        ms.push({
            file: v.name,
            name: v.name.slice(0, v.name.length - ext.length),
            src: getSrc(fdIndex, fp),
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
import build from ${cvJsStr(fpBuild)}


let cs = {
${genNames(ms)}
}

//ds
let ds = {}
for (let k in cs) {
    ${genSetDs(ms, useCreateStorage)}
}


export default ds
`

    //fsWriteTextAtomic, 上層資料夾於檢查後才消失時不建立(同writeFileSync之行為)
    let r = fsWriteTextAtomic(fpIndex, t, { createParent: false })
    chkFsResult(r, 'failed to write index file')

    console.log('genIndex done')
}


export default genIndex
