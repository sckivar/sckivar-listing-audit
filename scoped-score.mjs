// Experimental score for the listing text actually supplied to analysis.
// Unknown evidence is excluded, never treated as a confirmed defect.
const RELATIONSHIPS=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const WEIGHTS={function:3,audience:3,situation:3,product_type:3,problem:3,capability:2,location:1,timing:1,complementary:1,specification:2,differentiation:2};
const known=new Set(['evident','partial','opportunity']);
const valid=new Set([...known,'insufficient','not_applicable']);
const normalized=s=>typeof s==='string'?s.normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase():'';
export function scopedScore({semantic,questions,sourceFields}) {
  if(!Array.isArray(semantic)||semantic.length!==11||!Array.isArray(questions)||questions.length!==10||!Array.isArray(sourceFields)) return null;
  if(semantic.map(x=>x?.id).sort().join('|')!==[...RELATIONSHIPS].sort().join('|')) return null;
  if(questions.some(x=>!['must','should'].includes(x?.priority)||normalized(x?.question).length<5)||new Set(questions.map(x=>normalized(x.question))).size!==10) return null;
  const sources=sourceFields.map(normalized).filter(Boolean);
  if(!sources.length) return null;
  const sanitize=x=>{
    if(!valid.has(x?.status)) return {...x,status:'insufficient'};
    if(!known.has(x.status)) return x;
    const quote=normalized(x.evidence);
    if(quote.length<(x.status==='evident'?3:12)||!sources.some(s=>s.includes(quote))) return {...x,status:'insufficient'};
    return x;
  };
  const sem=semantic.map(sanitize), ques=questions.map(sanitize);
  const eligible=a=>a.filter(x=>known.has(x.status));
  const s=eligible(sem), q=eligible(ques);
  const unique=a=>new Set(a.map(x=>normalized(x.evidence))).size;
  const coverage=a=>({assessed:eligible(a).length,applicable:a.length-a.filter(x=>x.status==='not_applicable').length,unknown:a.filter(x=>x.status==='insufficient').length});
  const basis={semantic:coverage(sem),questions:coverage(ques),semanticDistinctExcerpts:unique(s),questionDistinctExcerpts:unique(q)};
  if(s.length<8||q.length<5||unique(s)<4||unique(q)<4) return {score:null,basis,label:'Score unavailable'};
  const value=x=>x.status==='evident'?1:x.status==='partial'?0.5:0;
  const ratio=(items,weight)=>items.reduce((n,x)=>n+value(x)*weight(x),0)/items.reduce((n,x)=>n+weight(x),0);
  const score=Math.round(50*ratio(s,x=>WEIGHTS[x.id])+50*ratio(q,x=>x.priority==='must'?2:1));
  return {score,basis,label:'Preliminary score for the listing text assessed'};
}
