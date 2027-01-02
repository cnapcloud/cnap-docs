---
title: "Bootstrap"
sidebar_position: 5
---

전체 영역의 네임스페이스, Pod Security 라벨, 네임스페이스 간 기본 NetworkPolicy를 만듭니다. 클러스터 설치 시 다른 모듈보다 먼저 적용합니다.

- **리소스**: `Namespace`, `NetworkPolicy`
- **적용 범위**: 전체 네임스페이스
- **의존성**: 없음

---

## 1. 개요

`bootstrap/namespaces`는 모듈을 배포하기 전에 전체 영역의 `Namespace`와 Pod Security 라벨을 만듭니다. `bootstrap/network-policy`는 네임스페이스마다 들어오는 연결을 기본적으로 모두 막고(`default-deny-ingress`), 같은 네임스페이스·`ingress-nginx`·Prometheus 스크레이핑처럼 필요한 통신만 허용합니다. 나가는 연결은 제한하지 않습니다.

`namespaces`는 ArgoCD Application으로 등록되어 있지 않으므로 최초 설치 시 직접 적용합니다 — ArgoCD 자신도 `cicd` 네임스페이스가 있어야 설치할 수 있기 때문입니다. `netpol`은 ArgoCD Application(`project: netpol`)으로도 등록되어 있어, 설치가 끝난 뒤에는 ArgoCD가 계속 동기화합니다.

> **참고**: `bootstrap/admission-policy`(hostPath·privileged·hostPID 차단)는 [Host Access Policy](policy.md)를 봅니다.

---

## 2. 디렉터리 구조

```
bootstrap/
├── namespaces/
│   ├── kustomization.yaml
│   └── namespaces.yaml        # 전체 영역의 Namespace, Pod Security 라벨
└── network-policy/
    ├── kustomization.yaml     # 영역별 파일을 모두 모음
    ├── system.yaml            # 영역별 NetworkPolicy. 모듈을 추가하면 허용 규칙을 더함
    ├── data.yaml
    ├── mq.yaml
    ├── identity.yaml
    ├── edge.yaml
    ├── observability.yaml
    ├── demo.yaml
    ├── ai.yaml
    ├── cicd.yaml
    └── build.yaml
```

---

## 3. 배포

### 3.1 최초 설치

`make core`(수동 설치) 또는 `make install`(ArgoCD)이 아래 두 명령을 포함해서 실행하므로 따로 실행할 필요가 없습니다 ([설치](../install.md#5-설치) 참고).

```bash
make bootstrap   # Namespace, Pod Security 라벨, admission-policy
make netpol      # NetworkPolicy
```

### 3.2 일부만 다시 적용

네임스페이스나 NetworkPolicy만 다시 적용해야 할 때(5.1의 새 영역 추가, 6장의 문제 해결) 위 두 명령을 그대로 씁니다. 둘 다 멱등이라 다시 실행해도 안전합니다.

### 3.3 ArgoCD 설치 후 반영

`netpol`은 ArgoCD Application(`project: netpol`)으로 등록돼 있어 Git에 커밋·푸시하면 자동 반영됩니다. `namespaces`·admission-policy는 Application이 아니므로, 새 네임스페이스가 필요하면 직접 `make bootstrap`을 실행합니다.

```yaml
# apps/base/project.yaml — netpol AppProject. NetworkPolicy 외 리소스는 생성할 수 없음
namespaceResourceWhitelist:
- group: networking.k8s.io
  kind: NetworkPolicy
```

---

## 4. 설치 후 검증

```bash
kubectl get ns --show-labels | grep pod-security
kubectl get networkpolicy -A
```

영역 네임스페이스마다 `default-deny-ingress`와 `allow-same-namespace`가 있어야 합니다.

```bash
kubectl get networkpolicy -n cicd default-deny-ingress allow-same-namespace
```

---

## 5. 운영

### 5.1 새 영역(모듈) 추가 시

1. `bootstrap/namespaces/namespaces.yaml`에 `Namespace`와 Pod Security 라벨 추가
2. `bootstrap/network-policy/<영역>.yaml` 새로 작성 (최소 `default-deny-ingress`, `allow-same-namespace` 포함)
3. `bootstrap/network-policy/kustomization.yaml`의 `resources`에 추가
4. 외부 접근이 필요하면 `system` 네임스페이스의 `ingress-nginx` pod에서 오는 트래픽 허용 규칙 추가 (`cicd.yaml`의 `namespaceSelector: system` + `podSelector: app.kubernetes.io/name: ingress-nginx` 패턴 참고)
5. Prometheus 스크레이핑이 필요하면 `observability` 네임스페이스에서 오는 트래픽을 메트릭 포트로 허용

### 5.2 기존 모듈에 통신 규칙 추가

해당 영역의 `bootstrap/network-policy/<영역>.yaml`에 `NetworkPolicy`를 추가하거나, 기존 규칙의 `ingress.from`에 항목을 더합니다. `netpol` Application이 있으면 커밋·푸시로 반영되고, 없으면 `make netpol`을 실행합니다.

---

## 6. Troubleshooting

### 6.1 배포는 됐는데 연결이 안 됨

**증상**: pod는 Running인데 다른 네임스페이스에서 접속이 안 됨

**원인**: `default-deny-ingress`가 기본이라, 허용 규칙이 없으면 들어오는 연결이 전부 막힘

```bash
kubectl get networkpolicy -n <네임스페이스>
```

**해결**: 5.2의 절차로 허용 규칙 추가

### 6.2 새 네임스페이스에서 pod 생성이 막힘

**증상**: 네임스페이스는 있는데 pod 생성 시 Pod Security 정책 위반

**원인**: `namespaces.yaml`의 라벨이 모듈이 요구하는 수준보다 낮음 (예: privileged 컨테이너인데 `baseline`)

**해결**: 꼭 필요한 경우만 `pod-security.kubernetes.io/enforce: privileged`로 올리고, [Host Access Policy](policy.md)의 예외 네임스페이스 목록도 같이 검토
