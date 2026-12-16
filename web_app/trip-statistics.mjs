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

const actualDeliveryValue=row=>row["Фактическая дата доставки на склад"]||row["Фактическая дата прибытия"]||row["Фактическая дата доставки"]||row["Actual delivery date"]||"";
// Backlog counts container coverage independently of strict timing attribution.
export function backlogTrips(rows,documents){
  const index=new Map();
  for(const doc of documents)for(const unit of doc.containers||[])index.set(unit.toUpperCase(),doc);
  return rows.flatMap((row,indexInSource)=>{
    if(isExpeditionOnlyTrip(row))return [];
    const raw=actualDeliveryValue(row),date=new Date(raw);
    if(!raw||!Number.isFinite(date.getTime()))return [];
    const month=date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0");
    if(month<"2026-09")return [];
    const units=String(row["Номера грузовых единиц"]||row["Номер контейнера"]||"").toUpperCase();
    if(isInternationalTruckUnit(units))return [];
    const containers=[...new Set(units.match(/[A-Z]{4}\d{7}/g)||[])];
    const doc=containers.map(unit=>index.get(unit)).find(Boolean);
    const client=clean(row["Клиент"]);
    return [{id:String(row["Номер записи"]||indexInSource),month,client,
      carrier:clean(row["Исполнитель"]||row["Партнер"]||row["Перевозчик"])||"Не указано",
      consignee:clean(row["Грузополучатель"]||client)||"Не указано",
      container:containers.join(", ")||units||"—",actualDeliveryDate:moscow.format(date).split("-").reverse().join("."),
      etrnNumber:doc?.number||null,title2Signed:doc?.carrierTitle2Signed===true,documentUrl:doc?.documentUrl||null}];
  });
}
