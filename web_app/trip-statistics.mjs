import {buildTimings} from "./timings.mjs";
import {isExpeditionOnlyTrip,isInternationalTruckUnit} from "./statistics-unit-filter.mjs";

const moscow=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Moscow"});
const clean=value=>String(value??"").trim();

export function deliveredTrips(rows,excluded,resolve=id=>id){
  const trips=new Map();
  for(const row of rows){
    const id=clean(row["Номер записи"]);
    if(!id)continue;
    if(isExpeditionOnlyTrip(row)){excluded.add(id);continue;}
    const raw=row["Фактическая дата доставки на склад"]||row["Фактическая дата прибытия"]||row["Фактическая дата доставки"]||row["Actual delivery date"];
    if(!raw||!Number.isFinite(Date.parse(raw)))continue;
    const date=moscow.format(new Date(raw));
    if(date<"2026-09-01")continue;
    const units=clean(row["Номера грузовых единиц"]||row["Номер контейнера"]).toUpperCase();
    if(isInternationalTruckUnit(units))continue;
    const client=clean(row["Клиент"]);
    trips.set(id,{id,month:date.slice(0,7),actualDeliveryDate:date.split("-").reverse().join("."),
      cardId:resolve(clean(row["kl-id"]).toLowerCase()),client,
      consignee:clean(row["Грузополучатель"])||"Не указано",
      carrier:clean(row["Исполнитель"]||row["Партнер"]||row["Перевозчик"])||"Не указано",
      container:[...new Set(units.match(/[A-Z]{4}\d{7}/g)||[])].join(", ")||units||"—"});
  }
  return [...trips.values()];
}

export function tripStatistics(trips,documents){
  const timings=buildTimings(trips,documents);
  const items=[],tmsTrips=[];
  const byId=new Map(trips.map(t=>[t.id,t]));
  // A unique container can establish coverage, never title status or dates.
  const uses=new Map(),index=new Map();
  for(const trip of byId.values())for(const unit of trip.container.split(", "))
    uses.set(unit,(uses.get(unit)||0)+1);
  for(const doc of documents)for(const unit of doc.containers){
    if(!index.has(unit))index.set(unit,new Map());
    const cards=index.get(unit),id=doc.logisticsId||doc.evidence.key;
    if(!cards.has(id)||doc.evidence.created)cards.set(id,doc);
  }
  const assigned=new Set(timings.flatMap(t=>t.chain.map(c=>c.id)));
  for(const row of timings){
    const trip=byId.get(row.id),card=row.active;
    const units=trip.container.split(", ");
    const candidates=new Map(units.flatMap(u=>[...(index.get(u)||[])]));
    const [candidate]=candidates.values();
    const unique=!card&&!row.chain.length&&candidates.size===1&&units.every(u=>uses.get(u)===1&&index.has(u))
      &&!assigned.has(candidate.logisticsId||candidate.evidence.key)
      &&row.sameRecipient;
    const review=!card&&!unique&&(candidates.size>0||row.chain.length>0);
    tmsTrips.push({...trip,match:card?"exact":unique?"container":review?"review":"missing",
      reviewReason:review?row.review:"",etrnNumber:card?.number||(unique?candidate.number||"Без номера":null),
      title2Signed:!!card?.signed[0],documentUrl:card?.url||(unique?candidate.documentUrl:null)});
    if(!card)continue;
    const [carrierTitle2Signed,consigneeTitle3Signed,carrierTitle4Signed]=card.signed;
    items.push({tripId:trip.id,month:trip.month,carrier:trip.carrier,consignee:trip.consignee,
      containers:trip.container.split(", "),deliveryDate:trip.actualDeliveryDate,
      number:card.number,documentUrl:card.url,title1or2Signed:card.started,
      carrierTitle2Signed,consigneeTitle3Signed,carrierTitle4Signed});
  }
  return {items,tmsTrips,timings};
}
