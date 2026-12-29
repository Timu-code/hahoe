import type { Span } from '@hahoe/core';
import { describe, expect, it } from 'vitest';
import { createEnRuleDetector, rules, validators } from '../src/index';

const detector = createEnRuleDetector();
/** What the rules find, in the order of the text. Two of them may find the same value. */
const found = (text: string) =>
  [...new Set((detector.detect(text) as Span[]).filter((s) => s.source === 'rule').sort((a, b) => a.start - b.start).map((s) => `${s.type} ${text.slice(s.start, s.end)}`))];

describe('keys and heads', () => {
  it('say what their values are', () => {
    expect(found('operator_label: "Nomsa Dlamini"\nclosed_by: "tui.s"\nsort by: "Last Name"\npowered by: "Google Cloud"')).toEqual(['NAME Nomsa Dlamini', 'USER_ID tui.s']);
    expect(found('Mail me. Name on portal: Kavitha Rajan')).toEqual(['NAME Kavitha Rajan']);
    expect(found('Staff | Payee | Start\nMira Oduya | Teo Lind | Monday')).toEqual(['NAME Mira Oduya', 'NAME Teo Lind']);
  });

  it('say something of a card only beside one', () => {
    expect(found('{"pan": "4111111111111111", "expires": "04/29", "check": "618"}')).toEqual(['CARD_NUMBER 4111111111111111', 'CARD_EXPIRY 04/29', 'CVC 618']);
    expect(found('{"version": 3, "expires": "04/29", "check": "618"}')).toEqual([]);
  });

  it('stand in the contacts of a phone', () => {
    expect(found('BEGIN:VCARD\nFN:Seo Min-ji\nN:Seo;Min-ji;;;\nADR;TYPE=home:;;3 Quay Street;Westport;;;\nEND:VCARD')).toEqual(['NAME Seo Min-ji', 'NAME Seo', 'NAME Min-ji', 'ADDRESS 3 Quay Street;Westport']);
  });
});

describe('rules', () => {
  it('has patterns that compile, ids that are used once and validators that exist', () => {
    for (const r of rules) {
      expect(() => new RegExp(r.pattern, `gu${r.flags ?? ''}`), r.id).not.toThrow();
      if (r.validate) expect(validators[r.validate], r.id).toBeTypeOf('function');
    }
    expect(new Set(rules.map((r) => r.id)).size).toBe(rules.length);
  });

  it.each([
    ['my SSN is 219-09-9999', 'NATIONAL_ID 219-09-9999'],
    ['NI number: QQ 12 34 56 C', 'NATIONAL_ID QQ 12 34 56 C'],
    ['call (312) 555-0148 after six', 'PHONE (312) 555-0148'],
    ['direct line (480) 555-0155 ext. 12.', 'PHONE (480) 555-0155 ext. 12'],
    ['mobile 07700 900142', 'PHONE 07700 900142'],
    ['ring +64 21 555 0133 instead', 'PHONE +64 21 555 0133'],
    ['1 07700 900141\n2 0044 7700 900142', 'PHONE 0044 7700 900142'],
    ['mail jo.bell@example.com', 'EMAIL jo.bell@example.com'],
    ['IBAN GB82 WEST 1234 5698 7654 32', 'ACCOUNT_NUMBER GB82 WEST 1234 5698 7654 32'],
    ['card 4111 1111 1111 1111', 'CARD_NUMBER 4111 1111 1111 1111'],
    ['back three 681', 'CVC 681'],
    ['Someone wrote 637 in the verification field', 'CVC 637'],
    ['DOB: 17 March\n2009', 'BIRTHDATE 17 March\n2009'],
    ['Passport No. L90731682', 'PASSPORT L90731682'],
    ['VIN 1M8GDM9AXKP042788', 'VEHICLE_NUMBER 1M8GDM9AXKP042788'],
    ['the van was 241-D-68429', 'VEHICLE_NUMBER 241-D-68429'],
    ['the wifi password is saltmarsh2024', 'SECRET saltmarsh2024'],
    ['the garage opens with 1627, then press enter', 'SECRET 1627'],
    ['The recovery code you sent was 882 104.', 'SECRET 882 104'],
    ['see https://example.org/people/grace-cooper.', 'URL https://example.org/people/grace-cooper'],
    ['linkedin.com/in/grace-cooper', 'URL linkedin.com/in/grace-cooper'],
    ['read https://x.com/gracecooper/status/18342207.', 'URL https://x.com/gracecooper/status/18342207'],
    ['https://www.facebook.com/grace%2Ecooper/about', 'URL https://www.facebook.com/grace%2Ecooper/about'],
    ['paypal.me/gcooper/25', 'URL paypal.me/gcooper/25'],
    ['Have you seen instagram.com/grace.cooper/reels/?', 'URL instagram.com/grace.cooper/reels/'],
    ['x.com/gracecooper/status/18342207?s=20, she wrote', 'URL x.com/gracecooper/status/18342207?s=20'],
    ['blood type: O negative', 'ATTRIBUTE O negative'],
    ['DB_USER=app_writer', 'USER_ID app_writer'],
    ['signing in as nia_checkout', 'USER_ID nia_checkout'],
    ['Key safe 3-8-0-6 by the bins', 'SECRET 3-8-0-6'],
    ['the back gate code 4719 again', 'SECRET 4719'],
    ['The shed code has gone back to 5028.', 'SECRET 5028'],
    ['The temporary staging key was stg_Qx84m3vL7kN2f6wJ9a.', 'SECRET stg_Qx84m3vL7kN2f6wJ9a'],
    ['The old white van ZQJ 716 is ours', 'VEHICLE_NUMBER ZQJ 716'],
    ['parked TN 04 QX 7042 outside', 'VEHICLE_NUMBER TN 04 QX 7042'],
    ['licence TN-04 20210043867', 'DRIVER_LICENSE TN-04 20210043867'],
    ['They asked for my religion and I put Sikh.', 'ATTRIBUTE Sikh'],
    ['Paolo\t1997-05-14\tO−', 'ATTRIBUTE O−'],
    ["write to liam.o'connor@example.ie today", "EMAIL liam.o'connor@example.ie"],
    ['lookup failed for MRN-662318', 'GENERIC_ID MRN-662318'],
    ['electricity account, ref. MPRN 95673473145', 'GENERIC_ID 95673473145'],
    ['from "Ferdinand" <sip:01413148378@203.0.113.7>', 'PHONE 01413148378'],
    ['-- Executing [01240454445@from-trunk:1] Answer', 'PHONE 01240454445'],
    ['he turned 16 on the 2nd of April, and he tells everyone', 'BIRTHDATE 2nd of April'],
    ['his mother is 70 on the 19th of November', 'BIRTHDATE 19th of November'],
    ['my pin for the gym locker is 2290', 'SECRET 2290'],
    ['username janet_6665 password iMSs(GZR7maoc)+ privilege 15', 'SECRET iMSs(GZR7maoc)+'],
    ['blood group B- since birth', 'ATTRIBUTE B-'],
    ['coeliac | Medicare 8911 76106 5 | parent', 'NATIONAL_ID 8911 76106 5'],
    ['The value is GB82 WEST 1234\n5698 7654 32. The paper', 'ACCOUNT_NUMBER GB82 WEST 1234\n5698 7654 32'],
    ['the lookup issue for MRN-662318 is closed', 'GENERIC_ID MRN-662318'],
    ['the combination to the bike lock is 4412', 'SECRET 4412'],
    ['Address: 1411 Heather Glen\nAsheville, NC 28801', 'ADDRESS 1411 Heather Glen\nAsheville, NC 28801'],
  ])('finds the value in %j', (text, value) => {
    expect(found(text)).toContain(value);
  });

  it.each([
    'order 772401 and invoice 40218',
    'tracking number 0061 4410 9030',
    'meter 5512 0044 7700 9001',
    'Tax code: 1257L',
    'the show opens with 2000 dancers',
    'released on 2024-05-17 as version 4.18.2',
    'https://example.org/users/new and https://github.com/features',
    'https://x.com/i/status/18342207 and https://www.instagram.com/p/Cx1/',
    'the password is reset every month',
    'a positive test and a negative result',
    'he scored 100 on page 12 of chapter 3',
    'card 4111 1111 1111 1112',
    'Password Reset Request',
    'the password has changed since then',
    'part A- and part B+ of the plan',
    'the truck was 300 kg over',
    'last login: November 8th, 2020',
    'follow the password-reset link',
    'the login is mine, he logged in with entity id 412',
    'a chair at the old building on Duke Street',
    'Day 5 Poon Hill, up at four',
    'Quantity on Hand: 250, Reorder Point: 50',
    'Full Name: Not Specified',
    'Swimming, group B - first lane',
    'the password reset(url=abc) call',
    'apiKey = newApiKey;',
    'user_password = hashed_password',
    'the shop is on the 2nd of April street plan',
    "name = 'jo' and mail = 'at@home'",
  ])('finds nothing of anybody in %j', (text) => {
    expect(found(text)).toEqual([]);
  });

  it.each([
    ['a link', `github.com/${'a'.repeat(60_000)}/repo`],
    ['spaces after a key', `password: ${' '.repeat(60_000)}`],
    ['a page under a profile', `x.com/i/status/${'a.'.repeat(30_000)}`],
  ])('takes little time for %s without end', (_, text) => {
    const start = performance.now();
    expect(found(text)).toEqual([]);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe('fields', () => {
  it('reads what the heads of a table and the keys of a record say', () => {
    expect(found('Name\tStaff no\tOrder\nMira Oduya\t20418\t20419\nTeo Lind\t20425\t20426')).toEqual(['NAME Mira Oduya', 'GENERIC_ID 20418', 'NAME Teo Lind', 'GENERIC_ID 20425']);
    expect(found('{"firstName": "Mira", "orderId": "20419", "date_of_birth": "1991-04-02"}')).toEqual(['NAME Mira', 'BIRTHDATE 1991-04-02']);
    expect(found("INSERT INTO users (full_name, city) VALUES ('Mira Oduya', 'Leeds');")).toEqual(['NAME Mira Oduya']);
  });

  it('leaves the names of columns, empty cells and things alone', () => {
    expect(found('Name: \nPhone: n/a\nProduct name: Oak table\nStatus: open')).toEqual([]);
    expect(found('owner | full_name | user | card_no')).toEqual([]);
  });

  it('reads a record whose keys stand in the first of two columns', () => {
    const record = 'surname\tLomidze\nemp #\tHP-0394603\nstatus\toverdue\nroom\t342\nqty\t82';
    expect(found(record).filter((v) => /status|room|qty/.test(v))).toEqual([]);
    expect(found('Name\tRole\nMira Oduya\tManager\nTeo Lind\tDriver')).toEqual(['NAME Mira Oduya', 'NAME Teo Lind']);
  });

  it('goes on with an address on the next line, and stays in its cell in a table', () => {
    expect(found('Address: 6080 Hawthorn Close\nMadison, WI 53703\nPhone: 608 555 0114')).toEqual(['ADDRESS 6080 Hawthorn Close\nMadison, WI 53703', 'PHONE 608 555 0114']);
    expect(found('Address: 12 High Street\nStatus: open')).toEqual(['ADDRESS 12 High Street']);
    expect(found('Address: 12 High Street\nShop hours\n# Notes')).toEqual(['ADDRESS 12 High Street']);
    expect(found('Name,Street,Town,Postcode\nMira Oduya,12 High Street,Leeds,LS1 4AB\nTeo Lind,8 Low Road,York,YO1 7HH')).toContain('ADDRESS 12 High Street');
  });

  it('keeps the last head of a table apart from the first cell under it', () => {
    expect(found('My username is:\nmkhan42')).toEqual(['USER_ID mkhan42']);
    expect(found('Staff no.\tName\tLocker\tDoor PIN\nEMP-20418\tPriya Raman\tL-7\t7719')).toEqual(expect.arrayContaining(['GENERIC_ID EMP-20418', 'SECRET 7719']));
    expect(found('Staff no.\tName\tLocker\tDoor PIN\nEMP-20418\tPriya Raman\tL-7\t7719')).not.toContain('SECRET EMP-20418');
    expect(found('asset,serial,user\nLAP-3308,5CG3308XQ,fnwosu')).not.toContain('USER_ID LAP-3308');
  });
});

describe('passwords and ids', () => {
  it.each([
    ['Password: "Blue lake 1739"', ['SECRET Blue lake 1739']],
    ["The wifi password is 'Blue lake 1739'.", ['SECRET Blue lake 1739']],
    ['Passphrase: "correct horse battery staple"', ['SECRET correct horse battery staple']],
    ['"password": "must be 8 characters"', []],
    ['password: "is required"', []],
  ])('reads a password in quotes whole: %s', (text, expected) => {
    expect(found(text)).toEqual(expected);
  });

  it('finds ids of six and eight digits in a column, which may look like days', () => {
    for (const id of ['10001', '100001', '1000001', '10000001']) expect(found(`Employee ID,Department\n${id},Sales`), id).toEqual([`GENERIC_ID ${id}`]);
  });

  it('is done with a long run of digits at once', () => {
    const start = performance.now();
    found(`id: ${'1'.repeat(100)}x`);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
