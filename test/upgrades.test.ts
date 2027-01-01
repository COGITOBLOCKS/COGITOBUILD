import { test } from 'node:test';
import assert from 'node:assert/strict';
import { olderVersion, plannedUpgrades, remindAt, upgradeLogLine, upgradeStates, UPGRADE_RELEASE } from '../src/core/upgrades.ts';
import { PARAMS } from '../src/core/params.ts';

const pkg = JSON.parse((await import('node:fs')).readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('the upgrade release is this package version', () => {
  assert.equal(UPGRADE_RELEASE, pkg.version);
});

test('versions compare by number', () => {
  assert.equal(olderVersion('0.6.0', '0.7.0'), true);
  assert.equal(olderVersion('0.7.0', '0.7.0'), false);
  assert.equal(olderVersion('0.10.0', '0.9.9'), false);
  assert.equal(olderVersion('0.9', '0.9.1'), true);
  assert.equal(olderVersion('dev', '0.7.0'), false);
});

test('states follow the height: live once the chain reaches fromHeight', () => {
  for (const u of plannedUpgrades()) {
    const before = upgradeStates(u.fromHeight - 10).find((x) => x.id === u.id)!;
    assert.equal(before.live, false);
    assert.equal(before.blocksLeft, 10);
    const at = upgradeStates(u.fromHeight).find((x) => x.id === u.id)!;
    assert.equal(at.live, true);
    assert.equal(upgradeLogLine(at, 8000, true), null);
    assert.match(upgradeLogLine(before, 8000, false)!, /NOT ready/);
    const hourBefore = upgradeStates(u.fromHeight - 450).find((x) => x.id === u.id)!;
    assert.equal(remindAt(u.fromHeight - 450, hourBefore), true);
    assert.equal(remindAt(u.fromHeight - 451, upgradeStates(u.fromHeight - 451).find((x) => x.id === u.id)!), false);
  }
});

test('outside a devnet, the heights picked for Jan 3, 7 and 10, 2027 (Dubai midnight) are scheduled', () => {
  if (process.env.COGITO_DEV_FAST === '1') return;
  assert.equal(PARAMS.dovetail.fromHeight, 124_948);
  assert.equal(PARAMS.batching.fromHeight, 124_948);
  assert.equal(PARAMS.privacy.fromHeight, 168_148);
  assert.equal(PARAMS.fees.fromHeight, 124_948);
  assert.equal(PARAMS.storage.fromHeight, 168_148);
  assert.equal(PARAMS.storage.pledge.ruleFromHeight, 200_548);
  assert.deepEqual(plannedUpgrades().map((u) => [u.id, u.fromHeight]), [['dovetail-batching', 124_948], ['privacy', 168_148], ['storage-rule', 200_548]]);
});
