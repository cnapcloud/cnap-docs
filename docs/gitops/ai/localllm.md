---
title: "Local LLM Proxy"
sidebar_position: 1
---

클러스터 밖의 vLLM 서버를 클러스터 내부 서비스로 연결하는 Nginx 프록시입니다.

- **버전**: `nginx:1.27-alpine`
- **네임스페이스**: `ai`
- **의존성**: 외부 vLLM 서버 (`192.168.0.112`)

---

## 1. 개요

추론 서버의 주소가 바뀌어도 LiteLLM 설정을 고치지 않도록 중간에 프록시를 둡니다. 추론 서버 자체는 이 저장소가 설치하지 않습니다.

| Service | 포트 | 대상 |
|------|------|------|
| `vllm-chat` | 8100 | `192.168.0.112:8000` 채팅 |
| `vllm-embed` | 8001 | `192.168.0.112:8001` 임베딩 |
| `vllm-rerank` | 8002 | `192.168.0.112:8002` 리랭크 |

---

## 2. 사전 요구사항

- [핵심 기반](../install-manual.md#31-핵심-기반) 설치 완료
- **추론 서버**: 워커 노드에서 `192.168.0.112` 의 8000, 8001, 8002 에 접속 가능

---

## 3. 디렉터리 구조

```
modules/ai/localllm/
├── Makefile                          # preview / apply / delete
└── kustomize/
    ├── base/
    │   ├── configmaps/local-llm-nginx.conf  # 포트별 upstream
    │   └── resources/                       # 프록시 Deployment 와 Service
    └── overlays/dev/
        └── patches/local-llm-host.yaml      # 추론 서버 주소
```

---

## 4. 배포

### 4.1 배포 설정

추론 서버 주소는 `overlays/dev/patches/local-llm-host.yaml` 의 값을 수정합니다.

### 4.2 배포 실행

```bash
make preview
make apply
```

---

## 5. 설치 후 검증

```bash
for port in 8100 8001 8002; do
  kubectl -n ai exec deploy/local-llm-proxy -- wget -q -T 10 -O - http://127.0.0.1:$port/v1/models
  echo
done
```

세 포트 모두 모델 목록(`"object":"list"`)을 반환해야 합니다.

---

## 6. Troubleshooting

### 6.1 502 Bad Gateway

**증상**: 모델 호출이 `502` 로 실패

**원인**: 추론 서버가 꺼져 있거나 주소 또는 포트가 다름

**해결**: 추론 서버의 `/v1/models` 를 워커 노드에서 직접 호출해 확인합니다.

**참고**: 채팅 모델이 응답하지 않으면 LiteLLM 이 `gemini-3.5-flash-lite` 로 전환합니다. `GEMINI_API_KEY` 가 유효하지 않으면 전환도 실패합니다.
