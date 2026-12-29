---
title: "Langfuse"
sidebar_position: 3
---

LLM 호출의 입력, 출력, 지연, 비용을 기록하는 추적 도구입니다.

- **버전**: `3.179.1`
- **Helm Chart 버전**: `1.5.34` (langfuse/langfuse)
- **네임스페이스**: `ai`
- **접속 URL**: `https://langfuse.cnapcloud.com`
- **의존성**: [Redis HA](../data/redis-ha.md), [MinIO](../data/minio.md), [CNPG Cluster](../data/cnpg-cluster.md), [Keycloak](../identity/keycloak.md)

---

## 1. 개요

`web` 과 `worker` 로 구성되며, 메타 데이터는 PostgreSQL, 추적 데이터는 함께 설치하는 ClickHouse, 원본 이벤트는 MinIO 의 `langfuse` 버킷에 저장합니다. LiteLLM 과 LibreChat 이 프로젝트 API 키로 추적을 보내며, 키가 없거나 틀리면 `401` 로 거부됩니다. 화면 로그인은 Keycloak SSO 만 사용합니다. 조직과 프로젝트 `cnap` 은 첫 기동 때 자동으로 만들어집니다.

---

## 2. 사전 요구사항

- [핵심 기반](../install-manual.md#31-핵심-기반) 설치 완료
- **도구**: `sops`
- **StorageClass**: `local-path` (ClickHouse)
- **DNS**: `langfuse.cnapcloud.com` 등록

---

## 3. 디렉터리 구조

```
modules/ai/langfuse/
├── Makefile                             # pull / preview / apply / delete
└── kustomize/
    ├── base/
    │   ├── dashboards/                  # Grafana 대시보드
    │   └── helm/langfuse/               # make pull 로 받는 Helm Chart
    └── overlays/dev/
        ├── helm/values-dev.yaml         # 외부 저장소 주소, 리소스
        └── secrets/sops/
            ├── langfuse-app.enc.env        # salt, encryption-key, nextauth-secret, keycloak-client-secret
            ├── langfuse-init.enc.env       # 프로젝트 API 키
            ├── langfuse-passwords.enc.env  # PostgreSQL, Redis, ClickHouse 비밀번호
            └── langfuse-s3.enc.env         # MinIO 접근 키
```

---

## 4. 사전 설정

### 4.1 Secret 준비

`encryption-key` 는 64자리 16진수입니다.

```bash
openssl rand -hex 32     # encryption-key
openssl rand -base64 32  # salt, nextauth-secret
sops modules/ai/langfuse/kustomize/overlays/dev/secrets/sops/langfuse-app.enc.env
```

**주의**: 데이터가 쌓인 뒤 `encryption-key` 를 바꾸면 저장된 API 키를 복호화할 수 없습니다.

프로젝트 API 키(`langfuse-init`)는 LiteLLM, LibreChat, `rag-api` 와 같은 값이어야 합니다([계정·키 짝](../secret-pairs.md)).

### 4.2 Keycloak client

`cnap` realm 설정(`realm-settings.enc.json`)에 `langfuse` client 가 있어 realm import 로 만들어집니다.

| 항목 | 값 |
|------|------|
| Client ID | `langfuse` |
| Valid redirect URI | `https://langfuse.cnapcloud.com/api/auth/callback/keycloak` |
| Client secret | `langfuse-app` 의 `keycloak-client-secret` 과 같은 값 |

---

## 5. 배포

```bash
make preview
make apply
```

---

## 6. 설치 후 검증

프로젝트 키로 API 를 호출합니다.

```bash
S=kustomize/overlays/dev/secrets/sops/langfuse-init.enc.env
PK=$(sops -d $S | grep '^public-key=' | cut -d= -f2)
SK=$(sops -d $S | grep '^secret-key=' | cut -d= -f2)
curl -s -u "$PK:$SK" https://langfuse.cnapcloud.com/api/public/projects | jq -r '.data[].name'
```

예상 결과:

```
cnap
```

`https://langfuse.cnapcloud.com` 에서 **Keycloak** 버튼으로 로그인해 `cnap` 조직이 보이는지 확인합니다.

DNS 를 등록하기 전에는 `curl` 에 `--resolve langfuse.cnapcloud.com:443:192.168.0.180` 를 추가합니다. LiteLLM 설치 후에는 대화 한 건이 **Traces** 에 표시되는지 확인합니다.

---

## 7. 운영

### 7.1 사용자 권한

Keycloak 으로 처음 로그인한 사용자는 `cnap` 조직의 `VIEWER` 가 됩니다. 조직에 `OWNER` 가 없으면 첫 관리자를 직접 올립니다. 대상 사용자가 한 번 로그인한 뒤에 실행합니다.

```bash
kubectl -n data exec pg-cluster-1 -c postgres -- psql -d langfuse -c \
  "UPDATE organization_memberships SET role='OWNER' WHERE org_id='cnap'
   AND user_id=(SELECT id FROM users WHERE email='<email>')"
```

이후의 권한은 화면의 조직 설정에서 바꿉니다.

**주의**: `cnap` realm 은 누구나 가입할 수 있어, 가입한 사용자도 `VIEWER` 로 추적 내용을 볼 수 있습니다. 제한하려면 `LANGFUSE_DEFAULT_ORG_ROLE` 을 `NONE` 으로 바꿉니다.

### 7.2 백업과 복구

PostgreSQL 데이터는 CNPG 백업에 포함됩니다. ClickHouse 의 추적 데이터는 `local-path` 볼륨에만 있으며 백업하지 않습니다.

---

## 8. 제거

**주의**: `make delete` 는 ClickHouse PVC 를 남깁니다. PostgreSQL 의 `langfuse` DB 와 MinIO 의 `langfuse` 버킷도 그대로 남습니다.
