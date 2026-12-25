import assert from 'assert'
import getItemsFail from '../src/getItemsFail.mjs'


//逐筆結果之形狀依w-orm系列規格(w-orm-lmdb/w-orm系列套件統一規格.md):
//save與del回傳與輸入等長保序之陣列(T2), ok僅有1成功與0該筆失敗兩值, ok為0者附err(T4)
let okSave = { n: 1, nInserted: 1, nModified: 0, ok: 1 }
let genFailSave = (err) => {
    return { n: 1, nInserted: 0, nModified: 0, ok: 0, err }
}

//固定文字: 回傳整體不是陣列, 單筆結果缺漏或形狀不對
let MSG_RESULTS = 'invalid results: must be an array of the same length as data'
let MSG_RESULT = 'invalid result: must be an object with ok 1 or 0'

describe(`getItemsFail`, function() {

    it(`G01 全部成功時回傳空陣列`, function() {
        //R01: 成功路徑一律ok為1(T4), 無失敗者
        let r = getItemsFail([okSave, okSave], [{ id: 'a' }, { id: 'b' }])
        assert.strict.deepStrictEqual(r, [])
    })

    it(`G02 一筆ok為0時列出位置、主鍵與錯誤訊息`, function() {
        //R01: 逐筆結果不含主鍵, 主鍵取輸入同位置之id(等長保序), 訊息取err(呼叫端判讀準則)
        let r = getItemsFail([okSave, genFailSave('E'), okSave], [{ id: 'a' }, { id: 'b' }, { id: 'c' }])
        assert.strict.deepStrictEqual(r, [{ k: 1, id: 'b', err: 'E' }])
    })

    it(`G03 多筆ok為0時全數依位置列出`, function() {
        //R01: 單筆失敗不中斷整批(T4), 故失敗者可能多筆, 須全數列出
        let r = getItemsFail([genFailSave('E0'), okSave, genFailSave('E2')], [{ id: 'a' }, { id: 'b' }, { id: 'c' }])
        assert.strict.deepStrictEqual(r, [{ k: 0, id: 'a', err: 'E0' }, { k: 2, id: 'c', err: 'E2' }])
    })

    it(`G04 save主鍵不存在且未自動插入者(ok為1、n為0)不視為失敗`, function() {
        //R02: save逐筆結果表, 主鍵不存在且autoInsert為false者n為0、ok為1, 屬正常結果
        let r = getItemsFail([okSave, { n: 0, nInserted: 0, nModified: 0, ok: 1 }], [{ id: 'a' }, { id: 'none' }])
        assert.strict.deepStrictEqual(r, [])
    })

    it(`G05 del主鍵未命中不視為失敗, 未帶有效主鍵者視為失敗`, function() {
        //R02: del逐筆結果表, 主鍵未命中為ok為1, 未帶有效主鍵為ok為0並附err, 二者須以ok分辨
        let rs = [
            { n: 1, nDeleted: 1, ok: 1 },
            { n: 0, nDeleted: 0, ok: 1 },
            { n: 0, nDeleted: 0, ok: 0, err: 'E-del' },
        ]
        let r = getItemsFail(rs, [{ id: 'a' }, { id: 'none' }, { name: 'no-id' }])
        assert.strict.deepStrictEqual(r, [{ k: 2, id: undefined, err: 'E-del' }])
    })

    it(`G06 ok為0而未附err者仍視為失敗且err為空字串`, function() {
        //R01: 與w-serv-orm之getItemsFail一致, 未依規格附err之舊版ORM仍須檢出
        let r = getItemsFail([okSave, { n: 1, ok: 0 }], [{ id: 'a' }, { id: 'b' }])
        assert.strict.deepStrictEqual(r, [{ k: 1, id: 'b', err: '' }])
    })

    it(`G07 回傳非陣列時無從確認任何一筆, 全部輸入列為失敗`, function() {
        //R-07: 逐筆函數恆回傳與輸入等長之陣列(T2), 不合者無法確認成功
        for (let rs of [undefined, null, { n: 1, ok: 0 }, 'abc', 1]) {
            assert.strict.deepStrictEqual(getItemsFail(rs, [{ id: 'a' }]), [{ k: 0, id: 'a', err: MSG_RESULTS }])
        }
    })

    it(`G08 回傳空陣列時輸入各筆皆列為失敗, 輸入無效者仍回傳空陣列`, function() {
        //R-07: 有輸入而沒有結果者無法確認成功; 輸入無效時save與del回[](T5)
        assert.strict.deepStrictEqual(getItemsFail([], [{ id: 'a' }]), [{ k: 0, id: 'a', err: MSG_RESULT }])
        assert.strict.deepStrictEqual(getItemsFail([], null), [])
    })

    it(`G09 輸入為單一物件時主鍵取自該物件`, function() {
        //R01: 輸入為單一物件時逐筆函數回傳長度為1之陣列(T2)
        let r = getItemsFail([genFailSave('E')], { id: 'a', name: 'A' })
        assert.strict.deepStrictEqual(r, [{ k: 0, id: 'a', err: 'E' }])
    })

    it(`G10 數字主鍵照列`, function() {
        //R01: 與w-serv-orm之getItemsFail一致, 主鍵值照原型別列出
        let r = getItemsFail([okSave, genFailSave('E')], [{ id: 1 }, { id: 2 }])
        assert.strict.deepStrictEqual(r, [{ k: 1, id: 2, err: 'E' }])
    })

    it(`G11 輸入未帶主鍵者主鍵為undefined而以位置定位`, function() {
        //R01: autoGenPk為true時主鍵由ORM補於其內部副本(T6), 輸入不帶回補出之主鍵, 故以k定位
        let r = getItemsFail([okSave, genFailSave('E')], [{ id: 'a' }, { name: 'no-id' }])
        assert.strict.deepStrictEqual(r, [{ k: 1, id: undefined, err: 'E' }])
    })

    it(`G12 元素缺ok或非物件者列為失敗`, function() {
        //R-07: ok僅有1成功與0該筆失敗兩值(T4), 只認ok為1
        let r = getItemsFail([{ n: 1 }, null, undefined, okSave], [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }])
        assert.strict.deepStrictEqual(r, [{ k: 0, id: 'a', err: MSG_RESULT }, { k: 1, id: 'b', err: MSG_RESULT }, { k: 2, id: 'c', err: MSG_RESULT }])
    })

    //G20起: 只認ok為1且筆數與輸入相符(規則帳本R-07)

    for (let [title, rs] of [['undefined', undefined], ['null', null], ['字串', 'abc'], ['數字', 1], ['聚合物件ok為1', { n: 1, ok: 1 }]]) {
        it(`G20 回傳為${title}(不是陣列)而輸入2筆時2筆皆列為失敗, 位置、主鍵與固定文字正確`, function() {
            //R-07: 聚合物件即使ok為1亦無從逐筆確認
            let r = getItemsFail(rs, [{ id: 'a' }, { id: 'b' }])
            assert.strict.deepStrictEqual(r, [{ k: 0, id: 'a', err: MSG_RESULTS }, { k: 1, id: 'b', err: MSG_RESULTS }])
        })
    }

    it(`G21 回傳為聚合物件且附err時各筆之err用其原值`, function() {
        //R-07: 回傳不是陣列時err取其非空字串之err
        let r = getItemsFail({ ok: 0, err: 'E' }, [{ id: 'a' }, { id: 'b' }])
        assert.strict.deepStrictEqual(r, [{ k: 0, id: 'a', err: 'E' }, { k: 1, id: 'b', err: 'E' }])
        assert.strict.deepStrictEqual(getItemsFail({ ok: 0, err: '' }, [{ id: 'a' }]), [{ k: 0, id: 'a', err: MSG_RESULTS }])
        assert.strict.deepStrictEqual(getItemsFail({ ok: 0, err: 5 }, [{ id: 'a' }]), [{ k: 0, id: 'a', err: MSG_RESULTS }])
    })

    it(`G22 回傳為空陣列或少於輸入時, 沒有結果之各筆列為失敗`, function() {
        //R-07: 筆數須與輸入相符
        let data = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
        assert.strict.deepStrictEqual(getItemsFail([], data), [{ k: 0, id: 'a', err: MSG_RESULT }, { k: 1, id: 'b', err: MSG_RESULT }, { k: 2, id: 'c', err: MSG_RESULT }])
        assert.strict.deepStrictEqual(getItemsFail([okSave, okSave], data), [{ k: 2, id: 'c', err: MSG_RESULT }])
    })

    let badItems = [
        ['undefined', undefined],
        ['null', null],
        ['數字1', 1],
        ['字串', 'abc'],
        ['缺ok之物件', { n: 1 }],
        ['ok為false', { ok: false }],
        ['ok為true', { ok: true }],
        ['ok為字串1', { ok: '1' }],
        ['ok為字串0', { ok: '0' }],
        ['ok為2', { ok: 2 }],
        ['ok為null', { ok: null }],
        ['附ok為1之陣列(不是物件)', Object.assign([], { ok: 1 })],
        ['附ok為1之函數(不是物件)', Object.assign(() => {}, { ok: 1 })],
    ]
    for (let [title, item] of badItems) {
        it(`G23 單筆結果為${title}時只列該位置, err為固定文字`, function() {
            //R-07: 該位置為物件且ok為1才算成功
            let r = getItemsFail([okSave, item, okSave], [{ id: 'a' }, { id: 'b' }, { id: 'c' }])
            assert.strict.deepStrictEqual(r, [{ k: 1, id: 'b', err: MSG_RESULT }])
        })
    }

    it(`G24 單筆結果之ok不為1而附非空字串之err時用其原值, 不遮罩`, function() {
        //R-07: err為ORM回報之原文, 由輸出端遮罩
        assert.strict.deepStrictEqual(getItemsFail([{ ok: false, err: 'E' }], [{ id: 'a' }]), [{ k: 0, id: 'a', err: 'E' }])
        assert.strict.deepStrictEqual(getItemsFail([{ ok: 0, err: 'connect mongodb://u:pw@h/db' }], [{ id: 'a' }]), [{ k: 0, id: 'a', err: 'connect mongodb://u:pw@h/db' }])
    })

    it(`G25 err不是非空字串時不採用: ok為0者為空字串, 其他為固定文字`, function() {
        //R-07: err恆為字串
        for (let err of [undefined, null, '', 5, { a: 1 }]) {
            assert.strict.deepStrictEqual(getItemsFail([{ ok: 0, err }], [{ id: 'a' }]), [{ k: 0, id: 'a', err: '' }])
            assert.strict.deepStrictEqual(getItemsFail([{ ok: 2, err }], [{ id: 'a' }]), [{ k: 0, id: 'a', err: MSG_RESULT }])
        }
    })

    it(`G26 輸入為單一物件而回傳空陣列或不是陣列時列1筆, 主鍵取自該物件`, function() {
        //R-07: 單一物件之應有筆數為1
        assert.strict.deepStrictEqual(getItemsFail([], { id: 'a' }), [{ k: 0, id: 'a', err: MSG_RESULT }])
        assert.strict.deepStrictEqual(getItemsFail(undefined, { id: 'a' }), [{ k: 0, id: 'a', err: MSG_RESULTS }])
        assert.strict.deepStrictEqual(getItemsFail([okSave], { id: 'a' }), [])
    })

    for (let [title, data] of [['undefined', undefined], ['null', null], ['空物件', {}], ['空陣列', []], ['字串', 'abc'], ['數字', 5]]) {
        it(`G27 輸入為${title}(應有0筆)時, 回傳空陣列或undefined皆無失敗者`, function() {
            //R-07: 輸入無效時不視為錯誤而回傳空結果(T5)
            assert.strict.deepStrictEqual(getItemsFail([], data), [])
            assert.strict.deepStrictEqual(getItemsFail(undefined, data), [])
        })
    }

    it(`G28 回傳多於輸入時, 多出者ok為1則不列, 否則列出而主鍵為undefined`, function() {
        //R-07: 本函數回答哪幾筆沒有確認成功; 輸入皆已確認者不因多出之成功結果而列失敗
        let data = [{ id: 'a' }, { id: 'b' }]
        assert.strict.deepStrictEqual(getItemsFail([okSave, okSave, okSave], data), [])
        assert.strict.deepStrictEqual(getItemsFail([okSave, okSave, genFailSave('E')], data), [{ k: 2, id: undefined, err: 'E' }])
        assert.strict.deepStrictEqual(getItemsFail([okSave, okSave, undefined], data), [{ k: 2, id: undefined, err: MSG_RESULT }])
        assert.strict.deepStrictEqual(getItemsFail([okSave, okSave], []), [])
        assert.strict.deepStrictEqual(getItemsFail([okSave, genFailSave('E')], []), [{ k: 1, id: undefined, err: 'E' }])
    })

    it(`G29 ok為1者即使附err或n為0亦為成功, 且不改動傳入之資料`, function() {
        //R-07: 只看ok; 主鍵未命中屬正常結果
        let rs = [{ n: 0, ok: 1 }, { n: 1, ok: 1, err: 'x' }]
        let data = [{ id: 'a' }, { id: 'b' }]
        assert.strict.deepStrictEqual(getItemsFail(rs, data), [])
        assert.strict.deepStrictEqual(rs, [{ n: 0, ok: 1 }, { n: 1, ok: 1, err: 'x' }])
        assert.strict.deepStrictEqual(data, [{ id: 'a' }, { id: 'b' }])
    })

    //genFake, 產生偽造陣列標籤之物件, length為計次之存取器(cnt.n為執行次數, 回傳len)
    let genFake = (fields, len, cnt) => {
        let r = { ...fields }
        Object.defineProperty(r, Symbol.toStringTag, { value: 'Array' })
        Object.defineProperty(r, 'length', {
            enumerable: true,
            get: () => {
                cnt.n++
                return len
            },
        })
        assert.strict.equal(Object.prototype.toString.call(r), '[object Array]')
        assert.strict.equal(Array.isArray(r), false)
        return r
    }

    for (let len of [0, 1, 3]) {
        it(`G30 輸入為偽造陣列標籤之物件(length回傳${len})時視為單一物件, 不執行length之getter`, function() {
            //R-07: 是否為陣列以Array.isArray判定; 若採信其length, 為0時沒有確認寫入亦得0筆失敗
            let cnt = { n: 0 }
            let data = genFake({ id: 'a' }, len, cnt)
            assert.strict.deepStrictEqual(getItemsFail([], data), [{ k: 0, id: 'a', err: MSG_RESULT }])
            assert.strict.deepStrictEqual(getItemsFail(undefined, data), [{ k: 0, id: 'a', err: MSG_RESULTS }])
            assert.strict.deepStrictEqual(getItemsFail([genFailSave('E')], data), [{ k: 0, id: 'a', err: 'E' }])
            assert.strict.deepStrictEqual(getItemsFail([okSave], data), [])
            assert.strict.equal(cnt.n, 0)
        })
    }

    it(`G31 回傳為偽造陣列標籤之物件時視為不是陣列, 輸入各筆皆列為失敗, 不執行length之getter`, function() {
        //R-07: 逐筆函數恆回傳陣列(T2), 偽造者即使各索引之ok為1亦無從確認
        let cnt = { n: 0 }
        let rs = genFake({ 0: okSave, 1: okSave }, 2, cnt)
        let data = [{ id: 'a' }, { id: 'b' }]
        assert.strict.deepStrictEqual(getItemsFail(rs, data), [{ k: 0, id: 'a', err: MSG_RESULTS }, { k: 1, id: 'b', err: MSG_RESULTS }])
        assert.strict.equal(cnt.n, 0)
    })

    it(`G32 標籤被改為其他值之真陣列仍為陣列`, function() {
        //R-07: 判定不看標籤
        let mark = (r) => Object.defineProperty(r, Symbol.toStringTag, { value: 'Object' })
        let data = mark([{ id: 'a' }, { id: 'b' }])
        assert.strict.equal(Object.prototype.toString.call(data), '[object Object]')
        assert.strict.deepStrictEqual(getItemsFail(mark([okSave, okSave]), data), [])
        assert.strict.deepStrictEqual(getItemsFail(mark([okSave]), data), [{ k: 1, id: 'b', err: MSG_RESULT }])
    })

    it(`G33 輸入為陣列時一律以長度計筆數, 其內為空物件者亦計1筆`, function() {
        //R-07: 沒有對應之成功結果即為失敗, 不因該筆沒有欄位而略過
        assert.strict.deepStrictEqual(getItemsFail([], [{}]), [{ k: 0, id: undefined, err: MSG_RESULT }])
        assert.strict.deepStrictEqual(getItemsFail([okSave], [{}]), [])
    })

})
