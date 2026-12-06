import type { Span } from '@hahoe/core';
import { describe, expect, it } from 'vitest';
import { brnChecksum, createKoRuleDetector, ipv4, luhn, rrnChecksum } from '../src/index';

// 시험용 번호. 체크섬만 맞춘 가짜 값이다.
const RRN = '900101-1234568';
const BRN = '123-45-67891';
const CARD = '4111-1111-1111-1111';

describe('검증 함수', () => {
  it('주민등록번호 체크섬', () => {
    expect(rrnChecksum(RRN)).toBe(true);
    expect(rrnChecksum('900101-1234567')).toBe(false);
  });
  it('사업자등록번호 체크섬', () => {
    expect(brnChecksum(BRN)).toBe(true);
    expect(brnChecksum('123-45-67890')).toBe(false);
  });
  it('Luhn', () => {
    expect(luhn(CARD)).toBe(true);
    expect(luhn('4111-1111-1111-1112')).toBe(false);
  });
  it('IPv4', () => {
    expect(ipv4('192.168.0.1')).toBe(true);
    expect(ipv4('999.1.1.1')).toBe(false);
  });
});

const detector = createKoRuleDetector();
const found = (text: string) =>
  (detector.detect(text) as Span[]).map((s) => ({
    type: s.type,
    value: text.slice(s.start, s.end),
    score: s.score,
  }));

describe('한국어 규칙', () => {
  it.each([
    ['주민번호 ' + RRN + ' 입니다', 'RRN', RRN],
    ['번호는 9001011234568이고', 'RRN', '9001011234568'],
    ['외국인 900101-5234567', 'ALIEN_ID', '900101-5234567'],
    ['연락처 010-1234-5678로', 'PHONE', '010-1234-5678'],
    ['휴대폰 01012345678', 'PHONE', '01012345678'],
    ['사무실 02-123-4567', 'PHONE', '02-123-4567'],
    ['메일 kim.minsu+test@example.co.kr 로', 'EMAIL', 'kim.minsu+test@example.co.kr'],
    ['카드 ' + CARD + ' 결제', 'CARD_NUMBER', CARD],
    ['사업자 ' + BRN, 'BRN', BRN],
    ['국민은행 123456-78-901234로 입금', 'ACCOUNT_NUMBER', '123456-78-901234'],
    ['면허 11-12-123456-12', 'DRIVER_LICENSE', '11-12-123456-12'],
    ['여권번호 M123A4567', 'PASSPORT', 'M123A4567'],
    ['서버 192.168.10.24 접속', 'IP_ADDRESS', '192.168.10.24'],
    ['차량 12가 3456 출차', 'VEHICLE_NUMBER', '12가 3456'],
    ['성명: 김서연, 학년: 2', 'NAME', '김서연'],
    ['생년월일: 1990. 1. 1.', 'BIRTHDATE', '1990. 1. 1.'],
  ])('%s → %s', (text, type, value) => {
    expect(found(text)).toContainEqual(expect.objectContaining({ type, value }));
  });

  it('하이픈 있는 주민번호는 체크섬이 틀려도 낮은 점수로 남긴다(2020년 10월 이후 번호)', () => {
    const [r] = found('900101-3234567');
    expect(r).toMatchObject({ type: 'RRN', score: 0.8 });
  });

  it.each([
    ['체크섬이 틀린 13자리', '주문번호 9001011234567'],
    ['Luhn이 틀린 카드 꼴', '코드 4111-1111-1111-1112'],
    ['계좌 낱말이 없는 숫자', '문서번호 123456-78-901234'],
    ['여권 낱말이 없는 제품 코드', '모델 M123A4567 재고'],
    ['단위가 붙은 수', '15주 1000원'],
    ['쌍점 없는 라벨', '담당자 변경 요청'],
    ['날짜', '2024-01-15 회의'],
  ])('잡지 않는다: %s', (_, text) => {
    expect(found(text)).toEqual([]);
  });
});
