// kl-id identifies the Logistics card; mt-id identifies its transport flow.
// Older drafts may only contain kl-id. Resolve both aliases before grouping.
export function waybillIdentityResolver(documents) {
  const parents=new Map();
  const find=id=>{if(!parents.has(id))parents.set(id,id);let root=id;while(parents.get(root)!==root)root=parents.get(root);while(id!==root){const next=parents.get(id);parents.set(id,root);id=next;}return root;};
  for(const document of documents){
    const data=Object.fromEntries((document.CustomData||[]).map(item=>[item.Key,String(item.Value||"").trim().toLowerCase()]));
    const ids=[data["mt-id"],data["kl-id"]].filter(Boolean);
    if(ids.length){const root=find(ids[0]);for(const id of ids.slice(1))parents.set(find(id),root);}
  }
  return id=>id?find(String(id).trim().toLowerCase()):"";
}

export function waybillTitleFlags(document, flow, xml) {
  const forwarded=document.Function==="fwd"||document.Version==="kl_trn_fwd";
  const names=["ON_TRNACLGROT","ON_TRNACLPPRIN","ON_TRNACLGRPO","ON_TRNACLPVYN"];
  const fileId=String(xml).match(/<Файл\s[^>]*?\s?ИдФайл\s*=\s*["']([^"']+)["']/u)?.[1]||"";
  const kind=names.findIndex(name=>fileId.startsWith(name+"_"));
  const titles=flow?.Docflow?.Titles||[];
  const signed=index=>titles.some(t=>Number(t.TitleIndex)===index&&t.AuthorSigning?.IsFinished===true);
  if(forwarded){
    const flags=names.map((_,i)=>kind===i&&document.SenderSignatureStatus==="SenderSignatureCheckedAndValid");
    return {title1or2Signed:flags[0]||flags[1],carrierTitle2Signed:flags[1],consigneeTitle3Signed:flags[2],carrierTitle4Signed:flags[3],isForwarded:true};
  }
  const delivery=document.Function==="delivery";
  return {title1or2Signed:!delivery&&(signed(0)||signed(1)),carrierTitle2Signed:!delivery&&signed(1),
    consigneeTitle3Signed:delivery?signed(0):signed(2),carrierTitle4Signed:delivery?signed(1):signed(3),isForwarded:false};
}
