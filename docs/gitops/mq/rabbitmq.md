---
title: "RabbitMQ"
sidebar_position: 1
---

Kubernetes에서 RabbitMQ 3-node HA 클러스터를 운영하는 공식 Cluster Operator와 RabbitmqCluster CR 배포 가이드입니다.

- **버전**: Cluster Operator 2.23.3, RabbitMQ 4.4.2
- **네임스페이스**: `mq`
- **접속 URL**: `https://rabbit.cnapcloud.com`
- **의존성**: [Keycloak](../identity/keycloak.md), cert-manager (Operator 의 webhook 인증서)

---

## 1. 개요

RabbitMQ Cluster Operator는 `RabbitmqCluster` CRD를 통해 클러스터 생성·운영을 선언적으로 관리합니다. Operator는 `modules/mq/rabbitmq/operator/`에서, RabbitmqCluster CR은 `modules/mq/rabbitmq/cluster/`에서 별도로 관리합니다.

Management UI는 Keycloak OAuth2와 연동하며, `groups` claim 기반으로 admin / editor / viewer 권한을 부여합니다.

---

## 2. 사전 요구사항

- **핵심 기반**: `make up` 완료 ([수작업 설치](../install-manual.md)). Keycloak, Prometheus CRD, Reflector, cert-manager 에 의존
- **네임스페이스**: `mq` 는 `bootstrap/namespaces` 에 선언되어 있고 `make mq-bootstrap` 이 NetworkPolicy 와 함께 적용
- **DNS**: `rabbit.cnapcloud.com` 을 Ingress LB IP 로 등록
- **StorageClass**: `local-path` (dev overlay 에서 지정, 노드당 PVC `1Gi`)
- **리소스**: 3-node 클러스터와 Operator 의 메모리 요청 합계 약 1Gi (limit 은 Pod 당 2Gi)

---

## 3. 디렉터리 구조

```
modules/mq/rabbitmq/
├── operator/
│   ├── Makefile                                # OPERATOR_VERSION
│   └── kustomize/
│       ├── base/
│       │   ├── kustomization.yaml              # 업스트림 Namespace 제외
│       │   └── resources/operator/
│       │       └── cluster-operator.yml        # make pull 로 내려받아 커밋
│       └── overlays/dev/
│           ├── kustomization.yaml              # namespace: mq, webhook 인증서 이름 패치
│           └── patches/patch-resources.yaml    # Operator 리소스 패치
└── cluster/
    ├── Makefile
    └── kustomize/
        ├── base/
        │   ├── kustomization.yaml
        │   ├── dashboards/                     # Grafana 대시보드
        │   ├── resources/
        │   │   ├── rmq-cluster.yaml            # RabbitmqCluster CR (서버 이미지 버전)
        │   │   ├── rmq-ingress.yaml            # Management UI Ingress
        │   │   └── servicemonitor.yaml
        │   └── secrets/
        │       ├── rabbitmq-sops-secret.yaml       # SopsSecretGenerator
        │       └── sops/rabbitmq-secret.enc.yaml   # client_secret, username, password, default_user.conf 등
        └── overlays/dev/
            └── kustomization.yaml              # namespace: mq, StorageClass local-path
```

---

## 4. 사전 설정

### 4.1. Keycloak 클라이언트 설정

`rabbitmq` client 와 아래 그룹은 `cnap` realm import 에 포함되어 있고, client 가 없으면 `make mq-bootstrap` 이 만듭니다. 아래는 설정 내용입니다.

**Settings 탭:**

| 항목 | 값 |
|------|---|
| Client authentication | On (Confidential) |
| Standard Flow | Enabled |
| Valid Redirect URIs | `https://rabbit.cnapcloud.com/*` |
| Web Origins | `https://rabbit.cnapcloud.com` |

> **주의**: realm 파일의 Valid Redirect URIs 는 `*` 입니다. 운영 환경에서는 위 값으로 좁힙니다.

**Client Scopes 탭:**

`groups` scope를 Assigned 목록에 추가합니다 (Default로 설정).

`groups` scope의 Mapper가 다음과 같이 구성되어 있는지 확인합니다.

| 항목 | 값 |
|------|---|
| Mapper Type | Group Membership |
| Token Claim Name | `groups` |
| Full group path | Off |

### 4.2. Keycloak 그룹 생성

Keycloak Admin → `cnap` realm → Groups에서 아래 3개 그룹을 생성하고 사용자를 할당합니다.

| 그룹 | RabbitMQ 권한 |
|------|--------------|
| `admin` | administrator 태그 + 전체 vhost read/write/configure |
| `editor` | management 태그 + 전체 vhost read/write (configure 없음) |
| `viewer` | monitoring 태그 + 전체 vhost read |

그룹명과 권한 매핑은 RabbitMQ `advancedConfig`의 `scope_aliases`에서 관리합니다. Keycloak 그룹명은 단순 이름만 사용하면 됩니다.

### 4.3. TLS Secret

Management UI Ingress 의 `public-tls` 는 Reflector 가 `mq` 네임스페이스로 복사합니다. 직접 복사하지 않습니다.

```bash
kubectl -n mq get secret public-tls
```

Secret 이 없으면 Certificate 의 반사 대상에 `mq` 가 있는지 확인하고 다시 적용합니다.

```bash
kubectl apply -n system -f modules/system/cert-manager/kustomize/overlays/dev/resources/public-certificate.yaml
```

---

## 5. 배포

저장소 루트에서 `make mq` 를 실행하면 RabbitMQ, [Kafka](kafka.md), [Kafka UI](kafka-ui.md) 를 순서대로 설치합니다. RabbitMQ 만 설치할 때는 `make mq-bootstrap rabbitmq` 를 실행합니다. 아래는 단계별 내용입니다.

### 5.1. Operator 배포

#### 5.1.1. 매니페스트 버전

`cluster-operator.yml` 은 커밋되어 있어 설치할 때 내려받지 않습니다. 버전을 바꿀 때만 `Makefile` 의 `OPERATOR_VERSION` 을 지정해 내려받고 결과를 커밋합니다.

```bash
cd modules/mq/rabbitmq/operator
make pull OPERATOR_VERSION=v2.23.3
```

업스트림 manifest 는 `rabbitmq-system` 네임스페이스를 가정합니다. dev overlay 가 webhook 인증서의 DNS 이름과 CA 주입 대상을 `mq` 로 바꿉니다. `mq` 는 들어오는 연결을 막으므로 webhook 포트 `9443` 은 `bootstrap/network-policy/mq.yaml` 에서 허용합니다.

#### 5.1.2. 배포 실행

```bash
make preview   # 적용 전 매니페스트 확인
make apply     # Operator 설치
```

Operator 리소스는 `patches/patch-resources.yaml`에서 패치합니다.

```yaml
# overlays/dev/patches/patch-resources.yaml
resources:
  limits:
    cpu: 200m
    memory: 500Mi
  requests:
    cpu: 100m
    memory: 256Mi
```

### 5.2. 클러스터 배포

#### 5.2.1. 배포 설정

`base/resources/rmq-cluster.yaml`의 주요 설정입니다.

```yaml
spec:
  image: rabbitmq:4.4.2-management
  replicas: 3
  secretBackend:
    externalSecret:
      name: rabbitmq-default-user      # SOPS 파일로 만든 Secret
  persistence:
    storage: 1Gi
  resources:
    limits:
      cpu: "1"
      memory: 2Gi
    requests:
      cpu: "200m"
      memory: 256Mi
  rabbitmq:
    additionalConfig: |
      # oauth2 / keycloak
      auth_backends.1=rabbit_auth_backend_internal
      auth_backends.2=rabbit_auth_backend_oauth2
      management.oauth_enabled=true
      management.oauth_client_id=rabbitmq
      management.oauth_client_secret=$(OAUTH_CLIENT_SECRET)
      management.oauth_provider_url=https://keycloak.cnapcloud.com/realms/cnap
      management.oauth_scopes=openid profile email groups
      auth_oauth2.resource_server_id=rabbitmq
      auth_oauth2.verify_aud=false
      auth_oauth2.issuer=https://keycloak.cnapcloud.com/realms/cnap
      auth_oauth2.jwks_url=https://keycloak.cnapcloud.com/realms/cnap/protocol/openid-connect/certs
      auth_oauth2.additional_scopes_key=groups
      auth_oauth2.https.peer_verification=verify_none

    advancedConfig: |
      [
        {rabbitmq_auth_backend_oauth2, [
          {scope_aliases, #{
            <<"admin">>  => [<<"rabbitmq.tag:administrator">>, <<"rabbitmq.read:*/*/*">>, <<"rabbitmq.write:*/*/*">>, <<"rabbitmq.configure:*/*/*">>],
            <<"editor">> => [<<"rabbitmq.tag:management">>,     <<"rabbitmq.read:*/*/*">>, <<"rabbitmq.write:*/*/*">>],
            <<"viewer">> => [<<"rabbitmq.tag:monitoring">>,     <<"rabbitmq.read:*/*/*">>]
          }}
        ]}
      ].

    additionalPlugins:
      - rabbitmq_top
      - rabbitmq_tracing
      - rabbitmq_auth_backend_oauth2
```

dev overlay 는 `persistence.storageClassName: local-path` 를 추가합니다. 생성한 PVC 의 StorageClass 는 바꿀 수 없습니다.

**기본 계정**: `externalSecret` 을 지정하면 Operator 는 계정 Secret 을 만들지 않고 이 Secret 을 사용합니다.

- Secret 에 필요한 키: `default_user.conf`, `username`, `password`, `host`, `port`, `provider`, `type`
- 비밀번호를 바꿀 때는 `password` 와 `default_user.conf` 를 함께 수정
- 이름은 `<클러스터>-default-user` 로 유지. Operator 2.23 의 관리 API 클라이언트가 설정과 무관하게 이 이름을 읽어, 다른 이름이면 `status.quorumStatus` 가 `unavailable` ([cluster-operator#2298](https://github.com/rabbitmq/cluster-operator/issues/2298))
- `additionalConfig` 에 `default_user=$(...)` 형태를 쓰지 않음. Operator 는 환경변수를 바꾸지 않고 문자열 그대로 읽음

**`auth_oauth2.verify_aud=false`**: Keycloak이 발급하는 토큰의 `aud` 클레임이 `account`로 설정되어 있어 audience 검증을 비활성화합니다.

**`auth_oauth2.https.peer_verification=verify_none`**: Erlang TLS가 와일드카드 인증서(`*.cnapcloud.com`)의 hostname 검증을 거부하는 문제를 우회합니다.

**client secret**: RabbitMQ 4.4.2 는 secret 을 서버에만 두고, Management UI 의 토큰 교환을 `/js/oidc-oauth/token-endpoint/rabbitmq` 에서 대신합니다. 브라우저에는 내려가지 않습니다.

**`scope_aliases`**: Keycloak `groups` claim의 그룹명을 RabbitMQ 권한 목록으로 확장합니다. `rabbitmq.` prefix는 RabbitMQ 내부 파싱에 사용되며 Keycloak 그룹명과 무관합니다.

#### 5.2.2. 배포 실행

```bash
cd modules/mq/rabbitmq/cluster
make preview   # 적용 전 매니페스트 확인
make apply
```

### 5.3. ArgoCD 로 배포

`make` 대신 ArgoCD 로 배포할 때는 [Application 등록](../cicd/argocd.md#71-application-등록)의 `values` 에 `rabbitmq-operator`, `rabbitmq-cluster` 를 둡니다. ArgoCD 로 전체를 설치한 클러스터에서는 stack `mq` 를 추가합니다 ([ArgoCD 설치](../install-argocd.md#41-stack-추가)). ArgoCD 는 저장소의 내용을 읽으므로 변경을 push 한 뒤 진행합니다.

```bash
kubectl apply -k argocd-apps/overlays/dev-make   # AppProject 포함
kubectl -n cicd get application rabbitmq-operator rabbitmq-cluster
```

- 두 Application 을 함께 등록해도 cluster 쪽이 재시도하여 설치됨
- `mq` 네임스페이스, NetworkPolicy, Keycloak client 는 ArgoCD 가 만들지 않으므로 `make mq-bootstrap` 을 먼저 실행
- `targetRevision` 이 `HEAD` 가 아니면 해당 브랜치를 삭제하기 전에 `HEAD` 로 변경

---

## 6. 설치 후 검증

### 6.1. Operator 동작 확인

```bash
kubectl get crd rabbitmqclusters.rabbitmq.com
```

CRD가 등록되면 Operator가 정상 설치된 것입니다.

### 6.2. 클러스터 상태 확인

```bash
kubectl get rabbitmqcluster -n mq
```

예상 결과:

```
NAME       ALLREPLICASREADY   RECONCILESUCCESS   AGE
rabbitmq   True               True               5m
```

`ALLREPLICASREADY`와 `RECONCILESUCCESS`가 모두 `True`이면 정상입니다.

```bash
kubectl get rabbitmqcluster -n mq rabbitmq -o jsonpath='{.status.quorumStatus}'   # ok
```

- `NoWarnings=False` (`MemoryRequestAndLimitDifferent`): 메모리 request 와 limit 이 달라서 나는 권고
- 3개 Pod 는 같은 노드에 배치될 수 있음. anti-affinity 를 설정하지 않아 이 경우 노드 장애 때 클러스터 전체가 중단

### 6.3. 클러스터 피어 연결 확인

```bash
kubectl -n mq exec rabbitmq-server-0 -- rabbitmqctl cluster_status
```

예상 결과 (3개 노드 모두 running):

```
Disk Nodes
rabbit@rabbitmq-server-0.rabbitmq-nodes.mq
rabbit@rabbitmq-server-1.rabbitmq-nodes.mq
rabbit@rabbitmq-server-2.rabbitmq-nodes.mq

Running Nodes
rabbit@rabbitmq-server-0.rabbitmq-nodes.mq
rabbit@rabbitmq-server-1.rabbitmq-nodes.mq
rabbit@rabbitmq-server-2.rabbitmq-nodes.mq
```

### 6.4. 메시지 송수신과 장애 전환 확인

quorum 큐를 만들어 발행한 뒤, 리더 Pod 를 삭제해도 메시지가 남아 있는지 확인합니다.

```bash
U=$(kubectl -n mq get secret rabbitmq-default-user -o jsonpath='{.data.username}' | base64 -d)
P=$(kubectl -n mq get secret rabbitmq-default-user -o jsonpath='{.data.password}' | base64 -d)
api() { printf 'user = "%s:%s"\n' "$U" "$P" | curl -s -K - -H 'content-type: application/json' "$@"; }
B=https://rabbit.cnapcloud.com/api

api -X PUT $B/queues/%2F/verify-q -d '{"durable":true,"arguments":{"x-queue-type":"quorum"}}'
api -X POST $B/exchanges/%2F/amq.default/publish \
  -d '{"routing_key":"verify-q","payload":"msg-1","payload_encoding":"string","properties":{"delivery_mode":2}}'

api $B/queues/%2F/verify-q | jq -r .leader        # rabbit@<리더 Pod>....
kubectl -n mq delete pod <리더 Pod>

api -X POST $B/queues/%2F/verify-q/get -d '{"count":1,"ackmode":"ack_requeue_false","encoding":"auto"}' | jq -r '.[].payload'
api -X DELETE $B/queues/%2F/verify-q
```

발행 결과가 `{"routed":true}` 이고, 삭제 후에도 `msg-1` 이 수신되면 정상입니다.

### 6.5. Keycloak OAuth2 로그인 확인

`https://rabbit.cnapcloud.com`에 접속하여 **Click here to log in** 버튼으로 Keycloak 로그인 후 Management UI에 진입합니다.

- 버튼을 눌러야 Keycloak 으로 이동함. Management UI 에는 자동으로 이동하는 설정이 없음
- Keycloak 에 이미 로그인한 상태면 버튼을 누른 뒤 계정 입력 없이 진입
- dev 는 `OTP_DEV_MODE=true` 라 인증코드를 묻는 경우 `000000` 입력

그룹별 권한 확인:
- `admin` 그룹 사용자: Admin 탭 포함 전체 메뉴 접근
- `editor` 그룹 사용자: 메시지 발행·수신 가능. `configure` 권한이 없어 큐·exchange 생성·삭제는 불가
- `viewer` 그룹 사용자: 조회만 가능. 큐 생성과 사용자 목록 조회는 `401`

### 6.6. 기본 계정 확인

OAuth2 를 쓰지 않을 때의 관리자 계정은 SOPS 파일로 만든 `rabbitmq-default-user` 에 있습니다. 앱에 접속 정보를 넘길 때도 이 Secret 을 사용합니다.

```bash
kubectl -n mq get secret rabbitmq-default-user -o jsonpath='{.data.username}' | base64 -d
kubectl -n mq get secret rabbitmq-default-user -o jsonpath='{.data.password}' | base64 -d
```

---

## 7. Troubleshooting

### 7.1. BOOT FAILED — `no_configuration_schema_found`

**증상**: Pod가 CrashLoopBackOff, 로그에 `no_configuration_schema_found`

**원인**: `PLUGINS_DIR`이 Bitnami 경로(`/opt/bitnami/rabbitmq/plugins`)로 설정되어 있음. 공식 Operator는 Bitnami 이미지를 사용하지 않으므로 플러그인 경로가 존재하지 않음

**해결**: `envConfig`에서 `PLUGINS_DIR` 항목을 제거합니다.

### 7.2. BOOT FAILED — `log.dir invalid`

**증상**: Pod가 CrashLoopBackOff, 로그에 `log.dir invalid, Directory must be writable`

**원인**: `additionalConfig`에 `log.dir=/var/log/rabbitmq` 설정. 공식 이미지에서 해당 경로가 쓰기 불가

**해결**: `additionalConfig`에서 `log.dir`, `log.file.*` 파일 로깅 설정을 제거하고 콘솔 로깅만 사용합니다.

```
log.console=true
log.console.level=info
```

### 7.3. Management UI — `TypeError: Failed to fetch`

**증상**: OAuth2 로그인 시도 시 브라우저에서 `TypeError: Failed to fetch` 오류

**원인**: Keycloak 클라이언트의 **Web Origins**에 `https://rabbit.cnapcloud.com`이 미등록되어 CORS 차단. 또는 입력값에 오타(`https:/rabbit...` — 슬래시 1개)

**해결**: Keycloak → `rabbitmq` 클라이언트 → Settings → Web Origins에 `https://rabbit.cnapcloud.com`을 정확히 입력합니다.

### 7.4. Management UI — `Not authorized`

**증상**: Keycloak 로그인은 성공하나 RabbitMQ에서 `Not authorized` 오류

**원인 1**: RabbitMQ가 JWKS 서명키 다운로드 시 TLS 오류 발생. Erlang TLS가 와일드카드 인증서(`*.cnapcloud.com`)의 hostname 검증을 거부

로그 확인:

```bash
kubectl -n mq logs rabbitmq-server-0 | grep "Failed to download signing keys"
```

**해결 1**: `additionalConfig`에 아래 설정을 추가합니다.

```
auth_oauth2.https.peer_verification=verify_none
```

**원인 2**: JWT의 `aud` 클레임이 `account`이나 `resource_server_id=rabbitmq`로 설정되어 audience 불일치

로그 확인:

```bash
kubectl -n mq logs rabbitmq-server-0 | grep "invalid credentials"
```

**해결 2**: `additionalConfig`에 아래 설정을 추가합니다.

```
auth_oauth2.verify_aud=false
```

### 7.5. Management UI — `Not management user`

**증상**: 로그인 후 Management UI 접근 불가, 로그에 `Not management user`

**원인**: JWT의 `groups` claim이 토큰에 포함되지 않거나, Keycloak 사용자가 `admin`/`editor`/`viewer` 그룹에 미속함

JWT `groups` claim 확인:

```bash
TOKEN=$(curl -s -X POST \
  "https://keycloak.cnapcloud.com/realms/cnap/protocol/openid-connect/token" \
  -d "grant_type=password&client_id=rabbitmq&client_secret=<secret>" \
  -d "username=<user>&password=<pass>&scope=openid groups" \
  | jq -r .access_token)

echo $TOKEN | cut -d. -f2 | base64 -d 2>/dev/null | jq '.groups'
```

`groups` 배열에 `admin`, `editor`, `viewer` 중 하나가 있어야 합니다.

**해결**:
1. Keycloak에서 해당 사용자를 그룹에 추가합니다.
2. Keycloak `rabbitmq` 클라이언트의 Client Scopes에 `groups`가 Default로 할당되어 있는지 확인합니다.

---

## 8. 업그레이드

- Operator 버전: `make pull OPERATOR_VERSION=<버전>` 후 `make apply`. 2.22 이후 릴리스는 Operator 업그레이드만으로 클러스터가 순차 재시작됨
- 서버 버전: `rmq-cluster.yaml` 의 `image` 변경. 4.3 은 4.2 에서만 바로 올릴 수 있음. 더 낮은 버전은 단계별 업그레이드 또는 삭제 후 재설치
- 4.3 부터 `cluster_partition_handling` 은 효과가 없어 설정에서 제거함

---

## 9. 제거

```bash
cd modules/mq/rabbitmq/cluster && make delete
cd modules/mq/rabbitmq/operator && make delete
```

ArgoCD 로 배포했다면 Application 을 먼저 삭제합니다. 남아 있으면 `selfHeal` 이 리소스를 다시 만듭니다. Application 만 삭제되고 리소스는 남으므로 위 명령을 이어서 실행합니다.

```bash
kubectl -n cicd delete application rabbitmq-cluster rabbitmq-operator
```

**주의**: Operator를 삭제하기 전에 반드시 클러스터를 먼저 삭제합니다. Operator가 없으면 `RabbitmqCluster` CR Finalizer를 처리할 수 없어 리소스가 Terminating 상태로 남습니다.

`make delete` 는 PVC(클러스터 삭제 시)와 CRD(Operator 삭제 시)까지 삭제하므로 데이터가 남지 않습니다. cert-manager 가 발급한 webhook 인증서 Secret 은 남으므로 완전히 지울 때는 함께 삭제합니다.

```bash
kubectl -n mq delete secret cluster-operator-webhook-server-cert
```

---

## 부록. 체크리스트

**Operator 배포 전:**
- [ ] `make mq-bootstrap` 실행 (`mq` 네임스페이스, NetworkPolicy)
- [ ] `public-tls` Secret 이 `mq` 네임스페이스에 반사되었는지 확인

**Keycloak 설정:**
- [ ] `rabbitmq` 클라이언트 생성 (Client authentication: On)
- [ ] Valid Redirect URIs: `https://rabbit.cnapcloud.com/*`
- [ ] Web Origins: `https://rabbit.cnapcloud.com` (슬래시 2개 확인)
- [ ] `groups` Client Scope 할당 (Default)
- [ ] Group Membership mapper 설정 (Full group path: Off)
- [ ] `admin` / `editor` / `viewer` 그룹 생성 및 사용자 할당

**Operator 배포:**
- [ ] `make preview` — 네임스페이스 `mq` 적용 확인
- [ ] `make apply` — Operator 설치
- [ ] `kubectl get crd rabbitmqclusters.rabbitmq.com` — CRD 등록 확인

**클러스터 배포:**
- [ ] `rabbitmq-secret.enc.yaml` 의 `client_secret` 이 Keycloak client 와 같은지 확인
- [ ] `make preview` 확인
- [ ] `make apply` — 클러스터 생성
- [ ] `kubectl get rabbitmqcluster -n mq` — `ALLREPLICASREADY: True`, `quorumStatus: ok` 확인

**검증:**
- [ ] `rabbitmqctl cluster_status` — 3개 노드 모두 running 확인
- [ ] quorum 큐 발행·수신, 리더 Pod 삭제 후 메시지 유지 확인
- [ ] Keycloak OAuth2 로그인 성공 확인
- [ ] 그룹별 권한 동작 확인 (admin/editor/viewer)
