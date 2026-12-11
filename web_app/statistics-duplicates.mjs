// A container alone is not a trip identity: it can travel many times.
const decode = value => String(value || "").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").normalize("NFKC").trim();
const attribute = (xml, name) => decode(String(xml).match(new RegExp(`(?:\\s)${name}=["']([^"']*)["']`, "i"))?.[1]);
const section = (xml, tag) => String(xml).match(new RegExp(`<${tag}(?=\\s|>)[^>]*>[\\s\\S]*?</${tag}>`, "i"))?.[0] || "";
const date = value => {
  const iso = value.match(/^(\d{4}-\d{2}-\d{2})/);
  const ru = value.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
  return iso?.[1] || (ru ? `${ru[3]}-${ru[2]}-${ru[1]}` : "");
};

export function waybillBusinessIdentity(xml) {
  const client = section(xml, "СвЗак");
  const inn = attribute(client, "ИННЮЛ") || attribute(client, "ИННФЛ");
  const departure = date(attribute(xml, "ЗаявПогр"));
  const delivery = date(attribute(xml, "ДатВрДостГр"));
  const cargo = [...String(xml).matchAll(/<ОпГруз(?=\s|>)[\s\S]*?<\/ОпГруз>/g)].map(([block]) => {
    const name = attribute(block, "НаимГруз").toLocaleUpperCase("ru-RU").replace(/\s+/g, " ");
    const weight = attribute(block, "МасБрутЗнач").replace(",", ".");
    const containers = [...new Set(block.match(/[A-Z]{4}\d{7}/g) || [])].sort();
    if (!name || !weight || !Number.isFinite(Number(weight))) return null;
    return [name, Number(weight), containers];
  });
  // Missing metadata must never silently hide an outstanding document.
  if (!/^\d{10}(\d{2})?$/.test(inn) || !departure || !delivery || !cargo.length || cargo.some(row => !row)) return null;
  // Two independent tent trips can carry the same goods/weight on the same day.
  // Without a container identity there is not enough evidence to suppress one.
  if (!cargo.some(row => row[2].length)) return null;
  return JSON.stringify([inn, departure, delivery, cargo.map(row => JSON.stringify(row)).sort()]);
}

const flags = {2: "carrierTitle2Signed", 3: "consigneeTitle3Signed", 4: "carrierTitle4Signed"};
export function classifyDuplicateWaybills(items) {
  const groups = new Map();
  for (const item of items) {
    if (!item.businessIdentity) continue;
    const group = groups.get(item.businessIdentity) || [];
    group.push(item); groups.set(item.businessIdentity, group);
  }
  return items.map(item => {
    const replacements = [];
    for (const [title, flag] of Object.entries(flags)) {
      if (item[flag]) continue;
      const signed = groups.get(item.businessIdentity)?.find(other => other !== item && other[flag] && other.documentUrl && other.documentUrl !== item.documentUrl);
      if (signed) replacements.push({title: Number(title), number: signed.number, documentUrl: signed.documentUrl});
    }
    return {...item, archiveReplacements: replacements};
  });
}
