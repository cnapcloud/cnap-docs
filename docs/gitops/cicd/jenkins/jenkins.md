---
title: "Jenkins"
sidebar_position: 1
---

Kubernetes pod 를 빌드 에이전트로 사용하는 CI 서버입니다.

- **버전**: 2.580.3 (Helm Chart 5.14.30, 컨트롤러 이미지 `2.580.3-jdk25`, 에이전트 이미지 `cnapcloud/jenkins-build-agent:0.0.4`)
- **네임스페이스**: `cicd` (컨트롤러), `build` (에이전트)
- **접속 URL**: https://jenkins.cnapcloud.com
- **의존성**: [ArgoCD](../argocd.md), [Harbor](../harbor.md), [BuildKit](../../build/buildkit.md), [Keycloak](../../identity/keycloak.md), [Reloader](../../system/reloader.md), [Ingress NGINX](../../system/ingress-nginx.md), Prometheus CRD ([Prometheus](../../observability/prometheus.md))

---

## 1. 개요

GitHub 저장소만 연동합니다. 파이프라인은 이미지를 빌드해 Harbor 에 push 하는 데까지만 수행하고, 배포할 태그를 올리는 일은 [Kargo](../kargo.md)가 맡습니다. 인증, 권한, credential, Job 은 모두 JCasC 로 관리하므로 UI 에서 만들지 않습니다.

설치는 `make` 로 하고, 이후 변경은 ArgoCD 의 `jenkins` Application 으로 반영합니다. 컨트롤러는 `cicd`, 에이전트 pod 는 `build` 에서 실행합니다.

UI 에서 GitHub, GitLab 을 직접 연동하던 이전 절차는 [Jenkins SCM 설정](manual-scm.md)을 참고합니다.

---

## 2. 사전 요구사항

- **설치 순서**: `make up` 이 끝난 클러스터에서 `make cicd` 순서를 따름 ([수작업 설치](../../install-manual.md#32-cicd))
- **네임스페이스, NetworkPolicy**: `make cicd-bootstrap` 완료
- **TLS**: `cicd` 에 `public-tls` Secret (Reflector 가 `system` 에서 복제)
- **StorageClass**: 기본 StorageClass (PVC `jenkins` 4Gi)
- **ArgoCD**: `cicd` 에 `github-credentials` Secret 생성 완료
- **Harbor**: `make configure` 로 `robot$jenkins` 생성 완료
- **BuildKit, binfmt**: `make build-tools` 완료
- **Keycloak**: `cnap` realm 의 `jenkins` client 와 `admin`·`editor`·`viewer` 그룹 (realm import 로 생성)
- **도구**: `kubectl`, `kustomize`, `helm`, `sops`
- **DNS**: `jenkins.cnapcloud.com` 등록

---

## 3. 디렉터리 구조

```
modules/cicd/jenkins/
├── Makefile
├── agent/                           # 빌드 에이전트 이미지
│   ├── Dockerfile                   # build 라벨 에이전트
│   ├── Dockerfile-sidecar           # Makefile 의 빌드 대상이 아님
│   ├── update-tag/                  # 이미지에 복사되는 태그 갱신 스크립트
│   └── Makefile
└── kustomize/
    ├── base/
    │   ├── helm/jenkins/            # make pull 로 받은 차트
    │   ├── dashboards/              # Grafana 대시보드 ConfigMap
    │   └── resources/jenkins-sa-pod-policy.yaml   # 컨트롤러가 만드는 pod 제한
    └── overlays/dev/
        ├── kustomization.yaml       # ConfigMap 생성, 에이전트 Role 권한 축소 patch
        ├── configmaps/jcasc/        # security, credentials, jobs
        ├── helm/                    # values.yaml, helm-chart.yaml
        └── secrets/                 # sops-secrets.yaml, sops/
```

---

## 4. 사전 설정

`kustomize/overlays/dev/secrets/sops/` 의 파일을 `sops` 로 편집합니다.

| 파일 | 키 | 비고 |
|------|------|------|
| `jenkins-admin.enc.env` | `jenkins-admin-user`, `jenkins-admin-password` | |
| `jenkins-oidc.enc.env` | `client-secret` | Keycloak `jenkins` client |
| `jenkins-harbor.enc.env` | `username`, `password` | `robot$jenkins`. Harbor 의 값도 이 파일을 원본으로 사용 |

GitHub 토큰은 별도로 만들지 않고 ArgoCD 의 `github-credentials` 를 환경변수로 읽습니다.

---

## 5. 배포

### 5.1 패키지 준비

차트는 `kustomize/base/helm/jenkins` 에 커밋되어 있습니다. 차트 버전을 바꿀 때만 다시 받습니다.

```bash
cd modules/cicd/jenkins
make pull
```

### 5.2 배포 설정

`kustomize/overlays/dev/helm/values.yaml` 의 이 환경 고유 설정입니다.

| 항목 | 값 | 설명 |
|------|------|------|
| `controller.installPlugins` | 버전 고정 | 직접 사용하는 플러그인과, 호환성·보안 때문에 고정한 의존 플러그인 |
| `controller.initializeOnce` | `true` | 플러그인은 최초 설치 때만 반영 (7.4) |
| `controller.JCasC.securityRealm`, `authorizationStrategy` | `""` | `configmaps/jcasc/security.yaml` 과 겹치지 않게 차트 기본값 제거 |
| `agent.namespace` | `build` | 에이전트 pod 위치 |
| `agent.connectTimeout` | `900` | 새 이미지 pull 시간 확보 |
| `additionalAgents.build.instanceCap` | `3` | 동시에 뜨는 `build` 에이전트 수. 넘는 빌드는 대기 |
| `additionalAgents.build` | `cnapcloud/jenkins-build-agent` | `agent { label 'build' }` 에 사용 |
| `additionalAgents.python`, `docker` | `python:3`, `docker:latest` | 라벨 `python`, `docker` 의 pod template |
| `controller.containerEnv` | Secret 참조, 플러그인 업그레이드 변수 | OIDC, GitHub, Harbor 값을 환경변수로 주입 |
| `controller.statefulSetAnnotations` | Reloader | `github-credentials`, `jenkins-harbor-secret` 변경 시 컨트롤러 재시작 |
| `controller.javaOpts`, `resources` | `-Xmx800m`, limit 1 CPU / 1536Mi | |
| `persistence.size` | `4Gi` | `jenkins_home` |

`kustomization.yaml` 은 차트가 만드는 Role `jenkins-schedule-agents` 를 pod 조회·생성·삭제와 `exec` 만 남기도록 줄입니다.

직접 작성하는 JCasC 는 `configmaps/jcasc/` 에 두고, `kustomization.yaml` 의 `configMapGenerator` 가 ConfigMap 으로 만듭니다.

| 파일 | 내용 |
|------|------|
| `security.yaml` | Keycloak OIDC, 그룹 권한, 플러그인 보안 경고 배너 비활성화 |
| `credentials.yaml` | `github-password`, `github-token`, `harbor-robot`, GitHub 서버 |
| `jobs.yaml` | Multibranch Pipeline 정의 (job-dsl) |

### 5.3 배포 실행

최초 설치는 `make` 로 합니다. 저장소 루트의 `make cicd` 에는 이 단계(`make jenkins`)가 포함되어 있습니다.

```bash
make preview
make apply
```

설치 후 ArgoCD 에 등록합니다 ([Application 등록](../argocd.md#71-application-등록), 이름 `jenkins`).

Application 은 `automated` 라서 이후 변경은 `main` 에 push 하면 반영됩니다.

---

## 6. 설치 후 검증

### 6.1 기동

```bash
kubectl -n cicd logs jenkins-0 -c jenkins | grep -E "SEVERE|fully up and running"
```

`Jenkins is fully up and running` 이 있고 `SEVERE` 가 없어야 합니다.

### 6.2 로그인과 설정

1. `https://jenkins.cnapcloud.com` 에서 Keycloak 로그인
2. **Manage Jenkins** > **Credentials** 에 `github-password`, `github-token`, `harbor-robot` 확인
3. 첫 화면에 `keycloak-user-storage`, `rag-ent-api`, `gitops-dashboard-backend`, `gitops-dashboard-frontend` Job 이 있고 branch scan 성공

### 6.3 빌드

`main` 또는 `ci/*` 브랜치를 빌드합니다.

```bash
kubectl -n build get pods -w
```

에이전트 pod 가 `build` 에 생성되고, 빌드가 성공하면 Harbor 의 `library` 프로젝트에 `g<SHA 7자리>` 태그가 생겨야 합니다. credential ID 오류로 실패하면 8.5 를 확인합니다.

### 6.4 pod 생성 제한

컨트롤러의 ServiceAccount 로는 host 접근 pod 를 만들 수 없어야 합니다.

```bash
kubectl -n build run vap-test --image=busybox --restart=Never --dry-run=server \
  --as=system:serviceaccount:cicd:jenkins --overrides='{"spec":{"hostNetwork":true}}'
```

`ValidatingAdmissionPolicy 'jenkins-sa-deny-host-access-pods' ... denied request` 로 거부되어야 합니다.

### 6.5 메트릭

`https://prometheus.cnapcloud.com/targets` 에서 Jenkins 수집 대상이 `UP` 이고, Grafana 의 Jenkins 대시보드에 값이 표시되어야 합니다. `/prometheus` 는 `installPlugins` 의 `prometheus` 플러그인이 제공합니다.

---

## 7. 운영

### 7.1 JCasC 변경

`configmaps/jcasc/` 를 수정하고 `main` 에 push 한 뒤 ArgoCD 에서 sync 합니다 (ArgoCD 를 쓰지 않으면 `make apply`). `config-reload` 컨테이너가 다시 읽으므로 재시작은 필요 없습니다.

### 7.2 권한

권한은 Keycloak 그룹에만 부여합니다. 로그인만 한 사용자에게는 권한이 없습니다.

| 그룹 | 권한 |
|------|------|
| `admin` | `Overall/Administer` |
| `editor` | `Overall/Read`, `Job/Read`, `Job/Build`, `Job/Workspace` |
| `viewer` | `Overall/Read`, `Job/Read` |

`viewer` 는 Keycloak 가입 시 기본 그룹입니다.

API token 은 발급한 계정의 권한을 그대로 가집니다. 다른 시스템에 조회 전용으로 연동할 때는 `viewer` 계정으로 발급합니다 ([GitOps Dashboard](../dashboard.md) 7.2).

### 7.3 Job 추가

`jobs.yaml` 에 `multibranchPipelineJob` 블록을 추가합니다. 한 저장소에 `Jenkinsfile` 이 여러 개면 job 을 나누고 `factory` 의 `scriptPath` 를 지정합니다 (`gitops-dashboard-*`). Jenkins 가 사설망에 있어 GitHub webhook 대신 2분 주기로 scan 합니다. 앱의 `Jenkinsfile` 은 다음을 따릅니다.

- 에이전트: `agent { label 'build' }`
- Harbor 인증: `credentials('harbor-robot')`
- BuildKit 주소: `tcp://buildkitd.build.svc:1234`
- 이미지: `harbor.cnapcloud.com/library/<앱>:g<git SHA 7자리>` ([Kargo](../kargo.md) 7.2). 태그는 불변이므로 같은 태그가 이미 있으면 push 를 건너뜀
- gitops 저장소의 태그 갱신 stage 를 두지 않음 (Kargo 가 수행)

```groovy
pipeline {
    agent { label 'build' }
    environment {
        // HARBOR_USR, HARBOR_PSW 로 나뉘어 주입
        HARBOR = credentials('harbor-robot')
    }
    stages {
        stage('push image') {
            steps {
                sh '''
                  echo "$HARBOR_PSW" | docker login harbor.cnapcloud.com -u "$HARBOR_USR" --password-stdin
                  make docker-build
                '''
            }
        }
    }
}
```

### 7.4 플러그인 변경

`initializeOnce: true` 라서 `installPlugins` 를 바꿔도 재시작만으로는 반영되지 않습니다.

1. `values.yaml` 의 `installPlugins` 를 수정하고 배포 (ArgoCD sync 또는 `make apply`)
2. 초기화 완료 표시를 지우고 재시작

```bash
kubectl -n cicd exec jenkins-0 -c jenkins -- rm /var/jenkins_home/initialization-completed
kubectl -n cicd delete pod jenkins-0
```

코어 버전을 올릴 때는 [Jenkins 업그레이드](upgrade.md) 를 따릅니다.

### 7.5 에이전트 이미지

`agent/Dockerfile` 을 수정하고 `agent/Makefile` 의 `VERSION` 을 올린 뒤 빌드합니다. amd64 와 arm64 를 함께 push 할 수 있는 buildx builder 와 Docker Hub 로그인이 필요합니다.

```bash
cd modules/cicd/jenkins/agent
make docker-build-multi
```

push 가 끝나면 `values.yaml` 의 `additionalAgents.build.image.tag` 를 같은 버전으로 바꾸고 배포합니다.

- 기본 `python3` 는 Debian 의 3.13. 3.12 가 필요한 빌드는 `UV_PYTHON=3.12` 지정
- 기본 JDK 가 빌드 JDK 이므로, 빌드 도구가 지원하는 Java 버전의 `inbound-agent` 를 베이스로 선택

### 7.6 GitHub 토큰 교체

[ArgoCD](../argocd.md) 7.6 을 따릅니다. Secret 이 바뀌면 Reloader 가 컨트롤러를 재시작합니다.

### 7.7 백업과 복원

설정과 Job 정의는 Git 에 있습니다. PVC 에만 있는 것은 빌드 이력과 `secrets/` 입니다.

```bash
kubectl exec -n cicd jenkins-0 -c jenkins -- \
  tar czf - -C /var/jenkins_home \
  --exclude=./plugins --exclude=./war --exclude=./workspace --exclude=./caches . \
  > jenkins_home-$(date +%Y%m%d).tgz
```

**주의**: 백업에 `secrets/master.key` 와 credential 이 포함되므로 Git 에 커밋하지 않습니다.

복원은 컨트롤러를 내린 뒤 PVC `jenkins` 를 마운트한 임시 pod 에서 합니다. 이 복원 절차는 이 환경에서 실행해 확인하지 않았습니다.

```bash
kubectl -n cicd scale sts jenkins --replicas=0
kubectl -n cicd run jenkins-restore --image=busybox --restart=Never \
  --overrides='{"spec":{"containers":[{"name":"jenkins-restore","image":"busybox","command":["sleep","3600"],"volumeMounts":[{"name":"home","mountPath":"/var/jenkins_home"}]}],"volumes":[{"name":"home","persistentVolumeClaim":{"claimName":"jenkins"}}]}}'
kubectl -n cicd wait --for=condition=Ready pod/jenkins-restore
kubectl -n cicd exec -i jenkins-restore -- tar xzf - -C /var/jenkins_home < jenkins_home-<YYYYMMDD>.tgz
kubectl -n cicd delete pod jenkins-restore
kubectl -n cicd scale sts jenkins --replicas=1
```

---

## 8. Troubleshooting

### 8.1 에이전트 pod 가 생성과 삭제를 반복

**증상**: `build-*` pod 가 몇 분 간격으로 새로 생성됨

**원인**: 새 에이전트 이미지의 pull 이 `connectTimeout` 을 넘김

**해결**: `agent.connectTimeout` 을 늘립니다.

### 8.2 에이전트 pod 생성 거부

**증상**: 컨트롤러 로그에 `jenkins-sa-deny-host-access-pods` 정책 위반

**원인**: pod template 이 hostPath, privileged, Secret·ConfigMap 참조, `default` 가 아닌 ServiceAccount 등 허용되지 않는 설정을 사용. `build` 네임스페이스에는 클러스터 공통 정책 `deny-host-access` 도 적용

**해결**: pod template 에서 해당 설정을 제거합니다. Secret 은 Jenkins credential 로 전달합니다.

### 8.3 에이전트가 연결 직후 종료

**증상**: 에이전트 로그에 `UnsupportedClassVersionError`

**원인**: 에이전트의 Java 버전이 컨트롤러 코어의 요구보다 낮음. 2.580.3 은 Java 21 이상

**해결**: 에이전트 이미지의 베이스를 올립니다 (7.5).

### 8.4 빌드에서 의존 패키지의 wheel 이 없음

**원인**: 에이전트의 기본 Python 이 3.13

**해결**: 빌드 환경에 `UV_PYTHON=3.12` 를 지정합니다.

### 8.5 빌드가 `ERROR: <credential ID>` 로 실패

**증상**: checkout 직후 `ERROR: harbor-password` 처럼 credential ID 만 남기고 빌드 종료

**원인**: `Jenkinsfile` 이 JCasC 에 없는 credential 을 참조

**해결**: `configmaps/jcasc/credentials.yaml` 에 있는 ID 를 사용하도록 `Jenkinsfile` 을 고칩니다. Harbor 인증은 `harbor-robot` 입니다 (7.3).

### 8.6 야간에 Jenkins 에 접속할 수 없음 (dev)

**증상**: 19:00 ~ 09:00 (KST) 에 접속 불가, `jenkins-0` 이 `Terminating`

**원인**: 컨트롤러가 `worker-4` 에 배치된 경우, 그 노드의 `agent-k3s-schedule.timer` 가 19:00 에 `k3s-agent` 를 중단. StatefulSet pod 는 다른 노드에서 다시 만들어지지 않음

**해결**: 09:00 에 자동으로 복구됩니다. 바로 써야 하면 `worker-4` 에서 `sudo systemctl start k3s-agent` 를 실행합니다.

---

## 참고 자료

- [Jenkins 문서](https://www.jenkins.io/doc/)
- [Configuration as Code](https://github.com/jenkinsci/configuration-as-code-plugin)
