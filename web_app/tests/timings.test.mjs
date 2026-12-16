import test from "node:test";
import assert from "node:assert/strict";
import {buildTimings,timingEvidence} from "../timings.mjs";
const trip={id:"1",actualDeliveryDate:"25.09.2026",container:"ABCD1234567",consignee:"Петро"};
function card(id,parents=[]){
  return {logisticsId:id,containers:[trip.container],consignee:'ООО "Петро"',deliveryDate:trip.actualDeliveryDate,documentUrl:id,
    evidence:{key:id,parents,events:[],created:"2026-09-26 09:00"}};
}
test("Moscow attachment day and +1",()=>{
  const t=timingEvidence({Function:"reception"},{Docflow:{Titles:[{TitleIndex:0,AuthorSigning:{Title:{Attachment:{Entity:{CreationTimestamp:{Ticks:Date.parse("2026-09-25T22:00Z")*10000+621355968000000000}}}}}}]}},"ON_TRNACLGROT_",new Map());
  assert.equal(t.created,"2026-09-26 01:00:00");
  const a=card("a");a.evidence.events=[{recipient:"Другой",sent:"2026-09-26"}];
  const rows=buildTimings([trip,{...trip,id:"2",actualDeliveryDate:"26.09.2026"}],[a]);
  assert.deepEqual(rows.map(r=>[r.gap,r.sendGap]),[[1,null],[null,null]]);
});
test("explicit replacement only",()=>{
  const a=card("a"),b=card("b",["a"]);
  a.carrierTitle2Signed=true;
  b.carrierTitle2Signed=b.consigneeTitle3Signed=b.carrierTitle4Signed=true;
  b.evidence.created="2026-09-25 23:00";
  const [r]=buildTimings([trip,trip],[a,b]);
  assert.deepEqual([r.original.url,r.active.url,r.pending,r.gap],["a","b",null,0]);
  b.evidence.parents=[];
  assert.match(buildTimings([trip],[a,b])[0].review,/Неоднозначное/);
});
test("missing dates are not inferred",()=>{
  const a=card("a");a.evidence.created="";
  const [r]=buildTimings([{...trip,cardId:"a",actualDeliveryDate:""}],[a]);
  assert.equal(r.gap,null);assert.match(r.review,/Нет факта доставки/);
});
