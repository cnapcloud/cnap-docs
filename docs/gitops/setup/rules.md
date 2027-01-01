---
title: "Setup Rules"
sidebar_position: 2
---

`make setup`이 저장소의 어느 파일에 어떤 값을 넣는지 정한 규칙입니다. 설정 항목이나 시크릿을 더할 때 봅니다.

- **규칙 파일**: `setup/rules/plain.yaml`, `setup/rules/secrets.yaml`
- **처리 스크립트**: `setup/scripts/init.py` (`make setup`이 실행)
- **입력**: `setup/envs/<환경>/config.yaml`, `setup/envs/<환경>/secrets.yaml` 또는 `secrets.enc.yaml`

---

## 1. 먼저 알아야 할 것

`make setup`은 실행할 때마다 규칙 전체를 적용합니다.

| 대상 | 결과 |
|------|------|
| `config.yaml`의 값 (`plain.yaml`) | 저장소 파일에서 바꿈 |
| 입력값 (token, API 키) | `secrets.yaml` 또는 `secrets.enc.yaml`의 값. 비워 두면 빈 값 |
| 생성 비밀번호 (`generate`) | 매번 새로 만듦 |
| 인증서 (`certificates`) | 매번 다시 발급 |

- stack이 설치된 클러스터에는 적용 불가. 설치한 뒤 더한 항목은 모듈의 시크릿 파일에 `sops`로 직접 입력
- 같은 값을 쓰는 파일이 여럿이면 모두 입력 ([계정·키 짝](secret-pairs.md))

---

## 2. plain.yaml

`config.yaml`의 값이 바뀌면 저장소 파일에 있는 **현재 값을 찾아 새 값으로 바꿉니다.**

```yaml
replace:
  - name: email                 # 화면에 표시하는 이름
    with: email                 # config.yaml 의 키
    source: modules/system/cert-manager/kustomize/base/resources/cloudflare-letsencrypt.yaml
    pattern: 'email:\s*["'']?([^\s"'']+)'   # 첫 번째 괄호가 현재 값
```

- 문자열 치환이므로 같은 값이 있는 다른 곳도 함께 바뀜
- 암호화 파일 안의 같은 값도 바뀜
- `exclude`의 파일(문서, vendored chart, `setup/`)은 바꾸지 않음
- `config.yaml`의 값이 비어 있으면 건너뜀

---

## 3. secrets.yaml

| 항목 | 내용 |
|------|------|
| `optional` | 비워도 되는 입력값 |
| `generate` | 무작위로 만드는 값. 형식은 `[접두어]종류:길이`, 종류는 `password`, `alnum`, `hex`, `base64` |
| `files` | 값을 키별로 적는 `.env` 파일 |
| `documents` | 구조 전체를 규칙에 적는 JSON·YAML 파일. 목록은 쓸 수 없음 |
| `fields` | 일부 필드만 바꾸는 JSON·YAML 파일. 경로 예: `clients[argocd].secret` |
| `certificates` | 새로 발급하는 인증서 파일과 명령 |
| `undefined` | 자동으로 만들지 않고 직접 확인할 파일 |

값은 다음과 같이 씁니다.

| 표기 | 값 |
|------|------|
| `${이름}` | 입력값, 생성 비밀번호, `config.yaml`의 값 |
| `${htpasswd:user:이름}` | `user:bcrypt` 형식 |
| `${bcrypt:이름}` | bcrypt hash |
| `${regex:이름}` | 정규식용으로 이스케이프한 값 |

---

## 4. 항목 추가

| 더하는 것 | 고치는 곳 | 스크립트 수정 |
|------|------|------|
| `config.yaml`의 값 | `config.yaml`에 키, `plain.yaml`의 `replace`에 규칙 | 없음 |
| 생성 비밀번호 | `generate`에 이름과 형식, 사용처에 `${이름}` | 없음 |
| 시크릿 파일 | 암호화 파일을 먼저 만들고 `files`, `documents`, `fields` 중 한 곳에 등록 | 없음 |
| 선택 입력값 | `setup/envs/secrets.example.yaml`, `secrets.enc.yaml`, `optional`, 사용처 | 없음 |
| 필수 입력값 | `setup/envs/secrets.example.yaml`, `secrets.enc.yaml`, 사용처 | `setup/scripts/setup.sh`의 `required` |

**지킬 것**

- `make setup`은 시크릿 파일을 새로 만들지 않음. 규칙에 적은 파일이 없으면 경고 후 건너뜀
- 암호화 파일에 키를 더하면 규칙에도 추가. 빠지면 옛 GPG 키가 없는 fork에서 `make setup`이 에러
- `stg` 등 다른 환경은 `overlays/<환경>`의 파일만 바꿈. 공용 파일(`base` 등)은 `dev`만 바꿈

---

## 5. 확인

규칙을 고친 뒤 미리보기로 확인합니다. 파일은 바꾸지 않습니다. PyYAML이 없으면 `python3` 대신 `setup/.venv/bin/python`을 씁니다.

```bash
python3 setup/scripts/init.py
```

- `warnings: 0, errors: 0` 확인
- 규칙에 없는 암호화 파일이나 키는 경고로 표시
