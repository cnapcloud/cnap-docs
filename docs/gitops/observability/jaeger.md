---
title: "Jaeger"
sidebar_position: 2
---

분산 추적 플랫폼입니다. 앱이 보낸 trace 를 OpenSearch 에 저장하고 UI 로 조회합니다.

- **버전**: `2.23.0`
- **Helm Chart 버전**: `jaegertracing/jaeger 4.21.0`
- **네임스페이스**: `observability`
- **접속 URL**: `https://jaeger.cnapcloud.com` (Keycloak 인증)
- **의존성**: [OpenSearch](../data/opensearch-cluster.md), [OAuth2 Proxy](../edge/oauth2-proxy.md), Prometheus CRD

---

## 1. 개요

Jaeger v2 는 OpenTelemetry Collector 기반의 단일 Deployment 입니다. 함께 배포하는 CronJob 은 다음과 같습니다.

| CronJob | 일정 (UTC) | 하는 일 |
|------|------|------|
| `jaeger-spark` | `0 5 * * *` | 서비스 의존 관계 집계 (Dependencies 화면) |
| `jaeger-es-index-cleaner` | `0 5 * * *` | 3일이 지난 인덱스 삭제 |

---

## 2. 사전 요구사항

- **OpenSearch 계정**: `jaeger` ([OpenSearch](../data/opensearch-cluster.md) 4.1)
- **DNS**: `jaeger.cnapcloud.com`. 클러스터 밖에서 trace 를 보낼 때만 `otlp.cnapcloud.com`(HTTP), `otel.cnapcloud.com`(gRPC)
- **TLS**: `observability` 의 `public-tls`
- **NetworkPolicy**: `bootstrap/network-policy/observability.yaml` 이 모든 네임스페이스의 4317, 4318 을 허용

---

## 3. 디렉터리 구조

```
modules/observability/jaeger/
├── Makefile
└── kustomize/
    ├── base/
    │   ├── dashboards/jaeger-overview.json # Grafana 대시보드
    │   └── helm/jaeger/                   # make pull
    └── overlays/dev/
        ├── helm/                          # helm-chart.yaml, values.yaml
        ├── resources/
        │   ├── jaeger-ingress-query.yaml  # UI (OAuth2 Proxy 인증)
        │   ├── jaeger-ingress-otlp.yaml   # OTLP HTTP
        │   ├── jaeger-ingress-grpc.yaml   # OTLP gRPC
        │   └── servicemonitor.yaml        # Jaeger 자체(8888)·서비스별(8889) 메트릭
        └── secrets/sops/opensearch-credentials.enc.env
```

---

## 4. 사전 설정

`values.yaml` 의 항목입니다.

| 항목 | 값 | 설명 |
|------|------|------|
| `userconfig.extensions.jaeger_storage` | `opensearch` | 저장소. `indices.*.replicas` 는 단일 노드라 0 |
| `storage.type` | `opensearch` | spark job 의 접속 설정 |
| `storage.elasticsearch.url` | OpenSearch 주소 | index cleaner 가 읽는 값 |
| `spark.image.tag` | `v0.7.2-opensearch` | OpenSearch 2.x, 3.x 용 |
| `spark.extraEnv.JAVA_OPTS` | `-Xmx768m` | 지정하지 않으면 기동 실패 |

> **주의**: `otlp`, `otel` Ingress 에는 인증이 없습니다. 신뢰하는 망에서만 DNS 를 등록합니다.

---

## 5. 배포

```bash
make jaeger    # 저장소 루트에서
```

---

## 6. 설치 후 검증

OTLP 로 두 서비스의 호출 하나를 보내고 조회합니다.

```bash
NOW=$(date +%s); TID=$(openssl rand -hex 16); A=$(openssl rand -hex 8); B=$(openssl rand -hex 8)
span() { printf '{"resource":{"attributes":[{"key":"service.name","value":{"stringValue":"%s"}}]},"scopeSpans":[{"spans":[{"traceId":"%s","spanId":"%s",%s"name":"%s","kind":%s,"startTimeUnixNano":"%s000000000","endTimeUnixNano":"%s500000000"}]}]}' "$1" "$TID" "$2" "$3" "$4" "$5" "$NOW" "$NOW"; }
BODY="{\"resourceSpans\":[$(span test-frontend $A '' checkout 3),$(span test-backend $B "\"parentSpanId\":\"$A\"," charge 2)]}"

kubectl exec -n data opensearch-cluster-master-0 -c opensearch -- \
  curl -s -H 'Content-Type: application/json' http://jaeger.observability.svc:4318/v1/traces -d "$BODY"
```

`{"partialSuccess":{}}` 가 나오면 `https://jaeger.cnapcloud.com` 의 Search 에서 `test-backend` 를 조회합니다. API 로는 `/api/v3/services` 를 씁니다.

Dependencies 는 spark job 을 바로 실행해 확인합니다.

```bash
kubectl -n observability create job --from=cronjob/jaeger-spark jaeger-spark-manual
kubectl -n observability wait --for=condition=complete job/jaeger-spark-manual --timeout=300s
kubectl -n observability delete job jaeger-spark-manual
```

수집·저장·API 지표는 Grafana 의 `Observability` 폴더, `Jaeger Overview` 대시보드에서 확인합니다.

> **참고**: `jaeger_storage_latency` 계열은 초 단위 값에 0~10000 구간을 사용해 분위수가 맞지 않으므로 대시보드는 평균을 표시합니다.

### 서비스별 지표 (Monitor 탭)

`span_metrics` connector 가 수신한 span 을 서비스·작업별 요청 수, 오류, 지연 지표(`traces_span_metrics_*`)로 바꿔 8889 로 노출합니다. UI 의 **Monitor** 탭은 이 지표를 Prometheus(`lma-prometheus`)에서 조회합니다. 앱이 `server` kind span 을 보내면 `https://jaeger.cnapcloud.com/monitor` 에서 서비스를 선택해 확인합니다.

- 설정을 켠 뒤에 수신한 span 만 집계
- 앱에서 sampling 하면 요청 수도 그만큼 적게 집계
- 작업 이름에 ID 가 섞이면 series 증가. `aggregation_cardinality_limit: 2000` 으로 제한
- 지연 histogram 구간이 넓어(예: 400~800ms) p95 는 근사값

#### 시험 앱 HotROD

자동 확인과 화면 확인 절차는 시험 방법(`modules/demo/hotrod/test/README.md`)을 따릅니다.

Jaeger 의 예제 앱을 `demo` 네임스페이스에 배포합니다. 배차 요청 하나가 여러 서비스를 거치며, 보조 container 가 5초마다 요청을 보내므로 화면을 누르지 않아도 트레이스가 쌓입니다.

```bash
make hotrod   # ArgoCD 로 설치할 때는 stack demo 를 추가 (HotROD, React. ArgoCD 설치 4.1)
```

- Search·Monitor 탭에서 `frontend`, `customer`, `driver`, `route` 서비스 확인
- HotROD 화면: `kubectl -n demo port-forward svc/hotrod 8080:8080` 후 `http://localhost:8080` 접속 (Ingress 없음)
- 시험이 끝나면 `kubectl -n cicd delete application hotrod` 와 `make -C modules/demo/hotrod delete`

#### 앱 없이 Monitor 탭 시험

서비스를 배포하지 않고, 앱이 보냈을 span 을 지어내 Jaeger 에 직접 보냅니다. `spm-check` 는 실행 중인 서비스가 아니라 span 에 적은 이름이며, Jaeger 는 받은 span 만 집계합니다. 아래 명령은 약 3분 동안 두 작업의 요청을 360건 보냅니다.

span 의 종류(`kind`)는 Jaeger 설정이 아니라 보내는 쪽이 정합니다. 아래의 `"kind":2` 는 `server` 입니다. `kind` 를 빼면 트레이스는 저장되지만 지표에 `SPAN_KIND_UNSPECIFIED` 로 집계되어 Monitor 탭의 `Server` 조회에 나오지 않습니다.

```bash
span() {  # $1 작업 이름, $2 걸린 시간(ms), $3 상태(1 성공, 2 실패)
  printf '{"traceId":"%s","spanId":"%s","name":"%s","kind":2,"startTimeUnixNano":"%s000000","endTimeUnixNano":"%s000000","status":{"code":%s}}' \
    "$(openssl rand -hex 16)" "$(openssl rand -hex 8)" "$1" "$((END - $2))" "$END" "$3"
}

for i in $(seq 36); do
  END=$(($(date +%s) * 1000)); SPANS=""
  for j in 1 2 3 4 5; do
    MS=$((60 + RANDOM % 120)); CODE=1; [ $((RANDOM % 100)) -lt 5 ] && CODE=2    # 60~180ms, 실패 약 5%
    SPANS="$SPANS$(span 'GET /users' $MS $CODE),"
    MS=$((200 + RANDOM % 400)); CODE=1; [ $((RANDOM % 100)) -lt 20 ] && CODE=2  # 200~600ms, 실패 약 20%
    SPANS="$SPANS$(span 'POST /orders' $MS $CODE),"
  done
  kubectl exec -n data opensearch-cluster-master-0 -c opensearch -- \
    curl -s -o /dev/null -H 'Content-Type: application/json' http://jaeger.observability.svc:4318/v1/traces \
    -d "{\"resourceSpans\":[{\"resource\":{\"attributes\":[{\"key\":\"service.name\",\"value\":{\"stringValue\":\"spm-check\"}}]},\"scopeSpans\":[{\"spans\":[${SPANS%,}]}]}]}"
  sleep 5
done
```

`https://jaeger.cnapcloud.com/monitor` 에서 `spm-check` 를 선택해 두 작업의 지연, 오류율, 요청 수를 확인합니다.

- 요청 수는 일정 시간 구간의 평균이므로, 3분만 보내면 실제 전송량보다 낮게 표시
- 보낸 span 은 보존 기간(3일) 동안 Search 에 남음
- 확인되는 범위는 Jaeger 수신부터 화면 표시까지. 실제 앱의 전송 여부는 앱 연결 후 별도 확인

---

## 7. 운영

### 7.1 앱의 전송 주소

| 프로토콜 | 주소 |
|------|------|
| OTLP HTTP | `http://jaeger.observability.svc:4318` |
| OTLP gRPC | `jaeger.observability.svc:4317` |

#### Spring Boot 앱

OpenTelemetry Java agent 는 코드 수정 없이 span 을 만들고 `kind` 를 자동으로 붙입니다. agent `jar` 는 이미지에 넣거나 initContainer 로 복사합니다.

```yaml
env:
- name: JAVA_TOOL_OPTIONS
  value: "-javaagent:/otel/opentelemetry-javaagent.jar"
- name: OTEL_SERVICE_NAME
  value: "<서비스명>"
- name: OTEL_EXPORTER_OTLP_ENDPOINT
  value: "http://jaeger.observability.svc:4318"
# Jaeger 는 트레이스만 받는다
- name: OTEL_METRICS_EXPORTER
  value: "none"
- name: OTEL_LOGS_EXPORTER
  value: "none"
```

| 상황 | `kind` |
|------|------|
| API 요청 수신 (`@RestController`) | `SERVER` |
| 다른 API 호출 (`RestClient`, `WebClient`, Feign), DB·Redis 조회 | `CLIENT` |
| 메시지 발행 | `PRODUCER` |
| 메시지 소비 (`@KafkaListener`, `@RabbitListener`) | `CONSUMER` |
| 내부 메서드 (`@WithSpan`), `@Scheduled` | `INTERNAL` |

- Monitor 탭의 기본 조회는 `Server`. 메시지만 소비하는 앱은 `Consumer` 선택
- Micrometer Tracing 을 쓰는 경우 DB 조회 등 일부 항목은 추가 라이브러리 필요

### 7.2 보존 기간

`values.yaml` 의 `esIndexCleaner.numberOfDays` 를 바꿉니다.

---

## 8. Troubleshooting

### 8.1 설치 직후 한 번 재시작

**증상**: 첫 로그에 `connect: connection refused` (OpenSearch 는 실행 중)

**원인**: 새 Pod 은 NetworkPolicy 허용이 적용되기까지 몇 초간 연결이 거부됨. 재시작 후 정상

### 8.2 spark job 이 `INVALID_DRIVER_MEMORY`

**원인**: JVM 힙이 컨테이너 limit 의 1/4

**해결**: `spark.extraEnv` 의 `JAVA_OPTS` 확인

### 8.3 spark job 이 `security_exception`

**원인**: `jaeger_writer` 역할에 권한이 없음. 로그의 action 이름을 `roles.yaml` 에 추가하고 [OpenSearch](../data/opensearch-cluster.md) 7.1 로 반영

---

## 9. 업그레이드

`Makefile` 의 `--version` 을 바꾸고 `make pull`, `make apply`. spark 이미지 태그는 차트와 별개로 확인합니다.

---

## 10. 제거

```bash
make -C modules/observability/jaeger delete
```

trace 인덱스(`jaeger-*`)는 OpenSearch 에 남습니다.
