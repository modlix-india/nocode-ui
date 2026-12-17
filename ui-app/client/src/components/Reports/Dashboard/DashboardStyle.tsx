import React from 'react';
import { processStyleDefinition } from '../../../util/styleProcessor';
import { libraryCss } from '../reportLibraryCss';
import { queueCss } from '../reportQueueCss';
import { reportCss } from '../reportStyle';
import { PREFIX, styleDefaults, styleProperties } from './dashboardStyleProperties';

export default function DashboardStyle({
	theme,
}: Readonly<{ theme: Map<string, Map<string, string>> }>) {
	const css =
		`${PREFIX} { display: block; width: 100%; }` +
		reportCss(PREFIX) +
		libraryCss(PREFIX) +
		queueCss(PREFIX) +
		processStyleDefinition(PREFIX, styleProperties, styleDefaults, theme);
	return <style id="DashboardCss">{css}</style>;
}
