---
title: "Known Issues"
sidebar_position: 9
---

## 로그인 OTP 오입력이 BruteForceProtector에 개별 집계되지 않음 (의도된 설계)

**확인일**: 2026-08-06 (컨테이너 환경 테스트) / **결정일**: 2026-08-06

**현상**: 패스워드 오입력은 Keycloak 기본 `BruteForceProtector`(계정 단위 잠금)에 정상 집계되지만,
로그인 OTP 코드 오입력은 집계되지 않는다. `Errors.INVALID_USER_CREDENTIALS` 이벤트는 남지만
계정 잠금 카운터는 올라가지 않는다.

**원인**: Keycloak `DefaultAuthenticationFlow.processResult()`는 authenticator 결과 상태가
`FAILED` 또는 `FAILURE_CHALLENGE`일 때만 `AuthenticationProcessor.logFailure()`
(-> `BruteForceProtector.failedLogin()`)를 호출한다. 단순 `CHALLENGE` 상태(에러와 함께 같은
폼을 다시 보여주는 것)는 이 경로를 타지 않는다. Keycloak 25.0.6 소스 및 26.5.2 jar 바이트코드
(`javap` tableswitch 분석)로 양쪽 다 동일하게 확인했다.

`OtpAuthenticator.action()`의 `execution.isRequired()` 오입력 분기는
인증 흐름 재시작을 막기 위해 의도적으로 `context.challenge()`만 호출하고
`context.failureChallenge()`는 타지 않는다. 그 결과 오입력마다 `BruteForceProtector`
카운터가 오르지 않는다.

자체 `RateLimitService` 예산이 소진돼 `OtpAuthenticator.failOnRateLimit()`이 실행되는 시점에는
`BruteForceProtector.failedLogin()`을 직접 호출하므로 그때만 `BruteForceProtector`에 신호가 1회 간다
(오입력 횟수가 아니라 "락 이벤트" 1건). 예전에는 `context.failureChallenge()`가 이 신호를 보냈고,
락이 걸리면 오류 페이지로 흐름을 끝냈다. 지금은 잠긴 OTP 화면에 머물면서(plan 30 Phase 03)
같은 신호를 직접 보낸다.

**영향**: 계정 단위(3계층) 방어는 개별 오입력이 아니라 "OTP 채널 락 이벤트"(자체 rate limit
소진) 단위로만 동작한다.

**결정: 코드 수정 없이 현행 유지.** `BruteForceProtector`의 `failureFactor`는 realm 전체가
공유하는 단일 카운터라 비밀번호와 OTP 실패가 같은 버킷에 쌓인다. 비밀번호는 오타율이 낮아
그 임계치가 맞지만 OTP는 숫자 코드 특성상 오타율이 구조적으로 더 높으므로, 오입력마다
`failedLogin()`을 직접 호출하면 두 실패 유형이 합산되어 계정(비밀번호 포함)이 조기에 잠기는
오탐이 늘어난다 — 개선이 아니라 퇴보다.

검토한 대안:

- 오입력마다 `BruteForceProtector.failedLogin()` 직접 호출 -- 기각 (위 이유)
- 실패 유형별 가중치 적용 -- Keycloak `BruteForceProtector` API에 가중치 개념이 없어 자체 SPI
  구현이 필요, 사실상 `RateLimitService`를 다시 만드는 것과 같음
- realm `failureFactor`를 완화해 같이 사용 -- 비밀번호 쪽 방어력을 낮추는 트레이드오프라 더 나쁨

개별 오타는 OTP 전용 예산(5회/30분, `RateLimitService`)이 흡수하고, OTP 채널이 반복적으로
락에 걸릴 정도로 심각한 공격만 채널 락 이벤트를 통해 계정 단위 카운터에 얹히는 현재 동작이
두 방어선의 임계치 성격을 섞지 않는 합리적인 설계로 판단한다.

관련 계획 문서: [.claude/plan/14-login-otp-rate-limit.md](https://github.com/cnapcloud/keycloak-extension-spi/blob/main/.claude/plan/14-login-otp-rate-limit.md)
