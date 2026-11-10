// Experimental score for the listing text actually supplied to analysis.
// Unknown evidence is excluded, never treated as a confirmed defect.
const RELATIONSHIPS=['function','audience','situation','product_type','problem','capability','location','timing','complementary','specification','differentiation'];
const WEIGHTS={function:3,audience:3,situation:3,product_type:3,problem:3,capability:2,location:1,timing:1,complementary:1,specification:2,differentiation:2};
const known=new Set(['evident','partial','opportunity']);
const valid=new Set([...known,'insufficient','not_applicable']);
const normalized=s=>typeof s==='string'?s.normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase():'';
const stop=new Set('a an and as at be by for from in is it of on or product that the their this to with your'.split(' '));
function independentAnchors(entries,sources) {
  const candidates=[];
  for(const entry of entries) {
    const quote=normalized(entry.evidence);
    const words=new Set((quote.match(/[\p{L}\p{N}]+/gu)||[]).filter(w=>w.length>1&&!stop.has(w)));
    if(quote.length<18||words.size<3) continue;
    const occurrences=[];
    for(let field=0;field<sources.length;field++) {
      let start=sources[field].indexOf(quote);
      while(start!==-1) {occurrences.push({field,start,end:start+quote.length});start=sources[field].indexOf(quote,start+1)}
    }
    if(occurrences.length) candidates.push({quote,words,occurrences});
  }
  const parent=candidates.map((_,i)=>i);
  const find=i=>parent[i]===i?i:(parent[i]=find(parent[i]));
  for(let i=0;i<candidates.length;i++) for(let j=0;j<i;j++) {
    const a=candidates[i],b=candidates[j];
    const overlapping=a.quote.includes(b.quote)||b.quote.includes(a.quote)||a.occurrences.some(x=>b.occurrences.some(y=>x.field===y.field&&x.start<y.end&&y.start<x.end));
    const common=[...a.words].filter(w=>b.words.has(w)).length;
    const similarity=common/(a.words.size+b.words.size-common);
    if(overlapping||(common>=3&&similarity>=0.75)) parent[find(i)]=find(j);
  }
  return new Set(candidates.map((_,i)=>find(i))).size;
}
// This preliminary score describes supported listing-text checks, not unknown
// content. Require five validated checks and three independent source anchors
// per section, or four questions when semantic coverage has nine checks and
// three semantic anchors and four question anchors. This is the same policy used by report validation and display.
// Unknowns and duplicate concerns never earn or lose points.
export function sufficientScoreCoverage(basis) {
 return Boolean(basis?.semantic?.assessed>=5 && basis.semanticDistinctExcerpts>=3 && basis.questionDistinctExcerpts>=3 && (basis?.questions?.assessed>=5 || (basis?.questions?.assessed===4 && basis.semantic.assessed>=9 && basis.semanticDistinctExcerpts>=3 && basis.questionDistinctExcerpts>=4)));
}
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
  const unique=a=>independentAnchors(a,sources);
  const coverage=a=>({assessed:eligible(a).length,applicable:a.length-a.filter(x=>x.status==='not_applicable').length,unknown:a.filter(x=>x.status==='insufficient').length});
  const basis={semantic:coverage(sem),questions:coverage(ques),semanticDistinctExcerpts:unique(s),questionDistinctExcerpts:unique(q)};
  if(!sufficientScoreCoverage(basis)) return {score:null,basis,label:'Score unavailable'};
  const value=x=>x.status==='evident'?1:x.status==='partial'?0.5:0;
  const ratio=(items,weight)=>items.reduce((n,x)=>n+value(x)*weight(x),0)/items.reduce((n,x)=>n+weight(x),0);
  const score=Math.round(50*ratio(s,x=>WEIGHTS[x.id])+50*ratio(q,x=>x.priority==='must'?2:1));
  return {score,basis,label:'Preliminary score for the listing text assessed'};
}
