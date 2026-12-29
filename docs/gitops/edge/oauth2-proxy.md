---
title: "OAuth2-Proxy"
sidebar_position: 1
---

Keycloak OIDC와 연동하여 Kubernetes Ingress에 인증 레이어를 제공하는 인증 서버입니다.

- **버전**: v7.15.6 (Helm Chart: oauth2-proxy 10.7.4)
- **네임스페이스**: edge
- **접속 URL**: https://oauth2-proxy.cnapcloud.com
- **의존성**: [Keycloak](../identity/keycloak.md), [Redis HA](../data/redis-ha.md), [cert-manager](../system/cert-manager.md) + [reflector](../system/reflector.md), Prometheus CRD

---

## 1. 개요

Ingress NGINX 의 `auth-url` annotation 으로 호출되어 인증 여부만 판단합니다. 업스트림 트래픽은 중계하지 않습니다.

- 브라우저: 로그인하지 않았으면 Keycloak 로그인으로 이동, session 은 Redis HA 에 저장
- API: `Authorization: Bearer <JWT>` 의 서명, issuer, audience 확인
- 인증된 요청: 사용자 정보와 access token 을 응답 header 로 반환

설정은 두 곳에 나뉩니다.

| 위치 (`values.yaml`) | 내용 |
|------|------|
| `alphaConfig.configData` | Keycloak provider, 응답 header, upstream |
| `config.configFile` | cookie, session, 허용 도메인, Bearer token 허용 |

> **주의**: alpha config 를 쓰면 `provider`, `scope`, `oidc_*`, `set_xauthrequest`, `pass_access_token`, `upstreams` 같은 옵션을 `configFile` 에 둘 수 없습니다. 형식은 minor 버전에서도 바뀔 수 있으므로 업그레이드할 때 `--config-test` 로 확인합니다.

---

## 2. 사전 요구사항

- **Keycloak**: `cnap` realm 의 `oauth2-proxy` client, client scope 에 `groups` 포함 ([Keycloak 가이드](../identity/keycloak.md))
- **Redis HA**: `data` 네임스페이스에 배포 완료 ([Redis HA 가이드](../data/redis-ha.md))
- **TLS 인증서**: `public-tls` Secret 이 `edge` 네임스페이스에 복제 (reflector)
- **Keycloak 접속**: Pod 에서 `keycloak.cnapcloud.com` 이 해석되고 인증서가 검증되어야 함
- **DNS 등록**: `oauth2-proxy.cnapcloud.com`
- **Prometheus CRD**: `ServiceMonitor` 를 함께 배포 (`make bootstrap` 에서 설치)

---

## 3. 디렉터리 구조

```
modules/edge/oauth2-proxy/
├── Makefile
└── kustomize/
    ├── base/
    │   ├── dashboards/                # Grafana dashboard
    │   └── helm/oauth2-proxy/         # make pull
    └── overlays/dev/
        ├── kustomization.yaml
        ├── helm/                      # helm-chart.yaml, values.yaml
        └── secrets/                   # oauth2-proxy.enc.env
```

인증 확인용 httpbin 은 `modules/demo/httpbin/` 에 있습니다.

---

## 4. 사전 설정

### 4.1 Keycloak Client

| 항목 | 값 |
|------|----|
| Client ID | `oauth2-proxy` |
| Client authentication | On |
| Valid redirect URIs | `https://oauth2-proxy.cnapcloud.com/oauth2/callback` |
| Client scopes | `openid`, `profile`, `email`, `groups` |

> **주의**: 저장소의 realm 파일은 `redirectUris` 가 `*` 입니다. 인증 code 가 다른 주소로 전달될 수 있으므로 위 값으로 좁힙니다.

### 4.2 Secret

`secrets/sops/oauth2-proxy.enc.env` 를 SOPS 로 편집합니다. cookie secret 은 32바이트 값입니다.

```bash
python3 -c 'import os,base64; print(base64.urlsafe_b64encode(os.urandom(32)).decode())'
sops modules/edge/oauth2-proxy/kustomize/overlays/dev/secrets/sops/oauth2-proxy.enc.env
# client-id, client-secret, cookie-secret, redis-password
```

`client-id`, `client-secret` 은 환경 변수 `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` 으로 들어가 alpha config 의 `${...}` 를 채웁니다.

### 4.3 환경에 따라 바꿀 값

| 값 | 설명 |
|------|------|
| `trusted_proxy_ips` | Ingress NGINX Pod 대역. k3s 기본값 `10.42.0.0/16`, kind 는 `10.244.0.0/16` |
| `cookie_domains`, `whitelist_domains` | 서비스 도메인 |
| `issuerURL`, `backendLogoutURL`, `redirect_url` | Keycloak 과 proxy 주소 |

---

## 5. 배포

```bash
make -C modules/edge/oauth2-proxy preview
make -C modules/edge/oauth2-proxy apply    # 또는 make oauth2-proxy
make httpbin                               # 인증 확인용 (선택)
```

---

## 6. 설치 후 검증

### 6.1 상태와 차단 확인

```bash
curl -s https://oauth2-proxy.cnapcloud.com/ping                                        # OK
curl -s -o /dev/null -w '%{http_code}\n' https://httpbin-api.cnapcloud.com/headers     # 401
curl -s -o /dev/null -w '%{redirect_url}\n' https://httpbin.cnapcloud.com/headers      # /oauth2/start 주소
```

### 6.2 브라우저 로그인과 access token 전달

`https://httpbin.cnapcloud.com/headers` 에 접속해 로그인합니다. 응답에 다음 header 가 보이면 업스트림까지 전달된 것입니다.

- `Authorization: Bearer <access_token>`
- `X-Auth-Request-User`, `X-Auth-Request-Email`, `X-Auth-Request-Groups`, `X-Auth-Request-Access-Token`

### 6.3 Bearer token

`make -C modules/demo/httpbin test` 가 token 발급부터 업스트림 header 확인까지 실행합니다 (시험 방법(`modules/demo/httpbin/test/README.md`)). 직접 호출하려면 다음과 같이 합니다.

```bash
ACCESS_TOKEN=$(curl -s https://keycloak.cnapcloud.com/realms/cnap/protocol/openid-connect/token \
  -d grant_type=password -d client_id=oauth2-proxy -d client_secret=<client-secret> \
  -d username=<user> -d password=<password> -d scope='openid profile email groups' | jq -r .access_token)

curl -s -H "Authorization: Bearer ${ACCESS_TOKEN}" https://httpbin-api.cnapcloud.com/headers
```

---

## 7. 운영

### 7.1 서비스에 인증 붙이기

```yaml
nginx.ingress.kubernetes.io/auth-url: http://oauth2-proxy.edge.svc.cluster.local/oauth2/auth
nginx.ingress.kubernetes.io/auth-signin: https://oauth2-proxy.cnapcloud.com/oauth2/start?rd=https://$host$escaped_request_uri
nginx.ingress.kubernetes.io/auth-response-headers: Authorization,X-Auth-Request-User,X-Auth-Request-Groups
```

- `auth-response-headers` 에 적은 header 만 업스트림으로 전달
- `Authorization` 은 access token 이 필요한 업스트림에만 추가. 자체 인증에 `Authorization` 을 쓰는 업스트림에는 넣지 않음
- 그룹 제한: `auth-url` 끝에 `?allowed_groups=admin`
- token 이 커서 `proxy-buffer-size: "32k"` 가 필요할 수 있음

### 7.2 접근 범위

`email_domains=["*"]` 이므로 `cnap` realm 에 로그인할 수 있는 모든 사용자가 통과합니다.

- 저장소의 realm 파일은 자가 가입이 열려 있고 가입자에게 `viewer` 그룹 부여. 외부에 공개하는 환경에서는 자가 가입을 끔
- Bearer token 은 audience 가 `account` 이면 허용하므로, realm 의 다른 client 가 발급한 token 도 통과. 좁히려면 `oauth2-proxy` client 에 audience mapper 를 추가하고 `extraAudiences` 에서 `account` 를 제거

---

### 7.3 모니터링

`ServiceMonitor` 가 30초마다 44180 포트를 수집합니다. `bootstrap/network-policy/edge.yaml` 은 `observability` 네임스페이스에서 이 포트로 들어오는 것만 허용합니다.

dashboard 는 Grafana `Security` 폴더의 `OAuth2 Proxy Overview` 입니다.

| 메트릭 | 내용 |
|------|------|
| `oauth2_proxy_requests_total{code}` | 202 인증 통과, 302 로그인 이동, 401 미인증, 403 그룹 거부, 5xx 오류 |
| `oauth2_proxy_response_duration_seconds` | 응답 시간 histogram |
| `oauth2_proxy_requests_in_flight` | 처리 중인 요청 |

> **참고**: 메트릭에는 서비스(Ingress)나 사용자 label 이 없습니다. 어느 서비스의 요청인지는 Ingress NGINX 의 로그나 메트릭으로 확인합니다.

---

## 8. Troubleshooting

### 8.1 Pod 시작 실패

**증상**: `CrashLoopBackOff`

**원인**: Secret 누락, Keycloak `.well-known` 접근 실패, `configFile` 에 alpha config 와 겹치는 옵션

### 8.2 로그인 후 502

**원인**: token 이 담긴 header 가 Ingress buffer 를 넘음

**해결**: 해당 Ingress 에 `nginx.ingress.kubernetes.io/proxy-buffer-size: "32k"`

### 8.3 Bearer token 이 401

**원인**: token 만료, issuer 불일치, audience 에 `oauth2-proxy` 나 `account` 가 없음

```bash
echo "${ACCESS_TOKEN}" | cut -d. -f2 | base64 -d 2>/dev/null | jq '{iss, aud, exp}'
```

---

## 9. 제거

```bash
make -C modules/demo/httpbin delete
make -C modules/edge/oauth2-proxy delete
```

> **주의**: 제거하면 `auth-url` 을 쓰는 모든 Ingress 가 500 을 반환합니다.
