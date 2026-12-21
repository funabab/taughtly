import {containsSecret} from './src/redact.ts';
import {captureRecordingSchema} from '../contracts/src/capture.ts';
const page={origin:'https://shop.example',path:'/orders?number'};
const events=Array.from({length:500},(_, i)=>({id:crypto.randomUUID(),atMs:i*100,page,type:'input',target:{tag:'input',role:'textbox',name:'Order number for the delivery '+i,within:'Order search and delivery details',id:'number'+i,fieldName:'number',inputType:'text'},value:{state:'text',text:('Delivery note words for order '+i+' ').repeat(12).slice(0,450)}}));
const rec={schemaVersion:1,recorder:{version:'1'},recordingId:crypto.randomUUID(),title:'CPU',origins:['https://shop.example'],startedAt:new Date().toISOString(),endedAt:new Date().toISOString(),events};
for(let k=0;k<4;k++){let t=performance.now();captureRecordingSchema.parse(rec,{jitless:true} as any);const a=performance.now()-t;t=performance.now();containsSecret(JSON.stringify(rec));console.log('zod',a.toFixed(1),'scan whole',(performance.now()-t).toFixed(1));}
