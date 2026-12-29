---
title: "Jenkins SCM 설정"
sidebar_position: 3
---

GitHub, GitLab 저장소를 Jenkins UI 에서 직접 연동하던 이전 절차입니다. 현재 배포 구성([Jenkins](jenkins.md))은 이 설정을 코드로 관리하므로 그대로 따라 하지 않고, 설정 항목을 확인하거나 수동으로 연동할 때 참고합니다. 현재 버전(2.580.3)에서 실행해 확인하지 않았습니다.

---

## 1. 현재 구성과의 차이

| 항목 | 이 문서 (수동) | 현재 구성 |
|------|------|------|
| 플러그인 | UI 에서 설치 | `values.yaml` 의 `installPlugins` |
| Credential | UI 에서 등록 | `configmaps/jcasc/credentials.yaml` |
| Harbor 인증 | `harbor-password` | `harbor-robot` |
| GitHub Server | UI 에서 등록 | `configmaps/jcasc/credentials.yaml` |
| Multibranch Pipeline | UI 에서 생성 | `configmaps/jcasc/jobs.yaml` |
| 빌드 트리거 | Webhook | 2분 주기 scan (Jenkins 가 사설망에 위치) |
| 로그인 | 관리자 계정과 비밀번호 | Keycloak OIDC. 비밀번호 대신 API token 사용 |
| GitLab | UI 에서 연동 | 설정 없음 |

> **주의**: JCasC 가 관리하는 항목을 UI 에서 바꾸면 다음 reload 때 되돌아갈 수 있습니다.

---

## 2. GitHub 연동 설정

### 2.1 필수 플러그인 설치
Jenkins에 GitHub 연동을 위한 플러그인을 설치합니다.

1.  **Jenkins 관리** > **Plugins** > **Available plugins** 로 이동합니다.
2.  다음 플러그인을 검색하여 설치합니다.
    - `GitHub`
    - `GitHub Branch Source`
    - `GitHub API`
    - `GitHub Authentication`

3.  설치 후 Jenkins를 재시작합니다.

### 2.2 GitHub Personal Access Token 발급
1.  GitHub에 로그인하여 우측 상단 프로필을 클릭합니다.
2.  **Settings** > **Developer settings** > **Personal access tokens** > **Tokens (classic)** 로 이동합니다.
3.  **Generate new token (classic)** 을 클릭합니다.
4.  다음 권한(scope)을 선택합니다.
    - `repo` (전체)
    - `admin:repo_hook` (전체)
    - `user:email`
5.  토큰을 생성하고 안전한 곳에 복사해둡니다.

### 2.3 Jenkins Credentials 등록
1.  **Jenkins 관리** > **Credentials** > **System** > **Global credentials (unrestricted)** 로 이동합니다.
2.  **+ Add Credentials** 를 클릭합니다.

#### Credential 1: Github Username/Password
- **Kind**: `Username with password`
- **Scope**: `Global`
- **Username**: GitHub 사용자 이름
- **Password**: 2.2 단계에서 생성한 Personal Access Token
- **ID**: `github-password`
- **Description**: `GitHub Username and Token`

#### Credential 2: Github Secret Text
- **Kind**: `Secret text`
- **Scope**: `Global`
- **Secret**: 2.2 단계에서 생성한 Personal Access Token
- **ID**: `github-token`
- **Description**: `GitHub Personal Access Token`

#### Credential 3: Harbor Secret Text
- **Kind**: `Secret text`
- **Scope**: `Global`
- **Secret**: Harbor Password
- **ID**: `harbor-password`
- **Description**: `Harbor Password`


### 2.4 GitHub Server 등록
1.  **Jenkins 관리** > **시스템** 으로 이동합니다.
2.  **GitHub** 섹션을 찾습니다 (없으면 아래로 스크롤).
3.  **Add GitHub Server** > **GitHub Server** 를 선택합니다.
4.  다음과 같이 설정합니다.
    - **Name**: `github.com`
    - **API URL**: `https://api.github.com`
    - **Credentials**: `github-token` (2.3에서 생성한 Secret Text)
    - **Manage hooks**: 체크 ✓
5.  **Test connection** 버튼을 클릭하여 연결을 확인합니다.
    - 성공 시: `Credentials verified for user <username>, rate limit: ...` 메시지가 표시됩니다.
6.  **저장** 버튼을 클릭합니다.

※ Manage hooks를 체크하면 Multibranch Pipeline 생성 시 자동으로 Webhook이 등록되므로 별도의 수동 설정이 필요하지 않습니다.

### 2.5 Multibranch Pipeline 생성

GitHub 저장소와 연동된 Multibranch Pipeline을 생성합니다.

#### 2.5.1 새로운 Item 생성
1.  Jenkins 대시보드에서 **새로운 Item** 을 클릭합니다.
2.  **Enter an item name**: 프로젝트 이름 입력 (예: `my-app`)
3.  **Multibranch Pipeline** 을 선택하고 **OK** 를 클릭합니다.

#### 2.5.2 Branch Sources 설정
1.  **Branch Sources** 섹션에서 **Add source** > **GitHub** 를 선택합니다.
2.  다음과 같이 설정합니다.
    - **Credentials**: `github-password` (2.3에서 생성한 Username/Password)
      - *이 설정은 GitHub API rate limit을 방지합니다*
    - **Repository HTTPS URL**: GitHub 저장소 URL (예: `https://github.com/username/my-app`)

#### 2.5.3 Discover Branches 전략 설정
1.  **Behaviors** 섹션에서 **Add** > **Discover branches** 를 추가합니다.
2.  **Strategy**
    - `Exclude branches that are also filed as PRs` (PR이 아닌 브랜치만 빌드)

#### 2.5.4 Discover Pull Requests 설정
1.  **Behaviors** 섹션에서 **Add** > **Discover pull requests from origin** 을 추가합니다.
2.  **Strategy**
    - `Merging the pull request with the current target branch revision` (PR을 머지한 상태로 빌드)

#### 2.5.5 브랜치 필터 설정
1.  **Behaviors** 섹션에서 **Add** > **Filter by name (with wildcards)** 를 추가합니다.
2.  **Include**
    - `main` (메인 브랜치)
    - `PR-*` (PR 브랜치)
    - `develop` (개발 브랜치, 필요한 경우)

#### 2.5.6 Scan Triggers 설정
1.  **Scan Repository Triggers** 섹션에서 다음과 같이 설정합니다.
    - **Periodically if not otherwise run**: 체크 ✓
    - **Interval**: `1 minute` 또는 원하는 간격 설정

2.  **저장** 버튼을 클릭합니다.

---

## 3. GitLab 연동 설정

### 3.1 필수 플러그인 설치
Jenkins에 GitLab 연동을 위한 플러그인을 설치합니다.

1.  **Jenkins 관리** > **Plugins** > **Available plugins** 로 이동합니다.
2.  다음 플러그인을 검색하여 설치합니다.
    - `Generic Webhook Trigger Plugin`
    - `GitLab API Plugin`
    - `GitLab Branch Source Plugin`
    - `GitLab Logo Plugin`
    - `GitLab Merge Request Builder`
    - `GitLab Plugin`
    - `Multibranch Build Strategy Extension` (특정 폴더 변경 시 빌드용)

3.  설치 후 Jenkins를 재시작합니다.

### 3.2 GitLab Personal Access Token 발급
1.  GitLab에 로그인하여 좌측 상단 프로필 아이콘을 클릭합니다.
2.  **Preferences** > **Access Tokens** 로 이동합니다.
3.  **Add new token**을 클릭하고 다음을 설정합니다.
    - **Token name**: 토큰 식별 이름 (예: `jenkins-token`)
    - **Expiration date**: 만료일 설정 (또는 비워두면 무기한)
    - **Select scopes**: 다음 권한 선택
      - `api`: GitLab API 전체 접근
      - `read_repository`: 저장소 읽기
      - `write_repository`: 저장소 쓰기 (Webhook 관리용)
4.  **Create personal access token**을 클릭하고 생성된 토큰을 복사합니다.

> **참고**: Group Access Token이나 Project Access Token도 사용 가능하지만, 해당 그룹/프로젝트에만 접근이 제한됩니다. 여러 프로젝트를 관리하려면 Personal Access Token을 사용하세요.


### 3.3 Jenkins Credentials 등록
1.  **Jenkins 관리** > **Credentials** > **System** > **Global credentials (unrestricted)** 로 이동합니다.
2.  **+ Add Credentials** 를 클릭하여 다음 Credential들을 생성합니다.

> **참고**: 3.2에서 생성한 **동일한 토큰**을 Jenkins의 서로 다른 Credential 형식으로 등록합니다. GitLab Plugin과 GitLab Branch Source Plugin이 각각 다른 형식을 요구하기 때문입니다.

#### Credential 1: Username with password
- **Kind**: `Username with password`
- **Scope**: `Global`
- **Username**: GitLab 사용자 이름 (예: `root`)
- **Password**: GitLab 비밀번호
- **ID**: `gitlab-password`
- **Description**: `GitLab Username and Password`

#### Credential 2: GitLab API token
- **Kind**: `GitLab API token`
- **Scope**: `Global`
- **API token**: 3.2 단계에서 생성한 Access Token
- **ID**: `gitlab-api-token`
- **Description**: `GitLab API Token`

#### Credential 3: GitLab Personal Access Token
- **Kind**: `GitLab Personal Access Token`
- **Scope**: `Global`
- **Token**: 3.2 단계에서 생성한 Access Token (Credential 2와 동일한 토큰)
- **ID**: `gitlab-access-token`
- **Description**: `GitLab Personal Access Token`

#### Credential 4: Webhook Secret text
- **Kind**: `Secret text`
- **Scope**: `Global`
- **Secret**: 임의의 비밀 문자열 생성 (`<랜덤 문자열>`)
- **ID**: `gitlab-webhook-token`
- **Description**: `GitLab Webhook Token`

#### Credential 5: Harbor Secret Text
- **Kind**: `Secret text`
- **Scope**: `Global`
- **Secret**: Harbor Password
- **ID**: `harbor-password`
- **Description**: `Harbor Password`

> **참고**: Webhook Secret은 GitLab과 Jenkins 간의 통신을 보호하는 비밀키입니다. 안전한 랜덤 문자열을 사용하세요.


### 3.4 GitLab 서버 등록
1.  **Jenkins 관리** > **시스템** 으로 이동합니다.

#### GitLab 설정 1 (GitLab)
2.  **GitLab** 섹션을 찾아 다음과 같이 설정합니다.
    - **Enable authentication for '/project' end-point**: 체크 ✓
    - **Connection name**: `gitlab-internal` (또는 GitLab 서버 식별 이름)
    - **GitLab host URL**: `https://gitlab.cnapcloud.com` (또는 GitLab 서버 URL)
    - **Credentials**: `gitlab-api-token` (GitLab API Token)

#### GitLab 설정 2 (GitLab Servers)
3.  **GitLab Servers** 섹션을 찾아 **Add GitLab Server** 를 클릭하고 다음과 같이 설정합니다.
    - **Display Name**: `gitlab-internal`
    - **Server URL**: `https://gitlab.cnapcloud.com`
    - **Credentials**: `gitlab-access-token` (GitLab Personal Access Token)
    - **Web Hook**
      - **Manage Web Hooks**: 체크 ✓
      - **Manage System Hooks**: 체크 ✓
      - **Secret Token**: `gitlab-webhook-token` (3.3에서 생성한 Secret text)

#### GitLab Merge Request Builder 설정
4.  **GitLab Merge Request Builder** 섹션을 찾아 다음과 같이 설정합니다.
    - **GitLab Host URL**: `https://gitlab.cnapcloud.com`

5.  **저장** 버튼을 클릭합니다.


### 3.5 Multibranch Pipeline 생성 (GitLab)
GitLab 저장소와 연동된 Multibranch Pipeline을 생성합니다.

#### 3.5.1 새로운 Item 생성
1.  Jenkins 대시보드에서 **새로운 Item** 을 클릭합니다.
2.  **Enter an item name**: 프로젝트 이름 입력 (예: `spring-msa-demo`)
3.  **Multibranch Pipeline** 을 선택하고 **OK** 를 클릭합니다.

#### 3.5.2 Branch Sources 설정
1.  **Branch Sources** 섹션에서 **Add source** > **GitLab Project** 를 선택합니다.
2.  다음과 같이 설정합니다
    - **Server**: `gitlab-internal` (3.4에서 등록한 서버)
    - **Checkout Credentials**: `gitlab-password` (3.3에서 생성한 Username/Password)
    - **Owner**: GitLab 그룹 또는 사용자명 (예: `msa`)
    - **Projects**: GitLab 프로젝트 경로 (예: `msa/spring-msa-demo`)

#### 3.5.3 Discover Branches 전략 설정
1.  **Behaviors** 섹션에서 **Add** > **Discover branches** 를 추가합니다.
2.  **Strategy**
    - `Only branches that are not also filed as MRs` (MR이 아닌 브랜치만 빌드)

#### 3.5.4 Discover Merge Requests 설정
1.  **Behaviors** 섹션에서 **Add** > **Discover merge requests from origin** 을 추가합니다.
2.  **Strategy**
    - `Merging the merge request with the current target branch revision` (MR을 머지한 상태로 빌드)

3.  **Behaviors** 섹션에서 **Add** > **Discover merge requests from forks** 를 추가합니다.
4.  **Strategy**
    - `Merging the merge request with the current target branch revision`
5.  **Trust**
    - `Trust Members`

#### 3.5.5 브랜치 필터 설정
1.  **Behaviors** 섹션에서 **Add** > **Filter by name (with wildcards)** 를 추가합니다.
2.  **Include**
    - `main` (메인 브랜치)
    - `MR-*` (Merge Request 브랜치)

#### 3.5.6 Webhook Listener 설정
1.  **Webhook Listener Conditions** 섹션에서:
    - **Always build pipeline on Open MR webhook**: 체크 ✓
    - **Always build pipeline on Re-Open MR webhook**: 체크 ✓

#### 3.5.7 Scan Triggers 설정
1.  **Scan Multibranch Pipeline Triggers** 섹션에서 다음과 같이 설정합니다.
    - **Periodically if not otherwise run**: 체크 ✓
    - **Interval**: `1 minute` 또는 원하는 간격 설정
2.  **저장** 버튼을 클릭합니다.

#### 3.5.8 특정 폴더 변경 시에만 빌드 (선택사항)
특정 디렉터리가 변경될 때만 빌드를 트리거하려면 다음과 같이 설정합니다.

1.  **Build strategies** 섹션에서 **Add** > **Build included regions strategy** 를 선택합니다.
2.  **Trigger builds for included regions**
    - `project/**` (project 폴더 변경 시에만 빌드)
    - 또는 원하는 경로 패턴 입력
3.  **저장** 버튼을 클릭합니다.

### 3.6 GitLab Webhook 설정
3.4에서 **Manage Web Hooks**를 체크한 경우, Multibranch Pipeline 생성 시 Webhook이 자동으로 등록됩니다. 이 섹션은 자동 등록이 실패하거나 수동으로 설정해야 하는 경우에만 참고하세요.

#### Webhook 자동 등록 확인
1.  GitLab 프로젝트 페이지로 이동합니다.
2.  **Settings** > **Webhooks** 로 이동합니다.
3.  Jenkins URL이 포함된 Webhook이 등록되어 있는지 확인합니다.

#### 수동 설정 (자동 등록 실패 시)
1.  GitLab 프로젝트 페이지에서 **Settings** > **Integrations** 로 이동합니다.
2.  **Jenkins** 통합을 선택하거나 추가합니다.
3.  다음과 같이 설정합니다.
    - **Trigger**: `Push`, `Merge request` 선택
    - **Jenkins server URL**: `https://jenkins.cnapcloud.com` (또는 Jenkins URL)
    - **SSL verification**: 체크 (HTTPS 사용 시)
    - **Project name**: `spring-msa-demo` (Jenkins에서 생성한 프로젝트 이름)
    - **Username**: `admin` (Jenkins 관리자 계정)
    - **Enter new password**: Jenkins 관리자 비밀번호
4.  **Test settings** 버튼을 눌러 연결을 확인합니다.
5.  **Save changes** 를 클릭합니다.

### 3.7 GitLab Outbound Requests 허용
GitLab이 내부 네트워크의 Jenkins에 요청을 보낼 수 있도록 설정합니다.

1.  GitLab 관리자 계정으로 로그인합니다.
2.  **Admin Area** > **Settings** > **Network** 로 이동합니다.
3.  **Outbound requests** 섹션을 확장합니다.
4.  다음 옵션을 체크합니다.
    - **Allow requests to the local network from webhooks and integrations**: 체크 ✓
    - **Allow requests to the local network from system hooks**: 체크 ✓
5.  **Local IP addresses and domain names that hooks and integrations can access** 필드에 Jenkins 도메인을 추가합니다.
    - `jenkins.cnapcloud.com`
    - 또는 Jenkins IP 주소
6.  **Save changes** 를 클릭합니다.

> **참고**: 외부 도메인을 사용하는 경우 GitLab이 해당 도메인에 접근 가능해야 합니다.  
> 내부 네트워크 구성 예: `jenkins.cnapcloud.com` → `192.168.0.75:80,443` → `192.168.64.7:80,443` (k8s ingress)

### 3.8 GitLab 연동 검증
1.  GitLab 저장소에 커밋을 푸시합니다.
2.  Jenkins에서 자동으로 빌드가 트리거되는지 확인합니다.
3.  GitLab 프로젝트의 **CI/CD** > **Pipelines** 에서 Jenkins 파이프라인 상태를 확인할 수 있습니다.
4.  Merge Request를 생성하여 MR 빌드가 트리거되는지 확인합니다.

---

## 4. Troubleshooting

### 4.1 GitHub 연결 실패
- **원인**: Personal Access Token 권한 부족 또는 만료
- **해결**
  - GitHub에서 토큰 권한 확인 (`repo`, `admin:repo_hook` 필요)
  - 토큰이 만료되지 않았는지 확인
  - Jenkins에서 **Test connection** 재시도

### 4.2 GitHub Webhook이 작동하지 않음
- **원인**: Webhook URL 오류 또는 네트워크 문제
- **해결**
  - GitHub Webhook 설정에서 `Recent Deliveries` 확인
  - Jenkins가 외부에서 접근 가능한지 확인
  - Jenkins 로그 확인:
    ```bash
    kubectl logs -n cicd <jenkins-pod-name>
    ```

### 4.3 GitLab 연결 실패
- **원인**: Access Token 권한 부족 또는 만료
- **해결**
  - GitLab에서 토큰 권한 확인 (`api`, `read_repository`, `write_repository` 필요)
  - 토큰이 만료되지 않았는지 확인
  - Jenkins에서 GitLab 서버 연결 테스트 재시도

### 4.4 GitLab Webhook이 작동하지 않음
- **원인**: Webhook URL 오류, 네트워크 문제 또는 Outbound requests 미허용
- **해결**
  - GitLab Integration 설정에서 **Test settings** 확인
  - GitLab Admin > Settings > Network에서 Outbound requests 허용 확인
  - Jenkins가 GitLab에서 접근 가능한지 확인 (내부 네트워크의 경우)
  - Jenkins 로그 확인:
    ```bash
    kubectl logs -n cicd <jenkins-pod-name>
    ```
