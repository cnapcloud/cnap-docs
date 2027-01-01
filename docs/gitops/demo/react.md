---
title: "React Keycloak Demo"
sidebar_position: 2
---

Keycloak OIDC 로그인을 확인하는 React 데모 애플리케이션입니다.

- **네임스페이스**: `demo`
- **접속 URL**: https://react-keycloak.cnapcloud.com
- **의존성**: [Harbor](../cicd/harbor.md), [Keycloak](../identity/keycloak.md), [cert-manager](../system/cert-manager.md), [reflector](../system/reflector.md), [ArgoCD](../cicd/argocd.md)

---

## 1. 개요

| 컴포넌트 | 이미지 | 접속 경로 | 역할 |
|----------|--------|-----------|------|
| `react-keycloak-demo` | `harbor.cnapcloud.com/library/react-keycloak-demo` | `/` | Keycloak OIDC 로그인 데모 프론트엔드 |

ArgoCD `demo` AppProject를 통해 GitOps로 배포합니다. 이미지 태그는 `overlays/dev/kustomization.yaml` 에서 관리합니다.

---

## 2. 사전 요구사항

- **Harbor**: `react-keycloak-demo` 이미지 빌드 및 푸시 완료 ([Harbor](../cicd/harbor.md)). Jenkins 의 `react-keycloak-demo` job 이 [소스 저장소](https://github.com/cnapcloud/react-keycloak-demo)의 `main` 을 빌드
- **httpbin**: 예제 앱이 호출하는 API. `demo` stack 에 포함되며, `make react` 로 하나만 배포할 때는 `make httpbin` 도 실행
- **cert-manager / reflector**: `public-tls` Secret이 `demo` 네임스페이스에 복제 완료
- **ArgoCD**: `demo` AppProject 생성 완료 (`make -C modules/cicd/argocd apps`)
- **DNS**: `react-keycloak.cnapcloud.com` 등록 완료

---

## 3. 디렉터리 구조

```
modules/demo/react/
├── Makefile                                  # namespace, preview, apply, delete 배포 자동화
└── kustomize/
    ├── base/
    │   ├── kustomization.yaml
    │   └── resources/react-keycloak/
    │       ├── deployment.yaml               # React 프론트엔드 Deployment
    │       ├── service.yaml
    │       └── ingress.yaml                  # react-keycloak.cnapcloud.com
    └── overlays/dev/
        └── kustomization.yaml                # 이미지 태그
```

---

## 4. 배포

### 4.1 Namespace 생성

```bash
make namespace
```

### 4.2 배포 실행

**ArgoCD를 통한 배포 (권장)**

`setup/envs/<환경>/config.yaml` 의 `stacks` 에 `demo` 를 더하고 `make install` 을 실행합니다 ([stack 추가](../install.md#81-stack-추가삭제)).

이후 `overlays/dev/kustomization.yaml` 변경 내용을 Git에 push하면 ArgoCD가 자동으로 반영합니다.

**직접 배포**

저장소 최상위 폴더에서 실행합니다.

```bash
make react DEPLOY_ENV=dev
```

---

## 5. 설치 후 검증

브라우저에서 https://react-keycloak.cnapcloud.com 에 접속해 다음을 확인합니다.

- Keycloak 로그인 버튼 표시
- 로그인 클릭 시 Keycloak 인증 페이지로 리다이렉트
- 로그인 완료 후 사용자 정보 및 JWT 토큰 표시

---

## 6. 운영

**이미지 업데이트** 소스 저장소의 `main` 에 push 하면 Jenkins 가 `g<SHA 7자리>` 태그로 빌드하고, Kargo 의 `react-dev` Stage 가 `overlays/dev` 의 태그를 커밋합니다 ([Kargo](../cicd/kargo.md)). 태그를 직접 고치지 않습니다.

```yaml
images:
- name: harbor.cnapcloud.com/library/react-keycloak-demo
  newTag: <새 태그>
```

---

## 부록. 체크리스트

**사전 설정**
- [ ] Harbor에 `react-keycloak-demo` 이미지 푸시 완료
- [ ] ArgoCD `demo` AppProject 생성 완료
- [ ] DNS 등록 완료 (`react-keycloak.cnapcloud.com`)

**배포**
- [ ] `make namespace` 실행
- [ ] stack `demo` 추가 또는 `make react` 실행

**검증**
- [ ] https://react-keycloak.cnapcloud.com 접속 및 Keycloak 로그인 동작 확인
