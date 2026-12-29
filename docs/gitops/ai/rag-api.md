---
title: "RAG API"
sidebar_position: 4
---

지식베이스 관리, 문서 업로드, 검색, MCP 도구를 제공하는 API 와 관리 화면(`rag-admin`)입니다.

- **버전**: `rag-ent-api`, `rag-admin` `latest` (ghcr.io, Kargo 가 digest 로 고정)
- **네임스페이스**: `ai`
- **접속 URL**: `https://rag-admin.cnapcloud.com`
- **의존성**: [Redis HA](../data/redis-ha.md), [MinIO](../data/minio.md), [CNPG Cluster](../data/cnpg-cluster.md), [Keycloak](../identity/keycloak.md), [Mailpit](../demo/mailpit.md), [Qdrant](../data/qdrant.md), [LiteLLM](litellm.md)

---

## 1. 개요

업로드한 문서는 MinIO 에 저장되고, Redis 큐 `rag:upload:queue` 를 거쳐 [Dagster](dagster.md) 가 색인합니다. API 는 클러스터 내부용이며, 외부에는 `rag-admin` 과 다운로드 경로(`chat.cnapcloud.com/api/downloads`)만 노출합니다. LibreChat 은 `/mcp` 로 검색 도구를 사용합니다.

---

## 2. 사전 요구사항

- 위 의존 모듈 설치 완료. 설치 후 LiteLLM `make register-keys` 실행 (ArgoCD 는 `litellm-keys` 앱)
- **도구**: `sops`
- **DNS**: `rag-admin.cnapcloud.com`, `chat.cnapcloud.com` 등록

---

## 3. 디렉터리 구조

```
modules/ai/rag-api/
├── Makefile                             # preview / apply / delete
└── kustomize/
    ├── base/resources/                  # API 와 rag-admin
    └── overlays/dev/
        ├── configmaps/
        │   ├── settings.yaml            # 서비스 설정 (비밀값 없음)
        │   └── admin-ui.yaml            # rag-admin 환경변수
        └── secrets/sops/
            ├── rag-api-credentials.enc.env  # 모든 비밀값
            └── ghcr-pull-token.enc.json     # 이미지 pull 토큰
```

---

## 4. 사전 설정

### 4.1 설정과 비밀값

일반 설정은 `configmaps/settings.yaml` 을 직접 고칩니다. 비밀값은 `rag-api-credentials` 에만 두며 환경변수로 주입됩니다. `POSTGRES_PASSWORD` 는 `rag_api` 계정의 비밀번호입니다.

**주의**: `POSTGRES_USER` 를 `postgres` 로 지정하지 않습니다. 테이블 소유자가 `postgres` 가 되어 Dagster 가 읽지 못합니다.

```bash
sops modules/ai/rag-api/kustomize/overlays/dev/secrets/sops/rag-api-credentials.enc.env
```

### 4.2 이미지 pull 토큰

`ghcr-pull-token` 은 이 모듈이 만들며 Dagster 도 함께 사용합니다. 그래서 Dagster 보다 먼저 설치합니다.

### 4.3 이미지

`rag-ent-api`, `rag-admin` 은 `ghcr.io/cnapcloud` 의 `latest` 를 씁니다. `latest` 가 바뀌면 Kargo 가 digest 를 `main` 에 커밋해 `rag-api` 와 Dagster 에 함께 승격합니다 ([Kargo](../cicd/kargo.md)).

- Harbor 가 없어도 설치 가능
- Jenkins 의 `rag-ent-api` 빌드는 Harbor 에 올리며 배포에는 쓰지 않음

---

## 5. 배포

```bash
make preview
make apply
```

---

## 6. 설치 후 검증

### 6.1 의존 서비스 연결

```bash
kubectl -n ai exec deploy/rag-api -- python -c \
  'import urllib.request;print(urllib.request.urlopen("http://127.0.0.1:8000/ready",timeout=30).read().decode())'
```

`status` 가 `ready` 이고 `qdrant`, `redis`, `postgres`, `s3`, `openai` 가 모두 `true` 여야 합니다.

### 6.2 색인과 검색

Dagster 설치 후 `rag-admin` 에서 문서를 업로드합니다. 상태가 `indexed` 가 되고 검색 결과에 나오면 정상입니다.

---

## 7. Troubleshooting

### 7.1 문서가 `pending` 에서 멈춤

**증상**: 업로드는 성공했지만 Dagster run Pod 가 생기지 않음

**원인**: Dagster 의 `event_queue_sensor` 가 큐에서 이벤트를 꺼낸 뒤 실패. DB 권한 오류(`permission denied for table documents`)처럼 연결 오류가 아닌 예외는 이벤트가 큐로 돌아가지 않음

**해결**: Dagster 화면의 sensor tick 에서 오류를 확인해 고친 뒤, `rag-admin` 에서 해당 문서를 다시 색인합니다.

### 7.2 `permission denied for table documents`

**원인**: 테이블 소유자가 `rag_api` 가 아님

**해결**:

```bash
kubectl -n data exec -i pg-cluster-1 -c postgres -- psql -d rag_api <<'SQL'
SELECT format('ALTER TABLE public.%I OWNER TO rag_api', tablename)
FROM pg_tables WHERE schemaname='public' \gexec
SQL
```
