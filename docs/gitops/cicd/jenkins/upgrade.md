---
title: "Jenkins 업그레이드"
sidebar_position: 2
---

Jenkins 컨트롤러(Helm Chart), 플러그인, 빌드 에이전트 이미지를 함께 업그레이드하는 절차입니다.

- **기준 버전**: 2.580.3 (Helm Chart 5.14.30, 컨트롤러 이미지 `2.580.3-jdk25`, 에이전트 이미지 0.0.4 `jdk21`)
- **이전 버전**: 2.528.2 (Helm Chart 5.8.110)
- **네임스페이스**: cicd
- **설치 가이드**: [Jenkins](jenkins.md)

---

목차

- [1. 개요](#1-개요)
- [2. 사전 확인](#2-사전-확인)
- [3. 차트 업그레이드](#3-차트-업그레이드)
- [4. 플러그인 갱신](#4-플러그인-갱신)
- [5. 빌드 에이전트 이미지](#5-빌드-에이전트-이미지)
- [6. 배포와 검증](#6-배포와-검증)
- [7. 롤백](#7-롤백)
- [8. Troubleshooting](#8-troubleshooting)

---

## 1. 개요

Jenkins 코어 버전을 올릴 때는 컨트롤러 외에 두 가지가 함께 맞아야 합니다.

- 플러그인: 새 코어와 호환되는 버전이어야 하고, 의존 플러그인 버전도 맞아야 합니다
- 빌드 에이전트: 새 코어가 에이전트로 보내는 클래스의 Java 버전 이상이어야 합니다

### 1.1 플러그인이 설치되는 경로

플러그인은 init 컨테이너와 메인 컨테이너를 거쳐 PVC에 들어갑니다.

| 단계 | 주체 | 동작 |
|------|------|------|
| 1 | init 컨테이너 | `installPlugins`의 플러그인과 의존 플러그인을 임시 볼륨에 내려받음 |
| 2 | init 컨테이너 | 내려받은 파일을 `plugin-dir` 임시 볼륨에 복사 |
| 3 | 메인 컨테이너 시작 스크립트 | 파일별로 PVC(`/var/jenkins_home/plugins`)에 복사할지 판단 |
| 4 | Jenkins | PVC의 플러그인을 의존 순서대로 로드 |

3단계의 판단은 PVC의 `<이름>.jpi.version_from_image` 마커 파일과 설치 버전을 비교해서 결정합니다. 마커는 시작 스크립트가 복사할 때만 만들어지고, Jenkins UI로 설치하거나 업데이트하면 만들어지지 않거나 갱신되지 않습니다.

| 상태 | 동작 |
|------|------|
| 마커와 설치 버전이 같고 내려받은 버전이 더 높음 | 업그레이드 |
| 마커가 설치 버전보다 낮음 (UI에서 올린 것으로 간주) | `PLUGINS_FORCE_UPGRADE`가 없으면 건너뜀 |
| 마커가 없음 | `TRY_UPGRADE_IF_NO_MARKER`가 없으면 건너뜀 (로그 없음) |
| 내려받은 버전이 같거나 낮음 | 건너뜀 (다운그레이드하지 않음) |

판단 결과는 `/var/jenkins_home/copy_reference_file.log`에 `INSTALLED`, `UPGRADED`, `SKIPPED`로 남습니다.

### 1.2 이 환경의 플러그인 관련 설정

`modules/cicd/jenkins/kustomize/overlays/dev/helm/values.yaml`의 설정입니다. 아래 경로는 모두 `modules/cicd/jenkins` 기준입니다.

| 설정 | 값 | 역할 |
|------|-----|------|
| `controller.installPlugins` | 버전 고정 | 직접 사용하는 플러그인과 고정한 의존 플러그인 |
| `controller.installLatestPlugins` | `false` | 의존 플러그인은 최신이 아니라 요구되는 최소 버전 사용 |
| `controller.initializeOnce` | `true` | init을 최초 한 번만 실행, 평소 재시작에서는 건너뜀 |
| `controller.containerEnv` | `PLUGINS_FORCE_UPGRADE`, `TRY_UPGRADE_IF_NO_MARKER` | 마커가 어긋나거나 없는 플러그인도 버전을 비교해 업그레이드 |
| `controller.javaOpts` | `-Dhudson.model.UpdateCenter.never=true` 등 | update center 메타데이터의 자동·주기적 갱신 비활성화 |

환경변수는 값이 아니라 설정 여부만 확인합니다. 끄려면 항목을 삭제합니다.

### 1.3 업그레이드 환경변수

`values.yaml`의 `installPlugins`에서 플러그인 버전을 올리면, 시작 스크립트(`jenkins-support`)가 init이 받은 새 버전과 PVC의 설치 버전을 비교해 복사 여부를 정합니다. 기본 동작은 UI에서 올린 버전을 되돌리지 않도록 건너뛰는 것이며, 두 환경변수가 이를 해제합니다. 변수는 값이 아니라 설정 여부만 확인합니다.

| 변수 | 대상 | 설정하면 |
|------|------|----------|
| `PLUGINS_FORCE_UPGRADE` | 설치 버전이 마커(`.version_from_image`)보다 높은 플러그인 | 새 버전이 더 높을 때 업그레이드 |
| `TRY_UPGRADE_IF_NO_MARKER` | 마커가 없는 플러그인 | 새 버전이 더 높을 때 업그레이드 |

| 마커 상태 | 새 버전이 더 높을 때 | 변수 설정 시 |
|----------|-------------------|------------|
| 설치 버전과 같음 | 업그레이드 | 업그레이드 |
| 설치 버전보다 낮음 | 건너뜀 | 업그레이드 |
| 없음 | 건너뜀 (로그 없음) | 업그레이드 |

- UI에서 설치하거나 올린 플러그인은 마커가 없거나 낮으므로, 변수가 없으면 values의 버전과 관계없이 설치된 버전으로 고정
- init이 받지 않는 UI 전용 플러그인은 변수와 관계없이 항상 유지
- 새 버전이 같거나 낮으면 건너뜀 (다운그레이드 없음)
- `initializeOnce: true`로 init이 건너뛰어지면 두 변수는 동작하지 않음

판단 결과는 `/var/jenkins_home/copy_reference_file.log`에 남습니다. 마커가 없는 플러그인의 건너뜀은 로그에 남지 않으므로 마커와 설치 버전을 직접 확인합니다.

```bash
kubectl exec -n cicd jenkins-0 -c jenkins -- sh -c '
cd /var/jenkins_home/plugins
echo "마커: $(cat <이름>.jpi.version_from_image 2>/dev/null || echo 없음)"
echo "설치: $(tr -d "\r" < <이름>/META-INF/MANIFEST.MF | grep -m1 ^Plugin-Version | cut -d" " -f2)"'
```

---

## 2. 사전 확인

### 2.1 백업

업그레이드 전에 `jenkins_home`을 백업합니다. 플러그인과 캐시는 제외합니다.

```bash
kubectl exec -n cicd jenkins-0 -c jenkins -- \
  tar czf - -C /var/jenkins_home \
  --exclude=./plugins --exclude=./war --exclude=./workspace --exclude=./caches . \
  > jenkins_home-$(date +%Y%m%d).tgz
```

**주의**: 백업에 `secrets/master.key`와 크레덴셜이 포함되므로 Git에 커밋하지 않습니다.

복원 절차는 [Jenkins](jenkins.md#77-백업과-복원)를 따릅니다.

### 2.2 호환성 확인

- 새 차트의 `CHANGELOG.md`에서 Jenkins 코어 버전, 기본 JDK, 제거된 값을 확인
- 에이전트가 요구하는 최소 Java 버전이 올라갔는지 확인 (코어가 에이전트로 보내는 클래스의 컴파일 대상 버전이 기준)

### 2.3 대상 코어와 호환되는 플러그인 버전 조회

```bash
curl -sL https://updates.jenkins.io/dynamic-stable-<코어버전>/update-center.actual.json -o uc.json
python3 -I -c '
import json
d = json.load(open("uc.json"))
for p in ["kubernetes", "workflow-aggregator", "git", "configuration-as-code", "matrix-auth", "oic-auth"]:
    x = d["plugins"][p]
    print(p, x["version"], "requiredCore", x["requiredCore"])
'
```

---

## 3. 차트 업그레이드

1. `modules/cicd/jenkins/Makefile`의 `pull` 타깃에서 `--version` 값을 새 차트 버전으로 변경
2. 차트 교체

```bash
cd modules/cicd/jenkins
make pull
```

3. `kustomize/overlays/dev/helm/values.yaml`의 `installPlugins` 버전을 2.3에서 조회한 버전으로 변경
4. 렌더링 확인

```bash
make preview
```

확인 항목은 다음과 같습니다.

- Jenkins 이미지 태그가 새 코어 버전인지 (현재 `2.580.3-jdk25`)
- `apply_config.sh`에 `initialization-completed` 가드가 들어 있는지 (`initializeOnce: true`일 때)
- `JAVA_OPTS`와 `containerEnv`가 values대로 들어갔는지

저장소의 `kustomize/base/helm/jenkins`는 upstream 차트와 동일하게 유지합니다. 로컬 수정이 있으면 `make pull`로 사라집니다.

---

## 4. 플러그인 갱신

`initializeOnce: true`에서는 init이 건너뛰어져서 `installPlugins`를 바꿔도 반영되지 않습니다. 플러그인 버전을 올릴 때만 아래 순서로 진행합니다.

### 4.1 반영 절차

1. `values.yaml`에서 `installPlugins` 버전을 변경
2. 6.1 의 방법으로 배포
3. 초기화 완료 표시를 지우고 pod를 다시 만듦. init이 새 버전을 내려받고, 시작 스크립트가 PVC에 반영

```bash
kubectl -n cicd exec jenkins-0 -c jenkins -- rm /var/jenkins_home/initialization-completed
kubectl -n cicd delete pod jenkins-0
```

4. 반영 결과 확인

```bash
kubectl exec -n cicd jenkins-0 -c jenkins -- \
  grep -E "UPGRADED|INSTALLED" /var/jenkins_home/copy_reference_file.log | tail -20
```

init은 외부 미러에서 플러그인을 내려받으므로, 외부에 접속할 수 없으면 Jenkins가 기동하지 못합니다.

### 4.2 플러그인을 UI에서 관리하는 경우

UI에서만 설치한 플러그인(values에 없음)은 시작 스크립트의 대상이 아니므로 그대로 유지됩니다. 단 PVC를 잃으면 복구되지 않으므로, 계속 사용할 플러그인은 `installPlugins`에도 추가합니다.

`installPlugins`에 있는 플러그인을 UI에서 업데이트하면 마커가 어긋납니다. 이후 values의 버전이 더 높아지면 `PLUGINS_FORCE_UPGRADE`가 설정된 경우에만 values의 버전으로 올라갑니다.

---

## 5. 빌드 에이전트 이미지

에이전트의 Java 버전이 새 코어의 최소 요구보다 낮으면 연결 직후 종료됩니다. 코어 2.580.3은 Java 21 이상이 필요합니다.

### 5.1 이미지 변경

1. `modules/cicd/jenkins/agent/Dockerfile`의 `FROM`을 Java 21 이상의 `jenkins/inbound-agent` 태그로 변경
2. `modules/cicd/jenkins/agent/Makefile`의 `VERSION` 상향
3. 멀티 아키텍처 빌드와 푸시

```bash
cd modules/cicd/jenkins/agent
make docker-build-multi
```

4. 두 아키텍처가 모두 올라갔는지 확인

```bash
docker buildx imagetools inspect docker.io/cnapcloud/jenkins-build-agent:<VERSION>
```

5. `values.yaml`의 `additionalAgents.build.image.tag`를 같은 버전으로 변경

이미지가 푸시되기 전에 배포하면 에이전트 pod가 `ImagePullBackOff`가 됩니다.

### 5.2 JDK 선택

에이전트 이미지의 기본 JDK가 빌드 JDK이기도 합니다. 빌드 도구가 지원하는 최대 Java 버전을 넘지 않도록 선택합니다.

- Gradle 8.5는 Java 21까지 지원하므로 `jdk21` 베이스를 사용
- 프로젝트가 Java 17이 필요하면 JDK 17을 추가 설치하고 빌드에서 `JAVA_HOME`을 지정

### 5.3 이미지 pull 대기 시간

새 이미지는 약 800MB이고 노드에서 처음 받을 때 2분 가까이 걸립니다. 기본 대기 시간(100초)을 넘으면 Jenkins가 pod를 삭제하고 다시 만들기를 반복하므로 `agent.connectTimeout: 300`으로 설정해 둡니다.

---

## 6. 배포와 검증

### 6.1 배포 순서

1. commit 후 `main`에 반영 (Application은 저장소 기본 브랜치를 추적)
2. push 하면 ArgoCD의 `jenkins` Application이 sync (ArgoCD를 쓰지 않으면 `make apply`)
3. `installPlugins`를 바꿨으면 4.1의 3단계 실행

`jenkins` Application은 `automated`라서 `main`에 push하면 바로 반영됩니다. 확인이 끝난 변경만 push합니다.

### 6.2 검증

- 컨트롤러 기동 확인

```bash
kubectl logs jenkins-0 -n cicd -c jenkins | grep -E "SEVERE|fully up and running"
```

`SEVERE`가 없고 `Jenkins is fully up and running`이 나와야 합니다.

- 플러그인 버전 확인

```bash
kubectl exec -n cicd jenkins-0 -c jenkins -- sh -c '
cd /var/jenkins_home/plugins
for p in kubernetes workflow-aggregator git configuration-as-code matrix-auth oic-auth; do
  echo "$p:$(tr -d "\r" < $p/META-INF/MANIFEST.MF | grep -m1 ^Plugin-Version | cut -d" " -f2)"
done'
```

- `JAVA_OPTS`에 `-Dhudson.model.UpdateCenter.never=true`와 `-Dhudson.model.DownloadService.never=true`가 포함됐는지 확인
- Keycloak OIDC 로그인 성공 확인
- `build` 라벨 빌드를 한 건 실행해 에이전트가 연결되고 빌드가 끝나는지 확인

---

## 7. 롤백

Jenkins 코어는 다운그레이드를 지원하지 않습니다. 업그레이드 후 실패하면 2.1의 백업으로 복원합니다. 이 롤백 절차는 이 환경에서 실행해 확인하지 않았습니다.

- Job, 크레덴셜, 설정: 백업 아카이브에서 복원 ([Jenkins](jenkins.md#77-백업과-복원))
- 플러그인: 백업에 포함되지 않음. PVC에 남은 새 버전은 다운그레이드되지 않으므로, 복원용 임시 pod에서 `/var/jenkins_home/plugins`와 `/var/jenkins_home/initialization-completed`를 지운 뒤 `installPlugins`와 init으로 재설치 (UI에서만 설치한 플러그인은 다시 설치 필요)
- 차트: `Makefile`의 `--version`을 이전 버전으로 돌려 `make pull` 후 재배포

---

## 8. Troubleshooting

### 8.1 플러그인이 로드되지 않고 Jenkins가 기동하지 않음

**증상**: 컨트롤러 컨테이너가 exit code 5로 재시작을 반복하고, 로그에 `Failed Loading plugin ...` 과 `Update required: X ... to be updated to ... or higher` 출력

**원인**: PVC의 의존 플러그인이 새 플러그인이 요구하는 버전보다 낮음. 시작 스크립트가 마커 불일치로 해당 플러그인을 `SKIPPED`로 처리

**해결**:

1. `copy_reference_file.log`에서 해당 플러그인의 `SKIPPED` 사유 확인
2. `PLUGINS_FORCE_UPGRADE`, `TRY_UPGRADE_IF_NO_MARKER`가 `controller.containerEnv`에 설정됐는지 확인
3. 컨테이너가 기동하지 못하는 동안에는 `config-reload` 컨테이너로 PVC에 접근

```bash
kubectl exec -n cicd jenkins-0 -c config-reload -- ls /var/jenkins_home/plugins
```

### 8.2 에이전트가 연결 직후 종료됨

**증상**: 에이전트 로그에 `UnsupportedClassVersionError ... class file version 65.0 ... up to 61.0`

**원인**: 에이전트의 Java 버전이 새 코어가 보내는 클래스의 컴파일 대상보다 낮음 (65.0은 Java 21, 61.0은 Java 17)

**해결**: 에이전트 이미지의 베이스를 Java 21 이상으로 변경하고 5장의 절차로 새 이미지를 배포

### 8.3 에이전트 pod가 생성과 삭제를 반복함

**증상**: `build-xxxxx` pod가 몇 분 간격으로 새로 만들어지고, 컨트롤러 로그에 `Timed out waiting for [100000] milliseconds for [Pod]`

**원인**: 새 이미지를 처음 받는 노드에서 pull이 대기 시간을 넘김. 이후 이미지가 캐시되면 정상 동작

**해결**: `agent.connectTimeout`을 늘리거나, 새 이미지를 배포한 뒤 각 노드에서 한 번 pull

### 8.4 빌드에서 `Unsupported class file major version`

**증상**: Gradle 빌드가 `BUG! exception in phase 'semantic analysis' ... Unsupported class file major version 69`로 실패

**원인**: 에이전트의 기본 JDK(25)가 Gradle 8.5가 지원하는 최대 Java 버전(21)보다 높음

**해결**: 에이전트 이미지를 `jdk21` 베이스로 변경

### 8.5 에이전트 이미지 빌드가 apt 단계에서 실패함

**증상**: `E: Unable to locate package software-properties-common`

**원인**: 베이스 이미지의 OS가 Debian trixie로 바뀌었고, 해당 패키지가 저장소에 없음

**해결**: Dockerfile의 설치 목록에서 이 패키지를 제거 (`add-apt-repository`를 쓰지 않으면 영향 없음)
