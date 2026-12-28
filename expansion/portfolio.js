(() => {
  "use strict";
  T.scheduleJoint=function(initial,families,notify=()=>{}){
    const m=T.missionOf(initial);if(!m?.parts)throw Error("仅用于联合委托");
    const startHour=initial.hour;
    const mapped=(gene,side)=>side===1&&Math.floor(gene/12)===7?gene+12:gene;
    const rawRefs=families.map((family,side)=>family.map(genes=>genes.map(g=>mapped(g,side))));
    function values(s){const [a,b]=m.values(s);return {a,b,city:s.score,budget:s.budget};}
    function merit(row){
      const {a,b,city,budget}=row.v;
      return Math.min(a,b)*.7+(a+b)*.075+city*.15+budget*.0001;
    }
    function fixed(genes){const result=T.rollPolicy(initial,genes);return {v:values(result.state),genes,merit:0};}
    const benchmarks=[fixed(Array(12).fill(0)),...rawRefs.map(choices=>choices.map(fixed).sort((a,b)=>merit(b)-merit(a))[0])];
    let aligned=initial;
    while(aligned.hour%6&&aligned.hour<72)aligned=T.step(aligned);
    let beam=[{s:aligned,genes:Array(12).fill(0),v:values(aligned)}],tested=0;
    while(beam.length&&beam[0].s.hour<72){
      const hour=beam[0].s.hour,slot=Math.floor(hour/6),stop=Math.min(72,hour+6),next=[];
      for(const node of beam){
        const genes=new Set([0,...rawRefs.flat().map(g=>g[slot])]);
        // A specialist may recommend a different district in joint conditions. Include every reachable target.
        for(let i=0;i<6;i++){genes.add(84+i);genes.add(96+i);}
        const distinct=new Set();
        for(const g of genes){
          const {id,target}=T.policyAction(node.s,g),k=id+":"+target;
          if(distinct.has(k))continue;distinct.add(k);
          let s=T.step(node.s,id,target);if(s.hour!==node.s.hour+1)continue;
          while(s.hour<stop)s=T.step(s);
          const plan=node.genes.slice();plan[slot]=g;next.push({s,genes:plan,v:values(s)});tested++;
        }
      }
      if(!next.length)throw Error("没有可行班次");
      next.sort((a,b)=>merit(b)-merit(a));beam=next.slice(0,5);
      for(const factor of [v=>.85*v.a+.15*v.b,v=>.85*v.b+.15*v.a,v=>.55*Math.min(v.a,v.b)+.45*v.budget]){
        const alt=next.reduce((a,b)=>factor(b.v)>factor(a.v)?b:a);
        if(!beam.includes(alt))beam.push(alt);
      }
      notify(stop,tested);
    }
    const choices=[...beam,...benchmarks].sort((a,b)=>{
      const pass=v=>v.a>=70&&v.b>=70?1:0;
      return pass(b.v)-pass(a.v)||merit(b)-merit(a);
    });
    const winner=choices[0];
    return {tested,startHour,genes:winner.genes,final:winner.v,rows:[{label:"联合排班",...winner.v},{label:"全程等待",...benchmarks[0].v},{label:"沿用甲方方案",...benchmarks[1].v},{label:"沿用乙方方案",...benchmarks[2].v}]};
  };
})();
