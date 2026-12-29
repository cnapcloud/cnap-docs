---
title: "Qdrant"
sidebar_position: 9
---

RAG 파이프라인이 문서 벡터를 저장하고 검색하는 벡터 데이터베이스입니다.

- **버전**: `v1.18.2`
- **Helm Chart 버전**: `1.18.2` (qdrant/qdrant)
- **네임스페이스**: `data`
- **접속 URL**: `https://qdrant.cnapcloud.com/dashboard`
- **의존성**: [OAuth2 Proxy](../edge/oauth2-proxy.md)

---

## 1. 개요

Qdrant 3개 노드를 클러스터 모드로 구성합니다. `rag-api` 와 `dagster` 가 클러스터 내부 주소 `qdrant.data.svc.cluster.local:6333` 로 접속합니다. 외부 접속은 OAuth2 Proxy 로그인을 거치며, `admin` 그룹이 아니면 조회(`GET`, `HEAD`, `OPTIONS`)만 가능합니다.

---

## 2. 사전 요구사항

- [핵심 기반](../install-manual.md#31-핵심-기반) 설치 완료
- **StorageClass**: `local-path`. Qdrant 는 NFS 를 지원하지 않음
- **DNS**: `qdrant.cnapcloud.com` 등록

---

## 3. 디렉터리 구조

```
modules/data/qdrant/
├── Makefile                          # pull / preview / apply / delete
└── kustomize/
    ├── base/
    │   └── helm/qdrant/              # make pull 로 받는 Helm Chart
    └── overlays/dev/
        ├── kustomization.yaml        # namespace, Ingress patch
        ├── helm/
        │   ├── helm-chart.yaml       # HelmChartInflationGenerator 설정
        │   └── values-dev.yaml       # replica, 스토리지, 리소스
        └── patches/oauth2-proxy.yaml # Ingress 인증과 그룹별 권한
```

---

## 4. 배포

```bash
make preview
make apply
```

`make ai` 는 `ai-stores` 단계에서 MongoDB 와 함께 설치합니다.

---

## 5. 설치 후 검증

### 5.1 클러스터 구성 확인

```bash
kubectl -n data port-forward svc/qdrant 6333:6333 >/dev/null &
PF=$!; sleep 2
curl -s http://127.0.0.1:6333/cluster | jq '.result | {status, peers: (.peers | length)}'
kill $PF
```

예상 결과:

```json
{ "status": "enabled", "peers": 3 }
```

### 5.2 접속 권한 확인

브라우저에서 `https://qdrant.cnapcloud.com/dashboard` 에 로그인합니다. `admin` 그룹이 아닌 계정은 컬렉션 생성이나 삭제가 `403` 이어야 합니다.

---

## 6. 운영

### 6.1 백업과 복구

벡터는 `local-path` 볼륨에 있어 노드가 없어지면 함께 사라집니다. 원본 문서는 MinIO 의 `rag-api` 버킷에 있으므로, 컬렉션을 잃으면 `rag-admin` 에서 지식베이스를 다시 색인해 복구합니다. 색인 시간을 줄여야 하면 [Snapshot API](https://qdrant.tech/documentation/concepts/snapshots/)로 백업합니다.

---

## 7. Troubleshooting

### 7.1 Grafana 에 Qdrant 지표가 없음

**증상**: Prometheus 수집 대상에 `qdrant` 없음

**원인**: `ServiceMonitor` 라벨이 Prometheus 선택 조건 `prometheus: main` 과 다름

---

## 8. 제거

**주의**: `make delete` 는 PVC 를 남깁니다. 데이터를 지우려면 PVC 를 따로 삭제합니다.

```bash
kubectl -n data delete pvc -l app.kubernetes.io/name=qdrant
```
