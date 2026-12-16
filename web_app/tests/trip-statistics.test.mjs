import test from "node:test";
import assert from "node:assert/strict";
import {deliveredTrips,tripStatistics} from "../trip-statistics.mjs";
const row={"Номер записи":1,"Водитель":"Иван","Грузополучатель":"Петро","Номер контейнера":"TKRU4322139","Фактическая дата прибытия":"2026-09-30T22:00:00Z"};
const doc={consignee:'ООО "ПЕТРО"',deliveryDate:"01.10.2026",containers:["TKRU4322139"],number:"123",documentUrl:"url",carrierTitle2Signed:true,evidence:{key:"a",parents:[],events:[],created:"2026-10-01 12:00"}};
test("one delivered TMS set, Moscow month and verified title subset",()=>{
  const trips=deliveredTrips([row,row,{...row,"Номер записи":2,"Фактическая дата прибытия":""},{...row,"Номер записи":3,"Водитель":""},{...row,"Номер записи":4,"Фактическая дата прибытия":"2026-10-02"}],new Set());
  const s=tripStatistics(trips,[doc]);
  assert.deepEqual(s.tmsTrips.map(t=>t.id),["1","4"]);
  assert.deepEqual(s.timings.map(t=>t.id),["1","4"]);
  assert.deepEqual(s.items.map(t=>t.tripId),["1"]);
  assert.equal(s.items[0].month,"2026-10");
  assert.equal(s.timings[0].gap,0);
  assert.equal(s.timings[0].pending,3);
  assert.equal(s.tmsTrips[1].etrnNumber,null);
  assert.match(s.timings[1].review,/дата/);
});
test("wrong consignee and competing trips do not inherit a waybill",()=>{
  const trips=deliveredTrips([row],new Set());
  const s=tripStatistics(trips,[{...doc,consignee:"Таглекс"}]);
  assert.equal(s.items.length,0);
  assert.match(s.timings[0].review,/грузополучатель/);
  const shared=tripStatistics([...trips,{...trips[0],id:"2"}],[doc]);
  assert.equal(shared.items.length,0);
  assert.ok(shared.timings.every(t=>t.review.includes("Неоднозначное")));
  assert.ok(shared.tmsTrips.every(t=>t.match==="review"));
  assert.equal(s.tmsTrips[0].match,"review");
});
test("unique container covers only backlog; repeated container and mismatched dates need review",()=>{
  const trips=deliveredTrips([row],new Set());
  const other={...doc,deliveryDate:"02.10.2026"};
  const result=tripStatistics(trips,[other]);
  assert.equal(result.tmsTrips[0].match,"container");
  assert.equal(result.timings[0].active,undefined);
  assert.equal(result.items.length,0);
  assert.equal(tripStatistics(trips,[]).tmsTrips[0].match,"missing");
  const repeated=tripStatistics([...trips,{...trips[0],id:"2",actualDeliveryDate:"02.10.2026"}],[other]);
  assert.deepEqual(repeated.tmsTrips.map(t=>t.match),["review","exact"]);
});
