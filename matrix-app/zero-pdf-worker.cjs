'use strict';
const {parentPort,workerData}=require('node:worker_threads');
require('./zero-pdf-native.cjs').render(workerData.html).then(bytes=>parentPort.postMessage({bytes}),err=>parentPort.postMessage({status:err?.status||503,message:err?.status?err.message:'הפקת PDF מקומי נכשלה'}));
