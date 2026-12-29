---
title: "LibreChat"
sidebar_position: 6
---

Keycloak 계정으로 로그인해 사용하는 채팅 화면입니다.

- **버전**: `v0.8.7-patch-10` (`cnapcloud/librechat`)
- **Helm Chart 버전**: `2.0.5`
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
| `librechat-exporter` | Prometheus 지표 |
| `admin-panel` | 관리 화면 |

로그인은 Keycloak 의 `editor`, `viewer` 그룹만 허용하며 `admin` 그룹은 관리자 권한을 받습니다.

---

## 2. 사전 요구사항

- 위 의존 모듈 설치 완료. 설치 후 LiteLLM `make register-keys` 실행 (ArgoCD 는 `litellm-keys` 앱)
- **도구**: `sops`
- **StorageClass**: `local-path`
- **DNS**: `chat.cnapcloud.com`, `chat-admin.cnapcloud.com` 등록

---

## 3. 디렉터리 구조

```
modules/ai/librechat/
├── Makefile                             # pull / preview / apply / delete
├── docker/patches/                      # 패치 이미지 빌드
└── kustomize/
    ├── base/
    │   ├── dashboards/                  # Grafana 대시보드
    │   ├── resources/                   # admin, searxng, exporter, 정리 CronJob
    │   └── secrets/sops/                # admin, meilisearch, pgvector 비밀값
    └── overlays/dev/
        ├── configmaps/librechat-config.yaml # 모델, MCP, 웹 검색
        ├── helm/values-dev.yaml             # SSO, 메일, 저장소
        ├── resources/k8s-mcp.yaml           # Kubernetes MCP 서버
        └── secrets/sops/                    # DB 접속, SSO, virtual key
```

---

## 4. 사전 설정

- `librechat-credentials`: `MONGO_URI`, `REDIS_URI`, `OPENID_CLIENT_SECRET`, `LITELLM_API_KEY`, Langfuse 키
- `librechat-rag-env`: `JWT_SECRET` 은 `librechat-credentials` 와 같은 값, `RAG_OPENAI_API_KEY` 는 `LITELLM_API_KEY` 와 같은 값
- `TAVILY_API_KEY`: 실제 키를 넣어야 웹 검색의 본문 수집이 동작

---

## 5. 배포

```bash
make preview
make apply
```

---

## 6. 설치 후 검증

1. `https://chat.cnapcloud.com` 접속 → Keycloak 로그인 → `qwen4-35b` 에 질문해 응답 확인
2. 위 대화가 Langfuse 의 **Traces** 에 표시
3. 파일을 첨부하고 파일 내용을 질문해 답변 확인
4. 도구 목록에서 `rag`, `kubernetes` 선택 가능

---

## 7. 운영

### 7.1 대화 자동 삭제

CronJob 이 매주 일요일 03:00 에 90일이 지난 대화를 삭제합니다. 보관할 대화는 화면에서 보관 처리합니다.

### 7.2 백업

대화와 사용자는 [MongoDB](../data/mongodb.md#7-운영) 백업에 포함됩니다. 첨부 파일의 벡터(pgvector)와 이미지 볼륨은 `local-path` 에만 있습니다.

---

## 8. Troubleshooting

### 8.1 파일 첨부 검색 실패

**원인**: LiteLLM 의 librechat virtual key 에 `bge-m3` 가 허용되지 않았거나 `RAG_OPENAI_API_KEY` 값이 다름

**해결**: `make -C ../litellm register-keys` 를 실행합니다.

### 8.2 MCP 도구가 보이지 않음

**원인**: `librechat-config.yaml` 의 `mcpSettings.allowedAddresses` 에 주소가 없거나 NetworkPolicy 가 차단

---

### 8.3 로그인하면 `/login` 으로 되돌아옴

**증상**: LibreChat 로그에 `Rejected email fallback ... stored openidId does not match token sub`

**원인**: Keycloak 사용자를 지우고 같은 이메일로 다시 만들었거나 realm 을 새로 만들어, LibreChat DB 의 `openidId` 가 토큰의 `sub` 와 다름

**해결**: MongoDB `LibreChat` DB 의 해당 사용자 문서를 확인하고 `openidId` 를 새 값으로 고칩니다. 대화를 남길 필요가 없으면 사용자 문서를 삭제합니다.

---

## 9. 제거

**주의**: `make delete` 는 이미지 볼륨 PVC 를 함께 삭제합니다. StatefulSet 의 PVC(pgvector, meilisearch)는 남습니다.
