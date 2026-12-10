export function monthKey(value){const s=String(value).replace('-','');if(!/^\d{6}$/.test(s)||+s.slice(4)<1||+s.slice(4)>12||+s.slice(0,4)<2004||+s.slice(0,4)>2100)throw Error('2004~2100년의 올바른 연월을 선택해 주세요.');return s;}
export function rangeFor(start,mode,end){start=monthKey(start);if(mode==='year')return{start:start.slice(0,4)+'01',end:start.slice(0,4)+'12'};if(mode==='custom')end=monthKey(end);else{if(!['1','2','3'].includes(mode))throw Error('조회 기간을 선택해 주세요.');const d=new Date(Date.UTC(+start.slice(0,4),+start.slice(4)-1+Number(mode)-1,1));end=`${d.getUTCFullYear()}${String(d.getUTCMonth()+1).padStart(2,'0')}`;}if(end<start)throw Error('종료월이 시작월보다 앞섭니다.');if((+end.slice(0,4)-+start.slice(0,4))*12+(+end.slice(4))-(+start.slice(4))>11)throw Error('한 번에 최대 12개월까지 조회할 수 있습니다.');return{start,end};}
export function monthsIn({start,end}){const out=[];let y=+start.slice(0,4),m=+start.slice(4);while(`${y}${String(m).padStart(2,'0')}`<=end){out.push(`${y}${String(m).padStart(2,'0')}`);if(++m>12){m=1;y++;}}return out;}
const label=job=>`${job.category==='servc'?'용역':'공사'} ${job.month.slice(0,4)}년 ${Number(job.month.slice(4))}월`;
export const prettyMonth=value=>`${String(value).slice(0,4)}년 ${Number(String(value).slice(4))}월`;
export function safeURL(value){try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='www.g2b.go.kr'?u.href:null;}catch{return null;}}
export async function collectPlans({range,categories,getPage,signal,onProgress=()=>{},concurrency=4}){
 const aborted=()=>{if(signal?.aborted)throw new DOMException('조회 중단','AbortError');};
 // 2026-12-10 실측: 원본 API가 발주월 범위를 한 달만 받는다(여러 달이면 오류 07). 월별로 나눠 조회한다.
 const months=monthsIn(range),pairs=categories.flatMap(category=>months.map(month=>({category,month})));const heads=new Array(pairs.length);let hi=0;
 const headWork=async()=>{while(hi<pairs.length){aborted();const i=hi++,{category,month}=pairs[i];const head=await getPage({category,start:month,end:month,page:1,size:1});if(!Number.isInteger(head.meta?.total)||head.meta.total<0)throw Error('발주계획 총건수를 읽지 못했습니다.');heads[i]={category,month,total:head.meta.total};}};
 await Promise.all(Array.from({length:Math.min(concurrency,pairs.length)},headWork));aborted();
 const jobs=heads.flatMap(h=>Array.from({length:Math.ceil(h.total/500)},(_,i)=>({...h,page:i+1})));let next=0,done=0;const items=[],issues=[],seen=new Set();let duplicates=0,cached=0;
 const progress=()=>onProgress({done,pages:jobs.length,heads:heads.length,rawTotal:heads.reduce((a,h)=>a+h.total,0),collected:items.length});progress();
 const work=async()=>{while(next<jobs.length){aborted();const job=jobs[next++];try{const data=await getPage({category:job.category,start:job.month,end:job.month,page:job.page,size:500,expect:job.total});aborted();const meta=data.meta||{};if(!Array.isArray(data.items))throw Error('응답에 목록이 없습니다.');if(meta.cached)cached++;
 if(meta.sourceChanged||meta.total!==job.total)issues.push(`${label(job)} ${job.page}쪽: 조회 중 원본 건수 변경`);
 const expected=Math.min(500,job.total-(job.page-1)*500);if(meta.complete===false||data.items.length<expected)issues.push(`${label(job)} ${job.page}쪽: 일부 항목 수신 누락`);
 for(const item of data.items){if(item.planMonth!==job.month){issues.push(`${label(job)}: 요청한 발주월과 다른 항목이 있어 제외했습니다.`);continue;}const key=item.id?`${job.category}:${item.id}`:null;if(key&&seen.has(key)){duplicates++;continue;}if(key)seen.add(key);const {amounts,topAgency,bizType,changedAt,budgetLabel,...lean}=item;items.push(lean);}
 }catch(e){if(signal?.aborted||e.name==='AbortError')throw e;if(['key_not_registered','key_expired','access_denied','daily_limit','rate_limit','no_key'].includes(e.code))throw e;issues.push(`${label(job)} ${job.page}쪽: ${e.message}`);}finally{done++;progress();}}};
 await Promise.all(Array.from({length:Math.min(concurrency,jobs.length)},work));aborted();
 if(duplicates)issues.push(`중복 ${duplicates.toLocaleString()}건 제거. 조회 중 원본 변경 가능성이 있습니다.`);
 if(jobs.length&&!items.length&&issues.length)throw Error(issues.slice(0,3).join('\n'));
 return{items,meta:{...range,categories,rawTotal:heads.reduce((a,h)=>a+h.total,0),pages:jobs.length,partial:!!issues.length,issues:[...new Set(issues)],duplicates,cachedPages:cached}};
}
