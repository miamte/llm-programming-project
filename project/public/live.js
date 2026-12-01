let liveSequence=0;
async function liveSearch(){
 const q=$('query').value.trim(),sequence=++liveSequence;
 if(!q){$('liveResults').hidden=true;return}
 $('liveResults').hidden=false;$('liveStatus').textContent='Exa에서 실제 상품을 검색하는 중…';$('liveCards').innerHTML='<div class="live-loading">판매 페이지를 찾고 있어요.</div>';
 try{const response=await fetch('/api/search',{method:'POST',headers:{'Content-Type':'application/json','X-Goreuda-Exa-Key':$('exaKey').value.trim()},body:JSON.stringify({query:q})});const result=await response.json();if(sequence!==liveSequence)return;
 if(!response.ok||result.error)throw new Error(result.error||'search_unavailable');
 $('liveStatus').textContent=result.results.length+'개 · Exa 웹 검색';
 $('liveCards').innerHTML=result.results.length?result.results.map(r=>`<article class="live-card"><div class="live-label">${esc(r.source)} · ${esc(r.group)} · ${r.listing?'상품 페이지 후보':'관련 판매처 페이지'}</div><h3>${esc(r.title)}</h3><p>${esc(r.snippet||'판매 조건은 원문에서 확인하세요.')}</p><a class="buy" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">원문에서 상품 확인</a></article>`).join(''):'<div class="empty">현재 검색에서 등록된 판매처의 페이지를 찾지 못했어요. 아래 쇼핑몰에서 직접 검색해 보세요.</div>';
 }catch(e){if(sequence!==liveSequence)return;const message={key_required:'실제 상품 검색을 사용하려면 먼저 Exa API 키를 연결해야 해요.',invalid_key:'입력한 Exa API 키를 확인해 주세요.',no_credits:'Exa 크레딧이 부족해요. Exa 대시보드에서 잔여 크레딧을 확인해 주세요.',rate_limit:'Exa의 검색 요청 한도에 도달했어요. 잠시 후 다시 시도해 주세요.',access:'Exa가 현재 인증된 API 요청을 허용하지 않았어요. API 키의 권한을 확인해 주세요.',timeout:'검색 응답 시간이 초과됐어요. 다시 시도해 주세요.'}[e.message]||'실시간 검색 서비스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.';$('liveStatus').textContent=e.message==='key_required'?'API 연결 필요':'검색 연결 실패';if(['key_required','invalid_key','access','no_credits'].includes(e.message))$('exaSettings').open=true;$('liveCards').innerHTML='<div class="empty">'+esc(message)+'<br>아래 쇼핑몰 검색 바로가기는 계속 이용할 수 있어요.</div>';}
}
$('searchForm').addEventListener('submit',liveSearch);document.querySelectorAll('[data-q]').forEach(b=>b.addEventListener('click',liveSearch));$('clear').addEventListener('click',()=>{liveSequence++;$('liveResults').hidden=true});

$('exaKey').addEventListener('input',()=>{$('keyStatus').textContent=$('exaKey').value.trim()?'키 입력됨 · 검색 시 확인':'API 키 필요'});$('clearKey').onclick=()=>{$('exaKey').value='';$('keyStatus').textContent='API 키 필요';$('exaKey').focus()};
