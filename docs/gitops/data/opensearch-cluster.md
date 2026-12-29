---
title: "OpenSearch 3 클러스터"
sidebar_position: 7
---

OpenSearch 3 를 Transport TLS 와 Security Plugin 을 적용해 배포합니다.

- **OpenSearch 버전**: 3.10.1
- **Helm Chart 버전**: `opensearch/opensearch 3.11.0`
- **네임스페이스**: `data`
- **의존성**: cert-manager (`selfsigned-issuer` ClusterIssuer), `local-path` StorageClass

---

## 1. 개요

[Jaeger](../observability/jaeger.md)와 [Fluentd](../observability/fluentd.md)의 저장소입니다. 노드 간 통신은 TLS 로 암호화하고, HTTP(9200)는 클러스터 안에서만 쓰며 TLS 를 끕니다. dev overlay 는 단일 노드입니다.

설치 순서와 ArgoCD 묶음 설치는 [수작업 설치](../install-manual.md#34-텔레메트리)(`make`)과 [ArgoCD 설치](../install-argocd.md#41-stack-추가)(ArgoCD)를 따릅니다.

---

## 2. 사전 요구사항

- **cert-manager**: `selfsigned-issuer` ClusterIssuer ([cert-manager](../system/cert-manager.md))
- **커널 설정**: 모든 노드의 `vm.max_map_count` 262144 이상 (Ubuntu 24.04 기본값 1048576)
- **리소스**: 단일 노드 기준 메모리 요청 1400Mi, limit 2Gi
- **NetworkPolicy**: `bootstrap/network-policy/data.yaml` 이 `observability`, `node-agent` 의 9200 접속을 허용

---

## 3. 디렉터리 구조

```
modules/data/opensearch/cluster/
├── Makefile
└── kustomize/
    ├── base/
    │   ├── dashboards/opensearch-overview.json   # Grafana 대시보드
    │   ├── helm/opensearch/                      # make pull
    │   ├── resources/
    │   │   ├── certificate.yaml                  # Transport TLS 인증서 (PKCS8)
    │   │   ├── roles.yaml                        # 수집기 전용 역할
    │   │   ├── roles_mapping.yaml                # 계정·Keycloak 그룹과 역할 연결
    │   │   └── security_config.yaml              # basic, OIDC 인증
    │   └── secrets/sops/internal_users.enc.yaml  # 내부 사용자 (hash 만 암호화)
    └── overlays/dev/
        ├── helm/
        │   ├── helm-chart.yaml
        │   ├── values-single.yaml                # 단일 노드 (dev 기본)
        │   └── values.yaml                       # 3노드
        └── secrets/                              # opensearch-credential (admin)
```

---

## 4. 사전 설정

### 4.1 계정

| 계정 | 쓰는 곳 | 권한 | 비밀번호 원본 |
|------|------|------|------|
| `admin` | 운영, Prometheus 수집 | 전체 | `cluster` 의 `opensearch-credential.enc.env` |
| `kibanaserver` | Dashboards 서버 | `kibana_server` | `dashboard` 의 `opensearch-server.enc.env` |
| `jaeger` | Jaeger | `jaeger-*` 인덱스 | `jaeger` 의 `opensearch-credentials.enc.env` |
| `fluentd` | Fluentd, curator | `fluentd-logs-*` 인덱스 | `fluentd` 의 `fluentd-opensearch.enc.env` |

`internal_users.enc.yaml` 에는 각 비밀번호의 bcrypt hash 를 둡니다.

```bash
# hash 만들기 (입력한 비밀번호의 bcrypt)
htpasswd -niBC 12 x | cut -d: -f2
```

> **주의**: dev 의 `admin` 비밀번호는 기본값입니다. 다른 환경에서는 설치 전에 바꿉니다.

Keycloak 사용자는 그룹으로 권한을 받습니다.

| 그룹 | 권한 |
|------|------|
| `admin` | 전체 |
| `editor`, `viewer` | 전체 인덱스 읽기 |

그룹이 없는 사용자는 읽을 수 없습니다. `cnap` realm 은 사용자 등록이 열려 있으므로 `users: "*"` 매핑을 추가하지 않습니다.

### 4.2 배포 모드

`overlays/dev/helm/helm-chart.yaml` 의 `valuesFile` 로 정합니다.

| 파일 | replicas | heap | 저장 |
|------|------|------|------|
| `values-single.yaml` | 1 (`singleNode`) | 768m | 5Gi |
| `values.yaml` | 3 (`antiAffinity: hard`) | 512m | 10Gi |

단일 노드는 `cluster.default_number_of_replicas: 0` 으로 cluster 가 `green` 이 되게 합니다. 3노드로 바꾸면 Jaeger values 의 `indices.*.replicas` 도 1 로 바꿉니다.

---

## 5. 배포

```bash
make opensearch              # 저장소 루트에서. 인증서 Ready 와 StatefulSet 까지 확인
# 또는
cd modules/data/opensearch/cluster && make preview && make apply
```

`opensearch-prometheus-exporter` 플러그인을 기동할 때 GitHub 에서 내려받으므로 Pod 에서 외부 접속이 필요합니다.

---

## 6. 설치 후 검증

```bash
PW=$(sops -d modules/data/opensearch/cluster/kustomize/overlays/dev/secrets/sops/opensearch-credential.enc.env | sed -n 's/^password=//p')
os() { kubectl exec -n data opensearch-cluster-master-0 -c opensearch -- curl -s -u "admin:$PW" "$@"; echo; }

os http://localhost:9200/_cluster/health            # status: green
os http://localhost:9200/_cat/plugins               # prometheus-exporter 3.10.1.0
os http://localhost:9200/_plugins/_security/api/rolesmapping   # jaeger_writer, fluentd_writer 포함
```

Prometheus 의 `opensearch-cluster-master-service-monitor` target 이 `UP` 이어야 합니다.

> **참고**: chart 의 ServiceMonitor 는 Service 와 headless Service 를 모두 골라 같은 Pod 을 두 번 수집합니다. `overlays/dev/kustomization.yaml` 의 patch 가 headless 쪽을 제외합니다.

---

## 7. 운영

### 7.1 계정·역할 변경

`internal_users.enc.yaml`, `roles.yaml`, `roles_mapping.yaml`, `security_config.yaml` 은 **security 인덱스가 없을 때 한 번만** 적용됩니다. 설치된 클러스터에는 파일을 고친 뒤 같은 내용을 REST API 로도 반영합니다.

```bash
os -X PUT -H 'Content-Type: application/json' \
  http://localhost:9200/_plugins/_security/api/roles/<역할> -d '<역할 정의 JSON>'
os -X PUT -H 'Content-Type: application/json' \
  http://localhost:9200/_plugins/_security/api/internalusers/<계정> -d '{"password":"<비밀번호>"}'
```

`reserved: true` 인 `admin`, `kibanaserver` 는 REST API 로 바꿀 수 없습니다. 데이터를 지워도 되는 환경에서는 PVC 를 삭제하고 다시 설치합니다.

---

## 8. Troubleshooting

### 8.1 cluster 가 `yellow`

**원인**: 단일 노드에 replica 가 1 인 인덱스

**해결**: 해당 인덱스의 `number_of_replicas` 를 0 으로 변경

### 8.2 `vm.max_map_count` 부족

**증상**: Pod 로그에 `max virtual memory areas vm.max_map_count [65530] is too low`

**해결**: `sysctlInit` 은 privileged 컨테이너라 [호스트 접근 차단 정책](../policy.md)에 거부됩니다. 각 노드에서 설정합니다.

```bash
echo 'vm.max_map_count=262144' | sudo tee /etc/sysctl.d/99-opensearch.conf
sudo sysctl --system
```

### 8.3 감사 로그 경고

**증상**: 기동 로그에 `Default endpoint could not be created, auditlog will not work properly`

**원인**: 감사 로그 저장소를 설정하지 않음. 검색·저장 동작에는 영향 없음

---

## 9. 업그레이드

1. `Makefile` 의 `--version` 을 바꾸고 `make pull`
2. `values*.yaml` 의 `image.tag` 와 exporter 플러그인 URL (OpenSearch 버전과 정확히 같아야 함)
3. Dashboards 를 같은 minor 버전으로 ([OpenSearch Dashboards](opensearch-dashboard.md))

2.x 에서 3.x 로 올릴 때는 `compatibility.override_main_response_version` 설정을 제거합니다(3.x 에 없는 설정). 기존 2.x 데이터를 옮기는 절차는 검증하지 않았습니다.

---

## 10. 제거

> **주의**: PVC 를 삭제하면 인덱스 데이터를 복구할 수 없습니다.

```bash
cd modules/data/opensearch/cluster
make delete
kubectl delete pvc -n data -l app.kubernetes.io/instance=opensearch
kubectl delete secret -n data opensearch-transport-cert-secret
```
