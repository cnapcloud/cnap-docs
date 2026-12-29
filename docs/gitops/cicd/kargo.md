---
title: "Kargo"
sidebar_position: 4
---

Harbor, ghcr.io 의 새 이미지를 감지해 gitops 저장소의 태그를 올리고 ArgoCD 를 동기화하는 승격 도구입니다.

- **버전**: 1.12.10 (Helm Chart 1.12.10)
- **네임스페이스**: `cicd` (설치), `kargo` (파이프라인)
- **접속 URL**: https://kargo.cnapcloud.com
- **의존성**: [ArgoCD](argocd.md), [Harbor](harbor.md), [Keycloak](../identity/keycloak.md), [cert-manager](../system/cert-manager.md)

---

## 1. 개요

Jenkins 는 이미지를 빌드해 Harbor 에 push 하는 데까지만 하고, 배포할 태그를 올리는 일은 Kargo 가 맡습니다. `rag` 파이프라인만 Harbor 가 아니라 `ghcr.io/cnapcloud` 의 `latest` 를 감시하고 digest 를 커밋합니다.

```
Jenkins ─▶ Harbor ──webhook──▶ Warehouse ─▶ Freight ─▶ Stage
                                                          │ 태그 커밋 (main)
                                     ArgoCD ◀── GitHub ◀──┘
```

| 리소스 | 역할 |
|------|------|
| Project | 파이프라인을 담는 단위. 이름이 곧 네임스페이스 |
| Warehouse | 감시할 이미지와 태그 조건 |
| Freight | 감지한 이미지 버전 |
| Stage | 태그를 반영하는 절차 |

- Project 는 `kargo` 하나이며, 모듈마다 Warehouse 와 Stage 를 추가
- Project 와 네임스페이스는 1:1 이므로 모듈마다 Project 를 만들면 네임스페이스도 모듈 수만큼 생성됨. 권한이나 인증 정보를 따로 관리해야 할 때만 Project 를 분리

---

## 2. 사전 요구사항

- **ArgoCD**: 설치 완료, 승격 대상 Application 등록 ([ArgoCD](argocd.md))
- **Harbor**: 설치와 `make configure` 완료 ([Harbor](harbor.md))
- **네임스페이스**: `cicd`, `kargo` 존재 (`make bootstrap` 에서 생성)
- **Keycloak**: `cnap` realm 의 `kargo` client, `admin`·`editor`·`viewer` 그룹
- **도구**: `kubectl`, `kustomize`, `helm`, `sops`
- **DNS**: `kargo.cnapcloud.com` 등록

---

## 3. 디렉터리 구조

```
modules/cicd/kargo/
├── Makefile
├── kustomize/
│   ├── base/helm/kargo/            # make pull 로 받은 차트
│   └── overlays/dev/
│       ├── kustomization.yaml      # helm, secrets, resources, patches 연결
│       ├── helm/                   # values.yaml, helm-chart.yaml
│       ├── patches/
│       │   └── remove-shared-resources-reader.yaml
│       ├── resources/
│       │   └── cluster-config.yaml # Harbor webhook 수신기
│       └── secrets/
│           ├── sops-secrets.yaml
│           └── sops/               # harbor-pull, harbor-webhook, ghcr-pull
└── pipelines/
    ├── kustomization.yaml
    └── resources/
        ├── project.yaml            # Project, 자동 승격 정책, editor 권한
        ├── keycloak-usp.yaml       # keycloak-user-storage → keycloak
        ├── rag-api.yaml            # rag-ent-api, rag-admin → rag-api, dagster
        └── gitops-dashboard.yaml   # backend, frontend → gitops-dashboard
```

---

## 4. 사전 설정

### 4.1 Keycloak Client

`cnap` realm 의 `kargo` client 는 public client 입니다. 저장소 루트의 `make cicd-bootstrap` 이 realm 파일의 정의로 만들며, 따로 만들 때는 다음 명령을 사용합니다.

```bash
make -C modules/identity/keycloak add-client CLIENT=kargo
```

### 4.2 Secret

`kustomize/overlays/dev/secrets/sops/` 의 파일을 `sops` 로 편집합니다. Secret 은 모두 `cicd` 에 생성됩니다.

| Secret | 원본 파일 | 키 | 용도 |
|------|------|------|------|
| `github-gitops` | `modules/cicd/argocd` 의 `github-credentials.enc.env` | `url`, `username`, `password`, `repoURL` | gitops 저장소 clone, push |
| `harbor-pull` | `harbor-pull.enc.env` | `repoURL`, `repoURLIsRegex`, `username`, `password` | Harbor 태그 조회 (`robot$kargo`) |
| `harbor-webhook` | `harbor-webhook.enc.env` | `auth-header` | webhook 요청 검증 |
| `ghcr-pull` | `ghcr-pull.enc.env` | `repoURL`, `repoURLIsRegex`, `username`, `password` | ghcr.io 이미지 조회 (GitHub 토큰) |

- GitHub 토큰에는 저장소 쓰기 권한이 필요
- `main` 에 브랜치 보호 규칙이 있으면 이 토큰에 예외가 필요

---

## 5. 배포

### 5.1 패키지 준비

```bash
cd modules/cicd/kargo
make pull
```

### 5.2 배포 설정

`kustomize/overlays/dev/helm/values.yaml` 의 이 환경 고유 설정입니다.

| 항목 | 값 | 이유 |
|------|------|------|
| `global.systemResources.namespace`, `global.sharedResources.namespace` | `cicd` | 전용 네임스페이스를 만들지 않음 |
| `api.oidc.admins`, `viewers`, `users` | `admin`, `viewer`, `editor` 그룹 | 7.1 참고 |
| `api.adminAccount.enabled` | `false` | Keycloak 로그인만 사용 |
| `controller.argocd.namespace` | `cicd` | 차트 기본값은 `argocd` |
| `api.tls.terminatedUpstream` | `true` | TLS 는 ingress-nginx 에서 종료 |

`patches/remove-shared-resources-reader.yaml` 은 viewer 에게 `cicd` 의 ConfigMap 읽기를 주는 Role 을 제거합니다. `viewer` 는 가입 시 기본 그룹이므로 이 patch 를 유지합니다.

### 5.3 배포 실행

```bash
make preview
make apply
```

`ClusterConfig` 는 CRD 와 webhook 서버가 준비되어야 적용되므로, `make apply` 는 한 번 적용하고 Deployment 를 기다린 뒤 다시 적용합니다. 첫 번째 적용의 `ClusterConfig` 오류는 정상입니다.

### 5.4 Harbor webhook 등록

선택 사항입니다. 등록하지 않으면 Warehouse 가 5분마다 새 태그를 확인합니다.

```bash
make -C ../harbor webhook
```

`library` 프로젝트의 `PUSH_ARTIFACT` 이벤트를 내부 Service(`kargo-external-webhooks-server.cicd.svc`)로 보냅니다.

### 5.5 파이프라인 적용

ArgoCD 로 관리합니다. `kargo` 는 `make apply` 로 설치한 본체를 넘겨받으므로 `kubectl diff` 로 먼저 확인합니다. `kargo`, `kargo-pipelines` 를 [등록](argocd.md#71-application-등록)합니다.

```bash
kubectl -n cicd patch application kargo-pipelines --type merge \
  -p '{"operation":{"sync":{"syncOptions":["ServerSideApply=true"]}}}'
```

ArgoCD 없이 적용할 때는 `make pipelines` 를 사용합니다.

---

## 6. 설치 후 검증

### 6.1 webhook 수신기

```bash
kubectl get clusterconfigs.kargo.akuity.io cluster \
  -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}{"\n"}{.status.webhookReceivers[0].url}{"\n"}'
```

`True` 와 `/webhooks/harbor/` 로 시작하는 경로를 가진 URL 이 출력되어야 합니다.

### 6.2 파이프라인 상태

```bash
kubectl -n kargo get warehouses,stages,freight,promotions
```

| 리소스 | 정상 |
|------|------|
| Stage | `HEALTH` 가 `Healthy`, `READY` 가 `True` |
| Freight | Harbor, ghcr.io 에 조건에 맞는 이미지가 있으면 1건 이상 |
| Promotion | `PHASE` 가 `Succeeded` |

### 6.3 승격

앱 이미지를 새로 push 한 뒤 다음을 확인합니다.

1. Freight 생성 (webhook 이 유실되면 Warehouse 의 5분 주기 조회로 생성)
2. `main` 에 `chore(dev): <이미지> <태그>` 커밋 생성
3. 대상 Application 이 `Synced`, `Healthy`

### 6.4 로그인

`https://kargo.cnapcloud.com` 에서 Keycloak 로그인 후 `kargo` Project 와 Stage 4개가 표시되어야 합니다.

---

## 7. 운영

### 7.1 권한

Keycloak 그룹을 기준으로 합니다.

| 작업 | admin | editor | viewer |
|------|------|------|------|
| Project, Stage, Freight 조회 | O | O | O |
| 승격 | O | O | X |
| Stage, Warehouse 수정·삭제 | O | X | X |
| Secret 읽기 | O | X | X |

- `admin`, `viewer`: `values.yaml` 의 `api.oidc` 로 전체 Project 에 적용
- `editor`: Project 목록 조회는 `api.oidc.users`, 조회와 승격은 `pipelines/resources/project.yaml` 의 `editor` ServiceAccount 가 담당
- 새 Project 를 만들면 `editor` ServiceAccount 와 RoleBinding 도 함께 추가

### 7.2 파이프라인 추가

1. `pipelines/resources/<앱>.yaml` 에 Warehouse 와 Stage 작성 (기존 파일 참고, 네임스페이스 `kargo`)
2. `pipelines/kustomization.yaml` 에 파일 추가
3. 자동 승격할 Stage 는 `pipelines/resources/project.yaml` 의 `promotionPolicies` 에 이름 추가
4. 대상 ArgoCD Application 에 승격 허용 annotation 추가

```yaml
metadata:
  annotations:
    kargo.akuity.io/authorized-stage: "kargo:<stage>"
```

5. push 후 `kargo-pipelines` 를 sync

태그를 반영하는 방법은 overlay 의 구성에 따라 고릅니다.

| 대상 | step | 사용 예 |
|------|------|------|
| `kustomization.yaml` 의 `images` | `kustomize-set-image` | keycloak, rag-api, gitops-dashboard |
| Helm values 의 필드 | `yaml-update` | dagster (태그가 run pod 의 환경변수에도 쓰임) |

앱 파이프라인은 태그를 `g` + git SHA 7자리(`g8701586`)로 push 하고 같은 태그를 다시 쓰지 않습니다. SHA 가 숫자로만 되면(`8701586`, 약 4%) Kargo, YAML, Helm 이 태그를 숫자로 읽어 승격이 `Expected: string, given: integer` 로 실패하기 때문에 `g` 를 붙입니다. Warehouse 의 태그 조건 `^g?[0-9a-f]{7}$` 은 이전 형식의 이미지도 받으며, 이 이미지를 위해 Stage 의 `tag` 는 `${{ quote(...) }}` 로 씁니다.

### 7.3 수동 승격

`dev` Stage 는 새 Freight 를 자동 승격합니다. 이전 버전으로 되돌리거나 다시 승격할 때는 UI 에서 Stage 를 선택하고 원하는 Freight 를 Promote 합니다. 이전 Freight 를 승격하면 그 Stage 의 자동 승격은 보류되며, 최신 Freight 를 Promote 하면 다시 동작합니다.

`gitops-dashboard-stg` 는 `gitops-dashboard-dev` 에서 정상 배포된 Freight 만 받으며 손으로 승격합니다. `stg` 환경이 아직 없어 `modules/cicd/dashboard/kustomize/overlays/stg` 의 이미지 태그만 갱신하고 배포하지 않습니다.

---

## 8. Troubleshooting

### 8.1 배포는 정상인데 Stage 가 Unhealthy

**증상**: 다른 커밋이 `main` 에 올라간 뒤 Stage 가 `Unhealthy`

**원인**: `argocd-update` 에 `desiredRevision` 을 지정하면 Application 이 그 커밋에 머물러야 정상으로 판단함. 여러 모듈이 `main` 을 함께 쓰므로 계속 어긋남

**해결**: `desiredRevision` 을 제거하고 다시 승격합니다. 상태 판단 조건은 승격할 때 기록되므로, Stage 정의만 고쳐서는 바뀌지 않습니다.

### 8.2 승격이 argocd-update 에서 실패

**증상**: Promotion 이 `Errored`, 메시지에 Application 권한 오류

**원인**: 대상 Application 이 없거나 `kargo.akuity.io/authorized-stage` 값이 `<project>:<stage>` 와 다름

**해결**: `argocd-apps/base/applicationset.yaml` 의 annotation 을 고친 뒤 push 합니다.

### 8.3 push 해도 Freight 가 생기지 않음

**원인**: 태그가 `g<SHA 7자리>` 형식이 아니거나, 직전과 같은 digest 를 같은 태그로 다시 push

**해결**: Warehouse 의 `status` 에서 조회 결과와 오류를 확인합니다.

```bash
kubectl -n kargo describe warehouse <이름>
```

---

## 10. 제거

Project 를 삭제하면 네임스페이스와 승격 이력이 함께 삭제됩니다. 배포되어 있는 앱은 영향을 받지 않습니다.

```bash
kubectl delete project.kargo.akuity.io kargo
make delete
```

---

## 참고 자료

- [Kargo 문서](https://docs.kargo.io/)
- [Argo CD 연동](https://docs.kargo.io/user-guide/how-to-guides/argo-cd-integration)
- [Harbor Webhook Receiver](https://docs.kargo.io/user-guide/reference-docs/webhook-receivers/harbor)
