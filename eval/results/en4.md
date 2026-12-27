# 평가 결과: en4

- 지어낸 영어 글 120개, 가릴 곳 490곳
- 탐지 모델: `Timu-code/hahoe-ko-pii-ner`, `Timu-code/hahoe-en-pii-ner`
- 값 밖까지 가린 글자: 규칙만 9자, 모델만 17자, 규칙+모델 9자
- 잘못 가린 종류: 이름 3, 신분번호 1, 전화 1

| 방식 | 다 가림 | 일부만 가림 | 놓침 | 잘못 가림 |
|---|---:|---:|---:|---:|
| 규칙만 | 48.8% (239) | 6 | 245 | 2 |
| 모델만 | 97.1% (476) | 4 | 10 | 3 |
| 규칙+모델 | 98.4% (482) | 2 | 6 | 5 |

## 종류별

칸은 다 가린 곳 / 가릴 곳이다.

| 종류 | 가릴 곳 | 규칙만 | 모델만 | 규칙+모델 |
|---|---:|---:|---:|---:|
| 이름 (NAME) | 210 | 20/210 | 209/210 | 208/210 |
| 식별번호 (GENERIC_ID) | 49 | 29/49 | 48/49 | 48/49 |
| 전화 (PHONE) | 38 | 38/38 | 38/38 | 38/38 |
| 이메일 (EMAIL) | 30 | 30/30 | 30/30 | 30/30 |
| 아이디 (USER_ID) | 26 | 18/26 | 25/26 | 25/26 |
| 생년월일 (BIRTHDATE) | 18 | 16/18 | 17/18 | 16/18 |
| 주소 (ADDRESS) | 16 | 12/16 | 15/16 | 16/16 |
| 비밀정보 (SECRET) | 14 | 11/14 | 13/14 | 13/14 |
| 차량번호 (VEHICLE_NUMBER) | 14 | 10/14 | 14/14 | 14/14 |
| 신분번호 (NATIONAL_ID) | 11 | 9/11 | 11/11 | 11/11 |
| IP (IP_ADDRESS) | 10 | 7/10 | 9/10 | 10/10 |
| 우편번호 (ZIPCODE) | 10 | 6/10 | 10/10 | 10/10 |
| 계좌번호 (ACCOUNT_NUMBER) | 9 | 7/9 | 6/9 | 9/9 |
| 속성 (ATTRIBUTE) | 8 | 7/8 | 7/8 | 8/8 |
| 카드번호 (CARD_NUMBER) | 5 | 4/5 | 5/5 | 5/5 |
| 면허번호 (DRIVER_LICENSE) | 5 | 2/5 | 4/5 | 4/5 |
| 여권번호 (PASSPORT) | 5 | 5/5 | 5/5 | 5/5 |
| 카드유효기간 (CARD_EXPIRY) | 4 | 3/4 | 4/4 | 4/4 |
| CVC (CVC) | 4 | 3/4 | 2/4 | 4/4 |
| 링크 (URL) | 4 | 2/4 | 4/4 | 4/4 |

## 규칙+모델: 다 가리지 못한 곳

- `login-loop` 비밀정보 "M7PD-V2LF- 95QN": 놓침
- `fractions-again` 아이디 "priya.r_home": 놓침
- `birth-registration-correction` 생년월일 "6 May": 놓침
- `overtime-row` 식별번호 "004812": 놓침
- `preview-regression` 면허번호 "2847 61308": 놓침
- `shifted-columns` 생년월일 "15 Mar 2006": 일부만 가림
- `account-mapping` 이름 "Tan, Wei Lin": 일부만 가림
- `optional-fields` 이름 "J. Co": 놓침

## 규칙+모델: 잘못 가린 곳

- `release-snippet` 이름 "Jackson"
- `shifted-columns` 이름 "day"
- `clinical-preview` 이름 "field"
- `price-fixtures` 신분번호 "044-17-2024"
- `price-fixtures` 전화 "07700-900-243"
