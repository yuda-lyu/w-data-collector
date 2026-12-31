import each from 'lodash-es/each.js'
import map from 'lodash-es/map.js'
import keys from 'lodash-es/keys.js'
import get from 'lodash-es/get.js'
import size from 'lodash-es/size.js'
import take from 'lodash-es/take.js'
import haskey from 'wsemi/src/haskey.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import isErr from 'wsemi/src/isErr.mjs'
import isPlainObj from 'wsemi/src/isPlainObj.mjs'
import o2j from 'wsemi/src/o2j.mjs'
import setOwnKey from 'wsemi/src/setOwnKey.mjs'
import strTruncate from 'wsemi/src/strTruncate.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import maskDiagCopy from 'wsemi/src/maskDiagCopy.mjs'
import maskDiagErr from 'wsemi/src/maskDiagErr.mjs'
import maskDiagText from 'wsemi/src/maskDiagText.mjs'
import getItemsFail from './getItemsFail.mjs'
import KEY_CHK_WO from './_keyChkWo.mjs'


//N_SHOW, 寫入失敗之訊息至多列出之筆數
let N_SHOW = 10


//N_LEN, 寫入失敗之訊息內, 每筆之主鍵與錯誤訊息各自保留之長度上限(字元, 不含截短後所接之...): 使訊息有界, 且一筆過長不影響其他筆與總筆數
let N_LEN = 1000


//genErrFunTest, 由funTest拋出或reject之值產生錯誤: 該值為外來值, 先遮罩憑證, 訊息、cause與code皆取自遮罩後之結果; code只帶非空字串, 不從cause取
function genErrFunTest(keyTable, e) {
    let cause = maskDiagErr(e)
    let code = get(cause, 'code')

    //msg, 錯誤之訊息為空時(例如各位址皆連線失敗之AggregateError)依序改用code與name; name為Error者沒有資訊而不用
    let msg = cause
    if (isErr(cause)) {
        let name = get(cause, 'name')
        msg = [cause.message, code, name === 'Error' ? '' : name].find((v) => isestr(v))
    }
    if (!isestr(msg)) {
        msg = 'unknown error'
    }

    let err = new Error(`failed to run funTest of table[${keyTable}]: ${msg}`, { cause })
    if (isestr(code)) {
        err.code = code
    }
    return err
}


//getShowId, 取主鍵於寫入失敗訊息內之值: bigint轉為字串, 其餘先取其JSON資料再逐值遮罩憑證(物件之鍵名為password等者, 其值整體遮罩), 過長者截短為文字
//沒有主鍵與無法序列化(循環、toJSON拋錯等)者回傳undefined, 使該筆不列id; o2j失敗時不拋錯, 其原因(可能含toJSON所拋之文字)不帶出
function getShowId(id) {
    let c = o2j(typeof id === 'bigint' ? String(id) : id)
    if (!isestr(c)) {
        return undefined
    }
    let r = maskDiagCopy(JSON.parse(c))
    let t = isestr(r) ? r : JSON.stringify(r)
    let s = strTruncate(t, N_LEN, { byCodePoint: true })
    return s === t ? r : s
}


//genErrSave, 由寫入失敗者產生錯誤: 只列前N_SHOW筆並附總筆數
//主鍵與ORM回報之原文皆先逐值遮罩憑證再序列化: 遮罩之樣式看引號與跳脫, 序列化後才整段遮罩會遮不到巢狀JSON或含引號之密碼, 未閉合之引號亦會吞掉其後各筆
function genErrSave(keyTable, fails) {
    let rs = map(take(fails, N_SHOW), (v) => {
        return { k: v.k, id: getShowId(v.id), err: maskDiagText(v.err, [], { maxLen: N_LEN }) }
    })
    let c = JSON.stringify(rs)
    if (size(fails) > N_SHOW) {
        c += `, ... (${size(fails)} in total)`
    }
    return new Error(`failed to write test data into table[${keyTable}]: ${c}`)
}


/**
 * 由資料表定義物件產生資料表收集物件之單一資料表項目
 *
 * 通常由genIndex產出之index.mjs呼叫，傳入各資料表定義*.mjs檔之預設匯出。params須為一般物件(原型為Object.prototype或null)，給了而非一般物件(含未給)即拋錯invalid params: must be a readable object；params.keyTable須為非空字串，否則拋錯invalid params.keyTable: must be a non-empty string；params.settings須為非空物件，否則拋錯invalid params.settings: must be a non-empty object。
 *
 * 給予params.funTest時，回傳物件之funTestAndSave(wo)將測試資料寫入wo[keyTable]，全部成功時resolve測試資料，沒有測試資料(空陣列或空物件)時不寫入而resolve undefined，其餘皆reject：
 * ①wo須為非空物件且含該資料表，該資料表須有save函數(useCreateStorage為true時另須有createStorage函數)，皆於呼叫funTest之前檢查。
 * ②funTest拋錯或reject時為failed to run funTest of table[表]: 原訊息，原錯誤置於cause，其code為非空字串時一併帶出，三者皆已遮罩憑證；原錯誤之訊息為空時依序改用其code、name(不為Error者)，皆無時為unknown error。
 * ③funTest須回傳(或resolve)陣列或物件，漏寫return而得undefined者亦視為無效；回傳Promise或其他具then方法之物件者，等待其完成後取所resolve之值。
 * ④save之回傳以getItemsFail逐筆判定，應有筆數於呼叫save前取得(save改動傳入之陣列時不受影響)；未確認成功者列於訊息(至多10筆並附總筆數，每筆含位置k、主鍵id與err，憑證已逐值遮罩，id與err各至多保留1000字元，逾者截短後另接...，id無法序列化者不列id)；save或createStorage本身reject時原錯誤外拋。
 * 寫入失敗時不回滾已寫入之各筆，可能已有部分或全部寫入；funTest每次產生相同主鍵者可直接重試，每次產生新主鍵者重試會多出資料列，須先清空該資料表。
 *
 * @param {Object} params 輸入資料表定義物件
 * @param {String} params.keyTable 輸入資料表代碼
 * @param {Object} params.settings 輸入資料表各欄位設定物件，各key代表欄位，值為{ name, type }
 * @param {String} [params.tableNameCht] 輸入資料表中文名稱，未給或不是非空字串時取keyTable
 * @param {String} [params.tableNameEng] 輸入資料表英文名稱，未給或不是非空字串時取keyTable
 * @param {Object} [params.parser] 輸入資料表解析物件，未給或不是非空物件(含空物件)時為null
 * @param {Function} [params.funNew] 輸入產生新資料之函數，未給或不是函數時為null
 * @param {Function} [params.funTest] 輸入產生測試資料之函數，須回傳(或resolve)資料列陣列或單一物件，沒有測試資料時回傳空陣列；給予時回傳之物件另含funTestAndSave(wo)，可將測試資料逐筆寫入wo[keyTable]
 * @param {Object} [params.ext] 輸入資料表擴充物件，未給或不是非空物件(含空物件)時為null
 * @param {Object} [opt={}] 輸入設定物件，預設{}
 * @param {Boolean} [opt.useCreateStorage=false] 輸入funTestAndSave寫入前是否先呼叫wo[keyTable].createStorage，儲存至關聯資料庫例如mssql時需要，預設為false
 * @param {Boolean} [opt.debug=false] 輸入是否於useCreateStorage為非預期之輸入而改用預設時輸出警告布林值，須恰為true才生效，同一鍵於同一行程只警告一次，預設false
 * @param {Function} [opt.funLog=console.warn] 輸入opt.debug為true時之警告輸出函數，預設console.warn
 * @returns {Object} 回傳資料表收集物件之單一資料表項目，含params原有之鍵與keyTable、tableNameCht、tableNameEng、settings、keys、kpType、kpHead、parser、funNew、funTest、funTestAndSave、ext
 * @example
 *
 * import build from 'w-data-collector/src/build.mjs'
 *
 * let r = build({ keyTable: 'users', settings: { id: { name: '主鍵', type: 'STRING' } } })
 * console.log(r.keys, r.kpHead)
 * // => [ 'id' ] { id: '主鍵' }
 *
 */
function build(params, opt = {}) {

    //check params
    if (!isPlainObj(params)) {
        throw new Error('invalid params: must be a readable object')
    }

    //params
    let { keyTable, tableNameCht, tableNameEng, settings, parser, funNew, funTest, ext } = params

    //check keyTable
    if (!isestr(keyTable)) {
        throw new Error('invalid params.keyTable: must be a non-empty string')
    }

    //check tableNameCht
    if (!isestr(tableNameCht)) {
        tableNameCht = keyTable
    }

    //check tableNameEng
    if (!isestr(tableNameEng)) {
        tableNameEng = keyTable
    }

    //check settings
    if (!iseobj(settings)) {
        throw new Error('invalid params.settings: must be a non-empty object')
    }

    //rd, 於必要參數檢查後才讀, 無效鍵之警告只在不拋錯時輸出(警告每行程只一次, 不可由失敗之呼叫先用掉)
    let rd = getOptReader('w-data-collector build', opt)

    //useCreateStorage
    let useCreateStorage = rd('useCreateStorage', false, isbol, 'a boolean', 'false') //儲存至關聯資料庫例如mssql時需要createStorage

    //check ext
    if (!iseobj(ext)) {
        ext = null
    }

    //check parser
    if (!iseobj(parser)) {
        parser = null
    }

    //check funNew
    if (!isfun(funNew)) {
        funNew = null
    }

    //funTestAndSave
    let funTestAndSave = null
    if (isfun(funTest)) {

        //chkWo, 檢查wo是否具備寫入本表所需之介面, 不符即拋錯; wo可能含連線資訊, 不輸出
        let chkWo = (wo) => {

            //check
            if (!iseobj(wo)) {
                throw new Error('invalid wo: must be a non-empty object')
            }

            //check
            if (!haskey(wo, keyTable)) {
                throw new Error(`keyTable[${keyTable}] is not in wo`)
            }

            //check
            if (!isfun(get(wo, [keyTable, 'save']))) {
                throw new Error(`invalid wo[${keyTable}].save: must be a function`)
            }

            //check
            if (useCreateStorage && !isfun(get(wo, [keyTable, 'createStorage']))) {
                throw new Error(`invalid wo[${keyTable}].createStorage: must be a function`)
            }

        }

        funTestAndSave = async(wo) => {

            //chkWo, 全部檢查先於funTest、createStorage與save, 無效時不留副作用
            chkWo(wo)

            //rs
            let rs = null
            try {
                rs = await funTest() //一律等待, 不先判定是否為Promise: 具then方法之其他物件(例如查詢建構器)亦為非同步結果, 不等待時該物件本身會被當成一筆資料寫入
            }
            catch (err) {
                throw genErrFunTest(keyTable, err)
            }

            //b, 是否為陣列以Array.isArray判定, 不用isarr: 後者依標籤(Symbol.toStringTag)判定, 偽造陣列標籤之物件會被當成陣列而以其length決定有無資料
            let b = Array.isArray(rs)

            //bFake, 偽造陣列標籤之物件(不為陣列而isarr成立), 視為單一物件; isobj與iseobj亦依標籤判定而不認得
            let bFake = !b && isarr(rs)

            //check, 其他值(含漏寫return之undefined)無從確認有無測試資料, 不可靜默略過或交給save
            if (!b && !bFake && !isobj(rs)) {
                throw new Error(`invalid return value of funTest of table[${keyTable}]: must be an array or an object`)
            }

            //check, 空陣列與空物件為沒有測試資料; 物件不以size判定, 因其有值為0之length欄時得0而被當成空物件
            if (b ? size(rs) === 0 : !bFake && !iseobj(rs)) {
                return
            }

            //createStorage
            if (useCreateStorage) {
                await wo[keyTable].createStorage()
            }

            //rows, 應寫入之各筆, 於呼叫save前取得: save可能改動傳入者(例如逐筆取出而使陣列變空), 事後才取則應有筆數為0而當成全部成功
            //陣列依length逐一取出, 不用展開或slice: 前者依陣列之迭代器, 後者依其constructor, 兩者被覆寫時所得筆數可能少於實際
            let rows = b ? Array.from({ length: rs.length }, (_, k) => rs[k]) : [rs]

            //save
            let rss = await wo[keyTable].save(rs)

            //check, 單筆失敗時整批仍resolve並以該筆ok為0回報, 須逐筆檢查; 回傳缺漏或形狀不對者無法確認已寫入, 同為失敗
            let fails = getItemsFail(rss, rows)
            if (size(fails) > 0) {
                throw genErrSave(keyTable, fails)
            }

            return rs
        }

        //KEY_CHK_WO, 附上chkWo供genTestdata於寫入任一表之前先檢查全部資料表(不可列舉)
        Object.defineProperty(funTestAndSave, KEY_CHK_WO, { value: chkWo })
    }

    //kpHead, kpType, 欄名可含點(例如PM2.5), 以陣列路徑取值; 欄名可為__proto__, 以setOwnKey寫入(一般指派不會成為鍵)
    let kpHead = {}
    let kpType = {}
    each(keys(settings), (v) => {
        let name = get(settings, [v, 'name'], '')
        if (isestr(name)) {
            setOwnKey(kpHead, v, name)
        }
        let type = get(settings, [v, 'type'], '')
        if (isestr(type)) {
            setOwnKey(kpType, v, type)
        }
    })

    //r
    let r = {
        ...params,
        keyTable,
        tableNameCht,
        tableNameEng,
        settings,
        keys: keys(settings),
        kpType,
        kpHead,
        parser,
        funNew,
        funTest,
        funTestAndSave,
        ext,
    }

    return r
}


export default build
