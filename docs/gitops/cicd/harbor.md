---
title: "Harbor"
sidebar_position: 2
---

컨테이너 이미지를 저장하고 취약점을 스캔하는 레지스트리입니다.

- **버전**: v2.14.1 (Helm Chart 1.18.0)
- **네임스페이스**: `cicd`
- **접속 URL**: https://harbor.cnapcloud.com
- **의존성**: [cert-manager](../system/cert-manager.md), [reflector](../system/reflector.md), [Redis HA](../data/redis-ha.md), [CNPG Cluster](../data/cnpg-cluster.md), [Keycloak](../identity/keycloak.md)

---

## 1. 개요

Jenkins 가 빌드한 이미지를 push 하고, Kargo 가 새 태그를 감시하며, 클러스터가 pull 합니다. Redis 와 PostgreSQL 은 클러스터의 것을 사용합니다. OIDC, robot 계정, 태그 규칙 같은 Harbor 설정은 UI 대신 `configure.py` 가 API 로 등록합니다. 설치 후에 `kustomize/post-config/overlays/<환경>` 의 Job 이 이 스크립트를 실행합니다.

---

## 2. 사전 요구사항

- **PostgreSQL**: `pg-cluster` 에 `harbor` 계정과 DB
- **Redis HA**: `data` 네임스페이스에 설치
- **Keycloak**: `cnap` realm 의 `harbor` client 와 `admin` 그룹 (realm import 로 생성)
- **노드**: amd64 worker. `goharbor` 이미지는 amd64 전용이라 모든 컴포넌트에 `nodeSelector` 지정
- **도구**: `kubectl`, `kustomize`, `helm`, `sops`. `make webhook` 에는 `python3`
- **DNS**: `harbor.cnapcloud.com` 등록. pod 와 노드에서도 해석되어야 함

---

## 3. 디렉터리 구조

```
modules/cicd/harbor/
├── Makefile
└── kustomize/
    ├── base/
    │   ├── helm/harbor/         # make pull 로 받은 차트
    │   └── dashboards/          # Grafana 대시보드
    ├── components/              # 인증서 갱신 시 core 재시작 annotation
    ├── post-config/             # 설치 후 설정 Job (harbor-config 앱)
    │   ├── base/
    │   │   ├── configmaps/configure.py  # OIDC, robot, 태그 규칙, 보존, GC, webhook 등록
    │   │   └── resources/job.yaml
    │   └── overlays/dev/
    │       ├── patches/keycloak-url.yaml
    │       └── secrets/             # sops-secrets.yaml, sops/harbor-oidc.enc.env
    └── overlays/dev/
        ├── kustomization.yaml
        ├── helm/                # values.yaml, helm-chart.yaml
        ├── patches/redis-url.yaml
        ├── resources/prometheusrule.yaml
        └── secrets/             # sops-secrets.yaml, sops/
```

---

## 4. 사전 설정

`kustomize/overlays/dev/secrets/sops/` 의 파일을 `sops` 로 편집합니다. `harbor-oidc.enc.env` 는 `kustomize/post-config/overlays/dev/secrets/sops/` 에 있습니다. 차트가 렌더할 때마다 새로 만드는 값은 여기에 고정해, ArgoCD 가 계속 `OutOfSync` 가 되지 않게 합니다.

| 파일 | 키 | 비고 |
|------|------|------|
| `harbor-admin.enc.env` | `HARBOR_ADMIN_PASSWORD` | |
| `harbor-database.enc.env` | `password` | PostgreSQL `harbor` 계정과 같은 값 |
| `harbor-redis.enc.env` | `REDIS_PASSWORD` | Redis HA 와 같은 값 |
| `harbor-oidc.enc.env` | `client-secret` | Keycloak `harbor` client |
| `harbor-registry.enc.env` | `REGISTRY_PASSWD`, `REGISTRY_HTPASSWD` | 두 값을 함께 변경 |
| `harbor-core.enc.env` | `secret`, `CSRF_KEY`, `secretKey` | |
| `harbor-jobservice.enc.env` | `JOBSERVICE_SECRET` | |
| `harbor-registry-http.enc.env` | `REGISTRY_HTTP_SECRET` | |
| `token-tls.crt.enc`, `token-tls.key.enc` | 토큰 서명 인증서와 키 | 키는 PKCS#1 형식. 새로 만들 때 `make token-tls FORCE=1` |

robot 계정의 비밀번호는 사용하는 모듈의 파일에 있습니다.

| robot | 권한 (`library`) | 비밀번호 원본 |
|------|------|------|
| `robot$jenkins` | push, pull | `modules/cicd/jenkins` 의 `jenkins-harbor.enc.env` |
| `robot$kargo` | pull | `modules/cicd/kargo` 의 `harbor-pull.enc.env` |

Harbor 는 robot 비밀번호에 8자 이상, 대문자·소문자·숫자를 요구합니다.

---

## 5. 배포

### 5.1 패키지 준비

```bash
cd modules/cicd/harbor
make pull
```

### 5.2 배포 설정

`kustomize/overlays/dev/helm/values.yaml` 의 이 환경 고유 설정입니다.

| 항목 | 값 | 이유 |
|------|------|------|
| `redis.external.addr` | `redis-ha-haproxy.data.svc:6379` | 포트까지 지정해야 함 |
| `database.external.host` | `pg-cluster-rw.data.svc` | |
| ingress `proxy-read-timeout`, `proxy-send-timeout` | `600` | 큰 레이어 업로드 |
| ingress `proxy-next-upstream` | `off` | 업로드를 다른 시도로 넘기지 않음 |
| `persistence.resourcePolicy` | `keep` | 삭제해도 PVC 보존 |

차트는 외부 Redis 의 `existingSecret` 을 이 렌더 방식에서 처리하지 못하므로, `patches/redis-url.yaml` 이 비밀번호를 포함한 URL 을 환경변수로 덮어씁니다. Redis 호스트나 DB 번호를 바꾸면 `values.yaml` 과 이 파일을 함께 고칩니다. 비밀번호에 특수문자가 있으면 URL 인코딩한 값이 필요합니다.

### 5.3 배포 실행

```bash
make preview
make apply
```

### 5.4 Harbor 설정 등록

컴포넌트가 Ready 가 된 뒤 실행합니다. 여러 번 실행해도 결과가 같습니다.

```bash
make configure
```

`harbor-config` Job 을 다시 만들고 끝날 때까지 기다린 뒤 로그를 출력합니다. ArgoCD 에서는 `harbor` 다음에 `harbor-config` 앱을 sync 합니다.

| 항목 | 내용 |
|------|------|
| OIDC | Keycloak, `admin` 그룹에 관리자 권한 |
| robot 계정 | `jenkins`, `kargo` |
| 태그 불변 | `g<SHA 7자리>` 와 이전 형식 `<SHA 7자리>` 태그 덮어쓰기 금지 |
| 보존 | 최근 push 20개와 최근 pull 5개 (매주) |
| GC | 매주 1회, untagged 삭제 |

webhook 은 선택 사항입니다. 등록하지 않으면 Kargo 가 5분마다 새 태그를 확인합니다. 즉시 반영하려면 Kargo 설치 후 PC 에서 실행합니다.

```bash
make webhook
```

---

## 6. 설치 후 검증

### 6.1 API 와 로그인

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://harbor.cnapcloud.com/api/v2.0/ping
```

`200` 이 출력되어야 합니다. UI 에서 **LOGIN VIA OIDC PROVIDER** 로 로그인합니다. 처음 로그인하면 Harbor 에서 쓸 사용자 이름을 한 번 등록합니다.

### 6.2 robot 계정으로 push

저장소 루트에서 실행합니다.

```bash
sops -d modules/cicd/jenkins/kustomize/overlays/dev/secrets/sops/jenkins-harbor.enc.env \
  | sed -n 's/^password=//p' \
  | docker login harbor.cnapcloud.com -u 'robot$jenkins' --password-stdin
docker pull nginx:alpine
docker tag nginx:alpine harbor.cnapcloud.com/library/nginx:alpine
docker push harbor.cnapcloud.com/library/nginx:alpine
```

UI 의 `library` 프로젝트에 `nginx` 의 `alpine` 태그가 보여야 합니다.

---

## 7. 운영

### 7.1 robot 비밀번호 교체

1. 4장의 원본 파일 수정
2. `make -C modules/cicd/harbor configure` (ArgoCD 에서는 push 후 `harbor-config` sync)
3. 사용하는 모듈 재적용: `make -C modules/cicd/jenkins apply` 또는 `make -C modules/cicd/kargo apply`

### 7.2 그룹 권한

`admin` 외의 그룹은 프로젝트 멤버로 추가합니다. 프로젝트의 **Members** > **+ GROUP** 에서 Keycloak 그룹 이름을 입력하고 역할을 선택합니다.

### 7.3 알림

| 알림 | 기준 |
|------|------|
| `HarborComponentDown` | `harbor_up == 0` |
| `HarborTargetDown` | Harbor 수집 대상 `up == 0` |
| `HarborTaskQueueDelayed` | 작업 대기 5분 초과 (webhook 지연 포함) |
| `HarborStorageHigh` | 저장 용량 4GiB 초과 |

---

## 8. Troubleshooting

### 8.1 큰 이미지 push 실패

**증상**: 큰 레이어의 업로드가 `504`, `502`, `404` 순으로 실패

**원인**: NFS 쓰기가 ingress-nginx 의 기본 제한(60초)을 넘기고, 다른 upstream 시도로 넘어가며 업로드 상태가 깨짐

**해결**: 5.2 의 ingress annotation 3개를 확인합니다.

### 8.2 registry 로그에 Redis 접속 오류

**원인**: `redis.external.addr` 에 포트 누락

**해결**: `redis-ha-haproxy.data.svc:6379` 로 지정합니다.

### 8.3 `docker login` 이 500 으로 실패

**원인**: `token-tls.key` 가 PKCS#8 형식 (`BEGIN PRIVATE KEY`)

**해결**: PKCS#1 형식(`BEGIN RSA PRIVATE KEY`)으로 변환해 다시 암호화합니다.

---

## 10. 제거

PVC 는 `resourcePolicy: keep` 이라 `make delete` 뒤에도 남습니다. 이미지까지 지우려면 `harbor-registry` 등 PVC 를 직접 삭제합니다.

```bash
make delete
kubectl -n cicd get pvc
```

**주의**: PVC 를 삭제하면 저장한 이미지를 복구할 수 없습니다.

---

## 참고 자료

- [Harbor 문서](https://goharbor.io/docs/2.14.0/)
