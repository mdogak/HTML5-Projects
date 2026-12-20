# Strata CT Explorer

[Open the viewer](https://mdogak.github.io/HTML5-Projects/ct-explorer/). It runs in a WebGL 2 browser. Download index.html for offline use. The bundled viewer has no external scripts, analytics, data endpoints or automatic storage. Use trusted files only. A CT pack, exported model or preloaded HTML contains sensitive anatomy. Keep it outside source control. Clear releases the active study from the viewer. It does not delete local files, exports, embedded HTML data or browser history.

## Opening data

- Choose a locally stored CT pack for individual structures. Use the Windows converter below to build one. Phone users should start here and use Light mesh detail for large packs.
- Open an unencrypted ZIP under 4 GB or a DICOM folder, select a series and acquisition, then Reconstruct. Supported inputs are conventional axial LPS, single-frame, 16-bit uncompressed implicit or explicit little-endian CT. Position, spacing, orientation and rescale tags are required. Localizers, unsupported frames and unreadable files may be skipped. Confirm slice counts. Irregular spacing, duplicates and tilted stacks are rejected. The app cannot detect uniformly missing slices. The browser path produces a density surface, not AI labels.
- NIfTI browser input assumes little-endian int16 axial LPS CT in mm and HU. For different orientations try the desktop converter. PNG and JPEG filenames are sorted numerically. Only the red channel is used. The preview assumes unit spacing, with no calibrated measurements or anatomical orientation.
- Balanced samples up to 256 pixels across. Light samples up to 160. Full keeps up to 512 pixels per side. Use desktop for large volumes. If a mobile tab reloads, choose a smaller input on desktop. There is no guarantee a very large scan will fit mobile memory.

## Controls

Drag, pinch, pan, tap to select, double tap to center. R/L refer to patient right and left. 4 views links a 3D surface pick to the three orthogonal image planes. Use the sliders or tap slices. Threshold changes switch segmented models to an intensity surface that can include equipment, contrast or unrelated tissue. CT volume uses 8-bit GPU sampling and a threshold transfer function. Maximum intensity projects dense voxels. Volume picking is unavailable. Slab width applies to active planes, and Sweep moves the first one.

Distance and angle require two and three points respectively. Triangle area uses three points in 3D. Sampling snaps slices to voxels. Tap records to rename, export CSV or delete. Coordinates use mm from volume center in LPS axes. Volumes use sampled label counts. Mesh area includes artificial caps where the scan ends. Measurements depend on sampling and model error. Automated labels are estimates and may be wrong or absent. The external outline uses a threshold and largest 2D component. Smoothing and light meshes can remove small structures.

Exports include whole visible surfaces without clipping. STL and OBJ use mm. GLB and USDZ use meters with Y up. Choose life size or quarter scale for USDZ and tap View in AR after generation. PNG captures the 3D canvas. Masks ZIP includes unsigned byte labels in x-fastest order and JSON spacing, dimensions and labels. No patient origin is stored. Check mesh integrity before printing. There is no automatic watertight repair. Clear any exported files separately.

## Windows converter

Install 64-bit Python 3.12 with the py launcher. Download the project and run Setup.cmd in this directory. Drag the archive or folder onto Convert.cmd and select the index printed for the desired acquisition. It creates Local.ctpack. The first AI run downloads model weights and may need several GB of disk and RAM. CPU processing may take minutes. The converter uses a dedicated configuration with usage reporting disabled. Use local, non-synced storage for private scans. For a pack without AI or full sampling, run the following in the project directory. Use a different output name for each run.

    .venv\Scripts\python prepare.py "C:\Scans\Study.zip" --output Review.ctpack
    .venv\Scripts\python prepare.py "C:\Scans\Study.zip" --ai --full --output Desktop.ctpack

TotalSegmentator uses its fast 3 mm model and resamples predictions into the source grid. The converter skips very small labels and the two cyst categories. Thin, small or partial structures are especially uncertain. Use only for educational visualization. No clinical validation. See [Wasserthal et al., Radiology AI](https://doi.org/10.1148/ryai.230024).

## Development and verification

Run npm ci and node build.cjs from this folder to rebuild index.html. Only publish the application. Do not add scan files. See LICENSES.txt for browser dependency notices.

Checked in Chromium with a real CT archive and a reduced local pack. Compared decoded voxel samples with independent Python output, checked finite geometry and indices, viewed linked slices and volume rendering and compared STL and GLB dimensions. Windows launchers, physical iPhone Safari, AR placement, all input variants, large-volume limits and diagnostic performance are unverified.
