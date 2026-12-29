---
title: "LiteLLM"
sidebar_position: 2
---

로컬 모델과 외부 모델을 OpenAI 호환 API 하나로 제공하는 게이트웨이입니다.

- **버전**: `main-latest`
- **Helm Chart 버전**: `1.110.4` (berriai/litellm-helm)
- **네임스페이스**: `ai`
- **접속 URL**: `https://litellm.cnapcloud.com`
- **의존성**: [CNPG Cluster](../data/cnpg-cluster.md), [Keycloak](../identity/keycloak.md), [Local LLM Proxy](localllm.md), [Langfuse](langfuse.md)

---

## 1. 개요

LibreChat, `rag-api`, Dagster 는 모델을 직접 부르지 않고 LiteLLM 의 virtual key 로 호출합니다. 관리 화면은 Keycloak 로그인을 사용합니다.

| `model_name` | 대상 |
|------|------|
| `qwen4-35b` | 로컬 vLLM. 실패하면 `gemini-3.5-flash-lite` |
| `bge-m3` | 로컬 임베딩 (1024차원) |
| `bge-reranker-v2-m3` | 로컬 리랭크 |
| `jina-reranker-v2-base-multilingual` | 위 리랭커의 별칭 (LibreChat 웹 검색) |
| `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` | Google Gemini |

---

## 2. 사전 요구사항

- [핵심 기반](../install-manual.md#31-핵심-기반), [Local LLM Proxy](localllm.md), [Langfuse](langfuse.md) 설치 완료
- **도구**: `sops`, `python3`
- **DNS**: `litellm.cnapcloud.com` 등록

---

## 3. 디렉터리 구조

```
modules/ai/litellm/
├── Makefile                             # pull / preview / apply / register-keys
└── kustomize/
    ├── post-config/                     # 앱의 virtual key 를 등록하는 Job
    │   ├── base/                        # Job, register-keys.py
    │   └── overlays/dev/
    ├── base/
    │   ├── dashboards/                  # Grafana 대시보드
    │   └── helm/litellm-helm/           # make pull 로 받는 Helm Chart
    └── overlays/dev/
        ├── config/
        │   ├── litellm-config.yaml      # 모델 목록, fallback, callback
        │   └── litellm_callbacks.py     # 컨텍스트 초과 안내 문구
        ├── helm/values-dev.yaml         # SSO, DB, ServiceMonitor, Ingress
        └── secrets/sops/litellm-credentials.enc.env
```

---

## 4. 사전 설정

`litellm-credentials` 의 `GEMINI_API_KEY` 는 실제 키를 넣어야 Gemini 모델과 fallback 이 동작합니다. `GENERIC_CLIENT_SECRET` 은 Keycloak `litellm` client 의 값과 같아야 합니다.

```bash
sops modules/ai/litellm/kustomize/overlays/dev/secrets/sops/litellm-credentials.enc.env
```

---

## 5. 배포

```bash
make preview
make apply
make register-keys   # rag-api, LibreChat 을 설치한 뒤
```

`register-keys` 는 `rag-api-credentials` 와 `librechat-credentials` Secret 의 virtual key 를 같은 값으로 등록하는 Job 입니다. ArgoCD 로 설치하면 `litellm-keys` Application 이 실행합니다. 다시 실행하면 허용 모델만 갱신합니다.

---

## 6. 설치 후 검증

```bash
KEY=$(sops -d kustomize/overlays/dev/secrets/sops/litellm-credentials.enc.env \
  | grep '^LITELLM_MASTER_KEY=' | cut -d= -f2)
curl -s https://litellm.cnapcloud.com/v1/chat/completions \
  -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' \
  -d '{"model":"qwen4-35b","messages":[{"role":"user","content":"Reply with: pong"}]}' \
  | jq -r '.choices[0].message.content'
curl -s https://litellm.cnapcloud.com/v1/embeddings \
  -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' \
  -d '{"model":"bge-m3","input":"test"}' | jq '.data[0].embedding | length'
```

예상 결과:

```
pong
1024
```

---

## 7. Troubleshooting

### 7.1 앱의 모델 호출이 401

**증상**: `rag-api` 또는 LibreChat 로그에 `401` 오류

**원인**: virtual key 가 LiteLLM DB 에 없음. 처음 설치했거나 DB 를 새로 만든 경우

**해결**: `make register-keys` 를 실행합니다.

### 7.2 모델 호출이 거부됨

**증상**: 키는 유효한데 특정 모델만 실패

**원인**: virtual key 의 허용 모델에 없음

**해결**: `kustomize/post-config/base/configmaps/register-keys.py` 의 `APPS` 에 모델을 추가하고 `make register-keys` 를 실행합니다.
