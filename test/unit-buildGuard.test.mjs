import assert from 'assert'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import build from '../src/build.mjs'


//規格對應(排程第999項 dc999, P6: build之params未檢即解構):
//  B1. params須為一般物件, 未給或非一般物件即拋Error invalid params: must be a readable object(不是原生TypeError, 訊息不含輸入值), 先於opt之讀取
//  B2. 一般物件(含無原型物件、凍結物件)照常; keyTable與settings無效時拋固定訊息(V19), 不含傳入值(V20)
//  B3. opt.useCreateStorage以getOptReader讀: 非布林視為false; opt非一般物件視為未給

let okSave = { n: 1, nInserted: 1, nModified: 0, ok: 1 }
let settings = { id: { name: '主鍵', type: 'STRING' } }

class Def {
    constructor() {
        this.keyTable = 'tests'
        this.settings = settings
    }
}

let revoked = () => {
    let p = Proxy.revocable({}, {})
    p.revoke()
    return p.proxy
}

//genWo, 記錄呼叫順序之替身ORM
function genWo() {
    let calls = []
    let wo = {
        tests: {
            createStorage: async () => {
                calls.push('createStorage')
            },
            save: async (rs) => {
                calls.push('save')
                return rs.map(() => okSave)
            },
        },
    }
    return { wo, calls }
}


describe(`build guard`, function() {

    describe(`B1 params`, function() {

        let bads = [
            ['未給', undefined],
            ['null', null],
            ['數字', 5],
            ['字串', 'x'],
            ['布林', true],
            ['陣列', []],
            ['函數', () => {}],
            ['Date', new Date()],
            ['Map', new Map()],
            ['類別實例', new Def()],
            ['已撤銷之Proxy', revoked()],
        ]

        for (let [title, params] of bads) {
            it(`U10 params為${title}時拋invalid params: must be a readable object`, function() {
                //P6: 原為TypeError(Cannot destructure property)
                assert.throws(() => build(params), (err) => {
                    assert.ok(err instanceof Error)
                    assert.ok(!(err instanceof TypeError), 'must not be a native TypeError')
                    assert.strict.equal(err.message, 'invalid params: must be a readable object')
                    return true
                })
            })
        }

        it(`U11 params無效時先於opt之讀取(opt之無效不影響訊息, 且opt.debug之警告不輸出)`, function() {
            //B1: 先檢查params
            getOptReader.resetWarned()
            let msgs = []
            assert.throws(() => build(undefined, { useCreateStorage: 'x', debug: true, funLog: (msg) => msgs.push(msg) }), (err) => {
                assert.strict.equal(err.message, 'invalid params: must be a readable object')
                return true
            })
            assert.strict.deepStrictEqual(msgs, [])
        })

        it(`U12 params之必要鍵無效而拋錯時不輸出opt之警告, 其後有效之呼叫照常警告`, function() {
            //R-06: 必要參數先判, 警告後出; 警告同tag、同鍵每行程只一次, 失敗之呼叫不可先用掉
            getOptReader.resetWarned()
            let msgs = []
            let opt = { useCreateStorage: 'x', debug: true, funLog: (msg) => msgs.push(msg) }
            for (let [params, msg] of [
                [{ settings }, 'invalid params.keyTable: must be a non-empty string'],
                [{ keyTable: 'tests' }, 'invalid params.settings: must be a non-empty object'],
            ]) {
                assert.throws(() => build(params, opt), (err) => {
                    assert.strict.equal(err.message, msg)
                    return true
                })
                assert.strict.deepStrictEqual(msgs, [])
            }
            build({ keyTable: 'tests', settings }, opt)
            assert.strict.equal(msgs.length, 1)
        })

    })

    describe(`B2 一般物件與keyTable、settings之訊息`, function() {

        it(`U20 無原型物件與凍結物件照常產生`, function() {
            //B2: 一般物件含原型為null者
            let p1 = Object.create(null)
            p1.keyTable = 'tests'
            p1.settings = settings
            let r1 = build(p1)
            assert.strict.deepStrictEqual(r1.keys, ['id'])
            assert.strict.deepStrictEqual(r1.kpHead, { id: '主鍵' })
            assert.strict.equal(r1.tableNameCht, 'tests')
            let r2 = build(Object.freeze({ keyTable: 'tests', settings, extra: 1 }))
            assert.strict.equal(r2.extra, 1)
            assert.strict.equal(r2.tableNameEng, 'tests')
        })

        it(`U21 keyTable與settings未給時拋固定訊息`, function() {
            //B2: V19格式
            assert.throws(() => build({}), (err) => {
                assert.strict.equal(err.message, 'invalid params.keyTable: must be a non-empty string')
                return true
            })
            assert.throws(() => build({ keyTable: 'tests' }), (err) => {
                assert.strict.equal(err.message, 'invalid params.settings: must be a non-empty object')
                return true
            })
        })

        for (let v of [undefined, null, '', {}, 5, ['x']]) {
            it(`U22 keyTable為${JSON.stringify(v) ?? 'undefined'}時拋固定訊息, 不含傳入值`, function() {
                //B2: V19、V20
                assert.throws(() => build({ keyTable: v, settings }), (err) => {
                    assert.strict.equal(err.message, 'invalid params.keyTable: must be a non-empty string')
                    return true
                })
            })
        }

        for (let v of [undefined, null, {}, [], 'x', 5]) {
            it(`U23 settings為${JSON.stringify(v) ?? 'undefined'}時拋固定訊息, 不含傳入值與資料表名`, function() {
                //B2: V19、V20
                assert.throws(() => build({ keyTable: 'tests', settings: v }), (err) => {
                    assert.strict.equal(err.message, 'invalid params.settings: must be a non-empty object')
                    return true
                })
            })
        }

        it(`U24 欄名含點(PM2.5)時kpHead與kpType皆含該欄, 不誤取巢狀路徑之值`, function() {
            //R-10: 欄名以陣列路徑取值, 不當成路徑字串解析
            let ss = {
                'id': { name: '主鍵', type: 'STRING' },
                'PM2.5': { name: '細懸浮微粒', type: 'DOUBLE' },
                'a': { name: 'A欄', type: 'STRING', b: { name: '巢狀', type: 'X' } },
                'a.b': { type: 'INTEGER' },
            }
            let r = build({ keyTable: 'tests', settings: ss })
            assert.strict.deepStrictEqual(r.keys, ['id', 'PM2.5', 'a', 'a.b'])
            assert.strict.deepStrictEqual(r.kpHead, { 'id': '主鍵', 'PM2.5': '細懸浮微粒', 'a': 'A欄' })
            assert.strict.deepStrictEqual(r.kpType, { 'id': 'STRING', 'PM2.5': 'DOUBLE', 'a': 'STRING', 'a.b': 'INTEGER' })
        })

        it(`U26 欄名為__proto__時kpHead與kpType皆含該欄, 兩者仍為一般物件`, function() {
            //R-11: 以一般指派寫入時字串值被忽略而缺該欄
            let ss = JSON.parse('{"__proto__":{"name":"原型","type":"INTEGER"},"id":{"name":"主鍵","type":"STRING"}}')
            let r = build({ keyTable: 'tests', settings: ss })
            assert.strict.deepStrictEqual(r.keys, ['__proto__', 'id'])
            for (let [kp, v] of [[r.kpHead, '原型'], [r.kpType, 'INTEGER']]) {
                assert.strict.deepStrictEqual(Object.keys(kp), ['__proto__', 'id'])
                assert.strict.equal(Object.getOwnPropertyDescriptor(kp, '__proto__').value, v)
                assert.strict.equal(Object.getPrototypeOf(kp), Object.prototype)
            }
        })

        for (let v of ['', {}, 5, null, undefined]) {
            it(`U27 選填鍵為${JSON.stringify(v) ?? 'undefined'}時視為未給, 用各鍵之預設`, function() {
                //B2: 選填鍵給了而無效者取預設(K3), 名稱須為非空字串, parser與ext須為非空物件, funNew須為函數
                let r = build({ keyTable: 'tests', settings, tableNameCht: v, tableNameEng: v, parser: v, funNew: v, ext: v })
                assert.strict.deepStrictEqual([r.tableNameCht, r.tableNameEng, r.parser, r.funNew, r.ext], ['tests', 'tests', null, null, null])
            })
        }

        it(`U28 選填鍵有效時照用`, function() {
            //B2: 有效值不被改寫
            let parser = { a: 1 }
            let ext = { b: 1 }
            let funNew = () => {}
            let r = build({ keyTable: 'tests', settings, tableNameCht: '測試', tableNameEng: 'Tests', parser, funNew, ext })
            assert.strict.deepStrictEqual([r.tableNameCht, r.tableNameEng], ['測試', 'Tests'])
            assert.strict.equal(r.parser, parser)
            assert.strict.equal(r.funNew, funNew)
            assert.strict.equal(r.ext, ext)
        })

        it(`U25 欄位未給name或type、或其值不是非空字串時, kpHead或kpType不含該欄, 不補其他值`, function() {
            //R-10: 取不到者不列入
            let ss = {
                id: { name: '主鍵', type: 'STRING' },
                a: { name: 'A欄' },
                b: { type: 'DOUBLE' },
                c: { name: '', type: '' },
                d: { name: 5, type: null },
            }
            let r = build({ keyTable: 'tests', settings: ss })
            assert.strict.deepStrictEqual(r.keys, ['id', 'a', 'b', 'c', 'd'])
            assert.strict.deepStrictEqual(r.kpHead, { id: '主鍵', a: 'A欄' })
            assert.strict.deepStrictEqual(r.kpType, { id: 'STRING', b: 'DOUBLE' })
        })

    })

    describe(`B3 opt`, function() {

        for (let v of ['true', 1, {}, null, undefined]) {
            it(`U30 opt.useCreateStorage為${JSON.stringify(v) ?? 'undefined'}時視為false, 不呼叫createStorage`, async function() {
                //B3: 非預期之輸入取預設(K3)
                let d = build({ keyTable: 'tests', settings, funTest: () => [{ id: 't1' }] }, { useCreateStorage: v })
                let { wo, calls } = genWo()
                await d.funTestAndSave(wo)
                assert.strict.deepStrictEqual(calls, ['save'])
            })
        }

        for (let opt of [undefined, null, [], 'x', () => {}]) {
            it(`U31 opt為${typeof opt === 'function' ? 'function' : JSON.stringify(opt) ?? 'undefined'}時視為未給, 不呼叫createStorage`, async function() {
                //B3: opt非一般物件時各鍵視為未給
                let d = build({ keyTable: 'tests', settings, funTest: () => [{ id: 't1' }] }, opt)
                let { wo, calls } = genWo()
                await d.funTestAndSave(wo)
                assert.strict.deepStrictEqual(calls, ['save'])
            })
        }

        it(`U32 opt.useCreateStorage為true時先createStorage再save`, async function() {
            //B3: 有效值照用
            let d = build({ keyTable: 'tests', settings, funTest: () => [{ id: 't1' }] }, { useCreateStorage: true })
            let { wo, calls } = genWo()
            await d.funTestAndSave(wo)
            assert.strict.deepStrictEqual(calls, ['createStorage', 'save'])
        })

        it(`U33 opt.debug為true時無效之useCreateStorage經funLog警告並取預設`, function() {
            //B3: 以getOptReader讀(debug警告出口)
            getOptReader.resetWarned()
            let msgs = []
            let infos = []
            let funLog = (msg, info) => {
                msgs.push(msg)
                infos.push([info.fn, info.reason, info.key])
            }
            let r = build({ keyTable: 'tests', settings }, { useCreateStorage: 'x', debug: true, funLog })
            assert.strict.deepStrictEqual(r.keys, ['id'])
            assert.strict.deepStrictEqual(msgs, ['[w-data-collector build] invalid opt.useCreateStorage: must be a boolean, using default false'])
            assert.strict.deepStrictEqual(infos, [['w-data-collector build', 'invalid', 'useCreateStorage']])
        })

    })

})
