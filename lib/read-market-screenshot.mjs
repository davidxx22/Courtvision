import { screenshotTextLines } from './market-screenshot.mjs';

export async function readMarketScreenshots(files, onProgress) {
  const { createWorker, OEM, PSM }=await import('tesseract.js');
  const results=[];
  let index=0;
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
          if(status==='recognizing text')onProgress(index,Math.round(progress*100));
        },
        errorHandler:reject,
      }).then(engine=>finished?engine.terminate():resolve(engine),reject);
    });
    clearTimeout(timeout);
    await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});
    for(const file of files){
      onProgress(index,0);
      try{
        const {data}=await worker.recognize(file,{}, {text:true,blocks:true});
        results.push({layout:screenshotTextLines(data.blocks),text:data.text});
      }catch{
        results.push(null);
      }
      index+=1;
    }
    return results;
  }finally{
    finished=true;
    clearTimeout(timeout);
    if(worker)await worker.terminate();
  }
}
