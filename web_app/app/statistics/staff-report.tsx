import {useEffect,useMemo,useState} from "react";
import page from "./page.module.css";
import styles from "./staff.module.css";

type Signature={name:string;stamp:string;number:string;containers:string;client:string;recipient:string;url:string};
type Snapshot={updated:string;errors:number;rows:Signature[]};
const day=(stamp:string)=>stamp.slice(0,10);
const ru=(stamp:string)=>day(stamp).split("-").reverse().join(".");
const off=(date:string)=>[0,6].includes(new Date(date+"T00:00:00Z").getUTCDay())||
  date==="2026-12-31"||/^(01-0[1-8]|02-23|03-08|05-01|05-09|06-12|11-04)$/.test(date.slice(5));

function summarize(rows:Signature[]){
  const groups=new Map<string,{name:string;date:string;count:number;first:string;last:string;links:Set<string>}>();
  for(const {stamp,name,url} of rows){
    const date=day(stamp),key=date+name,time=stamp.slice(11);
    const g=groups.get(key)??{name,date,count:0,first:time,last:time,links:new Set<string>()};
    g.count++;g.last=time;g.links.add(url);groups.set(key,g);
  }
  return [...groups.values()].reverse();
}

export default function StaffReport(){
  const [data,setData]=useState<Snapshot>(),[busy,setBusy]=useState(true),[error,setError]=useState("");
  const [refresh,setRefresh]=useState(0),[person,setPerson]=useState(""),[onlyOff,setOnlyOff]=useState(false);
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Moscow"}).format(new Date());
  const [from,setFrom]=useState(today.slice(0,7)+"-01"),[to,setTo]=useState(today);
  useEffect(()=>{
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>,since="";
    async function poll(force=false){
      try{
        const response=await fetch("/api/kontur/staff-t1?since="+encodeURIComponent(since)+(force?"&refresh=1":""),{signal:controller.signal,cache:"no-store"});
        if(!response.ok)throw Error();
        const result=await response.json();
        if(result.rows){setData(result);since=result.updated}
        setBusy(result.refreshing);setError(result.error);
        if(result.refreshing)timer=setTimeout(poll,10000);
      }catch{if(!controller.signal.aborted){setBusy(false);setError("Нет ответа сервера. Повторите обновление.")}}
    }
    void poll(refresh>0);
    return ()=>{controller.abort();clearTimeout(timer)};
  },[refresh]);
  const names=useMemo(()=>[...new Set(data?.rows.map(r=>r.name))].sort(),[data]);
  const rows=useMemo(()=>data?.rows.filter(r=>day(r.stamp)>=from&&day(r.stamp)<=to&&(!person||r.name===person)&&(!onlyOff||off(day(r.stamp))))??[],[data,from,to,person,onlyOff]);
  const summary=useMemo(()=>summarize(rows),[rows]);
  const [details,setDetails]=useState(false);
  async function download(){
    const X=await import("xlsx"),book=X.utils.book_new();
    const totals=X.utils.aoa_to_sheet([["Сотрудник","Дата","Подписей Т1","Первая, МСК","Последняя, МСК","Карточек ЭТрН"],
      ...summary.map(g=>[g.name,ru(g.date),g.count,g.first,g.last,g.links.size])]);
    const list=X.utils.aoa_to_sheet([["Сотрудник","Дата","Время МСК","ЭТрН","Контейнеры","Заказчик","Грузополучатель","Контур"],
      ...rows.map(r=>[r.name,ru(r.stamp),r.stamp.slice(11),r.number,r.containers,r.client,r.recipient,r.url])]);
    rows.forEach((r,i)=>{if(r.url)list["H"+(i+2)].l={Target:r.url}});
    for(const sheet of [totals,list]){
      sheet["!cols"]=(sheet===list?[40,16,16,36,24,40,40,38]:[40,16,16,18,20,20]).map(wch=>({wch}));
      sheet["!autofilter"]={ref:sheet["!ref"]!};
      X.utils.book_append_sheet(book,sheet,sheet===list?"Детализация":"Сводка");
    }
    X.writeFile(book,"T1-"+from+"-"+to+".xlsx");
  }
  return <section className={page.weeklyCard}>
    <header><div><h2>Подписание Т1 сотрудниками</h2>
      {data&&<p>Срез {new Date(data.updated).toLocaleString("ru-RU",{timeZone:"Europe/Moscow"})} МСК · документы с сентября 2026</p>}
    </div><button disabled={busy} onClick={()=>{setBusy(true);setRefresh(r=>r+1)}}>{busy?"Обновление…":"Обновить"}</button>
    <button disabled={!rows.length} onClick={download}>Скачать Excel ↓</button></header>
    {error&&<p role="alert" className={page.error}>{error}</p>}
    {!!data?.errors&&<p className={page.error}>Срез неполный. Не удалось проверить подписей: {data.errors}</p>}
    {!data&&busy&&<p>Получаем подписи из Контура. Можно вернуться позже.</p>}
    <div className={styles.filters}>
      <label>С <input type="date" min="2026-09-01" max={to} value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label>По <input type="date" min={from} max={today} value={to} onChange={e=>setTo(e.target.value)}/></label>
      <select aria-label="Сотрудник" value={person} onChange={e=>setPerson(e.target.value)}><option value="">Все сотрудники</option>{names.map(n=><option key={n}>{n}</option>)}</select>
      <label><input type="checkbox" checked={onlyOff} onChange={e=>setOnlyOff(e.target.checked)}/> Только выходные и праздники</label>
    </div>
    {onlyOff&&<p>Субботы, воскресенья, федеральные праздники и 31.12.2026. Прочие переносы не учитываются.</p>}
    {data&&<><div className={page.weeklyOverview}>
      <div>Подписей Т1<strong>{rows.length}</strong><small>Карточек ЭТрН: {new Set(rows.map(r=>r.url)).size}</small></div>
      <div>Сотрудников<strong>{new Set(rows.map(r=>r.name)).size}</strong><small>Дней с подписями: {new Set(rows.map(r=>day(r.stamp))).size}</small></div>
      <div>Подписей в выходные и праздники<strong>{rows.filter(r=>off(day(r.stamp))).length}</strong></div>
    </div>
    {!rows.length?<p>Нет подписей за выбранный период</p>:<>
    <div className={styles.list}><table><thead><tr>{["Сотрудник","Дата","Подписей Т1","Первая, МСК","Последняя, МСК","Карточек ЭТрН"].map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{summary.map(g=><tr key={g.date+g.name}><td>{g.name}</td><td>{ru(g.date)}</td><td>{g.count}</td><td>{g.first}</td><td>{g.last}</td><td>{g.links.size}</td></tr>)}</tbody></table></div>
    <details className={page.weeklyDetails} onToggle={e=>setDetails(e.currentTarget.open)}><summary>Детализация по ЭТрН ({rows.length})</summary>
    {details&&<div className={styles.list}><table><thead><tr>{["Сотрудник","Подпись, МСК","ЭТрН","Контейнеры","Заказчик","Грузополучатель"].map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r,i)=><tr key={i}><td>{r.name}</td><td>{ru(r.stamp)} {r.stamp.slice(11)}</td><td><a href={r.url} target="_blank" rel="noreferrer">{r.number||"Без номера"} ↗</a></td><td>{r.containers}</td><td>{r.client}</td><td>{r.recipient}</td></tr>)}</tbody></table></div>}
    </details></>}</>}
  </section>;
}
