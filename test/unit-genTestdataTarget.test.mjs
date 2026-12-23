import path from 'path'
import assert from 'assert'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import build from '../src/build.mjs'
import genTestdata from '../src/genTestdata.mjs'


//規格對應(排程第999項 dc999, P5: fdModels為寫入目標, 給了而無效即拒, 不靜默寫到工作目錄):
//  M1. opt.fdModels未給(含undefined、null)用預設(工作路徑下之models), 給了且有效照用
//  M2. opt.fdModels給了而無效(非字串、空字串、純空白、含NUL)即reject(訊息不含輸入值), 先於任何寫入(genModelsByTabs與ORM皆未被呼叫)
//  M3. opt給了而非一般物件即reject(invalid opt: must be a readable object); 未給(undefined、null)與{}正常
//  M4. 其餘選項非預期之輸入取預設(useGenModels非布林視為false, genModelsByTabs非函數視為未給)

let okSave = { n: 1, nInserted: 1, nModified: 0, ok: 1 }

let settings = {
    id: { name: '主鍵', type: 'STRING' },
}

//genCase, 產生ds、wo與記錄(saved為寫入ORM之資料, calls為genModelsByTabs之呼叫)
function genCase() {
    let saved = []
    let calls = []
    let ds = {
        tabA: build({ keyTable: 'tabA', settings, funTest: () => [{ id: 'a1' }] }),
    }
    let wo = {
        tabA: {
            save: async (rs) => {
                saved.push(...rs)
                return rs.map(() => okSave)
            },
        },
    }
    let genModelsByTabs = (fd, tabs) => {
        calls.push({ fd, tabs })
    }
    return { ds, wo, saved, calls, genModelsByTabs }
}

//quiet, 執行時暫時關閉console.log
async function quiet(fun) {
    let orig = console.log
    console.log = () => {}
    try {
        return await fun()
    }
    finally {
        console.log = orig
    }
}

let revoked = () => {
    let p = Proxy.revocable({}, {})
    p.revoke()
    return p.proxy
}

class Cls {}


describe(`genTestdata fdModels`, function() {

    describe(`M1 預設與有效值(釘住現行正確行為)`, function() {

        for (let v of [undefined, null]) {
            it(`T10 opt.fdModels為${v}時用工作路徑下之models`, async function() {
                //M1: 未給用預設
                let { ds, wo, saved, calls, genModelsByTabs } = genCase()
                await quiet(() => genTestdata(ds, wo, { useGenModels: true, genModelsByTabs, fdModels: v }))
                assert.strict.equal(calls.length, 1)
                assert.strict.equal(calls[0].fd, `${path.resolve()}/models`)
                assert.strict.deepStrictEqual(calls[0].tabs, { tabA: settings })
                assert.strict.deepStrictEqual(saved, [{ id: 'a1' }])
            })
        }

        it(`T11 opt.fdModels有效時照用`, async function() {
            //M1: 有效值原樣交給genModelsByTabs(不轉換, 不trim)
            let { ds, wo, saved, calls, genModelsByTabs } = genCase()
            await quiet(() => genTestdata(ds, wo, { useGenModels: true, genModelsByTabs, fdModels: ' ./x/models ' }))
            assert.strict.deepStrictEqual(calls.map((v) => v.fd), [' ./x/models '])
            assert.strict.deepStrictEqual(saved, [{ id: 'a1' }])
        })

        it(`T12 未給opt與opt為{}、null時不呼叫genModelsByTabs且照常寫入`, async function() {
            //M3: opt未給或空物件正常
            for (let args of [[], [undefined], [null], [{}]]) {
                let { ds, wo, saved, calls } = genCase()
                await quiet(() => genTestdata(ds, wo, ...args))
                assert.strict.deepStrictEqual(calls, [])
                assert.strict.deepStrictEqual(saved, [{ id: 'a1' }])
            }
        })

    })

    describe(`M2 fdModels無效(P5)`, function() {

        let bads = [
            [123, 'invalid opt.fdModels: must be a non-empty string'],
            [true, 'invalid opt.fdModels: must be a non-empty string'],
            [{}, 'invalid opt.fdModels: must be a non-empty string'],
            [[], 'invalid opt.fdModels: must be a non-empty string'],
            ['', 'invalid opt.fdModels: must be a non-empty string'],
            ['   ', 'invalid opt.fdModels: must be a non-blank string'],
            ['a\0b', 'invalid opt.fdModels: must not contain a NUL character'],
        ]

        for (let [v, msg] of bads) {
            for (let useGenModels of [true, false]) {
                it(`T20 useGenModels為${useGenModels}時fdModels為${JSON.stringify(v)}即reject, 不呼叫genModelsByTabs, 不寫入`, async function() {
                    //P5: 給了而無效時靜默寫到工作目錄之./models
                    let { ds, wo, saved, calls, genModelsByTabs } = genCase()
                    await assert.rejects(quiet(() => genTestdata(ds, wo, { useGenModels, genModelsByTabs, fdModels: v })), (err) => {
                        assert.ok(err instanceof Error)
                        assert.strict.equal(err.message, msg)
                        return true
                    })
                    assert.strict.deepStrictEqual(calls, [])
                    assert.strict.deepStrictEqual(saved, [])
                })
            }
        }

    })

    describe(`M3 opt非一般物件`, function() {

        let bads = [
            ['陣列', []],
            ['字串', 'x'],
            ['數字', 5],
            ['函數', () => {}],
            ['類別實例', new Cls()],
            ['Map', new Map()],
            ['已撤銷之Proxy', revoked()],
        ]

        for (let [title, opt] of bads) {
            it(`T30 opt為${title}時reject invalid opt: must be a readable object, 不寫入`, async function() {
                //M3: 讀寫入目標鍵之函數自動拒非一般物件之opt
                let { ds, wo, saved } = genCase()
                await assert.rejects(quiet(() => genTestdata(ds, wo, opt)), (err) => {
                    assert.strict.equal(err.message, 'invalid opt: must be a readable object')
                    return true
                })
                assert.strict.deepStrictEqual(saved, [])
            })
        }

    })

    describe(`M4 其餘選項`, function() {

        it(`T40 useGenModels給了而非布林時視為false, 不呼叫genModelsByTabs`, async function() {
            //M4: 非預期之輸入取預設(K3)
            for (let v of ['true', 1, {}, null]) {
                let { ds, wo, saved, calls, genModelsByTabs } = genCase()
                await quiet(() => genTestdata(ds, wo, { useGenModels: v, genModelsByTabs }))
                assert.strict.deepStrictEqual(calls, [])
                assert.strict.deepStrictEqual(saved, [{ id: 'a1' }])
            }
        })

        it(`T42 opt.debug為true時無效之useGenModels與genModelsByTabs經funLog警告(逐字比對標籤、說明與預設值描述)並取預設`, async function() {
            //M4: 以getOptReader讀(debug警告出口); 警告文字皆為程式常數, 逐字釘住
            getOptReader.resetWarned() //警告同tag、同鍵每行程只一次, 先重設
            let { ds, wo, saved, calls } = genCase()
            let msgs = []
            let infos = []
            let funLog = (msg, info) => {
                msgs.push(msg)
                infos.push([info.fn, info.reason, info.key])
            }
            await quiet(() => genTestdata(ds, wo, { useGenModels: 'x', genModelsByTabs: 'f', debug: true, funLog }))
            assert.strict.deepStrictEqual(msgs, [
                '[w-data-collector genTestdata] invalid opt.useGenModels: must be a boolean, using default false',
                '[w-data-collector genTestdata] invalid opt.genModelsByTabs: must be a function, using default null',
            ])
            assert.strict.deepStrictEqual(infos, [
                ['w-data-collector genTestdata', 'invalid', 'useGenModels'],
                ['w-data-collector genTestdata', 'invalid', 'genModelsByTabs'],
            ])
            assert.strict.deepStrictEqual(calls, [])
            assert.strict.deepStrictEqual(saved, [{ id: 'a1' }])
        })

        it(`T41 useGenModels為true而genModelsByTabs未給或非函數時reject原有之說明, 不寫入`, async function() {
            //M4: 既有訊息不變
            for (let v of [undefined, null, 'f', {}]) {
                let { ds, wo, saved } = genCase()
                await assert.rejects(quiet(() => genTestdata(ds, wo, { useGenModels: true, genModelsByTabs: v })), (err) => {
                    assert.strict.equal(err.message, `opt.genModelsByTabs is not a function, it needs to import from 'w-orm-reladb/src/genModelsByTabs.mjs'`)
                    return true
                })
                assert.strict.deepStrictEqual(saved, [])
            }
        })

    })

})
