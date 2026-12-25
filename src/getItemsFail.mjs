import get from 'lodash-es/get.js'
import size from 'lodash-es/size.js'
import isarr from 'wsemi/src/isarr.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import isestr from 'wsemi/src/isestr.mjs'


//MSG_RESULTS, 回傳結果整體不是陣列時之err
let MSG_RESULTS = 'invalid results: must be an array of the same length as data'


//MSG_RESULT, 單筆結果缺漏、不是物件或ok不是1與0時之err
let MSG_RESULT = 'invalid result: must be an object with ok 1 or 0'


//pickErr, 取ORM回報之錯誤訊息, 須為非空字串, 否則用def
function pickErr(r, def) {
    let err = get(r, 'err')
    return isestr(err) ? err : def
}


/**
 * 由ORM逐筆函數(save、del)之回傳結果取出失敗者(沒有確認成功者)
 *
 * 依w-orm系列規格，逐筆函數回傳與輸入等長保序之陣列，單筆失敗時整批仍resolve，該筆以ok為0並附err回報，須由呼叫端逐筆檢查。
 * 只認ok為1(數字1)：輸入之每一筆須於回傳陣列之同位置有ok為1之物件才算成功，其餘(ok為0、ok為其他值或型別、缺ok、不是物件、該位置沒有結果、回傳不是陣列)皆列為失敗，因無法確認已寫入。
 * 主鍵未命中(save於autoInsert為false時查無主鍵、del查無主鍵)屬正常結果，其ok為1而以n為0表示，不視為失敗。
 * 回傳筆數多於輸入時，多出者之ok為1則不列(每筆輸入皆已確認)，否則列出而id為undefined。
 * 逐筆結果不含主鍵，故主鍵取自輸入同位置數據之id。err為ORM回報之原文，本函數不遮罩其內可能含有之憑證，由輸出端處理(例如wsemi之maskDiagText)。
 *
 * @param {Array} rs 輸入ORM逐筆函數(save、del)之回傳結果陣列，須與data等長；不是陣列時(未依規格之ORM)無從確認任何一筆，data之每一筆皆列為失敗
 * @param {Object|Array} data 輸入呼叫ORM逐筆函數時之同一份數據物件或陣列，用以決定應有之筆數與主鍵；為陣列時一律以長度計筆數，其內為空物件者亦計1筆(例如[{}]而ORM回傳空陣列時，該筆列為失敗)；為非空物件時視為長度為1之陣列，為空物件或其他非陣列之值(例如undefined、null)時視為0筆
 * @returns {Array} 回傳失敗者陣列，依位置遞增，各筆為{k,id,err}，k為該筆於輸入內之位置，id為輸入同位置數據之id，err為ORM回報之錯誤訊息(非空字串)，未附者於ok為0時為空字串，於其他情形為固定文字(invalid result: ...，或回傳不是陣列時之invalid results: ...)，無失敗者回傳空陣列
 * @example
 *
 * import getItemsFail from 'w-data-collector/src/getItemsFail.mjs'
 *
 * let data = [{ id: 'id-a' }, { id: 'id-b' }, { id: 'id-c' }]
 * let rs = [
 *     { n: 1, nInserted: 1, nModified: 0, ok: 1 }, //插入
 *     { n: 0, nInserted: 0, nModified: 0, ok: 1 }, //主鍵未命中, 屬正常結果
 *     { n: 1, nInserted: 0, nModified: 0, ok: 0, err: 'E' }, //該筆失敗
 * ]
 * console.log(getItemsFail(rs, data))
 * // => [ { k: 2, id: 'id-c', err: 'E' } ]
 *
 * console.log(getItemsFail([{ n: 1, ok: 1 }], [{ id: 'id-a' }, { id: 'id-b' }])) //少一筆結果
 * // => [ { k: 1, id: 'id-b', err: 'invalid result: must be an object with ok 1 or 0' } ]
 *
 * console.log(getItemsFail(undefined, { id: 'id-a' })) //回傳不是陣列
 * // => [ { k: 0, id: 'id-a', err: 'invalid results: must be an array of the same length as data' } ]
 *
 */
function getItemsFail(rs, data) {
    //註: 回傳形狀{k,id,err}與判讀規則為對外契約(sgud/rule/rulebook.md R-07), 供ORM寫入函數之呼叫端使用, 變更須一併確認

    //是否為陣列以Array.isArray判定, 不用isarr: 後者依標籤(Symbol.toStringTag)判定, 偽造陣列標籤之物件會被當成陣列, 以其length(或其getter之回傳值)決定筆數而可得0筆失敗

    //ds, 應有結果之各筆輸入: 單一物件(含偽造陣列標籤者, 其不為陣列而isarr成立)時ORM回傳長度為1之陣列, 空物件與其他非陣列之值為輸入無效而ORM回傳空結果, 故為0筆
    let ds = data
    if (!Array.isArray(ds)) {
        ds = iseobj(ds) || isarr(ds) ? [ds] : []
    }

    //b, 回傳不是陣列時無從確認任何一筆
    let b = Array.isArray(rs)

    //n, 回傳多於輸入者亦須檢查多出之各筆
    let n = b ? Math.max(size(ds), size(rs)) : size(ds)

    //fails, 只認ok為1, 主鍵未命中者ok為1屬正常結果
    let fails = []
    for (let k = 0; k < n; k++) {
        let r = b ? rs[k] : rs
        let ok = get(r, 'ok')
        if (b && isobj(r) && ok === 1) {
            continue
        }
        let def = MSG_RESULTS
        if (b) {
            def = ok === 0 ? '' : MSG_RESULT
        }
        fails.push({
            k,
            id: get(ds, [k, 'id']),
            err: pickErr(r, def),
        })
    }

    return fails
}


export default getItemsFail
