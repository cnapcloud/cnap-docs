---
title: "Host Access Policy"
sidebar_position: 1
---

`kube-system`, `node-agent` 밖에서 노드의 파일과 프로세스에 접근하는 pod 생성을 거부합니다.

- **리소스**: `ValidatingAdmissionPolicy` `deny-host-access`
- **적용 범위**: `kube-system`, `node-agent` 를 제외한 모든 네임스페이스
- **의존성**: 없음 (Kubernetes 1.30 이상)

---

## 1. 개요

pod 생성 권한만으로 노드의 파일(SSH 키, 인증서, 다른 pod 의 Secret)을 읽는 경로를 차단합니다. 클러스터 설치 직후, 다른 모듈보다 먼저 적용합니다. ArgoCD Application 으로 등록되어 있지 않으므로 직접 적용해야 합니다.

| 거부 항목 | 이유 |
|----------|------|
| `hostPath` 볼륨 | 노드 파일 시스템 접근 |
| privileged 컨테이너 (init, ephemeral 포함) | 노드 디스크 장치 마운트 가능 |
| `hostPID` | 노드 프로세스 접근 |

`hostNetwork` 는 MetalLB speaker 가 사용하므로 거부하지 않습니다.

예외 네임스페이스는 `kube-system` 과 `node-agent` (node-exporter, Fluentd) 입니다. `system` 은 MetalLB speaker 때문에 Pod Security 가 `privileged` 이지만 이 정책은 그대로 적용됩니다.

---

## 2. 디렉터리 구조

```
bootstrap/admission-policy/
├── Makefile
└── kustomize/
    ├── base/
    │   ├── kustomization.yaml
    │   └── deny-host-access.yaml   # 정책과 바인딩 (예외 네임스페이스 포함)
    └── overlays/
        └── dev/
            └── kustomization.yaml
```

---

## 3. 배포

### 3.1 배포 실행

```bash
cd bootstrap/admission-policy
make preview
make apply
```

---

## 4. 설치 후 검증

server dry-run 으로 확인하므로 pod 는 만들어지지 않습니다. 적용 직후에는 반영까지 몇 초가 걸립니다.

```bash
kubectl create --dry-run=server -n default -f - <<'EOF'
apiVersion: v1
kind: Pod
metadata:
  name: policy-check
spec:
  containers:
    - name: c
      image: busybox
  volumes:
    - name: h
      hostPath:
        path: /
EOF
```

예상 결과:

```
... ValidatingAdmissionPolicy 'deny-host-access' with binding 'deny-host-access' denied request: hostPath volume is not allowed outside exempt namespaces
```

**확인 사항**: 위 요청은 거부되고, `-n kube-system` 으로 바꾸면 `created (server dry run)` 출력

---

## 5. 운영

### 5.1 영향받는 모듈

| 모듈 | 네임스페이스 | 걸리는 설정 | 조치 |
|------|-------------|------------|------|
| [OpenSearch](../data/opensearch-cluster.md) | `data` | `sysctlInit` (privileged) | 비활성화 반영 완료 |
| [ECK Elasticsearch](../data/eck-ek.md) | `data` | sysctl initContainer (privileged) | `elasticsearch.yaml` 의 `initContainers` 삭제 |
| [Prometheus](../observability/prometheus.md) node-exporter | `node-agent` | `hostPath`, `hostPID` | 예외 반영 완료 |
| [Fluentd](../observability/fluentd.md) | `node-agent` | 로그 수집용 `hostPath` | 예외 반영 완료 |
| LibreChat code-sandbox | `ai` | `/sys/fs/cgroup` `hostPath` | 현재 배포 대상 아님. 추가하려면 예외 필요 |
| binfmt | `node-agent` | privileged | 예외 네임스페이스이므로 조치 불필요 |

### 5.2 예외 네임스페이스 추가

`bootstrap/admission-policy/kustomize/base/deny-host-access.yaml` 의 바인딩에 네임스페이스를 추가하고 `make apply` 를 실행합니다.

```yaml
# deny-host-access.yaml — ValidatingAdmissionPolicyBinding
        - key: kubernetes.io/metadata.name
          operator: NotIn
          values: ["kube-system", "node-agent", "<namespace>"]
```

**주의**: 예외는 네임스페이스 전체에 적용됩니다. 예외 네임스페이스에 pod 를 만들 수 있는 계정은 노드 파일을 읽을 수 있으므로, 해당 네임스페이스의 RBAC 과 ArgoCD AppProject `destinations` 를 함께 제한합니다.

### 5.3 막지 못하는 경우

- `kube-system` 에 pod 를 만들 수 있는 계정
- cluster-admin 권한 (정책 자체를 삭제 가능)
- `hostPath`, `local` 타입 PersistentVolume (검사 대상 아님)

---

## 6. Troubleshooting

### 6.1 워크로드는 생성되는데 pod 가 없음

**증상**: Deployment·StatefulSet·DaemonSet 은 만들어지나 pod 가 생기지 않음. ArgoCD 에서는 `Progressing` 또는 `Degraded`

**원인**: 정책이 pod 생성을 거부

```bash
kubectl get events -n <namespace> | grep deny-host-access
```

**해결**: 5.1 의 조치 적용

### 6.2 `kubectl debug node` 거부

**증상**: `kubectl debug node/<node>` 실행 시 `hostPath volume is not allowed` 오류

**원인**: 노드 디버그 pod 가 `hostPath` 를 사용

**해결**: `kube-system` 에서 실행합니다.

```bash
kubectl debug node/<node> -n kube-system -it --image=busybox
```
