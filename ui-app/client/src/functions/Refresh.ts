import {
	FunctionSignature,
	AbstractFunction,
	FunctionExecutionParameters,
	FunctionOutput,
	EventResult,
	Event,
	Parameter,
	Schema,
} from '@fincity/kirun-js';
import { NAMESPACE_UI_ENGINE } from '../constants';
import { reloadStaleTabs } from '../util/appUpdate';

const SIGNATURE = new FunctionSignature('Refresh')
	.setNamespace(NAMESPACE_UI_ENGINE)
	.setParameters(
		new Map([
			Parameter.ofEntry('staleTabs', Schema.ofBoolean('staleTabs').setDefaultValue(false)),
		]),
	)
	.setEvents(new Map([Event.eventMapEntry(Event.OUTPUT, new Map())]))
	.setDescription('Reloads the current page in the browser')
	.setDocumentation(
		"# UIEngine.Refresh\n\nReloads the current page by calling `window.location.reload()`. This performs a full page reload, re-fetching all resources and re-initializing the application.\n\n## Parameters\n\n- **staleTabs** (Boolean, optional, default: false): true for the Reload button of a \"new version\" message bound to `Store.appUpdate`. Instead of this tab, every open tab of the app whose pages are older than the server's reloads, this one only when it is one of them. A tab with a browser call up (ringing or talking) reloads when that call ends. Without the release check (in the editor, signed out) it reloads this tab as without the parameter\n\n`Store.appUpdate` (signed-in users, outside the editor): every 5 minutes and when a tab comes back into view, the tab compares the versions of the pages it has loaded (the shell included) with the server's, and the open tabs of the app tell each other what they found. `available` is true when this tab or another open tab of the app runs older pages, `here` when this tab does, `pages` lists this tab's older pages, `tabs` counts the older tabs and `at` is when it was found (epoch ms). Nothing reloads by itself\n\n## Events\n\n- **output**: Triggered before the page reload begins\n\n## Use Cases\n\n- **Force Refresh**: Reload the page after critical data changes\n- **Error Recovery**: Attempt to recover from unexpected application states\n- **Cache Clearing**: Force re-fetch of all resources after updates\n- **Post-Update Reload**: Refresh after applying configuration changes\n- **New version**: a bar shown while `Store.appUpdate.available` is true, whose Reload button runs Refresh with `staleTabs: true`",
	);

export class Refresh extends AbstractFunction {
	protected async internalExecute(context: FunctionExecutionParameters): Promise<FunctionOutput> {
		const staleTabs = context.getArguments()?.get('staleTabs') === true;
		if (!staleTabs || !reloadStaleTabs()) window.location.reload();
		return new FunctionOutput([EventResult.outputOf(new Map())]);
	}

	getSignature(): FunctionSignature {
		return SIGNATURE;
	}
}
