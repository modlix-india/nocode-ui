import { registerParts } from '../modelLoader';
import { normalizeSceneDocument, validateSceneDocument } from '../sceneDocument';
import { fovForAspect, updateModels, type SceneHandle } from '../sceneRuntime';

/**
 * three is ESM and Jest here transforms only TypeScript, so these stand in for
 * the few members the code touches. The quaternion records turns as plain
 * numbers: enough to see a turn being added twice, which is the bug to catch.
 */
class FakeTurn {
	constructor(
		public x = 0,
		public y = 0,
	) {}
	copy(o: FakeTurn) {
		this.x = o.x;
		this.y = o.y;
		return this;
	}
	clone() {
		return new FakeTurn(this.x, this.y);
	}
}

const part = (name: string, children: any[] = []): any => ({
	name,
	quaternion: new FakeTurn(),
	rotateX(a: number) {
		this.quaternion.x += a;
	},
	rotateY(a: number) {
		this.quaternion.y += a;
	},
	traverse(fn: (n: any) => void) {
		fn(this);
		for (const c of children) c.traverse(fn);
	},
});

const handle = (): SceneHandle =>
	({
		objects: new Map(),
		mixers: [],
		followers: [],
		frame: { seconds: 0, pointer: { x: 0, y: 0 } },
	}) as unknown as SceneHandle;

const docWith = (extra: object = {}, timeline: object = {}) =>
	normalizeSceneDocument({
		objects: [{ id: 'robot', source: { kind: 'gltf', url: 'a.glb' }, ...extra }],
		timeline,
	});

const DEG = Math.PI / 180;
const TRACK = {
	target: 'objects.robot/lamp.material.opacity',
	keys: [
		{ t: 0, v: 0 },
		{ t: 1, v: 1 },
	],
};

describe('registerParts', () => {
	it('makes a named part reachable by object id and name', () => {
		const h = handle();
		const lamp = part('lamp');
		registerParts(h, docWith().objects[0], part('scene', [part('head', [lamp])]));
		expect(h.objects.get('robot/lamp')).toBe(lamp);
	});

	it('keeps the first of two parts sharing a name', () => {
		const h = handle();
		const first = part('bolt');
		registerParts(h, docWith().objects[0], part('scene', [first, part('bolt')]));
		expect(h.objects.get('robot/bolt')).toBe(first);
	});

	it('registers a follower only when the part exists', () => {
		const doc = docWith({ pointerFollow: { node: 'head', yaw: 20, pitch: 10 } });
		const found = handle();
		registerParts(found, doc.objects[0], part('scene', [part('head')]));
		expect(found.followers).toHaveLength(1);

		const missing = handle();
		registerParts(missing, doc.objects[0], part('scene', [part('torso')]));
		expect(missing.followers).toHaveLength(0);
	});
});

describe('updateModels', () => {
	it('does not add the turn again while the animation holds still', () => {
		// The mixer writes nothing when a value is unchanged, so without the
		// restore the head keeps winding round for as long as it is at rest.
		const h = handle();
		const node = part('head');
		h.followers.push({ node, yaw: 20, pitch: 10 });
		h.frame.pointer = { x: 1, y: 1 };
		for (let i = 0; i < 50; i++) updateModels(h, docWith(), 0.016);
		expect(node.quaternion.y).toBeCloseTo(20 * DEG, 6);
		expect(node.quaternion.x).toBeCloseTo(-10 * DEG, 6);
	});

	it('adds the turn on top of wherever the animation put the part', () => {
		const h = handle();
		const node = part('head');
		h.followers.push({ node, yaw: 20, pitch: 10 });
		h.frame.pointer = { x: 1, y: 0 };
		h.mixers.push({ update: () => (node.quaternion.y = 0.5) });
		updateModels(h, docWith(), 0.016);
		updateModels(h, docWith(), 0.016);
		expect(node.quaternion.y).toBeCloseTo(0.5 + 20 * DEG, 6);
	});

	it('runs the clip on the timeline clock when the timeline has tracks', () => {
		const h = handle();
		const mixer = { setTime: jest.fn(), update: jest.fn() };
		h.mixers.push(mixer);
		h.frame.seconds = 7.5;
		updateModels(h, docWith({}, { tracks: [TRACK] }), 0.016);
		expect(mixer.setTime).toHaveBeenCalledWith(7.5);
		expect(mixer.update).not.toHaveBeenCalled();
	});

	it('leaves a model with no timeline tracks on its own clock', () => {
		const h = handle();
		const mixer = { setTime: jest.fn(), update: jest.fn() };
		h.mixers.push(mixer);
		updateModels(h, docWith(), 0.016);
		expect(mixer.update).toHaveBeenCalledWith(0.016);
		expect(mixer.setTime).not.toHaveBeenCalled();
	});
});

describe('fovForAspect', () => {
	const width = (fov: number, aspect: number) => Math.tan((fov * DEG) / 2) * aspect;

	it('changes nothing at or above the minimum, or when it is off', () => {
		expect(fovForAspect(28, 1.6, 1)).toBe(28);
		expect(fovForAspect(28, 1, 1)).toBe(28);
		expect(fovForAspect(28, 0.4, 0)).toBe(28);
	});

	it('keeps the same width in view on a narrow canvas', () => {
		const fov = fovForAspect(28, 0.46, 1);
		expect(fov).toBeGreaterThan(28);
		expect(width(fov, 0.46)).toBeCloseTo(width(28, 1), 6);
	});
});

describe('the document fields', () => {
	it('leaves pointerFollow out unless a node is named', () => {
		expect('pointerFollow' in docWith().objects[0]).toBe(false);
		expect('pointerFollow' in docWith({ pointerFollow: { yaw: 5 } }).objects[0]).toBe(false);
		expect(docWith({ pointerFollow: { node: 'head' } }).objects[0].pointerFollow).toEqual({
			node: 'head',
			yaw: 20,
			pitch: 10,
		});
	});

	it('accepts a track on a part, and still refuses one on an unknown object', () => {
		const about = (target: string) =>
			validateSceneDocument(docWith({}, { tracks: [{ ...TRACK, target }] })).filter(e =>
				e.includes('Timeline'),
			);
		expect(about('objects.robot/lamp.material.opacity')).toEqual([]);
		expect(about('objects.ghost/lamp.material.opacity')).toHaveLength(1);
	});
});
