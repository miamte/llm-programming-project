// Search templates use the platform's public search page; null = official home.
const marketGroups = [
 ['종합 쇼핑몰',[
 ['쿠팡','coupang.com','https://www.coupang.com/np/search?q={q}'],
 ['네이버 쇼핑','shopping.naver.com','https://search.shopping.naver.com/search/all?query={q}'],
 ['G마켓','gmarket.co.kr','https://www.gmarket.co.kr/n/search?keyword={q}'],
 ['옥션','auction.co.kr','https://browse.auction.co.kr/search?keyword={q}'],
 ['11번가','11st.co.kr','https://search.11st.co.kr/pc/total-search?kwd={q}'],
 ['SSG.COM','ssg.com','https://www.ssg.com/search.ssg?query={q}'],
 ['롯데ON','lotteon.com','https://www.lotteon.com/search/search/search.ecn?render=search&platform=pc&q={q}'],
 ['카카오톡 쇼핑하기','shopping.kakao.com',null],
 ['GS SHOP','gsshop.com',null],['CJ온스타일','cjonsstyle.com',null],['현대H몰','hmall.com',null],['신세계라이브쇼핑','shinsegaetvshopping.com',null]
 ]],
 ['중고 · 리셀',[
 ['중고나라','web.joongna.com','https://web.joongna.com/search/{q}'],
 ['번개장터','m.bunjang.co.kr','https://m.bunjang.co.kr/keywords/{q}'],
 ['당근','www.daangn.com','https://www.daangn.com/kr/buy-sell/?search={q}'],
 ['KREAM','kream.co.kr','https://kream.co.kr/search?keyword={q}'],
 ['세컨웨어','hellomarket.com',null],['후루츠패밀리','fruitsfamily.com',null],['민팃','mintit.co.kr',null],['StockX','stockx.com','https://stockx.com/search?s={q}'],['GOAT','goat.com','https://www.goat.com/search?query={q}']
 ]],
 ['가격 비교',[
 ['다나와','danawa.com','https://search.danawa.com/dsearch.php?query={q}'],['에누리','enuri.com','https://www.enuri.com/search.jsp?keyword={q}'],['구글 쇼핑','shopping.google.com','https://www.google.com/search?tbm=shop&q={q}']
 ]],
 ['패션 · 신발',[
 ['무신사','musinsa.com','https://www.musinsa.com/search/goods?keyword={q}'],['29CM','29cm.co.kr','https://www.29cm.co.kr/search?keyword={q}'],['W컨셉','wconcept.co.kr',null],['에이블리','a-bly.com',null],['지그재그','zigzag.kr',null],['브랜디','brandi.co.kr',null],['SSF SHOP','ssfshop.com',null],['LF몰','lfmall.co.kr',null],['ABC마트','a-rt.com',null],['나이키','nike.com','https://www.nike.com/kr/w?q={q}'],['아디다스','adidas.co.kr','https://www.adidas.co.kr/search?q={q}'],['유니클로','uniqlo.com',null],['자라','zara.com',null]
 ]],
 ['전자 · 컴퓨터 · 악기',[
 ['하이마트','e-himart.co.kr',null],['전자랜드','etlandmall.co.kr',null],['컴퓨존','compuzone.co.kr',null],['샵다나와','shop.danawa.com',null],['삼성닷컴','samsung.com','https://www.samsung.com/sec/search/?searchvalue={q}'],['LG전자','lge.co.kr',null],['Apple Store','apple.com','https://www.apple.com/kr/search/{q}?src=globalnav'],['소니 스토어','store.sony.co.kr',null],['사운드캣','soundcat.com',null],['스쿨뮤직','schoolmusic.co.kr',null],['뮤직포스','musicforce.co.kr',null]
 ]],
 ['생활 · 식품 · 뷰티',[
 ['오늘의집','ohou.se','https://ohou.se/store/search?query={q}'],['이케아','ikea.com','https://www.ikea.com/kr/ko/search/?q={q}'],['다이소몰','daisomall.co.kr',null],['올리브영','oliveyoung.co.kr','https://www.oliveyoung.co.kr/store/search/getSearchMain.do?query={q}'],['컬리','kurly.com','https://www.kurly.com/search?sword={q}'],['이마트몰','emart.ssg.com','https://emart.ssg.com/search.ssg?query={q}'],['홈플러스','front.homeplus.co.kr',null],['롯데마트','lottemart.com',null],['코스트코','costco.co.kr','https://www.costco.co.kr/search?text={q}'],['알라딘','aladin.co.kr','https://www.aladin.co.kr/search/wsearchresult.aspx?SearchWord={q}'],['YES24','yes24.com','https://www.yes24.com/Product/Search?query={q}'],['교보문고','kyobobook.co.kr','https://search.kyobobook.co.kr/search?keyword={q}'],['아이디어스','idus.com',null]
 ]],
 ['해외 직구',[
 ['Amazon','amazon.com','https://www.amazon.com/s?k={q}'],['AliExpress','aliexpress.com','https://www.aliexpress.com/wholesale?SearchText={q}'],['Temu','temu.com','https://www.temu.com/search_result.html?search_key={q}'],['eBay','ebay.com','https://www.ebay.com/sch/i.html?_nkw={q}'],['iHerb','iherb.com','https://kr.iherb.com/search?kw={q}'],['Etsy','etsy.com','https://www.etsy.com/search?q={q}'],['라쿠텐','rakuten.co.jp','https://search.rakuten.co.jp/search/mall/{q}/'],['메루카리','jp.mercari.com','https://jp.mercari.com/search?keyword={q}'],['타오바오','taobao.com',null],['SHEIN','shein.com',null],['Amazon Japan','amazon.co.jp','https://www.amazon.co.jp/s?k={q}']
 ]]
];
const allMarkets=marketGroups.flatMap(([group,sites])=>sites.map(([name,domain,template])=>({group,name,domain,template})));
const featuredMarkets=new Set(['쿠팡','네이버 쇼핑','G마켓','옥션','11번가','SSG.COM','중고나라','번개장터','당근','KREAM','다나와','무신사','오늘의집','Amazon','AliExpress','Temu']);
