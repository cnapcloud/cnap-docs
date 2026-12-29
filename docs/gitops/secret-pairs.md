---
title: "Secret Pairs"
sidebar_position: 5
---

## 1. 개요

같은 값을 여러 SOPS 파일에 나눠 넣는 항목의 목록입니다. 설치 전에는 `make init` 이 짝을 함께 만들며, 손으로 바꿀 때는 표의 모든 곳을 같이 바꿉니다. 값은 문서에 적지 않으며 `sops <파일>` 로 열어 확인합니다.

파일 경로 표기에서 `<모듈>: <파일>` 은 `<모듈>/kustomize/overlays/dev/secrets/sops/<파일>.enc.env` 입니다. `(base)` 가 붙으면 `overlays/dev` 대신 `base`, `(post-config)` 가 붙으면 `<모듈>/kustomize/post-config/overlays/dev/secrets/sops/` 이고, `settings.yaml` 은 비밀값이 없는 평문 설정(`overlays/dev/configmaps/`)입니다.

---

## 2. 사전 요구사항

- SOPS 와 GPG 키 구성 ([설치 준비](prerequisites.md))

---

## 3. PostgreSQL

원본: `modules/data/cnpg/cluster: pg-init` 의 `ALTER ROLE`, superuser 는 `modules/data/cnpg/cluster: superuser (base)`

| 계정 | 사용하는 곳 |
| --- | --- |
| `postgres` | 앱에서 사용하지 않음 (rag-api·Dagster 는 `rag_api` 계정으로 접속) |
| `rag_api` | `rag-api`·`dagster: rag-api-credentials` 의 `POSTGRES_PASSWORD` (DB 이름도 `rag_api`) |
| `keycloak` | `keycloak: keycloak` 의 `db-password` |
| `kong` | `kong: kong-cp` 의 `KONG_PG_PASSWORD` |
| `harbor` | `harbor: harbor-database` 의 `password` |
| `dagster` | `dagster: postgres-secret` 의 `postgresql-password` |
| `litellm` | `litellm: litellm-credentials` 의 `PG_PASSWORD` |
| `langfuse` | `langfuse: langfuse-passwords` 의 `postgres-password` |
| `gitops` | `dashboard: postgres-secret (base)` 의 `password` |

## 4. Redis

원본: `redis-ha: redis` 의 `REDIS_PASSWORD`

| 사용하는 곳 | 키 |
| --- | --- |
| `argocd: argocd-redis (base)` | `redis-password` |
| `dashboard: redis-secret (base)` | `password` |
| `harbor: harbor-redis` | `REDIS_PASSWORD` |
| `oauth2-proxy: oauth2-proxy` | `redis-password` |
| `langfuse: langfuse-passwords` | `redis-password` |
| `redis: sentinel-auth` | `redis-password` |
| `kong: kong-dp` | `KONG_X_SESSION_REDIS_PASSWORD` |
| `librechat: librechat-credentials` | `REDIS_URI` |
| `librechat: code-interpreter (base)` | `REDIS_PASSWORD` |
| `rag-api`·`dagster: rag-api-credentials` | `REDIS_PASSWORD` |

## 5. MinIO, MongoDB, OpenSearch

| 원본 | 사용하는 곳 |
| --- | --- |
| `minio: pg-backup` 의 `ACCESS_KEY_ID`, `ACCESS_SECRET_KEY` | `cnpg/cluster: s3-store` |
| `minio: minio-root (base)` 의 `rootUser`, `rootPassword` | `rag-api`·`dagster: rag-api-credentials` 의 `MINIO_ROOT_*`, `S3_*` / `langfuse: langfuse-s3` / `librechat: code-interpreter (base)` 의 `S3_*` |
| `mongodb: mongodb-passwords` 의 `root-password` (계정 `admin`) | `librechat: librechat-credentials` 의 `MONGO_URI` / `mongodb: mongodb-credentials` |
| `modules/data/opensearch/cluster: opensearch-credential` (`admin`) | `internal_users.enc.yaml` 의 `admin` hash |
| `modules/data/opensearch/dashboard: opensearch-server` (`kibanaserver`) | 같은 파일의 `kibanaserver` hash |
| `jaeger: opensearch-credentials` (`jaeger`) | 같은 파일의 `jaeger` hash |
| `fluentd: fluentd-opensearch` (`fluentd`) | 같은 파일의 `fluentd` hash |

- `internal_users.enc.yaml` 은 `modules/data/opensearch/cluster/kustomize/base/secrets/sops/` 에 있음. 설치된 클러스터의 반영 방법은 [OpenSearch](data/opensearch-cluster.md) 7.1
- LibreChat exporter 의 MongoDB 계정은 exporter 의 initContainer 가 `librechat: librechat-exporter` 값으로 생성

## 6. 앱 사이의 키

| 항목 | 같아야 하는 곳 |
| --- | --- |
| Langfuse 키 | `langfuse: langfuse-init` (서버가 시작할 때 등록) = `litellm`·`librechat` 의 `LANGFUSE_*` = `rag-api`·`dagster` 의 `TRACING_LANGFUSE_*` |
| LiteLLM virtual key (`rag-api`) | `rag-api`·`dagster: rag-api-credentials` 의 `OPENAI_API_KEY`, `RERANKER_API_KEY` |
| LiteLLM virtual key (`librechat`) | `librechat: librechat-credentials` 의 `LITELLM_API_KEY` = `librechat: librechat-rag-env` 의 `RAG_OPENAI_API_KEY` |
| Meilisearch | `librechat: librechat-credentials-env (base)` = `librechat: librechat-credentials` 의 `MEILI_MASTER_KEY` |
| LibreChat JWT | `librechat: librechat-rag-env` = `librechat: librechat-credentials` 의 `JWT_SECRET` |
| ClickHouse | `langfuse: langfuse-passwords` = `prometheus: grafana` 의 `clickhouse-password` |
| SMTP | `mailpit: smtp-auth` (htpasswd) = `librechat` 의 `EMAIL_USERNAME`(values)·`EMAIL_PASSWORD` / `rag-api`·`dagster` 의 `SMTP_*` / `keycloak: keycloak` 의 `smtp-password` / `modules/identity/keycloak/config/realm-settings.enc.json` 의 `smtpServer` / `prometheus: alertmanager-smtp` |

- virtual key 는 LiteLLM, rag-api, LibreChat 설치 후 `make -C modules/ai/litellm register-keys` (ArgoCD 는 `litellm-keys` 앱)로 등록한 뒤에 동작
- SMTP 주소는 `mailpit-smtp.demo.svc:25` ([Mailpit](demo/mailpit.md))

## 7. Keycloak client secret (`cnap` realm)

Keycloak 의 client 와 아래 파일이 같아야 합니다. `modules/identity/keycloak/config/realm-settings.enc.json` 에도 같은 값이 암호화되어 있으므로, secret 을 재발급하면 세 곳을 모두 바꿉니다.

| client | 파일 |
| --- | --- |
| `argocd` | `argocd: argocd-secrets (base)` |
| `gitops` (Kong) | `dashboard: kong-oidc` 의 `DECK_GITOPS_CLIENT_SECRET` |
| `harbor` | `harbor: harbor-oidc (post-config)` 의 `client-secret` |
| `grafana` | `prometheus: grafana` |
| `jenkins` | `jenkins: jenkins-oidc` |
| `kafka` | `modules/mq/kafka/ui: kafka-ui` |
| `langfuse` | `langfuse: langfuse-app` 의 `keycloak-client-secret` |
| `minio` | `minio: minio-oidc` |
| `oauth2-proxy` | `oauth2-proxy: oauth2-proxy` |
| `opensearch` | `modules/data/opensearch/dashboard: opensearch-oidc` |
| `librechat` | `librechat: librechat-credentials` 의 `OPENID_CLIENT_SECRET` |
| `litellm` | `litellm: litellm-credentials` 의 `GENERIC_CLIENT_SECRET` |
| `rabbitmq` | `modules/mq/rabbitmq/cluster: rabbitmq-secret.enc.yaml (base)` 의 `client_secret` |

## 8. CI/CD

| 원본 | 사용하는 곳 |
| --- | --- |
| `jenkins: jenkins-harbor` 의 `password` | Harbor 의 `robot$jenkins` (`make -C modules/cicd/harbor configure` 로 반영) |
| `kargo: harbor-pull` 의 `password` | Harbor 의 `robot$kargo` (같은 방법) |
| `kargo: harbor-webhook` 의 `auth-header` | Harbor 의 webhook 헤더 (`make -C modules/cicd/harbor webhook` 로 반영) |
| `kargo: ghcr-pull`, `rag-api: ghcr-pull-token` 의 `password` | GitHub 토큰 (패키지 읽기 권한) |
| `argocd: github-credentials (base)` | ArgoCD, Jenkins, Kargo 의 GitHub 접속 |

- `harbor: harbor-registry` 의 `REGISTRY_PASSWD` 와 `REGISTRY_HTPASSWD` 는 함께 변경

---

## 9. 직접 넣어야 하는 외부 키

네이버 로그인의 **Client ID 와 Client Secret** 은 네이버에서 발급받아 Keycloak 의 `naver` identity provider 에 등록합니다. SOPS 파일에 Secret 을 넣지 않으며, 절차는 [Keycloak 6.6](identity/keycloak.md#66-네이버-로그인-설정)을 따릅니다.

`GEMINI_API_KEY`(litellm), `TAVILY_API_KEY`(librechat)는 임의값이 들어 있습니다. 실제 발급받은 키로 바꿔야 해당 기능이 동작합니다.
