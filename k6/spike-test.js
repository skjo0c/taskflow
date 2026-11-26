import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const rateLimitedRequests = new Counter('taskflow_rate_limited_429');

export const options = {
  stages: [
    { duration: '10s', target: 10 },
    { duration: '15s', target: 100 },
    { duration: '20s', target: 100 },
    { duration: '10s', target: 5 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'],
  },
};

let token = null;

export default function () {
  if (!token) {
    const email = `spike_vu_${__VU}_${Date.now()}@example.com`;
    const res = http.post(
      `${BASE_URL}/api/auth/register`,
      JSON.stringify({ email, password: 'SpikePassword123!', name: `Spike ${__VU}` }),
      { headers: { 'Content-Type': 'application/json' } }
    );
    if (res.status === 201) {
      token = res.json('token');
    } else {
      sleep(0.5);
      return;
    }
  }

  const res = http.get(`${BASE_URL}/api/tasks?status=active`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (res.status === 429) {
    rateLimitedRequests.add(1);
  }

  check(res, {
    'status is 200 or 429 rate limited': (r) => r.status === 200 || r.status === 429,
  });

  sleep(0.1);
}
