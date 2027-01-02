---
title: "Config and Secrets"
sidebar_position: 1
---

설치에 쓰는 설정 항목과 시크릿, 그리고 시크릿을 바꾸는 방법입니다.

- **설정**: `setup/envs/<환경>/config.yaml`
- **시크릿**: `setup/envs/<환경>/secrets.enc.yaml`
- **적용**: `make setup` ([설치](../install.md#4-설정))

---

## 1. config.yaml

`setup/envs/dev/config.yaml`의 항목입니다.

| 항목 | 내용 |
|------|------|
| `domain` | 기본 도메인 |
| `repo.url` | fork 한 저장소 주소 |
| `email` | 인증서 알림 이메일 |
| `metallb`, `ingress` | `true`인 것만 설치하고 ArgoCD가 관리. 클러스터에 이미 있으면 `false` |
| `lb.range`, `lb.ingress-ip` | MetalLB IP 범위와 Ingress IP |
| `llm.host-ip` | `ai`의 추론(vLLM) 서버 IP |
| `stacks` | 설치할 stack. `core`는 필수 |

---

## 2. stack

| stack | 모듈 | 조건 |
|------|------|------|
| `core` | MetalLB, cert-manager, CNPG, Redis, MinIO, Keycloak, Kong, Prometheus 등 | 필수 |
| `cicd` | ArgoCD, Harbor, Jenkins, Kargo, GitOps Dashboard, BuildKit | - |
| `ai` | Qdrant, MongoDB, Langfuse, LiteLLM, RAG API, LibreChat, Dagster | 추론 서버 |
| `telemetry` | OpenSearch, Jaeger, Fluentd | 메모리 2.2Gi와 노드당 128Mi 추가 |
| `mq` | RabbitMQ, Kafka, Kafka UI | 메모리 3.5Gi 추가. 첫 설치 뒤에 [추가](../install.md#81-stack-추가삭제) |
| `demo` | httpbin, HotROD, React 예제 앱 | React는 [Harbor 이미지](../demo/react.md#2-사전-요구사항) 필요 |

**주의**: `ingress: false`면 기존 Ingress controller가 IngressClass `nginx`이고, `system` 네임스페이스에 `app.kubernetes.io/name: ingress-nginx` 라벨로 있어야 합니다. NetworkPolicy가 그 Pod에서 오는 요청만 허용합니다.

---

## 3. secrets.yaml

`secrets.yaml`과 `secrets.enc.yaml`의 항목입니다.

| 항목 | 구분 | 사용하는 곳 |
|------|------|------|
| `github.username`, `github.token` | 필수 | 저장소 읽기·쓰기 |
| `cloudflare.token` | 필수 | 인증서 발급 |
| `gemini.api-key` | 선택 | LiteLLM의 Gemini 모델 |
| `tavily.api-key` | 선택 | LibreChat의 웹 검색 |
| `recaptcha.secret-key` | 선택 | Keycloak reCAPTCHA |
| `inicis.api-key`, `inicis.seed-key`, `inicis.seed-iv` | 선택 | Keycloak 간편인증(KG 이니시스). dev 는 목업에 연결됨 |
| `sms.api-key` | 선택 | Keycloak SMS 인증 |
| `user-storage.auth-password` | 선택 | Keycloak USP-REST 사용자 저장소 |

- 선택값은 비워 두면 해당 기능만 동작하지 않음
- `secrets.yaml`이 없으면 `make setup`은 `secrets.enc.yaml`의 값을 씀. 둘 다 없으면 에러
- GPG 키는 있으면 다시 쓰고 없으면 새로 만듦. 백업한 키를 쓰려면 실행 전에 키 파일 2개를 `modules/cicd/argocd/kustomize/base/secrets/.gpg/`에 복사
- 필수값이 비어 있으면 `make setup`이 아무것도 바꾸지 않고 에러로 끝남
- 그 밖의 비밀번호는 `make setup`이 실행할 때마다 새로 만듦
- `secrets.yaml`은 암호화해 반영한 뒤 삭제

---

## 4. 시크릿 수정

- 기존의 백업한 GPG 키를 `sops`가 재사용하기 위해서는 키 파일을 복사하고 `gpg --import modules/cicd/argocd/kustomize/base/secrets/.gpg/*-key.asc`

### 4.1 설치 전

- `sops setup/envs/dev/secrets.enc.yaml`로 고친 뒤 `make setup`. 비밀번호와 인증서는 새로 만들어짐
- 모듈의 시크릿 파일에 직접 고친 값은 `make setup`이 덮어씀

### 4.2 설치 후

- 아래 모듈 파일을 `sops`로 고치고 commit, push. DB 비밀번호는 바꾸지 않음
- 고친 값은 `secrets.enc.yaml`에도 적음. 다음 `make setup`이 이 파일의 값을 씀

| 항목 | 파일 |
|------|------|
| `github.username`, `github.token` | `modules/cicd/argocd/kustomize/base/secrets/sops/github-credentials.enc.env`<br />`modules/cicd/kargo/kustomize/overlays/dev/secrets/sops/ghcr-pull.enc.env`<br />`modules/ai/rag-api/kustomize/overlays/dev/secrets/sops/ghcr-pull-token.enc.json` |
| `cloudflare.token` | `modules/system/cert-manager/kustomize/base/secrets/sops/cloudflare-api-token.enc.env` |
| `gemini.api-key` | `modules/ai/litellm/kustomize/overlays/dev/secrets/sops/litellm-credentials.enc.env` |
| `tavily.api-key` | `modules/ai/librechat/kustomize/overlays/dev/secrets/sops/librechat-credentials.enc.env` |
| 그 밖의 선택값 | `modules/identity/keycloak/config/realm-settings.enc.json` |

Keycloak realm은 처음 한 번만 가져오므로, 파일을 고친 뒤 Admin Console에도 같은 값을 입력합니다. `make -C modules/identity/keycloak import-realm`으로 넣으면 Admin Console에서 바꾼 설정을 파일 내용으로 덮어씁니다.

### 4.3 GPG 키 교체

옛 키로 값을 풀어 두고 옛 키를 치운 뒤 적용합니다. `gpg`에 키가 남아 있으면 다시 쓰므로 삭제까지 해야 새 키가 만들어집니다.

```bash
sops -d setup/envs/dev/secrets.enc.yaml > setup/envs/dev/secrets.yaml   # 평문. Git에 올라가지 않음
mv modules/cicd/argocd/kustomize/base/secrets/.gpg <백업 폴더>/gpg-old    # 옛 키 보관
gpg --delete-secret-and-public-key <옛 키 fingerprint>                   # .sops.yaml의 pgp 값
make setup
```
