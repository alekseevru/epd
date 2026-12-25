export function moscowStamp(ticks){
  if(!ticks||!Number.isFinite(Number(ticks)))return "";
  const ms=Number(BigInt(String(ticks))/10000n)-62135596800000;
  return ms>0?new Date(ms+10800000).toISOString().slice(0,19).replace("T"," "):"";
}

export function evidenceForSigning(flow){
  if(flow?.DocumentInfo?.FullVersion?.Function!=="reception")return null;
  const titles=flow.Docflow?.Titles||[];
  const [first,second]=[0,1].map(n=>titles.find(t=>t.TitleIndex===n));
  const signature=second?.AuthorSigning?.Title?.Signature;
  const ourSignature=first?.AuthorSigning?.Title?.Signature;
  const recipient=first?.ParticipantDocflows?.find(p=>p.Participant?.Type==="Recipient"&&p.Participant.BoxId&&p.Participant.BoxId===second?.Author?.BoxId);
  return {first:first?.AuthorSigning?.Title?.Attachment?.Entity?.CreationTimestamp?.Ticks,
    ours:first?.Author?.IsCurrentBox===true,
    signedAt:ourSignature?.IsValid===true?moscowStamp(ourSignature.Cms?.CreationTimestamp?.Ticks):"",
    firstSigned:first?.AuthorSigning?.IsFinished,second:second?.AuthorSigning?.IsFinished,
    signature:signature?.IsValid!==false&&signature?.Cms?.CreationTimestamp?.Ticks,
    received:recipient?.TitleDelivery?.Delivery?.DeliveredAt?.Ticks};
}

export function signedTitles(fn,firstFile,firstSigned,second){
  if(fn==="fwd"){
    const index=["ON_TRNACLGROT_","ON_TRNACLPPRIN_","ON_TRNACLGRPO_","ON_TRNACLPVYN_"].findIndex(prefix=>firstFile?.startsWith(prefix));
    return firstSigned===true&&index>=0?1<<index:0;
  }
  if(fn!=="reception"&&fn!=="delivery")return 0;
  return ((firstSigned===true?1:0)|(second===true?2:0))<<(fn==="delivery"?2:0);
}

export function completedSigningDates(items,now){
  const cards=new Map(),groups=new Map();
  for(const item of items){
    const key=item.cardId||item.documentUrl;
    if(!key)continue;
    if(!cards.has(key))cards.set(key,[]);
    cards.get(key).push(item);
  }
  for(const [key,card] of cards){
    if(card.reduce((mask,i)=>mask|i.signedMask,0)!==15)continue;
    const id=card[0].logisticsId||key;
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id).push(...card.map(i=>({...i,logisticsId:id,signing:i.signing?.firstSigned&&i.signing.second?i.signing:null})));
  }
  return signingDates([...groups.values()].flat(),now);
}

export function signingDates(items,now=new Date()){
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Moscow"}).format(now);
  const groups=new Map();
  for(const item of items){
    const id=item.logisticsId||item.documentUrl;
    if(!id)continue;
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id).push(item);
  }
  const output=[];
  for(const [id,group] of groups){
    const origins=group.filter(i=>i.signing);
    const base=origins.find(i=>i.deliveryDate)||group.find(i=>i.deliveryDate);
    if(!base)continue;
    const date=base.deliveryDate.split(".").reverse().join("-");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today)continue;
    const distinct=new Map(origins.map(i=>[i.messageId,i.signing]));
    const ev=distinct.size===1?[...distinct.values()][0]:null;
    const copies=distinct.size?[]:group.filter(i=>i.forwardDates);
    const pairs=new Map();
    for(const {forwardDates:b,signedMask} of copies){
      if(signedMask!==2||!b.ДатФайлИнфГО||!b.ВрФайлИнфГО||!b.stamp)continue;
      const match=copies.some(a=>a.signedMask===1&&a.forwardDates.ДатИнфГО===b.ДатФайлИнфГО&&a.forwardDates.ВрИнфГО===b.ВрФайлИнфГО);
      if(!match)continue;
      const start=b.ДатФайлИнфГО.split(".").reverse().join("-")+" "+b.ВрФайлИнфГО;
      if(!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(start)||start.slice(0,10)>b.stamp.slice(0,10))continue;
      if(!pairs.has(start)||pairs.get(start)>b.stamp)pairs.set(start,b.stamp);
    }
    const [source,upper]=pairs.size===1?[...pairs][0]:["",""];
    const t1=source||moscowStamp(ev?.first),t2=ev?.second===true?moscowStamp(ev.signature):"",received=moscowStamp(ev?.received);
    const client=ev?.ours?origins.find(i=>i.signing===ev)?.signingClient:null;
    const signedAt=ev?.ours?ev.signedAt:"";
    const gap=s=>s?(Date.parse(s.slice(0,10))-Date.parse(date))/86400000:null;
    const deadline=received.slice(0,10)>date?received.slice(0,10):date;
    const timelyCopy=upper&&upper.slice(0,10)<=(source.slice(0,10)>date?source.slice(0,10):date);
    const g1=gap(t1),g2=t2&&(received||t2.slice(0,10)<=date)?(Date.parse(t2.slice(0,10))-Date.parse(deadline))/86400000:null;
    const signed=group.some(i=>i.carrierTitle2Signed||i.consigneeTitle3Signed||i.carrierTitle4Signed);
    const pending=!!received&&!!ev?.firstSigned&&!ev.second&&!signed;
    const status=(days,waiting=false)=>days===null?(waiting?(deadline<today?"Просрочен":"Ожидается"):"Нет данных"):days>0?"Опоздание":"Вовремя";
    const late1=g1>0,late2=g2>0||(pending&&deadline<today);
    let reason="";
    if(source)reason=[late1?"Создание Т1":"",timelyCopy?"":"Т2: неизвестен срок получения Т1 и момент подписи"].filter(Boolean).join("; ");
    else if(!ev)reason=distinct.size||pairs.size?"Несколько исходных Т1":"Не удалось связать Т1 и Т2";
    else if(late2)reason=late1?"Т1 и перевозчик":"Перевозчик";
    else if(late1)reason="Создание Т1";
    else if(!received&&g2===null)reason="Передача Т1 не подтверждена";
    else if(!t1)reason="Нет даты Т1";
    else if(!t2)reason=pending?"Ожидается Т2":"Нет времени подписи Т2";
    const field=k=>[base,...group].find(i=>i[k]&&i[k]!=="Не указано")?.[k]||"Не указано";
    output.push({id,date,number:base.number,url:base.documentUrl,consignee:field("consignee"),carrier:field("carrier"),
      ourTitle:ev?.ours===true?{name:client?.name||"",inn:client?.inn||"",signedAt,days:signedAt?Math.max(0,gap(signedAt)):null}:null,
      container:[...new Set(group.flatMap(i=>i.containers||[]))].join(", "),t1,t2,upper,received,g1,g2,s1:status(g1),s2:timelyCopy?"Вовремя":status(g2,pending),reason});
  }
  return output.sort((a,b)=>b.date.localeCompare(a.date));
}
