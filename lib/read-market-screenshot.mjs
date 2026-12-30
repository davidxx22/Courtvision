import { screenshotTextLayout } from './market-screenshot.mjs';

async function enhanceMarketScreenshot(file) {
  const bitmap=await createImageBitmap(file);
  try {
    const scale=Math.min(2,2400/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const context=canvas.getContext('2d',{willReadFrequently:true});
    context.fillStyle='#fff';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.imageSmoothingQuality='high';
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const image=context.getImageData(0,0,canvas.width,canvas.height);
    const pixels=image.data;
    for(let index=0;index<pixels.length;index+=4){
      const luminance=.2126*pixels[index]+.7152*pixels[index+1]+.0722*pixels[index+2];
      pixels[index]=pixels[index+1]=pixels[index+2]=1.65*luminance-48;
    }
    context.putImageData(image,0,0);
    return canvas;
  } finally {
    bitmap.close();
  }
}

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
        if(result.columns.length||/\b(?:over|under|t[o0u])\b/i.test(result.text)){
          // Enlarge small, low-contrast numbers before reading the two-column cards again.
          readingRetry=true;
          const enhanced=await enhanceMarketScreenshot(file).catch(()=>file);
          result.retry=await recognize(enhanced,PSM.AUTO).catch(()=>null);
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
