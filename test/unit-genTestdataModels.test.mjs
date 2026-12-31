import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import assert from 'assert/strict'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import build from '../src/build.mjs'
import genTestdata from '../src/genTestdata.mjs'


//規格對應(規則帳本R-09: genTestdata之等待與ds、wo檢查):
//  N1. opt.genModelsByTabs可為同步或非同步, 等待完成後才印genModels done並寫入第1張表; 失敗即原錯外拋, 不寫入, 不印任一done
//  N2. ds須為物件, 否則reject固定訊息, 先於genModelsByTabs; 空物件代表沒有資料表而照常完成
//  N3. 依ds之鍵序逐表處理, 表名含點者照常處理, 沒有funTestAndSave者略過
//  N4. wo於產生models與任何寫入之前檢查: 由build產生而有funTest之資料表逐表檢查, 任一表不符即reject原訊息, 整批不寫入
//  N5. ds之各鍵須與該表之keyTable相同, 不同即reject並列出表名, 先於呼叫任何函數與寫入; 沒有keyTable之自製項目不檢查

let okSave = { n: 1, nInserted: 1, nModified: 0, ok: 1 }

let settings = { id: { name: '主鍵', type: 'STRING' } }

//genCase, 產生ds、wo與事件記錄(寫入與console.log依發生順序記於evs)
function genCase(keyTables = ['tabB', 'tabA']) {
    let evs = []
    let ds = {}
    let wo = {}
    for (let k of keyTables) {
        ds[k] = build({ keyTable: k, settings, funTest: () => [{ id: `${k}-1` }] })
        wo[k] = {
            save: async (rs) => {
                evs.push(`save:${rs.map((v) => v.id).join(',')}`)
                return rs.map(() => okSave)
            },
        }
    }
    return { ds, wo, evs }
}

//exec, 執行genTestdata, console.log記於evs, 回傳錯誤(成功為null)
async function exec(evs, ...args) {
    let orig = console.log
    console.log = (...a) => evs.push(`log:${a[0]}`)
    try {
        await genTestdata(...args)
        return null
    }
    catch (err) {
        return { err }
    }
    finally {
        console.log = orig
    }
}


describe(`genTestdata models`, function() {

    describe(`N1 等待genModelsByTabs`, function() {

        it(`T50 genModelsByTabs為延後完成之非同步函數時, 先完成才印genModels done與寫入第1張表`, async function() {
            //N1: 不等待時寫入會先於模型檔產生
            let { ds, wo, evs } = genCase()
            let genModelsByTabs = async (fd, tabs) => {
                evs.push(`start:${fd}:${Object.keys(tabs).join(',')}`)
                for (let i = 0; i < 20; i++) {
                    await new Promise((resolve) => setImmediate(resolve))
                }
                evs.push('end')
            }
            let r = await exec(evs, ds, wo, { useGenModels: true, genModelsByTabs, fdModels: './m' })
            assert.equal(r, null)
            assert.deepEqual(evs, ['start:./m:tabB,tabA', 'end', 'log:genModels done', 'save:tabB-1', 'save:tabA-1', 'log:genTestdata done'])
        })

        let e = new Error('gen fail')
        let fails = [
            ['為reject之非同步函數', async () => {
                throw e
            }],
            ['延後reject', async () => {
                await new Promise((resolve) => setImmediate(resolve))
                throw e
            }],
            ['同步拋錯', () => {
                throw e
            }],
        ]
        for (let [title, genModelsByTabs] of fails) {
            it(`T51 genModelsByTabs${title}時原錯外拋, 不寫入, 不印任一done, 沒有未處理之rejection`, async function() {
                //N1: 失敗不可回報成功
                let { ds, wo, evs } = genCase()
                let uns = []
                let lis = process.listeners('unhandledRejection')
                process.removeAllListeners('unhandledRejection')
                let onUn = (err) => uns.push(err)
                process.on('unhandledRejection', onUn)
                let r = null
                try {
                    r = await exec(evs, ds, wo, { useGenModels: true, genModelsByTabs })
                    for (let i = 0; i < 5; i++) {
                        await new Promise((resolve) => setImmediate(resolve))
                    }
                }
                finally {
                    process.removeListener('unhandledRejection', onUn)
                    lis.forEach((f) => process.on('unhandledRejection', f))
                }
                assert.deepEqual(evs, [])
                assert.notEqual(r, null, 'must reject')
                assert.equal(r.err, e)
                assert.deepEqual(uns, [])
            })
        }

    })

    describe(`N2 ds`, function() {

        for (let [title, v] of [['undefined', undefined], ['null', null], ['陣列', []], ['字串', 'x'], ['數字', 5], ['函數', () => {}]]) {
            it(`T52 ds為${title}時reject固定訊息, 不呼叫genModelsByTabs, 不印done`, async function() {
                //N2: 沒有鍵可列舉時會靜默成功
                let { wo, evs } = genCase()
                let r = await exec(evs, v, wo, { useGenModels: true, genModelsByTabs: () => evs.push('models') })
                assert.notEqual(r, null, 'must reject')
                assert.equal(r.err.message, 'invalid ds: must be an object')
                assert.deepEqual(evs, [])
            })
        }

        for (let [title, opt] of [['陣列', []], ['fdModels無效', { fdModels: '' }]]) {
            it(`T52 ds與opt(${title})皆無效時, 訊息為ds者`, async function() {
                //N2: ds之檢查先於讀取opt
                let { wo, evs } = genCase()
                let r = await exec(evs, undefined, wo, opt)
                assert.notEqual(r, null, 'must reject')
                assert.equal(r.err.message, 'invalid ds: must be an object')
                assert.deepEqual(evs, [])
            })
        }

        it(`T53 ds為空物件時照常完成`, async function() {
            //N2: 沒有資料表
            let evs = []
            let r = await exec(evs, {}, {}, { useGenModels: true, genModelsByTabs: (fd, tabs) => evs.push(tabs) })
            assert.equal(r, null)
            assert.deepEqual(evs, [{}, 'log:genModels done', 'log:genTestdata done'])
        })

    })

    describe(`N3 逐表`, function() {

        it(`T54 資料表鍵名含點者照常寫入, 不靜默略過`, async function() {
            //N3: 鍵名不當成路徑字串解析
            let { ds, wo, evs } = genCase(['PM2.5', 'tabA'])
            let r = await exec(evs, ds, wo)
            assert.equal(r, null)
            assert.deepEqual(evs, ['save:PM2.5-1', 'save:tabA-1', 'log:genTestdata done'])
        })

        it(`T56 資料表鍵名為__proto__者照常寫入, 傳入genModelsByTabs之各表設定亦含該表`, async function() {
            //N3、R-11: 以一般指派寫入時改到物件之原型而缺該表
            let evs = []
            let own = (o, k, value) => Object.defineProperty(o, k, { value, writable: true, enumerable: true, configurable: true })
            let ds = {}
            let wo = {}
            for (let k of ['__proto__', 'tabA']) {
                own(ds, k, build({ keyTable: k, settings, funTest: () => [{ id: `${k}-1` }] }))
                own(wo, k, {
                    save: async (rs) => {
                        evs.push(`save:${rs.map((v) => v.id).join(',')}`)
                        return rs.map(() => okSave)
                    },
                })
            }
            let tabs = null
            let genModelsByTabs = (fd, v) => {
                tabs = v
            }
            let r = await exec(evs, ds, wo, { useGenModels: true, genModelsByTabs, fdModels: './m' })
            assert.equal(r, null)
            assert.deepEqual(evs, ['log:genModels done', 'save:__proto__-1', 'save:tabA-1', 'log:genTestdata done'])
            assert.deepEqual(Object.keys(tabs), ['__proto__', 'tabA'])
            assert.equal(Object.getPrototypeOf(tabs), Object.prototype)
            for (let k of ['__proto__', 'tabA']) {
                assert.equal(Object.getOwnPropertyDescriptor(tabs, k).value, settings)
            }
        })

        it(`T55 沒有funTestAndSave之資料表略過, 其餘照常寫入`, async function() {
            //N3: 未給funTest之資料表沒有測試資料
            let { ds, wo, evs } = genCase()
            ds = { none: build({ keyTable: 'none', settings }), ...ds }
            let r = await exec(evs, ds, wo)
            assert.equal(r, null)
            assert.deepEqual(evs, ['save:tabB-1', 'save:tabA-1', 'log:genTestdata done'])
        })

    })

    describe(`N4 wo先於任何副作用檢查`, function() {

        //bads, 各為[說明, 由有效之wo取得無效之wo, 訊息], 資料表依序為tabB、tabA
        let noop = () => {}
        let bads = [
            ['為undefined', () => undefined, 'invalid wo: must be a non-empty object'],
            ['為null', () => null, 'invalid wo: must be a non-empty object'],
            ['為空物件', () => ({}), 'invalid wo: must be a non-empty object'],
            ['為陣列', () => [1], 'invalid wo: must be a non-empty object'],
            ['缺第1張表', (wo) => ({ tabA: wo.tabA }), 'keyTable[tabB] is not in wo'],
            ['缺後面之表', (wo) => ({ tabB: wo.tabB }), 'keyTable[tabA] is not in wo'],
            ['後面之表沒有save', (wo) => ({ ...wo, tabA: {} }), 'invalid wo[tabA].save: must be a function'],
            ['後面之表須有createStorage而沒有', (wo) => ({ ...wo, tabB: { ...wo.tabB, createStorage: noop } }), 'invalid wo[tabA].createStorage: must be a function', { useCreateStorage: true }],
        ]

        for (let [title, fun, msg, optBuild] of bads) {
            for (let useGenModels of [true, false]) {
                it(`T57 wo${title}時(useGenModels為${useGenModels})reject原訊息, 不產生models, 不執行任一表之funTest與寫入, 不印done`, async function() {
                    //N4: 於產生models與寫入第1張表之前檢查全部待寫入之資料表
                    let { wo, evs } = genCase()
                    let ds = {}
                    for (let k of ['tabB', 'tabA']) {
                        ds[k] = build({ keyTable: k, settings, funTest: () => evs.push('funTest') }, optBuild)
                    }
                    let r = await exec(evs, ds, fun(wo), { useGenModels, genModelsByTabs: () => evs.push('models'), fdModels: './m' })
                    assert.notEqual(r, null, 'must reject')
                    assert.equal(r.err.message, msg)
                    assert.deepEqual(evs, [])
                })
            }
        }

        for (let useGenModels of [true, false]) {
            it(`T63 ds之鍵與keyTable不同時(useGenModels為${useGenModels})reject並列出全部不同之表名, 不呼叫任何函數, 不寫入, 不印done`, async function() {
                //N5: 產生models以ds之鍵為表名, 寫入以keyTable為表名, 不同時兩者指到不同之資料表; 沒有funTest之表亦會產生models, 故同樣檢查
                let { ds, wo, evs } = genCase(['tabA', 'tabB', 'tabC'])
                let fun = () => evs.push('funTest')
                let r = await exec(evs, {
                    'tabA': ds.tabA,
                    'b.x': build({ keyTable: 'tabB', settings, funTest: fun }),
                    'TabC': build({ keyTable: 'tabC', settings }),
                }, wo, { useGenModels, genModelsByTabs: () => evs.push('models'), fdModels: './m' })
                assert.notEqual(r, null, 'must reject')
                assert.equal(r.err.message, 'invalid ds: must use the keyTable of each table as its key, but not for table[b.x, TabC]')
                assert.deepEqual(evs, [])
            })
        }

        it(`T64 ds之鍵與keyTable不同而wo亦無效時, 訊息為ds者; opt.fdModels亦無效時為fdModels者`, async function() {
            //N5: wo之檢查以keyTable取表, 其訊息指不出原因; 寫入目標之鍵先判(R-06之次序)
            let evs = []
            let ds = { a: build({ keyTable: 'b', settings, funTest: noop }) }
            let r = await exec(evs, ds, {})
            assert.equal(r?.err.message, 'invalid ds: must use the keyTable of each table as its key, but not for table[a]')
            r = await exec(evs, ds, {}, { fdModels: '' })
            assert.equal(r?.err.message, 'invalid opt.fdModels: must be a non-empty string')
            assert.deepEqual(evs, [])
        })

        it(`T58 沒有funTest之資料表不須在wo內; 沒有任何待寫入之資料表時不檢查wo`, async function() {
            //N4: 只檢查會用到wo之資料表
            let none = build({ keyTable: 'none', settings })
            let { ds, wo, evs } = genCase()
            let r = await exec(evs, { none, ...ds }, wo)
            assert.equal(r, null)
            assert.deepEqual(evs, ['save:tabB-1', 'save:tabA-1', 'log:genTestdata done'])
            for (let v of [undefined, {}]) {
                evs = []
                r = await exec(evs, { none }, v, { useGenModels: true, genModelsByTabs: () => evs.push('models') })
                assert.equal(r, null)
                assert.deepEqual(evs, ['models', 'log:genModels done', 'log:genTestdata done'])
            }
        })

        it(`T59 不由build產生之funTestAndSave無從得知其所需之介面, 照常執行而不檢查wo`, async function() {
            //N4: 自製之資料表項目原樣傳入wo, 由其自行檢查
            let { ds, wo, evs } = genCase()
            let own = {
                funTestAndSave: async (v) => {
                    evs.push(v === wo)
                },
            }
            let r = await exec(evs, { own, ...ds }, wo)
            assert.equal(r, null)
            assert.deepEqual(evs, [true, 'save:tabB-1', 'save:tabA-1', 'log:genTestdata done'])
            evs = []
            r = await exec(evs, { own }, undefined)
            assert.equal(r, null)
            assert.deepEqual(evs, [false, 'log:genTestdata done'])
        })

        it(`T60 ds由另一份套件之build產生時(如收集物件匯入src而genTestdata取自dist)亦先檢查wo`, async function() {
            //N4: 兩份套件之模組實例不同, 檢查函數須以跨實例相同之鍵取得
            let fd = path.resolve('./test/_tmp/genTestdataModels')
            fs.rmSync(fd, { recursive: true, force: true })
            try {
                fs.cpSync('./src', fd, { recursive: true })
                let { default: build2 } = await import(pathToFileURL(`${fd}/build.mjs`).href)
                assert.notEqual(build2, build)
                let evs = []
                let ds = {}
                for (let k of ['tabB', 'tabA']) {
                    ds[k] = build2({ keyTable: k, settings, funTest: () => evs.push('funTest') })
                }
                let r = await exec(evs, ds, { tabB: { save: noop } }, { useGenModels: true, genModelsByTabs: () => evs.push('models') })
                assert.notEqual(r, null, 'must reject')
                assert.equal(r.err.message, 'keyTable[tabA] is not in wo')
                assert.deepEqual(evs, [])
            }
            finally {
                fs.rmSync(fd, { recursive: true, force: true })
                try {
                    fs.rmdirSync('./test/_tmp') //僅於已無其他測試之中介資料夾時刪除
                }
                catch (err) {}
            }
        })

        it(`T61 檢查函數附於funTestAndSave且不可列舉, 鍵為跨版本之約定而不變`, function() {
            //N4: 資料表項目之鍵不增加; 鍵改變時不同版本之build與genTestdata即不相認
            let { ds } = genCase()
            assert.deepEqual(Object.keys(ds.tabA), ['keyTable', 'settings', 'funTest', 'tableNameCht', 'tableNameEng', 'keys', 'kpType', 'kpHead', 'parser', 'funNew', 'funTestAndSave', 'ext'])
            let key = Symbol.for('w-data-collector chkWo')
            assert.equal(typeof ds.tabA.funTestAndSave[key], 'function')
            assert.equal(Object.prototype.propertyIsEnumerable.call(ds.tabA.funTestAndSave, key), false)
        })

        it(`T62 wo或opt.fdModels無效而reject時不輸出其他鍵之警告, 其後有效之呼叫照常警告`, async function() {
            //R-06: 必要參數與給了而無效即拒之鍵先判, 警告後出; 警告同tag、同鍵每行程只一次, 失敗之呼叫不可先用掉
            getOptReader.resetWarned()
            let msgs = []
            let opt = { useGenModels: 'x', genModelsByTabs: 'f', debug: true, funLog: (msg) => msgs.push(msg) }
            let { ds, wo, evs } = genCase()
            for (let [v, o, msg] of [
                [{}, opt, 'invalid wo: must be a non-empty object'],
                [wo, { ...opt, fdModels: '' }, 'invalid opt.fdModels: must be a non-empty string'],
                [{}, { ...opt, fdModels: '' }, 'invalid opt.fdModels: must be a non-empty string'],
            ]) {
                let r = await exec(evs, ds, v, o)
                assert.notEqual(r, null, 'must reject')
                assert.equal(r.err.message, msg)
                assert.deepEqual(msgs, [])
            }
            assert.equal(await exec(evs, ds, wo, opt), null)
            assert.equal(msgs.length, 2)
        })

    })

})
