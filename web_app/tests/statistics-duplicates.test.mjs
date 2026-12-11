import assert from "node:assert/strict";
import test from "node:test";
import {waybillBusinessIdentity, classifyDuplicateWaybills} from "../statistics-duplicates.mjs";

const xml = ({inn="1234567890",departure="22.10.2026T09:00:00",delivery="23.10.2026T09:00:00",name="Контейнер FESU5461204",weight="9873.51",consignee="Старый получатель"}={}) => `<Файл><СвЗак><ЮЛ НаимОрг="Клиент" ИННЮЛ="${inn}"/></СвЗак><СвГП НаимОрг="${consignee}"/><Указ ДатВрДостГр="${delivery}"/><Погрузка ЗаявПогр="${departure}"/><ОпГруз НаимГруз="${name}"><ПлМасГруз МасБрутЗнач="${weight}"/></ОпГруз></Файл>`;
const item = (number, identity, flags={}) => ({number, businessIdentity:identity, documentUrl:`https://example.test/${number}`,carrierTitle2Signed:false,consigneeTitle3Signed:false,carrierTitle4Signed:false,...flags});

test("same client, trip dates and cargo: signed replacement removes only the signed title deviation",()=>{
  const [old,replacement] = classifyDuplicateWaybills([
    item("old",waybillBusinessIdentity(xml())),
    item("new",waybillBusinessIdentity(xml({consignee:"Исправленный получатель"})),{carrierTitle2Signed:true}),
  ]);
  assert.deepEqual(old.archiveReplacements,[{title:2,number:"new",documentUrl:replacement.documentUrl}]);
  assert.deepEqual(replacement.archiveReplacements,[]);
});
test("all signed titles cover the pending duplicate",()=>{
  const identity=waybillBusinessIdentity(xml());
  const result=classifyDuplicateWaybills([item("old",identity),item("new",identity,{carrierTitle2Signed:true,consigneeTitle3Signed:true,carrierTitle4Signed:true})]);
  assert.deepEqual(result[0].archiveReplacements.map(row=>row.title),[2,3,4]);
});
for(const changed of [{inn:"9999999999"},{departure:"21.10.2026T09:00:00"},{delivery:"24.10.2026T09:00:00"},{name:"Порожний контейнер FESU5461204"},{weight:"5000"}]){
  test(`different metadata must not hide a document: ${JSON.stringify(changed)}`,()=>{
    const result=classifyDuplicateWaybills([item("old",waybillBusinessIdentity(xml())),item("new",waybillBusinessIdentity(xml(changed)),{carrierTitle2Signed:true})]);
    assert.deepEqual(result[0].archiveReplacements,[]);
  });
}
test("absent metadata / two unsigned / same logical URL never trigger archive advice",()=>{
  for(const rows of [[item("a",null),item("b",null,{carrierTitle2Signed:true})],[item("a","key"),item("b","key")],[item("a","key"),item("a","key",{carrierTitle2Signed:true})]])assert.deepEqual(classifyDuplicateWaybills(rows)[0].archiveReplacements,[]);
  assert.equal(waybillBusinessIdentity(xml({weight:""})),null);
  assert.equal(waybillBusinessIdentity(xml({inn:""})),null);
  assert.equal(waybillBusinessIdentity(xml({name:"Табак"})),null);
});
test("date-only comparison ignores submission time and numeric weight formatting",()=>{
  assert.equal(waybillBusinessIdentity(xml()),waybillBusinessIdentity(xml({departure:"22.10.2026T15:00:00",weight:"9873,510"})));
});
