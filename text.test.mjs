import test from 'node:test';
import assert from 'node:assert/strict';
import { fit, merge, nameOf, pick } from './text.mjs';
import { allowed } from './safe.mjs';
const page = { host: 'www.acmebot.dev', siteName: '', title: 'AcmeBot | Answer support mail in seconds', h1: 'Support mail, answered 🚀', description: 'AcmeBot reads your docs and drafts replies.', heads: [
  { text: 'Trusted by teams', y: 300 }, { text: 'Learns from your docs', y: 900 }, { text: 'Learns from your docs', y: 950 }, { text: 'Pricing', y: 2000 }, { text: 'Works in Gmail and Slack', y: 1500 }, { text: 'Frequently asked questions', y: 2500 }] };
test('uses the page wording and skips menus, prices and repeats', () => {
  const p = pick(page);
  assert.equal(p.name, 'AcmeBot'); assert.equal(p.headline, 'Support mail, answered'); assert.equal(p.what, page.description);
  assert.deepEqual(p.points.map(x => x.text), ['Learns from your docs', 'Works in Gmail and Slack']);
  const h = (text, y, main) => ({ text, y, main });
  assert.deepEqual(pick({ ...page, heads: [h('Small card', 1), h('Second part', 9, true), h('First part', 5, true), h('Third part', 12, true)] }).points.map(x => x.text), ['First part', 'Second part', 'Third part']);
});
test('section labels and questions are never a point, the lines under them are', () => {
  const h = (text, y, main) => ({ text, y, main });
  const got = heads => pick({ ...page, heads }).points.map(x => x.text);
  assert.deepEqual(got([h('What you get', 1, true), h('Limits per day, month and task', 2), h('Cost per successful task', 3), h('How it works', 4, true), h('See the tasks that waste the most', 5), h('Need more calls?', 6)]),
    ['Limits per day, month and task', 'Cost per successful task', 'See the tasks that waste the most']);
  for (const t of ['How it works', 'The tools', 'Setup steps', 'Available tools', 'By business type', 'Why AcmeBot', 'Prompts to try', 'Connect your agent', 'Key features', 'Used by researchers and developers at', 'What if testers drop out?', 'The three steps']) assert.deepEqual(got([h(t, 1, true)]), [], t);
  for (const t of ['Automatic OTP copy', 'Fix the leaks. Win the enquiries.', 'When the first try isn\'t enough', 'Stop running tools. Run your business.', 'One setup. Your choice of connection.', 'Follow every word', 'Many ways to build.', 'Built for European compliance']) assert.deepEqual(got([h(t, 1, true)]), [t]);
  assert.deepEqual(got([h('Built for agents, by agents .', 1, true)]), ['Built for agents, by agents.']);
});
test('an empty page still gives a name', () => {
  const p = pick({ host: 'x.io', title: '', h1: '', description: '', heads: [] });
  assert.equal(p.name, 'x.io'); assert.equal(p.headline, 'x.io'); assert.deepEqual(p.points, []);
  assert.equal(nameOf({ host: 'a.co', siteName: 'A very long site name that is really a slogan', title: '' }), 'a.co');
});
test('shortens at a sentence, else at a word', () => {
  assert.equal(fit('One two three. Four five six seven', 20), 'One two three.');
  assert.equal(fit('alpha beta gamma delta', 12), 'alpha beta');
});
test('own words win and keep the pictures', () => {
  const m = merge(pick(page), { name: '', headline: 'New', what: '', points: ['One', '', 'Three'] });
  assert.equal(m.name, 'AcmeBot'); assert.equal(m.what, ''); assert.deepEqual(m.points, [{ text: 'One', y: 900 }, { text: 'Three', y: 0 }]);
});
test('never opens private addresses', async () => {
  const dns = ips => async () => ips.map(address => ({ address }));
  assert.equal(await allowed('https://a.com/', dns(['93.184.216.34'])), true);
  for (const ip of ['127.0.0.1', '10.0.0.4', '169.254.169.254', '168.63.129.16', '172.20.1.1', '192.168.0.1', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1']) assert.equal(await allowed('https://a.com/', dns([ip])), false, ip);
  assert.equal(await allowed('file:///etc/passwd', dns(['1.1.1.1'])), false);
  assert.equal(await allowed('https://a.com/', dns(['1.1.1.1', '10.0.0.1'])), false);
});
