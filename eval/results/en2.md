# 평가 결과: en2

- 지어낸 영어 글 185개, 가릴 곳 744곳
- 탐지 모델: `Timu-code/hahoe-ko-pii-ner`, `Timu-code/hahoe-en-pii-ner`
- 값 밖까지 가린 글자: 규칙만 10자, 모델만 23자, 규칙+모델 13자
- 잘못 가린 종류: 이름 3, 계좌번호 2, 식별번호 2, 생년월일 1

| 방식 | 다 가림 | 일부만 가림 | 놓침 | 잘못 가림 |
|---|---:|---:|---:|---:|
| 규칙만 | 47.2% (351) | 3 | 390 | 1 |
| 모델만 | 96.6% (719) | 12 | 13 | 7 |
| 규칙+모델 | 97.8% (728) | 8 | 8 | 8 |

## 종류별

칸은 다 가린 곳 / 가릴 곳이다.

| 종류 | 가릴 곳 | 규칙만 | 모델만 | 규칙+모델 |
|---|---:|---:|---:|---:|
| 이름 (NAME) | 348 | 39/348 | 342/348 | 342/348 |
| 식별번호 (GENERIC_ID) | 63 | 39/63 | 60/63 | 60/63 |
| 이메일 (EMAIL) | 42 | 42/42 | 42/42 | 42/42 |
| 전화 (PHONE) | 41 | 40/41 | 40/41 | 40/41 |
| 아이디 (USER_ID) | 34 | 24/34 | 33/34 | 33/34 |
| 주소 (ADDRESS) | 32 | 30/32 | 32/32 | 32/32 |
| 생년월일 (BIRTHDATE) | 27 | 20/27 | 27/27 | 27/27 |
| 신분번호 (NATIONAL_ID) | 24 | 20/24 | 24/24 | 24/24 |
| 비밀정보 (SECRET) | 23 | 15/23 | 21/23 | 22/23 |
| 차량번호 (VEHICLE_NUMBER) | 19 | 12/19 | 19/19 | 19/19 |
| 계좌번호 (ACCOUNT_NUMBER) | 12 | 9/12 | 9/12 | 10/12 |
| IP (IP_ADDRESS) | 12 | 11/12 | 10/12 | 12/12 |
| 속성 (ATTRIBUTE) | 11 | 9/11 | 10/11 | 11/11 |
| 우편번호 (ZIPCODE) | 11 | 5/11 | 9/11 | 9/11 |
| 링크 (URL) | 10 | 9/10 | 8/10 | 10/10 |
| 여권번호 (PASSPORT) | 9 | 6/9 | 9/9 | 9/9 |
| 카드번호 (CARD_NUMBER) | 7 | 6/7 | 7/7 | 7/7 |
| 면허번호 (DRIVER_LICENSE) | 7 | 4/7 | 7/7 | 7/7 |
| 카드유효기간 (CARD_EXPIRY) | 6 | 5/6 | 6/6 | 6/6 |
| CVC (CVC) | 6 | 6/6 | 4/6 | 6/6 |

## 규칙+모델: 다 가리지 못한 곳

- `return-envelope` 우편번호 "5012": 놓침
- `payroll-reissue` 계좌번호 "9876 > 5432": 일부만 가림
- `callback-slip` 이름 "Nowak, Eliza": 일부만 가림
- `reception-slip` 식별번호 "0043817": 놓침
- `side-entrance` 이름 "Kilonzo, A. N.": 일부만 가림
- `renewal-loop` 이름 "Mthembu, Z.": 일부만 가림
- `transfer-call` 이름 "Al-Haddad, N.": 일부만 가림
- `locator-chat` 전화 "07700 900381": 일부만 가림
- `postcode-import` 식별번호 "C08041": 놓침
- `postcode-import` 식별번호 "C08256": 놓침
- `trivial-review` 이름 "Cork, Mina": 일부만 가림
- `trivial-review` 이름 "Cork, Theo": 일부만 가림
- `remote-home` 아이디 "will-build": 놓침
- `deposit-muddle` 계좌번호 "803 564 108": 놓침
- `router-in-the-hall` 비밀정보 "tinsel-ox-47-pond": 놓침
- `weekend-role` 우편번호 "97214": 놓침

## 규칙+모델: 잘못 가린 곳

- `renewal-loop` 계좌번호 "0192"
- `blank-date` 생년월일 "2024-09-14"
- `offline-seed` 식별번호 "HL-L2370DW"
- `missing-vowels` 이름 "sorozabal"
- `ferry-copy` 이름 "Ferry"
- `clubhouse-copy` 식별번호 "0742"
- `late-arrivals` 이름 "veggie"
- `address-amendment` 계좌번호 "4921"
