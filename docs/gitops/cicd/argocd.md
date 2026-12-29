---
title: "ArgoCD"
sidebar_position: 1
---

Git 저장소의 선언대로 클러스터의 애플리케이션을 배포하는 CD 도구입니다.

- **버전**: v3.6.7 (Helm Chart 10.20.14, Kustomize 5.8.3 내장)
- **네임스페이스**: `cicd`
- **접속 URL**: https://argocd.cnapcloud.com
- **의존성**: [cert-manager](../system/cert-manager.md), [reflector](../system/reflector.md), [Redis HA](../data/redis-ha.md), [Keycloak](../identity/keycloak.md), SOPS GPG 키

---

## 1. 개요

모듈 설치(`modules/`)와 배포 대상 목록(`argocd-apps/`)이 분리되어 있습니다. repo-server 는 SopsSecretGenerator 플러그인으로 SOPS 암호화 파일을 복호화합니다. 로그인은 Keycloak SSO 만 사용합니다.

---

## 2. 사전 요구사항

- **Redis HA**: `data` 네임스페이스에 설치 (ArgoCD 내장 Redis 는 사용하지 않음)
- **Keycloak**: `cnap` realm 의 `argocd` client 와 `admin`·`editor`·`viewer` 그룹 (realm import 로 생성)
- **도구**: `kubectl`, `kustomize`, `helm`, `sops`, `gpg`
- **DNS**: `argocd.cnapcloud.com` 등록
- **TLS**: `cicd` 에 `public-tls` 복제

---

## 3. 디렉터리 구조

```
modules/cicd/argocd/
├── Makefile
└── kustomize/
    ├── base/
    │   ├── resources/               # ServiceMonitor
    │   ├── secrets/                 # sops-secrets.yaml, sops/ (argocd-secrets, argocd-redis, github-credentials)
    │   │   └── .gpg/                # repo-server 용 GPG 키 파일 (git 에서 제외, make 가 Secret 으로 생성)
    │   └── kustomization.yaml
    ├── overlays/dev-init/           # 1단계: 내장 Redis, 로컬 admin (dev 의 values 를 재사용)
    └── overlays/dev/
        ├── helm/                    # values.yaml, helm-chart.yaml
        ├── patches/                 # add-host-alias.yaml (kustomization 에 연결하지 않음)
        └── kustomization.yaml

argocd-apps/
├── base/
│   ├── applicationset.yaml          # ApplicationSet platform: Application 목록과 순서
│   └── project.yaml                 # AppProject 정의
└── overlays/<환경>/
    ├── kustomization.yaml           # 환경 값(env), 설치할 stack
    └── root.yaml                    # 이 폴더를 적용하는 Application
                                     # overlays/dev-make: make 로 설치한 클러스터용 (7.1)
```

---

## 4. 사전 설정

### 4.1 GPG 키

repo-server 가 복호화에 쓸 키를 다음 위치에 둡니다. 저장소를 암호화한 키와 같아야 하며, 암호(passphrase)가 없어야 합니다.

```bash
mkdir -p modules/cicd/argocd/kustomize/base/secrets/.gpg
cd modules/cicd/argocd/kustomize/base/secrets/.gpg
gpg --armor --export-secret-keys <FINGERPRINT> > private-key.asc
gpg --armor --export <FINGERPRINT> > public-key.asc
```

`make apply`, `make apply-init` 이 이 파일로 Secret `argocd-gpg-keys-sops` 를 만듭니다. Secret 만 만들 때는 `make gpg-secret` 을 실행합니다.

**주의**: `.gpg/` 는 git 에서 제외됩니다. 새로 clone 한 환경에는 이 파일이 없으므로 별도 보관한 키를 복사해야 합니다.

### 4.2 Secret

`kustomize/base/secrets/sops/` 의 파일을 `sops` 로 편집합니다.

| 파일 | 키 | 용도 |
|------|------|------|
| `argocd-secrets.enc.env` | `oidc.clientSecret` | Keycloak `argocd` client secret |
| `argocd-redis.enc.env` | `redis-password` | 외부 Redis 접속 |
| `github-credentials.enc.env` | `url`, `username`, `password`, `repoURL` | gitops 저장소 접속 |

`github-credentials` 는 [Jenkins](jenkins/jenkins.md)와 [Kargo](kargo.md)도 함께 사용합니다. 토큰을 바꾸면 7.6 을 따릅니다.

---

## 5. 배포

### 5.1 패키지 준비

```bash
cd modules/cicd/argocd
make pull
```

### 5.2 배포 설정

`kustomize/overlays/dev/helm/values.yaml` 의 이 환경 고유 설정입니다.

| 항목 | 값 | 설명 |
|------|------|------|
| `configs.cm."admin.enabled"` | `false` | 로컬 admin 계정 비활성화 |
| `configs.cm."kustomize.buildOptions"` | `--enable-alpha-plugins --enable-exec` | SopsSecretGenerator 사용 |
| `externalRedis.host` | `redis-ha-haproxy.data.svc` | 외부 Redis |
| `applicationSet`, `dex`, `notifications` | `enabled: false` | 사용하지 않음 |

### 5.3 배포 실행

```bash
make preview
make apply    # CRD 크기 때문에 server-side apply
make apps     # AppProject 적용
```

NetworkPolicy 는 `bootstrap/network-policy/cicd.yaml` 에서 관리하며, 차트의 정책은 만들지 않습니다 (`global.networkPolicy.create: false`).

### 5.4 ArgoCD 를 먼저 설치하는 방식

새 클러스터에서 ArgoCD 가 나머지 모듈을 설치하게 하는 방법은 [ArgoCD 설치](../install-argocd.md) 를 따릅니다.

---

## 6. 설치 후 검증

### 6.1 접속과 로그인

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://argocd.cnapcloud.com/healthz
```

`200` 이 출력되어야 합니다. UI 에서 **LOG IN VIA KEYCLOAK** 으로 로그인합니다.

### 6.2 SOPS 복호화

Secret 을 가진 Application(예: `harbor`)을 등록했을 때 UI 에 매니페스트 생성 오류 없이 diff 가 표시되어야 합니다.

---

## 7. 운영

### 7.1 Application 등록

`root` 가 AppProject 와 ApplicationSet `platform` 을 만들고, ApplicationSet 이 Application 을 만듭니다.

```bash
kubectl apply -f argocd-apps/overlays/dev/root.yaml   # make argocd-init 이 적용. 직접 할 때는 make apps 뒤에
```

`make` 로 설치한 클러스터에는 `overlays/dev-make` 로 필요한 Application 만 등록합니다. `values` 에 이름을 적으며 기본은 `gitops-dashboard` 입니다.

```bash
kubectl apply -k argocd-apps/overlays/dev-make
```

> **주의**: 등록한 Application 은 바로 sync 하고 Git 에 없는 리소스를 지웁니다.

- `make apply` 로 설치한 모듈을 넘겨받을 때는 Git 과 다른 부분을 덮어쓰므로, 등록 전에 `kubectl diff` 로 확인
- `dev-make` 는 순서 없이 `automated` 로 sync 함. `root` 를 적용한 클러스터에는 사용하지 않음
- 이름을 빼도 Application 은 남음
- 리소스 추적 방식은 annotation (v3 기본값)
- Kargo 가 승격하는 Application 은 `kargo.akuity.io/authorized-stage` annotation 필요 ([Kargo](kargo.md))

### 7.2 ApplicationSet

`applicationset.yaml` 의 목록 한 줄이 Application 하나입니다. 모듈을 추가할 때는 한 줄을 더합니다.

| 항목 | 내용 |
|------|------|
| `name`, `namespace`, `project` | Application 이름, 배포 네임스페이스, AppProject |
| `module` | `<module>/overlays/<환경>` 을 배포. 환경 구분이 없으면 `path` |
| `stack`, `wave` | 설치 묶음과 그 안의 순서 |
| `syncOptions`, `retry`, `prune`, `annotations`, `ignoreDifferences` | 기본값과 다를 때만 |

- 순서는 `strategy.rollingSync.steps` 가 정함. 새 `wave` 는 step 도 추가해야 하며, step 에 없는 Application 은 자동으로 sync 되지 않음
- 순서는 ApplicationSet `platform` 안에서만 적용됨
- 설치하지 않는 stack 의 step 은 `InvalidRolloutConfig` 조건으로 표시되며 설치에는 영향 없음
- Progressive Syncs 는 Beta 기능. `configs.params` 의 `applicationsetcontroller.enable.progressive.syncs` 로 켬
- `ai` 없이 설치하면 `kargo-pipelines` 의 `rag-api` 승격은 실패
- `syncPolicy.applicationsSync: create-update` 이므로 목록에서 빼도 Application 을 지우지 않음

### 7.3 Sync

UI 의 **SYNC** 를 사용합니다. `kubectl` 로 sync 할 때는 Application 의 `syncOptions` 를 operation 에도 지정합니다. 생략하면 client-side apply 로 실행됩니다.

```bash
kubectl -n cicd patch application <앱> --type merge \
  -p '{"operation":{"sync":{"syncOptions":["ServerSideApply=true","CreateNamespace=true"]}}}'
```

### 7.4 AppProject

`argocd-apps/base/project.yaml` 이 프로젝트별로 저장소(`https://github.com/cnapcloud/gitops.git`)와 배포 네임스페이스를 제한합니다. 새 네임스페이스에 배포하는 Application 은 이 파일을 먼저 고치고 `make apps` 를 실행합니다.

| 프로젝트 | 허용 네임스페이스 |
|------|------|
| `ai` | `ai` |
| `build` | `build`, `node-agent` |
| `cicd` | `cicd`, `build`, `kargo` |
| `data` | `data` |
| `demo` | `demo` |
| `edge` | `edge` |
| `identity` | `identity` |
| `mq` | `mq` |
| `observability` | `observability`, `node-agent`, `kube-system` |
| `system` | `system`, `kube-system` |

### 7.5 권한

`configs.rbac.policy.csv` 가 Keycloak 그룹을 역할에 연결합니다.

| 그룹 | 권한 |
|------|------|
| `admin` | 전체 |
| `editor` | Application 생성·조회·수정·삭제, 로그 조회 |
| `viewer` | Application 조회, 로그 조회 |

로컬 계정 `dashboard` 는 [GitOps Dashboard](dashboard.md) 가 쓰는 계정입니다. API token 발급만 가능하고 로그인할 수 없으며, 권한은 Application 조회뿐입니다 (token 발급: GitOps Dashboard 7.3).

### 7.6 GitHub 토큰 교체

1. `github-credentials.enc.env` 의 `password` 를 수정하고 commit, push
2. `make -C modules/cicd/argocd apply`
3. `make -C modules/cicd/kargo apply` (Kargo 의 `github-gitops` Secret 갱신)

Jenkins 는 `github-credentials` Secret 이 바뀌면 Reloader 가 재시작합니다.

---

## 8. Troubleshooting

### 8.1 Keycloak 로그인 실패

**원인**: `argocd-secrets` 의 client secret 불일치, 또는 Secret 에 `app.kubernetes.io/part-of: argocd` label 누락

**해결**: `argocd-secrets.enc.env` 와 Keycloak 의 `argocd` client secret 을 맞춘 뒤 `make apply` 합니다. `argocd-cm` 은 `$argocd-secrets:oidc.clientSecret` 형식으로 참조합니다.

### 8.2 매니페스트 생성이 복호화 오류로 실패

**원인**: repo-server 의 GPG 키가 SOPS 파일을 암호화한 키와 다르거나 없음

**해결**: 4.1 의 키를 확인하고 `make apply` 후 repo-server 를 재시작합니다.

```bash
kubectl -n cicd rollout restart deploy/argocd-repo-server
```

### 8.3 sync 후 Kafka 의 PVC 삭제

**원인**: Strimzi 가 CR 의 label 을 PVC 에 복사해, ArgoCD 가 Git 에 없는 관리 대상으로 판단하고 prune 함

**해결**: 해당 Application 의 `syncPolicy.automated.prune` 을 `false` 로 둡니다.

---

## 참고 자료

- [Argo CD 문서](https://argo-cd.readthedocs.io/)
- [Keycloak 연동](https://argo-cd.readthedocs.io/en/stable/operator-manual/user-management/keycloak/)
- [RBAC](https://argo-cd.readthedocs.io/en/stable/operator-manual/rbac/)
