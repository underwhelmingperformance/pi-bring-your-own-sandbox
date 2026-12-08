import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import { createEventBus } from '@earendil-works/pi-coding-agent';
import { expect, it, vi } from 'vitest';

import { reportCleanup } from './cleanup-report.js';
import type { SandboxCloseReport, SandboxHost } from './contracts.js';
import { SandboxCleanupError } from './errors.js';

// Pi 1.5.1 made runtime.dispose() abort and wait for idle before emitting
// session_shutdown, so a shutdown while a turn is active is no longer
// reachable through the Pi runtime. The busy branch is covered here directly
// against reportCleanup instead of through broker-integration.test.ts.
const recovery = {
	kind: 'allocation',
	id: 'shutdown-allocation',
	lease: 'manual cleanup',
	instructions: 'Remove shutdown-allocation.'
} as const;

const report: SandboxCloseReport = {
	confirmed: false,
	failures: [new SandboxCleanupError({ operation: 'dispose' })],
	recoveries: [recovery]
};

const content = [
	'Cleanup: incomplete',
	'Cleanup error: SandboxCleanupError: Sandbox cleanup could not be confirmed. Check the recovery descriptor.',
	'Recovery: shutdown-allocation (lease manual cleanup)',
	'Remove shutdown-allocation.'
].join('\n');

function setup(isIdle: boolean) {
	const events = createEventBus();
	const host = {
		events,
		sendMessage: vi.fn(),
		appendEntry: vi.fn(),
		on: vi.fn()
	} satisfies SandboxHost;
	const notify = vi.fn();
	const context = {
		isIdle: () => isIdle,
		ui: { notify }
	} as unknown as ExtensionContext;

	return { host, context, notify };
}

it('records the report as a session entry while a turn is active', () => {
	const { host, context, notify } = setup(false);

	reportCleanup(host, context, report);

	expect(host.appendEntry).toHaveBeenCalledExactlyOnceWith('byos-cleanup', {
		content
	});
	expect(notify).toHaveBeenCalledExactlyOnceWith(content, 'warning');
	expect(host.sendMessage).toHaveBeenCalledExactlyOnceWith(
		{ customType: 'byos', content, display: true },
		{ triggerTurn: false }
	);
});

it('sends the report as a message once the session is idle', () => {
	const { host, context, notify } = setup(true);

	reportCleanup(host, context, report);

	expect(host.appendEntry).not.toHaveBeenCalled();
	expect(notify).not.toHaveBeenCalled();
	expect(host.sendMessage).toHaveBeenCalledExactlyOnceWith(
		{ customType: 'byos', content, display: true },
		{ triggerTurn: false }
	);
});

it('reports nothing when cleanup is confirmed', () => {
	const { host, context, notify } = setup(false);

	reportCleanup(host, context, { ...report, confirmed: true });

	expect(host.appendEntry).not.toHaveBeenCalled();
	expect(notify).not.toHaveBeenCalled();
	expect(host.sendMessage).not.toHaveBeenCalled();
});
