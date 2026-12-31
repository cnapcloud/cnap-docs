---
title: "설치"
sidebar_position: 1
sidebar_label: "설치"
---

Kubernetes 클러스터에 GitOps 플랫폼을 설치합니다. 1장부터 6장까지 순서대로 실행합니다.

---

## 1. 준비물

| 준비물 | 조건 |
|------|------|
| Kubernetes | 1.30 이상, 워커 3개 이상 (amd64 포함), 기본 StorageClass와 `local-path` |
| 메모리 | `ai`까지 요청 합계 약 16Gi, 빌드 중 최대 4.5Gi 추가 |
| 작업 PC | `git`, `make`, `curl`. macOS에 `gpg`가 없으면 Homebrew |

환경에 따라 다음이 더 필요합니다.

- **새 환경**: 이 저장소의 fork, GitHub token(저장소 읽기·쓰기, ghcr.io pull), Cloudflare에서 관리하는 도메인, Cloudflare API token(DNS 편집), MetalLB에 줄 빈 IP 범위
- **기존 환경** (도메인과 비밀값 재사용): GitHub 저장소 쓰기 token. 다른 PC면 백업한 GPG 키 파일

---

## 2. DNS 등록

Ingress IP(MetalLB 범위 안에서 정함)를 와일드카드로 등록합니다. 사설 IP는 Cloudflare 프록시를 끕니다 (DNS only). 와일드카드를 쓸 수 없으면 [9.3](#93-와일드카드-dns를-쓸-수-없는-경우)을 봅니다.

```
*.cnapcloud.com  →  <INGRESS_IP>
```

---

## 3. 저장소와 도구

```bash
git config --global credential.helper store
git config --global user.name "<이름>"
git config --global user.email "<이메일>"

git clone https://github.com/cnapcloud/gitops.git && cd gitops   # 새 환경은 fork 주소. Password에 token
git push --dry-run       # Everything up-to-date면 정상
make install-tools       # kubectl, kustomize, helm, sops를 ~/.local/bin에 설치
kubectl get nodes        # 설치할 클러스터인지 확인. 모두 Ready
```

---

## 4. 설정

### 4.1 값 입력

**새 환경**은 `setup/envs/dev/config.yaml`의 값을 모두 고칩니다. **기존 환경**은 `stacks`만 확인합니다.

| 항목 | 내용 |
|------|------|
| `domain` | 기본 도메인 |
| `repo.url` | fork 한 저장소 주소 |
| `email` | 인증서 알림 이메일 |
| `metallb`, `ingress` | `true`인 것만 설치. 클러스터에 이미 있으면 `false` |
| `lb.range`, `lb.ingress-ip` | MetalLB IP 범위와 Ingress IP |
| `llm.host-ip` | `ai`의 추론(vLLM) 서버 IP |
| `stacks` | 설치할 stack. 기본 `[core, cicd]` |

| stack | 모듈 | 조건 |
|------|------|------|
| `core` | MetalLB, cert-manager, CNPG, Redis, MinIO, Keycloak, Kong, Prometheus 등 | 필수 |
| `cicd` | ArgoCD, Harbor, Jenkins, Kargo, GitOps Dashboard, BuildKit | - |
| `ai` | Qdrant, MongoDB, Langfuse, LiteLLM, RAG API, LibreChat, Dagster | 추론 서버 |
| `telemetry` | OpenSearch, Jaeger, Fluentd | 메모리 2.2Gi와 노드당 128Mi 추가 |
| `mq` | RabbitMQ, Kafka, Kafka UI | 메모리 3.5Gi 추가. 설치 후 [추가](#81-stack-추가삭제) |
| `demo` | HotROD, React 예제 앱 | React는 [Harbor 이미지](demo/react.md#2-사전-요구사항) 필요 |

> **주의**: `ingress: false`면 기존 Ingress controller가 IngressClass `nginx`이고, `system` 네임스페이스에 `app.kubernetes.io/name: ingress-nginx` 라벨로 있어야 합니다. NetworkPolicy가 그 Pod에서 오는 요청만 허용합니다.

### 4.2 적용

```bash
make setup NEW=1     # 새 환경
make setup           # 기존 환경
```

`make setup`은 설치 전에만 실행합니다. GPG 키 등록과 `.sops.yaml` 설정까지 합니다. 끝에 `Commit and push? [y/N]`로 물으면 `y`를 입력합니다.

- **새 환경**: 편집기가 열리면 `github.username`, `github.token`, `cloudflare.token` 입력. 끝나면 `modules/cicd/argocd/kustomize/base/secrets/.gpg/`의 키 파일 2개를 백업
- **기존 환경을 다른 PC에서 설치**: `make setup` 전에 백업한 키 파일 2개를 복사

  ```bash
  mkdir -p modules/cicd/argocd/kustomize/base/secrets/.gpg
  cp <백업 폴더>/*-key.asc modules/cicd/argocd/kustomize/base/secrets/.gpg/
  ```

---

## 5. 설치

5.1 (ArgoCD, 기본)과 5.2 (수동) 중 하나를 실행합니다.

### 5.1 ArgoCD

ArgoCD는 작업 PC의 로컬 파일이 아니라 **GitHub `main` 브랜치**를 설치합니다.

```bash
make install     # ArgoCD를 설치. 나머지는 ArgoCD가 이어서 설치
make status      # 모든 줄이 Synced, Healthy가 될 때까지 반복
```

`make install`은 Keycloak 설치를 최대 10분 기다렸다가 MinIO 콘솔의 Keycloak 로그인을 켭니다. 그 안에 준비되지 않았다는 안내가 나오면, `core`가 모두 `Healthy`가 된 뒤 `make install`을 다시 실행합니다.

아직 차례가 아닌 앱의 `OutOfSync`, `Missing`은 정상입니다. 오래 멈추면 [7장](#7-troubleshooting)을 봅니다.

### 5.2 수동

```bash
make install type=manual     # 명령이 끝나면 완료. 실패하면 원인을 고치고 다시 실행
```

`cicd`를 설치하면 `gitops-dashboard`(`ai`를 설치하면 `rag-api`, `dagster`도)를 ArgoCD에 등록합니다. ArgoCD는 GitHub `main`을 배포하므로 고친 파일은 push 해 둡니다.

---

## 6. 설치 후 설정

### 6.1 Keycloak

`https://keycloak-admin.cnapcloud.com/admin/master/console/`에 `admin`으로 로그인합니다. 비밀번호는 다음으로 확인합니다.

```bash
sops -d modules/identity/keycloak/kustomize/overlays/dev/secrets/sops/keycloak.enc.env | grep admin-password
```

1. `cnap` realm에 사용자를 만들고 `admin` 그룹에 추가. 이메일, 이름, 성 필수 ([Keycloak 6.4](identity/keycloak.md#64-사용자-생성))
2. 메일 확인이 필요하면 **Realm settings** → **Email** → **Test connection**
3. 네이버 로그인을 쓰면 Client ID·Secret 등록 ([Keycloak 6.6](identity/keycloak.md#66-네이버-로그인-설정))

### 6.2 동작 확인

1. `https://httpbin.cnapcloud.com/headers` → 로그인 → `https://mailpit.cnapcloud.com`의 인증코드 입력 → 응답에 `X-Auth-Request-User` 표시
2. `https://grafana.cnapcloud.com`에 `cnap` 계정으로 로그인

### 6.3 GitOps Dashboard (`cicd`)

`https://gitops.cnapcloud.com`의 Admin 화면에 [Jenkins token](cicd/dashboard.md#72-jenkins-연동-조회-전용-token)과 [ArgoCD token](cicd/dashboard.md#73-argocd-연동-조회-전용-token)을 입력합니다.

---

## 7. Troubleshooting

| 증상 | 해결 |
|------|------|
| `missing tool` | `make install-tools` |
| `key file not found`, `no key` | `make setup`. 이 PC에 키가 없으면 백업한 파일 복사 ([4.2](#42-적용)) |
| `SOPS decryption failed`, `the key file differs` | 이 저장소의 키 파일인지 확인 |
| `cannot reach the cluster` | `kubectl config current-context` 확인 |
| `make setup can only be used before installation` | 이미 설치한 클러스터. stack 추가·삭제는 `make install` |
| `using a Harbor image but there is no Harbor` | `make setup` |
| `keycloak-user-storage`가 `ImagePullBackOff` | CI/CD의 첫 빌드를 기다림 |
| MinIO 콘솔에 Keycloak 로그인 버튼이 없음 | `core`가 모두 `Healthy`인지 확인하고 `make install` 다시 실행 |
| `differs from origin/main` | `make setup`으로 commit, push. 관계없는 파일은 commit 하거나 치움 |
| 설치가 `OutOfSync`, `Missing`에서 멈춤 | 앞 순서의 `Healthy`가 아닌 앱을 해결. `cicd`는 대개 Jenkins 첫 빌드 대기 |
| 새 커밋이 반영되지 않고 sync가 `Running` | UI의 **SYNC STATUS** → **Terminate**, 이어서 **SYNC** |

`core`만 설치하면 Grafana의 `ClickHouse` 데이터소스(`ai` 필요)와 Alertmanager의 `alerta-receiver`는 실패하며, 다른 동작에는 영향이 없습니다.

---

## 8. 운영

### 8.1 stack 추가·삭제

`setup/envs/dev/config.yaml` 파일의 `stacks` 줄을 고칩니다.

```yaml
stacks: [core, cicd, ai]     # 예: ai 추가
```

설치할 때 쓴 명령을 다시 실행합니다. 여러 번 실행해도 됩니다. ArgoCD로 설치한 클러스터에서는 `config.yaml`의 commit, push까지 합니다.

```bash
make install                 # 수동 설치한 클러스터는 make install type=manual
```

- 목록에 더한 stack은 설치
- 목록에서 뺀 stack은 `[y/N]` 확인 후 삭제. 데이터는 되돌릴 수 없음
- `core`, `cicd`는 뺄 수 없음

8.2와 8.3은 ArgoCD로 설치한 클러스터에 해당합니다.

### 8.2 변경 반영

- `main`에 push 하면 확인 없이 반영하고, Git에서 지운 리소스는 클러스터에서도 삭제
- push 전에 `git pull --rebase` (Kargo가 이미지 태그를 `main`에 커밋)
- 클러스터에서 직접 바꾼 값은 되돌리지 않음. UI의 **SYNC**로 맞춤

### 8.3 auto-sync를 앱별로 켜고 끄기

RollingSync를 쓰는 동안에는 모든 Application의 auto-sync가 꺼져 있어 UI에서 켜거나 끌 수 없습니다. 시험이나 롤백이 불편하면 설치가 끝난 뒤 아래처럼 바꿉니다.

> **주의**: 이렇게 바꾸면 이후 ArgoCD로 stack을 더해 설치할 때 설치 순서가 보장되지 않습니다.

```bash
make remove-rollingsync      # 앱별 auto-sync 사용
make restore-rollingsync     # 설치 순서를 보장하는 RollingSync로 복귀
```

두 명령은 commit, push까지 합니다. 앱별 auto-sync는 UI의 앱 **DETAILS**에서 켜고 끕니다.

> **참고**: `make install`은 `restore-rollingsync`를 실행하고 설치합니다.

---

## 9. 참고

### 9.1 설정과 비밀값

- `make setup`은 설치 전에만 실행 가능. `make setup NEW=1`은 비밀값을 모두 새로 만듦
- 설치 후 비밀값 수정: `sops setup/envs/dev/secrets.enc.yaml`로는 입력 파일만 바뀜. 모듈의 `secrets/` 파일을 `sops`로 고치고 commit, push. DB 비밀번호는 바꾸지 않음
- 다른 PC에서 `sops`를 쓰려면 키 파일을 복사하고 `gpg --import modules/cicd/argocd/kustomize/base/secrets/.gpg/*-key.asc`
- 바꾸는 값과 위치: `setup/rules/`
- 같은 값을 써야 하는 비밀값: [계정·키 짝](reference/secret-pairs.md)
- NetworkPolicy와 admission 정책: [접근 차단 정책](reference/policy.md)

### 9.2 인증서

같은 인증서는 1주에 5번까지만 발급됩니다. 클러스터나 `system` 네임스페이스를 지우기 전에 저장합니다.

```bash
make cert-backup      # 이 PC의 ~/public-tls-backup.yaml에 저장 (개인 키 포함)
```

클러스터를 새로 설치할 때 이 파일이 있으면 `make install`이 자동으로 넣습니다. 따로 복사하지 않습니다. 파일이 다른 곳에 있으면 `make install CERT_BACKUP=<경로>`로 지정합니다.

### 9.3 와일드카드 DNS를 쓸 수 없는 경우

다음 호스트(`<이름>.cnapcloud.com`)를 Ingress IP로 등록합니다. 로컬 환경(Kind)은 `/etc/hosts`와 CoreDNS `Corefile`의 `hosts` 블록에 등록합니다.

| stack | 호스트 |
|------|------|
| `core` | `keycloak`, `keycloak-admin`, `inicis`, `mailpit`, `minio`, `oauth2-proxy`, `httpbin`, `httpbin-api`, `grafana`, `prometheus`, `alertmanager`, `kong-manager`, `kong-admin`, `kong-proxy` |
| `cicd` | `argocd`, `harbor`, `jenkins`, `kargo`, `gitops` |
| `ai` | `chat`, `chat-admin`, `litellm`, `langfuse`, `rag-admin`, `qdrant`, `dagster`, `dagster-admin` |
| `telemetry` | `opensearch`, `jaeger`, `otlp`, `otel` |
| `mq` | `rabbit`, `kafka` |
| `demo` | `react-keycloak` |

### 9.4 수동 설치 옵션

- stack 하나만: `make core`, `make cicd`, `make ai` 등
- 모듈 하나만: `modules/<영역>/<모듈>`에서 `make preview`, `make apply`
- `metallb`, `ingress` 설정은 설치할 때만 적용
- `FORCE_IMPORT=1`은 운영 중인 Keycloak 설정을 파일로 덮어씀
- ArgoCD로 넘기기: `kubectl diff`로 확인한 뒤 `make -C modules/cicd/argocd gpg-secret`, `kubectl apply -f apps/overlays/dev/root.yaml`

### 9.5 다른 환경

기본은 `dev`이며 `export DEPLOY_ENV=<환경>`으로 바꿉니다. `setup/envs/`, `apps/overlays/`, `modules/…/overlays/`의 해당 환경 폴더를 읽습니다. `stg`, `prd`는 모듈 overlay가 없는 예제라 아직 설치할 수 없습니다.
