import { z } from 'zod';

export const CATEGORY_KEYS = ['electronics', 'instrument', 'fashion', 'beauty', 'living', 'food', 'general'];
export const CRITERION_KEYS = ['price', 'value', 'quality', 'performance', 'design', 'brand', 'usability', 'reviews', 'sellerTrust', 'shippingSpeed', 'shippingFee', 'warranty', 'condition', 'authenticity'];

export const ParsedQuerySchema = z.object({
  productType: z.string().describe('찾는 상품의 종류. 예: 일렉기타, 무선 헤드폰, 아이폰 16'),
  searchQuery: z.string().describe('쇼핑몰 검색창에 넣을 간결한 한국어 검색어. 예산·감탄사 제외, 모델명/브랜드는 포함'),
  englishQuery: z.string().nullable().describe('해외 사이트용 영어 검색어. 모르면 null'),
  category: z.enum(CATEGORY_KEYS),
  budgetMin: z.number().nullable().describe('원 단위 최소 예산. 언급 없으면 null'),
  budgetMax: z.number().nullable().describe('원 단위 최대 예산. "100만 원 이하" → 1000000. 언급 없으면 null'),
  condition: z.enum(['any', 'new', 'used', 'resale']).describe('새상품/중고/리셀 요구. 언급 없으면 any'),
  brands: z.array(z.string()).describe('선호하거나 지정한 브랜드'),
  excludeBrands: z.array(z.string()).describe('제외해 달라고 한 브랜드'),
  purpose: z.string().nullable().describe('용도. 예: 입문용 연습, 출퇴근용'),
  mustHave: z.array(z.string()).describe('반드시 만족해야 하는 조건(사용자가 꼭/반드시/필수/만 이라고 한 것, 모델명 지정 등)'),
  niceToHave: z.array(z.string()).describe('있으면 좋은 선호 조건 (음질 좋은, 착용감 편한 등)'),
  emphasis: z.array(z.enum(CRITERION_KEYS)).describe('문장에서 중요하게 드러난 평가 항목'),
  includeOverseas: z.boolean().describe('해외 직구 사이트를 포함할지. 국내만 원한다고 하면 false, 그 외 true'),
  summary: z.string().describe('분석한 구매 조건을 한 문장으로 요약 (한국어)'),
});

export const ProductAnalysisSchema = z.object({
  items: z.array(z.object({
    id: z.string(),
    relevant: z.boolean().describe('사용자가 찾는 상품 자체의 판매 페이지/매물인지 (액세서리·다른 상품·기사면 false)'),
    brand: z.string().nullable(),
    model: z.string().nullable(),
    condition: z.enum(['new', 'used', 'resale', 'unknown']),
    conditionGrade: z.number().nullable().describe('중고라면 원문 근거로 0~100 상태 점수, 근거 없으면 null'),
    mustHaveMet: z.enum(['yes', 'no', 'unknown']),
    mustHaveNote: z.string().nullable(),
    scores: z.array(z.object({
      criterion: z.enum(['quality', 'performance', 'design', 'usability']),
      score: z.number().describe('0~100'),
      evidence: z.string().describe('점수의 근거가 된 원문 문구를 그대로 인용'),
    })).describe('원문에 근거가 있는 항목만. 근거 없으면 넣지 않음'),
    features: z.array(z.string()).describe('원문에서 확인된 주요 특징 최대 4개'),
    pros: z.array(z.string()),
    cons: z.array(z.string()),
    reason: z.string().describe('이 사용자에게 적합한(또는 부적합한) 이유 1~2문장'),
  })),
});

const GuidePoint = z.object({
  text: z.string().describe('한 문장, 한국어, 60자 안팎'),
  sources: z.array(z.number().int()).describe('근거가 된 글 번호 (1부터)'),
});
export const GuideSchema = z.object({
  criteria: z.array(z.object({
    factor: z.string().describe('살 때 따져 볼 기준 (짧은 명사구, 예: 크기·수납량)'),
    how: z.string().describe('그 기준을 어떻게 판단하는지 한 문장. 제품명·모델명 없이'),
    sources: z.array(z.number().int()).describe('근거가 된 글 번호 (1부터)'),
  })).describe('이 물건을 살 때 고려하고 판단해야 할 기준 3~4개'),
  summary: z.string().nullable().describe('여러 글을 종합한 한두 문장 요약. 근거가 부족하면 null'),
  cautions: z.array(GuidePoint).describe('사기 전에 주의할 점·흔한 단점 (최대 5개)'),
  tips: z.array(GuidePoint).describe('고를 때 도움이 되는 정보·팁 (최대 4개)'),
  checklist: z.array(z.string()).describe('구매 전에 판매 페이지에서 확인할 것 (최대 4개, 짧게)'),
});

export const SituationSchema = z.object({
  items: z.array(z.object({
    name: z.string().describe('쇼핑몰 검색창에 넣을 일반 명칭 (2~10자, 브랜드·모델명 없이). 예: 모니터 받침대'),
    searchQuery: z.string().describe('쇼핑 검색어. 이름만으로 뜻이 여러 가지면 상황의 대상을 앞에 붙임. 예: 피크 → 기타 피크, 카포 → 기타 카포, 받침대 → 모니터 받침대'),
    reason: z.string().describe('이 상황에 왜 필요한지 30자 이내 한국어 한 문장'),
  })).describe('상황에 맞는 물건 3~5개, 꼭 필요한 것부터'),
});
