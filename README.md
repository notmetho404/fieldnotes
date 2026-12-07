# FIELDNOTES

세계관 · 캐릭터 · 아이디어를 모아 두는 개인용 기록 앱. Windows(.exe)와 안드로이드(.apk)로 만들어요.
기록은 전부 **마크다운(.md) 파일**로 저장돼서, 앱이 없어도 메모장으로 열어 볼 수 있어요.

화면은 전 화면 배경 사진 위에 유리처럼 비치는 위젯이 놓이는 디자인이에요. 설정에서 **패널 스타일(불투명/반투명)**, **배경 이미지**, 테마(하늘·심해·우주)를 바꿀 수 있어요.

## 저장 구조

```
FIELDNOTES/                      ← Windows 기본 위치: 문서\FIELDNOTES (설정에서 바꿀 수 있어요)
├─ worlds/   국가경계현상관리원__w-xxxx.md      세계관 1개 = 파일 1개
├─ records/  딥홀의 발생과 귀환__r-xxxx.md      기록 1개 = 파일 1개 (설정 / 캐릭터 / 아이디어)
└─ _trash/   삭제한 파일이 여기로 옮겨져요 (복구하려면 worlds/ 또는 records/ 로 다시 옮기기)
```

기록 파일 예시:

```
---
id: r-mxbtyj9ip1fi
world: w-mxbtyj9a1b2c
type: character          # world | character | idea
title: 윤구월
tags: [센티넬, 핵심설정]
links: [r-mxbtyj9zzzz]    # 연결된 기록
fav: true
created: 2026-12-06T12:41:00.000Z
updated: 2026-12-06T12:50:00.000Z
---
본문은 여기에 자유롭게. (마크다운)
```

- 파일 이름은 제목이 바뀌면 자동으로 따라 바뀌어요. 앱은 파일 이름이 아니라 `id`로 기록을 구분해요.
- `id`가 있는 .md 파일을 `records/`에 직접 넣어도 앱이 읽어요.

## Windows .exe / 안드로이드 .apk 만들기 (GitHub Actions)

내 컴퓨터에 아무것도 깔 필요 없이 GitHub이 대신 빌드해 줘요.

1. GitHub에 새 저장소(비공개 추천)를 만들고 이 폴더의 내용을 올려요.
2. 저장소의 **Actions** 탭 → **build** → **Run workflow**.
3. 10~20분 뒤 실행 결과 화면 아래 **Artifacts**에서 내려받아요.
   - `FIELDNOTES-windows` → 안의 `.exe` 설치 파일 실행
   - `FIELDNOTES-android` → 안의 `.apk`를 폰으로 옮겨 설치 (설정에서 "출처를 알 수 없는 앱 설치" 허용 필요)

안드로이드는 개인용 디버그 키로 서명돼요(스토어 배포용 아님).

## 내 컴퓨터에서 개발 / 미리보기

```bash
npm install
npm run fonts       # 글꼴 파일을 src/fonts 로 복사 (최초 1회)
npm run preview     # 브라우저 미리보기: http://localhost:5173  (브라우저 저장소에 저장)
npm test            # 핵심 로직 검사 (저장·검색·연결·백업)
npm run dev         # 데스크톱 앱 실행 (Rust 설치 필요)
```

## 알아 둘 점

- **안드로이드 저장 위치**: 앱 전용 공간이라 폴더를 직접 고를 수 없고, 앱을 지우면 기록도 같이 지워져요. 정기적으로 설정 → 백업하기를 쓰세요.
- **PC ↔ 폰 옮기기**: 백업(zip)을 내보내고 다른 기기에서 불러오기. 같은 기록은 더 최근에 수정한 쪽이 남고, 지워지는 기록은 없어요.
- **Windows 저장 폴더 바꾸기**: 홈 폴더(사용자 폴더) 안의 폴더만 바로 쓸 수 있어요. 다른 드라이브는 지정할 수 있지만 앱을 다시 켜면 권한이 풀려 기본 폴더로 돌아갈 수 있어요(그럴 땐 설정에 안내가 떠요).
- 홈 화면 배경 사진은 `src/assets/README.txt` 참고 (없으면 CSS로 그린 배경이 나와요).

## 사진 출처
홈 화면 배경 사진은 Unsplash 사진을 크기에 맞게 잘라 압축한 것입니다. (`src/assets/`)
- 하늘: Daniel Ramirez / 심해: Ivan Bandura / 우주: Farzad Mohsenvand
- 다른 사진으로 바꾸려면 `hero-sky.jpg`, `hero-deep.jpg`, `hero-space.jpg` 이름으로 덮어쓰세요.
