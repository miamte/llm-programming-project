import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';
const endpoint='https://test.example/api/search';
const make=(q,k)=>new Request(endpoint,{method:'POST',body:JSON.stringify({query:q}),headers:{'content-type':'application/json',...(k?{'X-Goreuda-Exa-Key':k}:{})}});
let total=0,calls=0;
function check(name,ok){assert.ok(ok,name);total++;console.log('PASS '+name)}
globalThis.fetch=async()=>{calls++;throw Error('unexpected')};
let r=await worker.fetch(make(''));check('빈 입력',r.status===400);
r=await worker.fetch(make('헤드폰'));check('키 없음 및 호출 0',r.status===401&&calls===0);
r=await worker.fetch(make('a'.repeat(121),'test-key'));check('길이 제한',r.status===400);
globalThis.fetch=async(url,opt)=>{assert.equal(url,'https://api.exa.ai/search');assert.equal(opt.headers['x-api-key'],'test-key');assert.ok(JSON.parse(opt.body).includeDomains.length>=60);return new Response(JSON.stringify({results:[{title:'테스트 상품',url:'https://www.11st.co.kr/products/123',highlights:['상품 정보']},{title:'중복',url:'https://www.11st.co.kr/products/123'},{title:'외부',url:'https://example.com/products/1'},{title:'검색 결과',url:'https://web.joongna.com/search/headphone'}]}))};
r=await worker.fetch(make('헤드폰','test-key'));let j=await r.json();check('정상 응답, 도메인 제한 및 중복 제거',r.status===200&&j.results.length===2);check('상품 우선 정렬',j.results[0].listing===true);
for(const [status,tag] of [[401,'invalid_key'],[402,'no_credits'],[403,'access'],[429,'rate_limit']]){globalThis.fetch=async()=>new Response('',{status});r=await worker.fetch(make('헤드폰','test-key'));j=await r.json();check('모의 '+status+' '+tag,r.status===status&&j.error===tag)}
globalThis.fetch=async()=>new Response(JSON.stringify({results:[]}));r=await worker.fetch(make('없는 상품','test-key'));j=await r.json();check('빈 결과 처리',r.status===200&&Array.isArray(j.results)&&j.results.length===0);console.log(total+'/10 passed');
