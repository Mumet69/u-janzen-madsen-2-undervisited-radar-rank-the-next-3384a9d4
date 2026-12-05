import{readFileSync,readdirSync,writeFileSync,mkdirSync}from"node:fs";
const A=process.argv.slice(2),I=process.env.MAKEFUN_INPUT_DIR||"/input",O=process.env.MAKEFUN_OUTPUT_DIR||"/output";
let f=A.find(x=>x.endsWith(".in"))||"";
if(!f){try{const L=readdirSync(I).filter(x=>x.endsWith(".in")).sort();f=L[0]?I+"/"+L[0]:""}catch{f=""}}
const s=f?JSON.parse(readFileSync(f,"utf8")):{games:[]},G=s.games,n=G[0]?G[0].daily_visits.length:14,h=n>>1;
const E=G.filter(g=>g.visits>=25000);
let D=0;
if(E.length>=5){
 const a=Array(n).fill(0);
 for(const g of E)g.daily_visits.forEach((v,i)=>a[i]+=v);
 const y=a.map(v=>Math.log(v+1)),m=y.reduce((p,v)=>p+v,0)/n;
 let c=0,v=0;
 y.forEach((t,i)=>{const d=i-(n-1)/2;c+=d*(t-m);v+=d*d});
 D=v?c/v:0;
}
const M=a=>{if(!a.length)return 0;const b=[...a].sort((x,y)=>x-y);return b[b.length>>1]};
let R=[];
if(D>=-.008)for(const g of G){
 if(g.visits>=25000)continue;
 const d=g.daily_visits,z=d.filter(v=>v>0),r=M(z.slice(-3));
 const m1=M(d.slice(0,h).filter(v=>v>0)),m2=M(d.slice(h).filter(v=>v>0));
 const w=(m1>0&&m2>0)?Math.log(m2/m1)/7:0,L=d.slice(-3);
 const t=(L[0]>0&&L[2]>0)?Math.log(L[2]/L[0])/2:0;
 const q=Math.max(...d.slice(-7))/Math.max(r,1),e=Math.max(0,Math.min(w,.12));
 let S=0;
 for(let k=1;k<=30;k++)S+=Math.pow(1+e,Math.min(k,20));
 const p=g.visits+r*S,F=g.visits?g.favorites/g.visits:0;
 if(p>=1e5&&t>=-.15&&q<=3&&g.avg_session_min>=5)R.push([p*(.5+5*F),g.id]);
}
R.sort((a,b)=>b[0]-a[0]);
const k=R.length<=3?3:R.length<=6?6:10;
const o=R.slice(0,k).map(x=>x[1]);
let u=A.find(x=>x.endsWith(".out"));
if(!u){mkdirSync(O,{recursive:true});u=O+"/"+(f?f.split("/").pop().replace(/\.in$/,".out"):"out.out");}
writeFileSync(u,JSON.stringify({ranked:o}));