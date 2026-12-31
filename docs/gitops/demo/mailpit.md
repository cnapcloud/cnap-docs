---
title: "Mailpit"
sidebar_position: 1
---

Kubernetes에서 SMTP 서버와 수신 메일 확인 UI를 운영합니다.

- **버전**: Mailpit `v1.29.6`, Helm Chart `jouve/mailpit` `0.34.1`
- **네임스페이스**: `demo`
- **접속 URL**: `https://mailpit.cnapcloud.com` (Web UI), `mailpit-smtp.demo.svc:25` (SMTP, 클러스터 내부)
- **의존성**: [Reflector](../system/reflector.md), [Reloader](../system/reloader.md), [cert-manager](../system/cert-manager.md), [ingress-nginx](../system/ingress-nginx.md)

---

## 1. 개요

Mailpit은 모든 발송 메일을 받아서 보관하는 SMTP 서버입니다. 메일을 외부로 전달하지 않으며, 수신한 메일은 Web UI에서 확인합니다.

Keycloak `cnap` Realm의 로그인은 이메일 인증코드를 요구하므로, Keycloak 보다 먼저 설치합니다. 다음 구성 요소가 이 SMTP 서버를 사용합니다.

| 사용처 | 설정 위치 |
| --- | --- |
| Keycloak `master` Realm | `modules/identity/keycloak/kustomize/overlays/dev/resources/keycloak-config-cli/configmap.yaml` |
| Keycloak `cnap` Realm | `modules/identity/keycloak/config/realm-settings.enc.json` |
| LibreChat | `librechat/kustomize/overlays/dev/helm/values-dev.yaml` |
| RAG API, Dagster | `rag-api/kustomize/overlays/dev/configmaps/settings.yaml` |
| Alertmanager | `modules/observability/prometheus/kustomize/base/resources/alertmanagerconfig.yaml` |

> **주의**: Web UI에는 인증이 없습니다. 접속할 수 있는 누구나 로그인 인증코드와 비밀번호 재설정 링크를 볼 수 있으므로, 내부망 개발 환경에서만 사용합니다.

---

## 2. 사전 요구사항

- **인증서 복제**: `modules/system/cert-manager/kustomize/overlays/dev/resources/public-certificate.yaml` 의 `reflection-allowed-namespaces` 에 `demo` 포함
- **DNS 등록**:
  ```
  <INGRESS_LB_IP>  mailpit.cnapcloud.com
  ```

---

## 3. 디렉터리 구조

```
modules/demo/mailpit/
├── Makefile
└── kustomize/
    ├── base/
    │   └── helm/
    │       └── mailpit/                 # jouve/mailpit Helm Chart (make pull로 다운로드)
    └── overlays/
        └── dev/
            ├── kustomization.yaml
            ├── helm/
            │   ├── helm-chart.yaml
            │   └── values-dev.yaml
            └── secrets/
                ├── sops-secrets.yaml    # mailpit-smtp-auth Secret 생성
                └── sops/
                    └── smtp-auth.enc.env
```

---

## 4. 사전 설정

### 4.1. SMTP 계정

SMTP 접속에는 인증이 필요합니다. 계정은 `smtp-auth.enc.env` 의 `smtp.htpasswd` 키에 htpasswd 형식으로 저장합니다. 해시는 다음 명령으로 생성합니다.

```bash
htpasswd -nbB admin@cnapcloud.com '<SMTP 패스워드>'
```

```bash
sops modules/demo/mailpit/kustomize/overlays/dev/secrets/sops/smtp-auth.enc.env
```

> **주의**: 발송하는 쪽에는 같은 패스워드가 평문(SOPS 암호화)으로 필요합니다. 변경할 때는 [계정·키 짝](../reference/secret-pairs.md)의 SMTP 항목을 모두 바꿉니다.

---

## 5. 배포

```bash
cd modules/demo/mailpit
make preview   # 생성될 매니페스트 확인
make apply     # demo 네임스페이스 생성 및 배포
```

ArgoCD 로 설치한 클러스터에서는 `core` stack 에 포함됩니다. `make` 로 설치한 뒤 넘겨받을 때는 [Application 등록](../cicd/argocd.md#71-application-등록)을 따릅니다 (이름 `mailpit`).

주요 설정은 `values-dev.yaml` 에 있습니다.

```yaml
ingress:
  hostname: mailpit.cnapcloud.com
  extraTls:
  - hosts:
    - mailpit.cnapcloud.com
    secretName: public-tls    # reflector가 demo에 복제한 와일드카드 인증서

mailpit:
  smtp:
    authFile:
      enabled: true
      existingSecret:
        name: mailpit-smtp-auth

persistence:
  enabled: false                     # Pod 재시작 시 메일 삭제
```

---

## 6. 설치 후 검증

### 6.1. SMTP 발송 확인

인증 계정으로 테스트 메일을 발송합니다.

```bash
kubectl -n demo port-forward svc/mailpit-smtp 2525:25 &
printf 'Subject: test\n\nhello\n' | curl smtp://localhost:2525 \
  --user 'admin@cnapcloud.com:<SMTP 패스워드>' \
  --mail-from admin@cnapcloud.com --mail-rcpt test@cnapcloud.com -T -
kill %1
```

### 6.2. 수신 확인

`https://mailpit.cnapcloud.com` 에 접속하여 6.1의 `test` 메일이 있는지 확인합니다.

---

## 7. 제거

```bash
cd modules/demo/mailpit
make delete
```
