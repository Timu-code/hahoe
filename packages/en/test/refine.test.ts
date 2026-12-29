import type { Span } from '@hahoe/core';
import { describe, expect, it } from 'vitest';
import { refineEnglishSpans } from '../src/index';

/** What the clean-up makes of finds of the model, given as the kind and the part of the text that the model saw */
function refined(text: string, ...finds: readonly (readonly [type: string, part: string, score?: number])[]) {
  let from = 0;
  const spans = finds.map(([type, part, score = 0.9]): Span => {
    const start = text.indexOf(part, from);
    if (start < 0) throw new Error(`${part} is not in the text after ${from}`);
    from = start + part.length;
    return { start, end: from, type, source: 'model', score };
  });
  // The kinds that a user turns on have tests of their own (aside.test.ts)
  const out = refineEnglishSpans(text, spans).filter((s) => !s.aside);
  for (let i = 1; i < out.length; i++) expect(out[i]!.start).toBeGreaterThanOrEqual(out[i - 1]!.end);
  return out.map((s) => `${s.type} ${text.slice(s.start, s.end)}`);
}

describe('names', () => {
  it('go to the edges of their words', () => {
    expect(refined("Ask Orla O'Brien's sister", ['NAME', 'Orla O'], ['NAME', 'Brien'])).toEqual(["NAME Orla O'Brien"]);
    expect(refined('The Sarah-approved plan', ['NAME', 'Sarah-approved'])).toEqual(['NAME Sarah']);
  });

  it('take their initials and particles', () => {
    expect(refined('from M. Naidoo and Cheska de la Peña', ['NAME', 'Naidoo'], ['NAME', 'Cheska'], ['NAME', 'Peña'])).toEqual(['NAME M. Naidoo', 'NAME Cheska de la Peña']);
    expect(refined('Al-Haddad, N. sits at table 9', ['NAME', 'Al-Haddad'], ['NAME', 'N'])).toEqual(['NAME Al-Haddad, N.']);
  });

  it('stay two where two people stand', () => {
    expect(refined('John and Y. Hughes came', ['NAME', 'John'], ['NAME', 'Hughes'])).toEqual(['NAME John', 'NAME Y. Hughes']);
    expect(refined('I asked Sarah, James and Priya.', ['NAME', 'Sarah'], ['NAME', 'James'], ['NAME', 'Priya'])).toEqual(['NAME Sarah', 'NAME James', 'NAME Priya']);
  });

  it('are no greetings, and no words in small letters where names have capital ones', () => {
    expect(refined('Hi Grace. The river was high.', ['NAME', 'Hi'], ['NAME', 'Grace'])).toEqual(['NAME Grace']);
    expect(refined('Hello. The harmony was good. Fine.', ['NAME', 'harmony'])).toEqual([]);
    expect(refined('hey can you ask priya about it', ['NAME', 'priya'])).toEqual(['NAME priya']);
  });

  it('take the last name that ends their line or cell', () => {
    expect(refined('Name on portal: Kavitha Rajan\nPaid', ['NAME', 'Kavitha'])).toEqual(['NAME Kavitha Rajan']);
    expect(refined('Ask Kavitha Tomorrow is fine', ['NAME', 'Kavitha'])).toEqual(['NAME Kavitha']);
    expect(refined('10:30  Hafsa Bakare  pantry\nHafsa can cover', ['NAME', 'Hafsa Bakare'.slice(20)], ['NAME', 'Hafsa can'.slice(0, 5)])).toContain('NAME Hafsa Bakare');
  });

  it('count in small letters where their own line is written without capital ones', () => {
    const chat = 'Please read this first. Thanks.\nhey krishna, yaz and me are at the lake til sunday';
    expect(refined(chat, ['NAME', 'krishna'], ['NAME', 'yaz'])).toEqual(['NAME krishna', 'NAME yaz']);
    expect(refined('Run this. It works.\nconst user = await redis.find(hope)', ['NAME', 'redis'], ['NAME', 'hope'])).toEqual([]);
  });

  it('count in small letters anywhere once the model is sure, and as somebody after a title', () => {
    expect(refined('But keep in mind that trump said so. Yes.', ['NAME', 'trump', 0.99])).toEqual(['NAME trump']);
    expect(refined('Good morning Mr. Slack. Slack is down.', ['NAME', 'Slack'])).toEqual(['NAME Slack']);
    expect(refined('Call after 4 please. Jun said to bring it. Due 4 Jun.', ['NAME', 'Jun', 0.99], ['NAME', 'Jun', 0.99])).toEqual(['NAME Jun']);
  });

  it('that are words too are somebody with a capital letter inside a sentence', () => {
    expect(refined('What will Will ask? Nobody knows.')).toEqual(['NAME Will']);
    expect(refined('In attendance Will Carmichael and May Chen.', ['NAME', 'Carmichael'])).toEqual(['NAME Will Carmichael']);
    expect(refined('How to Mark Tests. We hope to mark them soon. Grace period is over.')).toEqual([]);
  });

  it('take the short form of Maria and Mohammed that stands before them', () => {
    expect(refined('It says Ma. Cristina Reyes and Md. Rahman', ['NAME', 'Cristina Reyes'], ['NAME', 'Rahman'])).toEqual(['NAME Ma. Cristina Reyes', 'NAME Md. Rahman']);
  });

  it('are no packages and no parts of a paper', () => {
    expect(refined('Mako==1.3.5 is old, says Mako', ['NAME', 'Mako'])).toEqual([]);
    expect(refined('Table for Section B, by Mira', ['NAME', 'Section B'], ['NAME', 'Mira'])).toEqual(['NAME Mira']);
    expect(refined('The ED has no lead. Ed knows.', ['NAME', 'ED'], ['NAME', 'Ed'])).toEqual(['NAME Ed']);
  });

  it('are no numbered things', () => {
    expect(refined('She is on Ward 4 until May 12', ['NAME', 'Ward'], ['NAME', 'May'])).toEqual([]);
    expect(refined('Ask Ward about 4 beds', ['NAME', 'Ward'])).toEqual(['NAME Ward']);
  });
});

describe('numbers', () => {
  it('are left alone where they are about a thing, wherever they stand', () => {
    expect(refined('Invoice RG-004628 is late. Please use RG-004628 as the reference.', ['GENERIC_ID', 'RG-004628'], ['GENERIC_ID', 'RG-004628'])).toEqual([]);
    expect(refined('The meter serial, which is WTR-890412', ['GENERIC_ID', 'WTR-890412'])).toEqual([]);
    expect(refined('The policy number for this parcel is 739146528', ['GENERIC_ID', '739146528'])).toEqual(['GENERIC_ID 739146528']);
  });

  it('go to the end of their run and leave their label out', () => {
    expect(refined('patient HD-44192 is here', ['GENERIC_ID', 'HD-'])).toEqual(['GENERIC_ID HD-44192']);
    expect(refined('my PAN RLKPR6714Q', ['VEHICLE_NUMBER', 'PAN RLKPR6714Q'])).toEqual(['VEHICLE_NUMBER RLKPR6714Q']);
  });

  it('must have the form of their kind', () => {
    expect(refined('It costs $4,500.00 in G04', ['ACCOUNT_NUMBER', '4,500.00'], ['ZIPCODE', 'G04'])).toEqual([]);
    expect(refined('valid 05 Jan 2027', ['CARD_EXPIRY', '05 Jan 2027'])).toEqual([]);
    expect(refined('sent at 07:12:44 +0000', ['PHONE', '07'], ['PHONE', '+0000'])).toEqual([]);
    expect(refined('see f"INV-{700000 + pos}"', ['SECRET', '700000 + pos'])).toEqual([]);
    expect(refined('our log4j has CVE-2021-44228 in it', ['NATIONAL_ID', 'CVE-2021-44228'])).toEqual([]);
    expect(refined('app_voicemail.c:7153 leave_voicemail', ['SECRET', '7153'])).toEqual([]);
    expect(refined('a debit of N250,000 which left', ['GENERIC_ID', 'N250'])).toEqual([]);
    expect(refined('yard gate is H1wwfKRIx from tonight', ['SECRET', 'H1wwfKRIx'])).toEqual(['SECRET H1wwfKRIx']);
    expect(refined('the gate is B12 now', ['SECRET', 'B12'])).toEqual([]);
    expect(refined('Tax code: 1257L, NI QQ123456C', ['NATIONAL_ID', '1257L'], ['NATIONAL_ID', 'QQ123456C'])).toEqual(['NATIONAL_ID QQ123456C']);
  });

  it('are no birth when the day is a recent one, unless the text says so', () => {
    expect(refined('Seen on 04/15/2024 with a cough', ['BIRTHDATE', '04/15/2024'])).toEqual([]);
    expect(refined('She was born on 04/15/2024', ['BIRTHDATE', '04/15'])).toEqual(['BIRTHDATE 04/15/2024']);
  });
});

describe('addresses', () => {
  it('are one find with their town and postal code, and end before the next sentence', () => {
    expect(refined('Send it to 12 Kestrel Mews, Leeds LS6 2QJ. The door is red.', ['ADDRESS', '12 Kestrel'], ['PLACE', 'Leeds'], ['ZIPCODE', 'LS6'])).toEqual(['ADDRESS 12 Kestrel Mews, Leeds LS6 2QJ']);
    expect(refined('We are at 1234 Justice Avenue, Vancouver. Failure to renew may cost you.', ['ADDRESS', '1234 Justice Avenue, Vancouver'])).toEqual(['ADDRESS 1234 Justice Avenue, Vancouver']);
    expect(refined("It is at 19 Sedgeglass Lane. Code's 6049.", ['ADDRESS', '19 Sedgeglass Lane'])).toEqual(['ADDRESS 19 Sedgeglass Lane']);
  });

  it('are one find from the room to the postal code', () => {
    expect(refined('Housing at Room 4477, Building 6, No. 98 Yanda Road, Huizhou 516001 is free', ['ADDRESS', 'Room 4477'], ['ADDRESS', '6, No. 98 Yanda Road, Huizhou 516001'])).toEqual(['ADDRESS Room 4477, Building 6, No. 98 Yanda Road, Huizhou 516001']);
    expect(refined('It stands at Keizersgracht 148, Arnhem, 6830 BW, since May', ['ZIPCODE', '6830 BW'])).toEqual(['ZIPCODE 6830 BW']);
    expect(refined('We are at 12 High Street\nShop hours\n# Notes', ['ADDRESS', '12 High Street'])).toEqual(['ADDRESS 12 High Street']);
  });

  it('are one find where the number stands before the street', () => {
    expect(refined('She lives at building number 12 on Corbel Street now', ['ADDRESS', '12'], ['PLACE', 'Corbel Street'])).toEqual(['ADDRESS 12 on Corbel Street']);
    expect(refined('It is at 27 Dunbar Street, building number 5. Come in', ['ADDRESS', '27 Dunbar Street'], ['ADDRESS', '5'])).toEqual(['ADDRESS 27 Dunbar Street, building number 5']);
    expect(refined('He lives in building number 18 there', ['ADDRESS', '18', 0.95])).toEqual(['ADDRESS 18']);
    expect(refined('Meet 12 on Corbel Street', ['ADDRESS', '12'], ['PLACE', 'Corbel Street'])).toEqual([]);
  });

  it('are no rooms and no dates', () => {
    expect(refined('Meet in Room 214 on the 28th', ['ADDRESS', 'Room 214'], ['ADDRESS', '28th'])).toEqual([]);
    expect(refined('Darwin House, room C14 since 8 May', ['ADDRESS', 'Darwin House, room C14'], ['ADDRESS', '8 May'])).toEqual([]);
    expect(refined('10:40 Singer 4423, pedal sticks', ['ADDRESS', '4423'])).toEqual([]);
  });
});

describe('what one find tells of the rest', () => {
  it('finds everybody who speaks in a chat, and nobody who only has a role', () => {
    const chat = '18:02 will: running late\n18:03 Desk: ok\n18:04 will: ten minutes\n18:05 otis.afterwork: same';
    expect(refined(chat)).toEqual(['NAME will', 'NAME will', 'USER_ID otis.afterwork']);
    expect(refined('Note: bring cups\nTime: noon\nNote: no dogs')).toEqual([]);
    expect(refined('Hope 08:52: here\nRider 08:53: at the gate\nHope 08:54: coming')).toEqual(['NAME Hope', 'NAME Hope']);
    expect(refined('Park, Minseo: hello\nPark, Minseo: anybody?\nChong Wei En: yes', ['NAME', 'Chong Wei'])).toEqual(['NAME Park, Minseo', 'NAME Park, Minseo', 'NAME Chong Wei En']);
  });

  it('finds nobody in the lines of a log', () => {
    expect(refined('[2026-12-11 18:02:11] WARN token expired: retry\n[2026-12-11 18:02:12] ERROR no route: stop')).toEqual([]);
    expect(refined('[2026-12-11, 18:02:11] Will: ok')).toEqual(['NAME Will']);
  });

  it('finds logins, sites and parts made of a known name', () => {
    expect(refined('Grace Cooper logs in as gcooper. Tell Cooper-like people no. See grace-cooper.dev', ['NAME', 'Grace Cooper'])).toEqual(['NAME Grace Cooper', 'USER_ID gcooper', 'URL grace-cooper.dev']);
    expect(refined('Łukasz Król is at https://fleet.example/drivers/lukasz-krol now', ['NAME', 'Łukasz Król'])).toEqual(['NAME Łukasz Król', 'URL https://fleet.example/drivers/lukasz-krol']);
    expect(refined('Tola Balogun came. Later T. Balogun left.', ['NAME', 'Tola Balogun'], ['USER_ID', 'Balogun'])).toEqual(['NAME Tola Balogun', 'NAME T. Balogun']);
    expect(refined('Manager D. Bouchard answers at d.bouchard@example.com', ['EMAIL', 'd.bouchard@example.com'])).toEqual(['NAME D. Bouchard', 'EMAIL d.bouchard@example.com']);
  });

  it('finds the rest of a column', () => {
    expect(refined('Mira Oduya\t88\nTeo Lind\t91\nZofia Kral\t74', ['NAME', 'Mira Oduya'], ['NAME', 'Teo Lind'])).toEqual(['NAME Mira Oduya', 'NAME Teo Lind', 'NAME Zofia Kral']);
  });

  it('marks a name that is a word too, so that the word stays where it is one', () => {
    const [name] = refineEnglishSpans('Ask Will. He will know.', [{ start: 4, end: 8, type: 'NAME', source: 'model', score: 0.9 }]);
    expect(name).toMatchObject({ start: 4, end: 8, once: true });
  });
});
