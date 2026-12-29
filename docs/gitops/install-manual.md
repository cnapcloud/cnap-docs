---
title: "Manual Install"
sidebar_position: 2
---

`make` 로 모듈을 순서대로 설치하는 방법입니다.

- **실행 위치**: 저장소 루트
- **설치 대상의 원본**: 작업 PC 의 파일
- **의존성**: [설치 준비](prerequisites.md) 2장

---

## 1. 개요

묶음마다 `make` 타깃 하나가 단계를 순서대로 실행합니다. 각 단계는 확인 조건을 만족해야 다음으로 넘어갑니다. 실패하면 원인을 고친 뒤 같은 명령을 다시 실행하거나 해당 단계만 `make <단계>` 로 실행합니다.

| 순서 | 묶음 | 명령 | 먼저 필요한 것 |
|------|------|------|------|
| 1 | 핵심 기반 | `make up` | 없음 |
| 2 | CI/CD | `make cicd` | 핵심 기반 |
| 3 | AI | `make ai` | 핵심 기반 |
| - | 텔레메트리 | `make telemetry` | 핵심 기반 |
| - | 메시징 | `make mq` | 핵심 기반 |

---

## 2. 사전 요구사항

- [설치 준비](prerequisites.md) 2장 완료
- 새 클러스터에서 저장소에 Harbor 이미지 주소가 있으면 외부 이미지로 변경 ([설치 준비](prerequisites.md#3-설치))

---

## 3. 배포

### 3.1 핵심 기반

```bash
make up DEPLOY_ENV=dev
```

| 순서 | 단계 | 대상 | 다음 단계로 넘어가는 조건 |
|------|------|------|------|
| 1 | `bootstrap` | 네임스페이스, Pod Security 라벨, [접근 차단 정책](policy.md), Prometheus CRD | CRD `Established` |
| 2 | `metallb` | [MetalLB](system/metallb.md) | controller, speaker Ready |
| 3 | `system` | [Reflector](system/reflector.md), [Reloader](system/reloader.md), [cert-manager](system/cert-manager.md) | `public` Certificate `Ready` |
| 4 | `ingress` | [Ingress NGINX](system/ingress-nginx.md) (`dev-public`) | Service 에 `EXTERNAL-IP` |
| 5 | `redis` | [Redis HA](data/redis-ha.md) | server, haproxy Ready |
| 6 | `minio-init` | [MinIO](data/minio.md) 1단계 (OIDC 끔) | `minio-init` Job 완료 |
| 7 | `postgres` | [CNPG Operator](data/cnpg-operator.md), [CNPG Cluster](data/cnpg-cluster.md) | `pg-cluster` `Ready`, `ContinuousArchiving` |
| 8 | `mailpit` | [Mailpit](demo/mailpit.md) | Ready |
| 9 | `keycloak` | [Keycloak](identity/keycloak.md), `cnap` realm import | `keycloak-config-cli`, `keycloak-realm-once` Job 완료 |
| 10 | `minio` | [MinIO](data/minio.md) 2단계 (Keycloak SSO) | Ready |
| 11 | `oauth2-proxy` | [OAuth2 Proxy](edge/oauth2-proxy.md) | Ready |
| 12 | `httpbin` | 인증 확인용 httpbin | Ready |
| 13 | `prometheus` | [Prometheus Stack](observability/prometheus.md) | Prometheus, Grafana, Alertmanager, node-exporter Ready |
| 14 | `kong` | [Kong Gateway](edge/kong.md) | CP, DP Ready, `kong-config-sync` Job 완료 |
| 15 | `netpol` | `bootstrap/network-policy` | 적용 |

- MinIO 는 PostgreSQL 의 백업 대상이라 먼저 필요하고, SSO 는 Keycloak 이 필요해 두 번 설치
- `cnap` realm 로그인이 이메일 인증코드를 요구하므로 Mailpit 이 Keycloak 보다 먼저
- MetalLB, Ingress NGINX 가 있는 환경은 `make up STEPS="..."` 로 `metallb`, `ingress` 제외. NetworkPolicy 의 Ingress 컨트롤러 선택 조건(`system` 네임스페이스)도 환경에 맞게 수정
- `keycloak` 단계를 다시 실행해도 realm import 는 처음 한 번만. `FORCE_IMPORT=1` 은 운영 중인 설정을 파일로 덮어씀

### 3.2 CI/CD

```bash
make cicd DEPLOY_ENV=dev
```

| 순서 | 단계 | 대상 | 다음 단계로 넘어가는 조건 |
|------|------|------|------|
| 1 | `cicd-bootstrap` | 네임스페이스, NetworkPolicy, Keycloak `kargo` client | 적용 |
| 2 | `argocd` | [ArgoCD](cicd/argocd.md), AppProject | repo-server, server, controller Ready |
| 3 | `harbor` | [Harbor](cicd/harbor.md), `make configure` | Harbor Ready, OIDC·robot 계정 등록 |
| 4 | `build-tools` | [BuildKit, binfmt](build/buildkit.md) | Ready |
| 5 | `jenkins` | [Jenkins](cicd/jenkins/jenkins.md) | StatefulSet Ready |
| 6 | `kargo` | [Kargo](cicd/kargo.md), Harbor webhook, 파이프라인 | 적용 |

- ArgoCD 가 만드는 `github-credentials` 를 Jenkins 와 Kargo 가 사용하므로 ArgoCD 가 먼저
- Jenkins 는 뜨면 바로 첫 빌드를 시작

**Kargo 승격 대상 등록** Kargo 의 승격은 대상 ArgoCD Application 이 있어야 성공합니다.

```bash
kubectl apply -k argocd-apps/overlays/dev-make   # gitops-dashboard
```

AI 를 설치하면 `argocd-apps/overlays/dev-make/kustomization.yaml` 의 `values` 에 `rag-api`, `dagster` 를 더한 뒤 적용합니다.

- `values` 에 적은 앱만 ArgoCD 에 등록. 목록을 바꾸면 같은 명령을 다시 실행
- ArgoCD 로 설치한 클러스터([ArgoCD 설치](install-argocd.md))에는 실행하지 않음

**주의**: 등록하면 바로 GitHub `main` 의 내용으로 sync 합니다. 작업 PC 의 변경을 먼저 push 합니다.

`gitops-dashboard` 는 이때 설치되며, 첫 빌드가 Harbor 에 올라간 뒤 Ready 가 됩니다.

### 3.3 AI

- **추론 서버**: `init/envs/dev/config.yaml` 의 `llm.host-ip` 에 있는 vLLM (8000, 8001, 8002). 이 저장소는 설치하지 않음
- **이미지**: `rag-api`, `dagster` 는 `ghcr.io/cnapcloud` 의 이미지를 사용

```bash
make ai DEPLOY_ENV=dev
```

| 순서 | 단계 | 대상 | 다음 단계로 넘어가는 조건 |
|------|------|------|------|
| 1 | `ai-bootstrap` | 네임스페이스, NetworkPolicy | 적용 |
| 2 | `ai-stores` | [Qdrant](data/qdrant.md), [MongoDB](data/mongodb.md) | Ready |
| 3 | `localllm` | [Local LLM Proxy](ai/localllm.md) | `/v1/models` 응답 |
| 4 | `langfuse` | [Langfuse](ai/langfuse.md) | Ready |
| 5 | `litellm` | [LiteLLM](ai/litellm.md) | Ready |
| 6 | `rag-api` | [RAG API](ai/rag-api.md) | Ready |
| 7 | `dagster` | [Dagster](ai/dagster.md) | Ready |
| 8 | `librechat` | [LibreChat](ai/librechat.md), `register-keys` | Ready, virtual key 등록 |

- `rag-api` 가 `dagster` 도 쓰는 `ghcr-pull-token` 을 만들므로 먼저 설치

### 3.4 텔레메트리

로그와 trace 를 OpenSearch 에 모읍니다. 메모리 요청 합계 약 2.2Gi 와 노드당 128Mi 가 추가로 필요합니다.

```bash
make telemetry DEPLOY_ENV=dev
```

| 순서 | 단계 | 대상 | 다음 단계로 넘어가는 조건 |
|------|------|------|------|
| 1 | `telemetry-bootstrap` | 네임스페이스, NetworkPolicy | 적용 |
| 2 | `opensearch` | [OpenSearch](data/opensearch-cluster.md) | 인증서 `Ready`, StatefulSet Ready |
| 3 | `opensearch-dashboards` | [Dashboards](data/opensearch-dashboard.md) | Ready |
| 4 | `jaeger` | [Jaeger](observability/jaeger.md) | Ready |
| 5 | `fluentd` | [Fluentd](observability/fluentd.md) | DaemonSet Ready |

### 3.5 메시징

메모리 요청 합계 약 3.5Gi 가 추가로 필요합니다.

```bash
make mq DEPLOY_ENV=dev
```

| 순서 | 단계 | 대상 | 다음 단계로 넘어가는 조건 |
|------|------|------|------|
| 1 | `mq-bootstrap` | 네임스페이스, NetworkPolicy, Keycloak `rabbitmq`·`kafka` client | 적용 |
| 2 | `rabbitmq` | [RabbitMQ](mq/rabbitmq.md) | `AllReplicasReady` |
| 3 | `kafka` | [Kafka](mq/kafka.md) | `Kafka` `Ready` |
| 4 | `kafka-ui` | [Kafka UI](mq/kafka-ui.md) | Ready |

- 브로커를 쓰는 다른 네임스페이스의 앱은 `bootstrap/network-policy/mq.yaml` 에 허용 추가

### 3.6 모듈 하나만 배포

일괄 타깃이 없는 [ECK Operator](data/eck-operator.md), [ECK Stack](data/eck-ek.md), [데모](demo/react.md)도 같은 방법입니다 (데모의 HotROD 는 `make hotrod`). 폴더 구조는 `docs/standard/module-standard.md` 를 따릅니다.

```bash
cd modules/<영역>/<모듈>
make preview     # 매니페스트 확인
make apply       # 배포
```

**주의**: ECK 와 데모는 설치를 검증하지 않았습니다. ECK 는 메모리 요청이 약 4.4Gi 입니다.

---

## 4. 설치 후 검증

[설치 후 설정과 동작 확인](prerequisites.md#4-설치-후-설정)을 진행합니다.

핵심 기반만 설치하면 다음은 뒤 묶음이 없어서 생기며, 핵심 기반 동작에는 영향이 없습니다.

| 증상 | 필요한 것 |
|------|------|
| Grafana `ClickHouse` 데이터소스 연결 실패 | AI (Langfuse) |
| Alertmanager 의 `alerta-receiver` 발송 실패 | Alerta (이 저장소에 없음) |
| `keycloak-user-storage` 가 `ImagePullBackOff`, `cnap` 사용자 생성 실패 | [외부 이미지](prerequisites.md#3-설치) 또는 CI/CD 의 첫 빌드 |
