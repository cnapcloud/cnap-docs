---
title: "Fluentd"
sidebar_position: 3
---

모든 노드의 컨테이너 로그를 OpenSearch 로 보내는 DaemonSet 입니다.

- **버전**: `v1.20.1-debian-opensearch-1.2`
- **Helm Chart 버전**: `fluent/fluentd 0.6.0`
- **네임스페이스**: `node-agent`
- **의존성**: [OpenSearch](../data/opensearch-cluster.md), Prometheus CRD

---

## 1. 개요

`/var/log/containers/*.log`(containerd CRI 형식)를 읽어 `fluentd-logs-YYYY-MM-DD` 인덱스에 저장합니다. control-plane 노드에도 배포합니다.

| 단계 | 처리 |
|------|------|
| `@CONCAT` | runtime 이 나눈 긴 줄 결합 |
| `@KUBERNETES` | Pod·네임스페이스 정보 추가. Fluentd 자신의 로그는 제외 |
| `@DISPATCH` | 입력 건수 메트릭 |
| `@OUTPUT` | 잘못된 byte 를 `?` 로, label 이름의 `.` `/` 를 `_` 로 바꿔 전송 |

`app.kubernetes.io/name` label 은 `app_kubernetes_io_name` 필드로 조회합니다.

---

## 2. 사전 요구사항

- **OpenSearch 계정**: `fluentd` ([OpenSearch](../data/opensearch-cluster.md) 4.1)
- **호스트 접근 정책**: `hostPath` 를 위해 `node-agent` 가 예외 ([접근 차단 정책](../reference/policy.md))

---

## 3. 디렉터리 구조

```
modules/observability/fluentd/
├── Makefile
└── kustomize/
    ├── base/helm/fluentd/        # make pull
    └── overlays/dev/
        ├── helm/                 # helm-chart.yaml, values.yaml (파이프라인, env)
        ├── resources/curator.yaml
        └── secrets/sops/fluentd-opensearch.enc.env
```

---

## 5. 배포

```bash
make fluentd    # 저장소 루트에서
```

---

## 6. 설치 후 검증

```bash
PW=$(sops -d modules/data/opensearch/cluster/kustomize/overlays/dev/secrets/sops/opensearch-credential.enc.env | sed -n 's/^password=//p')
kubectl exec -n data opensearch-cluster-master-0 -c opensearch -- curl -s -u "admin:$PW" \
  'http://localhost:9200/_cat/indices/fluentd-logs-*?v'
```

Prometheus 의 `node-agent/fluentd` target 이 노드 수만큼 `UP` 이어야 합니다. Grafana 의 `Observability` 폴더에 대시보드가 표시됩니다.

`fluentd_input_status_num_records_total` 의 `tag` 는 container 이름, `namespace` 는 로그를 만든 namespace 입니다.

> **참고**: 대시보드는 chart 에 포함된 파일이며 패널 4개는 비어 있습니다. queue buffer 크기 패널은 지표 이름이 다르고, timekey 패널 3개는 시간 단위 buffer 를 쓰지 않아 값이 없습니다.

---

## 7. 운영

### 7.1 보존 기간

`curator.yaml` 의 `RETENTION_DAYS`(기본 3). 바로 실행하려면 다음과 같이 합니다.

```bash
kubectl -n node-agent create job --from=cronjob/fluentd-log-cleaner log-cleaner-manual
kubectl -n node-agent logs -f job/log-cleaner-manual
kubectl -n node-agent delete job log-cleaner-manual
```

처음의 `Could not connect` 한 줄 뒤 `Done` 이 나오면 정상입니다(새 Pod 의 NetworkPolicy 적용 지연, curl 이 재시도).

### 7.2 로그 양

로그가 많은 앱(예: Langfuse 의 ClickHouse)이 저장량 대부분을 차지할 수 있습니다. 제외하려면 `@KUBERNETES` 에 `<match>` 를 추가합니다.

---

## 8. Troubleshooting

### 8.1 로그가 쌓이지 않음

Fluentd 로그의 `[warn]`, `[error]` 를 확인합니다. 인증 오류는 `fluentd-opensearch.enc.env` 와 `internal_users.enc.yaml` 의 `fluentd` hash 불일치입니다.

### 8.2 `dropping oldest chunk`

**원인**: OpenSearch 가 받지 못하는 동안 버퍼(`total_limit_size 512M`)가 가득 참

**해결**: OpenSearch 상태 확인

---

## 9. 업그레이드

`Makefile` 의 `--version` 을 바꾸고 `make pull`. 이미지 태그는 `values.yaml` 의 `image.tag` 입니다.

---

## 10. 제거

```bash
make -C modules/observability/fluentd delete
```

노드의 `/var/log/fluentd-containers.log.pos`, `/var/log/fluentd-buffers/` 는 남습니다.
