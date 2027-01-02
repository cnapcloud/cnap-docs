---
title: "LibreChat"
sidebar_position: 6
---

Keycloak 계정으로 로그인해 사용하는 채팅 화면입니다.

- **버전**: `v0.9.0-patch-02` (`cnapcloud/librechat`)
- **Helm Chart 버전**: `3.2.7`
- **네임스페이스**: `ai`
- **접속 URL**: `https://chat.cnapcloud.com`, `https://chat-admin.cnapcloud.com` (관리 화면)
- **의존성**: [Redis HA](../data/redis-ha.md), [Keycloak](../identity/keycloak.md), [Mailpit](../demo/mailpit.md), [MongoDB](../data/mongodb.md), [Langfuse](langfuse.md), [LiteLLM](litellm.md), [RAG API](rag-api.md)

---

## 1. 개요

함께 설치되는 구성 요소는 다음과 같습니다.

| 구성 요소 | 역할 |
|------|------|
| `librechat-rag-api`, `postgresql`(pgvector) | 첨부 파일 검색. 임베딩은 LiteLLM 의 `bge-m3` |
| `meilisearch` | 대화 검색 |
| `searxng` | 웹 검색 |
| `kubernetes-mcp-server` | 클러스터 조회 도구 (`view` 권한) |
| `librechat-exporter` | 사용자, 대화, 도구 사용 지표. Grafana 의 **LibreChat / Usage** 에 표시 |
| `admin-panel` | 관리 화면 |

로그인은 Keycloak 으로만 하며, 접속, 세션 만료, 로그아웃 시 모두 Keycloak 로그인 화면으로 이동합니다.

- `editor`, `viewer` 그룹: 로그인 허용
- `admin` 그룹: 관리자 권한. 로그인하려면 `editor` 나 `viewer` 에도 포함

권한, Agent, MCP 서버의 자세한 설정은 `modules/ai/librechat/readme.md` 에 있습니다.

---

## 2. 사전 요구사항

- 위 의존 모듈 설치 완료. LiteLLM 의 virtual key 는 함께 배포하는 `litellm-keys` Job 이 등록
- **도구**: `sops`
- **StorageClass**: `local-path`
- **DNS**: `chat.cnapcloud.com`, `chat-admin.cnapcloud.com` 등록

---

## 3. 디렉터리 구조

```
modules/ai/librechat/
├── Makefile                             # pull / preview / apply / register-keys / delete
├── docker/patches/                      # 패치 이미지 빌드
└── kustomize/
    ├── base/
    │   ├── dashboards/                  # Grafana 대시보드
    │   ├── resources/                   # admin, searxng, exporter, 정리 CronJob
    │   └── secrets/sops/                # admin, meilisearch, pgvector 시크릿
    └── overlays/dev/
        ├── configmaps/librechat-config.yaml # 모델, MCP, 웹 검색
        ├── helm/values-dev.yaml             # SSO, 메일, 저장소
        ├── resources/k8s-mcp.yaml           # Kubernetes MCP 서버
        └── secrets/sops/                    # DB 접속, SSO, virtual key, exporter
```

---

## 4. 사전 설정

- `librechat-credentials`: `MONGO_URI`, `REDIS_URI`, `OPENID_CLIENT_SECRET`, `LITELLM_API_KEY`, Langfuse 키
- `librechat-rag-env`: `JWT_SECRET` 은 `librechat-credentials` 와 같은 값, `RAG_OPENAI_API_KEY` 는 `LITELLM_API_KEY` 와 같은 값
- `TAVILY_API_KEY`: [Tavily](https://app.tavily.com) 에서 발급받은 키(`tvly-...`). 없으면 웹 검색이 본문을 가져오지 못함. `setup/envs/<환경>/secrets.enc.yaml` 의 `tavily.api-key` 에도 같은 값 기록

---

## 5. 배포

```bash
make preview
make apply
```

새 버전은 기존 Pod 를 내린 뒤 시작하므로(`Recreate`) 배포 중 잠시 접속할 수 없습니다.

---

## 6. 설치 후 검증

1. `https://chat.cnapcloud.com` 접속 → Keycloak 로그인 → `qwen4-35b` 에 질문해 응답 확인
2. 위 대화가 Langfuse 의 **Traces** 에 표시
3. **파일 검색용 업로드** 로 파일을 첨부하고 내용을 질문해 답변 확인
4. 웹 검색이 필요한 질문을 해 출처가 있는 답변 확인
5. 입력창의 **+** 에서 `지식검색`(`rag` MCP 서버), `kubernetes` 선택 가능
6. 로그아웃하면 Keycloak 로그인 화면으로 이동

---

## 7. 운영

### 7.1 대화 자동 삭제

CronJob 이 매주 일요일 03:00 에 90일이 지난 대화를 삭제합니다. 보관할 대화는 화면에서 보관 처리합니다.

### 7.2 버전 변경

1. `docker/patches/` 에서 이미지를 빌드하고 푸시 (절차와 패치 내역은 같은 폴더의 `PATCHES.md`)
2. `Makefile` 의 차트 버전을 바꾸고 `make pull`
3. `values-dev.yaml` 의 `image.tag` 변경
4. [MongoDB 백업](../data/mongodb.md#71-백업과-복구) 후 배포하고 6장 검증

### 7.3 백업

대화와 사용자는 [MongoDB](../data/mongodb.md#7-운영) 백업에 포함됩니다. 첨부 파일의 벡터(pgvector)와 이미지 볼륨은 `local-path` 에만 있습니다.

---

## 8. Troubleshooting

### 8.1 파일 첨부 검색 실패

**원인**: LiteLLM 의 librechat virtual key 에 `bge-m3` 가 허용되지 않았거나 `RAG_OPENAI_API_KEY` 값이 다름

**해결**: `make register-keys` 를 실행합니다.

### 8.2 MCP 도구가 보이지 않음

**원인**: `librechat-config.yaml` 의 `mcpSettings.allowedAddresses` 에 주소가 없거나 NetworkPolicy 가 차단

### 8.3 웹 검색 실패

| LibreChat 로그 | 원인과 해결 |
|------|------|
| `SSRF protection: ... blocked address` | `librechat-config.yaml` 의 `webSearch.allowedAddresses` 에 SearXNG, LiteLLM 주소 추가 |
| `reasons={http_401` | `TAVILY_API_KEY` 가 올바르지 않음 |

### 8.4 로그인 후 오류 화면: 그룹 없음

**증상**: LibreChat 로그에 `You must have one of: "editor", "viewer" role to log in`

**해결**: Keycloak 에서 사용자를 `editor` 나 `viewer` 그룹에 넣습니다. 그룹이 있는데도 실패하면 `OPENID_REQUIRED_ROLE_TOKEN_KIND` 가 `id` 인지 확인합니다.

### 8.5 로그인 후 오류 화면: 계정 불일치

**증상**: LibreChat 로그에 `Rejected email fallback ... stored openidId does not match token sub`

**원인**: Keycloak 사용자를 지우고 같은 이메일로 다시 만들었거나 realm 을 새로 만들어, LibreChat DB 의 `openidId` 가 토큰의 `sub` 와 다름

**해결**: MongoDB `LibreChat` DB 의 해당 사용자 문서를 확인하고 `openidId` 를 새 값으로 고칩니다. 대화를 남길 필요가 없으면 사용자 문서를 삭제합니다.

---

## 9. 제거

```bash
make delete
```

**주의**: 이미지와 `meilisearch` 의 PVC 를 함께 삭제합니다. pgvector 의 PVC(`data-librechat-postgresql-0`)와 MongoDB 의 `LibreChat` DB 는 남습니다.
