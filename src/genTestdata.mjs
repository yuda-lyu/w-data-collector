import path from 'path'
import keys from 'lodash-es/keys.js'
import each from 'lodash-es/each.js'
import get from 'lodash-es/get.js'
import isfun from 'wsemi/src/isfun.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import setOwnKey from 'wsemi/src/setOwnKey.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import pmSeries from 'wsemi/src/pmSeries.mjs'


async function genModels(ds, fdModels, genModelsByTabs) {

    //genModelsByTabs
    if (!isfun(genModelsByTabs)) {
        throw new Error(`opt.genModelsByTabs is not a function, it needs to import from 'w-orm-reladb/src/genModelsByTabs.mjs'`)
    }

    //tabs
    let tabs = {}
    each(ds, (v, k) => {
        setOwnKey(tabs, k, v.settings) //資料表名可為__proto__, 一般指派不會成為鍵
    })
    // console.log('tabs', tabs)

    //genModelsByTabs, 可為同步或非同步函數, 皆等待完成並外拋其錯誤
    await genModelsByTabs(fdModels, tabs)

}


/**
 * 由資料表收集物件ds與資料表控制物件wo產生測試資料，並儲存至資料庫
 *
 * opt.fdModels為寫入目標，給了而無效(非字串、空字串、純空白字串、含NUL字元)即reject(如invalid opt.fdModels: must be a non-empty string)，不退回預設，先於任何寫入；未給才用預設。opt給了而非一般物件(陣列、函數、類別實例等)亦reject(invalid opt: must be a readable object)。
 *
 * ds須為物件，否則reject invalid ds: must be an object，先於產生models與任何寫入；空物件代表沒有資料表，照常完成。
 * 依ds之鍵序逐表處理，任一表失敗即停止並reject，先前之資料表已寫入而不回滾，其後之資料表不寫入。各表之funTest每次產生相同主鍵者可直接重試(依主鍵覆寫)，每次產生新主鍵者重試會多出資料列，須先清空已寫入之資料表。
 * 不處理同時執行：兩個genTestdata同時對同一資料庫執行時不互斥，由使用端避免。
 *
 * @param {Object} ds 輸入資料表收集物件，ds也就是import由genIndex產生的index.mjs之預設匯出(import ds from，不是import * as ds所得之命名空間物件，後者依無效ds處理)，其內各key代表各資料表，值代表各資料表設定與操作函數例如settings、funNew或funTestAndSave等
 * @param {Object} wo 輸入資料表控制物件，各key代表各資料表，值代表各資料表操作函數例如insert、save、del等
 * @param {Object} [opt={}] 輸入設定物件，預設{}
 * @param {Boolean} [opt.useGenModels=false] 輸入是否呼叫genModels，若資料庫與ORM為關聯資料庫時需設定為true，同時還需給予opt.genModelsByTabs。預設為false
 * @param {Function} [opt.genModelsByTabs=null] 輸入可由ds與wo產生models的函數，可為同步或非同步函數，等待其完成後才寫入資料，失敗(拋錯或reject)即外拋而不寫入任何資料表。若資料庫與ORM為關聯資料庫時則需給予，可由程式碼import genModelsByTabs from 'w-orm-reladb/src/genModelsByTabs.mjs'取得genModelsByTabs，並再設定給opt.genModelsByTabs
 * @param {String} [opt.fdModels=`${path.resolve()}/models`] 輸入產生models放置的資料夾位置，原樣傳入opt.genModelsByTabs，預設為工作路徑下的models之絕對路徑；給了須為非空且非純空白之字串，無效即reject
 * @return {Promise} 回傳Promise，resolve代表產生成功，reject代表產生失敗
 * @example
 *
 * import genTestdata from 'w-data-collector/src/genTestdata.mjs'
 * import ds from './index.mjs'
 * import { woItems } from '../../server/mOrm.mjs'
 *
 * genTestdata(ds, woItems, {})
 * // => genTestdata done
 *
 */
async function genTestdata(ds, wo, opt = {}) {

    //check, 不是物件時沒有鍵可列舉, 會什麼都沒寫而回報成功
    if (!isobj(ds)) {
        throw new Error('invalid ds: must be an object')
    }

    //rd
    let rd = getOptReader('w-data-collector genTestdata', opt)

    //fdModels, 寫入目標: 未給用預設, 給了而無效即拋錯(K3例外之鍵), 先於任何寫入
    let fdModels = rd.strictPath('fdModels', `${path.resolve()}/models`, { nonBlank: true })

    //useGenModels
    let useGenModels = rd('useGenModels', false, isbol, 'a boolean', 'false')

    //genModelsByTabs
    let genModelsByTabs = rd('genModelsByTabs', null, isfun, 'a function', 'null')

    //genModels
    if (useGenModels) {
        await genModels(ds, fdModels, genModelsByTabs)
        console.log('genModels done')
    }

    //ks
    let ks = keys(ds)

    //funTestAndSave
    await pmSeries(ks, async (k) => {

        //funTestAndSave
        let funTestAndSave = get(ds, [k, 'funTestAndSave'])

        //check
        if (isfun(funTestAndSave)) {
            await ds[k].funTestAndSave(wo) //funTestAndSave為封裝funTest後會需要傳入wo, 以及改為async function
        }

    })

    console.log('genTestdata done', ks)
}


export default genTestdata
