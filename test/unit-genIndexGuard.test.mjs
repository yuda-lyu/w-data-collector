import fs from 'fs'
import path from 'path'
import assert from 'assert'
import vm from 'vm'
import { spawnSync } from 'child_process'
import { pathToFileURL } from 'url'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import genIndex from '../src/genIndex.mjs'


//規格對應(排程第999項 dc999, genIndex產出可載入之index.mjs, 寫入目標先檢):
//  D1. 列舉只取fdSrc第1層之一般檔, 副檔名.mjs與.js(大小寫須相符), 並排除本次之產出檔(以路徑比對, 不以名稱猜)
//  D2. 名稱不是合法識別字, 為保留字(含產出程式碼已宣告之build、cs、ds)或重複者: 拋錯且不寫檔, 訊息為固定詞彙, 不自動改名, 檔名放在err.names
//  D3. 產出內容中之字串以能正確跳脫之方式產生; 對正常輸入, 產出之index.mjs逐字同改前
//  D4. 寫檔以原子寫入, 回傳須檢查, 失敗即拋錯, genIndex done只在寫成後印
//  D5. fdSrc、fdIndex以chkPath(nonBlank)檢查, 無效即拋錯且先於任何寫入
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

        it(`I15 路徑無法解析為實際路徑時(如懸空之連結)退回絕對路徑比對, 仍排除前次之產出檔且不誤排除資料表`, function() {
            //D1: 退回路徑; 無權限建立連結之環境無從做出懸空連結, 故於執行genIndex之期間令realpath對.mjs路徑拋錯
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
            [`a${String.fromCharCode(0)}b`, 'a\\' + 'u0000b'],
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

    })

    describe(`D4 寫檔`, function() {

        it(`I50 fdIndex資料夾不存在時拋錯, 不建立資料夾, 不印genIndex done`, function() {
            //D4: 失敗即拋錯(同writeFileSync之行為, 不因原子寫入而多建資料夾)
            let fd = mk('i50')
            put(`${fd}/tables`, 'users.mjs')
            let logs = []
            let orig = console.log
            console.log = (...a) => logs.push(a.join(' '))
            let err = null
            try {
                err = rejected(() => genIndex(`${fd}/tables`, `${fd}/none`))
            }
            finally {
                console.log = orig
            }
            assert.strict.equal(err.message, 'failed to write index file')
            assert.ok(err.cause !== undefined, 'cause must carry the write error')
            assert.ok(!fs.existsSync(`${fd}/none`), 'must not create folder')
            assert.strict.deepStrictEqual(logs, [])
        })

        it(`I51 fnIndex指向既有資料夾時拋錯, 資料夾與暫存檔皆不變, 不印genIndex done`, function() {
            //D4: 目標非一般檔即失敗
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

    })

})
