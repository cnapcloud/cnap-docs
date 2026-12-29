---
title: "ArgoCD Install"
sidebar_position: 3
---

빈 클러스터에 플랫폼을 설치합니다. [설치 준비](prerequisites.md)를 마친 뒤 **2장을 순서대로** 따라 하면 끝납니다.

- **걸리는 시간**: 준비를 마친 뒤 `cicd` 까지 30분, `ai` 까지 50분 안팎
- **검증**: 2026-12-29, k3s 1.37 (워커 amd64 3, arm64 1) 에 `core`, `cicd`, `ai` 설치

---

## 1. 한눈에 보기

```
설치할 것을 파일에 적는다 → git push → make install → ArgoCD 가 GitHub main 을 읽어 설치한다
```

| 단계 | 할 일 | 핵심 명령 |
|------|------|------|
| 먼저 | [설치 준비](prerequisites.md) 2장 (클러스터, 도구, GPG 키, 환경 값, DNS) | |
| 2.1 | 준비 확인 | |
| 2.2 | **설치할 것 고르고 push** | `git push` |
| 2.3 | 설치 | `make install` |
| 2.4 | 진행 확인 | `make status` |
| 2.5 | 로그인 | 브라우저 |

> **주의**: ArgoCD 는 내 PC 의 파일이 아니라 **GitHub `main`** 을 설치합니다. 파일을 고쳤으면 push 해야 반영됩니다.

---

## 2. 설치

모든 명령은 저장소 최상위 폴더에서 실행합니다.

### 2.1 준비 확인

[설치 준비](prerequisites.md) 2장을 [준비 확인](prerequisites.md#26-준비-확인)까지 마칩니다.

### 2.2 설치할 것 고르고 push

**① 설치할 stack 을 적습니다.** `argocd-apps/overlays/dev/kustomization.yaml` 의 마지막 줄입니다.

```yaml
        value: [core, cicd, ai]
```

| 원하는 것 | 적는 값 |
|------|------|
| CI/CD 까지 | `[core, cicd]` |
| AI 까지 (현재 값) | `[core, cicd, ai]` |
| 로그·추적까지 | `[core, cicd, telemetry]` |

- 고를 수 있는 값과 그 내용은 [3장](#3-설치할-수-있는-stack)
- 적는 순서는 상관없음
- `ai` 는 추론 서버(`init/envs/dev/config.yaml` 의 `llm.host-ip`) 필요
- `mq` 는 처음에는 빼고, 설치한 뒤 [추가](#41-stack-추가)

**② Keycloak 이미지를 외부 주소로 바꿉니다.** 새 클러스터의 Harbor 는 비어 있기 때문입니다 ([바꾸는 방법](prerequisites.md#3-설치)).

**③ push 합니다.**

```bash
git commit -am "install: 설치 설정" && git pull --rebase && git push
```

### 2.3 설치

```bash
make preflight     # "설치 준비 완료" 가 나와야 함
make install
```

다시 설치하는 경우 `make install` 전에 [인증서를 넣습니다](prerequisites.md#25-dns-와-인증서).

`preflight` 가 실패하면 [5.1](#51-make-preflight-실패)을 봅니다.

`make install` 은 네임스페이스, MetalLB, Ingress, ArgoCD 를 설치하고 끝납니다. **나머지는 ArgoCD 가 이어서 설치하므로 기다립니다.**

### 2.4 진행 확인

```bash
make status
```

```
NAME           STEP     SYNC        HEALTH
cert-manager   core-0   Synced      Healthy       ← 완료
keycloak       core-3   Synced      Progressing   ← 설치 중
jenkins        cicd-3   OutOfSync   Missing       ← 아직 차례가 아님 (정상)
```

**모든 줄이 `Synced`, `Healthy` 면 설치가 끝난 것입니다.** 같은 곳에서 오래 멈추면 [5.2](#52-설치가-멈춤)를 봅니다.

### 2.5 로그인

[설치 후 설정](prerequisites.md#4-설치-후-설정)을 따라 Keycloak 에 내 계정을 만듭니다. 그 계정으로 로그인되면 설치가 잘 된 것입니다. 첫 로그인은 메일 인증코드(`https://mailpit.cnapcloud.com` 에서 확인)와 약관 동의를 거칩니다.

| 서비스 | 주소 |
|------|------|
| ArgoCD (**LOG IN VIA KEYCLOAK**) | `https://argocd.cnapcloud.com` |
| Harbor | `https://harbor.cnapcloud.com` |
| Jenkins | `https://jenkins.cnapcloud.com` |
| LibreChat (`ai`) | `https://chat.cnapcloud.com` |
| RAG 관리 (`ai`) | `https://rag-admin.cnapcloud.com` |

---

## 3. 설치할 수 있는 stack

| stack | 모듈 |
|------|------|
| `core` (필수) | MetalLB, Reflector, Reloader, cert-manager<br />CNPG, Redis HA, MinIO<br />Keycloak, OAuth2 Proxy, Kong<br />Prometheus, Mailpit, httpbin, NetworkPolicy |
| `cicd` | ArgoCD, Harbor, Jenkins, Kargo, Kargo 파이프라인, GitOps Dashboard, binfmt, BuildKit |
| `ai` | Qdrant, MongoDB, Local LLM Proxy, Langfuse, LiteLLM, RAG API, LibreChat, Dagster |
| `telemetry` | OpenSearch, Dashboards, Jaeger, Fluentd |
| `mq` | RabbitMQ, Kafka, Kafka UI |
| `hotrod` | Jaeger 시험 앱 HotROD |
| `react` | Keycloak 로그인 React 예제 앱 |

`cicd` 를 빼면 ArgoCD 는 처음 구성(로컬 `admin` 로그인)으로 남습니다 ([6.3](#63-argocd-의-두-단계)).

---

## 4. 운영

### 4.1 stack 추가

`make install` 은 다시 실행하지 않습니다. 2.2 ① 의 `value` 에 이름을 더해 push 하면 ArgoCD 가 설치합니다. 이미 설치한 것이 모두 `Healthy` 여야 시작합니다.

```bash
make mq-bootstrap      # mq 를 더할 때만, push 하기 전에 실행
git commit -am "install: stack 추가" && git pull --rebase && git push
```

stack 을 빼도 Application 은 남습니다. 지울 때는 Application 을 직접 삭제합니다.

### 4.2 변경 반영

`main` 에 push 하면 확인 없이 반영하고, Git 에서 지운 리소스는 클러스터에서도 지웁니다.

- push 전에 `git pull --rebase` 실행 (Kargo 가 새 이미지 태그를 `main` 에 커밋)
- 클러스터에서 직접 바꾼 값은 되돌리지 않음. UI 의 **SYNC** 로 맞춤
- 앞 순서에 `Healthy` 가 아닌 Application 이 있으면 뒤 순서의 변경은 대기

### 4.3 다른 환경 설치

`argocd-apps/overlays/<환경>/kustomization.yaml` 을 고치고 `make install DEPLOY_ENV=<환경>` 을 실행합니다. `stg`, `prd` 는 모듈 overlay 가 없는 예제라 아직 설치할 수 없습니다.

### 4.4 `make` 로 설치한 클러스터 넘겨받기

Git 과 다른 부분을 덮어쓰므로 `kubectl diff` 로 먼저 확인합니다.

```bash
make -C modules/cicd/argocd gpg-secret
kubectl apply -f argocd-apps/overlays/dev/root.yaml
```

---

## 5. Troubleshooting

### 5.1 `make preflight` 실패

| 메시지 | 해결 |
|------|------|
| `도구 없음` | [도구 설치](prerequisites.md#22-도구) |
| `키 파일 없음`, `SOPS 복호화 실패` | [저장소와 GPG 키](prerequisites.md#23-저장소와-gpg-키) |
| `클러스터에 접속할 수 없음` | [준비 확인](prerequisites.md#26-준비-확인) |
| `Harbor 가 없는데 Harbor 이미지를 씀` | 2.2 ② |
| `origin/main 과 다름` | 2.2 ③. Kargo 의 새 커밋이 있어도 나타남 |

### 5.2 설치가 멈춤

**증상**: 뒤 순서의 Application 이 `OutOfSync`, `Missing` 에서 움직이지 않음

**원인**: 앞 순서에 `Healthy` 가 아닌 Application. `cicd` 는 대개 Jenkins 첫 빌드 전이라 `gitops-dashboard` 가 대기 중

**해결**: 멈춘 곳을 확인하고 그 Application 의 오류를 해결합니다.

```bash
kubectl -n cicd get applicationset platform \
  -o jsonpath='{range .status.applicationStatus[*]}{.step}{"\t"}{.application}{"\t"}{.status}{"\n"}{end}'
```

### 5.3 새 커밋이 반영되지 않음

**증상**: Application 의 sync 가 이전 커밋에서 `Running` 으로 남음

**원인**: 이전 sync 가 `Healthy` 가 되지 않는 리소스를 기다림

**해결**: ArgoCD UI 에서 **SYNC STATUS** → **Terminate** 로 종료합니다. 새 커밋이 sync 되지 않으면 **SYNC** 를 누릅니다.

---

## 6. 동작 방식

설치할 때는 읽지 않아도 되는 참고 내용입니다.

```
make install → root → ApplicationSet platform → Application (순서대로 sync)
```

| 파일 | 내용 |
|------|------|
| `argocd-apps/overlays/<환경>/root.yaml` | 시작점. `make install` 이 적용 |
| `argocd-apps/overlays/<환경>/kustomization.yaml` | 환경 이름, 설치할 stack |
| `argocd-apps/base/applicationset.yaml` | Application 목록과 순서 |

### 6.1 설치 순서

`core` → `cicd` → `ai` 순서이며, 각 stack 안에서는 위에서 아래로 진행합니다. 한 줄이 모두 `Healthy` 가 되면 다음 줄로 넘어가고, 실패는 다시 시도합니다. `telemetry`, `mq`, `hotrod`, `react` 는 마지막에 함께 설치합니다.

Kargo 가 승격하는 `keycloak`, `gitops-dashboard`, `rag-api`, `dagster` 는 Kargo 가 직접 sync 하므로 순서보다 먼저 설치될 수 있습니다. 앞 순서의 서비스가 준비되면 정상이 됩니다.

| 순서 | `core` | `cicd` | `ai` |
|------|------|------|------|
| 0 | MetalLB, Reflector, Reloader, cert-manager | binfmt, BuildKit, Harbor | Qdrant, MongoDB, Local LLM Proxy |
| 1 | Redis HA, MinIO, Mailpit, CNPG Operator | `harbor-config` | Langfuse |
| 2 | CNPG Cluster | Kargo | LiteLLM |
| 3 | Keycloak | Jenkins | RAG API, LibreChat, `litellm-keys` |
| 4 | OAuth2 Proxy, Kong, Prometheus, httpbin, `minio-sso` | ArgoCD | Dagster |
| 5 | NetworkPolicy | Kargo 파이프라인, GitOps Dashboard | - |

### 6.2 자동 설정

모듈을 설치한 뒤에 필요한 설정은 Job 이 실행합니다.

| Application | 하는 일 |
|------|------|
| `minio-sso` | Keycloak 다음에 MinIO 를 재시작해 SSO 사용 |
| `harbor-config` | OIDC, robot 계정, 태그 불변, 보존 정책 |
| `litellm-keys` | `rag-api`, LibreChat 의 virtual key 등록 |

Harbor webhook 은 자동 설정하지 않습니다. Kargo 는 5분마다 새 태그를 확인하며, 바로 반영해야 하면 `make -C modules/cicd/harbor webhook` 을 실행합니다.

### 6.3 ArgoCD 의 두 단계

`make install` 은 ArgoCD 를 간단한 구성으로 먼저 올리고, `cicd` 설치 중에 ArgoCD 가 자신을 최종 구성으로 바꿉니다.

| 구분 | 처음 | 최종 |
|------|------|------|
| Redis | 차트 내장 | Redis HA |
| 로그인 | 로컬 `admin` | Keycloak SSO |

처음 구성에서는 다음과 같이 접속합니다.

```bash
kubectl -n cicd port-forward svc/argocd-server 8080:80    # http://localhost:8080
kubectl -n cicd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d
```
