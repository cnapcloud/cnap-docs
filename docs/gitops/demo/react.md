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

- **Harbor**: `react-keycloak-demo` 이미지 빌드 및 푸시 완료 ([Harbor](../cicd/harbor.md))
- **Keycloak**: `cnap` Realm 생성 완료, 관리 콘솔 접근 가능 ([Keycloak](../identity/keycloak.md))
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

## 4. 사전 설정

### 4.1 Keycloak Client 생성

Keycloak 관리 콘솔에서 `cnap` Realm에 `react` Client를 생성합니다.

| 항목 | 값 |
|------|----|
| Client ID | `react` |
| Client type | OpenID Connect |
| Client authentication | Off |
| Standard flow | On |
| Valid redirect URIs | `https://react-keycloak.cnapcloud.com/*` |
| Web origins | `https://react-keycloak.cnapcloud.com` |

---

## 5. 배포

### 5.1 Namespace 생성

```bash
make namespace
```

### 5.2 배포 실행

**ArgoCD를 통한 배포 (권장)**

`argocd-apps/overlays/<환경>/kustomization.yaml` 의 `values` 에 stack `react` 를 더해 push 합니다 ([ArgoCD 설치](../install-argocd.md#41-stack-추가)).

이후 `overlays/dev/kustomization.yaml` 변경 내용을 Git에 push하면 ArgoCD가 자동으로 반영합니다.

**직접 배포**

```bash
make preview DEPLOY_ENV=dev
make apply DEPLOY_ENV=dev
```

---

## 6. 설치 후 검증

브라우저에서 https://react-keycloak.cnapcloud.com 에 접속해 다음을 확인합니다.

- Keycloak 로그인 버튼 표시
- 로그인 클릭 시 Keycloak 인증 페이지로 리다이렉트
- 로그인 완료 후 사용자 정보 및 JWT 토큰 표시

---

## 7. 운영

**이미지 업데이트** 새 이미지를 Harbor에 푸시한 뒤 태그를 변경하고 Git에 push합니다.

```yaml
images:
- name: harbor.cnapcloud.com/library/react-keycloak-demo
  newTag: <새 태그>
```

---

## 8. Troubleshooting

### 8.1 로그인 후 리다이렉트 실패

**증상**: Keycloak 로그인 후 `Invalid redirect_uri` 오류

**원인**: Keycloak `react` Client의 Valid redirect URIs 설정 누락

**해결**: Keycloak 관리 콘솔에서 `react` Client의 Valid redirect URIs에 `https://react-keycloak.cnapcloud.com/*` 추가

---

## 부록. 체크리스트

**사전 설정**
- [ ] Harbor에 `react-keycloak-demo` 이미지 푸시 완료
- [ ] Keycloak `react` Client 생성 완료 (Client authentication: Off, redirect URI 설정)
- [ ] ArgoCD `demo` AppProject 생성 완료
- [ ] DNS 등록 완료 (`react-keycloak.cnapcloud.com`)

**배포**
- [ ] `make namespace` 실행
- [ ] stack `react` 추가 또는 `make apply DEPLOY_ENV=dev` 실행

**검증**
- [ ] https://react-keycloak.cnapcloud.com 접속 및 Keycloak 로그인 동작 확인
