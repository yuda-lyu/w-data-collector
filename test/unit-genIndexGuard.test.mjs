import fs from 'fs'
import path from 'path'
import assert from 'assert'
import vm from 'vm'
import { spawnSync } from 'child_process'
import { pathToFileURL, fileURLToPath } from 'url'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import genIndex from '../src/genIndex.mjs'


//規格對應(排程第999項 dc999, genIndex產出可載入之index.mjs, 寫入目標先檢):
//  D1. 列舉只取fdSrc第1層之一般檔, 副檔名.mjs與.js(大小寫須相符), 並排除本次之產出檔(以路徑比對, 不以名稱猜)
//  D2. 名稱不是合法識別字, 為保留字(含產出程式碼已宣告之build、cs、ds)或重複者: 拋錯且不寫檔, 訊息為固定詞彙, 不自動改名, 檔名放在err.names
//  D3. 產出內容中之字串以能正確跳脫之方式產生; 對正常輸入, 產出之index.mjs逐字同改前; 各表之匯入路徑另編碼%、#、?(依網址規則解析)
//  D4. 寫檔以原子寫入, 回傳須檢查, 失敗即拋錯, genIndex done只在寫成後印
//  D5. fdSrc、fdIndex以chkPath(nonBlank)檢查, 無效即拋錯且先於任何寫入; fdIndex須為既有資料夾, 先於列舉; 兩者之根不同即拋錯
//  D6. 選項以getOptReader讀, 非預期之輸入取預設

//測試中介檔置於test/_tmp/genIndexGuard並於測完刪除(不寫入repo根)
let fdBase = './test/_tmp/genIndexGuard'
let fpBuildReal = path.resolve('./src/build.mjs')

let seq = 0
let isWin = process.platform === 'win32'

//ctab, 資料表定義檔內容
let ctab = (keyTable) => {
    return `export default {\n    keyTable: '${keyTable}',\n    settings: { id: { name: '主鍵', type: 'STRING' } },\n}\n`
}

//mk, 建立一個案例資料夾, 回傳其絕對路徑
let mk = (name) => {
    let fd = path.resolve(`${fdBase}/${name}`)
    fs.rmSync(fd, { recursive: true, force: true })
    fs.mkdirSync(fd, { recursive: true })
    return fd
}

//put, 於資料夾寫入檔案(內容預設為資料表定義)
let put = (fd, name, c) => {
    fs.mkdirSync(fd, { recursive: true })
    fs.writeFileSync(path.join(fd, name), c ?? ctab(name.replace(/\.m?js$/, '')), 'utf8')
}

//rel, 由fdIndex至目標檔之相對匯入路徑
let rel = (fdIndex, fp) => {
    let s = path.relative(fdIndex, fp).replace(/\\/g, '/')
    return s.startsWith('.') ? s : `./${s}`
}

//run, 執行genIndex並回傳其console.log輸出
let run = (fdSrc, fdIndex, opt) => {
    let logs = []
    let orig = console.log
    console.log = (...a) => logs.push(a.join(' '))
    try {
        genIndex(fdSrc, fdIndex, opt)
    }
    finally {
        console.log = orig
    }
    return logs
}

//load, 載入產出之index.mjs取ds
let load = async (fp) => {
    seq++
    return (await import(`${pathToFileURL(path.resolve(fp)).href}?v=${seq}`)).default
}

//rejected, 取同步拋出之錯誤物件
let rejected = (fun) => {
    let r = null
    try {
        fun()
    }
    catch (err) {
        r = err
    }
    assert.ok(r !== null, 'must throw')
    return r
}

//expText, 預期之index.mjs全文
let expText = (imports, names, fpBuild, useCreateStorage) => {
    return `${imports.join('\n')}
import build from '${fpBuild}'


let cs = {
${names.map((v) => `    ${v},`).join('\n')}
}

//ds
let ds = {}
for (let k in cs) {
    ds[k] = build(cs[k], { useCreateStorage: ${useCreateStorage} })
}


export default ds
`
}

//BANNED, 不可作為資料表名稱之字(關鍵字, 嚴格模式保留字, await, eval, arguments, 及產出程式碼已宣告之build, cs, ds), 於node以import繫結名實測皆為語法錯誤
let BANNED = [
    'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof', 'new', 'null', 'return', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var', 'void', 'while', 'with',
    'yield', 'implements', 'interface', 'let', 'package', 'private', 'protected', 'public', 'static', 'await',
    'eval', 'arguments',
    'build', 'cs', 'ds',
]

//OKNAMES, 與保留字相近或特殊但合法之名稱(於node以import繫結名實測可載入), 含Unicode、$、_、含ZWNJ與ZWJ者
let OKNAMES = ['undefined', 'NaN', 'async', 'of', 'get', 'set', 'from', 'k', 'Class', 'classes', 'yields', 'a$', '_', '$', '使用者', String.fromCharCode(97, 0x200c, 98), String.fromCharCode(99, 0x200d, 100)]

let MSG_NAME = 'invalid fdSrc: must contain only table files named by unique identifiers that are valid and not reserved (including build, cs and ds)'


describe(`genIndexGuard`, function() {

    before(function() {
        fs.rmSync(fdBase, { recursive: true, force: true })
    })

    after(function() {
        fs.rmSync(fdBase, { recursive: true, force: true })
        try {
            fs.rmdirSync('./test/_tmp') //僅於已無其他測試之中介資料夾時刪除
        }
        catch (err) {}
    })

    describe(`正常輸入(釘住現行正確行為)`, function() {

        it(`I01 產出逐字等於預期文字, 載入後ds之鍵為各資料表名`, async function() {
            //D3: 對正常輸入產出逐字同改前; D1: 載入後ds之鍵即各資料表名
            let fd = mk('i01')
            put(`${fd}/tables`, 'users.mjs')
            put(`${fd}/tables`, 'items.mjs')
            let logs = run(`${fd}/tables`, fd)
            let t = fs.readFileSync(`${fd}/index.mjs`, 'utf8')
            assert.strict.equal(t, expText(['import items from \'./tables/items.mjs\'', 'import users from \'./tables/users.mjs\''], ['items', 'users'], 'w-data-collector/src/build.mjs', false))
            assert.strict.deepStrictEqual(logs, ['genIndex done'])

            //載入(以repo之build.mjs取代預設之套件路徑)
            let fd2 = mk('i01b')
            put(`${fd2}/tables`, 'users.mjs')
            put(`${fd2}/tables`, 'items.mjs')
            run(`${fd2}/tables`, fd2, { fpBuild: rel(fd2, fpBuildReal) })
            let ds = await load(`${fd2}/index.mjs`)
            assert.strict.deepStrictEqual(Object.keys(ds).sort(), ['items', 'users'])
            assert.strict.deepStrictEqual(ds.users.keys, ['id'])
            assert.strict.deepStrictEqual(ds.users.kpHead, { id: '主鍵' })
            assert.strict.equal(ds.items.keyTable, 'items')
        })

        it(`I02 opt.useCreateStorage、fnIndex、fpBuild給了時產出逐字等於預期文字`, function() {
            //D3、D6: 有效之選項照用
            let fd = mk('i02')
            put(`${fd}/tables`, 'users.mjs')
            run(`${fd}/tables`, fd, { useCreateStorage: true, fnIndex: 'idx.mjs', fpBuild: './x/b.mjs' })
            let t = fs.readFileSync(`${fd}/idx.mjs`, 'utf8')
            assert.strict.equal(t, expText(['import users from \'./tables/users.mjs\''], ['users'], './x/b.mjs', true))
            assert.ok(!fs.existsSync(`${fd}/index.mjs`), 'default file name must not be written when fnIndex is given')
        })

        it(`I03 資料表定義檔含中文與$、_、ZWNJ、ZWJ之合法識別字與近似保留字之名稱時照常列入並可載入`, async function() {
            //D2: 只擋不合法者; 合法之名稱(含Unicode)不誤擋
            let fd = mk('i03')
            for (let n of OKNAMES) {
                put(`${fd}/tables`, `${n}.mjs`)
            }
            run(`${fd}/tables`, fd, { fpBuild: rel(fd, fpBuildReal) })
            let ds = await load(`${fd}/index.mjs`)
            assert.strict.deepStrictEqual(Object.keys(ds).sort(), [...OKNAMES].sort())
        })

        it(`I04 副檔名.js之資料表定義檔亦列入`, function() {
            //D1: 副檔名為.mjs與.js
            let fd = mk('i04')
            put(`${fd}/tables`, 'a.mjs')
            put(`${fd}/tables`, 'b.js')
            run(`${fd}/tables`, fd)
            let t = fs.readFileSync(`${fd}/index.mjs`, 'utf8')
            assert.strict.equal(t, expText(['import a from \'./tables/a.mjs\'', 'import b from \'./tables/b.js\''], ['a', 'b'], 'w-data-collector/src/build.mjs', false))
        })

        it(`I05 資料表定義檔夾為fdIndex之上層或同夾時匯入路徑之相對寫法不變`, function() {
            //D3: path.relative(fdIndex, 檔)之結果照舊
            let fd = mk('i05')
            put(`${fd}/up/tables`, 'a.mjs')
            run(`${fd}/up/tables`, `${fd}/up/tables`, { fnIndex: 'ix.mjs' })
            assert.ok(fs.readFileSync(`${fd}/up/tables/ix.mjs`, 'utf8').startsWith('import a from \'./a.mjs\'\n'))
            fs.mkdirSync(`${fd}/up/tables/deep`, { recursive: true })
            run(`${fd}/up/tables`, `${fd}/up/tables/deep`, { fnIndex: 'ix.mjs' })
            assert.ok(fs.readFileSync(`${fd}/up/tables/deep/ix.mjs`, 'utf8').startsWith('import a from \'./../a.mjs\'\n'))
        })

        for (let useCreateStorage of [false, true]) {
            it(`I06 資料表名稱為__proto__時亦成為ds之自有鍵(useCreateStorage為${useCreateStorage}), 其他資料表照常`, async function() {
                //R-11: 以一般指派寫入時改到ds之原型而缺該表; 只有含此名稱時產出之該列不同, 其餘文字同I01
                let fd = mk('i06')
                let names = ['__proto__', '使用者'] //於各平台之列舉次序皆同
                names.forEach((v) => put(`${fd}/tables`, `${v}.mjs`))
                run(`${fd}/tables`, fd, { fpBuild: rel(fd, fpBuildReal), useCreateStorage })
                let exp = expText(names.map((v) => `import ${v} from './tables/${v}.mjs'`), names, rel(fd, fpBuildReal), useCreateStorage)
                let line = `    ds[k] = build(cs[k], { useCreateStorage: ${useCreateStorage} })\n`
                assert.ok(exp.includes(line))
                exp = exp.replace(line, `    ds = { ...ds, [k]: build(cs[k], { useCreateStorage: ${useCreateStorage} }) }\n`)
                assert.strict.equal(fs.readFileSync(`${fd}/index.mjs`, 'utf8'), exp)
                let ds = await load(`${fd}/index.mjs`)
                assert.strict.deepStrictEqual(Object.keys(ds), names)
                assert.strict.equal(Object.getPrototypeOf(ds), Object.prototype)
                for (let k of names) {
                    let d = Object.getOwnPropertyDescriptor(ds, k)
                    assert.strict.equal(d.value.keyTable, k)
                    assert.strict.deepStrictEqual([d.writable, d.enumerable, d.configurable], [true, true, true])
                }
            })
        }

        for (let withProto of [false, true]) {
            it(`I07 資料表名稱為全域物件之名稱${withProto ? '且另有名稱為__proto__之資料表' : ''}時, 除保留字外皆可實際載入, 各表皆成為ds之自有鍵`, async function() {
                //R-02、R-11: 全域物件之名稱為合法之表名, 產出檔不得依賴可能被表名遮蔽之全域名稱; 逐一產出並匯入
                let names = Object.getOwnPropertyNames(globalThis).filter((v) => /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u.test(v) && !BANNED.includes(v))
                for (let n of ['Object', 'Reflect', 'Symbol', 'globalThis', 'undefined', 'NaN', 'Infinity']) {
                    assert.ok(names.includes(n), n)
                }
                let fd = mk('i07')
                let bads = []
                for (let [i, n] of names.entries()) {
                    let ns = withProto ? [n, '__proto__'] : [n]
                    ns.forEach((v) => put(`${fd}/${i}/tables`, `${v}.mjs`))
                    run(`${fd}/${i}/tables`, `${fd}/${i}`, { fpBuild: rel(`${fd}/${i}`, fpBuildReal) })
                    try {
                        let ds = await load(`${fd}/${i}/index.mjs`)
                        assert.strict.deepStrictEqual(Object.keys(ds).sort(), [...ns].sort())
                        assert.strict.deepStrictEqual(ns.map((v) => Object.getOwnPropertyDescriptor(ds, v).value.keyTable), ns)
                    }
                    catch (err) {
                        bads.push(`${n}: ${err.message}`)
                    }
                }
                assert.strict.deepStrictEqual(bads, [])
            })
        }

    })

    describe(`D1 列舉範圍(P1、P2)`, function() {

        it(`I10 非程式檔、子資料夾、副檔名大小寫不符者不列入, 產出可載入`, async function() {
            //P1: 子資料夾、README.md、a.json、.cjs、.mjs.bak、X.MJS、名為f.mjs之資料夾皆不列入
            let fd = mk('i10')
            put(`${fd}/tables`, 'users.mjs')
            put(`${fd}/tables`, 'README.md', '# readme\n')
            put(`${fd}/tables`, 'a.json', '{}\n')
            put(`${fd}/tables`, 't.cjs', 'module.exports = {}\n')
            put(`${fd}/tables`, 'u.mjs.bak', 'x\n')
            put(`${fd}/tables`, 'X.MJS', 'x\n')
            put(`${fd}/tables`, 'Y.JS', 'x\n')
            put(`${fd}/tables/sub`, 'z.mjs')
            fs.mkdirSync(`${fd}/tables/f.mjs`, { recursive: true })
            put(`${fd}/tables/f.mjs`, 'g.mjs')
            run(`${fd}/tables`, fd, { fpBuild: rel(fd, fpBuildReal) })
            let t = fs.readFileSync(`${fd}/index.mjs`, 'utf8')
            assert.strict.equal(t, expText(['import users from \'./tables/users.mjs\''], ['users'], rel(fd, fpBuildReal), false))
            let ds = await load(`${fd}/index.mjs`)
            assert.strict.deepStrictEqual(Object.keys(ds), ['users'])
        })

        it(`I26 具名管道等非一般檔與懸空之連結不列入, 指向一般檔之連結照常列入`, function() {
            //R-02: 只列一般檔(跟隨連結); 非一般檔於匯入時停住或失敗. Windows不能於資料夾內建立具名管道, 建立檔案連結亦須權限, 故以替身改其狀態
            let fd = mk('i26')
            put(`${fd}/tables`, 'users.mjs')
            let kinds = {
                'pipe.mjs': { link: false, target: 'other' },
                'toPipe.mjs': { link: true, target: 'other' },
                'toNone.mjs': { link: true, target: null },
                'toFile.mjs': { link: true, target: 'file' },
            }
            if (isWin) {
                Object.keys(kinds).forEach((k) => put(`${fd}/tables`, k))
                let genStat = (kind) => {
                    let r = {}
                    for (let k of ['isFile', 'isDirectory', 'isSymbolicLink', 'isFIFO', 'isSocket', 'isBlockDevice', 'isCharacterDevice']) {
                        r[k] = () => k === kind
                    }
                    return r
                }
                let { statSync, lstatSync } = fs
                let n = 0
                fs.statSync = (p, ...a) => {
                    let v = kinds[path.basename(String(p))]
                    if (v === undefined || v.target === 'file') {
                        return statSync(p, ...a)
                    }
                    n++
                    if (v.target === null) {
                        throw Object.assign(new Error('ENOENT: simulated'), { code: 'ENOENT' })
                    }
                    return genStat('isFIFO')
                }
                fs.lstatSync = (p, ...a) => {
                    let v = kinds[path.basename(String(p))]
                    return v === undefined ? lstatSync(p, ...a) : genStat(v.link ? 'isSymbolicLink' : 'isFIFO')
                }
                try {
                    run(`${fd}/tables`, fd)
                }
                finally {
                    fs.statSync = statSync
                    fs.lstatSync = lstatSync
                }
                assert.ok(n >= 3, 'simulated kinds must be read')
            }
            else {
                let r = spawnSync('mkfifo', [`${fd}/tables/pipe.mjs`])
                assert.strict.equal(r.status, 0, 'mkfifo must work')
                put(fd, 'real.mjs')
                fs.symlinkSync('./pipe.mjs', `${fd}/tables/toPipe.mjs`)
                fs.symlinkSync('./none.mjs', `${fd}/tables/toNone.mjs`)
                fs.symlinkSync('../real.mjs', `${fd}/tables/toFile.mjs`)
                run(`${fd}/tables`, fd)
            }
            let t = fs.readFileSync(`${fd}/index.mjs`, 'utf8')
            let names = [...t.matchAll(/^import (.*) from '\.\/tables\//gm)].map((m) => m[1])
            assert.strict.deepStrictEqual(names.sort(), ['toFile', 'users'])
        })

        it(`I11 fdSrc與fdIndex同夾時前次之產出檔不列入, 重跑之產出與前次相同且可載入`, async function() {
            //P2: 前次之index.mjs在fdSrc內, 不得匯入自己
            let fd = mk('i11')
            put(fd, 'users.mjs')
            put(fd, 'items.mjs')
            let opt = { fpBuild: rel(fd, fpBuildReal) }
            run(fd, fd, opt)
            let t1 = fs.readFileSync(`${fd}/index.mjs`, 'utf8')
            run(fd, fd, opt)
            let t2 = fs.readFileSync(`${fd}/index.mjs`, 'utf8')
            assert.strict.equal(t2, t1)
            assert.ok(!t2.includes('index'), 'must not import the index file itself')
            let ds = await load(`${fd}/index.mjs`)
            assert.strict.deepStrictEqual(Object.keys(ds).sort(), ['items', 'users'])
        })

        it(`I12 以路徑比對而非名稱猜: fnIndex不同時名為index.mjs之資料表仍列入, 前次之產出檔(fnIndex)不列入`, function() {
            //D1: 不以名稱猜產出檔
            let fd = mk('i12')
            put(fd, 'users.mjs')
            put(fd, 'index.mjs', ctab('idx'))
            run(fd, fd, { fnIndex: 'all.mjs' })
            run(fd, fd, { fnIndex: 'all.mjs' })
            let t = fs.readFileSync(`${fd}/all.mjs`, 'utf8')
            assert.strict.equal(t, expText(['import index from \'./index.mjs\'', 'import users from \'./users.mjs\''], ['index', 'users'], 'w-data-collector/src/build.mjs', false))
        })

        it(`I13 fdIndex之寫法與fdSrc大小寫不同時(Windows)仍認得前次之產出檔`, function() {
            //D1: 以路徑比對(大小寫不分之檔案系統)
            if (!isWin) {
                this.skip()
            }
            let fd = mk('i13')
            put(fd, 'users.mjs')
            run(fd, fd)
            run(fd, fd.toUpperCase().replace(/^([A-Z]):/, (m) => m.toLowerCase()))
            let t = fs.readFileSync(`${fd}/index.mjs`, 'utf8')
            assert.ok(!t.includes('index'), 'must not import the index file itself')
        })

        it(`I14 fdIndex經目錄連結指向fdSrc時仍認得前次之產出檔`, function() {
            //D1: 以路徑比對(連結別名亦為同一檔)
            let fd = mk('i14')
            put(`${fd}/real`, 'users.mjs')
            try {
                fs.symlinkSync(path.resolve(`${fd}/real`), path.resolve(`${fd}/link`), 'junction')
            }
            catch (err) {
                this.skip() //無建立連結之權限
            }
            try {
                run(`${fd}/real`, `${fd}/real`)
                run(`${fd}/real`, `${fd}/link`)
                let t = fs.readFileSync(`${fd}/real/index.mjs`, 'utf8')
                assert.ok(!t.includes('index'), 'must not import the index file itself')
            }
            finally {
                fs.rmdirSync(`${fd}/link`) //只拆連結
            }
        })

        it(`I15 檔案本身無法解析為實際路徑時(如懸空之連結)以既存之上層加檔名比對, 仍排除前次之產出檔且不誤排除資料表`, function() {
            //D1: 不存在(ENOENT)者由fsRealPath取其既存上層之實際位置再接檔名; 無權限建立連結之環境無從做出懸空連結, 故於執行genIndex之期間令realpath對.mjs路徑拋錯
            let fd = mk('i15')
            put(fd, 'users.mjs')
            put(fd, 'items.mjs')
            run(fd, fd) //前次之產出
            let native = fs.realpathSync.native
            fs.realpathSync.native = (p, ...a) => {
                if (String(p).endsWith('.mjs')) {
                    let err = new Error('ENOENT: simulated unresolvable path')
                    err.code = 'ENOENT'
                    throw err
                }
                return native(p, ...a)
            }
            try {
                run(fd, fd)
            }
            finally {
                fs.realpathSync.native = native
            }
            let t = fs.readFileSync(`${fd}/index.mjs`, 'utf8')
            assert.strict.equal(t, expText(['import items from \'./items.mjs\'', 'import users from \'./users.mjs\''], ['items', 'users'], 'w-data-collector/src/build.mjs', false))
        })

        it(`I16 實際位置無法取得時(如無權限)退回絕對路徑比對, 不把各資料表當成同一檔而全部排除`, function() {
            //D1: fsRealPath對不存在以外之錯誤回null, 兩個null不可視為同一檔
            let fd = mk('i16')
            put(fd, 'users.mjs')
            put(fd, 'items.mjs')
            run(fd, fd) //前次之產出
            let native = fs.realpathSync.native
            let n = 0
            fs.realpathSync.native = (p, ...a) => {
                if (String(p).endsWith('.mjs')) {
                    n++
                    throw Object.assign(new Error('EACCES: simulated'), { code: 'EACCES' })
                }
                return native(p, ...a)
            }
            try {
                run(fd, fd)
            }
            finally {
                fs.realpathSync.native = native
            }
            assert.ok(n >= 4, 'simulated error must be reached for index and every listed file')
            let t = fs.readFileSync(`${fd}/index.mjs`, 'utf8')
            assert.strict.equal(t, expText(['import items from \'./items.mjs\'', 'import users from \'./users.mjs\''], ['items', 'users'], 'w-data-collector/src/build.mjs', false))
        })

        it(`I17 fdSrc本身為指向fdIndex之目錄連結時仍認得前次之產出檔, 重跑之產出與前次相同`, function() {
            //D1: 以路徑比對(連結別名亦為同一檔)
            let fd = mk('i17')
            put(`${fd}/real`, 'users.mjs')
            fs.symlinkSync(path.resolve(`${fd}/real`), path.resolve(`${fd}/link`), 'junction')
            try {
                run(`${fd}/real`, `${fd}/real`)
                let t = fs.readFileSync(`${fd}/real/index.mjs`, 'utf8')
                run(`${fd}/link`, `${fd}/real`)
                assert.strict.equal(fs.readFileSync(`${fd}/real/index.mjs`, 'utf8'), t)
                assert.strict.equal(t, expText(['import users from \'./users.mjs\''], ['users'], 'w-data-collector/src/build.mjs', false))
            }
            finally {
                fs.rmdirSync(`${fd}/link`) //只拆連結
            }
        })

        for (let [a, b] of [['real', 'real'], ['real', 'link'], ['link', 'real'], ['link', 'link']]) {
            it(`I18 檔案之實際位置無法取得時, fdSrc為${a}而fdIndex為${b}(link為指向real之目錄連結)仍認得前次之產出檔, 重跑之產出與前次相同`, function() {
                //D1: 退回比對時兩邊皆取其資料夾之實際位置再接檔名, 同一資料夾之兩種寫法須視為同一檔
                let fd = mk('i18')
                put(`${fd}/real`, 'users.mjs')
                put(`${fd}/real`, 'items.mjs')
                fs.symlinkSync(path.resolve(`${fd}/real`), path.resolve(`${fd}/link`), 'junction')
                let native = fs.realpathSync.native
                let n = 0
                try {
                    run(`${fd}/real`, `${fd}/real`)
                    fs.realpathSync.native = (p, ...x) => {
                        if (String(p).endsWith('.mjs')) {
                            n++
                            throw Object.assign(new Error('EACCES: simulated'), { code: 'EACCES' })
                        }
                        return native(p, ...x)
                    }
                    run(`${fd}/${a}`, `${fd}/${b}`)
                }
                finally {
                    fs.realpathSync.native = native
                    fs.rmdirSync(`${fd}/link`) //只拆連結
                }
                assert.ok(n >= 4, 'simulated error must be reached for index and every listed file')
                let t = fs.readFileSync(`${fd}/real/index.mjs`, 'utf8')
                assert.strict.equal(t, expText(['import items from \'./items.mjs\'', 'import users from \'./users.mjs\''], ['items', 'users'], 'w-data-collector/src/build.mjs', false))
            })
        }

        it(`I19 fdIndex之資料夾與檔案之實際位置皆無法取得時, 產出檔取絕對路徑比對, 各資料表照常列入`, function() {
            //D1: 兩者皆取不到時不拋錯, 亦不誤排除同名之資料表
            let fd = mk('i19')
            put(`${fd}/tables`, 'users.mjs')
            put(`${fd}/tables`, 'index.mjs')
            fs.mkdirSync(`${fd}/idx`)
            let native = fs.realpathSync.native
            let n = 0
            fs.realpathSync.native = (p, ...x) => {
                if (String(p).endsWith('.mjs') || String(p).endsWith('idx')) {
                    n++
                    throw Object.assign(new Error('EACCES: simulated'), { code: 'EACCES' })
                }
                return native(p, ...x)
            }
            try {
                run(`${fd}/tables`, `${fd}/idx`)
            }
            finally {
                fs.realpathSync.native = native
            }
            assert.ok(n >= 3, 'simulated error must be reached for index and every listed file')
            let t = fs.readFileSync(`${fd}/idx/index.mjs`, 'utf8')
            assert.strict.equal(t, expText(['import index from \'./../tables/index.mjs\'', 'import users from \'./../tables/users.mjs\''], ['index', 'users'], 'w-data-collector/src/build.mjs', false))
        })

    })

    describe(`D2 名稱不合法(P3)`, function() {

        let badFiles = ['user-info.mjs', 'a.b.mjs', '1x.mjs', 'class.mjs', 'a b.mjs', 'a.js.mjs', '.mjs', String.fromCharCode(0x200c, 97) + '.mjs']

        for (let bad of badFiles) {
            it(`I20 檔名[${bad.replace(/[^ -~]/g, '?')}]不是合法識別字時拋錯, 不寫檔, 不動既有之index.mjs`, function() {
                //P3: 寫出無法載入之檔比不寫更糟; 訊息為固定詞彙, 檔名放在err.names
                let fd = mk('i20')
                put(`${fd}/tables`, 'users.mjs')
                put(`${fd}/tables`, bad, 'export default {}\n')
                fs.writeFileSync(`${fd}/index.mjs`, 'OLD\n', 'utf8')
                let logs = []
                let orig = console.log
                console.log = (...a) => logs.push(a.join(' '))
                let err = null
                try {
                    err = rejected(() => genIndex(`${fd}/tables`, fd))
                }
                finally {
                    console.log = orig
                }
                assert.ok(err instanceof Error)
                assert.strict.equal(err.message, MSG_NAME)
                assert.strict.equal(err.code, 'INVALID_TABLE_NAME')
                assert.strict.deepStrictEqual(err.names, [bad])
                assert.ok(!err.message.includes(bad), 'message must not echo the file name')
                assert.strict.equal(fs.readFileSync(`${fd}/index.mjs`, 'utf8'), 'OLD\n')
                assert.strict.deepStrictEqual(logs, [])
            })
        }

        it(`I21 保留字、eval、arguments與產出程式碼已宣告之build、cs、ds皆拒收(逐一)`, function() {
            //P3: 這些字於ES模組內不能作為import之繫結名
            let fd = mk('i21')
            for (let n of BANNED) {
                fs.rmSync(`${fd}/tables`, { recursive: true, force: true })
                put(`${fd}/tables`, 'users.mjs')
                put(`${fd}/tables`, `${n}.mjs`, 'export default {}\n')
                let err = rejected(() => genIndex(`${fd}/tables`, fd))
                assert.strict.equal(err.code, 'INVALID_TABLE_NAME', n)
                assert.strict.deepStrictEqual(err.names, [`${n}.mjs`], n)
            }
            assert.ok(!fs.existsSync(`${fd}/index.mjs`), 'must not write')
        })

        it(`I22 a.mjs與a.js並存(重複)時拋錯, names含兩者, 不寫檔`, function() {
            //P3: 重複宣告
            let fd = mk('i22')
            put(`${fd}/tables`, 'a.mjs')
            put(`${fd}/tables`, 'a.js')
            put(`${fd}/tables`, 'users.mjs')
            let err = rejected(() => genIndex(`${fd}/tables`, fd))
            assert.strict.equal(err.code, 'INVALID_TABLE_NAME')
            assert.strict.deepStrictEqual([...err.names].sort(), ['a.js', 'a.mjs'])
            assert.ok(!fs.existsSync(`${fd}/index.mjs`), 'must not write')
        })

        it(`I23 多個不合法時names只含不合法者(依列舉序), 合法者不在其內`, function() {
            //P3: names供開發者定位
            let fd = mk('i23')
            put(`${fd}/tables`, 'users.mjs')
            put(`${fd}/tables`, 'b-c.mjs', 'export default {}\n')
            put(`${fd}/tables`, 'items.mjs')
            put(`${fd}/tables`, 'let.js', 'export default {}\n')
            let err = rejected(() => genIndex(`${fd}/tables`, fd))
            assert.strict.deepStrictEqual([...err.names].sort(), ['b-c.mjs', 'let.js'])
        })

        it(`I25 名稱含U+200B(零寬空格)或U+200E(左至右標記)時拋錯(不屬識別字之字元), 含ZWNJ與ZWJ者則合法(見I03)`, function() {
            //P3: 識別字之後續字元僅限ID_Continue、$、ZWNJ與ZWJ, 其餘零寬或方向字元皆非
            for (let cp of [0x200b, 0x200e, 0x200f, 0x2060, 0xfeff]) {
                let bad = `a${String.fromCharCode(cp)}b.mjs`
                let fd = mk('i25')
                put(`${fd}/tables`, 'users.mjs')
                put(`${fd}/tables`, bad, 'export default {}\n')
                let err = rejected(() => genIndex(`${fd}/tables`, fd))
                assert.strict.equal(err.code, 'INVALID_TABLE_NAME', cp.toString(16))
                assert.strict.deepStrictEqual(err.names, [bad], cp.toString(16))
                assert.ok(!fs.existsSync(`${fd}/index.mjs`), 'must not write')
            }
        })

        it(`I24 前次之產出檔名稱即使不合法(如fnIndex為ds.mjs)亦不列入而不誤拋錯`, function() {
            //D1、D2: 排除產出檔先於名稱檢查(產出檔不是資料表)
            let fd = mk('i24')
            put(fd, 'users.mjs')
            run(fd, fd, { fnIndex: 'ds.mjs' })
            run(fd, fd, { fnIndex: 'ds.mjs' })
            assert.ok(fs.existsSync(`${fd}/ds.mjs`))
        })

    })

    describe(`D3 字串跳脫(P4)`, function() {

        let cases = [
            ['plain/x.mjs', 'plain/x.mjs'],
            ['it\'s', 'it\\\'s'],
            ['a\\b', 'a\\\\b'],
            ['a"b', 'a"b'],
            ['a\nb', 'a\\nb'],
            ['a\rb', 'a\\rb'],
            ['a\tb', 'a\\tb'],
            ['x$' + '{y}z`', 'x$' + '{y}z`'],
            ['$&$\'$`$$', '$&$\\\'$`$$'],
            ['{cimps}{cnms}{fpBuild}{src}{name}', '{cimps}{cnms}{fpBuild}{src}{name}'],
            [`a${String.fromCharCode(0x2028)}b${String.fromCharCode(0x2029)}c`, 'a\\' + 'u2028b\\' + 'u2029c'],
            [`a${String.fromCharCode(0xd800)}b`, 'a\\' + 'ud800b'],
            [`a${String.fromCharCode(0)}b`, 'a\\' + 'x00b'],
        ]

        for (let [v, lit] of cases) {
            it(`I30 fpBuild含特殊字元[${JSON.stringify(v).slice(1, -1)}]時產出語法正確, 字串字面值還原為原值`, function() {
                //P4: 檔名與fpBuild原樣代入樣板字串會產出語法錯誤或被改寫
                let fd = mk('i30')
                put(`${fd}/tables`, 'users.mjs')
                run(`${fd}/tables`, fd, { fpBuild: v })
                let t = fs.readFileSync(`${fd}/index.mjs`, 'utf8')
                let m = t.match(/^import build from (.*)$/m)
                assert.ok(m !== null, 'build import line must exist')
                if (lit !== null) {
                    assert.strict.equal(m[1], `'${lit}'`)
                }
                assert.strict.equal(vm.runInNewContext(m[1]), v) //字面值還原
                let r = spawnSync(process.execPath, ['--check', `${fd}/index.mjs`], { windowsHide: true, encoding: 'utf8' })
                assert.strict.equal(r.status, 0, r.stderr) //語法正確
                assert.ok(t.includes('import users from \'./tables/users.mjs\'\n'))
            })
        }

        //cps, 原樣寫入時顯示之原始碼與實際不同或不可見之字元(碼位, 跳脫寫法)
        let cps = [
            [0x202e, 'u202e'],
            [0x200e, 'u200e'],
            [0x2066, 'u2066'],
            [0x7f, 'x7f'],
            [0x85, 'x85'],
        ]
        for (let [cp, esc] of cps) {
            it(`I33 fpBuild含U+${cp.toString(16).padStart(4, '0')}時產出檔不含該原字元, 語法正確且還原為原值`, function() {
                //R-03: 雙向控制字元、DEL與C1控制字元亦須跳脫
                let ch = String.fromCharCode(cp)
                let v = `./a${ch}b.mjs`
                let fd = mk('i33')
                put(`${fd}/tables`, 'users.mjs')
                run(`${fd}/tables`, fd, { fpBuild: v })
                let t = fs.readFileSync(`${fd}/index.mjs`, 'utf8')
                assert.ok(!t.includes(ch), 'must not contain the raw character')
                let m = t.match(/^import build from (.*)$/m)
                assert.strict.equal(m[1], '\'./a\\' + esc + 'b.mjs\'')
                assert.strict.equal(vm.runInNewContext(m[1]), v)
                let r = spawnSync(process.execPath, ['--check', `${fd}/index.mjs`], { windowsHide: true, encoding: 'utf8' })
                assert.strict.equal(r.status, 0, r.stderr)
            })
        }

        it(`I34 資料表定義檔夾之路徑含U+202E時產出檔不含該原字元且可載入`, async function() {
            //R-03: 各表之匯入路徑同樣跳脫
            let ch = String.fromCharCode(0x202e)
            let fd = mk('i34')
            put(`${fd}/t${ch}s`, 'users.mjs')
            run(`${fd}/t${ch}s`, fd, { fpBuild: rel(fd, fpBuildReal) })
            let t = fs.readFileSync(`${fd}/index.mjs`, 'utf8')
            assert.ok(!t.includes(ch), 'must not contain the raw character')
            assert.ok(t.startsWith('import users from \'./t\\' + 'u202es/users.mjs\'\n'), 'import path must be escaped')
            let ds = await load(`${fd}/index.mjs`)
            assert.strict.deepStrictEqual(Object.keys(ds), ['users'])
        })

        //資料夾名, 於匯入路徑內依網址規則會被解析成其他意義者; 問號於Windows不可為檔名, 另見I36
        let dirs = [
            ['100%', '100%25'],
            ['a%20b', 'a%2520b'],
            ['c#1', 'c%231'],
            ['%23', '%2523'],
            ['d%#%25', 'd%25%23%2525'],
            ['a b+c&d', 'a b+c&d'],
            ['中文', '中文'],
        ]
        if (!isWin) {
            dirs.push(['q?x', 'q%3Fx'])
        }
        for (let [dir, enc] of dirs) {
            it(`I35 資料表定義檔夾之路徑含[${dir}]時, 匯入路徑只編碼%、#、?, 實際匯入產出檔得該夾之資料表`, async function() {
                //R-03: ES模組之匯入路徑依網址規則解析, 原樣寫入時指到別的檔或被當成片段
                let fd = mk('i35')
                put(`${fd}/${dir}/tables`, 'users.mjs', ctab('right'))
                if (dir === 'a%20b') {
                    put(`${fd}/a b/tables`, 'users.mjs', ctab('wrong')) //原樣寫入時會改讀此檔而不報錯
                }
                let logs = run(`${fd}/${dir}/tables`, fd, { fpBuild: rel(fd, fpBuildReal) })
                assert.strict.deepStrictEqual(logs, ['genIndex done'])
                assert.ok(fs.readFileSync(`${fd}/index.mjs`, 'utf8').startsWith(`import users from './${enc}/tables/users.mjs'\n`))
                let ds = await load(`${fd}/index.mjs`)
                assert.strict.deepStrictEqual(Object.keys(ds), ['users'])
                assert.strict.equal(ds.users.keyTable, 'right')
            })
        }

        it(`I36 資料表定義檔夾之路徑含問號時, 匯入路徑之問號已編碼, 依網址規則解析回原檔`, function() {
            //R-03: Windows不能建立含問號之資料夾, 故於執行genIndex之期間令fs把該夾名對應至另一既有資料夾
            let fd = mk('i36')
            put(`${fd}/q_x/tables`, 'users.mjs')
            let to = (p) => (typeof p === 'string' ? p.replace('q?x', 'q_x') : p)
            let names = ['readdirSync', 'statSync', 'lstatSync', 'realpathSync']
            let origs = names.map((k) => fs[k])
            names.forEach((k, i) => {
                fs[k] = (p, ...a) => origs[i](to(p), ...a)
            })
            fs.realpathSync = (p, ...a) => origs[3](to(p), ...a).replace('q_x', 'q?x') //實際位置仍為含問號之夾名
            fs.realpathSync.native = (p, ...a) => origs[3].native(to(p), ...a)
            try {
                run(`${fd}/q?x/tables`, fd)
            }
            finally {
                names.forEach((k, i) => {
                    fs[k] = origs[i]
                })
            }
            let m = fs.readFileSync(`${fd}/index.mjs`, 'utf8').match(/^import users from '(.*)'$/m)
            assert.ok(m !== null, 'users must be imported')
            assert.strict.equal(m[1], './q%3Fx/tables/users.mjs')
            let u = new URL(m[1], pathToFileURL(`${fd}/index.mjs`))
            assert.strict.equal(u.search, '')
            assert.strict.equal(fileURLToPath(u, { windows: isWin }), path.join(fd, 'q?x', 'tables', 'users.mjs'))
        })

        for (let [title, idxLink, srcLink] of [['fdIndex', true, false], ['fdSrc之上層', false, true], ['fdIndex與fdSrc之上層', true, true]]) {
            it(`I38 ${title}為目錄連結且所指之資料夾在不同深度時, 匯入路徑由實際位置算起, 自連結與自實際位置皆可載入`, async function() {
                //R-03: Node載入產出檔時先取其實際位置, 再由該處解析相對之匯入路徑
                let fd = mk('i38')
                let fdIdx = path.join(fd, 'deep', 'er', 'idx')
                let fdTab = path.join(fd, 'store', 'tables')
                fs.mkdirSync(fdIdx, { recursive: true })
                put(fdTab, 'users.mjs', ctab('right'))
                let links = []
                let mkLink = (target, name) => {
                    let fp = path.join(fd, name)
                    fs.symlinkSync(target, fp, 'junction')
                    links.push(fp)
                    return fp
                }
                try {
                    let useIdx = idxLink ? mkLink(fdIdx, 'linkIdx') : fdIdx
                    let useTab = srcLink ? path.join(mkLink(path.join(fd, 'store'), 'linkStore'), 'tables') : fdTab
                    assert.strict.deepStrictEqual(run(useTab, useIdx, { fpBuild: rel(fdIdx, fpBuildReal) }), ['genIndex done'])
                    assert.ok(fs.readFileSync(`${fdIdx}/index.mjs`, 'utf8').startsWith('import users from \'./../../../store/tables/users.mjs\'\n'))
                    for (let v of [useIdx, fdIdx]) {
                        let ds = await load(`${v}/index.mjs`)
                        assert.strict.equal(ds.users.keyTable, 'right')
                    }
                }
                finally {
                    links.forEach((fp) => fs.rmdirSync(fp)) //只拆連結
                }
                assert.ok(fs.existsSync(`${fdTab}/users.mjs`))
            })
        }

        for (let title of ['linkIdx', 'tables']) {
            it(`I39 ${title === 'tables' ? 'fdSrc' : 'fdIndex'}之實際位置無法取得時, 兩者皆依原寫法計算, 不混用`, function() {
                //R-03: 一為實際位置一為原寫法時, 相對路徑會指到別處
                let fd = mk('i39')
                put(`${fd}/tables`, 'users.mjs')
                fs.mkdirSync(`${fd}/linkIdx`)
                let orig = fs.realpathSync
                let n = 0
                let stub = (p, ...a) => {
                    if (path.basename(String(p)) === title) {
                        n++
                        throw Object.assign(new Error('EACCES: simulated'), { code: 'EACCES' })
                    }
                    return path.join(orig(p, ...a), 'moved') //可取得者之實際位置與原寫法不同
                }
                stub.native = orig.native
                fs.realpathSync = stub
                try {
                    run(`${fd}/tables`, `${fd}/linkIdx`)
                }
                finally {
                    fs.realpathSync = orig
                }
                assert.ok(n >= 1, 'simulated error must be reached')
                assert.ok(fs.readFileSync(`${fd}/linkIdx/index.mjs`, 'utf8').startsWith('import users from \'./../tables/users.mjs\'\n'))
            })
        }

        for (let idxLink of [false, true]) {
            it(`I44 fdSrc本身為目錄連結${idxLink ? '且fdIndex亦為目錄連結' : ''}時照常列舉, 產出與給實際位置者逐字相同, 實際匯入得該夾之資料表`, async function() {
                //R-03: 兩者皆以解析目錄連結後之位置計算; 連結與所指之資料夾在不同深度, 旁邊另有同名之夾
                let fd = mk('i44')
                let fdIdx = path.join(fd, 'deep', 'er', 'idx')
                let fdTab = path.join(fd, 'store', 'v1', 'tables')
                fs.mkdirSync(fdIdx, { recursive: true })
                put(fdTab, 'users.mjs', ctab('right'))
                put(fdTab, 'README.md', '# not a table\n')
                put(path.join(fdTab, 'sub'), 'nested.mjs')
                let links = []
                let mkLink = (target, name) => {
                    let fp = path.join(fd, name)
                    fs.symlinkSync(target, fp, 'junction')
                    links.push(fp)
                    return fp
                }
                try {
                    let useIdx = idxLink ? mkLink(fdIdx, 'linkIdx') : fdIdx
                    let useTab = mkLink(fdTab, 'linkTab')
                    let opt = { fpBuild: rel(fdIdx, fpBuildReal) }
                    assert.strict.deepStrictEqual(run(fdTab, fdIdx, opt), ['genIndex done'])
                    let t = fs.readFileSync(`${fdIdx}/index.mjs`, 'utf8')
                    assert.strict.equal(t, expText(['import users from \'./../../../store/v1/tables/users.mjs\''], ['users'], opt.fpBuild, false))
                    fs.unlinkSync(`${fdIdx}/index.mjs`)
                    assert.strict.deepStrictEqual(run(useTab, useIdx, opt), ['genIndex done'])
                    assert.strict.equal(fs.readFileSync(`${fdIdx}/index.mjs`, 'utf8'), t)
                    for (let v of [useIdx, fdIdx]) {
                        let ds = await load(`${v}/index.mjs`)
                        assert.strict.deepStrictEqual(Object.keys(ds), ['users'])
                        assert.strict.equal(ds.users.keyTable, 'right')
                    }
                }
                finally {
                    links.forEach((fp) => fs.rmdirSync(fp)) //只拆連結
                }
                assert.ok(fs.existsSync(`${fdTab}/users.mjs`))
            })
        }

        it(`I48 fdSrc為一般資料夾時照原寫法列舉, 不改用原生之實際位置(如網路磁碟機, 其原生位置未必能列舉)`, function() {
            //R-03: 只有本身為連結者才取實際位置
            let fd = mk('i48')
            put(`${fd}/tables`, 'users.mjs')
            let native = fs.realpathSync.native
            let real = native(fd)
            let n = 0
            fs.realpathSync.native = (p, ...a) => {
                let r = native(p, ...a)
                if (!r.startsWith(real)) {
                    return r
                }
                n++
                return path.join(real, 'mapped', r.slice(real.length)) //該處不存在
            }
            try {
                run(`${fd}/tables`, fd)
            }
            finally {
                fs.realpathSync.native = native
            }
            assert.ok(n >= 1, 'simulated location must be reached')
            assert.strict.equal(fs.readFileSync(`${fd}/index.mjs`, 'utf8'), expText(['import users from \'./tables/users.mjs\''], ['users'], 'w-data-collector/src/build.mjs', false))
        })

        it(`I45 fdSrc本身為目錄連結而fdIndex之實際位置無法取得時, 兩者皆依原寫法計算, 不混用`, function() {
            //R-03: 同I39; 列舉所用之實際位置不可帶入匯入路徑之計算
            let fd = mk('i45')
            put(`${fd}/store/v1/tables`, 'users.mjs')
            fs.mkdirSync(`${fd}/idx`)
            fs.symlinkSync(path.resolve(`${fd}/store/v1/tables`), path.resolve(`${fd}/linkTab`), 'junction')
            let orig = fs.realpathSync
            let n = 0
            let stub = (p, ...a) => {
                if (path.basename(String(p)) === 'idx') {
                    n++
                    throw Object.assign(new Error('EACCES: simulated'), { code: 'EACCES' })
                }
                return orig(p, ...a)
            }
            stub.native = orig.native
            fs.realpathSync = stub
            try {
                run(`${fd}/linkTab`, `${fd}/idx`)
            }
            finally {
                fs.realpathSync = orig
                fs.rmdirSync(`${fd}/linkTab`) //只拆連結
            }
            assert.ok(n >= 1, 'simulated error must be reached')
            assert.ok(fs.readFileSync(`${fd}/idx/index.mjs`, 'utf8').startsWith('import users from \'./../linkTab/users.mjs\'\n'))
        })

        it(`I46 分隔字元為/之平台, 匯入路徑內之資料夾名稱含反斜線時拋錯, 不寫檔, 不動既有之產出檔`, function() {
            //R-03: ES模組之匯入路徑無法表示名稱內之反斜線(原樣寫入者視同/而指到別的檔, 編碼為%5C者Node拒收), 產出檔必無法載入
            let fd = mk('i46')
            let name = 'we\\ird'
            let msg = 'invalid fdSrc: must not require an import path with a folder name containing a backslash'
            put(fd, 'index.mjs', 'old')
            let e = null
            if (isWin) {
                //Windows之名稱不能含反斜線, 故於執行genIndex之期間令path之分隔字元為/, 並把所得相對路徑內之夾名換成含反斜線者
                put(`${fd}/we_ird/tables`, 'users.mjs')
                let { sep, relative } = path
                let n = 0
                path.sep = '/'
                path.relative = (...a) => {
                    let r = relative(...a).replace(/\\/g, '/')
                    if (r.includes('we_ird')) {
                        n++
                    }
                    return r.replace('we_ird', name)
                }
                try {
                    e = rejected(() => run(`${fd}/we_ird/tables`, fd))
                }
                finally {
                    path.sep = sep
                    path.relative = relative
                }
                assert.strict.equal(n, 1, 'simulated path must be reached')
            }
            else {
                put(`${fd}/${name}/tables`, 'users.mjs', ctab('right'))
                put(`${fd}/we/ird/tables`, 'users.mjs', ctab('wrong'))
                e = rejected(() => run(`${fd}/${name}/tables`, fd))
            }
            assert.ok(e !== null, 'must throw')
            assert.strict.equal(e.message, msg)
            assert.strict.equal(fs.readFileSync(`${fd}/index.mjs`, 'utf8'), 'old')
        })

        it(`I29 分隔字元為/之平台, 檔名含反斜線者為不合法之表名, 照舊以INVALID_TABLE_NAME拋錯, 不寫檔`, function() {
            //R-02第3點、R-03第2點: 只有資料夾名稱含反斜線者才以匯入路徑之訊息拋錯
            let fd = mk('i29')
            let e = null
            if (isWin) {
                //Windows之檔名不能含反斜線, 故於執行genIndex之期間令path視反斜線為名稱之一部分, 並令fs把含反斜線之檔名對應至另一既有檔
                put(`${fd}/tables`, 'a_b.mjs')
                let name = 'a\\b.mjs'
                let has = (p) => typeof p === 'string' && /[\\/]a[\\/]b\.mjs$/.test(p)
                let to = (p) => (has(p) ? `${p.slice(0, -name.length)}a_b.mjs` : p)
                let { sep, relative, basename, dirname } = path
                let { readdirSync, statSync, lstatSync, realpathSync } = fs
                let n = 0
                fs.readdirSync = (p, ...a) => readdirSync(p, ...a).map((v) => (v === 'a_b.mjs' ? name : v))
                fs.statSync = (p, ...a) => statSync(to(p), ...a)
                fs.lstatSync = (p, ...a) => lstatSync(to(p), ...a)
                fs.realpathSync = Object.assign((p, ...a) => realpathSync(to(p), ...a), { native: (p, ...a) => realpathSync.native(to(p), ...a) })
                path.sep = '/'
                path.basename = (p, ...a) => {
                    if (has(p)) {
                        n++
                        return name
                    }
                    return basename(p, ...a)
                }
                path.dirname = (p) => (has(p) ? p.slice(0, -name.length - 1) : dirname(p))
                path.relative = (...a) => relative(...a).replace(/\\/g, '/').replace('a/b.mjs', name)
                try {
                    e = rejected(() => run(`${fd}/tables`, fd))
                }
                finally {
                    Object.assign(path, { sep, relative, basename, dirname })
                    Object.assign(fs, { readdirSync, statSync, lstatSync, realpathSync })
                }
                assert.ok(n >= 1, 'simulated name must be listed')
            }
            else {
                put(`${fd}/tables`, 'a\\b.mjs')
                e = rejected(() => run(`${fd}/tables`, fd))
            }
            assert.ok(e !== null, 'must throw')
            assert.strict.equal(e.code, 'INVALID_TABLE_NAME')
            assert.strict.deepStrictEqual(e.names, ['a\\b.mjs'])
            assert.ok(!fs.existsSync(`${fd}/index.mjs`))
        })

        it(`I49 匯入路徑含%5C之檔Node拒收`, async function() {
            //R-03: I46拋錯之依據; 該限制解除時本案轉紅, 可改回編碼
            let fd = mk('i49')
            put(fd, 'm.mjs', 'import \'./a%5Cb.mjs\'\n')
            await assert.rejects(load(`${fd}/m.mjs`), { code: 'ERR_INVALID_MODULE_SPECIFIER' })
        })

        it(`I37 fpBuild為匯入路徑本身, 其內之%、#、?不另編碼`, function() {
            //R-03: 呼叫端給者即為匯入路徑, 可能已編碼
            let fd = mk('i37')
            put(`${fd}/tables`, 'users.mjs')
            run(`${fd}/tables`, fd, { fpBuild: './a%20b.mjs?v=1#x' })
            assert.ok(fs.readFileSync(`${fd}/index.mjs`, 'utf8').includes('\nimport build from \'./a%20b.mjs?v=1#x\'\n'))
        })

        it(`I31 fpBuild為路徑含引號之真實檔案時可載入`, async function() {
            //P4: 含'之路徑經跳脫後仍指向該檔
            let fd = mk('i31')
            fs.mkdirSync(`${fd}/it's`, { recursive: true })
            fs.writeFileSync(`${fd}/it's/b.mjs`, 'export default function build(c, o) {\n    return { tag: \'stub\', c, o }\n}\n', 'utf8')
            put(`${fd}/tables`, 'users.mjs')
            run(`${fd}/tables`, fd, { fpBuild: './it\'s/b.mjs' })
            let ds = await load(`${fd}/index.mjs`)
            assert.strict.equal(ds.users.tag, 'stub')
            assert.strict.deepStrictEqual(ds.users.o, { useCreateStorage: false })
            assert.strict.equal(ds.users.c.keyTable, 'users')
        })

        it(`I32 資料表定義檔夾之路徑含引號與樣板字樣({cimps}{cnms}{fpBuild}{src}{name}與$&)時內容不被改寫, 產出可載入`, async function() {
            //P4: 路徑代入樣板後被後續之取代再次改寫
            let fd = mk('i32')
            let d = 'd\'q{cimps}{cnms}{fpBuild}{src}{name}$&'
            put(`${fd}/${d}/tables`, 'users.mjs')
            fs.mkdirSync(`${fd}/out`, { recursive: true })
            run(`${fd}/${d}/tables`, `${fd}/out`, { fpBuild: rel(`${fd}/out`, fpBuildReal) })
            let t = fs.readFileSync(`${fd}/out/index.mjs`, 'utf8')
            assert.ok(t.startsWith('import users from \'./../d\\\'q{cimps}{cnms}{fpBuild}{src}{name}$&/tables/users.mjs\'\nimport build from '), t)
            assert.ok(t.includes('let cs = {\n    users,\n}\n'), t)
            let ds = await load(`${fd}/out/index.mjs`)
            assert.strict.deepStrictEqual(Object.keys(ds), ['users'])
        })

    })

    describe(`D5 讀寫目標(P7)`, function() {

        let bads = [
            [undefined, 'must be a non-empty string'],
            [null, 'must be a non-empty string'],
            [123, 'must be a non-empty string'],
            [true, 'must be a non-empty string'],
            [{}, 'must be a non-empty string'],
            [[], 'must be a non-empty string'],
            ['', 'must be a non-empty string'],
            ['   ', 'must be a non-blank string'],
            ['a\0b', 'must not contain a NUL character'],
        ]

        for (let [v, d] of bads) {
            for (let name of ['fdSrc', 'fdIndex']) {
                it(`I40 ${name}為${JSON.stringify(v) ?? 'undefined'}時拋錯invalid ${name}: ${d}, 且不寫檔`, function() {
                    //P7: 未檢即使用(fdIndex為''時寫到工作目錄)
                    let fd = mk('i40')
                    put(`${fd}/tables`, 'users.mjs')
                    let fdSrc = name === 'fdSrc' ? v : `${fd}/tables`
                    let fdIndex = name === 'fdIndex' ? v : fd
                    let err = rejected(() => genIndex(fdSrc, fdIndex))
                    assert.strict.equal(err.message, `invalid ${name}: ${d}`)
                    assert.ok(!fs.existsSync(`${fd}/index.mjs`), 'must not write')
                    assert.ok(!fs.existsSync('./index.mjs'), 'must not write to cwd')
                })
            }
        }

        it(`I41 fdSrc先於fdIndex檢查, 兩者皆無效時報fdSrc`, function() {
            //P7: 檢查順序固定
            let err = rejected(() => genIndex('', ''))
            assert.strict.equal(err.message, 'invalid fdSrc: must be a non-empty string')
        })

        it(`I42 fdSrc不是既有資料夾時拋錯且不寫檔`, function() {
            //P7: 列舉失敗不留副作用
            let fd = mk('i42')
            rejected(() => genIndex(`${fd}/none`, fd))
            put(fd, 'f.mjs')
            rejected(() => genIndex(`${fd}/f.mjs`, fd))
            assert.ok(!fs.existsSync(`${fd}/index.mjs`))
        })

        for (let title of ['為懸空之目錄連結', '為目錄連結而實際位置無法取得']) {
            it(`I47 fdSrc${title}時拋列舉之固定訊息, 不寫檔`, function() {
                //P7: 不能解析者照原寫法交由列舉函數判定, 訊息不因此改變
                let fd = mk('i47')
                put(`${fd}/tables`, 'users.mjs')
                fs.symlinkSync(path.resolve(`${fd}/tables`), path.resolve(`${fd}/linkTab`), 'junction')
                let native = fs.realpathSync.native
                let n = 0
                if (title === '為懸空之目錄連結') {
                    fs.rmSync(`${fd}/tables`, { recursive: true, force: true })
                }
                else {
                    fs.realpathSync.native = (p, ...a) => {
                        if (path.basename(String(p)) === 'linkTab') {
                            n++
                            throw Object.assign(new Error('EACCES: simulated'), { code: 'EACCES' })
                        }
                        return native(p, ...a)
                    }
                }
                let err = null
                try {
                    err = rejected(() => genIndex(`${fd}/linkTab`, fd))
                }
                finally {
                    fs.realpathSync.native = native
                    fs.rmdirSync(`${fd}/linkTab`) //只拆連結
                }
                assert.strict.equal(err.message, 'invalid fd: must be an existing folder')
                assert.strict.equal(err.code, 'ENOTDIR')
                assert.strict.equal(n >= 1, title !== '為懸空之目錄連結')
                assert.ok(!fs.existsSync(`${fd}/index.mjs`))
            })
        }

        for (let [title, mkIndex] of [['不存在', (fd) => `${fd}/none`], ['為檔案', (fd) => `${fd}/file`], ['為懸空之目錄連結', (fd) => `${fd}/link`]]) {
            it(`I50 fdIndex${title}時於開始前拋錯, 不讀取資料表定義檔, 不建立資料夾, 不印genIndex done`, function() {
                //R-05: 寫入目標先檢查; fdSrc亦不存在而訊息為fdIndex者, 即尚未列舉fdSrc
                let fd = mk('i50')
                put(`${fd}/tables`, 'users.mjs')
                put(fd, 'file', 'FILE\n')
                if (title === '為懸空之目錄連結') {
                    fs.mkdirSync(`${fd}/gone`)
                    try {
                        fs.symlinkSync(path.resolve(`${fd}/gone`), path.resolve(`${fd}/link`), 'junction')
                    }
                    catch (err) {
                        this.skip() //無建立連結之權限
                    }
                    fs.rmdirSync(`${fd}/gone`)
                }
                let before = fs.readdirSync(fd).sort()
                let logs = []
                let orig = console.log
                console.log = (...a) => logs.push(a.join(' '))
                let errs = []
                try {
                    errs.push(rejected(() => genIndex(`${fd}/tables`, mkIndex(fd))))
                    errs.push(rejected(() => genIndex(`${fd}/noneSrc`, mkIndex(fd))))
                }
                finally {
                    console.log = orig
                }
                assert.strict.deepStrictEqual(errs.map((v) => v.message), ['invalid fdIndex: must be an existing folder', 'invalid fdIndex: must be an existing folder'])
                assert.strict.deepStrictEqual(fs.readdirSync(fd).sort(), before)
                assert.strict.equal(fs.readFileSync(`${fd}/file`, 'utf8'), 'FILE\n')
                assert.strict.deepStrictEqual(logs, [])
            })
        }

        for (let [title, mkSrc, mkIndex] of [['fdIndex', (v) => v, (v) => `\\\\?\\${v}`], ['fdSrc', (v) => `\\\\?\\${v}`, (v) => v]]) {
            it(`I43 ${title}之根與另一者不同(Windows)時拋固定訊息, 既有之index.mjs不變, 不印genIndex done`, function() {
                //R-03: 沒有相對路徑可寫, 原樣寫入絕對路徑時產出檔無法載入
                if (!isWin) {
                    this.skip()
                }
                let fd = mk('i43')
                put(`${fd}/tables`, 'users.mjs')
                fs.writeFileSync(`${fd}/index.mjs`, 'OLD\n', 'utf8')
                let logs = []
                let orig = console.log
                console.log = (...a) => logs.push(a.join(' '))
                let err = null
                try {
                    err = rejected(() => genIndex(mkSrc(path.join(fd, 'tables')), mkIndex(fd)))
                }
                finally {
                    console.log = orig
                }
                assert.strict.equal(err.message, 'invalid fdSrc: must be on the same drive or share as fdIndex')
                assert.strict.equal(fs.readFileSync(`${fd}/index.mjs`, 'utf8'), 'OLD\n')
                assert.strict.deepStrictEqual(fs.readdirSync(fd).sort(), ['index.mjs', 'tables'])
                assert.strict.deepStrictEqual(logs, [])
            })
        }

    })

    describe(`D4 寫檔`, function() {

        it(`I53 寫檔遇系統錯誤時拋固定訊息, 錯誤代碼置於code, 既有之index.mjs不變, 不印genIndex done`, function() {
            //D4、R-04: 經chkFsResult檢查, 訊息不帶路徑
            let fd = mk('i53')
            put(`${fd}/tables`, 'users.mjs')
            fs.writeFileSync(`${fd}/index.mjs`, 'OLD\n', 'utf8')
            let orig = fs.writeFileSync
            let origLog = console.log
            let logs = []
            let err = null
            fs.writeFileSync = () => {
                throw Object.assign(new Error('ENOSPC: simulated'), { code: 'ENOSPC' })
            }
            console.log = (...a) => logs.push(a.join(' '))
            try {
                err = rejected(() => genIndex(`${fd}/tables`, fd))
            }
            finally {
                fs.writeFileSync = orig
                console.log = origLog
            }
            assert.strict.equal(err.message, 'failed to write index file')
            assert.strict.equal(err.code, 'ENOSPC')
            assert.strict.equal(fs.readFileSync(`${fd}/index.mjs`, 'utf8'), 'OLD\n')
            assert.strict.deepStrictEqual(logs, [])
        })

        it(`I51 fnIndex指向既有資料夾時拋錯, 資料夾與暫存檔皆不變, 不印genIndex done`, function() {
            //D4: 目標非一般檔即失敗; code為wsemi所給之狀態不合代碼
            let fd = mk('i51')
            put(`${fd}/tables`, 'users.mjs')
            fs.mkdirSync(`${fd}/index.mjs`, { recursive: true })
            let logs = []
            let orig = console.log
            console.log = (...a) => logs.push(a.join(' '))
            let err = null
            try {
                err = rejected(() => genIndex(`${fd}/tables`, fd))
            }
            finally {
                console.log = orig
            }
            assert.strict.equal(err.message, 'failed to write index file')
            assert.strict.equal(err.code, 'EISDIR')
            assert.strict.equal(Object.hasOwn(err, 'cause'), false)
            assert.ok(fs.statSync(`${fd}/index.mjs`).isDirectory())
            assert.strict.deepStrictEqual(fs.readdirSync(fd).sort(), ['index.mjs', 'tables'])
            assert.strict.deepStrictEqual(logs, [])
        })

        it(`I52 成功時取代既有之index.mjs, 印一次genIndex done, 無暫存檔殘留`, function() {
            //D4: 原子寫入以改名取代, 不留暫存
            let fd = mk('i52')
            put(`${fd}/tables`, 'users.mjs')
            fs.writeFileSync(`${fd}/index.mjs`, 'OLD\n', 'utf8')
            let logs = run(`${fd}/tables`, fd)
            assert.strict.deepStrictEqual(logs, ['genIndex done'])
            assert.ok(fs.readFileSync(`${fd}/index.mjs`, 'utf8').startsWith('import users from '))
            assert.strict.deepStrictEqual(fs.readdirSync(fd).sort(), ['index.mjs', 'tables'])
        })

    })

    describe(`D6 選項`, function() {

        let bads = [
            ['opt為null', null],
            ['各鍵型別不符', { fpBuild: 123, useCreateStorage: 'true' }],
            ['fpBuild為空字串', { fpBuild: '' }],
            ['各鍵為null', { fpBuild: null, fnIndex: null, useCreateStorage: null }],
        ]

        for (let [title, opt] of bads) {
            it(`I60 ${title}時取預設`, function() {
                //D6: 非預期之輸入視為未給(K3)
                let fd = mk('i60')
                put(`${fd}/tables`, 'users.mjs')
                run(`${fd}/tables`, fd, opt)
                let t = fs.readFileSync(`${fd}/index.mjs`, 'utf8')
                assert.strict.equal(t, expText(['import users from \'./tables/users.mjs\''], ['users'], 'w-data-collector/src/build.mjs', false))
            })
        }

        let badsStrict = [
            ['opt為陣列', [], 'invalid opt: must be a readable object'],
            ['opt為字串', 'x', 'invalid opt: must be a readable object'],
            ['opt為函數', () => {}, 'invalid opt: must be a readable object'],
            ['fnIndex為物件', { fnIndex: {} }, 'invalid opt.fnIndex: must be a non-empty string'],
            ['fnIndex為數字', { fnIndex: 123 }, 'invalid opt.fnIndex: must be a non-empty string'],
            ['fnIndex為空字串', { fnIndex: '' }, 'invalid opt.fnIndex: must be a non-empty string'],
            ['fnIndex為純空白', { fnIndex: '  ' }, 'invalid opt.fnIndex: must be a non-blank string'],
        ]

        for (let [title, opt, msg] of badsStrict) {
            it(`I62 ${title}時拋錯, 既有之index.mjs不被覆寫`, function() {
                //fnIndex決定寫入之檔(K3例外之鍵): 退回預設會覆寫另一個檔
                let fd = mk('i62')
                put(`${fd}/tables`, 'users.mjs')
                fs.writeFileSync(`${fd}/index.mjs`, 'OLD\n', 'utf8')
                let err = rejected(() => genIndex(`${fd}/tables`, fd, opt))
                assert.strict.equal(err.message, msg)
                assert.strict.equal(fs.readFileSync(`${fd}/index.mjs`, 'utf8'), 'OLD\n')
                assert.strict.deepStrictEqual(fs.readdirSync(fd).sort(), ['index.mjs', 'tables'])
            })
        }

        for (let v of ['../out.mjs', '..', '.', 'sub/x.mjs', 'sub\\x.mjs', 'C:x.mjs', 'nul.mjs', 'a?.mjs', path.resolve(`${fdBase}/i63/abs.mjs`)]) {
            it(`I63 fnIndex為${path.isAbsolute(v) ? '絕對路徑' : JSON.stringify(v)}(不是單一檔名)時拋固定訊息, 不寫任何檔`, function() {
                //R-05: 儲存位置為fdIndex下fnIndex, 不可寫到夾外
                let fd = mk('i63')
                put(`${fd}/tables`, 'users.mjs')
                fs.mkdirSync(`${fd}/idx/sub`, { recursive: true })
                let err = rejected(() => genIndex(`${fd}/tables`, `${fd}/idx`, { fnIndex: v }))
                assert.ok(err.message.startsWith('invalid opt.fnIndex: must be a single file or folder name ('), err.message)
                assert.ok(!err.message.includes(fd), 'message must not echo the input')
                assert.strict.deepStrictEqual(fs.readdirSync(fd).sort(), ['idx', 'tables'])
                assert.strict.deepStrictEqual(fs.readdirSync(`${fd}/idx`, { recursive: true }), ['sub'])
            })
        }

        it(`I61 opt.debug為true時無效之鍵仍取預設並經funLog警告(逐字比對標籤、說明與預設值描述)`, function() {
            //D6: 以getOptReader讀(debug警告出口); 警告之標籤(fn)、鍵、種類說明與預設值描述皆為程式常數, 逐字釘住
            getOptReader.resetWarned() //警告同tag、同鍵每行程只一次, 先重設
            let fd = mk('i61')
            put(`${fd}/tables`, 'users.mjs')
            let msgs = []
            let infos = []
            let funLog = (msg, info) => {
                msgs.push(msg)
                infos.push([info.fn, info.reason, info.key])
            }
            run(`${fd}/tables`, fd, { fpBuild: 123, useCreateStorage: 'x', debug: true, funLog })
            assert.strict.deepStrictEqual(msgs, [
                '[w-data-collector genIndex] invalid opt.fpBuild: must be a non-empty string, using default \'w-data-collector/src/build.mjs\'',
                '[w-data-collector genIndex] invalid opt.useCreateStorage: must be a boolean, using default false',
            ])
            assert.strict.deepStrictEqual(infos, [
                ['w-data-collector genIndex', 'invalid', 'fpBuild'],
                ['w-data-collector genIndex', 'invalid', 'useCreateStorage'],
            ])
            assert.ok(fs.readFileSync(`${fd}/index.mjs`, 'utf8').includes('import build from \'w-data-collector/src/build.mjs\''))
        })

        it(`I64 fnIndex無效而拋錯時不輸出其他鍵之警告, 其後有效之呼叫照常警告`, function() {
            //R-06: 給了而無效即拒之鍵先判, 警告後出; 警告同tag、同鍵每行程只一次, 失敗之呼叫不可先用掉
            getOptReader.resetWarned()
            let fd = mk('i64')
            put(`${fd}/tables`, 'users.mjs')
            let msgs = []
            let funLog = (msg) => msgs.push(msg)
            let bads = { fpBuild: 123, useCreateStorage: 'x', debug: true, funLog }
            for (let opt of [{ ...bads, fnIndex: '' }, { ...bads, fnIndex: '../x.mjs' }]) {
                let err = rejected(() => genIndex(`${fd}/tables`, fd, opt))
                assert.ok(err.message.startsWith('invalid opt.fnIndex: '), err.message)
                assert.strict.deepStrictEqual(msgs, [])
            }
            run(`${fd}/tables`, fd, bads)
            assert.strict.equal(msgs.length, 2)
        })

    })

})
