"use client";
import {useEffect,useRef,useState} from "react";

type Choice={selectedBy:string;selectedAt:string};
export function authorName({selectedBy}:Choice){
  const name=selectedBy?.trim();
  return !name||["Справочник настроек","Пользователь"].includes(name)?"Автор не указан":name;
}
export function choiceTime({selectedAt}:Choice){
  return Number.isFinite(Date.parse(selectedAt))?new Date(selectedAt).toLocaleString("ru-RU",{timeZone:"Europe/Moscow"})+" МСК":"Дата не указана";
}
export function manualLabel(choice:Choice){
  return "Закреплён вручную · "+authorName(choice)+" · "+choiceTime(choice);
}

export function useEdoAuthor(){
  const ref=useRef<HTMLDialogElement>(null);
  const [request,setRequest]=useState<{name:string;id:string;save:(author:string)=>void}>();
  const [names,setNames]=useState<string[]>([]);
  const [error,setError]=useState(false);
  useEffect(()=>{
    if(!request)return;
    ref.current?.showModal();
    const controller=new AbortController();
    fetch("/api/employees",{cache:"no-store",signal:controller.signal}).then(async response=>{
      if(!response.ok)throw Error();
      const {employees}=await response.json();
      if(!employees?.length)throw Error();
      setNames(employees);
    }).catch(()=>{if(!controller.signal.aborted)setError(true)});
    return ()=>controller.abort();
  },[request]);
  function ask(name:string,id:string,save:(author:string)=>void){
    setError(false);setNames([]);setRequest({name,id,save});
  }
  const dialog=request&&<dialog ref={ref} onClose={()=>setRequest(undefined)} aria-label="Закрепление ID ЭДО"
    style={{margin:"auto",width:"min(450px,94vw)",padding:24,border:"1px solid #d5e0e3",borderRadius:16,color:"#152b38"}}>
    <form style={{display:"grid",gap:14}} onSubmit={event=>{
      event.preventDefault();
      const author=String(new FormData(event.currentTarget).get("author")||"");
      if(!names.includes(author))return;
      ref.current?.close();request.save(author);
    }}>
      <strong>Закрепить ID ЭДО · {request.name}</strong>
      <span style={{overflowWrap:"anywhere"}}>{request.id}</span>
      <label>Кто закрепляет ID?
        <select style={{width:"100%",padding:10,marginTop:6}} name="author" required defaultValue="">
          <option value="">{error?"Не удалось загрузить сотрудников":names.length?"Выберите своё ФИО":"Загрузка…"}</option>
          {names.map(name=><option key={name}>{name}</option>)}
        </select>
      </label>
      <div style={{display:"flex",gap:12,justifyContent:"flex-end"}}>
        <button type="button" onClick={()=>ref.current?.close()}>Отмена</button>
        <button disabled={!names.length} style={{padding:"10px 16px",borderRadius:10,color:"white",background:"#285c70"}}>Закрепить</button>
      </div>
    </form>
  </dialog>;
  return {ask,dialog};
}
