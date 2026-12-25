import test from 'node:test';
import assert from 'node:assert/strict';
import {signingDates,completedSigningDates,signedTitles,evidenceForSigning} from '../signing-dates.mjs';
test('our T1 uses the signature, not creation, and customer rather than consignee',()=>{
 const first={TitleIndex:0,Author:{IsCurrentBox:true},AuthorSigning:{IsFinished:true,Title:{
   Attachment:{Entity:{CreationTimestamp:{Ticks:ticks('2026-12-01T10:00Z')}}},
   Signature:{IsValid:true,Cms:{CreationTimestamp:{Ticks:ticks('2026-12-03T22:00Z')}}}
 }}};
 const flow={DocumentInfo:{FullVersion:{Function:'reception'}},Docflow:{Titles:[first]}};
 const run=()=>signingDates([{documentUrl:'one',deliveryDate:'01.12.2026',consignee:'Receiver',signingClient:{name:'Customer'},signing:evidenceForSigning(flow)}],new Date('2026-12-05'))[0];
 assert.equal(run().ourTitle.days,3);
 assert.equal(run().ourTitle.name,'Customer');
 assert.equal(run().s1,'Вовремя');
 first.Author.IsCurrentBox=false;
 assert.equal(run().ourTitle,null);
});
test('all four titles must belong to one card; ignore incomplete duplicate',()=>{
 const origin={logisticsId:'trip',documentUrl:'one',messageId:'a',deliveryDate:'01.12.2026',signedMask:signedTitles('reception','',true,true),signing:{firstSigned:true,second:true,first:ticks('2026-12-01T10:00Z')}};
 const delivery={...origin,documentUrl:'two',signedMask:signedTitles('delivery','',true,true),signing:null};
 const now=new Date('2026-12-05');
 assert.equal(completedSigningDates([origin,delivery],now).length,0);
 const rows=completedSigningDates([origin,delivery,{...origin,documentUrl:'two',messageId:'b'}],now);
 assert.equal(rows.length,1);
 assert.equal(rows[0].s1,'Вовремя');
 assert.equal(signedTitles('fwd','ON_TRNACLPVYN_2B',true),8);
});
const ticks=s=>String(BigInt(Date.parse(s)+62135596800000)*10000n);
const row=signing=>signingDates([{logisticsId:'one',deliveryDate:'01.12.2026',signing}],new Date('2026-12-03'))[0];
test('early T1 and T2 on Moscow delivery day are timely',()=>{
 const r=row({first:ticks('2026-11-29T22:00Z'),second:true,signature:ticks('2026-12-01T20:59Z')});
 assert.deepEqual([r.s1,r.s2],['Вовремя','Вовремя']);
});
test('late T2 after confirmed receipt',()=>{
 const r=row({first:ticks('2026-12-01T10:00Z'),received:ticks('2026-12-01T11:00Z'),second:true,signature:ticks('2026-12-01T21:00Z')});
 assert.equal(r.reason,'Перевозчик');
});
test('missing signature timestamp is not overdue',()=>{
 assert.equal(row({firstSigned:true,second:true}).s2,'Нет данных');
 assert.equal(row({firstSigned:true,second:false}).s2,'Нет данных');
 assert.equal(row({firstSigned:true,second:false,received:ticks('2026-12-03T10:00Z')}).s2,'Ожидается');
 assert.equal(row({firstSigned:true,second:false,received:ticks('2026-12-02T10:00Z')}).s2,'Просрочен');
});
test('late T1 does not penalize same-day carrier signature',()=>{
 const r=row({first:ticks('2026-12-02T10:11Z'),received:ticks('2026-12-02T10:12Z'),second:true,signature:ticks('2026-12-02T17:55Z')});
 assert.deepEqual([r.s1,r.s2,r.g2,r.reason],['Опоздание','Вовремя',0,'Создание Т1']);
});
test('a signed copy proves timeliness but late forwarding does not prove delay',()=>{
 const base={logisticsId:'copy',deliveryDate:'01.12.2026'};
 const a={...base,signedMask:1,forwardDates:{ДатИнфГО:'01.12.2026',ВрИнфГО:'10:00:00'}};
 const b={...base,signedMask:2,forwardDates:{ДатФайлИнфГО:'01.12.2026',ВрФайлИнфГО:'10:00:00',stamp:'2026-12-01 15:00:00'}};
 const result=()=>signingDates([a,b],new Date('2026-12-03'))[0];
 assert.equal(result().s2,'Вовремя');
 assert.equal(result().t2,'');
 b.forwardDates.stamp='2026-12-02 12:00:00';
 assert.equal(result().s2,'Нет данных');
 b.forwardDates.ВрФайлИнфГО='11:00:00';
 assert.equal(result().s1,'Нет данных');
});
