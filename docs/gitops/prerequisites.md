---
title: "Prerequisites"
sidebar_position: 1
---

클러스터에 플랫폼을 설치하기 전의 준비와, 설치한 뒤의 공통 설정을 다룹니다.

- **설치 방법**: [수작업 설치 (`make`)](install-manual.md), [ArgoCD 기반 설치](install-argocd.md)
- **참고 문서**: [호스트 접근 차단 정책](policy.md), [계정·키 짝 맞추기](secret-pairs.md)

---

## 1. 개요

설치 방법은 두 가지이며, 준비(2장)와 설치 후 설정(4장)은 같습니다.

| 구분 | 수작업 (`make`) | ArgoCD 기반 |
|------|------|------|
| 실행 | `make up`, `make cicd`, `make ai` | `make install` |
| 설치 대상의 원본 | 작업 PC 의 파일 | GitHub `main` |
| 이후 변경 반영 | `make apply` | push 하면 자동 |
| 선택 설치 | 모듈 하나씩 가능 | stack(`core`, `cicd`, `ai` 등) 단위 |
| 적합한 경우 | 일부 모듈만 설치, 변경을 시험 | 새 클러스터 전체 설치와 운영 |

관련 소스 코드는 Private Repository 입니다. 접근이 필요하면 권한을 요청합니다 ([GitHub Repository](https://github.com/cnapcloud/gitops.git)).

---

## 2. 사전 요구사항

### 2.1 클러스터

| 항목 | 조건 |
|------|------|
| Kubernetes | 1.30 이상, 워커 노드 3개 이상 |
| StorageClass | 기본 StorageClass 와 `local-path` |
| LoadBalancer | MetalLB 가 쓸 IP 범위. LoadBalancer 를 제공하는 환경은 수작업 방식에서 `metallb` 를 제외 |
| 메모리 | `core`·`cicd`·`ai` 의 요청 합계 약 16Gi, 빌드 중에는 에이전트당 1.5Gi 추가 (최대 3개) |
| 아키텍처 | amd64 worker (Harbor). arm64 worker 는 선택 (BuildKit 의 `dev` overlay 가 우선 사용) |

### 2.2 도구

| 도구 | 용도 |
|------|------|
| `kubectl`, `kustomize`, `helm` | 배포 |
| `sops`, `gpg`, SopsSecretGenerator | 암호화 파일 |
| `make`, `python3`, `perl`, `jq`, `openssl`, `htpasswd` | 설치 타깃과 `make init` |

Linux 설치 예시입니다. macOS 는 SopsSecretGenerator 의 darwin 바이너리를 사용합니다.

```bash
ARCH=amd64   # amd64, arm64

# SOPS
curl -sLo sops https://github.com/getsops/sops/releases/download/v3.9.0/sops-v3.9.0.linux.${ARCH}
sudo install -m 755 sops /usr/local/bin/sops

# kubectl
curl -sLO "https://dl.k8s.io/release/v1.37.4/bin/linux/${ARCH}/kubectl"   # 버전은 클러스터에 맞춤
sudo install -m 755 kubectl /usr/local/bin/kubectl

# Helm
curl -sL https://get.helm.sh/helm-v3.17.1-linux-${ARCH}.tar.gz | tar -xz
sudo install -m 755 linux-${ARCH}/helm /usr/local/bin/helm

# Kustomize
curl -sL https://github.com/kubernetes-sigs/kustomize/releases/download/kustomize%2Fv5.6.0/kustomize_v5.6.0_linux_${ARCH}.tar.gz | tar -xz
sudo install -m 755 kustomize /usr/local/bin/kustomize

# SopsSecretGenerator
PLUGIN_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/kustomize/plugin/goabout.com/v1beta1/sopssecretgenerator"
mkdir -p "$PLUGIN_DIR"
curl -sLo "$PLUGIN_DIR/SopsSecretGenerator" \
  https://github.com/goabout/kustomize-sopssecretgenerator/releases/download/v1.6.0/SopsSecretGenerator_1.6.0_linux_${ARCH}
chmod +x "$PLUGIN_DIR/SopsSecretGenerator"
```

### 2.3 저장소와 GPG 키

```bash
git clone https://github.com/cnapcloud/gitops.git
cd gitops
```

암호화 파일을 풀려면 GPG 키가 필요합니다. 키 파일은 ArgoCD 도 쓰므로 다음 위치에 둡니다. `.gpg/` 는 git 에서 제외됩니다.

```
modules/cicd/argocd/kustomize/base/secrets/.gpg/
├── private-key.asc
└── public-key.asc
```

**저장소의 키를 그대로 쓰는 경우** 전달받은 키 파일을 위 위치에 복사한 뒤 등록합니다.

```bash
mkdir -p modules/cicd/argocd/kustomize/base/secrets/.gpg
cp <받은 위치>/private-key.asc <받은 위치>/public-key.asc modules/cicd/argocd/kustomize/base/secrets/.gpg/

gpg --import modules/cicd/argocd/kustomize/base/secrets/.gpg/*.asc
sops -d init/envs/dev/secrets.enc.yaml >/dev/null && echo OK
```

**새 키를 만드는 경우** 암호(passphrase) 없이 만들고, `.sops.yaml` 의 `pgp` 두 곳을 새 fingerprint 로 바꿉니다.

```bash
gpg --batch --passphrase '' --quick-generate-key "gitops sops" default default 0
gpg --list-keys --with-colons "gitops sops" | awk -F: '$1=="fpr"{print $10; exit}'

DIR=modules/cicd/argocd/kustomize/base/secrets/.gpg
mkdir -p $DIR
gpg --armor --export-secret-keys <FINGERPRINT> > $DIR/private-key.asc
gpg --armor --export <FINGERPRINT> > $DIR/public-key.asc
```

**주의**: 새 키로는 기존 암호화 파일을 열 수 없으므로 2.4 를 실행해 비밀값을 새로 만듭니다. 개인 키는 별도 저장소에 보관합니다.

### 2.4 환경 값

도메인, 저장소, 키가 지금과 같으면 건너뜁니다.

1. 도메인, 저장소 주소, 이메일, IP 를 `init/envs/dev/config.yaml` 에 적음
2. 토큰과 API 키를 `init/envs/dev/secrets.enc.yaml` 에 적음

   ```bash
   sops init/envs/dev/secrets.enc.yaml
   ```

   GPG 키를 새로 만든 경우는 파일을 열 수 없으므로, 양식(`init/envs/dev/secrets.example.yaml`)으로 다시 만듭니다.

   ```bash
   cp init/envs/dev/secrets.example.yaml init/envs/dev/secrets.enc.yaml
   sops --encrypt --in-place init/envs/dev/secrets.enc.yaml
   sops init/envs/dev/secrets.enc.yaml
   ```

3. 적용 후 커밋, push

   ```bash
   make init            # 미리보기. 바뀔 파일과 경고 출력
   make init APPLY=1    # 도메인 등을 바꾸고 비밀값을 새로 만듦
   git add -A && git commit -m "init: 환경 값 적용" && git pull --rebase && git push
   ```

| 명령 | 동작 |
|------|------|
| `make init APPLY=1` | 도메인 등을 바꾸고 비밀값을 모두 새로 만듦 |
| `make init ONLY=config APPLY=1` | 도메인 등만 바꿈. 비밀번호는 그대로 |

- 바꾸는 값과 위치: `init/config/rules.yaml`(평문), `init/secrets/rules.yaml`(암호화 파일)
- `github.token` 은 ArgoCD 의 저장소 읽기, Kargo 의 커밋, ghcr.io 이미지 조회와 pull 에 사용
- 입력 파일은 환경별(`init/envs/<환경>/`), 규칙은 공통. 환경은 `make init DEPLOY_ENV=<환경>` 으로 고름 (기본 `dev`)
- `init/envs/stg`, `init/envs/prd` 는 예제(`example.com`, 임의의 비밀값). 모듈 overlay 가 없어 아직 설치에 쓸 수 없음
- `dev` 가 아닌 환경은 `overlays/<환경>` 만 바꿈. 비밀값은 `base` 의 비밀 파일을 overlay 로 옮긴 뒤에 만들 수 있음

**주의**: `make init APPLY=1` 은 설치 전에만 실행합니다. 설치된 클러스터의 비밀번호와 어긋납니다.

### 2.5 DNS 와 인증서

다음 호스트(`<이름>.cnapcloud.com`)를 Ingress IP(`lb.ingress-ip`)로 등록합니다.

| 묶음 | 호스트 |
|------|------|
| `core` | `keycloak`, `keycloak-admin`, `inicis`, `mailpit`, `minio`, `oauth2-proxy`, `httpbin`, `httpbin-api`, `grafana`, `prometheus`, `alertmanager`, `kong-manager`, `kong-admin`, `kong-proxy` |
| `cicd` | `argocd`, `harbor`, `jenkins`, `kargo`, `gitops` |
| `ai` | `chat`, `chat-admin`, `litellm`, `langfuse`, `rag-admin`, `qdrant`, `dagster`, `dagster-admin` |
| 텔레메트리 | `opensearch`, `jaeger`, 클러스터 밖에서 trace 를 보낼 때 `otlp`, `otel` |
| 메시징 | `rabbit`, `kafka` |
| 그 밖 | `kibana` (ECK), `react-keycloak` (데모) |

인증서는 cert-manager 가 Cloudflare DNS-01 로 `*.cnapcloud.com` 을 발급하고 Reflector 가 네임스페이스에 복제합니다 ([cert-manager](system/cert-manager.md)).

- Ingress 의 `secretName` 은 `public-tls`
- Cloudflare DNS-01 `ClusterIssuer` 는 하나만 활성화
- 같은 인증서는 Let's Encrypt 에서 1주에 5번까지 발급. cert-manager 를 지우고 다시 설치할 때는 아래처럼 재사용

**인증서 재사용**  
cert-manager 를 지울 때는 먼저 발급받은 인증서(`public-tls` Secret)를 저장해 둡니다. 파일에는 개인 키가 있으므로 저장소 밖에 둡니다.

- cert-manager 만 삭제(`make delete`): CRD 와 `Certificate` 는 삭제되고 Secret 은 남음. 다시 설치하면 남은 Secret 을 사용
- 클러스터 또는 `system` 네임스페이스까지 삭제: Secret 도 삭제됨. 설치(`make up`, `make install`)하기 전에 저장한 파일을 넣음

```bash
# 지우기 전: 저장
kubectl -n system get secret public-tls -o json \
  | jq 'del(.metadata.uid, .metadata.resourceVersion, .metadata.creationTimestamp, .metadata.ownerReferences, .metadata.managedFields)' \
  > ~/public-tls-backup.yaml

# Secret 이 없어진 경우: 설치 전에 넣기
make bootstrap && kubectl apply -f ~/public-tls-backup.yaml
```

**로컬 환경(Kind 등)**  
DNS 대신 `/etc/hosts` 에 등록하고, 클러스터 안에서도 접근하도록 CoreDNS 의 `Corefile` 에 추가합니다.

```
hosts {
  <INGRESS_IP> keycloak.cnapcloud.com
  <INGRESS_IP> harbor.cnapcloud.com
  fallthrough
}
```

### 2.6 준비 확인

설치 방법과 관계없이 저장소 최상위 폴더에서 확인합니다.

```bash
# 도구: 아무것도 출력되지 않아야 함
for t in kubectl kustomize helm sops gpg htpasswd openssl perl; do command -v $t >/dev/null || echo "도구 없음: $t"; done

kubectl config current-context   # 설치할 클러스터인지 확인
kubectl get nodes                # 모두 Ready
sops -d init/envs/dev/secrets.enc.yaml >/dev/null && echo OK     # GPG 키 확인
```

---

## 3. 설치

| 방법 | 가이드 |
|------|------|
| 수작업 (`make`) | [수작업 설치](install-manual.md) |
| ArgoCD 기반 | [ArgoCD 설치](install-argocd.md) |

새 클러스터의 Harbor 는 비어 있습니다. `keycloak-user-storage` 가 Harbor 주소를 가리키면 `modules/identity/keycloak/kustomize/overlays/dev/kustomization.yaml` 의 `images` 를 외부 주소로 바꾸고 시작합니다. ArgoCD 방식은 push 까지 합니다.

```yaml
images:
- name: docker.io/cnapcloud/keycloak-user-storage
  newName: docker.io/cnapcloud/keycloak-user-storage
  newTag: 0.0.1
```

설치한 뒤에는 Jenkins 빌드를 Harbor 에 올리고, Kargo 가 저장소의 주소와 태그를 Harbor 로 바꿉니다. `rag-api`, `dagster` 는 `ghcr.io` 이미지를 쓰므로 바꿀 것이 없습니다.

---

## 4. 설치 후 설정

두 방법에 공통이며 손으로 하는 작업입니다.

| 순서 | 작업 | 가이드 |
|------|------|------|
| 1 | `cnap` realm 에 사용자를 만들고 `admin` 그룹에 추가 (이메일, 이름, 성 필수). `keycloak-user-storage` 가 `Running` 이어야 함 | [Keycloak](identity/keycloak.md) 6.4 |
| 2 | 메일 확인이 필요하면 **Realm settings** → **Email** → **Test connection** | [Keycloak](identity/keycloak.md) 5.1 |
| 3 | 대시보드 Admin 화면에 Jenkins token 입력 | [GitOps Dashboard](cicd/dashboard.md) 7.2 |
| 4 | 대시보드 Admin 화면에 ArgoCD token 입력 | [GitOps Dashboard](cicd/dashboard.md) 7.3 |
| 5 | 네이버 로그인을 쓰면 Client ID·Secret 등록 | [Keycloak](identity/keycloak.md) 6.6 |

- `gemini.api-key`, `tavily.api-key` 는 2.4 에서 비워 두면 해당 기능만 동작하지 않음
- 대시보드의 export 파일에는 token 이 `********` 로 저장되므로, import 한 뒤 다시 입력

**Keycloak 관리자 로그인** 주소는 `https://keycloak-admin.cnapcloud.com/admin/master/console/`, 계정은 `admin` 입니다. 비밀번호는 SOPS 파일에 있습니다.

```bash
sops -d modules/identity/keycloak/kustomize/overlays/dev/secrets/sops/keycloak.enc.env | grep admin-password
```

### 4.1 동작 확인

1. `https://httpbin.cnapcloud.com/headers` 접속 → 로그인 → `https://mailpit.cnapcloud.com` 의 인증코드 입력 → 응답에 `X-Auth-Request-User`, `Authorization: Bearer ...` 헤더 표시
2. `https://grafana.cnapcloud.com` 에 `cnap` 계정으로 로그인
3. `https://prometheus.cnapcloud.com/targets` 의 수집 대상이 `UP`
4. PostgreSQL 백업 확인 (`True`)

   ```bash
   kubectl get cluster.postgresql.cnpg.io -n data pg-cluster \
     -o jsonpath='{.status.conditions[?(@.type=="ContinuousArchiving")].status}'
   ```
