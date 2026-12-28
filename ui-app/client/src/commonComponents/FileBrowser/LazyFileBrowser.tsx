import { ImageResizer2 } from './ImageResizer2';
import { usedComponents } from '../../App/usedComponents';
import axios from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';
import { imageURLForFile } from '.';
import { MESSAGE_TYPE, addMessage } from '../../App/Messages/Messages';
import { LOCAL_STORE_PREFIX } from '../../constants';
import { getDataFromPath } from '../../context/StoreContext';
import { shortUUID } from '../../util/shortUUID';
import { uploadFailureMessage } from './uploadFailure';

const RESIZABLE_EXT = new Set<string>(['jpg', 'jpeg', 'jpe', 'png']);

const TRANSPARENT_EXT = new Set<string>(['png', 'webp', 'avif']);

const FOLDER_SVG = 'api/files/static/file/SYSTEM/icons/folder.svg';

async function uploadFile(
	file: FileList,
	setInProgress: (value: ((prevState: boolean) => boolean) | boolean) => void,
	resourceType: string | undefined,
	path: string,
	clientCode: string | undefined,
	headers: any,
	setSomethingChanged: (value: ((prevState: number) => number) | number) => void,
) {
	setInProgress(true);
	try {
		let url = `/api/files/${resourceType}/${path}/`;
		url = url.replaceAll('//', '/');
		if (clientCode) {
			url += `?clientCode=${clientCode}`;
		}
		// One request per file: the files service keeps only the first `file` part of a multipart upload, so
		// several files in one form lost all but the first (CXZ-1208).
		for (const f of Array.from(file)) {
			const formData = new FormData();
			formData.append('file', f);
			try {
				await axios.post(url, formData, { headers });
			} catch (e) {
				// Each failed file says so; the rest still go up (CXZ-2254).
				console.error('Upload failed:', f.name, f.size, e);
				const message = uploadFailureMessage(f, e);
				if (message) addMessage(MESSAGE_TYPE.ERROR, message, true, '', { sticky: true });
			}
		}
	} catch (e) {
	} finally {
		setInProgress(false);
		setSomethingChanged(Date.now());
	}
}

// A start location written without its leading slash ('eventtracker/invitationDesign') was joined straight onto
// the resource type, '/api/files/staticeventtracker/...', which 404s: the browser listed nothing and every upload
// went nowhere, without a message.
/**
 * The files service path that creates `name` inside the folder `path` (LZT-2931): segments joined
 * with single slashes and each one URI encoded. At the root (`'/'` or `''`) the old template sent
 * `directory///name` (refused with 400) or no name at all, so Create folder never saved.
 */
export function newFolderPath(path: string | undefined, name: string): string {
	return [...(path ?? '').split('/'), ...name.split('/')]
		.map(e => e.trim())
		.filter(e => e !== '')
		.map(encodeURIComponent)
		.join('/');
}

export function withLeadingSlash(location?: string): string | undefined {
	if (!location) return location;
	return location.startsWith('/') ? location : '/' + location;
}

// With restrictNavigationToTopLevel the crumbs show the path from the start folder down ('420/Channel Partner' for
// '/_withInSubClient/products/420/Channel Partner'). A crumb click used to set that display text as the path, so the
// listing asked for '/api/files/static420' and the browser went blank. This turns a crumb back into the real path.
export function crumbTargetPath(
	crumbPath: string,
	startLocation?: string,
	restricted?: boolean,
): string {
	if (!restricted || !startLocation || startLocation === '/')
		return crumbPath === '' ? '/' : crumbPath;
	const trimmed = startLocation.endsWith('/')
		? startLocation.substring(0, startLocation.length - 1)
		: startLocation;
	const parent = trimmed.substring(0, trimmed.lastIndexOf('/'));
	return `${parent}/${crumbPath}`;
}

export default function FileBrowser({
	selectedFile,
	onChange,
	resourceType = 'static',
	startLocation: givenStartLocation,
	restrictNavigationToTopLevel,
	fileUploadSizeLimit,
	restrictUploadType,
	restrictSelectionType,
	selectionType,
	hideUploadFile,
	hideEdit,
	hideCreateFolder,
	hideDelete,
	fileCategory,
	cropToWidth,
	cropToHeight,
	cropToCircle,
	cropToMaxWidth,
	cropToMaxHeight,
	cropToMinWidth,
	cropToMinHeight,
	cropToAspectRatio,
	editOnUpload,
	clientCode,
	allowMultipleSelection,
}: Readonly<FileBrowserProps>) {
	const startLocation = withLeadingSlash(givenStartLocation);
	const [filter, setFilter] = useState('');
	const [path, setPath] = useState(startLocation ?? '/');
	const [files, setFiles] = useState<any>();
	const [inProgress, setInProgress] = useState(false);
	const [newFolder, setNewFolder] = useState(false);
	const [newFolderName, setNewFolderName] = useState('');
	const [file, setFile] = useState<any>();
	const [imageResizerURL, setImageResizerURL] = useState('');
	const [isTransparent, setIsTransparent] = useState(false);
	const [showFullScreen, setShowFullScreen] = useState(false);
	const [fileSelection, setFileSelection] = useState<any>();
	const [somethingChanged, setSomethingChanged] = useState(Date.now());
	const [deleteObject, setDeleteObject] = useState<any>();
	const setPathAndClearFilter = useCallback(
		(v: string) => {
			setPath(v);
			setFilter('');
		},
		[setPath, setFilter],
	);

	useEffect(() => usedComponents.using('FileBrowser'), []);

	useEffect(() => {
		if (startLocation || !selectedFile) return;

		const startPath = `/api/files/${resourceType}/file/`;
		let pathIndex = selectedFile.indexOf(startPath);
		if (pathIndex == -1) return;
		let finPath = selectedFile.substring(pathIndex + startPath.length);
		pathIndex = finPath.indexOf('/');
		if (pathIndex != -1) finPath = finPath.substring(pathIndex);
		pathIndex = finPath.lastIndexOf('/');
		if (pathIndex != -1) finPath = finPath.substring(0, pathIndex);

		setPathAndClearFilter(finPath);
	}, [startLocation, selectedFile, setPathAndClearFilter, resourceType]);

	const headers: any = {
		Authorization: getDataFromPath(`${LOCAL_STORE_PREFIX}.AuthToken`, []),
	};
	if (globalThis.isDebugMode)
		headers['x-debug'] = (globalThis.isFullDebugMode ? 'full-' : '') + shortUUID();

	const axiosAborter = useRef<AbortController | undefined>(undefined);

	useEffect(() => {
		setInProgress(true);

		axiosAborter.current?.abort();

		(async () => {
			try {
				let url = `/api/files/${resourceType}${path}?size=200`;
				if (fileCategory?.length) url += `&fileType=${fileCategory}`;
				if (filter.trim() !== '') url += `&filter=${filter}`;
				if (clientCode) url += `&clientCode=${clientCode}`;
				axiosAborter.current = new AbortController();
				setFiles(undefined);
				const response = await axios.get(url, {
					signal: axiosAborter.current.signal,
					headers,
				});
				setFiles(response.data);
			} catch (error: any) {
				if (error.response && error.response.status === 403) {
					console.error('Access forbidden: ', error.response);
				} else {
					console.error('An error occurred: ', error);
				}
			} finally {
				setInProgress(false);
			}
		})();
	}, [
		path,
		resourceType,
		filter,
		setFiles,
		setInProgress,
		somethingChanged,
		fileCategory,
		clientCode,
		axiosAborter.current,
	]);

	const newFolderDiv = newFolder ? (
		<div className="_eachFile">
			<div className="_image" style={{ backgroundImage: `url('${FOLDER_SVG}')` }} />
			<input
				type="text"
				className="_imageLabel"
				placeholder="folderName"
				autoFocus={true}
				onChange={e => setNewFolderName(e.target.value)}
				onBlur={() => {
					setNewFolder(false);
					setNewFolderName('');
				}}
				onKeyUp={async e => {
					if (e.key !== 'Enter') return;
					e.preventDefault();
					e.stopPropagation();

					setInProgress(true);
					try {
						const folder = newFolderPath(path, newFolderName);
						if (!folder) return;
						let url = `/api/files/${resourceType}/directory/${folder}`;
						if (clientCode) {
							url += `?clientCode=${clientCode}`;
						}
						await axios.post(url, undefined, { headers });
						setNewFolder(false);
						setNewFolderName('');
						setSomethingChanged(Date.now());
					} catch (error) {
						console.error('Error creating folder:', error);
						// alert('An error occurred while creating the folder.');
					} finally {
						setInProgress(false);
					}
				}}
			/>
		</div>
	) : (
		<></>
	);

	const uploadDiv = hideUploadFile ? undefined : (
		<div className="_upload">
			<svg width="14" height="14" viewBox="0 0 14 14">
				<path
					d="M7.875 2.98813V9.62479C7.875 10.1088 7.48398 10.4998 7 10.4998C6.51602 10.4998 6.125 10.1088 6.125 9.62479V2.98813L4.11797 4.99526C3.77617 5.33708 3.22109 5.33708 2.8793 4.99526C2.5375 4.65345 2.5375 4.09834 2.8793 3.75653L6.3793 0.25636C6.72109 -0.0854534 7.27617 -0.0854534 7.61797 0.25636L11.118 3.75653C11.4598 4.09834 11.4598 4.65345 11.118 4.99526C10.7762 5.33708 10.2211 5.33708 9.8793 4.99526L7.875 2.98813ZM1.75 9.62479H5.25C5.25 10.5901 6.03477 11.3749 7 11.3749C7.96523 11.3749 8.75 10.5901 8.75 9.62479H12.25C13.2152 9.62479 14 10.4096 14 11.3749V12.2499C14 13.2152 13.2152 14 12.25 14H1.75C0.784766 14 0 13.2152 0 12.2499V11.3749C0 10.4096 0.784766 9.62479 1.75 9.62479ZM11.8125 12.4687C11.9865 12.4687 12.1535 12.3995 12.2765 12.2765C12.3996 12.1534 12.4688 11.9865 12.4688 11.8124C12.4688 11.6383 12.3996 11.4714 12.2765 11.3483C12.1535 11.2253 11.9865 11.1561 11.8125 11.1561C11.6385 11.1561 11.4715 11.2253 11.3485 11.3483C11.2254 11.4714 11.1562 11.6383 11.1562 11.8124C11.1562 11.9865 11.2254 12.1534 11.3485 12.2765C11.4715 12.3995 11.6385 12.4687 11.8125 12.4687Z"
					fill="currentColor"
				/>
			</svg>
			Upload from device
			<input
				className="_peInput"
				key={shortUUID()}
				type="file"
				multiple={allowMultipleSelection && !editOnUpload}
				onChange={async e => {
					if (!e.target.files?.length) return;

					if (e.target.files?.length !== 1) {
						await uploadFile(
							e.target.files,
							setInProgress,
							resourceType,
							path,
							clientCode,
							headers,
							setSomethingChanged,
						);
						return;
					}

					const file = e.target.files[0];
					if (fileUploadSizeLimit && file.size > fileUploadSizeLimit * 1000 * 1000) {
						alert('File size exceeds the limit');
						return;
					}
					const extension = file?.name?.split('.').pop()?.toLowerCase();
					if (restrictUploadType && !restrictUploadType.includes(extension ?? '')) {
						alert(
							'File type not allowed, please upload only of type ' +
								restrictUploadType,
						);
						return;
					}

					if (editOnUpload && RESIZABLE_EXT.has(extension ?? '')) {
						let fr = new FileReader();
						fr.onload = function () {
							if (!fr.result || typeof fr.result != 'string') return;
							setFile(file);
							setImageResizerURL(fr.result);
							setIsTransparent(TRANSPARENT_EXT.has(extension ?? ''));
						};
						fr.readAsDataURL(file);
						return;
					}

					await uploadFile(
						e.target.files,
						setInProgress,
						resourceType,
						path,
						clientCode,
						headers,
						setSomethingChanged,
					);
				}}
			/>
		</div>
	);

	let confirmationBox;

	if (deleteObject) {
		confirmationBox = (
			<div
				className="_confirmationBox"
				onClick={e =>
					e.target === e.currentTarget ? setDeleteObject(undefined) : undefined
				}
			>
				<div className="_confirmationBoxContent">
					<p>Are you sure you want to delete "{deleteObject.name}" ?</p>
					<div className="_confirmationBoxButtons">
						<button
							onClick={async () => {
								setInProgress(true);
								try {
									let deleteUrl = `/api/files/${resourceType}/${deleteObject.filePath
										.split('/')
										.map(encodeURIComponent)
										.join('/')}`;
									if (clientCode) {
										deleteUrl += `?clientCode=${clientCode}`;
									}
									await axios.delete(deleteUrl, {
										headers,
									});
									setInProgress(false);
									setDeleteObject(undefined);
									setSomethingChanged(Date.now());
								} catch (error) {
									setInProgress(false);
									console.error('Error deleting file:', error);
								}
							}}
						>
							Yes
						</button>
						<button onClick={() => setDeleteObject(undefined)}>No</button>
					</div>
				</div>
			</div>
		);
	}

	let content;

	if (inProgress)
		content = (
			<svg xmlns="http://www.w3.org/2000/svg" width="44" height="70" viewBox="0 0 54 70">
				<path
					id="Subtraction_4"
					data-name="Subtraction 4"
					d="M-2077-648h-36a8.888,8.888,0,0,1-9-8.75v-52.5a8.888,8.888,0,0,1,9-8.75h22.5v17.5a4.444,4.444,0,0,0,4.5,4.375h18v39.375A8.888,8.888,0,0,1-2077-648Zm1-37v9h2v-9Zm-5,0v9h2v-9Zm-5,0v9h2v-9Zm-5,0v9h2v-9Zm-5,0v9h2v-9Zm-5,0v9h2v-9Zm-5,0v9h2v-9Zm-5,0v9h2v-9Zm-5,0v9h2v-9Zm48-15.5h-18V-718l18,17.5Z"
					transform="translate(2122 718)"
					fill="#eee"
				/>
			</svg>
		);
	else
		content = (
			<>
				{newFolderDiv}
				{files?.content?.map((e: any) => {
					const selectable = isSelectable(e, selectionType, restrictSelectionType);

					let deleteButton;

					if (!hideDelete && e.directory && selectionType === '_files') {
						deleteButton = (
							<div
								className="_deleteInner"
								title="Delete"
								tabIndex={0}
								onClick={ev => {
									ev.stopPropagation();
									ev.preventDefault();
									setDeleteObject(e);
								}}
							>
								<svg viewBox="0 0 22 24">
									<path
										fill="currentColor"
										d="M8.373,2.419,7.44,3.75H14.56l-.933-1.331A.406.406,0,0,0,13.3,2.25H8.7a.394.394,0,0,0-.329.169Zm7.219-1.247,1.8,2.578h3.428A1.15,1.15,0,0,1,22,4.875,1.15,1.15,0,0,1,20.821,6h-.393V20.25A3.841,3.841,0,0,1,16.5,24H5.5a3.841,3.841,0,0,1-3.929-3.75V6H1.179A1.15,1.15,0,0,1,0,4.875,1.15,1.15,0,0,1,1.179,3.75H4.606l1.8-2.583A2.8,2.8,0,0,1,8.7,0h4.6a2.8,2.8,0,0,1,2.288,1.167ZM3.929,6V20.25A1.535,1.535,0,0,0,5.5,21.75h11a1.535,1.535,0,0,0,1.571-1.5V6ZM7.857,9v9.75a.787.787,0,0,1-1.571,0V9A.787.787,0,0,1,7.857,9Zm3.929,0v9.75a.787.787,0,0,1-1.571,0V9a.787.787,0,0,1,1.571,0Zm3.929,0v9.75a.787.787,0,0,1-1.571,0V9a.787.787,0,0,1,1.571,0Z"
									/>
								</svg>
							</div>
						);
					}

					return (
						<div
							key={e.name}
							title={`${e.name}`}
							className={`_eachFile ${e.directory ? '_directory' : '_file'} ${
								selectable ? '_selectable' : '_unselectable'
							} ${e.name === fileSelection?.name ? '_selected' : ''} `}
							onClick={() => {
								if (selectable) {
									setFileSelection(
										e.name === fileSelection?.name ? undefined : e,
									);
									return;
								}
								if (!e.directory || selectionType != '_files') return;
								setPathAndClearFilter(e.filePath);
							}}
							onDoubleClick={() => {
								if (e.directory) {
									setPathAndClearFilter(e.filePath);
									return;
								}
								if (!selectable) return;
								setFileSelection(e);
								onChange(e.url, e.type, e.directory);
							}}
						>
							{deleteButton}
							<div
								className="_image"
								ref={ref => {
									if (!ref?.style || ref.style.backgroundImage) return;

									const el = ref;
									void (async () => {
										el.style.backgroundImage =
											"url('" +
											(await imageURLForFile(
												e.url,
												e.directory,
												e.type,
												96,
												96,
											)) +
											"')";
									})();
								}}
							/>
							<p className="_imageLabel">
								{e.name
									? e.name.length < 19
										? e.name
										: e.name.substring(0, 17) + '...'
									: ''}
							</p>
						</div>
					);
				})}
			</>
		);

	let actualPath = path ?? '/';
	const restrictedCrumbs = !!(
		startLocation &&
		restrictNavigationToTopLevel &&
		startLocation != '/'
	);
	if (startLocation && restrictNavigationToTopLevel && startLocation != '/') {
		actualPath = actualPath.substring(
			startLocation.length + (startLocation.endsWith('/') ? 1 : 0),
		);
		const startPart =
			(startLocation.endsWith('/')
				? startLocation.substring(0, startLocation.length - 1)
				: startLocation
			)
				.split('/')
				.pop() ?? '';
		actualPath = startPart + (actualPath.startsWith('/') ? '' : '/') + actualPath;
	}

	const paths: React.JSX.Element[] = actualPath.split('/').flatMap((e, i, arr) => {
		if (e === '' && i === arr.length - 1) return [];
		const eachPart = [];
		const spath = arr.slice(0, i + 1).join('/');
		eachPart.push(
			<div
				className="_pathPart"
				key={e}
				onClick={() =>
					setPathAndClearFilter(crumbTargetPath(spath, startLocation, restrictedCrumbs))
				}
			>
				{e !== '' ? e : 'All'}
			</div>,
		);

		eachPart.push(
			<div className="_pathSeparator" key={e + 'sep'}>
				<Sperator />
			</div>,
		);
		return eachPart;
	});

	paths.pop();

	let deletButton;

	if (!hideDelete) {
		deletButton = (
			<button
				className="_deleteBtn"
				title="Delete"
				tabIndex={0}
				disabled={!fileSelection}
				onClick={() => setDeleteObject(fileSelection)}
			>
				Delete
			</button>
		);
	}

	let editButton;

	if (!hideEdit && RESIZABLE_EXT.has(fileSelection?.type?.toLowerCase() ?? '')) {
		editButton = (
			<button
				className="_editBtn"
				title="Edit"
				tabIndex={0}
				onClick={() => {
					setImageResizerURL(fileSelection.url);
					setIsTransparent(TRANSPARENT_EXT.has(fileSelection.type));
				}}
			>
				Edit
			</button>
		);
	}

	let selectButton;

	const hasCrop = !!(
		cropToWidth ??
		cropToHeight ??
		cropToMaxWidth ??
		cropToMaxHeight ??
		cropToMinWidth ??
		cropToMinHeight ??
		cropToAspectRatio
	);

	if (!hasCrop) {
		selectButton = (
			<button
				className="_selectBtn"
				title="Select"
				tabIndex={0}
				disabled={!fileSelection || fileSelection.url === selectedFile}
				onClick={() => {
					if (fileSelection && fileSelection.url !== selectedFile) {
						onChange(fileSelection?.url, fileSelection?.type, fileSelection?.directory);
					}
				}}
			>
				Select
			</button>
		);
	}

	let deselectButton;

	if (selectedFile) {
		deselectButton = (
			<button
				className="_deselectBtn"
				title="Deselect"
				tabIndex={0}
				onClick={() =>
					onChange(fileSelection?.url, fileSelection?.type, fileSelection?.directory)
				}
			>
				Deselect
			</button>
		);
	}

	let imageResizerPopup;

	if (imageResizerURL) {
		imageResizerPopup = (
			<div
				className="_popupBackground"
				onClick={e => {
					if (e.target !== e.currentTarget) return;
					setImageResizerURL('');
					setIsTransparent(false);
					setFile(undefined);
				}}
			>
				<div
					className={`_popupContainer  _imageResizerContainer ${
						showFullScreen ? '_fullScreen' : ''
					}`}
				>
					<div
						className="_fullScreenButton"
						onClick={() => setShowFullScreen(!showFullScreen)}
					>
						{showFullScreen ? <ToSmallScreen /> : <ToFullScreen />}
					</div>
					<ImageResizer2
						url={imageResizerURL}
						cropToWidth={cropToWidth}
						cropToHeight={cropToHeight}
						cropToCircle={cropToCircle}
						cropToMaxWidth={cropToMaxWidth}
						cropToMaxHeight={cropToMaxHeight}
						cropToMinWidth={cropToMinWidth}
						cropToMinHeight={cropToMinHeight}
						cropToAspectRatio={cropToAspectRatio}
						isTransparent={isTransparent}
						fileName={imageResizerURL.startsWith('data') ? '' : fileSelection?.name}
						onClose={() => {
							setImageResizerURL('');
							setIsTransparent(false);
							setFile(undefined);
						}}
						onSave={async (props: any) => {
							try {
								const formData = new FormData();

								if (file || imageResizerURL.startsWith('data'))
									formData.append('file', file);
								else formData.append('path', imageResizerURL);

								if (!hasCrop) formData.append('override', 'true');
								if (props.imageSize.width)
									formData.append('width', props.imageSize.width);
								if (props.imageSize.height)
									formData.append('height', props.imageSize.height);

								if (props.rotate) formData.append('rotation', props.rotate);

								if (props.crop) {
									formData.append('cropAreaX', props.crop.x);
									formData.append('cropAreaY', props.crop.y);
									formData.append('cropAreaWidth', props.crop.width);
									formData.append('cropAreaHeight', props.crop.height);
								}

								if (props.flipHorizontal) formData.append('flipHorizontal', 'true');
								if (props.flipVertical) formData.append('flipVertical', 'true');
								if (props.bgColor)
									formData.append('backgroundColor', props.bgColor);
								if (props.fileName) formData.append('fileName', props.fileName);

								let url = `/api/files/transform/${resourceType}/${path
									.split('/')
									.map(encodeURIComponent)
									.join('/')}`;
								if (clientCode) {
									url += `?clientCode=${clientCode}`;
								}

								const fileObject = await axios.post(url, formData, {
									headers,
								});

								onChange(
									fileObject.data.url,
									fileObject.data.type,
									fileObject.data.directory,
								);
								setFileSelection(fileObject.data);
								setImageResizerURL('');
								setIsTransparent(false);
								setFile(undefined);
								setSomethingChanged(Date.now());
							} catch (err) {}
						}}
					/>
				</div>
			</div>
		);
	}

	return (
		<div className="_fileBrowser">
			<div className="_searchUploadContainer">
				<div className="_searchInputContainer">
					<i title="Search Images" className="fa fa-solid fa-search" />
					<input
						placeholder="Search Images"
						type="text"
						value={filter}
						onChange={e => setFilter(e.target.value)}
					/>
				</div>
				<CreateButton
					hideCreateFolder={hideCreateFolder}
					onClick={() => (inProgress ? undefined : setNewFolder(true))}
					fileCategory={fileCategory}
				/>
				{uploadDiv}
			</div>
			<div className="_filesContainer">
				<div className="_pathContainer">
					<div
						className="_pathFolderImage"
						style={{ backgroundImage: `url('${FOLDER_SVG}')` }}
						onClick={() => setPathAndClearFilter(startLocation ?? '/')}
					/>
					<Sperator />
					{paths}
				</div>
				<div className={`_files ${inProgress ? '_progressBar' : ''}`}>{content}</div>
			</div>
			<div className="_editBtnContainer">
				{deselectButton}
				{editButton}
				{deletButton}
				{selectButton}
			</div>
			{confirmationBox}
			{imageResizerPopup}
		</div>
	);
}

function CreateButton({
	hideCreateFolder,
	onClick,
	fileCategory,
}: {
	hideCreateFolder?: boolean;
	onClick: () => void;
	fileCategory?: string[];
}) {
	if (hideCreateFolder) return <></>;

	if (fileCategory?.length) {
		let found = false;
		for (let cat of fileCategory) {
			if (cat === 'DIRECTORIES' || cat === '') {
				found = true;
				break;
			}
		}

		if (!found) {
			return <></>;
		}
	}

	return (
		<button
			title="Create New Folder"
			className="_createFolderBtn"
			tabIndex={0}
			onClick={onClick}
		>
			Create folder
		</button>
	);
}

function Sperator() {
	return (
		<svg
			width="7"
			height="12"
			viewBox="0 0 7 12"
			fill="none"
			xmlns="http://www.w3.org/2000/svg"
		>
			<path
				d="M6.7437 5.39485C7.08543 5.72955 7.08543 6.27312 6.7437 6.60783L1.49473 11.749C1.153 12.0837 0.598028 12.0837 0.256298 11.749C-0.0854325 11.4143 -0.0854325 10.8707 0.256298 10.536L4.88742 6L0.259031 1.46402C-0.0826987 1.12931 -0.0826987 0.585741 0.259031 0.251032C0.600762 -0.0836773 1.15573 -0.0836773 1.49746 0.251032L6.74644 5.39217L6.7437 5.39485Z"
				fill="black"
				fillOpacity="0.4"
			/>
		</svg>
	);
}

function isSelectable(
	file: any,
	selectionType: string | undefined,
	restrictSelectionType: string[] | undefined,
) {
	if (restrictSelectionType?.length && restrictSelectionType.indexOf(file.type) === -1)
		return false;

	if (selectionType === '_files' && file.directory) return false;
	else if (selectionType === '_folders' && !file.directory) return false;
	return true;
}

function ToFullScreen() {
	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			width="50.892"
			height="44.667"
			viewBox="0 0 50.892 44.667"
		>
			<g
				id="Group_113"
				data-name="Group 113"
				transform="matrix(0.602, 0.799, -0.799, 0.602, 256.993, -869.183)"
			>
				<path
					id="Path_289"
					data-name="Path 289"
					d="M47.041,7.793h0a1.887,1.887,0,0,1,0,2.679l0,0a1.885,1.885,0,0,1-2.677,0h0L41.416,7.5l-.684-.69V20.565a1.885,1.885,0,1,1-3.77,0V6.813l-.684.69-2.947,2.971h0a1.895,1.895,0,0,1-2.678-2.682L37.5.938a1.884,1.884,0,0,1,.619-.393h0l.007,0a1.884,1.884,0,0,1,1.432,0h0l.007,0a1.886,1.886,0,0,1,.619.393Z"
					transform="translate(533.8 696.524)"
					stroke="#fff"
					strokeWidth="0.8"
					fill="currentColor"
				/>
				<path
					id="Path_290"
					data-name="Path 290"
					d="M47.041,7.793h0a1.887,1.887,0,0,1,0,2.679l0,0a1.885,1.885,0,0,1-2.677,0h0L41.416,7.5l-.684-.69V20.565a1.885,1.885,0,1,1-3.77,0V6.813l-.684.69-2.947,2.971h0a1.895,1.895,0,0,1-2.678-2.682L37.5.938a1.884,1.884,0,0,1,.619-.393h0l.007,0a1.884,1.884,0,0,1,1.432,0h0l.007,0a1.886,1.886,0,0,1,.619.393Z"
					transform="translate(611.497 746.376) rotate(180)"
					stroke="#fff"
					strokeWidth="0.8"
					fill="currentColor"
				/>
			</g>
		</svg>
	);
}

function ToSmallScreen() {
	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			width="50.828"
			height="44.619"
			viewBox="0 0 50.828 44.619"
		>
			<g
				id="Group_114"
				data-name="Group 114"
				transform="matrix(0.602, 0.799, -0.799, 0.602, 256.961, -869.208)"
			>
				<path
					id="Path_289"
					data-name="Path 289"
					d="M47.041,7.793h0a1.887,1.887,0,0,1,0,2.679l0,0a1.885,1.885,0,0,1-2.677,0h0L41.416,7.5l-.684-.69V20.565a1.885,1.885,0,1,1-3.77,0V6.813l-.684.69-2.947,2.971h0a1.895,1.895,0,0,1-2.678-2.682L37.5.938a1.884,1.884,0,0,1,.619-.393h0l.007,0a1.884,1.884,0,0,1,1.432,0h0l.007,0a1.886,1.886,0,0,1,.619.393Z"
					transform="translate(533.8 723.524)"
					stroke="#fff"
					strokeWidth="0.8"
					fill="currentColor"
				/>
				<path
					id="Path_290"
					data-name="Path 290"
					d="M47.041,7.793h0a1.887,1.887,0,0,1,0,2.679l0,0a1.885,1.885,0,0,1-2.677,0h0L41.416,7.5l-.684-.69V20.565a1.885,1.885,0,1,1-3.77,0V6.813l-.684.69-2.947,2.971h0a1.895,1.895,0,0,1-2.678-2.682L37.5.938a1.884,1.884,0,0,1,.619-.393h0l.007,0a1.884,1.884,0,0,1,1.432,0h0l.007,0a1.886,1.886,0,0,1,.619.393Z"
					transform="translate(611.497 719.376) rotate(180)"
					stroke="#fff"
					strokeWidth="0.8"
					fill="currentColor"
				/>
			</g>
		</svg>
	);
}
