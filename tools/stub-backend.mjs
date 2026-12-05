#!/usr/bin/env node
// A stand-in for the deployed Apps Script backend, for trying the page on this computer. It runs the real
// apps-script/ShowcasePicker.gs against made-up sheets and a made-up Trello board (tests/helpers/gas-sandbox.js), so the
// page, the host code, refresh, and the confirmation before a write can all be tried without touching the real sheets or board.
//
//   node tools/stub-backend.mjs            then open  http://localhost:8765/?backend=http://localhost:8766/exec
// The host code is printed when it starts. It is a made-up code for this stand-in only.

import { createServer } from 'node:http';
import { sandbox, SECRETS } from '../tests/helpers/gas-sandbox.js';

const port = Number(process.argv[2]) || 8766;
const s = sandbox();
const headers = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };

createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { ...headers, 'Access-Control-Allow-Headers': 'Content-Type' });
    return res.end();
  }
  let body = '';
  req.on('data', (chunk) => { body += chunk; });
  req.on('end', () => {
    res.writeHead(200, headers);
    res.end(req.method === 'POST' ? s.postRaw(body) : JSON.stringify({ ok: true, name: 'Showcase Picker stand-in backend' }));
  });
}).listen(port, '127.0.0.1', () => {
  console.log(`Stand-in backend on http://localhost:${port}/exec (made-up data). Host code: ${SECRETS.HOST_CODE}`);
});
