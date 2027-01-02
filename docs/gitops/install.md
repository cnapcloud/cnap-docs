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
| Kubernetes | 1.30 이상, 워커 3개 이상, 기본 StorageClass와 `local-path` |
| 메모리 | `ai`까지 요청 합계 약 16Gi, 빌드 중 최대 4.5Gi 추가 |
| 작업 PC | `git`, `make`, `curl`. macOS에 `gpg`가 없으면 Homebrew |

다음도 필요합니다.

- 이 저장소의 fork, GitHub token(저장소 읽기·쓰기, ghcr.io pull)
- Cloudflare에서 관리하는 도메인, Cloudflare API token(DNS 편집)
- MetalLB를 설치하면 MetalLB에 줄 빈 IP 범위

클러스터의 기본 StorageClass가 이미 block storage인 경우는 `local-path` 대신 그 StorageClass를 씁니다 ([9.5](#95-기본-storageclass가-이미-block-storage인-경우)).

---

## 2. DNS 등록

Ingress IP를 와일드카드로 등록합니다. IP는 MetalLB 범위 안에서 정하고, 기존 Ingress controller를 쓰면 그 IP입니다. 사설 IP는 Cloudflare 프록시를 끕니다 (DNS only). 와일드카드를 쓸 수 없으면 [9.2](#92-와일드카드-dns를-쓸-수-없는-경우)을 봅니다.

```
*.cnapcloud.com  →  <INGRESS_IP>
```

---

## 3. 저장소와 도구

```bash
git config --global credential.helper store
git config --global user.name "<이름>"
git config --global user.email "<이메일>"

git clone https://github.com/cnapcloud/gitops.git && cd gitops   # fork 했으면 그 주소. Password에 token
git push --dry-run       # Everything up-to-date면 정상
make install-tools       # kubectl, kustomize, helm, sops를 ~/.local/bin에 설치
kubectl get nodes        # 설치할 클러스터인지 확인. 모두 Ready
```

---

## 4. 설정

`make setup`은 설정과 시크릿을 저장소 파일에 반영하고 commit, push 합니다. 클러스터에는 설치하지 않습니다. 실행할 때마다 비밀번호와 내부용 인증서를 모두 새로 만듭니다. 어느 파일에 어떤 값이 들어가는지는 [설정 규칙](setup/rules.md)에 있습니다.

stack은 함께 설치하는 모듈 묶음입니다 (`core`, `cicd`, `ai` 등). stack이 설치된 클러스터에는 `make setup`을 적용할 수 없으며, 설치한 뒤에는 다음 방법으로 바꿉니다.

- stack 추가·삭제: `config.yaml`의 `stacks`를 고친 뒤 `make install` ([8.1](#81-stack-추가삭제))
- 시크릿 수정: 모듈의 시크릿 파일을 `sops`로 고친 뒤 commit, push ([시크릿 수정](setup/config.md#4-시크릿-수정)). 같은 값을 쓰는 파일은 함께 고침 ([계정·키 짝](setup/secret-pairs.md))

작업 대상 overlay를 정합니다. 아래 경로는 기본값 `dev` 기준입니다 ([배포 환경 설정](#94-배포-환경-설정)).

```bash
export DEPLOY_ENV=dev
```

### 4.1 배포 설정

`setup/envs/dev/config.yaml`을 고칩니다. 저장소에는 현재 값이 들어 있으므로 자기 환경과 다른 값만 바꿉니다. 입력값은 [config.yaml 항목](setup/config.md#1-configyaml), stack은 [stack 목록](setup/config.md#2-stack)을 참고합니다.

### 4.2 시크릿 설정

양식을 복사해 token, API 키를 적습니다 ([시크릿 항목](setup/config.md#3-secretsyaml)).

```bash
cp setup/envs/secrets.example.yaml setup/envs/dev/secrets.yaml
```

적용합니다. `Apply?`, `Commit and push?`를 물으면 `y`를 입력합니다.

```bash
make setup
```

setup 실행이 완료되면, 키는 Git에 올라가지 않고 잃으면 시크릿을 열 수 없으므로 `modules/cicd/argocd/kustomize/base/secrets/.gpg/`의 키 파일 2개를 백업합니다.

`make setup`을 다시 실행하거나 시크릿, GPG 키를 바꿀 때는 [9.6](#96-make-setup-다시-실행)을 봅니다.

---

## 5. 설치

5.1 (ArgoCD, 기본)과 5.2 (수동) 중 하나를 실행합니다. 두 방법 모두 [호스트 접근 차단 정책](setup/policy.md)을 먼저 적용합니다.

### 5.1 ArgoCD

ArgoCD는 작업 PC의 로컬 파일이 아니라 **GitHub `main` 브랜치**를 설치합니다.

```bash
make install     # ArgoCD를 설치. 나머지는 ArgoCD가 이어서 설치
make status      # 모든 줄이 Synced, Healthy가 될 때까지 반복
```

`make install`은 Keycloak 설치를 최대 20분 기다렸다가 MinIO 콘솔의 Keycloak 로그인을 켭니다. 그 안에 준비되지 않았다는 안내가 나오면, `core`가 모두 `Healthy`가 된 뒤 `make install`을 다시 실행합니다.

아직 차례가 아닌 앱의 `OutOfSync`, `Missing`은 정상입니다. 오래 멈추면 [7장](#7-troubleshooting)을 봅니다.

### 5.2 수동

```bash
make install type=manual     # 명령이 끝나면 완료. 실패하면 원인을 고치고 다시 실행
```

`config.yaml`의 `stacks`를 순서대로 모두 설치합니다.

특정 stack이나 모듈 하나만 설치할 수도 있습니다. `core`는 먼저 설치해야 합니다. `make help`에는 모듈이 설치 순서대로 나오므로, 같은 stack에서는 위에 있는 모듈부터 설치합니다. 그 밖의 옵션은 [9.3](#93-수동-설치-옵션)를 봅니다.

```bash
make ai          # stack 하나
make litellm     # 모듈 하나
```

---

## 6. 설치 후 설정

### 6.1 Keycloak

`https://keycloak-admin.cnapcloud.com/admin/master/console/`에 `admin`으로 로그인합니다. 비밀번호는 다음으로 확인합니다.

```bash
sops -d modules/identity/keycloak/kustomize/overlays/dev/secrets/sops/keycloak.enc.env | grep admin-password
```

1. `cnap` realm에 사용자를 만들고 `admin` 그룹에 추가. 이메일, 이름, 성 필수 ([Keycloak 6.4](identity/keycloak.md#64-사용자-생성))
2. 메일 확인이 필요하면 **Realm settings** → **Email** → **Test connection**
3. 네이버 로그인을 쓰면 네이버에서 발급받은 Client ID·Secret 등록 ([Keycloak 6.6](identity/keycloak.md#66-네이버-로그인-설정))
4. 로그인 화면의 간편인증은 목업이라 실제 본인인증을 하지 않음([Keycloak 6.7](identity/keycloak.md#67-간편인증-목업))

### 6.2 동작 확인

1. (`demo`) `https://httpbin.cnapcloud.com/headers` → 로그인 → `https://mailpit.cnapcloud.com`의 인증코드 입력 → 응답에 `X-Auth-Request-User` 표시
2. `https://grafana.cnapcloud.com`에 `cnap` 계정으로 로그인

### 6.3 GitOps Dashboard (`cicd`)

`https://gitops.cnapcloud.com`의 Admin 화면에 [Jenkins token](cicd/dashboard.md#72-jenkins-연동-조회-전용-token)과 [ArgoCD token](cicd/dashboard.md#73-argocd-연동-조회-전용-token)을 입력합니다.

### 6.4 모듈 배포 설정 변경

모듈 배포 설정을 바꾸려면 `modules/<영역>/<모듈>/kustomize/`를 고친 뒤 commit, push 합니다.

- ArgoCD로 관리하는 모듈은 자동 반영 ([8.2](#82-변경-반영))
- 그 외 모듈은 `modules/<영역>/<모듈>`에서 `make apply`

---

## 7. Troubleshooting

| 증상 | 해결 |
|------|------|
| `missing tool`, `old tool` | `make install-tools` |
| `key file not found` | 백업한 키 파일을 `.gpg/`에 복사. 없으면 `make setup` |
| `SOPS decryption failed` | 저장소를 암호화한 키를 `gpg --import` |
| `cannot open .../secrets.enc.yaml`, `no input values` | 키 파일 복사 또는 `secrets.yaml` 작성 ([4.2](#42-시크릿-설정)) |
| `cannot reach the cluster` | `kubectl config current-context` 확인 |
| `make setup can only be used before installation` | 이미 설치한 클러스터. stack 추가·삭제는 `make install` |
| `using a Harbor image but there is no Harbor` | `make setup` |
| `keycloak-user-storage`가 `ImagePullBackOff` | CI/CD의 첫 빌드를 기다림 |
| MinIO 콘솔에 Keycloak 로그인 버튼이 없음 | `core`가 모두 `Healthy`인지 확인하고 `make install` 다시 실행 |
| `differs from origin/main` | pull 후 바뀐 파일을 commit, push 하거나 치움 |
| 설치가 `OutOfSync`, `Missing`에서 멈춤 | `make status`에서 `Healthy`가 아닌 앱 중 `STEP`이 가장 앞인 것을 해결. `cicd`는 대개 Jenkins 첫 빌드 대기 |
| 앱의 `SYNC`가 `Unknown`이고 오류에 `could not decrypt`와 `(cached)`가 있음 | 복호화 실패 결과가 캐시에 남음. `kubectl -n cicd annotate applications.argoproj.io --all argocd.argoproj.io/refresh=hard --overwrite`로 모든 앱을 hard refresh |
| 새 커밋이 반영되지 않고 sync가 `Running` | UI의 **SYNC STATUS** → **Terminate**, 이어서 **SYNC** |

`ai`를 설치하지 않으면 Grafana의 `ClickHouse` 데이터소스는 연결되지 않습니다. Alerta는 이 저장소에 없어 Alertmanager의 `alerta-receiver` 전송도 실패합니다. 다른 동작에는 영향이 없습니다.

---

## 8. 운영

### 8.1 stack 추가·삭제

`setup/envs/dev/config.yaml` 파일의 `stacks` 줄을 고칩니다 ([stack 목록](setup/config.md#2-stack)).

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

```bash
make auto-sync                    # 모든 앱의 auto-sync 켜기 (enabled=true)
make auto-sync enabled=false      # 설치 순서를 보장하는 RollingSync로 복귀
```

두 명령은 commit, push까지 합니다. 앱 하나만 켜거나 끄려면 UI의 앱 **DETAILS**에서 바꿉니다 (`admin` 그룹).

> **참고**: `make install`은 RollingSync로 되돌린 뒤 설치합니다. 앱별 auto-sync를 계속 쓰려면 설치 후 `make auto-sync`를 다시 실행합니다.

---

## 9. 참고

### 9.1 인증서

같은 인증서는 1주에 5번까지만 발급됩니다. 클러스터나 `system` 네임스페이스를 지우기 전에 저장합니다.

```bash
make cert-backup      # 이 PC의 ~/public-tls-backup.yaml에 저장 (개인 키 포함)
```

클러스터를 새로 설치할 때 이 파일이 있으면 `make install`이 자동으로 넣습니다. 따로 복사하지 않습니다. 파일이 다른 곳에 있으면 `make install CERT_BACKUP=<경로>`로 지정합니다.

### 9.2 와일드카드 DNS를 쓸 수 없는 경우

다음 호스트(`<이름>.cnapcloud.com`)를 Ingress IP로 등록합니다. 로컬 환경(Kind)은 `/etc/hosts`와 CoreDNS `Corefile`의 `hosts` 블록에 등록합니다.

| stack | 호스트 |
|------|------|
| `core` | `keycloak`, `keycloak-admin`, `inicis`, `mailpit`, `minio`, `oauth2-proxy`, `grafana`, `prometheus`, `alertmanager`, `kong-manager`, `kong-admin`, `kong-proxy` |
| `cicd` | `argocd`, `harbor`, `jenkins`, `kargo`, `gitops` |
| `ai` | `chat`, `chat-admin`, `litellm`, `langfuse`, `rag-admin`, `qdrant`, `dagster`, `dagster-admin` |
| `telemetry` | `opensearch`, `jaeger`, `otlp`, `otel` |
| `mq` | `rabbit`, `kafka` |
| `demo` | `httpbin`, `httpbin-api`, `react-keycloak` |

### 9.3 수동 설치 옵션

- manifest 확인과 적용만: `modules/<영역>/<모듈>`에서 `make preview`, `make apply`
- `metallb`, `ingress` 설정은 설치할 때만 적용
- `FORCE_IMPORT=1`은 운영 중인 Keycloak 설정을 파일로 덮어씀
- ArgoCD로 넘기기: `kubectl diff`로 확인한 뒤 `make -C modules/cicd/argocd gpg-secret`, `kubectl apply -f apps/overlays/dev/root.yaml`

### 9.4 배포 환경 설정

기본은 `dev`이며 `export DEPLOY_ENV=<환경>`으로 바꿉니다. `setup/envs/`, `apps/overlays/`, `modules/…/overlays/`의 해당 환경 폴더를 읽습니다. `stg`, `prd`는 대부분의 모듈에 overlay가 없는 예제라 아직 설치할 수 없습니다.

### 9.5 기본 StorageClass가 이미 block storage인 경우

이 설치는 기본 StorageClass를 NFS로 씁니다. NFS는 공유 파일 접근에는 적합하지만, PostgreSQL·Kafka처럼 fsync와 파일 잠금에 민감한 워크로드에는 권장되지 않습니다. 이 문제로 영향받을 수 있는 모듈(`data/cnpg-cluster`, `data/mongodb`, `data/opensearch-cluster`, `data/qdrant`, `ai/langfuse`, `ai/librechat`, `mq/rabbitmq`, `mq/kafka`)은 대신 로컬 block storage인 `local-path`를 씁니다.

클러스터의 기본 StorageClass가 이미 고성능 block storage(SSD·NVMe 등)라면 `local-path`를 따로 쓸 이유가 없습니다. 이때는 위 모듈의 `storageClassName`(또는 `storageClass`) 값을 `local-path` 대신 기본 StorageClass 이름으로 바꿉니다.

### 9.6 `make setup` 다시 실행

`make setup`을 다시 실행하거나 시크릿을 바꿀 때는 다음을 확인합니다.

- 이미 암호화에 쓴 GPG 키가 존재하고 `secrets.yaml` 없이 실행하면 `secrets.enc.yaml`의 입력값(token, API 키)을 다시 사용함
- 설치 전에 시크릿 항목을 바꿀 때는 `sops setup/envs/dev/secrets.enc.yaml`로 고친 뒤 `make setup` 실행
- stack이 하나라도 설치되어 있으면 `make setup`은 실행되지 않음. 설치한 뒤에는 [시크릿 수정](setup/config.md#42-설치-후) 참고
- GPG 키를 새로 만들 때는 키 파일을 백업한 뒤 다음을 실행. 파일과 gpg 양쪽의 키를 지워야 새 키를 만듦

  ```bash
  sops -d setup/envs/dev/secrets.enc.yaml > setup/envs/dev/secrets.yaml   # 기존 키로 입력값을 풀어 둠
  rm modules/cicd/argocd/kustomize/base/secrets/.gpg/*.asc
  gpg --delete-secret-and-public-key <KEY_ID>                              # .sops.yaml의 pgp 값
  make setup                                                               # 새 키 생성, secrets.yaml은 삭제됨
  ```
