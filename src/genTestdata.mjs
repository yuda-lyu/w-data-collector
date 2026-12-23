import path from 'path'
import keys from 'lodash-es/keys.js'
import each from 'lodash-es/each.js'
import get from 'lodash-es/get.js'
import isfun from 'wsemi/src/isfun.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import pmSeries from 'wsemi/src/pmSeries.mjs'


function genModels(ds, fdModels, genModelsByTabs) {

    //genModelsByTabs
    if (!isfun(genModelsByTabs)) {
        throw new Error(`opt.genModelsByTabs is not a function, it needs to import from 'w-orm-reladb/src/genModelsByTabs.mjs'`)
    }

    //tabs
    let tabs = {}
    each(ds, (v, k) => {
        tabs[k] = v.settings
    })
    // console.log('tabs', tabs)

    //genModelsByTabs
    genModelsByTabs(fdModels, tabs)

}


/**
 * 由資料表收集物件ds與資料表控制物件wo產生測試資料，並儲存至資料庫
 *
 * opt.fdModels為寫入目標，給了而無效(非字串、空字串、純空白字串、含NUL字元)即reject(如invalid opt.fdModels: must be a non-empty string)，不退回預設，先於任何寫入；未給才用預設。opt給了而非一般物件(陣列、函數、類別實例等)亦reject(invalid opt: must be a readable object)。
 *
 * @param {Object} ds 輸入資料表收集物件，ds也就是import由genIndex產生的index.mjs，其內各key代表各資料表，值代表各資料表設定與操作函數例如settings、funNew或funTestAndSave等
 * @param {Object} wo 輸入資料表控制物件，各key代表各資料表，值代表各資料表操作函數例如insert、save、del等
 * @param {Object} [opt={}] 輸入設定物件，預設{}
 * @param {Boolean} [opt.useGenModels=false] 輸入是否呼叫genModels，若資料庫與ORM為關聯資料庫時需設定為true，同時還需給予opt.genModelsByTabs。預設為false
 * @param {Function} [opt.genModelsByTabs=null] 輸入可由ds與wo產生models的函數，若資料庫與ORM為關聯資料庫時則需給予，可由程式碼import genModelsByTabs from 'w-orm-reladb/src/genModelsByTabs.mjs'取得genModelsByTabs，並再設定給opt.genModelsByTabs
 * @param {String} [opt.fdModels='./models'] 輸入產生models放置的資料夾位置，預設為工作路徑下的models；給了須為非空且非純空白之字串，無效即reject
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
        genModels(ds, fdModels, genModelsByTabs)
        console.log('genModels done')
    }

    //ks
    let ks = keys(ds)

    //funTestAndSave
    await pmSeries(ks, async (k) => {

        //funTestAndSave
        let funTestAndSave = get(ds, `${k}.funTestAndSave`)

        //check
        if (isfun(funTestAndSave)) {
            await ds[k].funTestAndSave(wo) //funTestAndSave為封裝funTest後會需要傳入wo, 以及改為async function
        }

    })

    console.log('genTestdata done', ks)
}


export default genTestdata
