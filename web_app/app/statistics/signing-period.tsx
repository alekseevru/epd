import {useMemo} from "react";
import css from "./timings.module.css";
import type {Row} from "./signing-report";

export function isTaglex(name:string){
  return /^(ТАГЛЕКС|TAGLEX)$/.test(name.toUpperCase().replace(/ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ|ООО|LLC|[^А-ЯA-Z]/gu,""));
}

type Measure=(rows:Row[],key:"s1"|"s2"|"both")=>{yes:number;no:number;percent:string};
function report(rows:Row[],updated:string,measure:Measure){
  const asOf=new Date(updated).toLocaleDateString("sv-SE",{timeZone:"Europe/Moscow"});
  const [year,month]=asOf.split("-").map(Number);
  const months=[-2,-1,0].map(offset=>new Date(Date.UTC(year,month-1+offset)).toISOString().slice(0,7));
  const data=rows.filter(r=>r.date>=months[0]&&r.date<=asOf);
  const summarize=(name:string,items:Row[])=>({name,total:items.length,t1:measure(items,"s1"),t2:measure(items,"s2"),both:measure(items,"both")});
  const trend=months.map(m=>summarize(m,data.filter(r=>r.date.startsWith(m))));
  const groups=new Map<string,Row[]>();
  for(const r of data){
    if(!groups.has(r.consignee))groups.set(r.consignee,[]);
    groups.get(r.consignee)!.push(r);
  }
  const parties=[...groups].map(([name,items])=>summarize(name,items))
    .sort((a,b)=>b.both.no-a.both.no||a.name.localeCompare(b.name,"ru"));
  const top=parties.filter(r=>r.both.no&&r.name!=="НЕ УКАЗАНО").slice(0,5);
  const range=months[0]+" — "+asOf;
  return {trend,parties,top,range,filename:"signing-"+months[0]+"_"+asOf,total:data.length};
}

type Report=ReturnType<typeof report>;
async function pdf(r:Report){
  const {encodeReportPdf}=await import("./backlog-pdf");
  const canvas=document.createElement("canvas");
  canvas.width=1190;canvas.height=1684;
  const c=canvas.getContext("2d")!;
  c.scale(2,2);
  const teal="#295d72",ink="#142832",orange="#ac471c";
  function rect(x:number,y:number,w:number,h:number,color:string){
    c.fillStyle=color;c.fillRect(x,y,w,h);
  }
  function text(s:string,x:number,y:number,size=12,color=ink,width=760){
    c.fillStyle=color;c.font="600 "+size+"px Arial";c.fillText(s,x,y,width);
  }
  rect(0,0,595,842,"white");
  rect(0,0,595,112,"#142832");
  text("TAGLEX",30,34,17,"#ffffff");
  text("Сроки подписания ЭТрН",30,76,23,"white");
  text(r.range,360,76,13,"white");
  rect(30,93,65,4,"#e46d30");
  (["t1","t2","both"] as const).forEach((key,i)=>{
    const y=135+i*135;
    const color=[teal,"#d86428",ink][i];
    text(["Т1 · Создано вовремя","Т2 · Подписано вовремя","Оба титула вовремя"][i],30,y+12,15,color);
    r.trend.forEach((v,j)=>{
      const m=v[key],line=y+38+j*28;
      text(v.name,30,line,11);
      rect(104,line-10,286,11,"#e8eff1");
      if(m.yes+m.no)rect(104,line-10,286*m.yes/(m.yes+m.no),11,color);
      text(!v.total?"Нет данных":m.percent,405,line,12,color);
      if(v.total)text(m.yes+" / "+(m.yes+m.no),486,line,10,ink,79);
    });
  });
  text("Топ-5 грузополучателей по числу ЭТрН с задержкой",30,558,15);
  rect(30,577,535,32,teal);
  const cols=[39,297,355,417,487];
  ["Грузополучатель","ЭТрН","Т1 поздно","Т2 поздно","Задержки"].forEach((s,i)=>text(s,cols[i],597,10,"white"));
  r.top.forEach((v,j)=>{
    if(j%2===0)rect(30,609+j*32,535,32,"#f2f6f6");
    [v.name,v.total,v.t1.no,v.t2.no,v.both.no].forEach((s,i)=>text(String(s),cols[i],630+j*32,11,i===4?orange:ink,i?50:247));
  });
  if(!r.top.length)text("Нет отклонений у известных грузополучателей",39,646);
  text("Всего ЭТрН: "+r.total+"   ·   Срез по дате доставки, МСК",30,808,11,teal);
  const image=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(),"image/jpeg",.95));
  const link=document.createElement("a");
  link.href=URL.createObjectURL(encodeReportPdf([new Uint8Array(await image.arrayBuffer())],canvas.width,canvas.height,true));
  link.download=r.filename+".pdf";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

export function SigningPeriod({rows,updated,measure,fail}:{rows:Row[];updated:string;measure:Measure;fail:(s:string)=>void}){
  const r=useMemo(()=>report(rows,updated,measure),[rows,updated,measure]);
  return <section className={css.period}>
    <div className={css.bar}>
      <h3>Последние 3 месяца · {r.range}</h3>
      <button disabled={!r.total} onClick={()=>pdf(r).catch(()=>fail("Не удалось скачать PDF"))}>Графики PDF ↓</button>
    </div>
    {r.top.length?<div className={css.scroll}><table>
      <caption>Топ-5 грузополучателей по числу ЭТрН с отклонением</caption>
      <thead><tr>{["Грузополучатель","ЭТрН","Т1 поздно","Т2 поздно","С отклонением"].map(s=><th key={s} scope="col">{s}</th>)}</tr></thead>
      <tbody>{r.top.map(v=><tr key={v.name}><td>{v.name}</td><td>{v.total}</td><td>{v.t1.no}</td><td>{v.t2.no}</td><td><b>{v.both.no}</b></td></tr>)}</tbody>
    </table></div>:<p>{r.total?"Нет отклонений у известных грузополучателей":"Нет данных за период"}</p>}
  </section>
}
