---
title: "Dagster"
sidebar_position: 5
---

업로드한 문서를 파싱, 분할, 임베딩해 Qdrant 에 저장하는 RAG 색인 파이프라인입니다.

- **버전**: `1.13.8`
- **Helm Chart 버전**: `1.13.8` (dagster/dagster)
- **네임스페이스**: `ai`
- **접속 URL**: `https://dagster.cnapcloud.com` (읽기 전용), `https://dagster-admin.cnapcloud.com` (`admin` 그룹)
- **의존성**: [OAuth2 Proxy](../edge/oauth2-proxy.md), [LiteLLM](litellm.md), [RAG API](rag-api.md)

---

## 1. 개요

code location `dag-rag-api` 의 `event_queue_sensor` 가 Redis 큐를 확인하고, 문서마다 run Pod 를 만듭니다. run Pod 는 Job 이 끝나고 30분 뒤 삭제됩니다. 쓰기 가능한 화면은 `admin` 그룹만 접속할 수 있습니다.

---

## 2. 사전 요구사항

- [RAG API](rag-api.md) 설치 완료 (`ghcr-pull-token` 생성)
- **도구**: `sops`
- **DNS**: `dagster.cnapcloud.com`, `dagster-admin.cnapcloud.com` 등록
- **리소스**: run Pod 의 memory limit 은 `4Gi`. 워커 한 대에 이만큼의 여유가 필요

---

## 3. 디렉터리 구조

```
modules/ai/dagster/
├── Makefile                             # pull / preview / apply / delete
├── Dockerfile                           # cnapcloud/dagster 이미지
├── TROUBLESHOOTING.md                   # 성능 조정 이력
└── kustomize/
    ├── base/helm/dagster/               # make pull 로 받는 Helm Chart
    └── overlays/dev/
        ├── configmaps/
        │   ├── settings.yaml            # 파이프라인 설정 (비밀값 없음)
        │   └── kiwi_user_words.tsv      # 형태소 분석 사용자 사전
        ├── helm/values-dev.yaml         # run launcher, 리소스, code location
        ├── resources/dagster-ingress.yaml   # 읽기 전용, 관리자 Ingress
        └── secrets/sops/
            ├── rag-api-credentials.enc.env  # RAG 비밀값
            └── postgres-secret.enc.env      # Dagster DB 비밀번호
```

---

## 4. 사전 설정

`rag-api-credentials` 는 [RAG API](rag-api.md) 의 파일과 같은 값이어야 합니다. `settings.yaml` 은 모듈마다 따로 있으므로 주소를 바꿀 때 두 파일을 함께 고칩니다.

---

## 5. 배포

```bash
make preview
make apply
```

---

## 6. 설치 후 검증

### 6.1 code location 과 sensor

`https://dagster.cnapcloud.com` 의 **Deployment** 에서 `dag-rag-api` 가 `Loaded`, **Automation** 에서 `event_queue_sensor` 가 `Running` 이고 최근 tick 에 오류가 없어야 합니다.

### 6.2 색인

`rag-admin` 에서 문서를 업로드하면 `ingest_job` run 이 생기고 `Success` 가 됩니다.

---

## 7. 운영

### 7.1 동시 실행 수

`maxConcurrentRuns` 는 `1` 입니다. 큰 PDF 로 run 의 최대 메모리를 확인한 뒤 늘립니다.

---

## 8. Troubleshooting

### 8.1 run Pod 가 생기지 않음

**증상**: 문서가 `pending` 상태이고 run 목록이 비어 있음

**해결**: `event_queue_sensor` 의 tick 이 `Skipped` (큐에 이벤트 없음)인지 `Failure` 인지 확인합니다. `Failure` 면 [RAG API 7.1](rag-api.md#7-troubleshooting)을 따릅니다.

`values-dev.yaml` 의 nodeAffinity `workload=llm` 은 `preferred` 조건이라 해당 노드가 없어도 배치를 막지 않습니다.

### 8.2 code server 가 DB 에 접속하지 못함

**원인**: code location 에 `envSecrets` 가 없어 비밀값이 주입되지 않음. 이 차트는 `envFrom` 키를 읽지 않음

### 8.3 run Pod 가 OOMKilled

**원인**: PDF 파싱 메모리가 limit 초과

**해결**: `values-dev.yaml` 의 code location 과 `runK8sConfig` 의 memory limit 을 함께 올립니다.

---

## 9. 제거

**참고**: 실행 이력은 PostgreSQL 의 `dagster` DB 에 남습니다.
