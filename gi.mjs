import genIndex from './src/genIndex.mjs'


//fpBuild為由產出檔(./test/schema/index.mjs)起算之匯入路徑
genIndex('./test/schema/tables', './test/schema', { fpBuild: '../../src/build.mjs' })


//node gi.mjs


//將gi.mjs放置於./src/schema/gi.mjs時
// import genIndex from 'w-data-collector/src/genIndex.mjs'
// //genIndex
// genIndex('./src/schema/tables', './src/schema')
// // node src/schema/gi.mjs


