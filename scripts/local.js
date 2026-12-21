// npm run local: prod mode (Google / GitHub sign-in) on this laptop's localhost.
// BASE_URL is pinned to http://localhost:<PORT> so a tunnel address left in the env file can't leak in.
'use strict';

const port = process.env.PORT || 3000;
process.env.BASE_URL = `http://localhost:${port}`;
console.log(`[local] Sign-in callbacks: ${process.env.BASE_URL}/google-callback and ${process.env.BASE_URL}/github-callback`);
require('../server/index.js');
