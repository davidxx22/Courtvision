import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const require=createRequire(import.meta.url);
const engine=dirname(require.resolve('tesseract.js/package.json'));
const core=dirname(createRequire(require.resolve('tesseract.js')).resolve('tesseract.js-core/package.json'));
const english=dirname(require.resolve('@tesseract.js-data/eng/package.json'));
const output=new URL('../public/ocr/',import.meta.url);

await mkdir(output,{recursive:true});
const files=[
  [join(engine,'dist','worker.min.js'),'worker.min.js'],
  [join(engine,'LICENSE.md'),'tesseract-license.md'],
  [join(core,'LICENSE'),'core-license.txt'],
  [join(english,'4.0.0_best_int','eng.traineddata.gz'),'eng.traineddata.gz'],
  ...['lstm','simd-lstm','relaxedsimd-lstm'].map(variant=>{
    const name='tesseract-core-'+variant+'.wasm.js';
    return [join(core,name),name];
  })
];
await Promise.all(files.map(([source,name])=>copyFile(source,new URL(name,output))));
