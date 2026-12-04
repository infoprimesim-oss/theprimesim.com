"""Build SQL import chunks from the rented-panel Excel exports (orders, products)."""
import pandas as pd, re, json, uuid, sys, pycountry
OUT='/home/claude/primesim/import'
P,O=sys.argv[1],sys.argv[2]
SUP='00000000-0000-0000-0000-00000000a001'; TEN='00000000-0000-0000-0000-00000000b001'
SPECIAL={'Turkey':'TR','Russia':'RU','Macedonia':'MK','Macau':'MO','Reunion Islands':'RE'}
REGIONS={'Balkans 5 Countries':['AL','BA','ME','MK','RS'],'Europe':[],'North America':['US','CA','MX']}
def iso(n):
    n=str(n).strip()
    if n in SPECIAL: return [SPECIAL[n]],'country'
    if n in REGIONS: return REGIONS[n],'region'
    return [pycountry.countries.lookup(n.split(' (')[0]).alpha_2],'country'
rx=re.compile(r'(\d+)\s*GB Data for\s*(\d+)\s*Days',re.I)
p=pd.read_excel(P); o=pd.read_excel(O)
o['amt']=pd.to_numeric(o['Total Amount'],errors='coerce').fillna(0)
o['dest']=o['Country/Region'].fillna('Unknown').astype(str).str.strip()
m=o['Product Name'].astype(str).str.extract(rx); o['gb']=pd.to_numeric(m[0]); o['days']=pd.to_numeric(m[1])
paid=o[(o['Order Status']=='completed')&(o['amt']>0)]
price={k:round(float(v),2) for k,v in paid.groupby(['dest','gb','days'])['amt'].median().items()}
prods={}
for _,r in p.dropna(subset=['Country/Region']).iterrows():
    d=str(r['Country/Region']).strip(); k=(d,float(r['Data(GB)']),float(r['validity_days']))
    c,cov=iso(d); pr=price.get(k)
    prods[k]=dict(id=str(uuid.uuid4()),supplier_sku=str(r['External Bundle Id']),name=str(r['Product name']).strip(),coverage=cov,countries=c,destination=d,
                  data_mb=int(r['Data(GB)']*1024),validity_days=int(r['validity_days']),retail=pr,cost=round(pr*0.5,4) if pr else 0,active=pr is not None)
for k,g in o.dropna(subset=['gb']).groupby(['dest','gb','days']):
    if k in prods or k[0]=='Unknown': continue
    c,cov=iso(k[0]); pr=price.get(k)
    prods[k]=dict(id=str(uuid.uuid4()),supplier_sku=f'legacy:{k[0]}:{int(k[1])}GB:{int(k[2])}d',name=f'{k[0]} {int(k[1])} GB / {int(k[2])} gün',coverage=cov,countries=c,destination=k[0],
                  data_mb=int(k[1]*1024),validity_days=int(k[2]),retail=pr,cost=round(pr*0.5,4) if pr else 0,active=pr is not None)
cust={}
for _,r in o.iterrows():
    e=str(r['Customer Email']).strip().lower()
    if e not in cust: cust[e]=dict(id=str(uuid.uuid4()),email=e,full_name=str(r['Customer Name']).strip())
st={'completed':'completed','failed':'failed','confirmed':'paid'}
orders,items,esims,seen=[],[],[],set()
for _,r in o.iterrows():
    k=(r['dest'],r['gb'],r['days']); pr=prods.get(k)
    if pr is None: continue
    oid=str(r['Order Number']); ts=pd.Timestamp(r['Order Date']).isoformat()
    ok=r['Payment Status']=='successful'
    orders.append(dict(id=oid,customer_id=cust[str(r['Customer Email']).strip().lower()]['id'],channel='web' if r['amt']>0 else 'admin',status=st.get(r['Order Status'],'pending'),gross=float(r['amt']),created_at=ts,paid_at=ts if ok else None))
    iid=str(uuid.uuid4()); items.append(dict(id=iid,order_id=oid,product_id=pr['id'],price=float(r['amt']),cost=pr['cost']))
    ic=r['ICCID']
    if pd.notna(ic) and str(ic) not in seen:
        seen.add(str(ic)); esims.append(dict(order_item_id=iid,product_id=pr['id'],iccid=str(ic),status='active' if r['ESIM Status']=='active' else 'created',data_total_mb=pr['data_mb'],installed_at=ts if r['ESIM Status']=='active' else None,created_at=ts))
def J(x): return json.dumps(x,ensure_ascii=False).replace('$j$','')
sql=[]
sql.append(f"insert into public.suppliers(id,code,name,status,priority) values ('{SUP}','legacy-current','Mevcut tedarikçi (kiralık panel)','active',100) on conflict do nothing;\n"
           f"insert into public.tenants(id,name,slug,type,market,partner_share_pct) values ('{TEN}','PrimeSIM Direct','primesim-direct','house','global',0) on conflict do nothing;")
sql.append(f"""insert into public.products(id,supplier_id,supplier_sku,name,coverage,countries,destination,data_mb,validity_days,cost_usd,retail_price_usd,is_active,cost_is_estimate)
select x.id,'{SUP}',x.supplier_sku,x.name,x.coverage::coverage_type,x.countries::char(2)[],x.destination,x.data_mb,x.validity_days,x.cost,x.retail,x.active,x.retail is not null
from jsonb_to_recordset($j${J(list(prods.values()))}$j$::jsonb) as x(id uuid,supplier_sku text,name text,coverage text,countries text[],destination text,data_mb int,validity_days int,cost numeric,retail numeric,active boolean);""")
sql.append(f"""insert into public.customers(id,tenant_id,email,full_name,legacy_source) select x.id,'{TEN}',x.email,x.full_name,'rented-panel'
from jsonb_to_recordset($j${J(list(cust.values()))}$j$::jsonb) as x(id uuid,email text,full_name text);""")
for i in range(0,len(orders),700):
    ch=orders[i:i+700]; it=items[i:i+700]
    sql.append(f"""insert into public.orders(id,order_no,tenant_id,customer_id,channel,status,gross_usd,created_at,paid_at,completed_at,legacy_source)
select x.id,'L-'||substr(x.id::text,1,8),'{TEN}',x.customer_id,x.channel::sales_channel,x.status::order_status,x.gross,x.created_at,x.paid_at,case when x.status='completed' then x.created_at end,'rented-panel'
from jsonb_to_recordset($j${J(ch)}$j$::jsonb) as x(id uuid,customer_id uuid,channel text,status text,gross numeric,created_at timestamptz,paid_at timestamptz);
insert into public.order_items(id,order_id,product_id,quantity,unit_price_usd,unit_cost_usd)
select x.id,x.order_id,x.product_id,1,x.price,x.cost from jsonb_to_recordset($j${J(it)}$j$::jsonb) as x(id uuid,order_id uuid,product_id uuid,price numeric,cost numeric);""")
sql.append(f"""insert into public.esims(tenant_id,order_item_id,supplier_id,product_id,iccid,status,data_total_mb,installed_at,activated_at,created_at)
select '{TEN}',x.order_item_id,'{SUP}',x.product_id,x.iccid,x.status::esim_status,x.data_total_mb,x.installed_at,x.installed_at,x.created_at
from jsonb_to_recordset($j${J(esims)}$j$::jsonb) as x(order_item_id uuid,product_id uuid,iccid text,status text,data_total_mb int,installed_at timestamptz,created_at timestamptz);""")
for n,s in enumerate(sql): open(f'{OUT}/{n:02d}.sql','w').write(s)
print('products',len(prods),'priced',sum(1 for v in prods.values() if v['retail']),'customers',len(cust),'orders',len(orders),'esims',len(esims),'skipped',len(o)-len(orders))
