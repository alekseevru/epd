import test from "node:test";
import assert from "node:assert/strict";
import {waybillTitleFlags} from "../statistics-waybill-titles.mjs";
test("forwarded titles are identified by XML, not local title index",()=>{
  const d={Function:"fwd",SenderSignatureStatus:"SenderSignatureCheckedAndValid"};
  const flags=["ON_TRNACLGROT","ON_TRNACLPPRIN","ON_TRNACLGRPO","ON_TRNACLPVYN"].map(n=>waybillTitleFlags(d,null,`<Файл ИдФайл="${n}_test"><Основание ИдФайл="ON_TRNACLGROT_previous"/></Файл>`));
  assert.equal(flags[1].carrierTitle2Signed,true);
  assert.equal(flags[2].consigneeTitle3Signed,true);
  assert.equal(flags[3].carrierTitle4Signed,true);
  assert.equal(flags[0].carrierTitle2Signed,false);
  assert.equal(waybillTitleFlags({...d,SenderSignatureStatus:"Unknown"},null,"ON_TRNACLPPRIN_test").carrierTitle2Signed,false);
});
test("delivery message indexes represent T3 and T4",()=>{
  const r=waybillTitleFlags({Function:"delivery"},{Docflow:{Titles:[{TitleIndex:0,AuthorSigning:{IsFinished:true}},{TitleIndex:1,AuthorSigning:{IsFinished:true}}]}},"");
  assert.equal(r.consigneeTitle3Signed,true);assert.equal(r.carrierTitle4Signed,true);assert.equal(r.carrierTitle2Signed,false);
});
