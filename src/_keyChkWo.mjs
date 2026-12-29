
//KEY_CHK_WO, build產生之funTestAndSave上所附檢查函數之鍵, 供genTestdata於任何副作用之前先檢查各資料表: chkWo(wo)同步檢查wo是否具備寫入該表所需之介面, 不符即拋錯
//用Symbol.for而不用Symbol或模組內之WeakMap: 收集物件通常匯入src之build, 而genTestdata可能取自dist或另一版本之套件, 模組實例不同時仍須認得; 故鍵與chkWo之用法為跨版本之約定, 不可改
let KEY_CHK_WO = Symbol.for('w-data-collector chkWo')


export default KEY_CHK_WO
