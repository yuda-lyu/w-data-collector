import { inspect } from 'util'
import assert from 'assert/strict'
import build from '../src/build.mjs'


//規格對應(規則帳本R-08: build產生之funTestAndSave):
//  S1. 檢查wo、資料表、save、createStorage皆先於funTest、createStorage與save, 無效即reject固定訊息, 不輸出console
//  S2. funTest拋錯或reject: 訊息帶資料表名與原訊息, cause為原錯, code只帶非空字串且不從cause取, 三者皆取自遮罩憑證後之結果
//  S3. funTest須回傳陣列或物件; 空陣列與空物件為沒有測試資料, resolve undefined且不寫入
//  S4. 寫入結果經getItemsFail逐筆判定, 應有筆數於呼叫save前取得, 未確認者列於訊息(至多10筆並附總筆數); 全部成功時resolve原測試資料
//  S5. 訊息內之id與err皆先逐值遮罩憑證再序列化, 各自截短; id無法序列化者該筆只列k與err

let okSave = { n: 1, nInserted: 1, nModified: 0, ok: 1 }
let MSG_RESULTS = 'invalid results: must be an array of the same length as data'
let MSG_RESULT = 'invalid result: must be an object with ok 1 or 0'
let URL_CRED = 'mongodb://u:pw@h/db'

let settings = { id: { name: '主鍵', type: 'STRING' } }

let two = () => [{ id: 'a' }, { id: 'b' }]

//genCase, 產生funTestAndSave、替身wo與呼叫記錄
function genCase(funTest, save, opt) {
    let calls = []
    let d = build({
        keyTable: 't',
        settings,
        funTest: () => {
            calls.push('funTest')
            return funTest()
        },
    }, opt)
    let wo = {
        t: {
            createStorage: async () => {
                calls.push('createStorage')
            },
            save: async (rs) => {
                calls.push('save')
                return save(rs)
            },
        },
    }
    return { d, wo, calls }
}

//getErr, 執行並取reject之錯誤與期間之console輸出
async function getErr(fun) {
    let names = ['log', 'info', 'warn', 'error', 'debug']
    let origs = names.map((k) => console[k])
    let logs = []
    names.forEach((k) => {
        console[k] = (...a) => logs.push(a)
    })
    let err = null
    let b = false
    try {
        await fun()
    }
    catch (e) {
        err = e
        b = true
    }
    finally {
        names.forEach((k, i) => {
            console[k] = origs[i]
        })
    }
    assert.ok(b, 'must reject')
    return { err, logs }
}


describe(`funTestAndSave`, function() {

    describe(`S1 檢查先於任何副作用`, function() {

        for (let wo of [undefined, null, {}, [], 'x', 5]) {
            it(`S10 wo為${JSON.stringify(wo) ?? 'undefined'}時reject固定訊息, 不呼叫funTest`, async function() {
                //S1
                let { d, calls } = genCase(two, () => [okSave, okSave])
                let { err, logs } = await getErr(() => d.funTestAndSave(wo))
                assert.equal(err.message, 'invalid wo: must be a non-empty object')
                assert.deepEqual(calls, [])
                assert.deepEqual(logs, [])
            })
        }

        it(`S11 wo沒有該資料表時reject, 不呼叫funTest, 不輸出wo之內容`, async function() {
            //S1: wo可能含連線資訊
            let { d, calls } = genCase(two, () => [okSave, okSave])
            let { err, logs } = await getErr(() => d.funTestAndSave({ other: { url: URL_CRED } }))
            assert.equal(err.message, 'keyTable[t] is not in wo')
            assert.deepEqual(calls, [])
            assert.deepEqual(logs, [])
        })

        for (let [title, tab] of [['空物件', {}], ['null', null], ['save不是函數', { save: 5 }], ['只有insert', { insert: async () => {} }]]) {
            it(`S12 該資料表為${title}時reject缺save之固定訊息, 不呼叫funTest`, async function() {
                //S1: 原為原生TypeError, 且發生於funTest與createStorage之後
                let { d, calls } = genCase(two, () => [okSave, okSave], { useCreateStorage: true })
                let { err, logs } = await getErr(() => d.funTestAndSave({ t: tab }))
                assert.equal(err.message, 'invalid wo[t].save: must be a function')
                assert.equal(err instanceof TypeError, false)
                assert.deepEqual(calls, [])
                assert.deepEqual(logs, [])
            })
        }

        for (let v of [undefined, null, 5]) {
            it(`S13 useCreateStorage為true而createStorage為${v}時reject固定訊息, 不呼叫funTest與save`, async function() {
                //S1
                let { d, wo, calls } = genCase(two, () => [okSave, okSave], { useCreateStorage: true })
                wo.t.createStorage = v
                let { err, logs } = await getErr(() => d.funTestAndSave(wo))
                assert.equal(err.message, 'invalid wo[t].createStorage: must be a function')
                assert.deepEqual(calls, [])
                assert.deepEqual(logs, [])
            })
        }

        it(`S14 useCreateStorage為false而沒有createStorage時照常寫入`, async function() {
            //S1: 只在需要時檢查createStorage
            let { d, wo, calls } = genCase(two, () => [okSave, okSave])
            delete wo.t.createStorage
            assert.deepEqual(await d.funTestAndSave(wo), two())
            assert.deepEqual(calls, ['funTest', 'save'])
        })

        it(`S15 save與createStorage位於類別原型時照常呼叫且this為該資料表物件`, async function() {
            //S1: 檢查不限自有屬性; 呼叫方式不變
            class Orm {
                constructor() {
                    this.saved = []
                }

                async createStorage() {
                    this.saved.push('createStorage')
                }

                async save(rs) {
                    this.saved.push(...rs)
                    return rs.map(() => okSave)
                }
            }
            let orm = new Orm()
            let { d } = genCase(two, null, { useCreateStorage: true })
            await d.funTestAndSave({ t: orm })
            assert.deepEqual(orm.saved, ['createStorage', { id: 'a' }, { id: 'b' }])
        })

    })

    describe(`S2 funTest拋錯`, function() {

        let throwers = [
            ['同步拋錯', (e) => {
                throw e
            }],
            ['reject', (e) => Promise.reject(e)],
        ]

        for (let [title, thrower] of throwers) {

            it(`S20 funTest ${title}時訊息帶資料表名與原訊息, cause為原錯, 帶出字串code, 不寫入, 不輸出console`, async function() {
                //S2
                let e = Object.assign(new RangeError('read failed'), { code: 'EX' })
                let { d, wo, calls } = genCase(() => thrower(e), () => [okSave], { useCreateStorage: true })
                let { err, logs } = await getErr(() => d.funTestAndSave(wo))
                assert.ok(err instanceof Error)
                assert.equal(err.message, 'failed to run funTest of table[t]: read failed')
                assert.equal(err.cause, e)
                assert.equal(err.code, 'EX')
                assert.deepEqual(calls, ['funTest'])
                assert.deepEqual(logs, [])
            })

            it(`S21 funTest ${title}之錯誤含憑證時訊息、cause與code皆已遮罩`, async function() {
                //S2: 對外錯誤值不含憑證
                let e = Object.assign(new Error(`connect ${URL_CRED} failed`), { code: 'token=pw99' })
                let { d, wo } = genCase(() => thrower(e), () => [okSave])
                let { err, logs } = await getErr(() => d.funTestAndSave(wo))
                assert.equal(err.message, 'failed to run funTest of table[t]: connect mongodb://***@h/db failed')
                assert.notEqual(err.cause, e)
                assert.equal(err.cause.message, 'connect mongodb://***@h/db failed')
                assert.equal(err.code, 'token=***')
                assert.equal(inspect(err, { depth: 10, showHidden: true }).includes('pw'), false)
                assert.deepEqual(logs, [])
            })

        }

        it(`S22 拋出字串時訊息取其值, cause為該字串; 含憑證者已遮罩`, async function() {
            //S2
            let { d, wo } = genCase(() => {
                throw 'read failed' // eslint-disable-line no-throw-literal
            }, () => [okSave])
            let { err } = await getErr(() => d.funTestAndSave(wo))
            assert.equal(err.message, 'failed to run funTest of table[t]: read failed')
            assert.equal(err.cause, 'read failed')
            assert.equal(Object.hasOwn(err, 'code'), false)

            let c = genCase(() => Promise.reject(`connect ${URL_CRED}`), () => [okSave]) // eslint-disable-line prefer-promise-reject-errors
            let r = await getErr(() => c.d.funTestAndSave(c.wo))
            assert.equal(r.err.message, 'failed to run funTest of table[t]: connect mongodb://***@h/db')
            assert.equal(r.err.cause, 'connect mongodb://***@h/db')
        })

        for (let [title, e] of [['undefined', undefined], ['null', null], ['數字', 5], ['一般物件', { message: 'x' }], ['空字串', ''], ['訊息為空之錯誤', new Error('')]]) {
            it(`S23 拋出${title}(沒有可用之訊息)時訊息為unknown error, cause為原值`, async function() {
                //S2
                let { d, wo, calls } = genCase(() => {
                    throw e
                }, () => [okSave])
                let { err } = await getErr(() => d.funTestAndSave(wo))
                assert.equal(err.message, 'failed to run funTest of table[t]: unknown error')
                assert.equal(Object.hasOwn(err, 'cause'), true)
                assert.equal(err.cause, e)
                assert.equal(Object.hasOwn(err, 'code'), false)
                assert.deepEqual(calls, ['funTest'])
            })
        }

        for (let [title, props] of [['數字', { code: 5 }], ['空字串', { code: '' }], ['只在cause上', { cause: Object.assign(new Error('inner'), { code: 'EX' }) }]]) {
            it(`S24 原錯之code為${title}時不帶出`, async function() {
                //S2: 只帶非空字串, 不從cause取, 不轉換其他型別
                let e = Object.assign(new Error('read failed'), props)
                let { d, wo } = genCase(() => {
                    throw e
                }, () => [okSave])
                let { err } = await getErr(() => d.funTestAndSave(wo))
                assert.equal(err.message, 'failed to run funTest of table[t]: read failed')
                assert.equal(err.cause, e)
                assert.equal(Object.hasOwn(err, 'code'), false)
            })
        }

        let emptys = [
            ['有code之AggregateError', Object.assign(new AggregateError([new Error('inner')]), { code: 'ECONNREFUSED' }), 'ECONNREFUSED', 'ECONNREFUSED'],
            ['沒有code之AggregateError', new AggregateError([new Error('inner')]), 'AggregateError', undefined],
            ['有code之Error', Object.assign(new Error(''), { code: 'EX' }), 'EX', 'EX'],
            ['沒有code之TypeError', new TypeError(''), 'TypeError', undefined],
            ['code為數字之TypeError', Object.assign(new TypeError(''), { code: 5 }), 'TypeError', undefined],
            ['code為空字串之TypeError', Object.assign(new TypeError(''), { code: '' }), 'TypeError', undefined],
            ['code為數字之Error', Object.assign(new Error(''), { code: 5 }), 'unknown error', undefined],
            ['name為空字串之Error', Object.assign(new Error(''), { name: '' }), 'unknown error', undefined],
            ['name不是字串之Error', Object.assign(new Error(''), { name: 5 }), 'unknown error', undefined],
            ['code含憑證之Error', Object.assign(new Error(''), { code: 'token=pw99' }), 'token=***', 'token=***'],
            ['name含憑證之Error', Object.assign(new Error(''), { name: 'token=pw99' }), 'token=***', undefined],
        ]
        for (let [title, e, msg, code] of emptys) {
            it(`S25 原錯為訊息為空而${title}時, 訊息依序改用code、name, 皆無才為unknown error`, async function() {
                //S2: 各位址皆連線失敗時, 原錯為訊息為空之AggregateError而原因只在code; name為Error者沒有資訊
                assert.equal(e.message, '')
                let { d, wo } = genCase(() => {
                    throw e
                }, () => [okSave])
                let { err } = await getErr(() => d.funTestAndSave(wo))
                assert.equal(err.message, `failed to run funTest of table[t]: ${msg}`)
                assert.equal(err.code, code)
                assert.equal(inspect(err, { depth: 10, showHidden: true }).includes('pw99'), false)
            })
        }

        it(`S26 原錯之訊息不為空時照用, 不因有code與name而改變`, async function() {
            //S2: 只在訊息為空時才改用
            let e = Object.assign(new TypeError('read failed'), { code: 'EX' })
            let { d, wo } = genCase(() => {
                throw e
            }, () => [okSave])
            let { err } = await getErr(() => d.funTestAndSave(wo))
            assert.equal(err.message, 'failed to run funTest of table[t]: read failed')
        })

    })

    describe(`S3 funTest之回傳`, function() {

        for (let [title, v] of [['undefined', undefined], ['null', null], ['數字', 5], ['字串', 'abc'], ['布林', true], ['函數', () => {}], ['Map', new Map([['a', 1]])]]) {
            for (let mode of ['同步回傳', 'resolve']) {
                it(`S30 funTest ${mode} ${title}時reject固定訊息, 不呼叫createStorage與save`, async function() {
                    //S3: 漏寫return最常見, 不可靜默當成沒有資料
                    let { d, wo, calls } = genCase(() => (mode === 'resolve' ? Promise.resolve(v) : v), () => [okSave], { useCreateStorage: true })
                    let { err, logs } = await getErr(() => d.funTestAndSave(wo))
                    assert.equal(err.message, 'invalid return value of funTest of table[t]: must be an array or an object')
                    assert.deepEqual(calls, ['funTest'])
                    assert.deepEqual(logs, [])
                })
            }
        }

        for (let v of [[], {}]) {
            it(`S31 funTest回傳${JSON.stringify(v)}時resolve undefined, 不呼叫createStorage與save`, async function() {
                //S3: 沒有測試資料
                let { d, wo, calls } = genCase(() => v, () => [], { useCreateStorage: true })
                assert.equal(await d.funTestAndSave(wo), undefined)
                assert.deepEqual(calls, ['funTest'])
            })
        }

        it(`S32 funTest回傳含值為0之length欄之單一物件時照常寫入`, async function() {
            //S3: 不以size判定物件(得length之值而被當成沒有資料)
            let row = { id: 'a', length: 0 }
            let saved = []
            let { d, wo, calls } = genCase(() => row, (rs) => {
                saved.push(rs)
                return [okSave]
            })
            assert.equal(await d.funTestAndSave(wo), row)
            assert.deepEqual(saved, [{ id: 'a', length: 0 }])
            assert.deepEqual(calls, ['funTest', 'save'])
        })

        for (let len of [0, 2]) {
            it(`S33 funTest回傳偽造陣列標籤之物件(length回傳${len})時視為單一物件, 不執行length之getter`, async function() {
                //S3: 是否為陣列以Array.isArray判定; 若採信其length, 為0時不寫入而回報成功
                let n = 0
                let row = { id: 'a' }
                Object.defineProperty(row, Symbol.toStringTag, { value: 'Array' })
                Object.defineProperty(row, 'length', {
                    enumerable: true,
                    get: () => {
                        n++
                        return len
                    },
                })
                let saved = []
                let rss = [okSave]
                let { d, wo, calls } = genCase(() => row, (rs) => {
                    saved.push(rs)
                    return rss
                })
                //同一參照以布林斷言: 斷言失敗而兩值之標籤皆為Array時, mocha產生差異文字會拋錯, 於非同步之案使整個執行中斷而離開碼仍為0
                let r = await d.funTestAndSave(wo)
                assert.equal(r === row, true)
                assert.equal(saved.length, 1)
                assert.equal(saved[0] === row, true)
                assert.deepEqual(calls, ['funTest', 'save'])
                rss = []
                let { err } = await getErr(() => d.funTestAndSave(wo))
                assert.equal(err.message, `failed to write test data into table[t]: ${JSON.stringify([{ k: 0, id: 'a', err: MSG_RESULT }])}`)
                assert.equal(n, 0)
            })
        }

        it(`S34 funTest回傳標籤被改為其他值之真陣列時照常寫入`, async function() {
            //S3: 判定不看標籤
            let data = Object.defineProperty(two(), Symbol.toStringTag, { value: 'X' })
            let { d, wo, calls } = genCase(() => data, () => [okSave, okSave])
            let r = await d.funTestAndSave(wo)
            assert.equal(r === data, true)
            assert.deepEqual(calls, ['funTest', 'save'])
        })

        //Later, 具then方法而不是Promise者(例如查詢建構器)
        class Later {
            constructor(run) {
                this.run = run
            }

            then(resolve, reject) {
                this.run(resolve, reject)
            }
        }
        let laters = [
            ['一般物件', (run) => ({ then: run })],
            ['類別實例', (run) => new Later(run)],
            ['函數', (run) => Object.assign(() => {}, { then: run })],
        ]

        for (let [title, gen] of laters) {
            it(`S35 funTest回傳具then方法之${title}時等待其完成, save收到所resolve之資料`, async function() {
                //S3: 須回傳(或resolve)資料; 不等待時該物件本身被當成一筆資料寫入
                let data = two()
                let saved = []
                let { d, wo, calls } = genCase(() => gen((resolve) => setImmediate(() => resolve(data))), (rs) => {
                    saved.push(rs)
                    return [okSave, okSave]
                })
                let r = await d.funTestAndSave(wo)
                assert.equal(r === data, true)
                assert.equal(saved.length, 1)
                assert.equal(saved[0] === data, true)
                assert.deepEqual(calls, ['funTest', 'save'])
            })

            it(`S36 funTest回傳具then方法之${title}而其失敗時, 同reject之處置, 不寫入`, async function() {
                //S2: 訊息帶資料表名, code帶出, 憑證已遮罩
                let e = Object.assign(new Error(`connect ${URL_CRED} failed`), { code: 'EX' })
                let { d, wo, calls } = genCase(() => gen((resolve, reject) => reject(e)), () => [okSave])
                let { err } = await getErr(() => d.funTestAndSave(wo))
                assert.equal(err.message, 'failed to run funTest of table[t]: connect mongodb://***@h/db failed')
                assert.equal(err.code, 'EX')
                assert.deepEqual(calls, ['funTest'])
            })
        }

        for (let v of [undefined, 5]) {
            it(`S37 funTest回傳具then方法之物件而其resolve ${v}時reject固定訊息, 不寫入`, async function() {
                //S3: 檢查者為所resolve之值, 不為該物件
                let { d, wo, calls } = genCase(() => ({ then: (resolve) => resolve(v) }), () => [okSave])
                let { err } = await getErr(() => d.funTestAndSave(wo))
                assert.equal(err.message, 'invalid return value of funTest of table[t]: must be an array or an object')
                assert.deepEqual(calls, ['funTest'])
            })
        }

        it(`S38 funTest回傳含then欄(值不是函數)之單一物件時照常寫入`, async function() {
            //S3: then不是函數者為一般資料
            let row = { id: 'a', then: '2026' }
            let saved = []
            let { d, wo } = genCase(() => row, (rs) => {
                saved.push(rs)
                return [okSave]
            })
            assert.equal(await d.funTestAndSave(wo), row)
            assert.deepEqual(saved, [{ id: 'a', then: '2026' }])
        })

    })

    describe(`S4 寫入結果`, function() {

        let cases = [
            ['undefined', undefined, [{ k: 0, id: 'a', err: MSG_RESULTS }, { k: 1, id: 'b', err: MSG_RESULTS }]],
            ['聚合物件ok為1', { n: 2, ok: 1 }, [{ k: 0, id: 'a', err: MSG_RESULTS }, { k: 1, id: 'b', err: MSG_RESULTS }]],
            ['聚合物件ok為0', { n: 2, ok: 0, err: 'E' }, [{ k: 0, id: 'a', err: 'E' }, { k: 1, id: 'b', err: 'E' }]],
            ['空陣列', [], [{ k: 0, id: 'a', err: MSG_RESULT }, { k: 1, id: 'b', err: MSG_RESULT }]],
            ['少一筆', [okSave], [{ k: 1, id: 'b', err: MSG_RESULT }]],
        ]
        for (let [title, rss, fails] of cases) {
            it(`S40 save回傳${title}時reject並列出未確認之筆`, async function() {
                //S4: 無法確認已寫入者不當成成功
                let { d, wo, calls } = genCase(two, () => rss)
                let { err, logs } = await getErr(() => d.funTestAndSave(wo))
                assert.equal(err.message, `failed to write test data into table[t]: ${JSON.stringify(fails)}`)
                assert.deepEqual(calls, ['funTest', 'save'])
                assert.deepEqual(logs, [])
            })
        }

        for (let n of [9, 10, 11, 12]) {
            it(`S41 失敗${n}筆時至多列10筆, 逾10筆者附總筆數`, async function() {
                //S4: 訊息有界
                let data = Array.from({ length: n }, (_, i) => ({ id: `id${i}` }))
                let { d, wo } = genCase(() => data, () => data.map((v, i) => ({ ok: 0, err: `E${i}` })))
                let { err } = await getErr(() => d.funTestAndSave(wo))
                let list = data.slice(0, 10).map((v, i) => ({ k: i, id: v.id, err: `E${i}` }))
                let tail = n > 10 ? `, ... (${n} in total)` : ''
                assert.equal(err.message, `failed to write test data into table[t]: ${JSON.stringify(list)}${tail}`)
            })
        }

        it(`S42 逐筆err含憑證時訊息已遮罩, 其餘文字保留`, async function() {
            //S4: 對外錯誤值不含憑證
            let { d, wo } = genCase(two, () => [okSave, { ok: 0, err: `connect ${URL_CRED} failed` }])
            let { err } = await getErr(() => d.funTestAndSave(wo))
            assert.equal(err.message, 'failed to write test data into table[t]: [{"k":1,"id":"b","err":"connect mongodb://***@h/db failed"}]')
        })

        it(`S43 逐筆err過長時訊息有界, 總筆數仍保留於結尾`, async function() {
            //S4: 總筆數不因原文過長而被截去
            let data = Array.from({ length: 11 }, (_, i) => ({ id: `id${i}` }))
            let { d, wo } = genCase(() => data, () => data.map(() => ({ ok: 0, err: 'x'.repeat(5000) })))
            let { err } = await getErr(() => d.funTestAndSave(wo))
            assert.ok(err.message.length < 21000, `length ${err.message.length}`)
            assert.ok(err.message.endsWith(', ... (11 in total)'))
        })

        it(`S44 全部成功時resolve原測試資料(同一參照), save只呼叫一次且收到同一參照`, async function() {
            //S4: 成功路徑不變
            let data = two()
            let saved = []
            let { d, wo, calls } = genCase(() => data, (rs) => {
                saved.push(rs)
                return [okSave, { n: 0, nInserted: 0, nModified: 0, ok: 1 }]
            }, { useCreateStorage: true })
            assert.equal(await d.funTestAndSave(wo), data)
            assert.equal(saved.length, 1)
            assert.equal(saved[0], data)
            assert.deepEqual(calls, ['funTest', 'createStorage', 'save'])
        })

        it(`S45 createStorage整批reject時原錯外拋, 不呼叫save`, async function() {
            //S4: 整批性錯誤照舊外拋
            let e = new Error('E-storage')
            let { d, wo, calls } = genCase(two, () => [okSave, okSave], { useCreateStorage: true })
            wo.t.createStorage = async () => {
                throw e
            }
            let { err } = await getErr(() => d.funTestAndSave(wo))
            assert.equal(err, e)
            assert.deepEqual(calls, ['funTest'])
        })

        for (let [title, rss, msg] of [['空陣列', [], MSG_RESULT], ['undefined', undefined, MSG_RESULTS]]) {

            it(`S46 save取空傳入之陣列後回傳${title}時, 仍以呼叫前之筆數判定而reject`, async function() {
                //S4: 應有筆數於呼叫save前取得, 事後才取則為0筆而當成全部成功
                let data = two()
                let { d, wo } = genCase(() => data, (rs) => {
                    rs.splice(0)
                    return rss
                })
                let { err } = await getErr(() => d.funTestAndSave(wo))
                assert.equal(data.length, 0) //save收到者為原參照, 確已被取空
                assert.equal(err.message, `failed to write test data into table[t]: ${JSON.stringify([{ k: 0, id: 'a', err: msg }, { k: 1, id: 'b', err: msg }])}`)
            })

            it(`S47 save清空傳入之單一物件後回傳${title}時, 仍計1筆而reject`, async function() {
                //S4: 同上, 單一物件
                let { d, wo } = genCase(() => ({ id: 'a' }), (rs) => {
                    delete rs.id
                    return rss
                })
                let { err } = await getErr(() => d.funTestAndSave(wo))
                assert.equal(err.message, `failed to write test data into table[t]: ${JSON.stringify([{ k: 0, err: msg }])}`)
            })

        }

        for (let [title, spoil] of [
            ['迭代器', (rs) => {
                rs[Symbol.iterator] = function* () {}
            }],
            ['constructor', (rs) => {
                rs.constructor = {
                    [Symbol.species]: function() {
                        return []
                    },
                }
            }],
        ]) {

            it(`S49 funTest回傳之陣列其${title}被覆寫時, 仍以length計應有筆數而reject`, async function() {
                //S4: 應有筆數為陣列之長度, 不由迭代器或constructor決定
                let data = two()
                spoil(data)
                let { d, wo } = genCase(() => data, () => [])
                let { err } = await getErr(() => d.funTestAndSave(wo))
                assert.equal(err.message, `failed to write test data into table[t]: ${JSON.stringify([{ k: 0, id: 'a', err: MSG_RESULT }, { k: 1, id: 'b', err: MSG_RESULT }])}`)
            })

        }

        it(`S48 save於傳入之陣列附加資料而各筆皆成功時resolve原參照, 不因附加者而列失敗`, async function() {
            //S4: 應有筆數為呼叫前之筆數; 成功時仍回傳funTest之原參照
            let data = two()
            let { d, wo } = genCase(() => data, (rs) => {
                rs.push({ id: 'c' })
                return [okSave, okSave]
            })
            assert.equal(await d.funTestAndSave(wo), data)
            assert.deepEqual(data, [{ id: 'a' }, { id: 'b' }, { id: 'c' }])
        })

    })

    describe(`S5 寫入失敗訊息之遮罩`, function() {

        //getList, 執行並取失敗清單: 訊息內之清單須為有效之JSON, 還原後比對
        let getList = async (data, rss) => {
            let { d, wo } = genCase(() => data, () => rss)
            let { err, logs } = await getErr(() => d.funTestAndSave(wo))
            let pre = 'failed to write test data into table[t]: '
            assert.ok(err.message.startsWith(pre), err.message)
            assert.equal(err.constructor, Error)
            assert.equal(inspect(err, { depth: 10, showHidden: true }).includes('pw99'), false, err.message)
            assert.deepEqual(logs, [])
            return JSON.parse(err.message.slice(pre.length).replace(/, \.\.\. \(\d+ in total\)$/, ''))
        }

        let errs = [
            ['巢狀JSON', JSON.stringify({ status: 401, data: JSON.stringify({ user: 'u', password: 'pw99' }) }), JSON.stringify({ status: 401, data: JSON.stringify({ user: 'u', password: '***' }) })],
            ['密碼含雙引號', JSON.stringify({ user: 'u', password: 'ab"pw99' }), JSON.stringify({ user: 'u', password: '***' })],
            ['多行', 'login failed\npassword=pw99\nhost=db1 refused', 'login failed\npassword=***\nhost=db1 refused'],
        ]
        for (let [title, v, r] of errs) {
            it(`S50 err為${title}時只遮罩憑證, 其餘文字保留`, async function() {
                //S5: 先逐值遮罩再序列化; 序列化後才遮罩時, 跳脫字元使憑證遮不到或吞掉後文
                assert.deepEqual(await getList([{ id: 'a' }], [{ ok: 0, err: v }]), [{ k: 0, id: 'a', err: r }])
            })
        }

        it(`S51 第1筆含未閉合之引號時, 其後各筆照列`, async function() {
            //S5: 各筆各自遮罩, 不互相影響
            let r = await getList([{ id: 'a' }, { id: 'b' }, { id: 'c' }], [{ ok: 0, err: 'password="pw99' }, { ok: 0, err: 'duplicate key' }, { ok: 0, err: 'disk full' }])
            assert.deepEqual(r, [{ k: 0, id: 'a', err: 'password="***' }, { k: 1, id: 'b', err: 'duplicate key' }, { k: 2, id: 'c', err: 'disk full' }])
        })

        it(`S52 單筆之err過長時只截短該筆, 其他筆與總筆數不變`, async function() {
            //S5: 各筆之err至多保留1000字元, 逾者截短後另接...; 恰為上限者不截短
            let data = Array.from({ length: 11 }, (_, i) => ({ id: `id${i}` }))
            let texts = data.map((_, i) => (i === 0 ? 'x'.repeat(30000) : (i === 1 ? 'y'.repeat(1000) : (i === 2 ? 'z'.repeat(1001) : `E${i}`))))
            let r = await getList(data, texts.map((err) => ({ ok: 0, err })))
            let exps = texts.slice(0, 10).map((err, k) => ({ k, id: `id${k}`, err }))
            exps[0].err = `${'x'.repeat(1000)}...`
            exps[2].err = `${'z'.repeat(1000)}...`
            assert.deepEqual(r, exps)

            let { d, wo } = genCase(() => data, () => texts.map((err) => ({ ok: 0, err })))
            let { err } = await getErr(() => d.funTestAndSave(wo))
            assert.ok(err.message.endsWith(', ... (11 in total)'))
        })

        let circ = { a: 1 }
        circ.self = circ
        let big = { n: 1, s: 'x'.repeat(2000) }
        let emoji = String.fromCodePoint(0x1f600)
        let ids = [
            ['bigint', 5n, '5'],
            ['字串', 'a', 'a'],
            ['空字串', '', ''],
            ['數字', 1, 1],
            ['null', null, null],
            ['Date', new Date(0), '1970-01-01T00:00:00.000Z'],
            ['有toJSON之物件', { toJSON: () => 'hex1' }, 'hex1'],
            ['一般物件', { a: 1, b: ['x'] }, { a: 1, b: ['x'] }],
            ['含password鍵之物件', { password: 'pw99', n: 1 }, { password: '***', n: 1 }],
            ['password鍵之值為物件者', { password: { a: 'pw99' }, n: 1 }, { password: '***', n: 1 }],
            ['password鍵之值為數字者', { password: 9999, n: 1 }, { password: '***', n: 1 }],
            ['巢狀物件內含password鍵而值含引號', { a: { password: 'ab"pw99' }, n: 1 }, { a: { password: '***' }, n: 1 }],
            ['toJSON回傳憑證之物件', { toJSON: () => ({ token: 'pw99' }) }, { token: '***' }],
            ['含網址帳密之字串', 'mongodb://u:pw99@h/db', 'mongodb://***@h/db'],
            ['過長之字串', 'x'.repeat(1001), `${'x'.repeat(1000)}...`],
            ['恰為上限之字串', 'x'.repeat(1000), 'x'.repeat(1000)],
            ['過長之物件', big, `${JSON.stringify(big).slice(0, 1000)}...`],
            ['字元數未逾上限而碼元數已逾之物件', { s: emoji.repeat(600) }, { s: emoji.repeat(600) }],
            ['字元數恰為上限之字串', emoji.repeat(1000), emoji.repeat(1000)],
        ]
        for (let [title, id, r] of ids) {
            it(`S53 id為${title}時列出其JSON值, 憑證已遮罩, 過長者截短`, async function() {
                //S5: bigint轉為字串; 物件以鍵名判定之遮罩仍有效
                assert.deepEqual(await getList([{ id }, { id: 'b' }], [{ ok: 0, err: 'E' }, { ok: 0, err: 'E2' }]), [{ k: 0, id: r, err: 'E' }, { k: 1, id: 'b', err: 'E2' }])
            })
        }

        let badIds = [
            ['循環物件', circ],
            ['toJSON拋錯之物件', {
                toJSON: () => {
                    throw new Error('toJSON password=pw99')
                },
            }],
            ['內含bigint之物件', { a: 5n }],
            ['讀取即拋錯之物件', {
                get a() {
                    throw new Error('getter password=pw99')
                },
            }],
            ['undefined', undefined],
            ['Symbol', Symbol('s')],
            ['函數', () => 1],
        ]
        for (let [title, id] of badIds) {
            it(`S54 id為${title}(無法序列化或沒有值)時該筆只列k與err, 不改拋原生錯誤, 不帶出其所拋之文字`, async function() {
                //S5
                assert.deepEqual(await getList([{ id }, { id: 'b' }], [{ ok: 0, err: 'E' }, { ok: 0, err: 'E2' }]), [{ k: 0, err: 'E' }, { k: 1, id: 'b', err: 'E2' }])
            })
        }

    })

})
