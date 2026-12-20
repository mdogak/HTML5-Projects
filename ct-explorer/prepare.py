"""Local CT pack builder. Run with a DICOM directory, ZIP or NIfTI."""
import argparse,json,os,tempfile,zipfile,subprocess,sys
from pathlib import Path
import numpy as np
import SimpleITK as sitk
import pydicom as pd

def dicoms(files,tmp):
    groups={}
    for f in files:
        try: d=pd.dcmread(f,stop_before_pixels=True)
        except Exception: continue
        if d.get('Modality')!='CT' or 'ImagePositionPatient' not in d: continue
        key=(d.SeriesInstanceUID,d.get('AcquisitionNumber',0))
        groups.setdefault(key,[]).append((d,f))
    valid=[]
    for key,g in groups.items():
        if len(g)<3: continue
        d=g[0][0]
        print(len(valid), 'Series',d.SeriesNumber,'acquisition',key[1],len(g),'slices')
        valid.append(g)
    if not valid:raise ValueError('No conventional spatial CT series found')
    g=valid[int(input('Select index: ')) if len(valid)>1 else 0]
    ori=np.array(g[0][0].ImageOrientationPatient,float)
    normal=np.cross(*ori.reshape(2,3))
    g.sort(key=lambda p:np.dot(p[0].ImagePositionPatient,normal))
    delta=np.diff([d.ImagePositionPatient for d,f in g],axis=0)
    if not np.allclose(delta,np.median(delta@normal)*normal,atol=.025) or min(delta@normal)<.01 or any(not np.allclose(d.ImageOrientationPatient,ori) or not np.allclose(d.PixelSpacing,g[0][0].PixelSpacing) for d,f in g):
        raise ValueError('Duplicate, missing, tilted or inconsistent slices')
    reader=sitk.ImageSeriesReader()
    reader.SetFileNames([str(f) for d,f in g])
    return reader.Execute()

def pack(a,mask,path,stride):
    from scipy import ndimage as ndi
    v=sitk.GetArrayFromImage(a)
    if v.ndim!=3 or not np.allclose(a.GetDirection(),np.eye(3).flatten(),atol=.001):raise ValueError('Requires axial LPS volume')
    if not np.isfinite(v).all() or v.min() < -32768 or v.max()>32767:raise ValueError('Expected CT intensities')
    data=v[:,::stride,::stride].astype('<i2')
    spacing=list(a.GetSpacing())
    meta=dict(dims=data.shape[::-1],spacing=[spacing[0]*stride,spacing[1]*stride,spacing[2]],stride=stride,names={})
    with zipfile.ZipFile(path,'w',8,compresslevel=2) as out:
        out.writestr('ct.raw',data.tobytes())
        if mask:
            from totalsegmentator.map_to_binary import class_map
            if not all(np.allclose(getattr(a,k)(),getattr(mask,k)()) for k in ('GetSize','GetSpacing','GetOrigin','GetDirection')):raise ValueError('Misaligned mask')
            m=sitk.GetArrayFromImage(mask)[:,::stride,::stride].astype('u1')
            counts=np.bincount(m.ravel())
            for i,name in class_map['total'].items():
                if i<len(counts) and counts[i]>=40 and i not in [23,24]:
                    meta['names'][i]=name.replace('_',' ')
                elif i<len(counts) and counts[i]: m[m==i]=0
            out.writestr('labels.raw',m.tobytes())
        body=np.zeros_like(data,dtype='u1')
        for z,img in enumerate(data):
            comp,n=ndi.label(ndi.binary_opening(img>-350,iterations=2))
            if n: body[z]=ndi.binary_fill_holes(comp==1+np.argmax(np.bincount(comp.ravel())[1:]))
        out.writestr('body.raw',body.tobytes())
        out.writestr('info.json',json.dumps(meta))
        print(data.shape, len(meta['names']),'AI labels')
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('source',type=Path)
    parser.add_argument('--ai',action='store_true')
    parser.add_argument('--full',action='store_true')
    parser.add_argument('--output',default='Local.ctpack')
    args=parser.parse_args()
    with tempfile.TemporaryDirectory() as t:
        tmp=Path(t)
        src=args.source
        if src.name.lower().endswith(('.nii','.nii.gz')):a=sitk.ReadImage(str(src))
        else:
            if src.is_file():
                with zipfile.ZipFile(src) as archive:
                    if sum(x.file_size for x in archive.infolist())>6e9:raise ValueError('Archive exceeds 6 GB')
                    for i,x in enumerate(archive.infolist()):
                        if not x.is_dir():(tmp/f'{i}.dcm').write_bytes(archive.read(x))
                src=tmp
            a=dicoms(src.rglob('*'),tmp)
        a=sitk.DICOMOrient(a,'LPS')
        mask=None
        if args.ai:
            home=Path.home()/'.local-ct-seg'
            home.mkdir(exist_ok=True)
            os.environ['TOTALSEG_HOME_DIR']=str(home)
            (home/'config.json').write_text(json.dumps(dict(totalseg_id='totalseg_local',send_usage_stats=False,prediction_counter=0)))
            sitk.WriteImage(a,str(tmp/'volume.nii'))
            subprocess.run([sys.executable,'-m','totalsegmentator.bin.TotalSegmentator','-i',str(tmp/'volume.nii'),'-o',str(tmp/'mask.nii.gz'),'--ml','--fast','-d','cpu'],check=True)
            mask=sitk.ReadImage(str(tmp/'mask.nii.gz'))
        pack(a,mask,args.output,1 if args.full else 2)
