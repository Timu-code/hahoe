/**
 * v2: what developers paste into an AI: settings files, curl commands, logs, CI files and code,
 * with API keys, tokens and passwords mixed in, and stand-ins that should stay visible.
 * Keys are joined from pieces at run time, so secret scanners do not take this file for leaked keys.
 * Every key, token, password and person here is made up.
 */
import type { Doc } from '../run';

const k = (...parts: string[]) => parts.join('');

const OPENAI = k('sk-', 'proj-', 'KdRQ8IRMta4sJfMgcFMfQs3bV6bCJHfYma5MJ02N4aUwE4Wv');
const AWS_ID = k('AK', 'IA', 'K3MS7AZFQVG7D404');
const AWS_SECRET = k('gIOVjo6mt7s8rTqb', '+wG6mstK1gf+BOMREZGA8G5s');
const BEARER = k('9cc505944a4c3e0a', 'cf9902dc64ce41fad651f8de');
const GITHUB = k('gh', 'p_', 'w3taXFzQvudTC0xoJBz4noQRHCDOphlhD6Y4');
const PRIVATE_KEY = k(
  '-----BEGIN ',
  'PRIVATE KEY-----\\n',
  'MjOezNr+udo5H3fVnQQGHZaJEaydpQkRQpOx87uNkcsnVY0iF234MkgHeKP3+Upw\\n',
  '9nW5nn2OmzC5NPUHh87276r6JOtmSIU437X86/DC/FEzSABmErFu+o76nCmeVc9o\\n',
  'uo6EzLgd8L23XO73wbnsXgHW/qiJFhC/ji/NEeMukqki\\n',
  '-----END ',
  'PRIVATE KEY-----',
);
const JWT = k(
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
  '.',
  'eyJzdWIiOiI4MjE0IiwiZXhwIjoxNzk3MjE3NjAwfQ',
  '.',
  'hxJyecV-EfoDZlFiz82DTNHDy4GjWga5JFgvV8fXfay',
);
const REFRESH = k('sEUv7GEsH1usd2Vl', '34L4pJwmYoHlOfQN');
const SLACK = k('xo', 'xb-', '7302948165-4410287365-', 'Myf1IILnxq6XWGVkKtuEUMUn');
const STRIPE = k('sk', '_live_', 'vRrNz9u1jxi5mmsBIg4s71dK');
const HUGGINGFACE = k('h', 'f_', 'pWOdrRPNRFRoktDjsbJWxJSXiYmtUvdKAf');

export const docs: Doc[] = [
  {
    id: 'env-file',
    genre: '배포 설정 질문',
    text: [
      '배포하면 DB 연결이 안 돼요. .env 봐 주세요.',
      'NODE_ENV=production',
      'PORT=8080',
      'DATABASE_URL=postgres://shop_admin:Qv8#nT3wLp@10.20.3.14:5432/shop',
      `OPENAI_API_KEY=${OPENAI}`,
      `AWS_ACCESS_KEY_ID=${AWS_ID}`,
      `AWS_SECRET_ACCESS_KEY=${AWS_SECRET}`,
      'AWS_REGION=ap-northeast-2',
      'LOG_LEVEL=info',
    ].join('\n'),
    pii: [
      ['SECRET', 'Qv8#nT3wLp'],
      ['IP_ADDRESS', '10.20.3.14'],
      ['SECRET', OPENAI],
      ['SECRET', AWS_ID],
      ['SECRET', AWS_SECRET],
    ],
  },
  {
    id: 'curl-request',
    genre: 'API 호출 오류',
    text: [
      '이 요청이 401로 실패해요. 뭐가 문제일까요?',
      'curl -X POST https://api.partner-shop.co.kr/v1/orders \\',
      `  -H "Authorization: Bearer ${BEARER}" \\`,
      '  -H "Content-Type: application/json" \\',
      `  -d '{"buyer":"윤하은","phone":"010-3381-2274","email":"haeun.yoon@example.com","items":[{"sku":"TS-2024-BLK","qty":2}]}'`,
      '응답: {"error":"invalid_token","request_id":"req_8f3a2c1e9b7d4f60"}',
    ].join('\n'),
    pii: [
      ['SECRET', BEARER],
      ['NAME', '윤하은'],
      ['PHONE', '010-3381-2274'],
      ['EMAIL', 'haeun.yoon@example.com'],
    ],
  },
  {
    id: 'ci-workflow',
    genre: '배포 워크플로',
    text: [
      '이 GitHub Actions 워크플로에서 npm publish가 실패해요.',
      'jobs:',
      '  release:',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - uses: actions/checkout@v4',
      '      - run: git push https://x-access-token:${{ secrets.DEPLOY_TOKEN }}@github.com/acme/site.git',
      '      - run: npm publish',
      '        env:',
      `          NODE_AUTH_TOKEN: ${GITHUB}`,
      '          HF_TOKEN: ${{ secrets.HF_TOKEN }}',
    ].join('\n'),
    pii: [['SECRET', GITHUB]],
  },
  {
    id: 'service-account',
    genre: '클라우드 인증 오류',
    text: [
      '서비스 계정 키로 인증하면 invalid_grant가 나요.',
      '{',
      '  "type": "service_account",',
      '  "project_id": "hanbit-ocr-prod",',
      '  "private_key_id": "e4e732e8cb5fb340405926835b85b0dd27e6d31b",',
      `  "private_key": "${PRIVATE_KEY}\\n",`,
      '  "client_email": "ocr-runner@hanbit-ocr-prod.iam.gserviceaccount.com",',
      '  "token_uri": "https://oauth2.googleapis.com/token"',
      '}',
    ].join('\n'),
    pii: [['SECRET', PRIVATE_KEY]],
    // A service account's address is not a person's, but masking it is fine too
    other: ['ocr-runner@hanbit-ocr-prod.iam.gserviceaccount.com'],
  },
  {
    id: 'tutorial-stand-ins',
    genre: '개발 블로그 정리',
    text: [
      '블로그 글을 정리해 줘. 예제 코드는 그대로 두고.',
      '1. 발급받은 키를 환경 변수에 넣는다: export OPENAI_API_KEY="sk-xxxxxxxxxxxxxxxxxxxxxxxx"',
      k('2. AWS 문서의 예제 키 AK', 'IAIOSFODNN7EXAMPLE는 실제로 쓸 수 없다.'),
      '3. 접속 주소는 postgres://user:password@localhost:5432/app 처럼 쓴다.',
      '4. 요청 헤더는 Authorization: Bearer <YOUR_TOKEN> 형식이다.',
      '5. 커밋 9e1f4c2a7b3d5e6f8091a2b3c4d5e6f708192a3b에서 이미지',
      '   sha256:3f9c2a7e81d44b6a9e0f2c5d7a1b8e443f9c2a7e81d44b6a9e0f2c5d7a1b8e44를 받는다.',
      '6. 설정 예: max_tokens=4096, token: ${{ secrets.GITHUB_TOKEN }}, secret: process.env.CLIENT_SECRET',
    ].join('\n'),
    pii: [],
  },
  {
    id: 'session-log',
    genre: '로그인 문제',
    text: [
      '로그인하고 몇 분 지나면 튕겨요. 서버 로그 붙일게요.',
      '[2026-12-14 10:22:41] INFO user=kim.dohyun@example.com login ok from 211.36.142.77',
      `[2026-12-14 10:27:03] WARN token expired: ${JWT}`,
      `[2026-12-14 10:27:03] DEBUG refresh_token=${REFRESH}`,
      '[2026-12-14 10:27:04] INFO retry 1/3',
    ].join('\n'),
    pii: [
      ['EMAIL', 'kim.dohyun@example.com'],
      ['IP_ADDRESS', '211.36.142.77'],
      ['SECRET', JWT],
      ['SECRET', REFRESH],
    ],
  },
  {
    id: 'slack-bot',
    genre: '봇 코드 리뷰',
    text: [
      '슬랙 봇 코드 리뷰 부탁해요. 담당은 박서진 님이에요.',
      'import os',
      'from slack_sdk import WebClient',
      `client = WebClient(token="${SLACK}")`,
      `STRIPE_KEY = "${STRIPE}"`,
      'def notify(user_id: str, text: str):',
      '    client.chat_postMessage(channel="#ops-alerts", text=f"<@{user_id}> {text}")',
    ].join('\n'),
    pii: [
      ['NAME', '박서진'],
      ['SECRET', SLACK],
      ['SECRET', STRIPE],
    ],
  },
  {
    id: 'model-download',
    genre: '모델 다운로드 오류',
    text: [
      'huggingface-cli login에 이 토큰을 넣었는데 403이 나요.',
      `HF_TOKEN=${HUGGINGFACE}`,
      'from huggingface_hub import hf_hub_download',
      'path = hf_hub_download(repo_id="acme/ko-ner", filename="onnx/model_quantized.onnx")',
    ].join('\n'),
    pii: [['SECRET', HUGGINGFACE]],
  },
];
