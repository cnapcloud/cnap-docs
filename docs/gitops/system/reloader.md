---
title: "Reloader"
sidebar_position: 3
---

Secret 과 ConfigMap 이 변경되면 이를 사용하는 워크로드를 자동으로 재시작하는 컨트롤러입니다.

- **버전**: v1.4.17
- **Helm Chart 버전**: 2.2.12
- **네임스페이스**: `system`
- **의존성**: 없음

---

- [1. 개요](#1-개요)
- [2. 사전 요구사항](#2-사전-요구사항)
- [3. 디렉터리 구조](#3-디렉터리-구조)
- [4. 배포](#4-배포)
- [5. 설치 후 검증](#5-설치-후-검증)

---

## 1. 개요

Reloader 는 annotation 이 있는 Deployment, StatefulSet, DaemonSet 을 감시하다가 참조 중인 Secret 이나 ConfigMap 이 바뀌면 롤링 재시작합니다. 인증서 갱신처럼 pod 재시작이 필요한 변경을 반영하는 용도이며, Reflector 와 함께 다른 모듈보다 먼저 설치합니다.

---

## 2. 사전 요구사항

- 없음

---

## 3. 디렉터리 구조

```
modules/system/reloader/
├── Makefile
└── kustomize/
    ├── base/
    │   ├── kustomization.yaml
    │   └── helm/
    │       └── reloader/               # make pull 로 다운로드하는 Helm Chart
    └── overlays/
        └── dev/
            ├── kustomization.yaml      # 네임스페이스: system
            └── helm/
                ├── helm-chart.yaml     # HelmChartInflationGenerator 설정
                └── values-dev.yaml     # 환경별 values 오버라이드
```

---

## 4. 배포

### 4.1 패키지 준비

```bash
cd modules/system/reloader
make pull
```

### 4.2 배포 설정

`kustomize/overlays/dev/helm/values-dev.yaml` — 전체 네임스페이스를 감시합니다.

```yaml
reloader:
  watchGlobally: true
  ignoreConfigMaps: false
  ignoreSecrets: false
```

### 4.3 배포 실행

```bash
make preview  # 적용 전 매니페스트 확인
make apply    # 클러스터에 적용
```

---

## 5. 설치 후 검증

### 5.1 자동 재시작 확인

ConfigMap 을 참조하는 테스트 Deployment 를 만들고 ConfigMap 을 변경합니다.

```bash
kubectl create configmap reloader-test -n default --from-literal=key=before
kubectl create deployment reloader-test -n default --image=busybox -- sleep 3600
kubectl set env deployment/reloader-test -n default --from=configmap/reloader-test
kubectl annotate deployment reloader-test -n default reloader.stakater.com/auto="true"
kubectl rollout status deployment/reloader-test -n default

kubectl patch configmap reloader-test -n default -p '{"data":{"key":"after"}}'
kubectl rollout status deployment/reloader-test -n default
kubectl exec -n default deploy/reloader-test -- printenv KEY
```

예상 결과:

```
after
```

테스트 리소스 정리:

```bash
kubectl delete deployment,configmap reloader-test -n default
```
