---
title: "Kong Gateway"
sidebar_position: 2
---

Control Plane / Data Plane 분리 모드로 배포하는 API Gateway 입니다.

- **버전**: 3.9.1 (이미지 `cnapcloud/kong-oidc:3.9.1`, Helm Chart `kong/kong` 2.46.0)
- **네임스페이스**: `edge`
- **접속 URL**: `https://kong-manager.cnapcloud.com` (UI), `https://kong-admin.cnapcloud.com` (Admin API), `https://kong-proxy.cnapcloud.com` (Proxy)
- **의존성**: [CNPG Cluster](../data/cnpg-cluster.md), [Redis HA](../data/redis-ha.md), [oauth2-proxy](oauth2-proxy.md), [cert-manager](../system/cert-manager.md) + [reflector](../system/reflector.md)

---

## 1. 개요

- **CP** (1개): 설정을 PostgreSQL 에 저장하고 Admin API, Manager UI 제공
- **DP** (2개): DB 없이 CP 에서 설정을 받아 트래픽 처리. CP 가 멈춰도 받은 설정으로 계속 동작
- Admin API 와 Manager UI 는 oauth2-proxy 로 보호하며 `admin` 그룹만 접근 (조회만으로도 플러그인의 `client_secret` 이 보이기 때문)
- `oidc`, `cookies-to-headers` 플러그인 포함

---

## 2. 사전 요구사항

- `make core` 의 `oauth2-proxy` 단계까지 끝난 클러스터
- `pg-cluster` 의 `kong` 사용자와 데이터베이스 (CNPG 클러스터 생성 시 함께 만들어짐)
- DNS 등록: `kong-manager`, `kong-admin`, `kong-proxy` (`.cnapcloud.com`)

---

## 3. 디렉터리 구조

```
modules/edge/kong/
├── Makefile
└── kustomize/
    ├── base/                    # CP-DP 인증서, dashboard, chart
    │   ├── configmaps/kong.yaml # 전역 설정 (deck 형식)
    │   ├── resources/           # 설정을 적용하는 kong-config-sync Job
    │   └── secrets/             # CP-DP 인증서와 개인키 (SOPS)
    └── overlays/dev/
        ├── helm/cp/, helm/dp/   # CP, DP values
        ├── resources/           # /admin-api Ingress, 시험용 http-logger
        └── secrets/             # DB, Redis 비밀번호, session secret (SOPS)
```

---

## 4. 사전 설정

저장소의 Secret 과 인증서를 그대로 쓰면 이 절은 건너뜁니다.

```bash
sops modules/edge/kong/kustomize/overlays/dev/secrets/sops/kong-cp.enc.env   # KONG_PG_PASSWORD
sops modules/edge/kong/kustomize/overlays/dev/secrets/sops/kong-dp.enc.env   # KONG_X_SESSION_REDIS_PASSWORD, KONG_X_SESSION_SECRET
make -C modules/edge/kong create-tls FORCE=1                                 # CP-DP 인증서 새로 만들기 (3년)
```

> **주의**: Git 이력에 옛 평문 개인키와 Redis 비밀번호가 남아 있습니다. 새 환경에서는 둘 다 바꿉니다.

---

## 5. 배포

`make core` 에 포함됩니다. Kong 만 설치하거나 다시 적용할 때는 다음을 실행합니다.

```bash
make kong
```

차례로 다음을 실행합니다.

1. NetworkPolicy 적용 (CP 의 PostgreSQL 접근 포함)
2. CP, DP, migrations Job 배포
3. CP, DP 준비 확인
4. `kong-config-sync` Job 완료 확인 (전역 설정 적용, 7.3)

manifest 만 확인하려면 `make -C modules/edge/kong preview` 를 실행합니다. ArgoCD 로 설치할 때는 `core` stack 에 포함되며 1번은 직접 실행합니다. Job 은 sync 후에 자동으로 실행됩니다.

---

## 6. 설치 후 검증

### 6.1 CP-DP 연결

```bash
kubectl -n edge port-forward deploy/kong-cp 18001:8001 &
curl -s localhost:18001/clustering/data-planes | jq -r '.data[] | "\(.hostname) \(.sync_status)"'
kill %1
```

현재 DP Pod 2개가 `normal` 이면 정상입니다. 교체된 옛 Pod 도 한동안 목록에 남습니다.

### 6.2 Proxy

```bash
curl -s -i https://kong-proxy.cnapcloud.com/
```

라우트를 등록하기 전에는 `404` 와 `no Route matched` 가 정상입니다.

### 6.3 Admin API 와 Manager UI 보호

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://kong-admin.cnapcloud.com/     # 401
curl -s -o /dev/null -w '%{http_code}\n' https://kong-manager.cnapcloud.com/   # 302 (로그인)
```

브라우저로 `https://kong-manager.cnapcloud.com` 에 접속해 `admin` 그룹 계정으로 로그인하면 화면이 열립니다. 다른 계정은 `403` 입니다.

---

## 7. 운영

### 7.1 Admin API 호출

```bash
ACCESS_TOKEN=$(curl -s https://keycloak.cnapcloud.com/realms/cnap/protocol/openid-connect/token \
  -d grant_type=password -d client_id=oauth2-proxy -d client_secret=<client-secret> \
  -d username=<user> -d password=<password> -d scope='openid profile email groups' | jq -r .access_token)

curl -s -H "Authorization: Bearer ${ACCESS_TOKEN}" https://kong-admin.cnapcloud.com/services
```

`<client-secret>` 은 oauth2-proxy 의 Secret 값이며, `<user>` 는 `admin` 그룹 계정이어야 합니다.

### 7.2 서비스, 라우트, OIDC 플러그인 등록

```bash
ADMIN=https://kong-admin.cnapcloud.com
AUTH="Authorization: Bearer ${ACCESS_TOKEN}"

curl -s -H "$AUTH" $ADMIN/services -d name=<service> -d url=http://<host>:<port>
curl -s -H "$AUTH" $ADMIN/services/<service>/routes -d name=<route> -d 'hosts[]=<domain>' -d 'paths[]=/'
curl -s -H "$AUTH" $ADMIN/services/<service>/plugins -d name=oidc \
  -d config.client_id=<client-id> -d config.client_secret=<client-secret> \
  -d config.discovery=https://keycloak.cnapcloud.com/realms/cnap/.well-known/openid-configuration \
  -d config.ssl_verify=yes
```

- `ssl_verify` 기본값은 `no` 이므로 반드시 지정
- Keycloak client 의 Valid redirect URIs 에 `https://<domain>/*` 필요
- API 호출에 Bearer token 을 받으려면 `config.bearer_jwt_auth_enable=yes`, `config.bearer_jwt_auth_allowed_auds[]=account` 추가

업스트림의 NetworkPolicy 가 `edge` 네임스페이스의 Kong Pod 를 허용해야 합니다.

### 7.3 전역 설정

`kustomize/base/configmaps/kong.yaml` 이 전역 설정의 원본입니다. `kong-config-sync` Job 이 ArgoCD sync 때마다(ArgoCD 를 쓰지 않으면 `make apply`) `deck gateway sync` 로 적용합니다. 지금은 `prometheus` 플러그인 하나입니다.

| 태그 | 관리하는 곳 |
|------|------|
| `kong-base` | 이 모듈 (`configmaps/kong.yaml`) |
| `gitops-dashboard` | [GitOps Dashboard](../cicd/dashboard.md) 모듈 |
| 없음 | Kong Manager, Admin API 로 직접 만든 항목 |

- 설정 변경은 파일을 고쳐 `main` 에 push (Admin 화면에서 바꾸면 다음 sync 때 파일 내용으로 되돌아감)
- 파일에서 지운 `kong-base` 항목은 Kong 에서도 삭제됨. 다른 태그의 항목은 건드리지 않음
- `select_tags` 는 지우지 않음. 없으면 `sync` 가 다른 모듈의 설정까지 삭제함
- 비밀값이 필요한 플러그인은 `${{ env "DECK_<이름>" }}` 로 쓰고, 값은 SOPS Secret 으로 만들어 Job 에 `envFrom` 으로 전달

---

### 7.4 인증서 교체

`make -C modules/edge/kong create-tls FORCE=1` 후 `make kong` 을 실행합니다. Reloader 가 CP, DP 를 다시 시작합니다.

### 7.5 모니터링

Grafana `Gateway` 폴더의 Kong dashboard 를 봅니다. 요청 메트릭은 전역 `prometheus` 플러그인이 있어야 수집되며, `kong-config-sync` Job 이 등록합니다(7.3).

---

## 8. Troubleshooting

### 8.1 Pod 가 `Init` 또는 `ContainerCreating` 에서 멈춤

**원인**: `kong-cluster-tls` Secret 이 없거나, CP 가 PostgreSQL 에 연결하지 못함

**해결**: `bootstrap/network-policy/data.yaml` 의 `edge` 허용 규칙과 `kong-cp.enc.env` 의 비밀번호 확인

### 8.2 `kong-config-sync` Job 이 끝나지 않음

**증상**: Pod 가 `Init` 상태에 머무름

**원인**: CP 가 준비되지 않았거나, Admin API 를 허용하는 NetworkPolicy 가 없음

**해결**: `make netpol` 실행 후 CP 상태 확인

### 8.3 DP 가 CP 에 연결하지 못함

**원인**: CP 와 DP 가 서로 다른 인증서를 사용

**해결**: `kubectl -n edge rollout restart deploy/kong-cp deploy/kong-dp`

### 8.4 OIDC 플러그인이 500 반환

**증상**: DP 로그의 `unable to get local issuer certificate`

**원인**: 인증서 체인의 중간 인증서가 `KONG_LUA_SSL_VERIFY_DEPTH` 보다 많음

**해결**: `helm/dp/values.yaml` 의 값(현재 3)을 늘림. `ssl_verify=no` 로 검증을 끄지 않음

### 8.5 Manager UI 가 403 Forbidden

**원인**: `admin` 그룹이 아닌 계정으로 이미 로그인된 상태

**해결**: 403 화면의 `Sign out and log in with another account` 링크를 누르거나 아래 주소로 로그아웃

```
https://oauth2-proxy.cnapcloud.com/oauth2/sign_out?rd=https%3A%2F%2Fkong-manager.cnapcloud.com%2F
```

---

## 9. 업그레이드

- `values.yaml` 두 곳의 image tag, `kustomization.yaml` 의 `newTag`, Makefile 의 chart 버전을 함께 변경
- `make kong` 이 migrations Job 을 다시 실행 (`up`, `finish`)

> **주의**: `finish` 가 옛 Pod 가 내려가기 전에 실행될 수 있습니다. 운영 환경에서는 DB 를 먼저 백업합니다.

---

## 10. 제거

```bash
make -C modules/edge/kong delete
```

설정은 `pg-cluster` 의 `kong` 데이터베이스에 남습니다.
