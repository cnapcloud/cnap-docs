---
title: "OpenSearch Dashboards"
sidebar_position: 8
---

OpenSearch 데이터를 조회하는 웹 UI 를 Keycloak OIDC 인증과 함께 배포합니다.

- **버전**: 3.10.0
- **Helm Chart 버전**: `opensearch/opensearch-dashboards 3.10.0`
- **네임스페이스**: `data`
- **접속 URL**: `https://opensearch.cnapcloud.com`
- **의존성**: [OpenSearch](opensearch-cluster.md), [Keycloak](../identity/keycloak.md), Ingress NGINX, `public-tls`

---

## 1. 개요

`opensearch-cluster-master` 에 `kibanaserver` 계정으로 접속하고, 사용자는 Keycloak `cnap` realm 으로 로그인합니다. 권한은 Keycloak 그룹을 따릅니다 ([OpenSearch](opensearch-cluster.md) 4.1).

---

## 2. 사전 요구사항

- **Keycloak client**: `opensearch` (`cnap` realm import 에 포함)
- **DNS**: `opensearch.cnapcloud.com`

---

## 3. 디렉터리 구조

```
modules/data/opensearch/dashboard/
├── Makefile
└── kustomize/
    ├── base/helm/opensearch-dashboards/   # make pull
    └── overlays/dev/
        ├── helm/                          # helm-chart.yaml, values.yaml
        └── secrets/sops/
            ├── opensearch-oidc.enc.env    # Keycloak client secret
            └── opensearch-server.enc.env  # kibanaserver 계정
```

---

## 4. 사전 설정

| 파일 | 키 | 같아야 하는 곳 |
|------|------|------|
| `opensearch-oidc.enc.env` | `client-secret` | Keycloak `opensearch` client |
| `opensearch-server.enc.env` | `username`, `password` | `internal_users.enc.yaml` 의 `kibanaserver` hash |

---

## 5. 배포

```bash
make opensearch-dashboards    # 저장소 루트에서
```

---

## 6. 설치 후 검증

1. `https://opensearch.cnapcloud.com` 접속 → Keycloak 로그인 화면으로 이동
2. `admin`·`editor`·`viewer` 그룹 사용자로 로그인 → 메인 화면 표시
3. **Dashboards Management → Index patterns** 에서 `fluentd-logs-*` (시간 필드 `@timestamp`) 생성 → **Discover** 에서 로그 조회

> **참고**: 새 Discover 화면 안내 팝업은 `home.disableExperienceModal: true` 로 꺼 두었습니다. 새 화면을 쓰려면 `data_source.enabled`·`workspace.enabled`·`explore.enabled` 를 모두 켜야 하며, 메뉴 구조와 권한 동작이 달라지므로 별도 검증이 필요합니다.

---

## 7. Troubleshooting

### 7.1 로그인 후 502

**원인**: OIDC 세션 cookie 가 Ingress 의 기본 buffer 보다 큼

**해결**: `values.yaml` 의 `nginx.ingress.kubernetes.io/proxy-buffer-size` 확인

### 7.2 로그인 후 권한 오류

**원인**: Keycloak 사용자에게 `admin`·`editor`·`viewer` 그룹이 없음

### 7.3 `Unable to connect to OpenSearch`

**원인**: `kibanaserver` 비밀번호와 `internal_users.enc.yaml` 의 hash 불일치, 또는 OpenSearch 미기동

---

## 10. 제거

```bash
make -C modules/data/opensearch/dashboard delete
```
