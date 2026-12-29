---
title: "MongoDB"
sidebar_position: 10
---

LibreChat 의 사용자, 대화, 설정을 저장하는 데이터베이스입니다.

- **버전**: `7.0`
- **Helm Chart 버전**: `0.17.3`
- **네임스페이스**: `data`
- **접속 주소**: `mongodb.data.svc.cluster.local:27017`

---

## 1. 개요

단일 인스턴스 StatefulSet 으로 구성합니다. 외부에 노출하지 않으며, NetworkPolicy 는 `ai` 네임스페이스의 접속만 허용합니다.

---

## 2. 사전 요구사항

- [핵심 기반](../install-manual.md#31-핵심-기반) 설치 완료
- **도구**: `sops`
- **StorageClass**: `local-path`

---

## 3. 디렉터리 구조

```
modules/data/mongodb/
├── Makefile                             # pull / preview / apply / delete
└── kustomize/
    ├── base/
    │   └── helm/mongodb/                # make pull 로 받는 Helm Chart
    └── overlays/dev/
        ├── kustomization.yaml           # 볼륨 권한 initContainer patch
        ├── helm/
        │   ├── helm-chart.yaml
        │   └── values-dev.yaml          # 버전, 계정, 스토리지
        └── secrets/
            ├── sops-secrets.yaml
            └── sops/
                ├── mongodb-passwords.enc.env    # root, appuser 비밀번호
                └── mongodb-credentials.enc.env  # root 계정
```

---

## 4. 사전 설정

LibreChat 의 `MONGO_URI` 가 여기서 정한 계정을 사용합니다. 비밀번호를 바꾸면 [계정·키 짝](../secret-pairs.md) 의 짝을 함께 바꿉니다.

```bash
sops modules/data/mongodb/kustomize/overlays/dev/secrets/sops/mongodb-passwords.enc.env
```

---

## 5. 배포

```bash
make preview
make apply
```

---

## 6. 설치 후 검증

```bash
PW=$(kubectl -n data get secret mongodb-passwords -o jsonpath='{.data.root-password}' | base64 -d)
kubectl -n data exec sts/mongodb -- mongosh --quiet -u admin -p "$PW" \
  --authenticationDatabase admin --eval 'db.adminCommand("ping")'
```

예상 결과:

```
{ ok: 1 }
```

---

## 7. 운영

### 7.1 백업과 복구

볼륨이 `local-path` 라서 노드가 없어지면 데이터를 잃습니다. 필요한 시점에 덤프를 받아 둡니다.

```bash
PW=$(kubectl -n data get secret mongodb-passwords -o jsonpath='{.data.root-password}' | base64 -d)
kubectl -n data exec sts/mongodb -- mongodump --quiet -u admin -p "$PW" \
  --authenticationDatabase admin --archive --gzip > mongodb.archive.gz

kubectl -n data exec -i sts/mongodb -- mongorestore -u admin -p "$PW" \
  --authenticationDatabase admin --archive --gzip --drop < mongodb.archive.gz
```

**주의**: 덤프에는 대화 내용이 들어 있으므로 Git 작업 디렉터리에 두지 않습니다.

---

## 8. 제거

**주의**: `make delete` 는 PVC 를 남깁니다. PVC 를 지우면 대화 기록이 모두 삭제됩니다.
