import each from 'lodash-es/each.js'
import keys from 'lodash-es/keys.js'
import get from 'lodash-es/get.js'
import size from 'lodash-es/size.js'
import haskey from 'wsemi/src/haskey.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import ispm from 'wsemi/src/ispm.mjs'
import isPlainObj from 'wsemi/src/isPlainObj.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import getItemsFail from './getItemsFail.mjs'


/**
 * 由資料表定義物件產生資料表收集物件之單一資料表項目
 *
 * 通常由genIndex產出之index.mjs呼叫，傳入各資料表定義*.mjs檔之預設匯出。params須為一般物件(原型為Object.prototype或null)，給了而非一般物件(含未給)即拋錯invalid params: must be a readable object；params.keyTable須為非空字串，params.settings須為非空物件，否則拋錯(訊息沿用既有)。
 *
 * @param {Object} params 輸入資料表定義物件
 * @param {String} params.keyTable 輸入資料表代碼
 * @param {Object} params.settings 輸入資料表各欄位設定物件，各key代表欄位，值為{ name, type }
 * @param {String} [params.tableNameCht] 輸入資料表中文名稱，未給時取keyTable
 * @param {String} [params.tableNameEng] 輸入資料表英文名稱，未給時取keyTable
 * @param {Object} [params.parser] 輸入資料表解析物件，未給時為null
 * @param {Function} [params.funNew] 輸入產生新資料之函數，未給時為null
 * @param {Function} [params.funTest] 輸入產生測試資料之函數，給予時回傳之物件另含funTestAndSave(wo)，可將測試資料逐筆寫入wo[keyTable]
 * @param {Object} [params.ext] 輸入資料表擴充物件，未給時為null
 * @param {Object} [opt={}] 輸入設定物件，預設{}
 * @param {Boolean} [opt.useCreateStorage=false] 輸入funTestAndSave寫入前是否先呼叫wo[keyTable].createStorage，儲存至關聯資料庫例如mssql時需要，預設為false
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

    //rd
    let rd = getOptReader('w-data-collector build', opt)

    //useCreateStorage
    let useCreateStorage = rd('useCreateStorage', false, isbol, 'a boolean', 'false') //儲存至關聯資料庫例如mssql時需要createStorage

    //params
    let { keyTable, tableNameCht, tableNameEng, settings, parser, funNew, funTest, ext } = params

    //check keyTable
    if (!isestr(keyTable)) {
        throw new Error(`invalid keyTable[${keyTable}]`)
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
        throw new Error('invalid settings')
    }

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
        funTestAndSave = async(wo) => {

            //check
            if (!iseobj(wo)) {
                throw new Error('invalid wo')
            }

            //check
            if (!haskey(wo, keyTable)) {
                console.log(wo)
                throw new Error(`keyTable[${keyTable}] is not in wo`)
            }

            //rs
            let rs = []
            try {
                rs = funTest()
                if (ispm(rs)) {
                    rs = await rs
                }
            }
            catch (err) {
                console.log(`keyTable[${keyTable}] funTest catch`, err)
                throw new Error(err)
            }

            //check
            if (size(rs) === 0) {
                return
            }

            //createStorage
            if (useCreateStorage) {
                await wo[keyTable].createStorage()
            }

            //save
            let rss = await wo[keyTable].save(rs)

            //check, 單筆失敗時整批仍resolve並以該筆ok為0回報, 須逐筆檢查
            let fails = getItemsFail(rss, rs)
            if (size(fails) > 0) {
                throw new Error(`failed to write test data into table[${keyTable}]: ${JSON.stringify(fails)}`)
            }

            return rs
        }
    }

    //kpHead, kpType
    let kpHead = {}
    let kpType = {}
    each(keys(settings), (v) => {
        let name = get(settings, `${v}.name`, '')
        if (isestr(name)) {
            kpHead[v] = name
        }
        let type = get(settings, `${v}.type`, '')
        if (isestr(type)) {
            kpType[v] = type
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
