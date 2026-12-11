<?php
// Settings for the Star Race server. Copy this file to ib-race-config.php in
// your home folder, ABOVE public_html and above the race folder, so the web
// server never serves it. The race looks for it in the folders above itself.
//
// Never commit the filled-in copy: it holds the database password.

return [
  // From cPanel → MySQL Databases. cPanel puts your account name in front of
  // both names, e.g. 'abcdxyz_race'.
  'db_host' => 'localhost',
  'db_name' => 'CPANELUSER_race',
  'db_user' => 'CPANELUSER_race',
  'db_pass' => 'the password you set for that database user',

  // The web addresses allowed to call the race: where the game is served
  // (RACE.HOMES in js/race.js). A GitHub Pages address is just
  // https://NAME.github.io (no folder, no trailing slash). Add
  // http://localhost:8000 to test a local copy.
  'origins' => [
    'https://tehbillis.github.io',
    'https://infinitebubble.williamgreen.dev',
    'http://localhost:8000',
  ],

  // Any long random text. Mixed into the hashes of visitors' addresses in the
  // rate-limit table, so the table never holds a readable IP address.
  'salt' => 'replace this with a long random string',
];
