import { screenshotMarketRows, screenshotTextLines } from './market-screenshot.mjs';

export async function readMarketScreenshot(file, names, fallbackStat, onProgress) {
  const { createWorker, OEM, PSM }=await import('tesseract.js');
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
          if(status==='recognizing text')onProgress(Math.round(progress*100));
        },
        errorHandler:reject,
      }).then(engine=>finished?engine.terminate():resolve(engine),reject);
    });
    clearTimeout(timeout);
    await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});
    const {data}=await worker.recognize(file,{}, {text:true,blocks:true});
    const rows=screenshotMarketRows(screenshotTextLines(data.blocks),names,fallbackStat);
    return rows.length?rows:screenshotMarketRows(data.text,names,fallbackStat);
  }finally{
    finished=true;
    clearTimeout(timeout);
    if(worker)await worker.terminate();
  }
}
