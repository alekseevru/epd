import test from "node:test";
import assert from "node:assert/strict";
import {deliveredTrips,backlogTrips} from "../trip-statistics.mjs";
import {buildTimings} from "../timings.mjs";
const row={"Номер записи":1,"Водитель":"Иван","Грузополучатель":"Петро","Номер контейнера":"TKRU4322139","Фактическая дата прибытия":"2026-09-30T22:00:00Z"};
const doc={consignee:'ООО "ПЕТРО"',deliveryDate:"01.10.2026",containers:["TKRU4322139"],number:"123",documentUrl:"url",carrierTitle2Signed:true,evidence:{key:"a",parents:[],events:[],created:"2026-10-01 12:00"}};
test("container coverage does not change strict timing attribution",()=>{
  const rows=[row,{...row,"Номер записи":2,"Фактическая дата прибытия":"2026-10-02"},{...row,"Номер записи":3,"Фактическая дата прибытия":""}];
  const timings=buildTimings(deliveredTrips(rows,new Set()),[doc]);
  assert.deepEqual(timings.map(t=>t.gap),[0,null]);
  assert.deepEqual(backlogTrips(rows,[doc]).map(t=>t.etrnNumber),["123","123"]);
  assert.equal(backlogTrips([row],[])[0].etrnNumber,null);
  assert.equal(backlogTrips([{...row,"Водитель":""}],[doc]).length,0);
});
