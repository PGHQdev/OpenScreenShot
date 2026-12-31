---
title: 명령줄에서 웹사이트 스크린샷 찍기
description: OpenScreenShot CLI로 고정 뷰포트, 전체 페이지 캡처, stdout 바이너리 출력으로 PNG 스크린샷을 저장하세요.
audience: developers
order: 4
published: 2026-09-18
updated: 2026-12-31
---

OpenScreenShot CLI는 로컬에 설치된 Chrome 호환 브라우저를 사용해 웹페이지를 PNG로 캡처합니다. 브라우저 확장 프로그램과는 별개의 패키지입니다. Node.js, pnpm, Chrome이 설치되어 있다면 다음을 실행하세요.

```sh
pnpm dlx openscreenshot shot https://example.com --out screenshot.png --full
```

이 명령은 별도의 헤드리스 브라우저를 시작해 URL로 이동하고, 이미지를 기록한 뒤 브라우저를 닫습니다. 평소 사용하는 브라우저의 탭이나 로그인된 프로필에는 연결하지 않습니다.

## 뷰포트를 명시적으로 설정하기

뷰포트 스크린샷을 찍으려면 `--full`을 빼세요. 너비 기본값은 1280픽셀, 높이 기본값은 800픽셀입니다. 레이아웃에 특정 크기가 필요하다면 둘 다 지정하세요.

```sh
pnpm dlx openscreenshot shot https://example.com --out desktop.png --width 1440 --height 900
pnpm dlx openscreenshot shot https://example.com --out narrow.png --width 390 --height 844
```

너비는 200부터 3840까지, 높이는 200부터 2160까지의 정수를 받습니다. 좁은 뷰포트는 해당 너비에서 반응형 레이아웃을 테스트합니다. 휴대폰의 터치 입력, 기기 픽셀 비율, 모바일 브라우저를 에뮬레이션하지는 않습니다. CLI는 데스크톱 사용자 에이전트를 사용합니다.

뷰포트 밖까지 캡처하려면 `--full`을 추가하세요. 헤드리스 브라우저의 전체 페이지 캡처는 확장 프로그램의 스크롤 후 이어 붙이는 방식과 다릅니다. 모든 동적 페이지가 두 방식에서 똑같이 보인다고 가정하지 마세요.

## 파일로 저장하거나 stdout으로 출력하기

`--out` 없이 실행하면 현재 디렉터리에 `screenshot.png`를 기록합니다. 결과물을 쉽게 구분할 수 있도록 파일 이름을 명시하세요. 출력할 상위 디렉터리는 명령을 실행하기 전에 만들어 두세요.

`--out -`는 PNG 바이트를 stdout으로 출력합니다.

```sh
pnpm dlx openscreenshot shot https://example.com --out - > screenshot.png
```

바이너리를 안전하게 다루는 리디렉션을 사용하세요. 로컬 캡처는 항상 PNG를 만듭니다. 출력 이름을 `capture.jpg`나 `capture.pdf`로 지정해도 형식이 변환되지 않습니다. 주석이 달린 이미지나 PDF 출력이 필요하다면 [확장 프로그램 편집기](/ko/docs/#export)를 사용하세요. CLI에서 다른 형식이 필요하면 아래 설명처럼 `--api`와 `--format`을 사용하세요.

## 저장하기 전에 가리기

세 가지 플래그는 스크린샷을 찍기 전에 페이지 안의 데이터를 검은 상자로 덮습니다. 따라서 가리기 전의 픽셀은 PNG에 담기지 않습니다. 대상을 더 추가하려면 각 플래그를 반복하세요.

```sh
pnpm dlx openscreenshot shot https://example.com --out safe.png \
  --redact "#account-menu" --redact-pattern email,secret --redact-rect 0,0,200,40
```

`--redact`는 CSS 선택자와 일치하는 각 요소를 모든 자식 요소와 함께 덮습니다. `--redact-pattern`은 `email`, `phone`(9자리부터 15자리까지의 숫자), `secret`(일반적인 API 키와 토큰 형태, 긴 해시)과 일치하는 텍스트와 양식 값을 덮습니다. `--redact-rect x,y,w,h`는 출력 이미지의 픽셀 단위 사각형을 덮습니다. 캔버스, 이미지, 교차 출처 iframe에는 이 플래그를 사용하세요.

선택자와 일치하는 요소가 없거나, 사각형이 이미지 밖에 있거나, 캡처 중에 페이지가 대상을 움직이면 캡처는 종료 코드 1로 실패하고 파일을 기록하지 않습니다. 패턴은 여러 요소로 나뉜 텍스트나 이미지로 그려진 텍스트를 놓칠 수 있으므로, 공유하기 전에 PNG를 확인하세요.

## OpenScreenShot API에서 렌더링하기

[OpenScreenShot API](https://openscreenshot.app/api)는 선택 사항인 호스팅 스크린샷 API입니다. `--api`를 사용하면 페이지가 OpenScreenShot 서버에서 렌더링되므로 컴퓨터에 Chrome이 없어도 됩니다. 기본값은 여전히 로컬 모드이며 계정이 필요하지 않습니다.

먼저 한 번 로그인하세요.

```sh
pnpm dlx openscreenshot auth login
```

명령은 `ABCD-EFGH` 같은 코드를 보여 주고 브라우저에서 `https://openscreenshot.app/api/device`를 엽니다. OpenScreenShot이 이메일로 보낸 코드로 로그인한 다음 코드를 승인하세요. CLI는 API 키를 `~/.openscreenshot.json`에 저장합니다.

그다음 캡처에 `--api`를 추가하세요.

```sh
pnpm dlx openscreenshot shot https://example.com --out page.png --full --api
pnpm dlx openscreenshot shot https://example.com --out page.pdf --api --format pdf
```

`--api`를 사용하면 `--format`에 `png`, `jpeg`, `webp`, `pdf`, `html`, `markdown`을 지정할 수 있습니다. `--full`, `--width`, `--height`는 로컬 모드와 같이 동작합니다. CLI는 API 키를 `--key osc_live_…`, 환경 변수 `OPENSCREENSHOT_API_KEY`, `auth login`이 저장한 키 순서로 찾습니다. 다른 기본 URL을 쓰려면 `--api <url>` 또는 `OPENSCREENSHOT_API_URL`을 지정하세요.

가리기 플래그도 `--api`와 함께 동작합니다. OpenScreenShot 서버는 이미지를 반환하기 전에 검은 상자를 그립니다. 가리기에는 PNG 출력이 필요하며, 아무 요소와도 일치하지 않는 선택자가 있으면 캡처가 실패하고 이미지가 나오지 않습니다.

API 모드에서는 URL과 옵션이 OpenScreenShot API로 전송되고, 페이지는 OpenScreenShot 서버에서 렌더링됩니다. [API 개인정보 처리방침](https://openscreenshot.app/api/privacy)을 참고하세요. 로컬 모드는 OpenScreenShot에 아무것도 보내지 않습니다. 무료 플랜은 카드 없이 월 100회 캡처를 제공하며, 실패한 캡처에는 요금이 붙지 않습니다. 다른 플랜은 [요금 페이지](https://openscreenshot.app/api/pricing)에, 모든 옵션은 [API 문서](https://openscreenshot.app/api/docs)에 있습니다.

## 자주 발생하는 실패 해결하기

Chrome을 찾을 수 없다면 Chrome을 설치하거나 `CHROME_PATH`를 브라우저 실행 파일로 설정하세요. 예를 들어 Chromium이 다음 경로에 설치된 Linux 시스템에서는 이렇게 실행합니다.

```sh
CHROME_PATH=/usr/bin/chromium pnpm dlx openscreenshot shot https://example.com --out screenshot.png
```

페이지 이동은 30초 제한 시간으로 `networkidle2`를 기다립니다. 현재 명령에는 사용자 지정 대기, 선택자 대기, 쿠키, 로그인 옵션이 없습니다. 캡처에 성공했다고 해서 애플리케이션이 제대로 로드되었다는 뜻도 아닙니다. PNG에 오류 페이지, 로딩 상태, 누락된 리소스가 없는지 확인하세요.

종료 코드 0은 캡처 명령이 완료되었음을, 1은 캡처 실패를, 2는 잘못된 사용법이나 유효성 검사에 걸린 인수를 뜻합니다. 명령을 연결할 때 이 코드를 사용하고, 그다음 이미지 자체를 검토하세요.

반복 가능한 결과물이 필요하다면 [CI 캡처 가이드](/ko/blog/screenshots-for-ci/)를 읽어 보세요. 에이전트가 주도하는 작업 흐름은 [MCP 설정 가이드](/ko/blog/screenshot-mcp-server/)를 참고하세요. 사용 가능한 플래그는 [CLI 소스](https://github.com/pghqdev/OpenScreenShot/tree/main/mcp/src)가 기준입니다.
