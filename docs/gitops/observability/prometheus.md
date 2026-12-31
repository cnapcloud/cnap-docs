---
title: "Prometheus Stack"
sidebar_position: 1
---

Kubernetes 클러스터와 플랫폼 모듈의 메트릭 수집, Grafana 대시보드, 알림 발송을 운영합니다.

- **버전**: Helm Chart `prometheus-community/kube-prometheus-stack` `94.3.0`, Grafana `cnapcloud/grafana:v13.1.1`
- **네임스페이스**: `observability`
- **접속 URL**: `https://grafana.cnapcloud.com`, `https://prometheus.cnapcloud.com`, `https://alertmanager.cnapcloud.com`
- **의존성**: [cert-manager](../system/cert-manager.md), [ingress-nginx](../system/ingress-nginx.md), [Mailpit](../demo/mailpit.md), [Keycloak](../identity/keycloak.md)

---

## 1. 개요

Prometheus Operator, Prometheus, Alertmanager, Grafana, Node Exporter, kube-state-metrics 로 구성됩니다. CRD 는 다른 모듈의 `ServiceMonitor` 가 먼저 필요로 하므로 본체와 따로 설치합니다.

리소스 이름은 `fullnameOverride: lma` 와 `cleanPrometheusOperatorObjectNames: true` 로 짧게 만듭니다.

| 리소스 | 이름 |
| --- | --- |
| Prometheus Pod, Service | `prometheus-lma-0`, `lma-prometheus` |
| Alertmanager Pod, Service | `alertmanager-lma-0`, `lma-alertmanager` |
| Operator, Grafana | `lma-operator`, `lma-grafana` |
| PVC | `data-prometheus-lma-0`, `lma-grafana` |

> **주의**: `cleanPrometheusOperatorObjectNames` 와 `volumeClaimTemplate` 이름은 PVC 이름을 결정합니다. 설치 후에 바꾸면 새 PVC 가 만들어지고 기존 메트릭이 이어지지 않습니다.

---

## 2. 사전 요구사항

- **Prometheus CRD**: `make -C modules/observability/prometheus crd` 실행 완료 ([`make core`](../install.md#52-수동) 의 `bootstrap` 단계)
- **TLS Secret**: `observability` 네임스페이스가 `public-tls` 복제 대상에 포함
- **Keycloak**: `cnap` realm 에 `grafana` client 존재 (`make -C modules/identity/keycloak import-realm` 으로 생성)
- **SMTP 서버**: Mailpit 설치 완료
- **호스트 접근 정책**: node-exporter 는 노드 접근이 필요해 예외 네임스페이스 `node-agent` 에 배치 (`prometheus-node-exporter.namespaceOverride`) ([접근 차단 정책](../reference/policy.md))
- **DNS 등록**:
  ```
  <INGRESS_LB_IP>  grafana.cnapcloud.com prometheus.cnapcloud.com alertmanager.cnapcloud.com
  ```

---

## 3. 디렉터리 구조

```
modules/observability/prometheus/
├── Makefile
└── kustomize/
    ├── base/
    │   ├── dashboards/                  # 여러 앱이 함께 쓰는 런타임 대시보드
    │   ├── helm/kube-prometheus-stack/  # make pull 로 다운로드
    │   ├── patches/                     # Grafana initContainer 패치
    │   ├── resources/                   # coredns ServiceMonitor, AlertmanagerConfig
    │   └── secrets/                     # sops-secrets.yaml, sops/alerta-auth.enc.env
    └── overlays/
        └── dev/
            ├── kustomization.yaml       # 대시보드 폴더, k3s 패치, Grafana env
            ├── helm/
            │   ├── helm-chart.yaml
            │   └── values.yaml
            ├── patches/k3s/             # control plane 메트릭 필터
            └── secrets/sops/
                ├── grafana.enc.env
                └── alertmanager-smtp.enc.env
```

---

## 4. 사전 설정

### 4.1. 시크릿

| 파일 | 키 | 용도 |
| --- | --- | --- |
| `overlays/dev/secrets/sops/grafana.enc.env` | `client-secret` | Keycloak `grafana` client secret |
| | `admin-user`, `admin-password` | Grafana 관리자 계정 (API 용) |
| | `clickhouse-password` | ClickHouse 데이터소스 |
| `overlays/dev/secrets/sops/alertmanager-smtp.enc.env` | `password` | Mailpit SMTP 패스워드 |

```bash
sops modules/observability/prometheus/kustomize/overlays/dev/secrets/sops/grafana.enc.env
```

다른 파일과 값을 맞춰야 하는 항목은 [계정·키 짝](../reference/secret-pairs.md)을 참고합니다.

### 4.2. 주요 설정

`overlays/dev/helm/values.yaml`:

```yaml
fullnameOverride: lma
cleanPrometheusOperatorObjectNames: true

commonLabels:
  prometheus: main            # 이 라벨이 있는 ServiceMonitor, PodMonitor, PrometheusRule 만 수집

prometheus:
  prometheusSpec:
    retention: 3d
    storageSpec:
      volumeClaimTemplate:
        metadata:
          name: data
        spec:
          resources:
            requests:
              storage: 4Gi
```

> **주의**: 기본 StorageClass 가 `nfs` 이면 Prometheus 데이터가 NFS 에 저장됩니다. Prometheus 는 NFS 를 지원하지 않으며 데이터가 손상될 수 있으므로, 운영 환경에서는 `storageClassName` 에 블록 스토리지를 지정합니다.

### 4.3. 대시보드

Grafana sidecar 는 모든 네임스페이스에서 `grafana_dashboard` 라벨이 있는 ConfigMap 을 읽습니다. 모듈 대시보드는 각 모듈의 `make apply` 에 포함되며, 폴더는 `grafana_folder` 어노테이션을 따릅니다. 기준은 `docs/standard/dashboard-standard.md`를 참고합니다.

### 4.4. 알림

`base/resources/alertmanagerconfig.yaml` 에 두 개의 수신처가 있습니다.

| 수신처 | 대상 | 발송 위치 |
| --- | --- | --- |
| `email-receiver` | `critical`, `warning` | `admin@cnapcloud.com`, Mailpit (`mailpit-smtp.demo.svc:25`) |
| `alerta-receiver` | 모든 severity | `alerta.observability.svc` (Alerta 는 이 저장소에 없으므로 발송 실패 로그 발생) |

### 4.5. k3s control plane 메트릭

`overlays/dev/kustomization.yaml` 의 k3s 패치 5개는 중복 수집되는 메트릭을 걸러냅니다. k3s 가 아닌 환경에서는 제거합니다.

`etcd`, `kube-controller-manager`, `kube-scheduler` 메트릭은 `kube-system` 의 `*-metrics-proxy` Pod 를 통해 수집합니다. 이 proxy 는 저장소에 포함되지 않은 클러스터 구성이며, 없으면 해당 대상이 수집되지 않습니다.

---

## 5. 배포

```bash
make -C modules/observability/prometheus namespace apply
```

CRD 를 설치하지 않았다면 `make -C modules/observability/prometheus namespace crd apply` 로 실행합니다.

---

## 6. 설치 후 검증

### 6.1. 수집 대상

`https://prometheus.cnapcloud.com/targets` 에서 대상이 `UP` 인지 확인합니다. 모든 대상이 `UP` 이어야 합니다.

### 6.2. Grafana

1. `https://grafana.cnapcloud.com/login` 접속 → Keycloak 로그인
2. **Dashboards** 에서 `Database`, `Security`, `Kubernetes *`, `Observability`, `Runtime` 폴더 확인

`cnap` realm 의 `admin` 그룹은 Grafana `Admin`, 그 외 사용자는 `Viewer` 권한입니다.

### 6.3. 알림 메일

테스트 알림을 만들고 1분 안에 `https://mailpit.cnapcloud.com` 에 `[FIRING:1] guidetest` 메일이 오는지 확인합니다.

```bash
kubectl -n observability exec alertmanager-lma-0 -c alertmanager -- \
  amtool alert add guidetest severity=warning --alertmanager.url=http://localhost:9093
```

---

## 7. 운영

> **주의**: Grafana 는 익명 접속(`auth.anonymous`, `Viewer`)이 켜져 있어 로그인 없이 대시보드를 볼 수 있습니다. Prometheus 와 Alertmanager Ingress 에는 인증이 없습니다. 외부에 노출하는 환경에서는 익명 접속을 끄고 Ingress 인증을 추가합니다.

리소스를 추가로 수집하려면 `ServiceMonitor`, `PodMonitor`, `PrometheusRule` 에 `prometheus: main` 라벨을 지정합니다.

---

## 8. Troubleshooting

### 8.1. 모듈 대시보드가 보이지 않음

**증상**: `Database`, `Security` 등 모듈 폴더가 없음

**원인**: 해당 모듈의 대시보드 ConfigMap 이 적용되지 않음

**해결**: 해당 모듈에서 `make apply` 실행

### 8.2. Grafana 로그인 실패

**증상**: Keycloak 로그인 후 Grafana 로 돌아오지 못함

**원인**: `grafana.enc.env` 의 `client-secret` 과 `grafana` client secret 불일치, 또는 realm import 미실행

**해결**: 두 값을 맞춘 뒤 `make -C modules/observability/prometheus apply` 실행

---

## 9. 제거

```bash
make -C modules/observability/prometheus delete
```

> **주의**: PVC `data-prometheus-lma-0` 은 `make delete` 후에도 남습니다. 메트릭을 버릴 때만 삭제합니다. CRD 는 다른 모듈의 `ServiceMonitor` 가 사용하므로 삭제하지 않습니다.
