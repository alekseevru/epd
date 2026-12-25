import {useState,useEffect,useMemo} from "react";
import css from "./timings.module.css";
import {SigningPeriod,isTaglex} from "./signing-period";
import ClientDelays,{type ClientRow} from "./client-delays";
type Row=ClientRow & {container:string;carrier:string;consignee:string;t1:string;t2:string;upper?:string;s1:string;s2:string;received:string;reason:string;g1?:number|null;g2?:number|null};
const overview=["Этап","Вовремя","Поздно","% вовремя","% поздно"];
function totals(rows:Row[]){
 return (["s1","s2"] as const).map((key,i)=>{
   const {yes,no,percent}=measure(rows,key);
   return [i?"Т2 · Подпись перевозчика":"Т1 · Создание",yes,no,percent,pct(no,yes+no)];
 });
}
const late=(s:string)=>s==="Опоздание"||s==="Просрочен";
const ok=(s:string)=>s==="Вовремя";
const pct=(n:number,d:number)=>d?(n/d).toLocaleString("ru-RU",{style:"percent",maximumFractionDigits:1}):"—";
function measure(data:Row[],key:"s1"|"s2"|"both"){
  const yes=data.filter(r=>key==="both"?ok(r.s1)&&ok(r.s2):ok(r[key])).length;
  const no=data.filter(r=>key==="both"?late(r.s1)||late(r.s2):late(r[key])).length;
  return {yes,no,percent:pct(yes,yes+no)};
}
function Summary({data,trips,months,available,stamp}:{data:Row[];trips:Trip[];months:string[];available:Set<string>;stamp:string}){
  const series=months.map(month=>({
    month,
    trips:available.has(month)?trips.filter(t=>t.month===month).length:null,
    docs:data.filter(r=>r.date.startsWith(month)).length
  }));
  const max=Math.max(1,...series.map(v=>Math.max(v.trips??0,v.docs)));
  return <div className={css.metrics}>
    {(["trips","docs"] as const).map(key=><div key={key}>
      {key==="trips"?"Рейсы TMS":"ЭТрН по дате доставки"}
      <strong>{key==="docs"?data.length:series.some(v=>v.trips!==null)?trips.length:"—"}</strong>
      <span className={css.bars}>{series.map(v=>{
        const n=v[key],label=new Date(v.month+"-01T00:00:00Z").toLocaleString("ru-RU",{month:"short",timeZone:"UTC"});
        return <span key={v.month} title={v.month+": "+(n??"нет данных")}>
          <span>{n??"—"}</span><i style={{height:((n??0)/max*44)+"px"}}/>{label}
        </span>
      })}</span>
      {key==="trips"&&<small>{stamp?"Срез "+stamp:"Нет среза"}</small>}
    </div>)}
    {(["s1","s2","both"] as const).map((key,i)=>{
      const m=measure(data,key);
      const total=m.yes+m.no,share=total?100*m.yes/total:0;
      return <div key={key}>{["Т1 вовремя","Т2 вовремя","Оба вовремя"][i]}
        <span className={css.ring} style={{background:total?"conic-gradient(#295d72 "+share+"%, #df702e 0)":"#dce4e6"}}>
          <span>{m.percent}</span>
        </span>
        <small className={css.legend}><span>Вовремя {m.yes}</span><span>Поздно {m.no}</span></small></div>
    })}</div>
}
type Trip={id:string;month:string;carrier:string;client:string;consignee:string;documentUrl:string;container:string;actualDeliveryDate:string;etrnNumber:string};
const headers=["Грузополучатель","ЭТрН","Т1 вовремя","Т1 поздно","Т1 %","Т2 вовремя","Т2 поздно","Т2 %"];
export default function SigningReport({nameOf,carrierOf}:{nameOf:(s:string)=>string;carrierOf:(s:string)=>string}){
 const [trips,setTrips]=useState<Trip[]>([]),[tmsDate,setTmsDate]=useState(""),[search,find]=useState(""),[sort,order]=useState(1);
 const [rows,setRows]=useState<Row[]>([]),[updated,stamp]=useState(""),[busy,setBusy]=useState(true),[error,fail]=useState("");
 const [refresh,request]=useState(0),[month,period]=useState(""),[party,select]=useState(""),[carrier,choose]=useState("");
 useEffect(()=>{
   let active=true,timer:ReturnType<typeof setTimeout>;
   async function load(force=false){
     try{
       const res=await fetch("/api/kontur/signing-dates"+(force?"?refresh=1":""),{cache:"no-store"});
       if(!res.headers.get("content-type")?.includes("json"))throw Error("Сервер вернул HTTP "+res.status);
       const result=await res.json();if(!active)return;
       if(result.rows&&result.updated!==updated){
         setTrips((result.tmsTrips||[]).map((t:Trip)=>({...t,consignee:nameOf(t.consignee).trim().toUpperCase(),carrier:carrierOf(t.carrier)})).filter((t:Trip)=>!isTaglex(t.consignee)));
         setTmsDate(result.tmsUpdated?.slice(0,10)||"");
         setRows(result.rows.map((r:Row)=>({...r,consignee:nameOf(r.consignee).trim().toLocaleUpperCase("ru-RU"),carrier:carrierOf(r.carrier)})).filter((r:Row)=>!isTaglex(r.consignee)));
         stamp(result.updated);
       }
       fail(result.error||"");setBusy(!!result.refreshing);
       if(result.refreshing)timer=setTimeout(()=>void load(),15000);
     }catch{if(active){fail("Не удалось обновить данные. Повторите запрос.");setBusy(false)}}
   }
   setBusy(true);void load(refresh>0);
   return ()=>{active=false;clearTimeout(timer)};
 },[refresh]);
 const list=useMemo(()=>rows.filter(r=>r.date.startsWith(month)&&(!party||party===r.consignee)&&(!carrier||carrier===r.carrier)),[rows,month,party,carrier]);
 const groups=useMemo(()=>{
   const map=new Map<string,Row[]>();
   for(const r of list){if(!map.has(r.consignee))map.set(r.consignee,[]);map.get(r.consignee)!.push(r)}
   return [...map].sort((a,b)=>b[1].length-a[1].length).map(([name,data])=>({name,data,values:[name,data.length,...(["s1","s2"] as const).flatMap(k=>{const m=measure(data,k);return [m.yes,m.no,m.percent]})]}));
 },[list]);
 const periods=[...new Set(rows.map(r=>r.date.slice(0,7)))].sort();
 const available=new Set(trips.map(t=>t.month));
 const eligible=trips.filter(t=>periods.includes(t.month)&&(!month||t.month===month)&&(!party||party===t.consignee)&&(!carrier||carrier===t.carrier));
 const hasTrips=month?available.has(month):eligible.length>0;
 const tripCount=hasTrips?eligible.length:"—";
 const countByParty=new Map<string,number>();
 for(const t of eligible)countByParty.set(t.consignee,(countByParty.get(t.consignee)||0)+1);
 const filtered=groups.filter(g=>g.name.includes(search.trim().toUpperCase()))
   .sort((a,b)=>sort===0?a.name.localeCompare(b.name,"ru"):Number(b.values[sort])-Number(a.values[sort]));
 async function download(){
   try{
    const X=await import("xlsx"),book=X.utils.book_new();
    const summary=X.utils.aoa_to_sheet([overview,...totals(list),[],["Месяц доставки",month||"Все"],["Грузополучатель",party||"Все"],["Перевозчик",carrier||"Все"],["ЭТрН",list.length],["Рейсы TMS",tripCount],["Срез TMS",tmsDate]]);
    summary["!cols"]=[32,45,16,16,16].map(wch=>({wch}));
    X.utils.book_append_sheet(book,summary,"Итоги");
    const sheet=X.utils.aoa_to_sheet([headers,...groups.map(g=>g.values)]);
    sheet["!cols"]=headers.map((_,i)=>({wch:i?18:50}));
    X.utils.book_append_sheet(book,sheet,"Грузополучатели");
    const days=(n?:number|null)=>n==null?null:Math.max(0,n);
    const detail=X.utils.aoa_to_sheet([["Грузополучатель","Перевозчик","ЭТрН","Контейнер","Дата доставки","Т1 создан (МСК)","Т1 · создание","Получен Т1 (МСК)","Т2 подписан (МСК)","Т2","Где задержка","Ссылка","Заказчик","ИНН заказчика","Т1 создан позже, дней","Наша подпись Т1 (МСК)","Наша подпись позже, дней","Т2 позже, дней","Срок Т2"],
     ...list.map(r=>[r.consignee,r.carrier,r.number,r.container,r.date,r.t1,r.s1,r.received,r.upper?'Не позднее '+r.upper:r.t2,r.s2,r.reason,r.url,
       r.ourTitle?.name,r.ourTitle?.inn,days(r.g1),r.ourTitle?.signedAt,r.ourTitle?.days,days(r.g2),r.received?(r.received.slice(0,10)>r.date?r.received.slice(0,10):r.date):null])]);
    detail["!cols"]=[42,38,38,24,18,22,18,22,34,18,42,45,50,18,25,26,29,18,16].map(wch=>({wch}));
    const combined=X.utils.sheet_to_json<(string|number|null)[]>(detail,{header:1,defval:null});
    combined[0].push("ТТН/CMR TMS","Дата доставки TMS","Клиент TMS","Связь с TMS","Дней: группа нашей подписи");
    const key=(url:string)=>url?.split("?")[0].replace(/\/$/,"").toLowerCase();
    const byUrl=new Map<string,Trip[]>();
    for(const t of eligible)if(t.documentUrl){
      const k=key(t.documentUrl);
      if(!byUrl.has(k))byUrl.set(k,[]);
      byUrl.get(k)!.push(t);
    }
    const used=new Set<Trip>();
    list.forEach((r,i)=>{
      const matches=byUrl.get(key(r.url))||[];
      matches.forEach(t=>used.add(t));
      const d=r.ourTitle?.days;
      combined[i+1].push(matches.map(t=>t.id).join(", "),matches.map(t=>t.actualDeliveryDate).join(", "),matches.map(t=>t.client).join(", "),
        matches.length?"По ссылке ЭТрН":"Нет совпадения",d==null?"":!d?"Вовремя":d<3?"1–2":d<5?"3–4":d<10?"5–9":"10+");
    });
    for(const t of eligible)if(!used.has(t)){
      const row=Array(24).fill(null);
      [row[0],row[1],row[2],row[3],row[11],row[19],row[20],row[21],row[22]]=[t.consignee,t.carrier,t.etrnNumber,t.container,t.documentUrl,t.id,t.actualDeliveryDate,t.client,"Только TMS в выборке"];
      combined.push(row);
    }
    const full=X.utils.aoa_to_sheet(combined);
    full["!cols"]=[...detail["!cols"]!,...[23,24,45,28,30].map(wch=>({wch}))];
    full["!autofilter"]={ref:full["!ref"]!};
    combined.slice(1).forEach((row,i)=>{if(row[11])full["L"+(i+2)].l={Target:String(row[11])}});
    X.utils.book_append_sheet(book,full,"Все данные");
    book.SheetNames.unshift(book.SheetNames.pop()!);
    X.writeFile(book,"signing-"+(month||"all")+".xlsx");
   }catch{fail("Ошибка выгрузки Excel")}
 }
 function filter(label:string,value:string,set:(v:string)=>void,items:string[]){
  return <label>{label}<select value={value} onChange={e=>{set(e.target.value)}}><option value="">Все</option>{Array.from(new Set(items)).sort((a,b)=>a.localeCompare(b,"ru")).map(x=><option key={x} value={x}>{x}</option>)}</select></label>
 }
 return <section className={css.report}>
  <div className={css.bar}><h2>Сроки подписания</h2>{updated&&<span>Срез {new Date(updated).toLocaleString("ru-RU",{timeZone:"Europe/Moscow"})} МСК</span>}
  <button onClick={()=>request(r=>r+1)} disabled={busy}>{busy?"Обновление…":"Обновить"}</button><button disabled={!list.length} onClick={download}>Все данные · Excel ↓</button></div>
  {error&&<p role="alert">{error}</p>}
  <div className={css.filters}>{filter("Месяц доставки",month,period,rows.map(r=>r.date.slice(0,7)))}{filter("Грузополучатель",party,select,rows.map(r=>r.consignee))}{filter("Перевозчик",carrier,choose,rows.map(r=>r.carrier))}</div>
  <Summary data={list} trips={eligible} months={month?[month]:periods} available={available} stamp={tmsDate}/>
  <div className={css.overview}><table aria-label="Общие итоги по Т1 и Т2">
   <thead><tr>{overview.map(s=><th key={s} scope="col">{s}</th>)}</tr></thead>
   <tbody>{totals(list).map(([label,...values])=><tr key={label}><th scope="row">{label}</th>{values.map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody>
  </table></div>
  <section className={css.period}>
  <div className={css.bar}><h3>Грузополучатели · {filtered.length}</h3>
  <input type="search" aria-label="Поиск грузополучателя" placeholder="Грузополучатель" value={search} onChange={e=>find(e.target.value)}/>
  <select aria-label="Сортировка грузополучателей" value={sort} onChange={e=>order(+e.target.value)}>{headers.map((v,i)=>i===4||i===7?null:<option key={v} value={i}>{v}</option>)}</select></div>
  <div className={css.scroll}><table aria-label="Грузополучатели"><thead><tr>{[headers[0],"Рейсы TMS",...headers.slice(1)].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
  <tbody>{filtered.map(({name,values})=><tr key={name}><td>{name}</td><td>{countByParty.get(name)??"—"}</td>{values.slice(1).map((v,i)=><td key={i}>{(i===2||i===5)&&v?<b>{v}</b>:v}</td>)}</tr>)}</tbody></table></div>
  </section>
  {updated&&<ClientDelays rows={list}/>}
  {updated&&<SigningPeriod rows={rows} updated={updated} measure={measure} fail={fail}/>}
 </section>
}
export type {Row};
