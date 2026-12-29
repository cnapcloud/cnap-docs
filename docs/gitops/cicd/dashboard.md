---
title: "GitOps Dashboard"
sidebar_position: 5
---

Kubernetes 도구(Jenkins, ArgoCD, Prometheus 등)의 상태를 한 화면에서 보고 Admin 화면에서 도구를 등록하는 대시보드입니다.

- **버전**: 이미지 태그 `g<SHA 7자리>`, Kargo 가 관리
- **네임스페이스**: `cicd`
- **접속 URL**: `https://gitops.cnapcloud.com` (Kong OIDC, Keycloak `cnap` realm)
- **의존성**: [Jenkins](jenkins/jenkins.md), [Harbor](harbor.md), [ArgoCD](argocd.md), [Kargo](kargo.md), [Kong](../edge/kong.md), [CNPG Cluster](../data/cnpg-cluster.md), [Redis HA](../data/redis-ha.md)

---

## 1. 개요

애플리케이션 소스는 [cnapcloud/gitops-dashboard](https://github.com/cnapcloud/gitops-dashboard) 에 있고, 이 저장소는 배포 매니페스트만 가집니다. Admin 화면은 `admin` 그룹 계정만 사용합니다.

```text
gitops-dashboard push (main)
  → Jenkins  gitops-dashboard-backend, gitops-dashboard-frontend  (2분 주기 scan, amd64·arm64 이미지)
  → Harbor   library/gitops-dashboard-{backend,frontend}:g<SHA 7자리>
  → Kargo    Warehouse gitops-dashboard → Stage gitops-dashboard-dev
             overlays/dev 의 images.newTag 를 main 에 commit
  → ArgoCD   gitops-dashboard sync (자동, prune, selfHeal)
             → Job: Kong 라우트 등록, 빈 DB 면 설정 import
```

이미지 태그는 Kargo 가 올리므로 직접 고치지 않습니다. 환경변수나 리소스는 이 저장소를 고쳐 `main` 에 push 합니다.

---

## 2. 사전 요구사항

- `make up`, `make cicd` 가 끝난 클러스터
- **DNS**: `gitops.cnapcloud.com` 등록
- `cnap` realm 의 `gitops` client 와 `admin` 그룹 (realm import 로 생성)
- CNPG 의 `gitops` 계정과 DB (CNPG 클러스터 생성 시 함께 생성)

---

## 3. 디렉터리 구조

```
modules/cicd/dashboard/
├── Makefile                          # preview / apply / delete
└── kustomize/
    ├── base/
    │   ├── configmaps/
    │   │   ├── kong.yaml             # Kong 서비스, 라우트, OIDC (deck 형식)
    │   │   ├── tool-types.yaml       # 도구 종류와 입력 필드
    │   │   └── import-config.sh      # 빈 DB 에 설정 import
    │   ├── resources/                # backend, frontend, blackbox-exporter, Job, RBAC, Ingress
    │   └── secrets/sops/             # DB, Redis 비밀번호
    └── overlays/dev/
        ├── kustomization.yaml        # 이미지 태그 (Kargo 가 갱신)
        ├── patches/                  # 환경변수
        ├── configmaps/               # 대시보드 설정 (gitops-config.json)
        └── secrets/sops/             # 암호화 키, 세션 키, client secret
```

`overlays/stg/` 는 Kargo 가 `stg` 로 승격한 이미지 태그만 기록하며 배포에 사용하지 않습니다.

| 리소스 | 용도 |
|--------|------|
| `gitops-dashboard-backend` | API (3000), metrics (9090) |
| `gitops-dashboard-frontend` | nginx (80), metrics (9113) |
| `blackbox-exporter` | 도구 상태 확인. 도구를 등록하면 backend 가 `cicd` 에 `Probe` 를 생성 |
| ServiceAccount `gitops-dashboard` | backend 전용. 권한은 `cicd` 의 `Probe` 조회·생성·수정·삭제 |
| Job `gitops-dashboard-kong-route` | `configmaps/kong.yaml` 을 Kong 에 적용 (`gitops-dashboard` 태그만 관리) |
| Job `gitops-dashboard-config-import` | 빈 DB 에 설정 import |

---

## 4. 사전 설정

### 4.1 Secret

| Secret | 정의 위치 | 용도 |
|--------|-----------|------|
| `postgres-secret` | `base/secrets/sops/` | DB 비밀번호. CNPG `pg-init` 의 `gitops` 와 같아야 함 |
| `redis-secret` | `base/secrets/sops/` | Redis 비밀번호 |
| `encryption-secret` | `overlays/dev/secrets/sops/` | 도구 비밀번호와 token 의 암호화 키 (AES-256-GCM) |
| `session-secret` | `overlays/dev/secrets/sops/` | 세션 쿠키 서명 |
| `gitops-dashboard-kong-oidc` | `overlays/dev/secrets/sops/kong-oidc.enc.env` | Keycloak `gitops` client secret |

다른 파일과 같은 값을 써야 하는 항목은 [계정·키 짝](../secret-pairs.md)을 봅니다.

새 환경의 `encryption-secret` 은 다음과 같이 만듭니다.

```bash
F=modules/cicd/dashboard/kustomize/overlays/<env>/secrets/sops/encryption-secret.enc.env
printf 'key=%s\n' "$(openssl rand -base64 32)" | sops --encrypt --filename-override "$F" \
  --input-type dotenv --output-type dotenv /dev/stdin > "$F"
```

> **주의**: 운영 중에는 이 키를 바꾸지 않습니다. 바꾸면 DB 의 암호문을 읽지 못해 연결 정보를 다시 입력해야 합니다.

---

## 5. 배포

`gitops-dashboard`, `kargo-pipelines` 를 [등록](argocd.md#71-application-등록)한 뒤 저장소 루트에서 실행합니다.

```bash
kubectl -n cicd patch application kargo-pipelines --type merge \
  -p '{"operation":{"sync":{"syncOptions":["ServerSideApply=true"]}}}'
```

이 모듈이 저장소에 추가되기 전에 `make cicd` 를 실행한 클러스터는 NetworkPolicy 와 Jenkins job 을 먼저 반영합니다.

```bash
make cicd-bootstrap
make -C modules/cicd/jenkins apply
```

> **참고**: Harbor 를 새로 만든 환경에서는 overlay 의 태그에 해당하는 이미지가 없습니다. 첫 빌드와 승격이 끝날 때까지 Pod 는 `ImagePullBackOff` 상태입니다.

---

## 6. 설치 후 검증

```bash
kubectl -n kargo get warehouse/gitops-dashboard stage/gitops-dashboard-dev   # Stage 가 Healthy, Ready
kubectl -n cicd get application gitops-dashboard                             # Synced, Healthy
kubectl -n cicd logs job/gitops-dashboard-config-import                      # import 결과 또는 건너뜀
curl -s -o /dev/null -w '%{http_code}\n' https://gitops.cnapcloud.com/       # 302 (Keycloak 로그인)
```

로그인하면 도구 목록과 상태가 보입니다. Jenkins 와 ArgoCD 의 상세 정보는 Admin 화면에서 API token 을 입력해야 조회됩니다. Jenkins 는 7.2, ArgoCD 는 7.3 을 따릅니다.

---

## 7. 운영

### 7.1 대시보드 설정

카테고리, 도구, 연결 정보는 `overlays/dev/configmaps/gitops-config.json` (Admin 화면의 export 형식, 평문)에 있습니다. `gitops-dashboard-config` ConfigMap 이 됩니다. **카테고리가 하나도 없는 DB 에만** import 하므로, 운영 중 변경은 Admin 화면에서 하고 파일은 다음 설치를 위해 갱신합니다.

```bash
# Admin 화면에서 export 한 파일로 덮어쓴 뒤, 내용을 확인하고 commit
cp <export.json> modules/cicd/dashboard/kustomize/overlays/dev/configmaps/gitops-config.json
git diff modules/cicd/dashboard/kustomize/overlays/dev/configmaps/gitops-config.json
```

- Jenkins 와 ArgoCD 의 API token 은 파일에 없음. Admin 화면에서 입력하면 DB 에 암호화해 저장
- export 파일의 암호문은 같은 `encryption-secret` 을 쓰는 환경에서만 복호화 가능
- **commit 전에 `toolAccessConfigs` 확인.** 비밀번호나 token 이 들어 있으면 commit 금지

### 7.2 Jenkins 연동 (조회 전용 token)

Jenkins API token 에는 권한 범위를 지정할 수 없고, 발급한 계정의 권한을 그대로 가집니다. 따라서 `viewer` 그룹(`Overall/Read`, `Job/Read`)에만 속한 전용 계정으로 발급합니다. 대시보드는 Jenkins 를 조회만 합니다.

1. Keycloak `cnap` realm 에 전용 사용자를 생성하고 비밀번호 설정. 이메일, 이름, 성은 필수
2. 사용자의 **Groups** 가 `viewer` 뿐인지 확인. `admin`, `editor` 에는 추가 금지
3. 이 계정으로 `https://jenkins.cnapcloud.com` 에 로그인. 인증코드는 `https://mailpit.cnapcloud.com` 에서 확인
4. 우측 상단 사용자 이름 → **Security** → **API Token** → **Add new token** 으로 발급
5. 대시보드 Admin 화면의 `jenkins` 도구에 입력

| 항목 | 값 |
|------|----|
| API URL | 비움 (도구의 표시 URL `https://jenkins.cnapcloud.com` 사용) |
| Username | Jenkins 사용자 ID (이메일 주소) |
| API Token | 4 에서 발급한 값 |

- 3 의 로그인 없이는 Jenkins 에 사용자와 그룹 정보가 없음
- Keycloak 에서 그룹을 바꾸면 그 계정으로 다시 로그인해야 token 권한에 반영
- API URL 에 내부 주소(`http://jenkins.cicd.svc:8080`)를 넣으면 화면의 Job 링크도 내부 주소가 되어 브라우저에서 열리지 않음

### 7.3 ArgoCD 연동 (조회 전용 token)

ArgoCD 에는 token 발급만 되는 로컬 계정 `dashboard` 가 있고, 권한은 Application 조회(`applications, get`)뿐입니다. 계정과 권한은 `modules/cicd/argocd/kustomize/overlays/dev/helm/values.yaml` 의 `accounts.dashboard`, `policy.csv` 에 있습니다.

1. `admin` 그룹 계정으로 `https://argocd.cnapcloud.com` 에 로그인
2. **Settings** → **Accounts** → `dashboard` → **Tokens** 에서 `Expires In` 에 `3650d` 를 입력하고 **Generate New**
3. 발급한 token 을 대시보드 Admin 화면의 `argocd` 도구에 입력하고 **Test Connection** 후 저장

| 항목 | 값 |
|------|----|
| API URL | `http://argocd-server.cicd.svc` |
| API Token | 2 에서 발급한 값 |

- token 은 발급할 때 한 번만 표시
- `argocd-server` 는 클러스터 안에서 HTTPS 를 받지 않으므로 API URL 을 `https://` 로 넣으면 연결 실패
- 만료는 3650일(약 10년). 만료되면 대시보드의 ArgoCD 카드에 `Auth error` 표시
- 만료 전에 새 token 을 발급해 `argocd` 도구에 입력하고 **Test Connection** 후 저장, 이전 token 은 같은 화면에서 삭제
- 유출이 의심되면 만료를 기다리지 않고 token 삭제
- 권한이 없는 계정의 token 은 연결에는 성공하지만 `No applications configured` 로 표시

### 7.4 도구 추가

새 도구의 상태 확인 대상이 다른 네임스페이스에 있으면 `bootstrap/network-policy/` 에 `dashboard-probe-*` 정책을 추가합니다.

### 7.5 알려진 제한

- backend 는 Kong 이 넣는 `X-Userinfo` 헤더를 그대로 신뢰. 그래서 frontend 는 Kong 에서만 연결을 받고 Service 는 `ClusterIP`
- `cicd` 네임스페이스의 Pod 는 이 헤더를 만들 수 있으므로, 이 네임스페이스에는 신뢰하는 워크로드만 배치
- 이전 버전으로 롤백하면 그 이미지가 암호화된 DB 값을 읽지 못할 수 있음. DB 백업(CNPG)으로 함께 복구
