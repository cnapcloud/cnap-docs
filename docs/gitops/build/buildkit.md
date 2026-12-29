---
title: "BuildKit, binfmt"
sidebar_position: 1
---

CI 에서 컨테이너 이미지를 멀티 아키텍처로 빌드하는 서버와, 이를 위한 노드 설정입니다.

- **버전**: BuildKit v0.28.0 (rootless), binfmt qemu-v10.2.3-68
- **네임스페이스**: `build` (BuildKit), `node-agent` (binfmt)
- **내부 주소**: `tcp://buildkitd.build.svc:1234`

---

## 1. 개요

Jenkins 에이전트 pod 는 `build` 네임스페이스에서 실행되고, `buildctl` 로 BuildKit 에 빌드를 요청합니다. BuildKit 은 privileged 없이 UID 1000 으로 실행됩니다. binfmt DaemonSet 은 노드 커널에 QEMU 를 등록해 다른 아키텍처의 이미지를 빌드할 수 있게 합니다. dev 는 arm64 노드를 우선하므로 거기서는 amd64 이미지가 에뮬레이션입니다.

---

## 2. 사전 요구사항

- **노드**: dev 는 arm64 worker(`worker-4`, 메모리 여유)를 우선 (`nodeAffinity` preferred). 없으면 amd64 노드에서 실행
- **야간 (dev)**: `worker-4` 가 19:00 ~ 09:00 (KST) 에 내려가면 `buildkitd` 는 다른 노드로 옮겨 가며 빌드 캐시는 비워짐
- **네임스페이스, NetworkPolicy**: 저장소 루트의 `make cicd-bootstrap` 완료

---

## 3. 디렉터리 구조

```
modules/build/
├── buildkit/
│   ├── Makefile
│   └── kustomize/
│       ├── base/            # Deployment, Service
│       └── overlays/dev/    # arm64 nodeAffinity (preferred)
└── binfmt/
    ├── Makefile
    └── kustomize/
        ├── base/            # DaemonSet (initContainer 가 QEMU 등록)
        └── overlays/dev/
```

---

## 4. 배포

저장소 루트에서 두 모듈을 함께 배포합니다.

```bash
make build-tools DEPLOY_ENV=dev
```

---

## 5. 설치 후 검증

BuildKit 이 빌드할 수 있는 플랫폼을 확인합니다.

```bash
kubectl -n build exec deploy/buildkitd -- \
  buildctl --addr tcp://127.0.0.1:1234 debug workers
```

`PLATFORMS` 에 `linux/amd64` 와 `linux/arm64` 가 모두 있어야 합니다. `linux/arm64` 가 없으면 binfmt 가 등록되지 않은 상태입니다.

---

## 6. 운영

### 6.1 접근 제한

BuildKit 에는 인증이 없습니다. `bootstrap/network-policy/build.yaml` 이 label `jenkins/jenkins-jenkins-agent: "true"` 인 pod 만 1234 포트에 접속하도록 제한합니다. 다른 클라이언트를 추가하려면 이 정책에 허용을 추가합니다.

### 6.2 캐시

- BuildKit 의 로컬 캐시는 `emptyDir` 이라 pod 가 다시 만들어지면 사라짐
- 유지해야 하는 캐시는 앱 빌드에서 registry 캐시(`--export-cache`, `--import-cache`)를 사용. `rag-ent-api` 는 `buildcache` 태그에 저장

### 6.3 동시 실행 제한

`buildkitd` 는 `--oci-max-parallelism=2` 로 실행합니다. 제한이 없으면 multi-arch 빌드 두 개가 겹칠 때 메모리가 급증해 `OOMKilled` 되고, 빌드는 `error reading from server: EOF` 로 실패합니다.

### 6.4 에뮬레이션 빌드 시간

빌드 노드와 다른 아키텍처는 QEMU 에뮬레이션이라 느립니다. amd64 노드에서 실행할 때 arm64 는 패키지·의존성 설치 단계가 amd64 의 약 9~10배였습니다. dev 는 arm64 노드를 우선하므로 거기서는 amd64 쪽이 에뮬레이션입니다. 노드 아키텍처에 배포하지 않아도 되는 앱은 한 플랫폼만 빌드합니다.

---

## 7. Troubleshooting

### 7.1 arm64 단계에서 `exec format error`

**원인**: 노드에 QEMU 가 등록되어 있지 않음. 등록 정보는 커널 메모리에 있어 노드를 재부팅하면 binfmt pod 가 다시 등록해야 함

**해결**:

```bash
kubectl -n node-agent rollout restart ds/binfmt
```

### 7.2 arm64 빌드의 bytecode 컴파일 시간 초과

**증상**: `uv sync` 의 bytecode 컴파일 단계가 timeout 으로 실패

**원인**: 에뮬레이션에서 기본 제한 시간을 넘김

**해결**: 앱의 Dockerfile 에 `ENV UV_COMPILE_BYTECODE_TIMEOUT=600` 을 지정합니다.

### 7.3 이미지는 올라갔는데 캐시 저장이 실패

**증상**: push 뒤 `--export-cache` 단계에서 `504`, `502`, `404` 순으로 실패

**원인**: 큰 레이어 업로드가 Harbor Ingress 의 제한 시간을 넘김

**해결**: [Harbor](../cicd/harbor.md) 8.1 을 따릅니다.
