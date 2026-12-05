import csv, io, json, re, datetime as dt, urllib.request, urllib.parse, xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from pathlib import Path
p=Path('energy-dashboard-data.json')
try: data=json.loads(p.read_text())
except (OSError, ValueError): data={}
now=dt.datetime.now(dt.timezone.utc)
def fetch(url):
    req=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0 (compatible; DailyEnergyBrief/1.0)'})
    with urllib.request.urlopen(req,timeout=25) as r: return r.read()
for key,series in [('oil','DCOILWTICO'),('gas','DHHNGSP')]:
    try:
        start=(now.date()-dt.timedelta(days=45)).isoformat()
        raw=fetch('https://fred.stlouisfed.org/graph/fredgraph.csv?'+urllib.parse.urlencode({'id':series,'cosd':start})).decode('utf-8-sig')
        rows=[]
        for row in csv.reader(io.StringIO(raw)):
            try:
                day=dt.date.fromisoformat(row[0])
                price=float(row[1])
                if day<=now.date(): rows.append((day.isoformat(),price))
            except (ValueError,IndexError): continue
        rows.sort()
        if not rows: raise ValueError('no observations')
        day,price=rows[-1]
        data[key]={'date':day,'price':price,'previous':rows[-2][1] if len(rows)>1 else None}
    except Exception as e: print(key,repr(e))
queries=[('company','("MPLX" OR "Marathon Petroleum") (acquisition OR merger OR divestiture OR "asset sale" OR takeover) when:14d'),('industry','("oil and gas" OR midstream OR pipeline OR upstream OR refinery) (acquisition OR merger OR divestiture OR takeover) when:14d')]
for key,q in queries:
    try:
        url='https://news.google.com/rss/search?'+urllib.parse.urlencode({'q':q,'hl':'en-US','gl':'US','ceid':'US:en'})
        root=ET.fromstring(fetch(url))
        if root.find('channel') is None: raise ValueError('invalid feed')
        articles=[]; seen=set()
        for item in root.findall('./channel/item'):
            title=item.findtext('title',''); link=item.findtext('link',''); source=item.findtext('source','')
            try: date=parsedate_to_datetime(item.findtext('pubDate','')).astimezone(dt.timezone.utc)
            except (TypeError,ValueError): continue
            if not title or not link.startswith('https://') or not now-dt.timedelta(days=14)<=date<=now+dt.timedelta(hours=1): continue
            if key=='company' and not re.search(r'\bMPLX\b|Marathon Petroleum',title,re.I): continue
            if not re.search(r'acqui|merg|divest|takeover|buyout|\bbuy\b|\bbuys\b|\bpurchase\b|\bdeal\b|asset sale|\bsell|\bsold',title,re.I): continue
            clean=title.rsplit(' - ',1)[0].casefold()
            if clean in seen: continue
            seen.add(clean)
            articles.append({'title':title,'link':link,'pubDate':date.isoformat(),'source':source})
        articles.sort(key=lambda a:a['pubDate'],reverse=True)
        data[key]={'articles':articles[:10],'checked':now.isoformat()}
    except Exception as e: print(key,repr(e))
p.write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')
