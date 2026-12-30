// FileUpload's opt-in `maxFileSizeByType` (LZT-3168): a maximum of its own for some kinds of file, for
// example "image/*: 5242880, video/*: 16777216". WhatsApp takes a 100 MB document but only a 5 MB picture.

export type SizeRule = { type: string; max: number };

// "image/*: 5242880, .pdf: 104857600" as rules, in order. An entry without a positive size is left out.
export function parseSizeRules(text: unknown): SizeRule[] {
	if (typeof text !== 'string') return [];
	return text
		.split(',')
		.map(entry => {
			const at = entry.lastIndexOf(':');
			return {
				type: entry.slice(0, Math.max(at, 0)).trim().toLowerCase(),
				max: at < 0 ? NaN : Number(entry.slice(at + 1).trim()),
			};
		})
		.filter(({ type, max }) => type && Number.isFinite(max) && max > 0);
}

// The same three forms as an input's `accept`: ".pdf", "image/*" and "image/png".
function matches(file: { name: string; type: string }, type: string): boolean {
	if (type.startsWith('.')) return file.name.toLowerCase().endsWith(type);
	const mime = file.type.toLowerCase();
	return type.endsWith('/*') ? mime.startsWith(type.slice(0, -1)) : mime === type;
}

// The most bytes this file may have: its first matching rule, else `maxFileSize`; undefined: no limit.
export function maxSizeOf(
	file: { name: string; type: string },
	maxFileSize: unknown,
	rules: SizeRule[],
): number | undefined {
	const rule = rules.find(r => matches(file, r.type));
	if (rule) return rule.max;
	const max = Number.parseInt(String(maxFileSize), 10);
	return max > 0 ? max : undefined;
}
