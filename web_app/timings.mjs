const party=s=>String(s||"").toUpperCase().replace(/^(?:ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ|ООО|АО|ПАО)\s+/,"").replace(/[^\p{L}\d]/gu,"");
const stamp=t=>{
  if(!t?.Ticks)return "";
  const ms=Math.floor((Number(t.Ticks)-621355968000000000)/10000);
  return ms>0?new Date(ms+10800000).toISOString().slice(0,19).replace("T"," "):"";
};
const diff=(a,b)=>a&&b?(Date.parse(a.slice(0,10))-Date.parse(b.slice(0,10)))/86400000:null;
const key=id=>id.MessageId+":"+id.EntityId;
export function timingEvidence(document,flow,xml,boxes){
  const title=flow?.Docflow?.Titles?.find(t=>t.TitleIndex===0);
  const fn=flow?.DocumentInfo?.FullVersion?.Function||document.Function;
  const created=fn==="reception"&&/ON_TRNACLGROT_/.test(xml)?stamp(title?.AuthorSigning?.Title?.Attachment?.Entity?.CreationTimestamp):"";
  const events=[];
  // Reception is directed to the carrier. Only the delivery leg goes to the consignee.
  if(fn==="delivery")for(const p of title?.ParticipantDocflows||[]){
    const d=p.TitleDelivery?.Delivery;
    if(p.Participant?.Type!=="Recipient"||!d)continue;
    const recipient=boxes.get(p.Participant.BoxId?.toLowerCase());
    if(recipient)events.push({recipient,sent:stamp(d.SentAt),inbox:stamp(d.DeliveredAt),status:d.Status});
  }
  return {key:key(document),fn,created,events,amendment:!!flow?.Docflow?.AmendmentRequests?.length,
    parents:fn==="reception"?(flow?.DocumentInfo?.DocumentLinks?.InitialIds||[]).map(key):[]};
}
export function buildTimings(trips,items){
  const cards=new Map(),ids=new Map();
  for(const i of items){
    const e=i.evidence,id=i.logisticsId||e.key;
    ids.set(e.key,id);
    if(!cards.has(id))cards.set(id,{id,number:i.number,url:i.documentUrl,containers:new Set(),dates:new Set(),names:new Set(),parents:new Set(),events:[],signed:[false,false,false],created:"",reason:""});
    const c=cards.get(id);
    if(e.created&&(!c.created||e.created<c.created)){c.created=e.created;c.number=i.number;c.url=i.documentUrl;}
    c.started ||= !!i.title1or2Signed;
    i.containers.forEach(v=>c.containers.add(v));
    if(i.deliveryDate)c.dates.add(i.deliveryDate);
    if(i.consignee&&i.consignee!=="Не указано")c.names.add(party(i.consignee));
    e.parents.forEach(v=>c.parents.add(v));
    c.events.push(...e.events);
    if(e.amendment)c.reason="Запрос исправления";
    [i.carrierTitle2Signed,i.consigneeTitle3Signed,i.carrierTitle4Signed].forEach((v,j)=>{if(v)c.signed[j]=true});
  }
  const byContainer=new Map(),linked=new Map();
  for(const c of cards.values()){
    for(const v of c.containers){
      if(!byContainer.has(v))byContainer.set(v,[]);
      byContainer.get(v).push(c);
    }
    c.parents=[...new Set([...c.parents].map(k=>ids.get(k)).filter(v=>v&&v!==c.id))];
    for(const p of c.parents)for(const [a,b] of [[p,c.id],[c.id,p]]){
      if(!linked.has(a))linked.set(a,new Set());
      linked.get(a).add(b);
    }
  }
  const counts=new Map(),rows=[];
  for(const t of new Map(trips.filter(t=>t.id).map(t=>[t.id,t])).values()){
    const name=party(t.consignee);
    const candidates=new Set(t.cardId&&cards.has(t.cardId)?[cards.get(t.cardId)]:[]);
    if(!candidates.size&&name&&name!=="НЕУКАЗАНО"&&t.actualDeliveryDate)for(const v of t.container.split(", "))for(const c of byContainer.get(v)||[]){
      if(c.dates.has(t.actualDeliveryDate)&&c.names.has(name))candidates.add(c);
    }
    for(const c of candidates)for(const id of linked.get(c.id)||[])candidates.add(cards.get(id));
    for(const c of candidates)counts.set(c.id,(counts.get(c.id)||0)+1);
    rows.push({t,candidates:[...candidates]});
  }
  return rows.map(({t,candidates})=>{
    const date=t.actualDeliveryDate.split(".").reverse().join("-");
    const chain=candidates.map(c=>{
      const events=c.events.filter(x=>party(x.recipient)===party(t.consignee)).sort((a,b)=>a.sent.localeCompare(b.sent));
      const event=events.find(x=>x.sent);
      return {id:c.id,started:c.started,parents:c.parents,number:c.number,url:c.url,created:c.created,signed:c.signed,sent:event?.sent||"",inbox:event?.inbox||"",reason:events.some(x=>/Failed|Error/.test(x.status))?"Ошибка доставки":c.reason};
    });
    const ordered=[];
    let next=chain.filter(c=>!c.parents.length);
    while(next.length===1&&!ordered.includes(next[0])){
      const current=next[0];ordered.push(current);
      next=chain.filter(c=>c.parents.length===1&&c.parents[0]===current.id);
    }
    const ambiguous=ordered.length!==chain.length||chain.some(c=>counts.get(c.id)>1)||candidates.some(c=>c.names.size>1||c.dates.size>1);
    const active=ambiguous?null:ordered.at(-1),original=ambiguous?null:ordered[0];
    const missing=[];
    let sameRecipient=false;
    if(!date)missing.push("Нет факта доставки");
    if(ambiguous)missing.push("Неоднозначное сопоставление");
    else if(!active){
      const related=t.container.split(", ").flatMap(v=>byContainer.get(v)||[]);
      const name=party(t.consignee);
      sameRecipient=!!name&&name!=="НЕУКАЗАНО"&&related.every(c=>c.names.size===1&&c.names.has(name))&&related.length>0;
      missing.push(!related.length?"Нет ЭТрН по контейнеру":!sameRecipient?"Не совпадает или не указан грузополучатель":"Не совпадает или не указана дата доставки");
    }
    else {
      if(!active.created)missing.push("Нет времени создания Т1");
      if(!active.sent)missing.push("Нет подтверждённой отправки получателю");
      if(!original.created&&original!==active)missing.push("Нет времени исходного Т1");
    }
    const pending=active?.signed.findIndex(v=>!v);
    return {id:t.id,client:t.client,carrier:t.carrier,consignee:t.consignee,container:t.container,date,
      sameRecipient,chain:ambiguous?chain:ordered,original,active,review:missing.join("; "),pending:pending>=0?pending+2:null,
      replacement:chain.some(c=>c.parents.length),gap:diff(active?.created,date),sendGap:diff(active?.sent,active?.created),
      total:diff(active?.sent,date),repair:ordered.length>1&&!ambiguous?diff(active.created,original.created):null};
  });
}
