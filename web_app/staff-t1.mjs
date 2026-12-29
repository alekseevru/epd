import fs from "node:fs";
import {loadMonthlyDocuments} from "./statistics-pagination.mjs";
import {moscowStamp,evidenceForSigning} from "./signing-dates.mjs";
import {konturDocumentUrl} from "./kontur-document-links.mjs";
function save(file,value){
 fs.writeFileSync(file+".tmp",JSON.stringify(value),{mode:0o600});
 fs.renameSync(file+".tmp",file);
}
export async function collectStaff({box,post,info,xml,xmlParty,xmlAttribute,mapLimit,file,now=new Date()}){
 const end=new Intl.DateTimeFormat("sv-SE",{year:"numeric",month:"2-digit",timeZone:"Europe/Moscow"}).format(now);
 const docs=await loadMonthlyDocuments("2026-09",end,({fromDocumentDate,toDocumentDate,afterIndexKey})=>post("/V4/GetDocuments",{
  DocumentTypeNamedIds:["LogisticsWaybill"],DocumentCategory:"Any",FromDocumentDate:fromDocumentDate,ToDocumentDate:toDocumentDate,SortDirection:"Descending",Count:100,...(afterIndexKey?{AfterIndexKey:afterIndexKey}:{})}));
 const list=docs.filter(d=>!d.IsDeleted&&!d.IsTest&&d.Function==="reception").reverse();
 const cacheFile=file+".cache",cache=fs.existsSync(cacheFile)?JSON.parse(fs.readFileSync(cacheFile)): {};
 const rows=new Map(),errors=[];
 for(let i=0;i<list.length;i+=100){
  const batch=list.slice(i,i+100);
  const flows=await post("/V5/GetDocflows",{Requests:batch.map(({MessageId,EntityId})=>({DocumentId:{MessageId,EntityId}}))});
  if(flows.Documents.length!==batch.length)throw Error("Неполный ответ Диадока");
  await mapLimit(flows.Documents,5,async f=>{
   const ev=evidenceForSigning(f);
   if(!ev?.ours||!ev.firstSigned)return;
   const signature=f.Docflow.Titles.find(t=>t.TitleIndex===0).AuthorSigning.Title?.Signature;
   const sig=signature?.Cms?.EntityId;
   if(!sig||signature.IsValid!==true){errors.push("Нет подтверждения подписи");return}
   const {MessageId:m,EntityId:e}=f.DocumentId;
   const d=batch.find(x=>x.EntityId===e&&x.MessageId===m);
   const key=m+":"+sig;
   if(cache[key])return rows.set(key,cache[key]);
   for(let n=0;n<3;n++)try{
    const s=await info({boxId:box,messageId:m,entityId:sig});
    if(s.SignatureVerificationResult?.IsValid===false){errors.push("Недействительная подпись");return}
    const stamp=moscowStamp(s.SigningTime?.Ticks);
    if(!stamp||!s.Surname||!s.FirstName)throw Error("Нет ФИО или даты");
    const text=await xml(m,e);
    const id=d.CustomData?.find(x=>x.Key==="kl-id")?.Value;
    const row={stamp,name:s.Surname+" "+s.FirstName,number:d.DocumentNumber||xmlAttribute(text,"НомерТрН"),containers:[...new Set(text.match(/[A-Z]{4}\d{7}/g)||[])].join(", "),client:xmlParty(text,"СвЗак"),recipient:xmlParty(text,"СвГП"),url:konturDocumentUrl(box,m,e,"LogisticsWaybill",id)};
    cache[key]=row;rows.set(key,row);return;
   }catch(err){if(n===2)errors.push(err.message);else await new Promise(r=>setTimeout(r,1000*(n+1)))}
  });
  if(i%500===0)save(cacheFile,cache);
 }
 save(cacheFile,cache);
 if(errors.length&&!rows.size)throw Error("Нет подтвержденных данных");
 save(file,{updated:new Date(),errors:errors.length,rows:[...rows.values()].sort((a,b)=>a.stamp.localeCompare(b.stamp))});
}
