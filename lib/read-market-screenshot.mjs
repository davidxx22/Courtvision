import { screenshotTextLayout } from './market-screenshot.mjs';

export async function readMarketScreenshots(files, onProgress) {
  const { createWorker, OEM, PSM }=await import('tesseract.js');
  const results=[];
  let index=0;
  let readingRetry=false;
  let worker, timeout, finished=false;
  try{
    worker=await new Promise((resolve,reject)=>{
      timeout=setTimeout(()=>reject(new Error('OCR setup timed out')),30000);
      createWorker('eng',OEM.LSTM_ONLY,{
        workerPath:'/ocr/worker.min.js',
        corePath:'/ocr',
        langPath:'/ocr',
        workerBlobURL:false,
        logger:({status,progress})=>{
          if(status==='recognizing text')onProgress(index,Math.round(readingRetry?70+progress*30:progress*70));
        },
        errorHandler:reject,
      }).then(engine=>finished?engine.terminate():resolve(engine),reject);
    });
    clearTimeout(timeout);
    async function recognize(file,mode){
      await worker.setParameters({tessedit_pageseg_mode:mode});
      const {data}=await worker.recognize(file,{}, {text:true,blocks:true});
      return {...screenshotTextLayout(data.blocks),text:data.text};
    }
    for(const file of files){
      readingRetry=false;
      onProgress(index,0);
      try{
        const result=await recognize(file,PSM.SPARSE_TEXT);
        if(result.columns.length){
          // A denser pass can recover small decimal points in the two-column cards.
          readingRetry=true;
          result.retry=await recognize(file,PSM.AUTO).catch(()=>null);
        }
        results.push(result);
      }catch{
        results.push(null);
      }
      onProgress(index,100);
      index+=1;
    }
    return results;
  }finally{
    finished=true;
    clearTimeout(timeout);
    if(worker)await worker.terminate();
  }
}
