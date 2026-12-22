import {Fragment,useState,useEffect,useMemo} from "react";
import css from "./timings.module.css";
import {SigningPeriod,isTaglex} from "./signing-period";
type Row={id:string;date:string;number:string;container:string;carrier:string;consignee:string;url:string;t1:string;t2:string;upper?:string;s1:string;s2:string;received:string;reason:string};
const late=(s:string)=>s==="Опоздание"||s==="Просрочен";
const ok=(s:string)=>s==="Вовремя";
const pct=(n:number,d:number)=>d?(n/d).toLocaleString("ru-RU",{style:"percent",maximumFractionDigits:1}):"—";
const day=(v:string)=>v?v.slice(0,10).split("-").reverse().join(".")+v.slice(10,16):"—";
function measure(data:Row[],key:"s1"|"s2"|"both"){
  const yes=data.filter(r=>key==="both"?ok(r.s1)&&ok(r.s2):ok(r[key])).length;
  const no=data.filter(r=>key==="both"?late(r.s1)||late(r.s2):late(r[key])).length;
  return {yes,no,percent:pct(yes,yes+no)};
}
function Summary({data}:{data:Row[]}){
  return <div className={css.metrics}><div>ЭТрН по дате доставки<strong>{data.length}</strong></div>
    {(["s1","s2","both"] as const).map((key,i)=>{
      const m=measure(data,key);
      return <div key={key}>{["Т1 вовремя","Т2 вовремя","Оба вовремя"][i]}<strong>{m.percent}</strong>
        {m.yes} из {m.yes+m.no}</div>
    })}</div>
}
function Detail({rows,only}:{rows:Row[];only:boolean}){
  const shown=rows.filter(r=>!only||late(r.s1)||late(r.s2));
  if(!shown.length)return <p>Отклонений нет. Снимите фильтр, чтобы увидеть все документы.</p>;
  return <table aria-label="Накладные"><thead><tr>{["ЭТрН / контейнер","Доставка","Перевозчик","Создан Т1","Получен Т1","Подписан Т2","Где задержка"].map(x=><th key={x}>{x}</th>)}</tr></thead>
  <tbody>{shown.map(r=><tr key={r.id}>
  <td><a href={r.url} target="_blank" rel="noreferrer">{r.number} ↗</a><br/>{r.container}</td>
  <td>{day(r.date)}</td><td>{r.carrier}</td>
  <td>{day(r.t1)}<br/>{late(r.s1)?<b>{r.s1}</b>:r.s1}</td>
  <td>{day(r.received)}</td><td>{r.upper?"Не позднее "+day(r.upper):day(r.t2)}<br/>{late(r.s2)?<b>{r.s2}</b>:r.s2}</td><td>{r.reason||"—"}</td></tr>)}</tbody></table>
}
const headers=["Грузополучатель","ЭТрН","Т1 вовремя","Т1 поздно","Т1 %","Т2 вовремя","Т2 поздно","Т2 %"];
export default function SigningReport({nameOf,carrierOf}:{nameOf:(s:string)=>string;carrierOf:(s:string)=>string}){
 const [rows,setRows]=useState<Row[]>([]),[updated,stamp]=useState(""),[busy,setBusy]=useState(true),[error,fail]=useState("");
 const [refresh,request]=useState(0),[month,period]=useState(""),[party,select]=useState(""),[carrier,choose]=useState(""),[only,toggle]=useState(true),[open,expand]=useState("");
 useEffect(()=>{
   let active=true,timer:ReturnType<typeof setTimeout>;
   async function load(force=false){
     try{
       const res=await fetch("/api/kontur/signing-dates"+(force?"?refresh=1":""),{cache:"no-store"});
       if(!res.headers.get("content-type")?.includes("json"))throw Error("Сервер вернул HTTP "+res.status);
       const result=await res.json();if(!active)return;
       if(result.rows&&result.updated!==updated){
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
 async function download(){
   try{
    const X=await import("xlsx"),book=X.utils.book_new();
    const sheet=X.utils.aoa_to_sheet([headers,...groups.map(g=>g.values)]);
    sheet["!cols"]=headers.map((_,i)=>({wch:i?18:50}));
    X.utils.book_append_sheet(book,sheet,"Грузополучатели");
    const detail=X.utils.aoa_to_sheet([["Грузополучатель","Перевозчик","ЭТрН","Контейнер","Дата доставки","Т1 создан","Т1","Получен Т1","Т2 подписан","Т2","Где задержка","Ссылка"],...list.map(r=>[r.consignee,r.carrier,r.number,r.container,r.date,r.t1,r.s1,r.received,r.upper?'Не позднее '+r.upper:r.t2,r.s2,r.reason,r.url])]);
    detail["!cols"]=[42,38,38,24,18,22,18,22,22,18,42,45].map(wch=>({wch}));
    list.forEach((r,i)=>{if(r.url)detail["L"+(i+2)].l={Target:r.url}});
    X.utils.book_append_sheet(book,detail,"ЭТрН");X.writeFile(book,"signing-"+(month||"all")+".xlsx");
   }catch{fail("Ошибка выгрузки Excel")}
 }
 function filter(label:string,value:string,set:(v:string)=>void,items:string[]){
  return <label>{label}<select value={value} onChange={e=>{set(e.target.value);expand("")}}><option value="">Все</option>{Array.from(new Set(items)).sort((a,b)=>a.localeCompare(b,"ru")).map(x=><option key={x} value={x}>{x}</option>)}</select></label>
 }
 return <section className={css.report}>
  <div className={css.bar}><h2>Сроки подписания</h2>{updated&&<span>Срез {new Date(updated).toLocaleString("ru-RU",{timeZone:"Europe/Moscow"})} МСК</span>}
  <button onClick={()=>request(r=>r+1)} disabled={busy}>{busy?"Обновление…":"Обновить"}</button><button disabled={!list.length} onClick={download}>Excel по выборке ↓</button></div>
  {error&&<p role="alert">{error}</p>}
  {updated&&<SigningPeriod rows={rows} updated={updated} measure={measure} fail={fail}/>}
  <div className={css.filters}>{filter("Месяц доставки",month,period,rows.map(r=>r.date.slice(0,7)))}{filter("Грузополучатель",party,select,rows.map(r=>r.consignee))}{filter("Перевозчик",carrier,choose,rows.map(r=>r.carrier))}</div>
  <p>Только ЭТрН с подписями Т1–Т4. Т1 — до конца дня доставки. Т2 — до конца дня доставки или получения Т1 перевозчиком, если он получил его позже. Досрочно — вовремя. Процент рассчитывается по документам с известным сроком и результатом.</p>
  <Summary data={list}/>
  <div className={css.bar}><strong>Грузополучатели: {groups.length}</strong><label><input type="checkbox" checked={only} onChange={e=>toggle(e.target.checked)}/> В деталях только отклонения</label></div>
  {!groups.length?<p role="status">{busy?"Загрузка данных Диадока…":"Нет документов по выбранным условиям"}</p>:<div className={css.scroll}><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
  {groups.map(({name,data,values})=><Fragment key={name}><tr onClick={()=>expand(open===name?"":name)}><td><button aria-expanded={open===name}>{open===name?"−":"+"} {name}</button></td>{values.slice(1).map((v,i)=><td key={i}>{(i===2||i===5)&&v?<b>{v}</b>:v}</td>)}</tr>
  {open===name&&<tr><td colSpan={headers.length}><Detail rows={data} only={only}/></td></tr>}</Fragment>)}
  </tbody></table></div>}
 </section>
}
export type {Row};
