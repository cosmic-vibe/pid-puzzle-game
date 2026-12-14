const E=require('../src/engine.js');
function run(d,mode){const s=E.runToEnd(E.createSim(d,mode));return s;}
for (const mode of ['student','pro']){
 const ref=run(E.referenceDesign(mode),mode); const rl=E.lifecycle(ref);
 console.log('\n==',mode,'ref life',Math.round(rl.capex),Math.round(rl.opexPV),'kW',rl.avgKW.toFixed(2));
 const variants={
  ref:E.referenceDesign(mode),
 };
 const base=()=>JSON.parse(JSON.stringify(E.referenceDesign(mode)));
 let v;
 v=base(); v.pump={Q:25,H:15}; variants.small=v;
 v=base(); v.pump={Q:70,H:15}; variants.big=v;
 v=base(); v.pump={Q:45,H:35}; variants.hihead_nopsv=v;
 v=base(); v.pump={Q:45,H:35}; v.psv={set:3.5,orifice:'auto'}; v.topo.psvOnDischarge=true; v.topo.psvToSump=true; variants.hihead_psv=v;
 v=base(); v.cv.kv=20; variants.kv20=v;
 v=base(); v.cv.kv=120; variants.kv120=v;
 v=base(); v.lic.kc=12; v.lic.ti=0.5; variants.aggr=v;
 v=base(); v.lic.kc=1; v.lic.ti=10; variants.gentle=v;
 v=base(); v.lic.ti=0; variants.ponly=v;
 v=base(); v.lshh=null; v.topo.lshhMeasured=false; v.topo.lshhTarget=null; variants.nolshh=v;
 v=base(); v.topo.order=['cv','pump']; variants.suction=v;
 v=base(); v.cv=null; v.topo.cvOnPath=false; v.topo.licTarget='pump'; variants.vfd=v;
 for(const [k,d] of Object.entries(variants)){const s=run(d,mode);const r=E.score(s,rl.total);
  console.log(k.padEnd(14),'S',r.S,'P',r.P,'C',r.C,'tot',r.total,r.pass?'PASS':'FAIL',r.stars,'fill',Math.round(r.tf/60),'band',(r.frac*100).toFixed(0),'maxL',s.acc.maxL.toFixed(2),'maxP',s.acc.maxP.toFixed(2),'cap',Math.round(r.lc.capex),'kW',r.lc.avgKW.toFixed(2),r.fails.join('|'));
 }
}
