import http from "k6/http";
import { check, sleep } from "k6";

const profiles = {
  30: { vus: 30, duration: "1m" },
  50: { vus: 50, duration: "1m" },
  100: { vus: 100, duration: "2m" },
  250: { vus: 250, duration: "2m" },
};

const selected = profiles[__ENV.AASE_AGENTS || "30"];

export const options = {
  vus: selected.vus,
  duration: selected.duration,
};

export default function () {
  const res = http.get(`${__ENV.AASE_API || "http://127.0.0.1:8000"}/health`);
  check(res, { "health 200": (r) => r.status === 200 });
  sleep(0.3);
}
