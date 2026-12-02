/**
 * The MP4 codec reader behind FileUpload's `videoCodecs` check (LZT-2865). Files are built box by box here,
 * the way a phone or a screen recorder writes them.
 */
import {
	isMp4Video,
	parseCodecList,
	readMp4Tracks,
	videoRefusal,
} from '../mp4Codecs';

const ascii = (s: string) => Array.from(s).map(c => c.charCodeAt(0));
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

const box = (type: string, ...body: number[][]): number[] => {
	const inner = body.flat();
	return [...u32(8 + inner.length), ...ascii(type), ...inner];
};
// A box written with the 64-bit size form (size field 1, the real size after the type).
const bigBox = (type: string, ...body: number[][]): number[] => {
	const inner = body.flat();
	return [...u32(1), ...ascii(type), ...u32(0), ...u32(16 + inner.length), ...inner];
};

const trak = (handler: string, codec: string) =>
	box(
		'trak',
		box('tkhd', new Array(84).fill(0)),
		box(
			'mdia',
			box('mdhd', new Array(24).fill(0)),
			box('hdlr', u32(0), u32(0), ascii(handler), new Array(12).fill(0), [0]),
			box(
				'minf',
				box(
					'stbl',
					box('stsd', u32(0), u32(1), box(codec, new Array(70).fill(0))),
					box('stts', u32(0), u32(0)),
				),
			),
		),
	);

const ftyp = box('ftyp', ascii('isom'), u32(512), ascii('isomiso2avc1mp41'));
const mdat = box('mdat', new Array(300).fill(7));

const file = (bytes: number[], name = 'v.mp4', type = 'video/mp4') =>
	new File([new Uint8Array(bytes)], name, { type });

const WHATSAPP = ['avc1', 'avc3', 'mp4a'];

test('a plain H.264 + AAC video reads as one video and one audio track and passes', async () => {
	const f = file([...ftyp, ...box('moov', trak('vide', 'avc1'), trak('soun', 'mp4a')), ...mdat]);
	const tracks = await readMp4Tracks(f);
	expect(tracks).toEqual([
		{ kind: 'vide', codecs: ['avc1'] },
		{ kind: 'soun', codecs: ['mp4a'] },
	]);
	expect(videoRefusal('v.mp4', tracks, WHATSAPP)).toBeUndefined();
});

test('the moov box after the media data is found too', async () => {
	const f = file([...ftyp, ...mdat, ...box('moov', trak('vide', 'avc1'))]);
	expect(await readMp4Tracks(f)).toEqual([{ kind: 'vide', codecs: ['avc1'] }]);
});

test('64-bit box sizes are read', async () => {
	const f = file([...ftyp, ...bigBox('mdat', new Array(40).fill(1)), ...box('moov', trak('vide', 'avc1'))]);
	expect(await readMp4Tracks(f)).toEqual([{ kind: 'vide', codecs: ['avc1'] }]);
});

test('an HEVC video (iPhone default) is refused and names the codec', async () => {
	const f = file([...ftyp, ...box('moov', trak('vide', 'hvc1'), trak('soun', 'mp4a')), ...mdat]);
	const msg = videoRefusal('clip.mp4', await readMp4Tracks(f), WHATSAPP);
	expect(msg).toContain('clip.mp4');
	expect(msg).toContain('H.265 (HEVC)');
	expect(msg).toContain('H.264, AAC');
});

test('a wrong audio codec is refused too', async () => {
	const f = file([...ftyp, ...box('moov', trak('vide', 'avc1'), trak('soun', 'Opus'))]);
	expect(videoRefusal('v.mp4', await readMp4Tracks(f), WHATSAPP)).toContain('Opus');
});

test('an MP4 with no video track is refused', async () => {
	const f = file([...ftyp, ...box('moov', trak('soun', 'mp4a'))]);
	expect(videoRefusal('a.mp4', await readMp4Tracks(f), WHATSAPP)).toContain('has no video');
});

test('other tracks (timecode, text) are not judged', async () => {
	const f = file([...ftyp, ...box('moov', trak('vide', 'avc1'), trak('tmcd', 'tmcd'))]);
	expect(videoRefusal('v.mp4', await readMp4Tracks(f), WHATSAPP)).toBeUndefined();
});

test('a file that is not an MP4, or is cut short, cannot be read', async () => {
	expect(await readMp4Tracks(file(ascii('not a video at all, just text')))).toBeUndefined();
	const whole = [...ftyp, ...box('moov', trak('vide', 'avc1'))];
	expect(await readMp4Tracks(file(whole.slice(0, whole.length - 20)))).toBeUndefined();
	expect(videoRefusal('x.mp4', undefined, WHATSAPP)).toContain('could not be read');
});

test('only MP4 and 3GP videos are checked; the codec list is opt-in', () => {
	expect(isMp4Video(new File([], 'a.mp4', { type: 'video/mp4' }))).toBe(true);
	expect(isMp4Video(new File([], 'a.3gp', { type: 'video/3gpp' }))).toBe(true);
	expect(isMp4Video(new File([], 'A.MP4'))).toBe(true);
	expect(isMp4Video(new File([], 'a.png', { type: 'image/png' }))).toBe(false);
	expect(isMp4Video(new File([], 'a.mp3', { type: 'audio/mpeg' }))).toBe(false);
	expect(parseCodecList(undefined)).toEqual([]);
	expect(parseCodecList('')).toEqual([]);
	expect(parseCodecList(' avc1, mp4a ,')).toEqual(['avc1', 'mp4a']);
});
