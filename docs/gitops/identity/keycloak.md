---
title: "Keycloak"
sidebar_position: 1
---

Kubernetes에서 OpenID Connect / OAuth 2.0 기반 SSO 서버를 운영합니다.

- **버전**: Keycloak `26.5.2`, Helm Chart `codecentric/keycloakx` `7.1.9`
- **네임스페이스**: `identity`
- **접속 URL**: `https://keycloak.cnapcloud.com` (사용자), `https://keycloak-admin.cnapcloud.com` (관리자)
- **의존성**: [Mailpit](../demo/mailpit.md), [CNPG Cluster](../data/cnpg-cluster.md), [cert-manager](../system/cert-manager.md), [ingress-nginx](../system/ingress-nginx.md)

---

## 1. 개요

Keycloak은 OpenID Connect / OAuth 2.0 / SAML 프로토콜을 지원하는 오픈소스 SSO 서버입니다. 이 환경에서는 Grafana, RabbitMQ 등 모든 서비스의 인증·인가를 단일 `cnap` Realm에서 관리합니다.

공식 Keycloak 이미지(`quay.io/keycloak/keycloak`)와 codecentric/keycloakx Helm Chart를 사용하며, 스토리지는 외부 CNPG PostgreSQL 클러스터에 위임합니다. SPI 확장(keycloak-extensions-spi, keycloak-metrics-spi)은 init container를 통해 공식 이미지의 providers 경로에 주입합니다.

Realm 구성은 `keycloak-config-cli` Job(최소 설정)과 `keycloak-realm-once` Job(`cnap` realm import, 최초 1회)이 담당하며, ArgoCD 환경에서는 Sync Hook 으로 자동 실행됩니다.

---

## 2. 사전 요구사항

- **CNPG Cluster**: `data` 네임스페이스에 `keycloak` 데이터베이스 및 `keycloak` 사용자 생성 완료 ([CNPG Cluster](../data/cnpg-cluster.md))
- **SMTP 서버**: `demo` 네임스페이스의 Mailpit 설치 완료 ([Mailpit](../demo/mailpit.md))
- **TLS Secret**: `identity` 네임스페이스에 `public-tls` Secret 존재
- **DNS 등록**:
  ```
  <INGRESS_LB_IP>  keycloak.cnapcloud.com
  <INGRESS_LB_IP>  keycloak-admin.cnapcloud.com
  ```

---

## 3. 디렉터리 구조

```
modules/identity/keycloak/
├── Makefile
├── config/
│   ├── realm-settings.enc.json      # cnap Realm 전체 설정 (SOPS 암호화)
│   └── import-realm.sh              # make import-realm (다시 import 할 때)
└── kustomize/
    ├── base/
    │   └── helm/
    │       └── keycloakx/           # codecentric/keycloakx Helm Chart (make pull로 다운로드)
    └── overlays/
        └── dev/
            ├── kustomization.yaml   # Kustomize 진입점, namespace: identity
            ├── helm/
            │   ├── helm-chart.yaml  # HelmChartInflationGenerator 설정
            │   └── values.yaml      # Keycloak Helm Chart 커스터마이징
            ├── configmaps/          # import 필터(realm-filter.jq)와 Job 스크립트
            ├── secrets/
            │   ├── keycloak-sops-secrets.yaml   # SopsSecretGenerator — keycloak-secrets, keycloak-realm-settings
            │   └── sops/
            │       └── keycloak.enc.env     # SOPS 암호화된 시크릿 (db-password, admin-password)
            └── resources/
                ├── keycloak-config-cli/
                │   ├── configmap.yaml   # Realm JSON 설정 (master, cnap)
                │   └── job.yaml         # keycloak-config-cli Job (ArgoCD Sync Hook)
                ├── keycloak-realm-import/
                │   ├── rbac.yaml        # Job 의 ServiceAccount 와 권한
                │   └── job.yaml         # keycloak-realm-once Job (최초 1회 import)
                ├── keycloak-user-storage/
                │   ├── deployment.yaml  # 사용자 스토리지 SPI 서비스
                │   └── service.yaml
                └── inicis-mock/
                    ├── deployment.yaml  # 간편인증(KG 이니시스) Mock 서버 (dev 전용)
                    ├── service.yaml
                    └── ingress.yaml     # inicis.cnapcloud.com
```

---

## 4. 배포

### 4.1 Namespace 생성

```bash
cd modules/identity/keycloak
make namespace
```

### 4.2 패키지 준비

codecentric/keycloakx Helm Chart를 로컬에 다운로드합니다.

```bash
make pull
```

`kustomize/base/helm/keycloakx/`에 Chart v7.1.9가 저장됩니다.

### 4.3 배포 설정

`kustomize/overlays/dev/helm/values.yaml`의 주요 설정입니다.

**데이터베이스 연결**

외부 CNPG PostgreSQL 클러스터에 연결합니다. 패스워드는 `keycloak-secrets` Secret을 참조합니다.

```yaml
database:
  vendor: postgres
  hostname: pg-cluster-rw.data.svc
  port: 5432
  database: keycloak
  username: keycloak
  existingSecret: keycloak-secrets
  existingSecretKey: db-password
```

**관리자 계정**

Keycloak 26.x 이상에서는 bootstrap 환경 변수로 초기 관리자를 설정합니다. 이 계정은 최초 기동 시에만 생성되며, 이후에는 DB에서 직접 관리됩니다. 패스워드는 `keycloak-secrets` Secret을 참조합니다.

```yaml
extraEnv: |
  - name: KC_BOOTSTRAP_ADMIN_USERNAME
    value: "admin"
  - name: KC_BOOTSTRAP_ADMIN_PASSWORD
    valueFrom:
      secretKeyRef:
        name: keycloak-secrets
        key: admin-password
  - name: KC_HOSTNAME
    value: "https://keycloak.cnapcloud.com"
  - name: KC_HOSTNAME_ADMIN
    value: "https://keycloak-admin.cnapcloud.com"
```

로그인 주소는 `https://keycloak-admin.cnapcloud.com/admin/master/console/`, 계정은 `admin` 입니다(`cnap` realm 에는 이 계정이 없습니다). 비밀번호는 직접 입력하지 말고 복사해 붙여넣습니다.

```bash
sops -d modules/identity/keycloak/kustomize/overlays/dev/secrets/sops/keycloak.enc.env \
  | sed -n 's/^admin-password=//p' | tr -d '\n' | pbcopy
```

파일의 `admin-password` 를 바꿔도 이미 만들어진 계정의 비밀번호는 바뀌지 않습니다. Keycloak 에서 변경한 뒤 파일을 같은 값으로 맞춥니다.

`modules/identity/keycloak/config/realm-settings.enc.json` 은 `cnap` realm 설정이며 client secret 이 암호화되어 있습니다. 적용 방법은 4.6을 참고합니다. secret 값은 앱의 SOPS 파일과 같아야 합니다([계정·키 짝](../setup/secret-pairs.md)).

**KC_OPTIMIZED 설정**

`KC_OPTIMIZED=false`는 기동 시 빌드 단계를 실행합니다. 환경 변수나 proxy 설정을 변경할 때는 `false`로 유지하고, 설정이 안정화된 후 `true`로 변경하면 기동 시간이 단축됩니다.

**SPI 확장 주입**

init container가 공식 이미지의 `/opt/keycloak/providers/`에 JAR을 복사합니다.

```yaml
extraInitContainers: |
  - name: keycloak-extensions-spi
    image: cnapcloud/keycloak-extensions-spi:26.5.2-1
    command:
      - sh
      - -c
      - |
        cp /resources/spi/keycloak-extensions-spi-1.0.0-SNAPSHOT.jar /opt/keycloak/providers/
        cp /resources/spi/keycloak-metrics-spi-7.0.0.jar /opt/keycloak/providers/
    volumeMounts:
      - name: providers
        mountPath: /opt/keycloak/providers
```

**Realm 구성 (keycloak-config-cli)**

`resources/keycloak-config-cli/configmap.yaml`에 Realm JSON을 정의합니다.

`frontendUrl` 은 Keycloak 이 토큰의 issuer 와 로그인·메일 링크를 만들 때 쓰는 realm 의 외부 주소입니다. 클러스터 내부 주소(`keycloak-http.identity.svc`)로 호출해도 이 값이 사용됩니다. 도메인을 바꿀 때는 `configmap.yaml` 의 두 값과 `config/realm-settings.enc.json` 의 `cnap` 값을 함께 수정합니다.

```json
// master.json — frontendUrl은 관리자 콘솔 도메인
{ "realm": "master", "enabled": true,
  "attributes": { "frontendUrl": "https://keycloak-admin.cnapcloud.com" },
  "smtpServer": {
    "host": "mailpit-smtp.demo.svc", "port": "25", "from": "admin@cnapcloud.com",
    "fromDisplayName": "CNAP", "auth": "true", "user": "admin@cnapcloud.com",
    "password": "$(env:SMTP_PASSWORD)", "starttls": "false", "ssl": "false" } }

// cnap.json — frontendUrl은 사용자 도메인
{ "realm": "cnap", "enabled": true,
  "attributes": { "frontendUrl": "https://keycloak.cnapcloud.com" } }
```

`resources/keycloak-config-cli/job.yaml`의 Job이 위 ConfigMap을 Keycloak에 적용합니다. ArgoCD 환경에서는 Sync Hook 으로 자동 실행되며, 그 외 환경에서는 `make apply` 후 Job을 수동으로 재실행합니다.

`$(env:SMTP_PASSWORD)` 는 Job의 `IMPORT_VARSUBSTITUTION_ENABLED=true` 설정으로 `keycloak-secrets` 의 `smtp-password` 값이 치환됩니다. `cnap` Realm의 SMTP 설정은 `modules/identity/keycloak/config/realm-settings.enc.json` 의 `smtpServer` 에 있습니다.

### 4.4 시크릿 암호화

`secrets/sops/keycloak.enc.env`에 평문으로 작성 후 SOPS로 암호화합니다.

```env
db-password=<DB 패스워드>
admin-password=<Keycloak 관리자 패스워드>
smtp-password=<Mailpit SMTP 패스워드>
```

```bash
cd kustomize/overlays/dev/secrets/sops
sops --encrypt --pgp <GPG_FINGERPRINT> \
  --unencrypted-suffix _unencrypted \
  --in-place keycloak.enc.env
```

> **참고**: GPG Fingerprint는 `gpg --list-secret-keys`로 확인합니다. ArgoCD가 사용하는 키와 동일한 키를 사용해야 합니다.

암호화된 파일은 Git에 커밋하고, 평문 패스워드는 커밋하지 않습니다.

### 4.5 배포 실행

```bash
cd modules/identity/keycloak
make preview   # 생성될 매니페스트 확인
make apply     # 배포
```

### 4.6 Realm import

`keycloak-config-cli` Job 은 realm 의 `frontendUrl` 과 `master` 의 SMTP 설정만 만듭니다. `cnap` realm 의 client, 그룹, 인증 flow, 로그인 테마, SMTP 설정은 `keycloak-realm-once` Job 이 배포할 때 적용합니다.

| 상태 | Job 의 동작 |
| --- | --- |
| ConfigMap `keycloak-realm-imported` 없음 | config-cli Job 완료를 기다려 import 하고 ConfigMap 생성 |
| ConfigMap 있음 | 아무것도 하지 않음 |

- realm 파일을 고쳐도 자동으로 반영되지 않음
- 복호화한 realm 설정은 Secret `keycloak-realm-settings` 로 클러스터에 남음

> **주의**: realm 을 손으로 import 한 클러스터에 ConfigMap 이 없으면 파일의 설정으로 덮어씁니다. 배포 전에 `kubectl -n identity create configmap keycloak-realm-imported` 를 실행합니다.

다시 import 할 때는 다음 명령을 사용합니다. `sops`, `jq` 가 필요합니다.

```bash
cd modules/identity/keycloak
make import-realm
```

Job 과 `config/import-realm.sh` 는 `configmaps/realm-filter.jq` 로 다음 항목을 제거한 뒤 import 합니다. 스크립트는 끝나면 자신이 만든 Job 과 Secret 을 삭제합니다.

| 제거 항목 | 그대로 두었을 때의 오류 |
| --- | --- |
| realm, group 의 내부 `id` | `Could not find child by id` |
| 내장 인증 flow (`builtIn`) | `Unable to create built-in flows` |
| 마스킹된 값 (`**********`) | 잘못된 secret 저장 |

- `localizationTexts` 는 `keycloak-config-cli` 가 읽는 `messageBundles` 로 이름을 바꿔 넘김. 그대로 두면 이미 있는 realm 에는 반영되지 않아 가입 화면에 `profile.attributes.*` 키가 그대로 표시됨
- client secret 은 파일의 값을 그대로 사용. 새 client 에 secret 이 없으면 Keycloak 이 임의 값을 만들어 앱과 어긋남
- `naver`, `kg-inicis` 의 client secret 은 마스킹된 채 저장되어 있어 제거됨. `naver` 는 [6.6](#66-네이버-로그인-설정)의 순서로 Client ID 와 함께 직접 등록

- 적용 결과: client, 그룹(`admin`, `editor`, `viewer` 등), 로그인 flow `browser-opt`, 테마 `keycloak-ai.ext`
- import 후 `USP-REST` 사용자 연동은 켜진 상태이며 `keycloak-user-storage` Pod 가 필요 (7.5)

> **주의**: 운영 중인 realm 에 다시 실행하면 파일의 설정으로 덮어씁니다.

**콘솔의 변경을 파일에 반영할 때**

콘솔의 export 결과로 `realm-settings.enc.json` 을 덮어쓰지 않고, 바뀐 항목만 `sops` 로 옮깁니다.

- client secret 과 SMTP 비밀번호는 `**********` 로 나옵니다. 그대로 import 하면 이 문자열이 값이 됩니다
- `naver`, `kg-inicis` 의 client secret 은 export 에서 빠집니다
- 사용자는 export 에 들어 있지 않습니다
- 암호화 대상 키 이름에 `clientSecret` 이 없어, identity provider 의 secret 을 넣으면 평문으로 저장됩니다

```bash
sops modules/identity/keycloak/config/realm-settings.enc.json
```

---

## 5. 설치 후 검증

### 5.1 Realm 생성 확인

keycloak-config-cli Job 완료 여부를 확인합니다.

```bash
kubectl get job keycloak-config-cli -n identity
```

예상 결과: `COMPLETIONS: 1/1`

`https://keycloak-admin.cnapcloud.com`에 접속하여 좌측 드롭다운에서 `master`와 `cnap` Realm이 생성되었는지 확인합니다.

`master` Realm의 `admin` 이메일은 `keycloak-config-cli` 가 `no_reply@cnapcloud.com` 으로 설정합니다. SMTP 연결 테스트는 로그인한 계정의 이메일로 발송됩니다.

1. **Realm settings** → **Email** → **Test connection** 실행 (`master`, `cnap` 각각)
2. `https://mailpit.cnapcloud.com` 에서 테스트 메일 수신 확인

### 5.2 OIDC Well-Known 엔드포인트 확인

```bash
curl -s https://keycloak.cnapcloud.com/realms/cnap/.well-known/openid-configuration \
  | jq '{issuer, authorization_endpoint, token_endpoint}'
```

`issuer`, `authorization_endpoint`, `token_endpoint`가 반환되면 정상입니다.

### 5.3 액세스 토큰 발급 테스트

`admin-cli` (public client)로 cnap realm 사용자 인증을 확인합니다.

```bash
curl -s -X POST \
  -d "client_id=admin-cli" \
  -d "grant_type=password" \
  -d "username=<username>" \
  -d "password=<password>" \
  https://keycloak.cnapcloud.com/realms/cnap/protocol/openid-connect/token \
  | jq '{expires_in, token_type}'
```

예상 결과: `"expires_in": 300, "token_type": "Bearer"`

### 5.4 Metrics 엔드포인트 확인

```bash
curl -s https://keycloak.cnapcloud.com/realms/master/metrics | head -5
```

`jvm_memory_objects_pending_finalization`, `keycloak_user_event_*` 등 Prometheus 형식 메트릭이 반환되면 정상입니다.

---

## 6. 운영

### 6.1 Client 등록 (Grafana 연동 예시)

> **참고**: 플랫폼 모듈의 client, scope, 그룹은 설치할 때 만들어집니다. 6.1 ~ 6.3 은 새로 추가할 때만 사용합니다.

**계속 사용할 client 추가** `cnap` realm 의 client 는 `modules/identity/keycloak/config/realm-settings.enc.json` 이 원본입니다. 콘솔에서만 만든 client 는 클러스터를 새로 설치하면 생기지 않으므로 다음 순서로 추가합니다.

1. `sops modules/identity/keycloak/config/realm-settings.enc.json` 으로 `clients` 배열에 항목 추가. `secret` 은 저장할 때 암호화되며 값은 `openssl rand -hex 16` 으로 생성

   ```json
   {
     "clientId": "<clientId>",
     "enabled": true,
     "protocol": "openid-connect",
     "publicClient": false,
     "secret": "<client secret>",
     "standardFlowEnabled": true,
     "directAccessGrantsEnabled": false,
     "rootUrl": "https://<앱 이름>.cnapcloud.com",
     "redirectUris": ["https://<앱 이름>.cnapcloud.com/*"],
     "webOrigins": ["https://<앱 이름>.cnapcloud.com"],
     "attributes": { "post.logout.redirect.uris": "+" },
     "defaultClientScopes": ["web-origins", "acr", "roles", "profile", "groups", "basic", "email"],
     "optionalClientScopes": ["offline_access"]
   }
   ```

2. Keycloak 에 생성: `make -C modules/identity/keycloak add-client CLIENT=<clientId>`
3. 앱의 SOPS 파일에 같은 `secret` 값 입력

- secret 을 쓰지 않는 앱(`kargo` 등)은 `publicClient` 를 `true` 로 두고 `secret` 없이 `attributes` 에 `"pkce.code.challenge.method": "S256"` 추가
- `add-client` 는 이미 있는 client 를 바꾸지 않으므로, 변경은 관리 콘솔과 파일에 모두 반영

아래는 관리 콘솔에서 만드는 방법입니다.

Keycloak Admin → `cnap` realm → **Clients** → **Create client**

**Settings 탭**

| 항목 | 값 |
|------|---|
| Client ID | `grafana` |
| Client type | `OpenID Connect` |
| Client authentication | On |
| Home URL | `https://grafana.cnapcloud.com` |
| Valid redirect URIs | `https://grafana.cnapcloud.com/*` |
| Valid post logout redirect URIs | `+` |
| Web origins | `https://grafana.cnapcloud.com` |

**Credentials** 탭에서 Client Secret을 복사합니다.

### 6.2 Groups Mapper 설정

**Client Scope 생성**

Keycloak Admin → `cnap` realm → **Client scopes** → **Create client scope**

| 항목 | 값 |
|------|---|
| Name | `groups` |
| Type | `Default` |
| Protocol | `OpenID Connect` |
| Include in token scope | On |

**Mapper 추가**

`groups` scope → **Mappers** → **Add mapper** → **By configuration** → **Group Membership**

| 항목 | 값 |
|------|---|
| Name | `groups` |
| Token Claim Name | `groups` |
| Full group path | Off |
| Add to ID token | On |
| Add to access token | On |
| Add to userinfo | On |

**Client에 Scope 추가**

`groups` scope를 Default로 설정하면 이후 생성하는 Client에는 자동으로 포함됩니다. Scope 생성 이전에 만든 Client(예: `grafana`)에는 수동으로 추가합니다.

**Clients** → `grafana` → **Client scopes** → **Add client scope** → `groups` → **Default**

### 6.3 그룹 생성

**Groups** → **Create group**에서 아래 그룹을 생성합니다.

| 그룹 | 용도 |
|------|------|
| `admin` | 관리자 권한 |
| `editor` | 편집 권한 |
| `viewer` | 읽기 권한 |

신규 사용자의 기본 그룹을 지정하려면: **Realm settings** → **User registration** → **Default groups** → `viewer` 추가

### 6.4 사용자 생성

> **주의**: `USP-REST` 사용자 연동이 켜져 있으므로 `keycloak-user-storage` Pod 가 Ready 여야 합니다. 아니면 사용자 생성이 500 오류로 실패합니다 ([7.5](#75-사용자-생성-시-500-오류-usp-rest)).

**Users** → **Create new user**

| 항목 | 값 |
|------|---|
| Username | `alice` |
| Email | `alice@cnapcloud.com` |
| Email verified | On |

사용자 생성 후:
- **Groups** 탭 → **Join Group** → 원하는 그룹 선택
- **Credentials** 탭 → **Set password** → Temporary: `Off`

### 6.5 Metrics Event Listener 설정

keycloak-metrics-spi를 통해 이벤트 기반 메트릭을 수집하려면 Realm별로 설정합니다.

Keycloak Admin → `cnap` realm → **Realm settings** → **Events** → **Event listeners** → `metrics-listener` 추가

이 설정은 `cnapcloud/keycloak-extensions-spi` SPI가 설치된 경우에만 적용됩니다.

### 6.6 네이버 로그인 설정

`naver` identity provider 를 사용하려면 **Client ID 와 Client Secret 을 네이버에서 발급받아 Keycloak 의 identity provider 에 등록**해야 합니다. 두 값은 한 쌍이며, realm import 만으로는 로그인이 동작하지 않습니다.

| 값 | 발급처 | 등록 위치 | `realm-settings.enc.json` |
|------|------|------|------|
| Client ID | 네이버 개발자센터 | Identity providers → `naver` | `clientId` 에 같은 값 기록 |
| Client Secret | 네이버 개발자센터 | Identity providers → `naver` | 넣지 않음 (`**********` 그대로 둠) |

**발급**

1. [네이버 개발자센터](https://developers.naver.com/apps/)에서 애플리케이션 등록 (사용 API: 네이버 로그인)
2. Callback URL 에 `https://keycloak.cnapcloud.com/realms/cnap/broker/naver/endpoint` 입력
3. 발급된 Client ID 와 Client Secret 확인

**등록**

1. `https://keycloak-admin.cnapcloud.com` 접속 → `cnap` realm → **Identity providers** → `naver`
2. **Client ID** 와 **Client Secret** 에 발급받은 값을 모두 입력 → **Save**
3. 로그인 화면의 네이버 버튼으로 로그인 확인
4. `sops modules/identity/keycloak/config/realm-settings.enc.json` 으로 `naver` 의 `clientId` 를 같은 값으로 수정

4번을 빠뜨리면 다음 `make import-realm` 때 Client ID 가 파일의 이전 값으로 되돌아가, 등록한 Secret 과 맞지 않게 됩니다. Secret 은 import 를 다시 해도 유지됩니다.

**다시 등록해야 하는 경우**

- 새로 설치했거나 realm 을 새로 만든 경우 (Client Secret 등록)
- 네이버에서 Secret 을 재발급했거나 애플리케이션을 바꾼 경우

네이버 로그인을 사용하지 않으면 `naver` provider 를 비활성화합니다.

**참고**: realm 파일의 `naver` Client ID 는 `make setup` 이 만든 값이 아니라 이전부터 적혀 있던 고정값입니다. 본인의 네이버 애플리케이션 값이 아니면 바꿉니다.

**주의**: `realm-settings.enc.json` 은 편집기로 직접 고치지 않고 `sops` 로 엽니다. 평문 항목인 `clientId` 도 직접 고치면 무결성 검사(MAC)에 걸려 복호화되지 않습니다. `clientSecret` 은 암호화 대상 키가 아니므로 실제 값을 파일에 넣지 않습니다.

### 6.7 간편인증 (목업)

로그인 화면의 **간편인증**(`kg-inicis`)은 dev 시험용 목업입니다. KG 이니시스가 아니라 클러스터의 `inicis-mock-server`(`https://inicis.cnapcloud.com`)에 연결되며, 실제 본인인증을 하지 않습니다.

실제 서비스에는 KG 이니시스와 계약해 받은 상점 ID(`mid`)와 키가 필요합니다. 목업인지는 `realm-settings.enc.json` 의 `kg-inicis` 에서 `environment` 가 `MOCK` 인지로 확인합니다.

---

## 7. Troubleshooting

### 7.1 keycloak-config-cli Job 실패

**증상**: Job이 `BackoffLimitExceeded` 또는 `Error` 상태

**원인 1**: Keycloak 기동 대기 시간 초과. Job의 가용성 체크 타임아웃은 120s이며 `backoffLimit: 6`이므로, Keycloak 기동이 늦어지면 모든 재시도가 소진될 수 있음

**해결 1**: Job을 삭제 후 재적용합니다.

```bash
kubectl delete job keycloak-config-cli -n identity
kubectl apply -f kustomize/overlays/dev/resources/keycloak-config-cli/job.yaml -n identity
```

**원인 2**: 처음 설치에서 `master` 의 `frontendUrl` 이 설정되면서 issuer 가 바뀌어, Job 이 내부 주소로 받아 둔 토큰이 `401` 로 거부되는 것으로 추정

**해결 2**: 조치 불필요. Job 이 다시 시도하면 새 토큰으로 성공함 (`backoffLimit: 6`)

**원인 3**: 관리자 계정 불일치. Job의 `KEYCLOAK_USER` / `KEYCLOAK_PASSWORD`와 `values.yaml`의 `KC_BOOTSTRAP_ADMIN_USERNAME` / `KC_BOOTSTRAP_ADMIN_PASSWORD`가 다름

**해결 3**: Keycloak 관리 계정의 값과 `keycloak-secrets` 의 `admin-password` 를 맞춘 뒤 해결 1의 명령으로 Job 을 다시 실행합니다.

### 7.2 Provider JAR 미로드

**증상**: Realm settings → Events → Event listeners에 `metrics-listener`가 목록에 없음

**원인**: `KC_OPTIMIZED=true` 상태에서 providers가 변경된 경우 재빌드 없이 변경사항이 반영되지 않음

**해결**: `KC_OPTIMIZED=false`로 변경 후 재배포합니다.

```yaml
extraEnv: |
  - name: KC_OPTIMIZED
    value: "false"
```

Keycloak 재기동 후 providers를 다시 스캔하면 `metrics-listener`가 목록에 나타납니다.

### 7.3 관리자 계정 로그인 실패

**증상**: `https://keycloak-admin.cnapcloud.com`에서 `admin` 로그인 실패

**원인**: bootstrap 관리자 계정은 최초 기동 시에만 생성되며 이후 `values.yaml` 변경이 반영되지 않음. DB에 저장된 비밀번호와 불일치

**해결**: kcadm.sh로 비밀번호를 재설정합니다.

```bash
kubectl exec -it keycloak-0 -n identity -- /opt/keycloak/bin/kcadm.sh \
  config credentials \
  --server http://localhost:8080 \
  --realm master \
  --user admin \
  --password <현재_비밀번호>

kubectl exec -it keycloak-0 -n identity -- /opt/keycloak/bin/kcadm.sh \
  set-password \
  --username admin \
  --new-password <새_비밀번호>
```

### 7.4 사용자 ingress 루트 접근 시 403

**증상**: `https://keycloak.cnapcloud.com/`에 접속 시 403 응답

**원인**: 정상 동작. `values.yaml`의 nginx `configuration-snippet`에서 루트(`/`) 접근을 의도적으로 차단. 루트 접근 시 `/admin`으로 리다이렉트되는 것을 방지하기 위한 설정

사용자는 연동된 애플리케이션에서 `/realms/cnap/...` 경로로 리다이렉트되어 접근합니다.

### 7.5 사용자 생성 시 500 오류 (USP-REST)

**증상**: `cnap` realm 에서 사용자 생성이 500 오류로 실패하고, 없는 계정의 로그인 응답이 지연됨. Keycloak 로그에 `keycloak-user-storage` 연결 시간 초과 기록

**원인**: `cnap` realm 의 `USP-REST` 사용자 연동이 호출하는 `keycloak-user-storage` 서비스가 Ready 가 아님

**해결**: `identity` 네임스페이스의 `keycloak-user-storage` Deployment 를 확인합니다.

`dev` overlay 는 Jenkins 가 빌드한 `harbor.cnapcloud.com/library/keycloak-user-storage:g<SHA 7자리>` 를 사용합니다. 이미지의 기본 DB 는 메모리(H2)라 재시작하면 데이터가 사라지므로, `SPRING_DATASOURCE_URL` 로 PVC(`/data`)의 파일 DB 를 지정합니다.

Harbor 에 이미지가 없는 새 환경에서는 `ImagePullBackOff` 가 됩니다. CI/CD 모듈보다 먼저 사용하려면 `kustomize/overlays/dev/kustomization.yaml` 의 `images` 블록을 지우고 적용합니다. `resources/keycloak-user-storage/deployment.yaml` 의 `cnapcloud/keycloak-user-storage:0.0.1` (Docker Hub)을 사용하며, 첫 승격 때 Kargo 가 `images` 를 다시 씁니다.

- 이미지 태그는 Kargo 가 갱신 ([Kargo](../cicd/kargo.md))
- 기동에 1분 가까이 걸리므로 `startupProbe` 로 최대 5분 동안 liveness 검사를 보류
- 이 이미지는 `/actuator/prometheus` 를 제공하지 않아 `ServiceMonitor` 를 적용하지 않음

### 7.6 로그인 인증코드 메일 발송 실패

**증상**: `cnap` Realm 로그인에서 인증코드 화면에 발송 실패 안내가 표시되고 메일이 오지 않음

**원인**: Mailpit 미설치, 또는 `cnap` Realm의 SMTP 계정·패스워드가 `mailpit-smtp-auth` 와 불일치

**해결**: `cnap` Realm → **Realm settings** → **Email** → **Test connection** 으로 확인합니다. 설정 값은 [Mailpit](../demo/mailpit.md)의 SMTP 계정과 같아야 합니다.

---

## 8. 제거

**주의**: Keycloak 데이터는 외부 CNPG 클러스터에 저장됩니다. Keycloak을 삭제해도 DB 데이터는 유지됩니다. DB까지 완전히 삭제하려면 CNPG에서 별도로 처리합니다.

```bash
cd modules/identity/keycloak
make delete
```

`identity` 네임스페이스의 다른 서비스가 없을 경우에만 네임스페이스를 삭제합니다.

```bash
kubectl delete namespace security
```

---

## 부록. 체크리스트

**배포 전:**
- [ ] Mailpit 설치 완료
- [ ] CNPG `keycloak` 데이터베이스 및 사용자 생성 완료
- [ ] `identity` 네임스페이스에 `public-tls` Secret 존재
- [ ] DNS 등록 완료 (`keycloak.cnapcloud.com`, `keycloak-admin.cnapcloud.com`)

**검증:**
- [ ] `kubectl get job keycloak-config-cli -n identity` — `COMPLETIONS: 1/1` 확인
- [ ] `https://keycloak-admin.cnapcloud.com` 접속 — `master`, `cnap` Realm 생성 확인
- [ ] `keycloak-realm-once` Job 완료, `keycloak-user-storage` Pod Ready
- [ ] SMTP 연결 테스트 성공 (`master`, `cnap`)
- [ ] OIDC Well-Known 엔드포인트 응답 확인
- [ ] Metrics 엔드포인트 응답 확인

**Keycloak 설정:**
- [ ] 사용자 생성 및 그룹 할당
- [ ] Metrics Event Listener (`metrics-listener`) 활성화
