export const makeRecord=(kind,sectionId=null)=>({id:crypto.randomUUID(),kind,title:'',description:'',text:'',links:[],attachments:[],tags:[],sectionId,position:Date.now(),favorite:false,pinned:false,archived:false,deleted:false,version:0});
export function matches(r,q){return [r.title,r.description,r.text,...(r.tags||[]),...(r.links||[]),...(r.attachments||[]).map(a=>a.name)].join(' ').toLowerCase().includes(q.toLowerCase());}
export function canMove(records,id,parent){const seen=new Set([id]);while(parent){if(seen.has(parent))return false;seen.add(parent);parent=records.find(r=>r.id===parent)?.sectionId;}return true;}
export function safeUrl(s){try{const u=new URL(s);return ['https:','http:'].includes(u.protocol)?u.href:null;}catch{return null;}}
