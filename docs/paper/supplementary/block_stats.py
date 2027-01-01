import csv,statistics as st,sys
rows=sorted(([int(x) for x in r.values()] for r in csv.DictReader(open(sys.argv[1]))),key=lambda r:r[0])
h=[r[0] for r in rows];t=[r[1] for r in rows];n=[r[2] for r in rows];b=[r[3] for r in rows]
iv=[(t[i+1]-t[i])/1000 for i in range(len(t)-1)]
print("blocks",len(rows),h[0],h[-1])
print("interval mean %.3f min %.3f max %.3f"%(st.mean(iv),min(iv),max(iv)))
print("tx total",sum(n),"mean/block %.1f median %d"%(st.mean(n),st.median(n)))
print("tx/s over window %.2f"%(sum(n)/((t[-1]-t[0])/1000+8)))
print("blocks at cap 200:",sum(1 for x in n if x>=200), "empty:",sum(1 for x in n if x==0))
print("bytes total %.1f MB, per day at this rate %.0f MB"%(sum(b)/1e6, sum(b)/len(b)*10800/1e6))
empt=[bb for nn,bb in zip(n,b) if nn==0]; print("empty block bytes",set(empt))
# per-tx marginal bytes via least squares
mx=st.mean(n);my=st.mean(b)
slope=sum((x-mx)*(y-my) for x,y in zip(n,b))/sum((x-mx)**2 for x in n);print("marginal bytes/tx %.0f intercept %.0f"%(slope,my-slope*mx))
# phase in round (round = 10 blocks, phase = height mod 10)
ph={}
for hh,nn in zip(h,n): ph.setdefault(hh%10,[]).append(nn)
for k in sorted(ph): print("phase",k,"mean tx %.1f"%st.mean(ph[k]),ph[k])
# signature share estimate: ML-DSA-87 sig 4627B -> hex 9254 chars
print("sig hex share of tx-bytes at 9254/tx: %.0f%%"%(100*9254/slope))
