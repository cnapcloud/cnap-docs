// CNAP AI 지식검색 플랫폼 기술 제안서 (고객 중심 개편안) 생성 스크립트
// 디자인 표준: 60-30-10 컬러, 16:9, 좌우 0.67in / 상하 0.5in 여백, 제목은 명사형 종결
const path = require("path");
const pptxgen = require("pptxgenjs");
const { applyTheme } = require("/Users/lemon/.claude/skills/synced/3d94f4a3-941c-4666-bd52-2430fc99373f_363a27b3-5222-4070-8431-77260c23dd0c/pptx/scripts/apply_theme.js");

const OUT = process.argv[2] || path.join(__dirname, "proposal.pptx");
const IMG = path.join(__dirname, "img");

// ---- 디자인 토큰 (표준안) -------------------------------------------------
const INK = "0F172A";   // Base 30%
const GROUND = "F8FAFC"; // Ground 60%
const WHITE = "FFFFFF";
const TEAL = "0D9488";  // Accent 10%
const TEALD = "0F766E"; // 소형 텍스트용 Accent
const TEALL = "5EEAD4"; // 다크 배경용 Accent
const TINT = "E6F6F4";  // Accent 면 배경
const POP = "D97706";   // Pop (핵심 지표·주의)
const POPT = "FEF3E2";
const SLATE = "475569"; // 보조 텍스트
const MUTE = "64748B";  // 캡션
const LINE = "E2E8F0";  // 구분선
const FONT = "Malgun Gothic";

const THEME = {
  name: "CNAP Proposal Standard",
  headFontFace: FONT,
  bodyFontFace: FONT,
  colors: {
    dk1: INK, lt1: WHITE, dk2: SLATE, lt2: GROUND,
    accent1: TEAL, accent2: POP, accent3: TEALD, accent4: TEALL, accent5: MUTE, accent6: LINE,
    hlink: TEALD, folHlink: MUTE,
  },
};

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
pres.theme = { headFontFace: FONT, bodyFontFace: FONT };
pres.title = "AI 지식검색 플랫폼 도입 기술 제안서";
pres.company = "CNAP Cloud";
pres.author = "CNAP Cloud";

const MX = 0.667; // 좌우 여백 (64px)
const CW = 12.0;  // 콘텐츠 폭
const FOOT = "CNAP · AI 지식검색 플랫폼 도입 기술 제안서";

// ---- 레이아웃(마스터) ----------------------------------------------------
pres.defineSlideMaster({
  title: "COVER",
  background: { color: INK },
  objects: [],
});
pres.defineSlideMaster({
  title: "CLOSING",
  background: { color: INK },
  objects: [],
});
pres.defineSlideMaster({
  title: "CONTENT",
  background: { color: GROUND },
  objects: [
    { placeholder: { options: { name: "kicker", type: "body", x: MX, y: 0.45, w: 9, h: 0.3, fontSize: 12, bold: true, color: TEALD, margin: 0, valign: "top" }, text: "" } },
    { placeholder: { options: { name: "title", type: "title", x: MX, y: 0.78, w: CW, h: 0.62, fontSize: 28, bold: true, color: INK, margin: 0, valign: "top", align: "left" }, text: "" } },
    { placeholder: { options: { name: "lead", type: "body", x: MX, y: 1.42, w: CW, h: 0.4, fontSize: 16, color: SLATE, margin: 0, valign: "top" }, text: "" } },
    { text: { text: FOOT, options: { x: MX, y: 7.0, w: 7, h: 0.3, fontSize: 10, color: MUTE, margin: 0 } } },
  ],
  slideNumber: { x: 11.67, y: 7.0, w: 1.0, h: 0.3, fontSize: 10, color: MUTE, align: "right" },
});

// ---- 헬퍼 ---------------------------------------------------------------
const card = (s, x, y, w, h, o = {}) =>
  s.addShape(pres.ShapeType.roundRect, {
    x, y, w, h, rectRadius: 0.08,
    fill: { color: o.fill || WHITE },
    line: o.noLine ? { type: "none" } : { color: o.line || LINE, width: 0.75, dashType: o.dash || "solid" },
    objectName: o.name || "card",
  });

const txt = (s, text, x, y, w, h, o = {}) =>
  s.addText(text, Object.assign({ x, y, w, h, margin: 0, valign: "top", fontSize: 14, color: INK, isTextBox: true }, o));

const bullets = (s, items, x, y, w, h, o = {}) => {
  const size = o.size || 14, gap = o.gap == null ? 6 : o.gap;
  const runs = items.map((it, i) => ({
    text: it,
    options: { bullet: { indent: 14 }, breakLine: i < items.length - 1, paraSpaceAfter: gap },
  }));
  return s.addText(runs, { x, y, w, h, margin: 0, valign: "top", fontSize: size, color: o.color || INK, isTextBox: true, objectName: o.name || "bullets" });
};

const badge = (s, label, x, y, d = 0.44, fill = TEAL) => {
  s.addShape(pres.ShapeType.ellipse, { x, y, w: d, h: d, fill: { color: fill }, line: { type: "none" }, objectName: "badge" });
  s.addText(String(label), { x, y, w: d, h: d, align: "center", valign: "middle", margin: 0, fontSize: 14, bold: true, color: WHITE, isTextBox: true });
};

const chip = (s, label, x, y, w, h = 0.32, o = {}) => {
  s.addShape(pres.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.16, fill: { color: o.fill || TINT }, line: { type: "none" }, objectName: "chip" });
  s.addText(label, { x, y, w, h, align: "center", valign: "middle", margin: 0, fontSize: 12, bold: true, color: o.color || TEALD, isTextBox: true });
};

const arrowRight = (s, x, y, w = 0.3, color = TEAL) =>
  s.addShape(pres.ShapeType.rightArrow, { x, y, w, h: 0.26, fill: { color }, line: { type: "none" }, objectName: "arrow" });

const arrowDown = (s, x, y, h = 0.3, color = TEAL) =>
  s.addShape(pres.ShapeType.downArrow, { x, y, w: 0.26, h, fill: { color }, line: { type: "none" }, objectName: "arrow" });

const noteLine = (s, text, y = 6.62) =>
  txt(s, text, MX, y, CW, 0.3, { fontSize: 12, color: MUTE });

// 표: 첫 행 헤더
const table = (s, rows, x, y, w, colW, o = {}) => {
  const fs = o.size || 14;
  const data = rows.map((r, ri) =>
    r.map((c, ci) => {
      const isHead = ri === 0;
      const cell = typeof c === "object" && c !== null ? c : { text: c };
      return {
        text: cell.text,
        options: Object.assign(
          {
            fontSize: isHead ? 13 : fs,
            bold: isHead || ci === 0,
            color: isHead ? WHITE : (ci === 0 ? INK : SLATE),
            fill: { color: isHead ? INK : WHITE },
            valign: "middle",
            margin: [0.06, 0.12, 0.06, 0.12],
            border: [{ type: "none" }, { type: "none" }, { pt: 0.75, color: LINE }, { type: "none" }],
          },
          cell.options || {}
        ),
      };
    })
  );
  s.addTable(data, { x, y, w, colW, rowH: o.rowH, autoPage: false, objectName: o.name || "table" });
};

const NOTE = (s, t) => s.addNotes(t);

let sec = null;
const part = (title) => { sec = title; pres.addSection({ title }); };
const content = (kicker, title, lead) => {
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: sec });
  s.addText(kicker, { placeholder: "kicker" });
  s.addText(title, { placeholder: "title", align: "left" });
  if (lead) s.addText(lead, { placeholder: "lead" });
  return s;
};

// =========================================================================
// 표지
// =========================================================================
part("표지");
{
  const s = pres.addSlide({ masterName: "COVER", sectionTitle: sec });
  // 모티프: 우측 동심원
  [[8.6, -0.6, 6.4], [9.5, 0.3, 4.6], [10.4, 1.2, 2.8]].forEach(([x, y, d], i) =>
    s.addShape(pres.ShapeType.ellipse, { x, y, w: d, h: d, fill: { type: "none" }, line: { color: TEAL, width: 1.25, transparency: i === 0 ? 70 : i === 1 ? 50 : 30 }, objectName: "motif" })
  );
  txt(s, "CNAP · TECHNICAL PROPOSAL · 2026", MX, 2.0, 8, 0.35, { fontSize: 14, bold: true, color: TEALL });
  txt(s, "AI 지식검색 플랫폼\n도입 기술 제안서", MX, 2.55, 8.6, 1.8, { fontSize: 44, bold: true, color: WHITE, lineSpacingMultiple: 1.05 });
  txt(s, "온프레미스·폐쇄망 환경의 RAG Platform 및 GitOps Platform 구축·운영 방안", MX, 4.55, 8.0, 0.8, { fontSize: 18, color: "CBD5E1" });
  txt(s, "제안 대상  엔터프라이즈 · 공공 · 금융 IT 및 보안 담당 조직", MX, 6.2, 9, 0.3, { fontSize: 14, color: "94A3B8" });
  txt(s, "2026. 12  |  CNAP Cloud", MX, 6.55, 9, 0.3, { fontSize: 14, color: "94A3B8" });
  NOTE(s, "표지. 내부 버전 메모는 제거하고 제안 대상과 일자만 표기한다.");
}

// =========================================================================
// PART 01 제안 개요
// =========================================================================
part("제안 개요");

// 2. 제안 요약
{
  const s = content("PART 01 · 제안 개요", "제안 요약", "고객 과제, 해결 방안, 도입 방식의 요약");
  const cols = [
    { tag: "고객 과제", color: POP, items: ["변경된 사내 문서의 미반영", "출처가 불분명한 답변의 신뢰성 부족", "앱별로 분산된 검색 로직과 중복 인덱싱"] },
    { tag: "해결 방안", color: TEAL, items: ["문서 자동 수집 및 하이브리드 검색", "출처·점수 메타데이터 제공", "REST API·MCP 기반 단일 검색 계층", "GitOps 기반 표준 운영 체계"] },
    { tag: "도입 방식", color: INK, items: ["사내 인프라 자체 운영(온프레미스·폐쇄망 구성 가능)", "진단 · PoC · 구축 · 인수의 단계적 추진", "Core로 시작, Enterprise로 단계적 확장"] },
  ];
  cols.forEach((c, i) => {
    const x = MX + i * 4.1, w = 3.8, y = 2.1, h = 3.45;
    card(s, x, y, w, h);
    s.addShape(pres.ShapeType.roundRect, { x: x + 0.25, y: y + 0.25, w: 1.3, h: 0.36, rectRadius: 0.18, fill: { color: c.color }, line: { type: "none" }, objectName: "tag" });
    txt(s, c.tag, x + 0.25, y + 0.25, 1.3, 0.36, { fontSize: 13, bold: true, color: WHITE, align: "center", valign: "middle" });
    bullets(s, c.items, x + 0.25, y + 0.9, w - 0.5, h - 1.0, { gap: 12, size: 16 });
  });
  const stats = [["REST · MCP", "검색 인터페이스 동시 제공", TEAL], ["MIT", "Core 오픈소스 라이선스", TEAL], ["약 30분", "Core Quick Start 소요 시간", TEAL], ["8~16주", "진단~인수 기간 (범위별 상이)", POP]];
  stats.forEach(([n, l, c], i) => {
    const x = MX + i * 3.05, w = 2.85, y = 5.75, h = 0.95;
    card(s, x, y, w, h, { fill: WHITE });
    txt(s, n, x + 0.2, y + 0.1, w - 0.4, 0.42, { fontSize: 22, bold: true, color: c });
    txt(s, l, x + 0.2, y + 0.55, w - 0.4, 0.3, { fontSize: 12, color: SLATE });
  });
  NOTE(s, "근거: cnapcloud.com 랜딩·RAG Platform 소개, rag-docs Quick Start. 기간은 구축·지원 페이지 기준 가안이며 진단 단계에서 확정.");
}

// 3. 도입 배경 및 해결 과제
{
  const s = content("PART 01 · 제안 개요", "도입 배경 및 해결 과제", "사내 문서 기반 LLM 활용 시 반복되는 세 가지 과제");
  const rows = [
    ["01", "변경 문서의 미반영", "학습 시점 이후 개정된 사내 정책·문서를 LLM이 인지하지 못하는 한계"],
    ["02", "근거 없는 답변", "그럴듯하나 부정확한 답변을 스스로 구분하지 못하는 한계"],
    ["03", "검색 로직의 분산", "챗봇·IDE·사내 도구별 개별 구현에 따른 중복 인덱싱과 품질 편차"],
  ];
  rows.forEach(([n, t, d], i) => {
    const y = 2.15 + i * 1.5, h = 1.3;
    card(s, MX, y, 7.3, h);
    badge(s, n, MX + 0.3, y + 0.4, 0.5, POP);
    txt(s, t, MX + 1.05, y + 0.22, 6.0, 0.35, { fontSize: 18, bold: true });
    txt(s, d, MX + 1.05, y + 0.65, 6.0, 0.6, { fontSize: 14, color: SLATE });
  });
  // 해결 방향
  const x = MX + 7.6, w = 4.4;
  s.addShape(pres.ShapeType.roundRect, { x, y: 2.15, w, h: 4.3, rectRadius: 0.08, fill: { color: INK }, line: { type: "none" }, objectName: "panel-dark" });
  txt(s, "해결 방향", x + 0.35, 2.4, w - 0.7, 0.3, { fontSize: 13, bold: true, color: TEALL });
  txt(s, "검색 계층의 단일화", x + 0.35, 2.8, w - 0.7, 0.45, { fontSize: 22, bold: true, color: WHITE });
  bullets(s, ["사내 문서의 자동 수집·인덱싱", "하이브리드 검색 결과의 REST API·MCP 동일 공급", "챗봇·에이전트·사내 도구의 검색 재사용"], x + 0.35, 3.6, w - 0.7, 2.6, { size: 16, color: "E2E8F0", gap: 14 });
  NOTE(s, "근거: cnapcloud.com/rag-platform 01 · Why 섹션.");
}

// 4. 도입 후 업무 흐름
{
  const s = content("PART 01 · 제안 개요", "도입 후 업무 흐름", "역할별 주요 업무와 활용 구성요소");
  const roles = [
    { r: "임직원", sub: "질의 · 활용", items: ["사내 문서 기반 질의응답", "챗·IDE 도구에서 출처 기반 답변 확인", "권한이 부여된 지식베이스 범위 내 검색"], chips: [["챗 앱", 0.8], ["IDE 에이전트", 1.3], ["MCP", 0.75]] },
    { r: "관리자", sub: "문서 · 권한 관리", items: ["문서 업로드 및 커넥터 등록", "지식베이스(KB) 단위 접근 권한 부여", "인덱싱 상태 확인 및 재처리"], chips: [["RAG Admin", 1.1], ["Confluence", 1.1], ["GitHub", 0.85]] },
    { r: "운영팀", sub: "배포 · 관측 · 복구", items: ["GitOps 기반 배포 및 롤백", "검색·MCP 호출 추적과 메트릭 관측", "백업·복구 및 장애 대응"], chips: [["ArgoCD", 0.95], ["Langfuse", 1.0], ["Grafana", 0.95]] },
  ];
  roles.forEach((c, i) => {
    const x = MX + i * 4.1, w = 3.8, y = 2.1, h = 4.4;
    card(s, x, y, w, h);
    badge(s, String(i + 1), x + 0.28, y + 0.3, 0.5);
    txt(s, c.r, x + 0.95, y + 0.28, w - 1.2, 0.35, { fontSize: 20, bold: true });
    txt(s, c.sub, x + 0.95, y + 0.66, w - 1.2, 0.3, { fontSize: 13, color: MUTE });
    bullets(s, c.items, x + 0.28, y + 1.4, w - 0.56, 2.2, { gap: 12, size: 16 });
    let cx = x + 0.28;
    c.chips.forEach(([t, cwid]) => { chip(s, t, cx, y + h - 0.6, cwid); cx += cwid + 0.1; });
  });
  NOTE(s, "근거: rag-docs 개념·가이드, cnapcloud.com 랜딩. 챗 앱·IDE는 연동 대상으로 CNAP 제공 구성이 아님.");
}

// 5. 주요 화면 구성
{
  const s = content("PART 01 · 제안 개요", "주요 화면 구성", "데모 환경 기준의 관리·활용·관측 화면");
  const shots = [
    ["admin.jpg", "RAG Admin", "KB·커넥터·문서·접근 권한 관리 및 인프라 상태 확인"],
    ["chat.jpg", "AI 지식검색", "챗 화면에서 MCP 도구(rag)를 통한 사내 문서 검색"],
    ["obs.jpg", "관측성(Langfuse)", "요청·검색 호출의 트레이스 단위 추적"],
  ];
  shots.forEach(([f, t, d], i) => {
    const x = MX + i * 4.1, w = 3.8, y = 2.1;
    card(s, x, y, w, 3.75);
    s.addImage({ path: path.join(IMG, f), x: x + 0.12, y: y + 0.12, w: w - 0.24, h: (w - 0.24) * 9 / 16, altText: t + " 화면", objectName: "screen" });
    txt(s, t, x + 0.28, y + 2.4, w - 0.56, 0.35, { fontSize: 18, bold: true });
    txt(s, d, x + 0.28, y + 2.85, w - 0.56, 0.8, { fontSize: 14, color: SLATE });
  });
  card(s, MX, 6.0, CW, 0.62, { fill: TINT, line: "BFE5DF" });
  txt(s, "데모 영상 4종(RAG Admin · AI 지식검색 · Observability · GitOps 대시보드)은 cnapcloud.com 데모 메뉴에서 확인", MX + 0.28, 6.0, CW - 0.56, 0.62, { fontSize: 14, valign: "middle" });
  NOTE(s, "이미지 출처: cnapcloud.com 데모 포스터(rag-admin-home, librechat-rag, rag-observability). GitOps 대시보드 포스터는 장애 알림 배너가 노출되어 제외.");
}

// 6. 제안 범위 및 역할 분담
{
  const s = content("PART 01 · 제안 개요", "제안 범위 및 역할 분담", "제공 구성, 연동 대상, 고객 준비 항목의 경계");
  // 좌: 제공 구성
  const lx = MX, lw = 5.4, y = 2.1;
  txt(s, "CNAP 제공 구성", lx, y, lw, 0.3, { fontSize: 13, bold: true, color: TEALD });
  const blocks = [
    ["RAG Platform", "AI 서비스 계층", ["rag-api (Core)", "rag-ent-api", "rag-admin", "Qdrant", "Dagster", "PostgreSQL"]],
    ["GitOps Platform", "DevOps 기반 계층", ["ArgoCD", "Jenkins", "Harbor", "Keycloak", "Kong", "Prometheus"]],
  ];
  blocks.forEach(([t, sub, chips], i) => {
    const by = y + 0.4 + i * 2.05, bh = 1.85;
    card(s, lx, by, lw, bh, { fill: WHITE });
    txt(s, t, lx + 0.28, by + 0.2, 3, 0.35, { fontSize: 18, bold: true });
    txt(s, sub, lx + 3.0, by + 0.26, lw - 3.28, 0.3, { fontSize: 12, color: MUTE, align: "right" });
    chips.forEach((c, k) => { const cw = 1.55; chip(s, c, lx + 0.28 + (k % 3) * (cw + 0.1), by + 0.8 + Math.floor(k / 3) * 0.45, cw); });
  });
  // 중: 연동 대상
  const mx = MX + 5.65, mw = 3.45;
  txt(s, "연동 대상", mx, y, mw, 0.3, { fontSize: 13, bold: true, color: TEALD });
  card(s, mx, y + 0.4, mw, 3.9);
  bullets(s, ["챗 앱 (LibreChat 등)", "IDE·MCP 클라이언트", "문서 원천 (웹·Confluence·GitHub)", "사내 IdP (OIDC)"], mx + 0.28, y + 0.75, mw - 0.56, 3.4, { gap: 16, size: 16 });
  // 우: 고객 준비
  const rx = MX + 9.35, rw = 2.65;
  txt(s, "고객 준비·협의 항목", rx, y, rw, 0.3, { fontSize: 13, bold: true, color: POP });
  card(s, rx, y + 0.4, rw, 3.9, { fill: POPT, line: "F5D9A8" });
  bullets(s, ["Kubernetes 클러스터", "GPU 서버 (임베딩·LLM 추론)", "네트워크·보안 정책", "샘플 문서 및 담당자"], rx + 0.25, y + 0.75, rw - 0.5, 3.4, { gap: 16, size: 16 });
  noteLine(s, "※ 제안 범위의 최종 경계(연동 대상 구성, 클러스터 구축 포함 여부)는 진단 단계에서 확정");
  NOTE(s, "근거: rag-platform 아키텍처·제품 구성, cnap-docs(클러스터·GitOps 설치 가이드). 경계 문구는 제안 가정으로 사업 측 확정 필요.");
}

// =========================================================================
// PART 02 보안 및 통제
// =========================================================================
part("보안 및 통제");

// 7. 데이터 처리 경로 및 외부 전송 통제
{
  const s = content("PART 02 · 보안 및 통제", "데이터 처리 경로 및 외부 전송 통제", "사내 처리 원칙과 외부 호출 지점의 구분");
  // 경계 박스
  s.addShape(pres.ShapeType.roundRect, { x: MX, y: 2.05, w: CW, h: 1.2, rectRadius: 0.08, fill: { type: "none" }, line: { color: TEAL, width: 1.5, dashType: "dash" }, objectName: "boundary" });
  txt(s, "사내 보안 경계 (온프레미스 · 폐쇄망 구성 가능)", MX + 0.2, 2.1, 6, 0.25, { fontSize: 12, bold: true, color: TEALD });
  const nodes = ["사용자·챗 앱", "인증·게이트웨이", "RAG 검색", "임베딩·리랭킹", "LLM 추론", "출처 포함 답변"];
  const nw = 1.5, gap = 0.36;
  nodes.forEach((n, i) => {
    const x = MX + 0.6 + i * (nw + gap);
    s.addShape(pres.ShapeType.roundRect, { x, y: 2.45, w: nw, h: 0.6, rectRadius: 0.06, fill: { color: i === 2 ? TEAL : WHITE }, line: { color: i === 2 ? TEAL : LINE, width: 0.75 }, objectName: "node" });
    txt(s, n, x, 2.45, nw, 0.6, { fontSize: 13, bold: true, color: i === 2 ? WHITE : INK, align: "center", valign: "middle" });
    if (i < nodes.length - 1) arrowRight(s, x + nw + 0.06, 2.62, 0.3);
  });
  table(s, [
    ["구성요소", "기본 처리 위치", "외부 호출 가능 지점", "폐쇄망 적용 방안"],
    ["문서·벡터·메타데이터 저장", "사내 (Qdrant · PostgreSQL · MinIO)", "해당 없음", "사내 저장소만 사용"],
    ["임베딩", "사내 (Ollama, GPU 분리 구성)", "OpenAI 선택 시", "Ollama 로컬 임베딩 사용"],
    ["리랭킹", "리랭킹 API 연동 (장애 시 기본 순위로 자동 전환)", "문서 기준 외부 API 호출", "사내 구성 또는 미사용 여부를 진단 단계에서 확정"],
    ["LLM 추론", "사내 GPU 로컬 추론 (vLLM)", "외부 LLM API 연동 시", "연동 정책 승인 후에만 허용"],
  ], MX, 3.5, CW, [2.5, 3.9, 2.2, 3.4], { size: 13, rowH: [0.4, 0.58, 0.58, 0.74, 0.58] });
  NOTE(s, "근거: rag-platform 05·10(임베딩 Ollama/OpenAI 선택, 폐쇄망 운영 가능), rag-docs 제약 사항 7(리랭커 Jina API 폴백). '외부 반출 제로'는 전제 조건이 충족될 때만 성립하므로 구성별 표로 대체. 외부 LLM 연동 정책은 사업 측 확정 필요.");
}

// 8. 인증 및 접근 권한 체계
{
  const s = content("PART 02 · 보안 및 통제", "인증 및 접근 권한 체계", "SSO 인증과 Knowledge Base 단위 권한의 일관 적용");
  // 좌: 인증 → 권한 경로
  const lx = MX, lw = 5.6;
  txt(s, "인증 · 권한 판정 경로", lx, 2.1, lw, 0.3, { fontSize: 13, bold: true, color: TEALD });
  const steps = [["사용자 로그인", "Keycloak(OIDC)이 서명된 JWT 발급"], ["토큰 검증", "서명·발급자 검증, 무효 토큰은 401"], ["KB 역할 판정", "KB별 멤버십 조회, 역할 부족 시 403"], ["REST · 검색 · MCP", "세 경로에 동일한 판정 로직 적용"]];
  steps.forEach(([t, d], i) => {
    const y = 2.5 + i * 1.0;
    card(s, lx, y, lw, 0.85);
    badge(s, String(i + 1), lx + 0.22, y + 0.2, 0.44);
    txt(s, t, lx + 0.85, y + 0.12, lw - 1.1, 0.3, { fontSize: 16, bold: true });
    txt(s, d, lx + 0.85, y + 0.46, lw - 1.1, 0.3, { fontSize: 13, color: SLATE });
    if (i < steps.length - 1) arrowDown(s, lx + 0.31, y + 0.86, 0.14);
  });
  // 우: 역할 계단
  const rx = MX + 6.0, rw = 6.0;
  txt(s, "KB 단위 역할 (상위 역할이 하위 권한 포함)", rx, 2.1, rw, 0.3, { fontSize: 13, bold: true, color: TEALD });
  const roles = [["viewer", "조회"], ["editor", "문서 업로드·삭제·재인덱싱"], ["admin", "KB 메타데이터 수정·멤버 관리"], ["owner", "KB 삭제·소유권 이전·설정 오버라이드"]];
  roles.forEach(([r, d], i) => {
    const bw = 3.4 + i * 0.87; // 계단식 폭
    const y = 2.5 + i * 0.78;
    s.addShape(pres.ShapeType.roundRect, { x: rx, y, w: rw - 0.0 - (3 - i) * 0.0, h: 0.66, rectRadius: 0.06, fill: { color: i === 3 ? INK : (i === 2 ? "134E4A" : (i === 1 ? TEALD : TEAL)) }, line: { type: "none" }, objectName: "role" });
    txt(s, r, rx + 0.25, y, 1.2, 0.66, { fontSize: 15, bold: true, color: WHITE, valign: "middle" });
    txt(s, d, rx + 1.45, y, rw - 1.6, 0.66, { fontSize: 14, color: WHITE, valign: "middle" });
  });
  // 보조
  ["공개 KB (전사 공지·규정)", "OTP 2차 인증", "Kafka·RabbitMQ 이벤트 연동"].forEach((t, i) => chip(s, t, rx + [0, 2.2, 3.55][i], 5.75, [2.1, 1.25, 2.45][i], 0.36));
  noteLine(s, "※ SSO와 KB 단위 RBAC는 Enterprise 기능. 챗 앱이 동일 Keycloak realm을 공유하면 사용자 토큰으로 검색 범위를 제한", 6.5);
  NOTE(s, "근거: rag-docs concepts/access-control, rag-platform 08 · Access, 랜딩 체크리스트 02. 권한 단위는 KB이며 문서 단위 ACL은 제품 문서에 없음 → 'ACL' 표현 사용하지 않음. OTP·이벤트 연동은 GitOps Platform(Keycloak SPI) 기능.");
}

// =========================================================================
// PART 03 검색 품질 및 연동
// =========================================================================
part("검색 품질 및 연동");

// 9. 문서 수집 및 검색 품질 확보 방안
{
  const s = content("PART 03 · 검색 품질 및 연동", "문서 수집 및 검색 품질 확보 방안", "수집부터 응답까지 단계별 품질 확보 장치");
  const st = [["01 수집", "업로드 · 웹\nConfluence · GitHub"], ["02 정제", "검증 · 파싱\n중복 제거 · 청킹"], ["03 인덱싱", "Dense · Sparse 임베딩\nQdrant 저장"], ["04 검색", "하이브리드 · RRF\n리랭킹"], ["05 응답", "출처 · 점수\n지연시간 제공"]];
  const bw = 2.1, gap = 0.375;
  st.forEach(([t, d], i) => {
    const x = MX + i * (bw + gap), y = 2.1;
    s.addShape(pres.ShapeType.roundRect, { x, y, w: bw, h: 1.45, rectRadius: 0.08, fill: { color: i === 3 ? TEAL : WHITE }, line: { color: i === 3 ? TEAL : LINE, width: 0.75 }, objectName: "step" });
    txt(s, t, x + 0.15, y + 0.16, bw - 0.3, 0.35, { fontSize: 16, bold: true, color: i === 3 ? WHITE : INK });
    txt(s, d, x + 0.15, y + 0.6, bw - 0.3, 0.8, { fontSize: 13, color: i === 3 ? WHITE : SLATE });
    if (i < st.length - 1) arrowRight(s, x + bw + 0.045, y + 0.6, 0.285);
  });
  const cards = [
    ["증분 동기화", "ETag·git blob SHA가 동일하면 재처리 생략, 변경분만 재인덱싱"],
    ["중복 문서 제거", "해시(SHA-256·SimHash), MinHash 유사도, 청크 유사도의 단계별 판정"],
    ["하이브리드 검색", "의미(Dense)와 키워드(Sparse) 결합, alpha로 가중치 조절, 요청별 top_k·min_score 조정"],
    ["장애 격리", "문서 단위 큐 처리로 실패 전파 차단, 개별 재인덱싱, 리랭킹 장애 시 기본 순위로 전환"],
  ];
  cards.forEach(([t, d], i) => {
    const x = MX + (i % 2) * 6.1, y = 3.85 + Math.floor(i / 2) * 1.4, w = 5.9, h = 1.25;
    card(s, x, y, w, h);
    txt(s, t, x + 0.28, y + 0.15, w - 0.56, 0.3, { fontSize: 16, bold: true, color: TEALD });
    txt(s, d, x + 0.28, y + 0.52, w - 0.56, 0.7, { fontSize: 14, color: SLATE });
  });
  NOTE(s, "근거: rag-platform 05·06·03(설계 원칙). 'p.3' 같은 페이지 단위 인용은 제품 문서에 근거가 없어 '출처·점수·지연시간'으로 표기.");
}

// 10. 연동 인터페이스 및 데이터 소스
{
  const s = content("PART 03 · 검색 품질 및 연동", "연동 인터페이스 및 데이터 소스", "하나의 검색 계층을 REST API·MCP·CLI로 공급");
  const y = 2.1, h = 3.4;
  // 좌 소스
  card(s, MX, y, 3.8, h);
  txt(s, "데이터 소스", MX + 0.28, y + 0.2, 3.2, 0.3, { fontSize: 13, bold: true, color: TEALD });
  bullets(s, ["파일 업로드: PDF · Word · 한글(HWP) · 마크다운", "커넥터: 웹 · Confluence · GitHub", "Cron 기반 자동 재인덱싱"], MX + 0.28, y + 0.7, 3.3, 2.6, { gap: 14, size: 15 });
  arrowRight(s, MX + 3.9, y + 1.5, 0.35);
  // 중 허브
  s.addShape(pres.ShapeType.roundRect, { x: MX + 4.35, y, w: 3.3, h, rectRadius: 0.08, fill: { color: INK }, line: { type: "none" }, objectName: "hub" });
  txt(s, "RAG Platform", MX + 4.35, y + 0.55, 3.3, 0.45, { fontSize: 22, bold: true, color: WHITE, align: "center" });
  txt(s, "수집 · 인덱싱 · 하이브리드 검색\n권한 판정", MX + 4.55, y + 1.2, 2.9, 0.8, { fontSize: 14, color: "CBD5E1", align: "center" });
  chip(s, "Core: 오픈소스(MIT)", MX + 4.95, y + 2.3, 2.1, 0.34, { fill: TEAL, color: WHITE });
  chip(s, "Enterprise: 인증·권한", MX + 4.95, y + 2.75, 2.1, 0.34, { fill: "134E4A", color: TEALL });
  arrowRight(s, MX + 7.75, y + 1.5, 0.35);
  // 우 인터페이스
  card(s, MX + 8.2, y, 3.8, h);
  txt(s, "활용 인터페이스", MX + 8.48, y + 0.2, 3.2, 0.3, { fontSize: 13, bold: true, color: TEALD });
  bullets(s, ["REST API (Swagger UI 제공)", "MCP 서버 (streamable HTTP)", "CLI (기동·인제스트·검색)"], MX + 8.48, y + 0.7, 3.3, 2.6, { gap: 14, size: 15 });
  // 하단 사례
  card(s, MX, 5.75, CW, 0.95, { fill: TINT, line: "BFE5DF" });
  txt(s, "연동 사례", MX + 0.28, 5.9, 1.4, 0.3, { fontSize: 14, bold: true, color: TEALD });
  txt(s, "LibreChat이 MCP로 검색 도구를 직접 호출하여 KB 문서 기반 답변을 생성하고, 해당 호출을 Langfuse·Grafana에서 관측하는 End-to-End 구성", MX + 1.7, 5.88, 10.0, 0.7, { fontSize: 14, color: INK });
  NOTE(s, "근거: rag-platform 07 · Interface, 05 · Ingest. 챗 UI·워크플로 빌더는 제품에 내장되지 않음(검색 계층 제공).");
}

// 11. 제품 에디션 구성
{
  const s = content("PART 03 · 검색 품질 및 연동", "제품 에디션 구성 (Core 및 Enterprise)", "동일 아키텍처 기반의 단계적 확장 구조");
  table(s, [
    ["구분", "Core (rag-api)", "Enterprise (rag-ent-api)"],
    ["API 구성", "인제스트 파이프라인 · 하이브리드 검색 · 커넥터 · MCP 서버", "Core 위에 인증·권한 레이어 추가"],
    ["인증", "없음", "OIDC(Keycloak) Bearer JWT, SSO"],
    ["KB 접근 제어", "없음", "KB 단위 RBAC (viewer · editor · admin · owner)"],
    ["인제스트 확장", "—", "이미지 캡셔닝 · OCR 폴백 · 표 구조 보존 파싱 (선택 적용)"],
    ["소스·이미지 공개", "오픈소스 (MIT), 이미지·소스 공개", "이미지·소스 비공개"],
  ], MX, 2.1, CW, [2.4, 4.8, 4.8], { size: 14, rowH: [0.45, 0.72, 0.6, 0.6, 0.72, 0.6] });
  card(s, MX, 5.95, CW, 0.75, { fill: TINT, line: "BFE5DF" });
  txt(s, "관리 콘솔(rag-admin)은 두 에디션이 동일 빌드를 사용하며, 이미지·설정 변경만으로 Core에서 Enterprise로 전환합니다. 에디션별 라이선스·비용 조건은 범위에 따라 별도 협의합니다.", MX + 0.28, 6.0, CW - 0.56, 0.65, { fontSize: 14, color: INK, valign: "middle" });
  NOTE(s, "근거: rag-platform 04 · Product. 'Enterprise = 대규모 분산·HA' 표현은 제품 문서에 없어 삭제(HA는 k8s 구성에서 제공). 소스 비공개 조건 명시.");
}

// =========================================================================
// PART 04 운영 및 지원
// =========================================================================
part("운영 및 지원");

// 12. GitOps 기반 배포 체계
{
  const s = content("PART 04 · 운영 및 지원", "GitOps 기반 배포 체계", "Git을 단일 기준으로 하는 빌드·배포 자동화");
  const st = [["Commit", "소스·설정 변경"], ["Jenkins", "빌드·테스트"], ["Harbor", "이미지 저장소"], ["GitOps 저장소", "선언형 형상"], ["ArgoCD", "클러스터 자동 배포"]];
  const bw = 2.1, gap = 0.375;
  st.forEach(([t, d], i) => {
    const x = MX + i * (bw + gap), y = 2.1;
    s.addShape(pres.ShapeType.roundRect, { x, y, w: bw, h: 1.3, rectRadius: 0.08, fill: { color: i === 4 ? INK : WHITE }, line: { color: i === 4 ? INK : LINE, width: 0.75 }, objectName: "step" });
    txt(s, t, x + 0.15, y + 0.22, bw - 0.3, 0.35, { fontSize: 16, bold: true, color: i === 4 ? WHITE : INK });
    txt(s, d, x + 0.15, y + 0.7, bw - 0.3, 0.45, { fontSize: 13, color: i === 4 ? "CBD5E1" : SLATE });
    if (i < st.length - 1) arrowRight(s, x + bw + 0.045, y + 0.5, 0.285);
  });
  const cards = [
    ["이력 추적", "모든 변경의 Git 이력 보존 및 배포 이력 조회"],
    ["즉시 복구", "버전 기반 롤백으로 이전 정상 상태 복원"],
    ["시크릿 보호", "SOPS 암호화 상태로 Git 관리"],
    ["표준 배포 형식", "Helm · Kustomize 기반 구성 관리"],
  ];
  cards.forEach(([t, d], i) => {
    const w = 2.85, x = MX + i * (w + 0.2), y = 3.8, h = 1.9;
    card(s, x, y, w, h);
    badge(s, String(i + 1), x + 0.25, y + 0.25, 0.42, TEAL);
    txt(s, t, x + 0.25, y + 0.85, w - 0.5, 0.3, { fontSize: 16, bold: true });
    txt(s, d, x + 0.25, y + 1.2, w - 0.5, 0.65, { fontSize: 13, color: SLATE });
  });
  noteLine(s, "※ 폐쇄망 이미지 반입 절차(미러링 등)는 진단 단계에서 환경별로 설계", 6.0);
  NOTE(s, "근거: 랜딩 GitOps Platform 카드·체크리스트 03, cnap-docs. 'Harbor 스캔·이미지 서명'은 문서 근거 미확인으로 제외. 폐쇄망 반입 절차 문서화 필요.");
}

// 13. 운영·관측 및 백업·복구 체계
{
  const s = content("PART 04 · 운영 및 지원", "운영·관측 및 백업·복구 체계", "장애 지점 식별과 데이터 복구를 위한 표준 체계");
  const cols = [
    ["관측", ["Prometheus · Jaeger · Fluentd: 메트릭·트레이스·로그", "Langfuse: 검색·MCP 호출 분산 트레이싱", "Dagster UI: 문서별 인덱싱 실행 이력·실패 로그"]],
    ["백업·복구", ["Qdrant 컬렉션별 스냅샷 (원본에서 인덱스 재생성 가능)", "PostgreSQL(CNPG) HA·자동 장애 전환", "일 단위 자동 백업(MinIO)·WAL 아카이빙·시점 복구(PITR)"]],
    ["점검·인계", ["/health · /ready 헬스체크 (k8s 프로브 대응)", "Docker Compose · Kubernetes 배포 지원", "운영 매뉴얼·런북 인계 및 운영팀 교육"]],
  ];
  cols.forEach(([t, items], i) => {
    const x = MX + i * 4.1, w = 3.8, y = 2.1, h = 3.8;
    card(s, x, y, w, h);
    s.addShape(pres.ShapeType.roundRect, { x: x + 0.25, y: y + 0.25, w: 1.35, h: 0.36, rectRadius: 0.18, fill: { color: i === 1 ? POP : TEAL }, line: { type: "none" }, objectName: "tag" });
    txt(s, t, x + 0.25, y + 0.25, 1.35, 0.36, { fontSize: 13, bold: true, color: WHITE, align: "center", valign: "middle" });
    bullets(s, items, x + 0.25, y + 0.95, w - 0.5, h - 1.1, { gap: 16, size: 15 });
  });
  NOTE(s, "근거: rag-platform 09 · Operations, 랜딩 GitOps 카드, rag-docs 지원 정책.");
}

// 14. 기술지원 범위 및 응답 기준
{
  const s = content("PART 04 · 운영 및 지원", "기술지원 범위 및 응답 기준", "지원 범위, 심각도별 최초 응답 목표, 버전 지원 주기");
  // 좌
  const lx = MX, lw = 5.4;
  card(s, lx, 2.1, lw, 2.0);
  txt(s, "지원 범위 포함", lx + 0.28, 2.25, 4.5, 0.3, { fontSize: 13, bold: true, color: TEALD });
  bullets(s, ["제품 구성요소의 결함 수정·보안 패치", "설치·업그레이드·설정 기술 문의", "공식 문서 기준 운영 이슈 지원"], lx + 0.28, 2.65, lw - 0.56, 1.5, { gap: 6, size: 14 });
  card(s, lx, 4.25, lw, 1.95, { fill: POPT, line: "F5D9A8" });
  txt(s, "별도 계약 대상", lx + 0.28, 4.4, 4.5, 0.3, { fontSize: 13, bold: true, color: POP });
  bullets(s, ["고객 인프라 자체의 운영·장애", "외부 AI 서비스(임베딩·리랭킹)의 품질·장애", "커스텀 개발·데이터 마이그레이션 대행"], lx + 0.28, 4.8, lw - 0.56, 1.4, { gap: 6, size: 14 });
  // 우
  const rx = MX + 5.7;
  table(s, [
    ["심각도", "정의", "최초 응답 목표"],
    ["S1 긴급", "서비스 전면 중단·데이터 유실", "영업시간 4시간"],
    ["S2 높음", "핵심 기능 장애, 제한적 우회", "1영업일"],
    ["S3 보통", "일부 기능 이상, 우회 가능", "3영업일"],
    ["S4 낮음", "문의·개선 요청·문서 오류", "5영업일"],
  ], rx, 2.1, 6.3, [1.3, 3.3, 1.7], { size: 13, rowH: [0.42, 0.5, 0.5, 0.5, 0.5] });
  card(s, rx, 4.85, 6.3, 1.35, { fill: WHITE });
  bullets(s, ["버전 지원: 최신 MINOR와 직전 MINOR, 종료 6개월 전 고지", "정기 릴리스: 분기 1회 MINOR, 수시 PATCH", "지원 시간: 영업일 09:00~18:00 (KST)"], rx + 0.28, 5.0, 5.8, 1.15, { gap: 6, size: 13 });
  noteLine(s, "※ 최초 응답(접수 확인·초기 분석) 목표이며 해결 시한 보증이 아님. 해결 시한 보증·S1 시간 연장은 Enterprise 계약 옵션, 최종 조건은 계약 시 확정", 6.4);
  NOTE(s, "근거: rag-docs support/support-policy (사업 측 최종 확정 전 '작업중 문서'로 표기됨). 제안서 제출 전 확정값으로 교체 필요.");
}

// =========================================================================
// PART 05 도입 절차
// =========================================================================
part("도입 절차");

// 15. 도입 절차 및 추진 일정
{
  const s = content("PART 05 · 도입 절차", "도입 절차 및 추진 일정", "진단부터 기술지원까지 5단계와 고객 참여 사항");
  const ph = [
    ["01", "진단", "1~2주", "현행 환경·보안 요건 파악", "아키텍처 제안서", "보안 요건·문서 현황 공유"],
    ["02", "PoC", "2~4주", "핵심 시나리오 1건 검증", "동작 데모·검증 결과", "샘플 문서·담당자 지정"],
    ["03", "구축", "4~8주", "온프렘 설치, 인증·관측 연동", "운영 환경·설치 문서", "인프라 제공·IdP 연동 협조"],
    ["04", "교육·인수", "1~2주", "운영팀 교육, 장애 대응 인수", "교육 자료·런북", "운영팀 교육 참석"],
    ["05", "기술지원", "월 단위", "장애 대응·업그레이드·튜닝", "정기 점검 리포트", "이슈 접수·정기 점검 협의"],
  ];
  const w = 2.2, gap = 0.25;
  ph.forEach(([n, t, d, act, out, cust], i) => {
    const x = MX + i * (w + gap), y = 2.1, h = 4.0;
    card(s, x, y, w, h);
    badge(s, n, x + 0.2, y + 0.2, 0.44, i === 4 ? POP : TEAL);
    txt(s, t, x + 0.75, y + 0.2, w - 0.9, 0.3, { fontSize: 17, bold: true });
    txt(s, d, x + 0.75, y + 0.52, w - 0.9, 0.28, { fontSize: 13, bold: true, color: i === 4 ? POP : TEALD });
    txt(s, "수행", x + 0.2, y + 1.05, w - 0.4, 0.25, { fontSize: 12, bold: true, color: MUTE });
    txt(s, act, x + 0.2, y + 1.32, w - 0.4, 0.7, { fontSize: 14 });
    txt(s, "산출물", x + 0.2, y + 2.1, w - 0.4, 0.25, { fontSize: 12, bold: true, color: MUTE });
    txt(s, out, x + 0.2, y + 2.37, w - 0.4, 0.55, { fontSize: 14 });
    txt(s, "고객 참여", x + 0.2, y + 3.0, w - 0.4, 0.25, { fontSize: 12, bold: true, color: POP });
    txt(s, cust, x + 0.2, y + 3.27, w - 0.4, 0.65, { fontSize: 14 });
    if (i < ph.length - 1) arrowRight(s, x + w - 0.02, y + 0.3, 0.27);
  });
  noteLine(s, "※ 진단~인수 합계 8~16주, 환경·범위에 따라 변동되며 진단 단계에서 일정과 범위를 확정", 6.3);
  NOTE(s, "근거: cnapcloud.com 구축·지원 페이지 및 랜딩 PROCESS(사업 측 '가안' TODO). 고객 참여 사항은 제안 추가분.");
}

// 16. PoC 범위 및 성공 기준
{
  const s = content("PART 05 · 도입 절차", "PoC 범위 및 성공 기준", "본 구축 전 실제 문서와 환경 기준의 검증");
  // 좌
  const lx = MX, lw = 4.2;
  card(s, lx, 2.1, lw, 3.15);
  txt(s, "고객 준비 항목", lx + 0.28, 2.28, lw - 0.56, 0.3, { fontSize: 13, bold: true, color: POP });
  bullets(s, ["문서 샘플: 종류·규모·보안 등급", "연동 대상: 챗 앱·SSO IdP", "인프라: 폐쇄망·GPU 메모리 구성", "배포 방식: 기존 CI/CD 연계 여부"], lx + 0.28, 2.75, lw - 0.56, 2.5, { gap: 12, size: 15 });
  // 우 표
  const rx = MX + 4.5;
  table(s, [
    ["평가 영역", "측정 방법", "판정 기준"],
    ["검색 품질", "고객 실문서 기반 질의 세트의 결과 적합도 평가", "착수 시 정량 기준 합의"],
    ["연동", "챗 앱·MCP 표준 연결 시연", "시나리오 통과"],
    ["보안·권한", "사내 처리 경로, KB 권한 격리 점검", "점검 항목 충족"],
    ["운영성", "배포·롤백, 관측·복구 시연", "시나리오 통과"],
  ], rx, 2.1, 7.5, [1.6, 3.9, 2.0], { size: 13, rowH: [0.42, 0.75, 0.6, 0.6, 0.6] });
  // 산출물
  card(s, MX, 5.6, CW, 0.85, { fill: TINT, line: "BFE5DF" });
  txt(s, "PoC 산출물", MX + 0.28, 5.6, 1.8, 0.85, { fontSize: 14, bold: true, color: TEALD, valign: "middle" });
  txt(s, "품질 리포트(실문서 검색 정확도) · 연동 데모(챗·MCP) · 보안 검증 결과 · 본 구축 범위 및 견적", MX + 2.1, 5.6, 9.6, 0.85, { fontSize: 14, valign: "middle" });
  NOTE(s, "개편안 핵심: 기존 PoC 슬라이드는 산출물만 나열 → 평가 영역·측정 방법·판정 기준 구조로 변경. 정량 목표값은 고객 문서 특성을 반영해 착수 시 합의.");
}

// 17. 알려진 제약 사항 및 대응 방안
{
  const s = content("PART 05 · 도입 절차", "알려진 제약 사항 및 대응 방안", "사전 공개 항목과 표준 대응 방법");
  table(s, [
    ["제약 사항", "영향", "표준 대응"],
    ["운영 배포는 Dagster 모드 사용 필요 (경량 모드는 평가·개발용)", "경량 모드에서는 실행 중 인제스트 작업을 중단할 수 없음", "운영 환경은 Dagster 모드(기본값)로 배포"],
    ["유사 문서의 동시 대량 업로드", "중복 감지 누락 가능 (개선 예정)", "대량 초기 적재는 배치 단위 순차 업로드"],
    ["리랭킹 외부 API 장애", "기본 순위(RRF)로 자동 전환되며 검색은 성공", "응답의 rerank_fallback 필드 모니터링"],
    ["(Enterprise) 관리 콘솔 새로고침", "SSO 재인증 발생 (토큰을 메모리에만 보관하는 설계)", "IdP 세션 유지 시 자동 통과"],
  ], MX, 2.1, CW, [3.9, 4.1, 4.0], { size: 14, rowH: [0.45, 1.0, 0.85, 0.85, 1.0] });
  noteLine(s, "※ 출처: RAG Platform 기술 문서 '제약 사항'. 버전 업데이트에 따라 갱신되며, 개선 예정 항목은 로드맵 일정에 따름", 6.45);
  NOTE(s, "근거: rag-docs support/known-limitations. 도입 신뢰도를 높이기 위해 선제 공개.");
}

// 18. 다음 단계 및 문의 (마감)
{
  part("마무리");
  const s = pres.addSlide({ masterName: "CLOSING", sectionTitle: sec });
  [[8.9, 3.9, 6.0], [9.8, 4.8, 4.2]].forEach(([x, y, d], i) =>
    s.addShape(pres.ShapeType.ellipse, { x, y, w: d, h: d, fill: { type: "none" }, line: { color: TEAL, width: 1.25, transparency: i === 0 ? 70 : 45 }, objectName: "motif" })
  );
  txt(s, "NEXT STEP", MX, 0.7, 6, 0.3, { fontSize: 14, bold: true, color: TEALL });
  txt(s, "다음 단계 및 문의", MX, 1.1, 10, 0.7, { fontSize: 32, bold: true, color: WHITE });
  const st = [["현황 공유", "보유 문서, 인프라, 보안 요건 전달"], ["진단·범위 확정", "구성안과 PoC 범위·일정 합의"], ["PoC 착수", "실제 문서 기준 검증 개시"]];
  st.forEach(([t, d], i) => {
    const y = 2.35 + i * 1.15;
    badge(s, String(i + 1), MX, y + 0.08, 0.5);
    txt(s, t, MX + 0.8, y, 5.5, 0.38, { fontSize: 20, bold: true, color: WHITE });
    txt(s, d, MX + 0.8, y + 0.44, 5.5, 0.35, { fontSize: 14, color: "CBD5E1" });
  });
  const ch = [["기술 문의", "cnapcloud.com/contact"], ["제품 소개·데모", "cnapcloud.com"], ["기술 문서", "rag-docs.cnapcloud.com"], ["설치 가이드", "cnap-docs.cnapcloud.com"]];
  s.addShape(pres.ShapeType.roundRect, { x: 7.1, y: 2.35, w: 5.55, h: 3.7, rectRadius: 0.08, fill: { color: "1E293B" }, line: { type: "none" }, objectName: "panel" });
  ch.forEach(([t, u], i) => {
    const y = 2.65 + i * 0.88;
    txt(s, t, 7.45, y, 4.9, 0.28, { fontSize: 12, bold: true, color: TEALL });
    txt(s, u, 7.45, y + 0.3, 4.9, 0.4, { fontSize: 18, bold: true, color: WHITE });
  });
  txt(s, "사내 문서가 검색 가능한 지식이 됩니다.", MX, 6.55, 8, 0.35, { fontSize: 14, color: "94A3B8" });
  NOTE(s, "연락처: 개인 메일 대신 사이트 문의 채널로 통일. 담당자 연락처는 제출 시 업무용 주소로 추가.");
}

// 19. 부록
{
  part("부록");
  const s = content("APPENDIX", "기술 구성요소 목록", "제안 대상 플랫폼의 구성요소 및 연동 참조 구성");
  const groups = [
    ["RAG Platform", [["애플리케이션", "rag-admin · rag-api (Core) · rag-ent-api (Enterprise)"], ["저장소", "Qdrant · PostgreSQL · Redis · MinIO"], ["파이프라인·임베딩", "Dagster · Ollama(로컬) 또는 OpenAI"], ["인증", "Keycloak (OIDC)"]]],
    ["GitOps Platform", [["CI/CD", "Jenkins · Harbor · ArgoCD · SonarQube"], ["인증·게이트웨이", "Keycloak · OAuth2 Proxy · Kong"], ["데이터·메시징", "PostgreSQL · Redis · OpenSearch · MinIO · Kafka · RabbitMQ"], ["관측·보안", "Prometheus · Jaeger · Fluentd · SOPS · cert-manager"]]],
  ];
  groups.forEach(([t, rows], gi) => {
    const x = MX + gi * 6.1, w = 5.9, y = 2.1;
    card(s, x, y, w, 3.5);
    txt(s, t, x + 0.28, y + 0.2, w - 0.56, 0.35, { fontSize: 18, bold: true, color: gi === 0 ? TEALD : INK });
    rows.forEach(([k, v], i) => {
      const ry = y + 0.8 + i * 0.66;
      txt(s, k, x + 0.28, ry, 1.75, 0.55, { fontSize: 13, bold: true, color: MUTE });
      txt(s, v, x + 2.05, ry, w - 2.3, 0.6, { fontSize: 14 });
    });
  });
  card(s, MX, 5.85, CW, 0.8, { fill: TINT, line: "BFE5DF" });
  txt(s, "연동 참조 구성", MX + 0.28, 6.0, 1.9, 0.3, { fontSize: 14, bold: true, color: TEALD });
  txt(s, "LibreChat(챗 UI) · LiteLLM(모델 게이트웨이) · vLLM(로컬 추론) · Langfuse(관측)\n연동 대상이며 제안 범위는 진단 단계에서 확정", MX + 2.2, 5.98, 9.5, 0.6, { fontSize: 13 });
  NOTE(s, "근거: rag-platform 아키텍처, cnap-docs GitOps 설치 가이드 구성.");
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("written", OUT);
})();
