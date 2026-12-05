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
from html.parser import HTMLParser
class EIATable(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows=[]; self.row=None; self.cell=None
    def handle_starttag(self,tag,attrs):
        if tag=='tr':
            self.row=[]; self.cell=None
        elif tag in ('td','th') and self.row is not None:
            self.cell=[]
    def handle_data(self,s):
        if self.cell is not None: self.cell.append(s)
    def handle_endtag(self,tag):
        if tag in ('td','th') and self.cell is not None and self.row is not None:
            self.row.append(' '.join(''.join(self.cell).split())); self.cell=None
        elif tag=='tr' and self.row is not None:
            self.rows.append(self.row); self.row=None; self.cell=None
def eia_rows(url):
    parser=EIATable(); parser.feed(fetch(url).decode('utf-8',errors='replace'))
    rows={}
    for cells in parser.rows:
        if len(cells)<6: continue
        m=re.match(r'^(\d{4})\s+([A-Za-z]{3})-\s*(\d{1,2})\s+to\b',cells[0])
        if not m: continue
        try: monday=dt.datetime.strptime(' '.join(m.groups()),'%Y %b %d').date()
        except ValueError: continue
        if monday.weekday()!=0: continue
        for i,cell in enumerate(cells[1:6]):
            day=monday+dt.timedelta(days=i)
            try: price=float(cell.replace(',',''))
            except ValueError: continue
            if day<=now.date(): rows[day.isoformat()]=price
    return sorted(rows.items())
def fred_rows(series):
    start=(now.date()-dt.timedelta(days=45)).isoformat()
    raw=fetch('https://fred.stlouisfed.org/graph/fredgraph.csv?'+urllib.parse.urlencode({'id':series,'cosd':start})).decode('utf-8-sig')
    rows=[]
    for row in csv.reader(io.StringIO(raw)):
        try:
            day=dt.date.fromisoformat(row[0]); price=float(row[1])
            if day<=now.date(): rows.append((day.isoformat(),price))
        except (ValueError,IndexError): continue
    return sorted(rows)
for key,series,url in [('oil','DCOILWTICO','https://www.eia.gov/dnav/pet/hist/RWTCd.htm'),('gas','DHHNGSP','https://www.eia.gov/dnav/ng/hist/rngwhhdd.htm')]:
    for source,load in [('EIA',lambda: eia_rows(url)),('FRED',lambda: fred_rows(series))]:
        try:
            rows=load()
            if not rows: raise ValueError('no observations')
            day,price=rows[-1]
            if day < data.get(key,{}).get('date',''): continue
            data[key]={'date':day,'price':price,'previous':rows[-2][1] if len(rows)>1 else None,'source':source}
            print(key,source,day,price)
            break
        except Exception as e: print(key,source,repr(e))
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
