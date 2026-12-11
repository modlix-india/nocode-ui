/**
 * LZT-2977: "Export Excel" in the widget menu writes the same rows as "Export CSV" (header row
 * first) through the platform's `api/core/spreadsheet`, then downloads the .xlsx it answers.
 */
jest.mock('axios', () => ({ __esModule: true, default: { post: jest.fn(), get: jest.fn() } }));

import axios from 'axios';
import {
	excelRequest,
	exportExcel,
	exportRows,
	sheetCell,
	SPREADSHEET_PATH,
	toCsv,
} from '../reportExport';
import { ReportTransport, serverTransport } from '../reportApi';

const out = {
	columns: [
		{ key: 'rm', label: 'RM', kind: 'DIMENSION' },
		{ key: 'rm_label', hidden: true },
		{ key: 'month', label: 'Month', kind: 'DATE' },
		{ key: 'value', label: 'Agreement value', kind: 'MEASURE', format: 'MONEY' },
		{ key: 'secret', label: 'Hidden', hidden: true },
	],
	rows: [
		{ rm: 'u1', rm_label: 'Asha, R', month: '2026-11-01', value: 45000000, secret: 1 },
		{ rm: 'u2', month: '2026-12-01' },
	],
} as any;

describe('the export rows', () => {
	test('header row first, then labels for dimensions and raw measures, hidden columns out', () => {
		expect(exportRows(out)).toEqual([
			['RM', 'Month', 'Agreement value'],
			['Asha, R', '2026-11-01', 45000000],
			['u2', '2026-12-01', undefined],
		]);
	});

	test('the CSV is these rows (unchanged output)', () => {
		expect(toCsv(out)).toBe(
			'RM,Month,Agreement value\r\n"Asha, R",2026-11-01,45000000\r\nu2,2026-12-01,\r\n',
		);
	});
});

describe('the Excel request', () => {
	test('cells the spreadsheet endpoint takes: never a null, numbers stay numbers', () => {
		expect(sheetCell(null)).toBe('');
		expect(sheetCell(undefined)).toBe('');
		expect(sheetCell(NaN)).toBe('');
		expect(sheetCell(12.5)).toBe(12.5);
		expect(sheetCell(false)).toBe(false);
		expect(sheetCell('=SUM(A1)')).toBe('=SUM(A1)');
		expect(sheetCell({ a: 1 })).toBe('{"a":1}');
	});

	test('type XLSX, the file name, the same rows as the CSV with the header row first', () => {
		expect(excelRequest(out, 'Leads 2026-12-11.xlsx')).toEqual({
			type: 'XLSX',
			name: 'Leads 2026-12-11.xlsx',
			data: [
				['RM', 'Month', 'Agreement value'],
				['Asha, R', '2026-11-01', 45000000],
				['u2', '2026-12-01', ''],
			],
		});
	});

	test('no rows: the header row alone', () => {
		expect(excelRequest({ ...out, rows: [] }, 'x.xlsx').data).toEqual([
			['RM', 'Month', 'Agreement value'],
		]);
	});
});

describe('exportExcel', () => {
	const base = { call: async () => [], loadDoc: async () => ({}), saveDoc: async () => {} };
	let clicks: string[];
	let orig: () => void;
	beforeEach(() => {
		clicks = [];
		(URL as any).createObjectURL = jest.fn(() => 'blob:x');
		(URL as any).revokeObjectURL = jest.fn();
		orig = HTMLAnchorElement.prototype.click;
		HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
			clicks.push(this.download);
		};
	});
	afterEach(() => {
		HTMLAnchorElement.prototype.click = orig;
	});

	test('POSTs the request to api/core/spreadsheet and downloads the answer', async () => {
		const postFile = jest.fn(async () => new Blob(['PK'], { type: 'application/x' }));
		const t: ReportTransport = { ...base, postFile };
		expect(await exportExcel(t, out, 'Leads 2026-12-11.xlsx')).toBe('');
		expect(SPREADSHEET_PATH).toBe('api/core/spreadsheet');
		expect(postFile).toHaveBeenCalledWith(
			'api/core/spreadsheet',
			excelRequest(out, 'Leads 2026-12-11.xlsx'),
		);
		expect(clicks).toEqual(['Leads 2026-12-11.xlsx']);
	});

	test('a refusal, an empty answer and a transport without files read plainly', async () => {
		const refused: ReportTransport = {
			...base,
			postFile: async () => {
				throw new Error('The file could not be made (500).');
			},
		};
		expect(await exportExcel(refused, out, 'x.xlsx')).toBe('The file could not be made (500).');
		const empty: ReportTransport = { ...base, postFile: async () => new Blob([]) };
		expect(await exportExcel(empty, out, 'x.xlsx')).toBe('The Excel file did not come back.');
		expect(await exportExcel(base, out, 'x.xlsx')).toMatch(/not set up/);
		expect(clicks).toEqual([]);
	});

	test('the server transport posts with the token and reads the answer as a file', async () => {
		const blob = new Blob(['PK']);
		(axios.post as jest.Mock).mockResolvedValueOnce({ data: blob });
		const body = excelRequest(out, 'x.xlsx');
		expect(await serverTransport.postFile!('/api/core/spreadsheet', body)).toBe(blob);
		const [path, sent, opts] = (axios.post as jest.Mock).mock.calls[0];
		expect(path).toBe('api/core/spreadsheet');
		expect(sent).toBe(body);
		expect(opts.responseType).toBe('blob');
		expect(opts.headers).toBeDefined();
	});

	test('the server transport turns an HTTP failure into a plain message', async () => {
		(axios.post as jest.Mock).mockRejectedValueOnce({ response: { status: 400, data: {} } });
		await expect(serverTransport.postFile!('api/core/spreadsheet', {})).rejects.toThrow(
			'The file could not be made (400).',
		);
	});
});
