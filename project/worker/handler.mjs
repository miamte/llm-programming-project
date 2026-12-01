const EXA_URL='https://api.exa.ai/search';
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
function allowedResult(r,markets){
 let url;try{url=new URL(r.url)}catch{return null}
 if(url.protocol!=='https:'&&url.protocol!=='http:')return null;
 if(url.username||url.password)return null;
 const host=url.hostname.toLowerCase();
 const m=markets.find(x=>host===x.domain||host.endsWith('.'+x.domain)||host.replace(/^www\./,'')===x.domain.replace(/^www\./,''));
 if(!m||url.pathname==='/'&&!url.search)return null;
 const title=String(r.title||'').trim().slice(0,220);if(!title||title==='N/A')return null;
 const snippet=(Array.isArray(r.highlights)?r.highlights.join(' '):String(r.text||'')).replace(/\s+/g,' ').slice(0,220);
 const path=url.pathname.toLowerCase();const listing=/(\/products?\/|\/goods\/|\/item\/|\/vp\/products\/|\/dp\/|\/itm\/|\/buy-sell\/[^/]+|\/product\/|\/itemview|goodsno=|itemid=|\/info\/)/i.test(path+url.search)&&!/(\/search|\/category|\/categories|\/keywords)/i.test(path);
 return {title,url:url.toString(),source:m.name,group:m.group,snippet,listing};
}
async function findProducts(q,markets,key,signal){
 const domains=[...new Set(markets.map(m=>m.domain.replace(/^www\./,'')))];
 const response=await fetch(EXA_URL,{method:'POST',headers:{'Content-Type':'application/json','x-api-key':key},body:JSON.stringify({query:q+' 구매 가능한 상품 판매 페이지, 온라인 쇼핑몰 상품 및 중고 매물',type:'auto',numResults:20,includeDomains:domains,contents:{highlights:true}}),signal,redirect:'error'});
 if(!response.ok){const code={401:'invalid_key',402:'no_credits',403:'access',429:'rate_limit'}[response.status]||'search_unavailable';throw new Error(code)}
 const result=await response.json();
 if(!Array.isArray(result.results))throw new Error('search_unavailable');
 const seen=new Set();
 return result.results.map(r=>allowedResult(r,markets)).filter(r=>r&&!seen.has(r.url)&&seen.add(r.url)).sort((a,b)=>Number(b.listing)-Number(a.listing)).slice(0,20);
}
export function makeWorker(assets,markets){return {async fetch(req,env={}){const url=new URL(req.url);
 if(url.pathname==='/api/search'){
 if(req.method!=='POST')return json({error:'POST required'},405);
 if(req.headers.get('origin')&&req.headers.get('origin')!==url.origin)return json({error:'origin'},403);
 if(Number(req.headers.get('content-length')||0)>4000)return json({error:'invalid_query'},400);
 try{const body=await req.json(),q=typeof body.query==='string'?body.query.trim():'';if(!q||q.length>120)return json({error:'invalid_query'},400);
 const key=String(env.EXA_API_KEY||req.headers.get('X-Goreuda-Exa-Key')||'').trim();if(!key)return json({error:'key_required'},401);if(key.length>512||/[^\x21-\x7e]/.test(key))return json({error:'invalid_key'},400);
 const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),26000);
 try{return json({results:await findProducts(q,markets,key,controller.signal),provider:'Exa'})}finally{clearTimeout(timeout)}
 }catch(e){const code=e.name==='AbortError'?'timeout':['rate_limit','access','invalid_key','no_credits'].includes(e.message)?e.message:'search_unavailable';return json({error:code},code==='rate_limit'?429:code==='invalid_key'?401:code==='no_credits'?402:code==='access'?403:503)}
 }
 if(req.method!=='GET'&&req.method!=='HEAD')return new Response('Method not allowed',{status:405});
 const asset=assets[url.pathname==='/'?'/index.html':url.pathname];if(!asset)return new Response('Not found',{status:404});
 return new Response(req.method==='HEAD'?null:asset.body,{headers:{'content-type':asset.type,'cache-control':'no-store','x-content-type-options':'nosniff'}});
 }}}
