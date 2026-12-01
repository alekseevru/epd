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
