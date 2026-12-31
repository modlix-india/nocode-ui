import {
	AbstractFunction,
	Event,
	EventResult,
	FunctionExecutionParameters,
	FunctionOutput,
	FunctionSignature,
	Schema,
} from '@fincity/kirun-js';
import { NAMESPACE_UI_ENGINE } from '../constants';
import { isNativeShell } from '../util/pushGate';

const SIGNATURE = new FunctionSignature('GetPushStatus')
	.setNamespace(NAMESPACE_UI_ENGINE)
	.setEvents(
		new Map([
			Event.eventMapEntry(
				Event.OUTPUT,
				new Map([
					['status', Schema.ofString('status')],
					['device', Schema.ofString('device')],
				]),
			),
		]),
	)
	.setDescription('Whether push notifications are on for this device, without asking the user.')
	.setDocumentation(
		'# UIEngine.GetPushStatus\n\nReads whether this browser or phone shows push notifications, without asking the user anything.\n\n## Events\n\n- **output**:\n  - **status** (String): `granted` (on), `denied` (turned off by the user), `default` (not asked yet) or `unsupported` (this browser or phone cannot push, or the app has no push: no notifications, or no web push key for a browser).\n  - **device** (String): `PHONE` inside the Modlix mobile app, which asks for permission by itself after sign-in, else `BROWSER`.\n\n## Use Cases\n\n- **Show an Enable notifications button** only while the status is `default` (or `denied`, with a hint to change it in the settings).',
	);

export class GetPushStatus extends AbstractFunction {
	protected async internalExecute(_: FunctionExecutionParameters): Promise<FunctionOutput> {
		let status = 'unsupported';
		try {
			const { pushStatus } = await import(
				/* webpackChunkName: "PushRegistration" */ '../util/pushRegistration'
			);
			status = await pushStatus();
		} catch (e) {
			// A shell without the push handler, or no push at all: unsupported.
		}
		return new FunctionOutput([
			EventResult.outputOf(
				new Map([
					['status', status],
					['device', isNativeShell() ? 'PHONE' : 'BROWSER'],
				]),
			),
		]);
	}

	getSignature(): FunctionSignature {
		return SIGNATURE;
	}
}
