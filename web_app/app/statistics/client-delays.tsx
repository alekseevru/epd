import {useState} from "react";
import css from "./timings.module.css";

type Title={name:string;inn:string;signedAt:string;days:number|null};
export type ClientRow={date:string;number:string;id:string;url:string;ourTitle?:Title|null};
type Item=ClientRow & {ourTitle:Title};
const labels=["Заказчик","ЭТрН","Вовремя","Поздно","% поздно","1–2 дн.","3–4 дн.","5–9 дн.","10+ дн."];
function stats(name:string,items:Item[]){
 const days=items.map(x=>x.ourTitle.days).filter((d):d is number=>d!==null);
 const late=days.filter(d=>d>0);
 const bins=[1,3,5,10,Infinity];
 return {name,items,late:late.length,values:[name,items.length,days.length-late.length,late.length,
   days.length?(late.length/days.length).toLocaleString("ru-RU",{style:"percent",maximumFractionDigits:1}):"—",
   ...bins.slice(1).map((end,i)=>late.filter(d=>d>=bins[i]&&d<end).length)]};
}
export default function ClientDelays({rows}:{rows:ClientRow[]}){
 const [query,search]=useState(""),[sort,order]=useState(3);
 const data=rows.filter((r):r is Item=>!!r.ourTitle&&!!(r.ourTitle.inn||r.ourTitle.name.trim())&&!/^(заказчик )?не указан[о]?$/iu.test(r.ourTitle.name.trim())).sort((a,b)=>(b.ourTitle.days??-1)-(a.ourTitle.days??-1));
 const clients=new Map<string,Item[]>();
 for(const r of data){
   const key=r.ourTitle.inn||r.ourTitle.name.trim().toUpperCase()||"unknown";
   if(!clients.has(key))clients.set(key,[]);
   clients.get(key)!.push(r);
 }
 const groups=[...clients].map(([key,items])=>({key,...stats(items.find(x=>x.ourTitle.name)?.ourTitle.name||items[0].ourTitle.inn||"Заказчик не указан",items)}))
   .sort((a,b)=>b.late-a.late||a.name.localeCompare(b.name,"ru"));
 const visible=groups.filter(g=>(g.name+" "+g.key).toLowerCase().includes(query.toLowerCase().trim()))
   .sort((a,b)=>sort===0?a.name.localeCompare(b.name,"ru"):Number(b.values[sort])-Number(a.values[sort]));
 const total=stats("Итого",visible.flatMap(g=>g.items));
 return <section className={css.period}>
 <div className={css.bar}><h3>Подпись Т1 · заказчики</h3>
 <input type="search" aria-label="Поиск заказчика" placeholder="Заказчик или ИНН" value={query} onChange={e=>search(e.target.value)}/>
 <select aria-label="Сортировка заказчиков" value={sort} onChange={e=>order(+e.target.value)}>{labels.map((v,i)=>i===4?null:<option key={v} value={i}>{v}</option>)}</select></div>
 {!data.length?<p>{rows.some(r=>"ourTitle" in r)?"Нет наших Т1 за период":"Обновите данные для загрузки подписей"}</p>:
 <div className={css.scroll}><table aria-label="Подпись Т1 по заказчикам">
 <thead><tr>{labels.map(s=><th scope="col" key={s}>{s}</th>)}</tr></thead>
 <tbody>{visible.map(g=><tr key={g.key}>{g.values.map((v,i)=><td key={i}>{i===3&&g.late?<b>{v}</b>:v}</td>)}</tr>)}</tbody>
 <tfoot><tr>{total.values.map((v,i)=><td key={i}><strong>{v}</strong></td>)}</tr></tfoot>
 </table></div>}
 </section>
}
