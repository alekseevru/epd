import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {collectStaff} from "../staff-t1.mjs";

test("Our valid T1 without T2: certificate time in Moscow, separate signatures, cache",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"staff-t1-"));
  const file=path.join(dir,"report.json");
  t.after(()=>{
    for(const name of [file,file+".cache"])fs.rmSync(name,{force:true});
    fs.rmdirSync(dir);
  });
  let requests=0;
  const documents=["first","second","other","invalid"].map(EntityId=>({
    EntityId,MessageId:"m",Function:"reception",DocumentNumber:"001"
  }));
  const args={
    file,box:"box",now:new Date("2026-12-03"),
    post:async (url,body)=>{
      if(url.includes("GetDocuments"))return {Documents:body.FromDocumentDate==="01.11.2026"?documents:[]};
      return {Documents:body.Requests.map(({DocumentId})=>({
        DocumentId,DocumentInfo:{FullVersion:{Function:"reception"}},
        Docflow:{Titles:[{TitleIndex:0,Author:{IsCurrentBox:DocumentId.EntityId!=="other"},
          AuthorSigning:{IsFinished:true,Title:{Signature:{
            IsValid:DocumentId.EntityId!=="invalid",Cms:{EntityId:DocumentId.EntityId}
          }}}}]}
      }))};
    },
    info:async()=>{
      requests++;
      return {Surname:"Иванов",FirstName:"Иван",SigningTime:{
        Ticks:String(BigInt(Date.parse("2026-11-30T21:15:00Z"))*10000n+621355968000000000n)
      }};
    },
    xml:async()=>"XYZU4002173",xmlParty:()=>"",mapLimit:(items,n,fn)=>Promise.all(items.map(fn))
  };
  await collectStaff(args);
  await collectStaff(args);
  const {rows,errors}=JSON.parse(fs.readFileSync(file));
  assert.equal(requests,2);
  assert.equal(errors,1);
  assert.equal(rows.length,2);
  assert.equal(rows[0].stamp,"2026-12-01 00:15:00");
  assert.equal(rows[0].name,"Иванов Иван");
});
