import {Fragment,useState} from "react";
import css from "./timings.module.css";

type Card={id:string,number:string,url:string,created:string,sent:string,inbox:string,signed:boolean[],reason:string};
export type TripTiming={id:string,client:string,consignee:string,carrier:string,container:string,date:string,
  original?:Card,active?:Card,chain:Card[],gap:number|null,sendGap:number|null,total:number|null,
  repair:number|null,pending:number|null,replacement:boolean,review:string};
const status=(c?:Card)=>c?.signed.map((v,i)=>"Т"+(i+2)+(v?" ✓":" —")).join(" · ")||"";
const timingStatus=(r:TripTiming)=>r.gap==null?"Нет данных":r.gap>0?"Отклонение":"Вовремя";
const days=(n:number|null)=>n===null?"—":n>0?"+"+n:n;
const unique=(values:string[])=>Array.from(new Set(values.filter(Boolean))).sort((a,b)=>a.localeCompare(b,"ru"));
const filters=["Месяц доставки","Грузополучатель","Перевозчик","Ожидается титул"];
const checks=["Создано позже доставки","Есть замена","Требуется сверка"];
const fields=(r:TripTiming)=>[r.date.slice(0,7)||"Без даты",r.consignee||"Не указан",r.carrier,r.pending?"Т"+r.pending:r.active?"Подписаны":"Не определён"];

export default function Timings({rows,updated}:{rows:TripTiming[],updated:string}){
  const options=filters.map((_,i)=>unique(rows.map(r=>fields(r)[i])));
  const [selection,set]=useState(["",options[1].find(x=>/^(ООО\s*)?["«]?ПЕТРО["»]?$/i.test(x))||"","",""]);
  const [flags,toggle]=useState([false,false,false]);
  const [open,expand]=useState("");
  const [limit,more]=useState(50);
  const [error,fail]=useState("");
  const list=rows.filter(r=>selection.every((s,i)=>!s||fields(r)[i]===s)&&
    (!flags[0]||(r.gap??0)>0)&&(!flags[1]||r.replacement)&&(!flags[2]||r.review));
  const count=(fn:(r:TripTiming)=>unknown)=>list.filter(fn).length;
  const known=count(r=>r.gap!==null),late=count(r=>(r.gap??0)>0);
  const metrics:[string,number][]=[["Рейсы TMS",list.length],["Обе даты",known],["Создано позже",late],
    ["В срок или раньше",known-late],["Подписана замена",count(r=>r.replacement&&r.active?.signed.every(Boolean))],["Нет оценки",list.length-known]];
  const pending=[2,3,4].map(n=>["Ожидают Т"+n,count(r=>r.pending===n)]);
  const share=known?Math.round(late/known*1000)/10+"% · "+late+" из "+known:"Нет сопоставимых дат";
  const time=updated?new Date(updated).toLocaleString("ru-RU",{timeZone:"Europe/Moscow"}):"—";
  async function download(){
    fail("");
    try{
      const X=await import("xlsx"),book=X.utils.book_new();
      const sheet=(name:string,data:unknown[][])=>{
        const ws=X.utils.aoa_to_sheet(data);
        ws["!cols"]=data[0].map(()=>({wch:30}));
        for(const k of Object.keys(ws))if(/^https:\/\//.test(ws[k]?.v))ws[k].l={Target:ws[k].v};
        X.utils.book_append_sheet(book,ws,name);
      };
      sheet("Итоги",[["Обновлено (МСК)",time],...filters.map((f,i)=>[f,selection[i]||"Все"]),...checks.map((c,i)=>[c,flags[i]?"Да":"Без ограничения"]),...metrics,["Доля опозданий",share],...pending]);
      sheet("Перевозки",[["ID","Клиент","Грузополучатель","Контейнер","Перевозчик","Факт","Исходная","Ссылка","Т1 исходной","Действующая","Ссылка действующей","Т1 действующей","Отправка","В ящике","До создания","До отправки от Т1","Всего дней","Исправление, дней","Подписи","Срок создания Т1","Сверка"],
        ...list.map(r=>[r.id,r.client,r.consignee,r.container,r.carrier,r.date,r.original?.number,r.original?.url,r.original?.created,r.active?.number,r.active?.url,r.active?.created,r.active?.sent,r.active?.inbox,r.gap,r.sendGap,r.total,r.repair,status(r.active),timingStatus(r),r.review])]);
      sheet("Замены и сверка",[["ID","Сверка","ЭТрН","Ссылка","Создание","Подписи","Отправка","В ящике","Событие"],...list.filter(r=>r.review||r.replacement).flatMap(r=>(r.chain.length?r.chain:[undefined]).map(c=>[r.id,r.review,c?.number,c?.url,c?.created,status(c),c?.sent,c?.inbox,c?.reason]))]);
      X.writeFile(book,"etrn-timings.xlsx");
    }catch{fail("Не удалось сформировать Excel");}
  }
  return <section className={css.report}>
    <div className={css.bar}><h2>Сроки ЭТрН</h2><span>Обновлено {time} МСК</span><button onClick={download}>Скачать Excel ↓</button></div>
    {error&&<p role="alert">{error}</p>}
    <div className={css.filters}>{filters.map((f,i)=><label key={f}>{f}<select value={selection[i]} onChange={e=>set(selection.map((v,j)=>i===j?e.target.value:v))}><option value="">Все</option>{options[i].map(v=><option key={v}>{v}</option>)}</select></label>)}</div>
    <div className={css.bar}>{checks.map((c,i)=><label key={c}><input type="checkbox" checked={flags[i]} onChange={()=>toggle(flags.map((v,j)=>i===j?!v:v))}/> {c}</label>)}
    <button onClick={()=>{set(["","","",""]);toggle([false,false,false])}}>Сбросить</button></div>
    <div className={css.metrics}>{metrics.map(([label,value])=><div key={label}>{label}<strong>{value}</strong></div>)}</div>
    <div className={css.bar}><b>Опоздания: {share}</b>{pending.map(([label,n])=><span key={label}>{label}: {n}</span>)}</div>
    <div className={css.scroll}><table><thead><tr>{["Рейс · клиент · перевозчик","Факт доставки","Исходная / действующая","Создание Т1","Отправлено / в ящике","Дни: до Т1 / от Т1 / всего","Подписи","Срок создания Т1"].map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{list.slice(0,limit).map(r=><Fragment key={r.id}><tr onClick={()=>expand(open===r.id?"":r.id)}>
      <td><button aria-expanded={open===r.id}>{open===r.id?"−":"+"} {r.container} · № {r.id}</button><br/>{r.client}<br/>{r.carrier}</td>
      <td>{r.date||"—"}</td><td>{r.original?.number||"—"}{r.replacement&&<><br/>{r.active?.number}</>}</td>
      <td>{r.original?.created||"—"}{r.replacement&&<><br/>{r.active?.created||"—"}</>}</td>
      <td>{r.active?.sent||"—"}<br/>{r.active?.inbox||"—"}</td>
      <td><b>{days(r.gap)}</b> / {days(r.sendGap)} / {days(r.total)}</td><td>{status(r.active)||"—"}</td>
      <td><strong style={{color:r.gap==null?"inherit":r.gap>0?"#a34820":"#287855"}}>{timingStatus(r)}</strong></td></tr>
      {open===r.id&&<tr><td colSpan={8}>Грузополучатель: {r.consignee||"—"} · Исправление, дней: {days(r.repair)}
      {r.review&&<p>Сверка: {r.review}</p>}
      {r.chain.map(c=><p key={c.id}>{!r.active?"Кандидат":c.id===r.active.id?"Действующая":"Предыдущая"} · <a href={c.url} target="_blank" rel="noreferrer">{c.number} ↗</a> · Т1 {c.created||"—"} · {status(c)} · Отправлено {c.sent||"—"} · В ящике {c.inbox||"—"} {c.reason}</p>)}</td></tr>}
    </Fragment>)}</tbody></table></div>
    {!list.length&&<p>Нет рейсов по выбранным условиям</p>}
    {limit<list.length&&<button onClick={()=>more(limit+50)}>Показать ещё · {limit} из {list.length}</button>}
  </section>;
}
