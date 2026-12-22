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
async function excel(r:Report){
  const X=await import("xlsx"),book=X.utils.book_new();
  function add(name:string,label:string,rows:Report["trend"]){
    const sheet=X.utils.aoa_to_sheet([[label,"ЭТрН","Т1 вовремя","Т1 поздно","Т1 %","Т2 вовремя","Т2 поздно","Т2 %","Оба вовремя","С отклонением","Оба %"],
      ...rows.map(x=>[x.name,x.total||"Нет данных",...[x.t1,x.t2,x.both].flatMap(m=>x.total?[m.yes,m.no,m.yes+m.no?m.yes/(m.yes+m.no):null]:[null,null,null])])]);
    rows.forEach((_,i)=>{for(const col of ["E","H","K"]){const c=sheet[col+(i+2)];if(c)c.z="0.0%"}});
    sheet["!cols"]=[52,...Array(10).fill(19)].map(wch=>({wch}));
    X.utils.book_append_sheet(book,sheet,name);
  }
  add("Динамика","Месяц доставки · "+r.range,r.trend);
  add("Топ-5","Грузополучатель",r.top);
  add("Все грузополучатели","Грузополучатель",r.parties);
  X.writeFile(book,r.filename+".xlsx");
}
async function pdf(r:Report){
  const {encodeReportPdf}=await import("./backlog-pdf");
  const canvas=document.createElement("canvas");
  canvas.width=1684;canvas.height=1190;
  const c=canvas.getContext("2d")!;
  c.scale(2,2);
  const teal="#295d72",ink="#142832",orange="#ac471c";
  function rect(x:number,y:number,w:number,h:number,color:string){
    c.fillStyle=color;c.fillRect(x,y,w,h);
  }
  function text(s:string,x:number,y:number,size=12,color=ink,width=760){
    c.fillStyle=color;c.font="600 "+size+"px Arial";c.fillText(s,x,y,width);
  }
  rect(0,0,842,595,"white");
  text("Сроки подписания ЭТрН",32,44,24);
  text(r.range+"   •   "+r.total+" ЭТрН",540,43,14,teal,270);
  text("Доля вовремя по месяцу доставки  ·  Только подписанные Т1–Т4  ·  Без Таглекс",32,71,12,teal);
  (["t1","t2","both"] as const).forEach((key,i)=>{
    const x=32+i*263;
    rect(x,94,251,178,"#f2f6f6");
    text(["Т1 · создание","Т2 · перевозчик","Оба вовремя"][i],x+13,119,15);
    r.trend.forEach((v,j)=>{
      const m=v[key],y=150+j*46;
      text(v.name,x+13,y,11);
      text(!v.total?"Нет данных":m.percent,x+158,y,12,teal);
      rect(x+13,y+7,221,7,"#dbe6e7");
      if(m.yes+m.no)rect(x+13,y+7,221*m.yes/(m.yes+m.no),7,[teal,"#337f73",orange][i]);
    });
  });
  text("Топ-5 грузополучателей по числу ЭТрН с отклонением",32,309,17);
  rect(32,325,778,30,teal);
  const cols=[44,385,470,568,665];
  ["Грузополучатель","ЭТрН","Т1 поздно","Т2 поздно","С отклонением"].forEach((s,i)=>text(s,cols[i],345,12,"white"));
  r.top.forEach((v,j)=>{
    if(j%2===0)rect(32,355+j*32,778,32,"#f2f6f6");
    [v.name,v.total,v.t1.no,v.t2.no,v.both.no].forEach((s,i)=>text(String(s),cols[i],376+j*32,12,i===4?orange:ink,i?100:320));
  });
  if(!r.top.length)text("Нет отклонений у известных грузополучателей",44,381);
  text("Два опоздания в одной ЭТрН считаются один раз. Проценты — по оценённым документам.",32,546,11,teal);
  text("Последний месяц — по дату среза (МСК). Пропуски не считаются нулевым результатом.",32,565,11,teal);
  const image=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(),"image/jpeg",.95));
  const link=document.createElement("a");
  link.href=URL.createObjectURL(encodeReportPdf([new Uint8Array(await image.arrayBuffer())],canvas.width,canvas.height));
  link.download=r.filename+".pdf";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

export function SigningPeriod({rows,updated,measure,fail}:{rows:Row[];updated:string;measure:Measure;fail:(s:string)=>void}){
  const r=useMemo(()=>report(rows,updated,measure),[rows,updated,measure]);
  return <section className={css.period}>
    <div className={css.bar}>
      <h3>Последние 3 месяца · {r.range}</h3>
      <button disabled={!r.total} onClick={()=>excel(r).catch(()=>fail("Не удалось скачать Excel"))}>Excel · 3 месяца ↓</button>
      <button disabled={!r.total} onClick={()=>pdf(r).catch(()=>fail("Не удалось скачать PDF"))}>Графики PDF ↓</button>
    </div>
    <p>Все перевозчики и грузополучатели, кроме Таглекс. ЭТрН с опозданием по обоим титулам учитывается один раз.</p>
    {r.top.length?<div className={css.scroll}><table>
      <caption>Топ-5 грузополучателей по числу ЭТрН с отклонением</caption>
      <thead><tr>{["Грузополучатель","ЭТрН","Т1 поздно","Т2 поздно","С отклонением"].map(s=><th key={s} scope="col">{s}</th>)}</tr></thead>
      <tbody>{r.top.map(v=><tr key={v.name}><td>{v.name}</td><td>{v.total}</td><td>{v.t1.no}</td><td>{v.t2.no}</td><td><b>{v.both.no}</b></td></tr>)}</tbody>
    </table></div>:<p>{r.total?"Нет отклонений у известных грузополучателей":"Нет данных за период"}</p>}
  </section>
}
