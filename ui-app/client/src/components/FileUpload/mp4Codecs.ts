// Reads the tracks of an MP4 or 3GP video (ISO base media boxes) without playing it: each track's kind
// (`vide`, `soun`, ...) and the codec names in its sample description (`avc1`, `hvc1`, `mp4a`, ...).
// Used by FileUpload's opt-in `videoCodecs` check (LZT-2865: WhatsApp takes only H.264 video with AAC
// audio, and refuses anything else only later, by webhook).

export type Mp4Track = { kind: string; codecs: string[] };

const CODEC_NAMES: Record<string, string> = {
	avc1: 'H.264',
	avc3: 'H.264',
	hvc1: 'H.265 (HEVC)',
	hev1: 'H.265 (HEVC)',
	dvh1: 'Dolby Vision',
	dvhe: 'Dolby Vision',
	av01: 'AV1',
	vp08: 'VP8',
	vp09: 'VP9',
	mp4v: 'MPEG-4 video',
	s263: 'H.263',
	h263: 'H.263',
	mp4a: 'AAC',
	samr: 'AMR',
	sawb: 'AMR-WB',
	Opus: 'Opus',
	'ac-3': 'Dolby Digital',
	'ec-3': 'Dolby Digital Plus',
	alac: 'Apple Lossless',
	encv: 'encrypted video',
	enca: 'encrypted audio',
};

export const codecName = (fourcc: string) => CODEC_NAMES[fourcc] ?? fourcc;

const MAX_MOOV = 64 * 1024 * 1024;

const readSlice = (file: Blob, start: number, end: number): Promise<ArrayBuffer> =>
	new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result as ArrayBuffer);
		reader.onerror = () => reject(reader.error);
		reader.readAsArrayBuffer(file.slice(start, end));
	});

const fourcc = (v: DataView, at: number) =>
	String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3));

// The child boxes inside [start, end) of a box already in memory.
function children(v: DataView, start: number, end: number) {
	const out: Array<{ type: string; body: number; end: number }> = [];
	let at = start;
	while (at + 8 <= end) {
		let size = v.getUint32(at);
		const type = fourcc(v, at + 4);
		let header = 8;
		if (size === 1) {
			if (at + 16 > end) break;
			size = Number(v.getBigUint64(at + 8));
			header = 16;
		} else if (size === 0) size = end - at;
		if (size < header || at + size > end) break;
		out.push({ type, body: at + header, end: at + size });
		at += size;
	}
	return out;
}

const child = (v: DataView, start: number, end: number, type: string) =>
	children(v, start, end).find(b => b.type === type);

// Finds the top level `moov` box by reading only box headers, so a 16 MB file is not read whole
// (the `moov` box may come after the media data).
async function readMoov(file: Blob): Promise<DataView | undefined> {
	let at = 0;
	let first = true;
	while (at + 8 <= file.size) {
		const head = new DataView(await readSlice(file, at, Math.min(at + 16, file.size)));
		let size = head.getUint32(0);
		const type = fourcc(head, 4);
		if (first && type !== 'ftyp') return undefined;
		first = false;
		if (size === 1) {
			if (head.byteLength < 16) return undefined;
			size = Number(head.getBigUint64(8));
		} else if (size === 0) size = file.size - at;
		if (size < 8 || at + size > file.size) return undefined;
		if (type === 'moov') {
			if (size > MAX_MOOV) return undefined;
			return new DataView(await readSlice(file, at, at + size));
		}
		at += size;
	}
	return undefined;
}

// The tracks of an MP4 or 3GP file, or undefined when it is not one (or cannot be read).
export async function readMp4Tracks(file: Blob): Promise<Mp4Track[] | undefined> {
	let v: DataView | undefined;
	try {
		v = await readMoov(file);
	} catch {
		return undefined;
	}
	if (!v) return undefined;
	const moov = children(v, 0, v.byteLength)[0];
	if (!moov) return undefined;
	return children(v, moov.body, moov.end)
		.filter(b => b.type === 'trak')
		.map(trak => {
			const mdia = child(v!, trak.body, trak.end, 'mdia');
			if (!mdia) return { kind: '', codecs: [] };
			const hdlr = child(v!, mdia.body, mdia.end, 'hdlr');
			// hdlr: version and flags (4), pre_defined (4), handler_type (4)
			const kind = hdlr && hdlr.body + 12 <= hdlr.end ? fourcc(v!, hdlr.body + 8) : '';
			const minf = child(v!, mdia.body, mdia.end, 'minf');
			const stbl = minf && child(v!, minf.body, minf.end, 'stbl');
			const stsd = stbl && child(v!, stbl.body, stbl.end, 'stsd');
			// stsd: version and flags (4), entry_count (4), then one box per sample entry
			const codecs = stsd ? children(v!, stsd.body + 8, stsd.end).map(e => e.type) : [];
			return { kind, codecs };
		});
}

// Why a video is refused under the allowed codec list, or undefined when it is fine.
export function videoRefusal(
	fileName: string,
	tracks: Mp4Track[] | undefined,
	allowed: string[],
): string | undefined {
	const ask = `Send an MP4 video using only ${Array.from(new Set(allowed.map(codecName))).join(', ')}.`;
	if (!tracks) return `"${fileName}" could not be read as an MP4 video. ${ask}`;
	if (!tracks.some(t => t.kind === 'vide' && t.codecs.length))
		return `"${fileName}" has no video in it. ${ask}`;
	const bad = tracks
		.filter(t => t.kind === 'vide' || t.kind === 'soun')
		.flatMap(t => t.codecs)
		.filter(c => !allowed.includes(c));
	if (!bad.length) return undefined;
	const badNames = Array.from(new Set(bad.map(codecName))).join(', ');
	return `"${fileName}" uses ${badNames}, which cannot be sent here. ${ask}`;
}

// MP4 and 3GP videos are the ones the check reads.
export const isMp4Video = (file: File) =>
	['video/mp4', 'video/3gpp'].includes(file.type) || /\.(mp4|m4v|3gp)$/i.test(file.name);

// The `videoCodecs` property ("avc1, mp4a") as a list; empty when the check is off.
export const parseCodecList = (value: unknown) =>
	typeof value === 'string'
		? value
				.split(',')
				.map(s => s.trim())
				.filter(s => s.length)
		: [];
