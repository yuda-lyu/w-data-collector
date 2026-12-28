import assert from 'assert/strict'
import build from '../src/build.mjs'
import genTestdata from '../src/genTestdata.mjs'


//規格對應(規則帳本R-09: genTestdata之等待與ds檢查):
//  N1. opt.genModelsByTabs可為同步或非同步, 等待完成後才印genModels done並寫入第1張表; 失敗即原錯外拋, 不寫入, 不印任一done
//  N2. ds須為物件, 否則reject固定訊息, 先於genModelsByTabs; 空物件代表沒有資料表而照常完成
//  N3. 依ds之鍵序逐表處理, 表名含點者照常處理, 沒有funTestAndSave者略過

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

})
